import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zipSync, strToU8 } from 'fflate';
import { IngestError, ingestForMatching, ingestZip } from '../scripts/ingest-lib';
import { addCombinedLayout, addLayouts, layoutReport, type BuildResult, type ExtractOutput } from '../scripts/layout-build';
import type { EepromLayout, LayoutOnlyManifest, ReleaseIndex, ReleaseManifest } from '../src/lib/manifest';
import type { FingerprintIndex } from '../src/lib/fingerprints';
import { parseIntelHex } from '../src/lib/ihex';
import { createHash } from 'node:crypto';
import { fixture } from './helpers';

const TAG = 'r2026-10-26';
const ROOT = `anduril.${TAG}/`;
const HEX = ['fireflies-lume10', 'thefreeman-avr32dd20-devkit', 'sofirn-sp10-pro'];

function releaseZip(opts: { models?: boolean; hex?: boolean; license?: boolean; extraHex?: Record<string, string> } = {}) {
  const files: Record<string, Uint8Array> = {};
  if (opts.models !== false) files[`${ROOT}MODELS`] = strToU8(fixture(TAG, 'MODELS'));
  if (opts.license !== false) files[`${ROOT}LICENSE`] = strToU8('GNU GENERAL PUBLIC LICENSE\nVersion 3\n');
  files[`${ROOT}readme.fireflies-lume10.md`] = strToU8('# Lume10 notes\n');
  if (opts.hex !== false) {
    for (const n of HEX) files[`${ROOT}hex/anduril.${TAG}.${n}.hex`] = strToU8(fixture(TAG, `anduril.${TAG}.${n}.hex`));
  }
  for (const [name, text] of Object.entries(opts.extraHex ?? {})) files[`${ROOT}hex/${name}`] = strToU8(text);
  return zipSync(files);
}

let out: string;
beforeEach(() => { out = mkdtempSync(join(tmpdir(), 'ingest-')); });
afterEach(() => rmSync(out, { recursive: true, force: true }));

const read = <T>(...p: string[]) => JSON.parse(readFileSync(join(out, ...p), 'utf8')) as T;

describe('ingestZip', () => {
  it('writes manifest, hex files, readmes, LICENSE and index', async () => {
    await ingestZip(releaseZip(), { tag: TAG, zipName: `anduril.${TAG}.zip`, outDir: out });
    const m = read<ReleaseManifest>('releases', TAG, 'manifest.json');
    expect(m.entries).toHaveLength(3);
    expect(m.entries.every((e) => e.verified)).toBe(true);
    const lume = m.entries.find((e) => e.name === 'fireflies-lume10')!;
    expect(lume).toMatchObject({
      modelNumber: '0453', mcu: 'avr32dd20', vendor: 'fireflies', flashable: 'updi',
      embeddedVersion: '0453.2026-10-26', embeddedModelNumber: '0453', readme: 'readme/readme.fireflies-lume10.md',
    });
    expect(m.entries.find((e) => e.name === 'thefreeman-avr32dd20-devkit')).toMatchObject({
      modelNumber: '1632dd20', embeddedVersion: '1632==20.2026-10-26', verified: true,
    });
    expect(m.modelsWithoutHex).toHaveLength(92 - 3);
    expect(m.releaseDate).toBe('2026-10-26');

    // hex files copied byte-for-byte under their original names
    const hexDir = join(out, 'releases', TAG, 'hex');
    expect(readdirSync(hexDir).sort()).toEqual(HEX.map((n) => `anduril.${TAG}.${n}.hex`).sort());
    expect(readFileSync(join(hexDir, `anduril.${TAG}.fireflies-lume10.hex`), 'utf8'))
      .toBe(fixture(TAG, `anduril.${TAG}.fireflies-lume10.hex`));

    // 4.4: upstream LICENSE + source links
    expect(readFileSync(join(out, 'releases', TAG, 'LICENSE'), 'utf8')).toContain('GNU GENERAL PUBLIC LICENSE');
    expect(m.source).toEqual({
      release: `https://github.com/ToyKeeper/anduril/releases/tag/${TAG}`,
      tree: `https://github.com/ToyKeeper/anduril/tree/${TAG}`,
      license: 'LICENSE',
    });

    expect(read<ReleaseIndex>('releases.json').releases).toEqual([
      { tag: TAG, releaseDate: '2026-10-26', hexCount: 3, manifest: `releases/${TAG}/manifest.json` },
    ]);
  });

  it('marks a hex whose embedded model differs as not verified', async () => {
    // lume10 content under the sp10-pro name -> embedded 0453, MODELS 0631
    const zip = zipSync({
      [`${ROOT}MODELS`]: strToU8(fixture(TAG, 'MODELS')),
      [`${ROOT}LICENSE`]: strToU8('GPL'),
      [`${ROOT}hex/anduril.${TAG}.sofirn-sp10-pro.hex`]: strToU8(fixture(TAG, `anduril.${TAG}.fireflies-lume10.hex`)),
    });
    await ingestZip(zip, { tag: TAG, zipName: 'x.zip', outDir: out });
    const e = read<ReleaseManifest>('releases', TAG, 'manifest.json').entries[0];
    expect(e).toMatchObject({ modelNumber: '0631', embeddedModelNumber: '0453', verified: false });
  });

  it('lists hex files without a MODELS entry', async () => {
    const zip = releaseZip({ extraHex: { [`anduril.${TAG}.mystery.hex`]: fixture(TAG, `anduril.${TAG}.sofirn-sp10-pro.hex`) } });
    await ingestZip(zip, { tag: TAG, zipName: 'x.zip', outDir: out });
    const m = read<ReleaseManifest>('releases', TAG, 'manifest.json');
    expect(m.hexWithoutModel.map((h) => h.file)).toEqual([`anduril.${TAG}.mystery.hex`]);
    expect(existsSync(join(out, 'releases', TAG, 'hex', `anduril.${TAG}.mystery.hex`))).toBe(true);
  });

  it('ingests hex names that carry the model number (r2026-12-11 form)', async () => {
    const numbered: Record<string, string> = { 'fireflies-lume10': '0453', 'thefreeman-avr32dd20-devkit': '1632dd20', 'sofirn-sp10-pro': '0631' };
    const name = (n: string) => `anduril.m${numbered[n]}.${TAG}.${n}.hex`;
    const files: Record<string, Uint8Array> = {
      [`${ROOT}MODELS`]: strToU8(fixture(TAG, 'MODELS')),
      [`${ROOT}LICENSE`]: strToU8('GPL'),
    };
    for (const n of HEX) files[`${ROOT}hex/${name(n)}`] = strToU8(fixture(TAG, `anduril.${TAG}.${n}.hex`));
    await ingestZip(zipSync(files), { tag: TAG, zipName: 'x.zip', outDir: out });

    const m = read<ReleaseManifest>('releases', TAG, 'manifest.json');
    expect(m.hexWithoutModel).toEqual([]);
    expect(m.entries.map((e) => [e.file, e.name, e.modelNumber, e.verified]).sort()).toEqual(
      HEX.map((n) => [name(n), n, numbered[n], true]).sort(),
    );
    const hexDir = join(out, 'releases', TAG, 'hex');
    expect(readdirSync(hexDir).sort()).toEqual(HEX.map(name).sort());
    expect(readFileSync(join(hexDir, name('fireflies-lume10')), 'utf8')).toBe(fixture(TAG, `anduril.${TAG}.fireflies-lume10.hex`));
  });

  it('adds the release fingerprints to fingerprints.json, keeping other releases (add-defaults-match 6.2)', async () => {
    const older = { tag: 'r2018-05-01', releaseDate: '2018-05-01', hex: [{ name: 'fw3a', modelNumber: null, mcu: null, version: null, length: 1, sha256: 'ab' }] };
    writeFileSync(join(out, 'fingerprints.json'), JSON.stringify({ schema: 1, releases: [older] }));
    await ingestZip(releaseZip(), { tag: TAG, zipName: 'x.zip', outDir: out });
    const idx = read<FingerprintIndex>('fingerprints.json');
    expect(idx.releases.map((r) => r.tag)).toEqual([TAG, 'r2018-05-01']);
    expect(idx.releases[1]).toEqual(older);
    const image = parseIntelHex(fixture(TAG, `anduril.${TAG}.fireflies-lume10.hex`)).data;
    expect(idx.releases[0].hex.map((h) => h.name).sort()).toEqual([...HEX].sort());
    expect(idx.releases[0].hex.find((h) => h.name === 'fireflies-lume10')).toEqual({
      name: 'fireflies-lume10', modelNumber: '0453', mcu: 'avr32dd20', version: '0453.2026-10-26',
      length: image.length, sha256: createHash('sha256').update(image).digest('hex'),
    });

    // re-ingest replaces the release, it does not add it twice
    await ingestZip(releaseZip(), { tag: TAG, zipName: 'x.zip', outDir: out });
    expect(read<FingerprintIndex>('fingerprints.json').releases.map((r) => r.tag)).toEqual([TAG, 'r2018-05-01']);
  });

  it('keeps several releases newest first', async () => {
    await ingestZip(releaseZip(), { tag: TAG, zipName: 'a.zip', outDir: out });
    await ingestZip(releaseZip(), { tag: 'r2026-09-12', zipName: 'b.zip', outDir: out });
    await ingestZip(releaseZip(), { tag: 'r2026-11-01', zipName: 'c.zip', outDir: out });
    expect(read<ReleaseIndex>('releases.json').releases.map((r) => r.tag)).toEqual(['r2026-11-01', TAG, 'r2026-09-12']);
  });

  describe('broken release zips (4.2)', () => {
    function seedExisting() {
      mkdirSync(join(out, 'releases', 'r2026-01-01'), { recursive: true });
      writeFileSync(join(out, 'releases', 'r2026-01-01', 'manifest.json'), '{"old":true}');
      writeFileSync(join(out, 'releases.json'), '{"schema":1,"releases":[{"tag":"r2026-01-01"}]}');
    }
    const snapshot = () => ({
      index: readFileSync(join(out, 'releases.json'), 'utf8'),
      dirs: readdirSync(join(out, 'releases')).sort(),
    });

    it.each([
      ['MODELS', { models: false }, /missing: MODELS file/],
      ['hex/', { hex: false }, /missing: hex\/ directory/],
      ['both', { models: false, hex: false }, /missing: MODELS file, hex\/ directory/],
      ['LICENSE', { license: false }, /missing: LICENSE/],
    ] as const)('fails clearly when %s is missing and leaves existing data untouched', async (_n, opts, msg) => {
      seedExisting();
      const before = snapshot();
      await expect(ingestZip(releaseZip(opts), { tag: TAG, zipName: 'x.zip', outDir: out })).rejects.toThrow(msg);
      await expect(ingestZip(releaseZip(opts), { tag: TAG, zipName: 'x.zip', outDir: out })).rejects.toBeInstanceOf(IngestError);
      expect(snapshot()).toEqual(before);
    });

    it('fails when no hex file matches a MODELS line and leaves existing data untouched', async () => {
      seedExisting();
      const before = snapshot();
      const zip = zipSync({
        [`${ROOT}MODELS`]: strToU8(fixture(TAG, 'MODELS')),
        [`${ROOT}LICENSE`]: strToU8('GPL'),
        [`${ROOT}hex/firmware-x.r2026-10-26.fireflies-lume10.hex`]: strToU8(fixture(TAG, `anduril.${TAG}.fireflies-lume10.hex`)),
        [`${ROOT}hex/firmware-x.r2026-10-26.sofirn-sp10-pro.hex`]: strToU8(fixture(TAG, `anduril.${TAG}.sofirn-sp10-pro.hex`)),
      });
      const run = ingestZip(zip, { tag: TAG, zipName: 'x.zip', outDir: out });
      await expect(run).rejects.toBeInstanceOf(IngestError);
      await expect(ingestZip(zip, { tag: TAG, zipName: 'x.zip', outDir: out }))
        .rejects.toThrow(/None of the 2 hex files matches a MODELS line \(e\.g\. firmware-x\.r2026-10-26\.fireflies-lume10\.hex\)/);
      expect(snapshot()).toEqual(before);
    });

    it('fails on a file that is not a zip', async () => {
      seedExisting();
      const before = snapshot();
      await expect(ingestZip(strToU8('not a zip'), { tag: TAG, zipName: 'x.zip', outDir: out })).rejects.toThrow(/could not be read/);
      expect(snapshot()).toEqual(before);
    });

    it('rejects unsafe tags', async () => {
      await expect(ingestZip(releaseZip(), { tag: '../evil', zipName: 'x.zip', outDir: out })).rejects.toThrow(/Unsafe/);
    });
  });
});

describe('ingest report of fields without meaning (add-settings-semantics 2.4)', () => {
  const extract = (names: string[]): ExtractOutput => ({
    layout: {
      eepStart: 0, marker: 0xa5, size: names.length,
      fields: names.map((name, offset) => ({ name, offset, type: 'u8' as const, count: 1 })),
      defaults: '00'.repeat(names.length), facts: { rampSize: 150 },
    },
  });
  const build = async (fields: Record<string, string[]>) => {
    await ingestZip(releaseZip(), { tag: TAG, zipName: `anduril.${TAG}.zip`, outDir: out });
    const rel = join(out, 'releases', TAG);
    const results = new Map<string, BuildResult>(Object.entries(fields).map(([n, f]) => [n, {
      status: 'ok', hex: fixture(TAG, `anduril.${TAG}.${n}.hex`), extract: extract(f),
    }]));
    const summary = await addLayouts(rel, { build: async () => results });
    return { summary, manifest: read<ReleaseManifest>('releases', TAG, 'manifest.json') };
  };

  it('lists an extra field with its entries, and the entries still get layouts', async () => {
    const { summary, manifest } = await build({
      'fireflies-lume10': ['ramp_style', 'fancy_new_setting'],
      'sofirn-sp10-pro': ['fancy_new_setting', 'ramp_style'],
      'thefreeman-avr32dd20-devkit': ['ramp_style'],
    });
    expect(summary.withoutMeaning).toEqual([{ field: 'fancy_new_setting', entries: ['fireflies-lume10', 'sofirn-sp10-pro'] }]);
    expect(manifest.entries.filter((e) => e.layout).map((e) => e.name).sort()).toEqual(HEX.slice().sort());
    const lines = layoutReport(summary);
    expect(lines).toContain('  fields without meaning in src/lib/semantics.ts (shown as raw numbers): 1');
    expect(lines).toContain('    fancy_new_setting: fireflies-lume10, sofirn-sp10-pro');
  });

  it('prints no such line when every field has a meaning', async () => {
    const { summary } = await build({ 'fireflies-lume10': ['ramp_style', 'therm_ceil'] });
    expect(summary.withoutMeaning).toEqual([]);
    expect(layoutReport(summary).some((l) => /without meaning/.test(l))).toBe(false);
  });
});

describe('combined settings layout (add-favourite-settings 1.2)', () => {
  const extract = (names: string[], strobes: string[]): ExtractOutput => ({
    layout: {
      eepStart: 0, marker: 0xa5, size: names.length,
      fields: names.map((name, offset) => ({ name, offset, type: 'u8' as const, count: 1 })),
      defaults: '00'.repeat(names.length),
      facts: { rampSize: 150, strobeModes: strobes.map((name, value) => ({ name, value })) },
    },
  });
  const rel = () => join(out, 'releases', TAG);
  const build = async (fields: Record<string, ExtractOutput>) => {
    await ingestZip(releaseZip(), { tag: TAG, zipName: `anduril.${TAG}.zip`, outDir: out });
    const results = new Map<string, BuildResult>(Object.entries(fields).map(([n, extract]) => [n, {
      status: 'ok', hex: fixture(TAG, `anduril.${TAG}.${n}.hex`), extract,
    }]));
    return addLayouts(rel(), { build: async () => results });
  };

  it('is written with the layouts and referenced from the manifest', async () => {
    const summary = await build({
      'fireflies-lume10': extract(['ramp_style', 'strobe_type'], ['party_strobe_e', 'lightning_storm_e']),
      'sofirn-sp10-pro': extract(['ramp_style', 'strobe_type', 'tint_ramp_style'], ['party_strobe_e', 'police_color_strobe_e', 'lightning_storm_e']),
    });
    const m = read<ReleaseManifest>('releases', TAG, 'manifest.json');
    expect(m.settingsCombined).toBe('settings-combined.json');
    const c = read<EepromLayout>('releases', TAG, 'settings-combined.json');
    expect(c).toMatchObject({ combined: true, builds: 2 });
    expect(c.fields.find((f) => f.name === 'tint_ramp_style')).toMatchObject({ builds: 1 });
    expect(c.facts!.strobeModes!.find((s) => s.name === 'police_color_strobe_e')).toMatchObject({ builds: 1 });
    expect(summary.combined).toBe(2);
    expect(layoutReport(summary)).toContain('  combined settings layout: settings-combined.json over 2 layouts');
    // never an entry: the build match walks entries only
    expect(m.entries.some((e) => e.layout === 'settings-combined.json')).toBe(false);
  });

  it('is absent for a release without layouts', async () => {
    const summary = await build({});
    expect(read<ReleaseManifest>('releases', TAG, 'manifest.json').settingsCombined).toBeUndefined();
    expect(existsSync(join(rel(), 'settings-combined.json'))).toBe(false);
    expect(layoutReport(summary)).toContain('  combined settings layout: none');
  });

  it('is rederived from the layout files alone, changing nothing else', async () => {
    await build({ 'fireflies-lume10': extract(['ramp_style'], ['party_strobe_e']) });
    const manifestBefore = read<ReleaseManifest>('releases', TAG, 'manifest.json');
    const files = () => readdirSync(rel(), { recursive: true }).map(String)
      .filter((f) => f !== 'settings-combined.json' && f !== 'manifest.json' && statSync(join(rel(), f)).isFile())
      .sort().map((f) => [f, readFileSync(join(rel(), f), 'utf8')]);
    const before = files();
    rmSync(join(rel(), 'settings-combined.json'));
    const { settingsCombined: _, ...rest } = manifestBefore;
    writeFileSync(join(rel(), 'manifest.json'), JSON.stringify(rest, null, 2) + '\n');

    expect(addCombinedLayout(rel())).toBe(1);
    expect(read<ReleaseManifest>('releases', TAG, 'manifest.json')).toEqual(manifestBefore);
    expect(files()).toEqual(before);
    expect(read<EepromLayout>('releases', TAG, 'settings-combined.json')).toMatchObject({ combined: true, builds: 1 });
  });
});

describe('layout-only releases (add-defaults-match 3.1, 3.2)', () => {
  const opts = () => ({ tag: TAG, zipName: `anduril.${TAG}.zip`, outDir: out });
  const LAYOUT: ExtractOutput = {
    layout: {
      eepStart: 0, marker: 0xa5, size: 2, fields: [{ name: 'ramp_style', offset: 0, type: 'u8', count: 2 }],
      defaults: '0001', facts: { rampSize: 150 },
    },
  };
  /** Identical build for lume10 only. */
  const layouts = (dir: string) => addLayouts(dir, {
    build: async () => new Map<string, BuildResult>([
      ['fireflies-lume10', { status: 'ok', hex: fixture(TAG, `anduril.${TAG}.fireflies-lume10.hex`), extract: LAYOUT }],
    ]),
  });
  const otherIndex = { schema: 1, releases: [{ tag: 'r2026-12-11', releaseDate: '2026-12-11', hexCount: 1, manifest: 'releases/r2026-12-11/manifest.json' }] };

  it('writes manifest, layouts and LICENSE only, and lists the tag in layout-releases.json', async () => {
    writeFileSync(join(out, 'releases.json'), JSON.stringify(otherIndex));
    const before = readFileSync(join(out, 'releases.json'), 'utf8');
    const { summary } = await ingestForMatching(releaseZip(), opts(), layouts);
    expect(summary.identical).toEqual(['fireflies-lume10']);

    const dir = join(out, 'releases', TAG);
    expect(readdirSync(dir).sort()).toEqual(['LICENSE', 'layouts', 'manifest.json']);
    const m = read<LayoutOnlyManifest>('releases', TAG, 'manifest.json');
    expect(m.layoutOnly).toBe(true);
    expect(m.settingsCombined).toBeUndefined();
    const lume = m.entries.find((e) => e.name === 'fireflies-lume10')!;
    expect(lume).toMatchObject({ modelNumber: '0453', mcu: 'avr32dd20', embeddedVersion: '0453.2026-10-26', layout: 'layouts/fireflies-lume10.json' });
    for (const e of m.entries) {
      expect(e).not.toHaveProperty('file');
      expect(e).not.toHaveProperty('sha256');
      expect(e).not.toHaveProperty('readme');
    }
    expect(read<EepromLayout>('releases', TAG, 'layouts', 'fireflies-lume10.json').evidence).toBe('identical');

    expect(read<ReleaseIndex>('layout-releases.json').releases).toEqual([
      { tag: TAG, releaseDate: '2026-10-26', hexCount: 3, manifest: `releases/${TAG}/manifest.json` },
    ]);
    expect(readFileSync(join(out, 'releases.json'), 'utf8')).toBe(before);
    expect(readdirSync(join(out, 'releases')).filter((f) => f.startsWith('.'))).toEqual([]);
  });

  it('refuses a tag that is a full release', async () => {
    await ingestZip(releaseZip(), opts());
    await expect(ingestForMatching(releaseZip(), opts(), layouts)).rejects.toThrow(/is a full release/);
    expect(existsSync(join(out, 'layout-releases.json'))).toBe(false);
  });

  it('a later full ingest moves the tag to releases.json and keeps the layouts', async () => {
    await ingestForMatching(releaseZip(), opts(), layouts);
    const layoutBefore = readFileSync(join(out, 'releases', TAG, 'layouts', 'fireflies-lume10.json'), 'utf8');
    const notesBefore = read<LayoutOnlyManifest>('releases', TAG, 'manifest.json').entries.map((e) => [e.name, e.layout, e.layoutNote]);

    const r = await ingestZip(releaseZip(), opts());
    expect(r.promoted).toBe(true);
    expect(read<ReleaseIndex>('layout-releases.json').releases).toEqual([]);
    expect(read<ReleaseIndex>('releases.json').releases.map((x) => x.tag)).toEqual([TAG]);
    const m = read<ReleaseManifest>('releases', TAG, 'manifest.json');
    expect(m.layoutOnly).toBeUndefined();
    expect(m.entries.map((e) => [e.name, e.layout, e.layoutNote])).toEqual(notesBefore);
    expect(m.entries.every((e) => e.file && e.sha256)).toBe(true);
    expect(readFileSync(join(out, 'releases', TAG, 'layouts', 'fireflies-lume10.json'), 'utf8')).toBe(layoutBefore);
    expect(readdirSync(join(out, 'releases', TAG, 'hex'))).toHaveLength(3);
  });

  it('a plain full ingest is no promotion', async () => {
    expect((await ingestZip(releaseZip(), opts())).promoted).toBe(false);
    expect(existsSync(join(out, 'layout-releases.json'))).toBe(false);
  });
});
