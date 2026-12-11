import { describe, expect, it } from 'vitest';
import { flashEquals, matchBuild, type CatalogSource } from '../src/lib/build-match';
import type { EepromLayout, ManifestEntry, ReleaseManifest } from '../src/lib/manifest';

const LAYOUT = { schema: 1, eepStart: 0, marker: 0xa5, size: 1, fields: [], defaults: '00', build: { commit: 'x', toolchain: 'y' } } as EepromLayout;

function entry(name: string, version: string, layout?: string): ManifestEntry {
  return { file: `anduril.${name}.hex`, name, vendor: 'v', modelNumber: version.split('.')[0], mcu: 'avr32dd20', flashable: 'updi',
    embeddedVersion: version, embeddedModelNumber: version.split('.')[0], verified: true, sha256: '', ...(layout ? { layout } : {}) };
}
function manifest(tag: string, entries: ManifestEntry[]): ReleaseManifest {
  return { schema: 1, tag, releaseDate: null, zip: '', zipSha256: '', source: { release: '', tree: '', license: '' }, entries, modelsWithoutHex: [], hexWithoutModel: [] };
}

/** Catalog whose hex images are given per release/entry name. */
function source(releases: { m: ReleaseManifest; hex: Record<string, number[]> }[]) {
  const fetched: string[] = [];
  const src: CatalogSource = {
    index: async () => ({ schema: 1, releases: releases.map((r) => ({ tag: r.m.tag, releaseDate: null, hexCount: 0, manifest: r.m.tag })) }),
    manifest: async (path) => releases.find((r) => r.m.tag === path)!.m,
    hexImage: async (e, m) => { fetched.push(`${m.tag}/${e.name}`); return Uint8Array.from(releases.find((r) => r.m.tag === m.tag)!.hex[e.name]); },
    layout: async () => LAYOUT,
  };
  return { src, fetched };
}

const FLASH = Uint8Array.from([1, 2, 3, 4, 0xff, 0xff, 0xff, 0xff]);

describe('flashEquals', () => {
  it('compares the bytes of the image only', () => {
    expect(flashEquals(FLASH, Uint8Array.from([1, 2, 3, 4]))).toBe(true);
    expect(flashEquals(FLASH, Uint8Array.from([1, 2, 3, 5]))).toBe(false);
    expect(flashEquals(Uint8Array.from([1]), Uint8Array.from([1, 2]))).toBe(false);
  });
});

describe('matchBuild', () => {
  const newer = manifest('r2', [entry('a', '0281.2026-10-26', 'layouts/a.json'), entry('b', '0453.2026-10-26', 'layouts/b.json')]);
  const older = manifest('r1', [entry('a', '0281.2026-09-12', 'layouts/a.json'), entry('c', '0281.2026-09-12')]);

  it('matches the hex whose bytes equal the flash', async () => {
    const { src, fetched } = source([{ m: newer, hex: { a: [1, 2, 3, 4], b: [9] } }]);
    const r = await matchBuild({ flash: FLASH, versionString: '0281.2026-10-26' }, src);
    expect(r).toMatchObject({ kind: 'matched', entry: { name: 'a' }, manifest: { tag: 'r2' }, layout: LAYOUT });
    expect(fetched).toEqual(['r2/a']);
  });

  it('treats the same version string with other flash as unknown', async () => {
    const { src } = source([{ m: newer, hex: { a: [1, 2, 3, 9], b: [9] } }]);
    expect(await matchBuild({ flash: FLASH, versionString: '0281.2026-10-26' }, src)).toEqual({ kind: 'unknown', reason: 'no-match' });
  });

  it('finds a match in a release other than the newest', async () => {
    const { src } = source([{ m: newer, hex: { a: [7], b: [9] } }, { m: older, hex: { a: [1, 2, 3, 4], c: [1] } }]);
    expect(await matchBuild({ flash: FLASH, versionString: '0281.2026-09-12' }, src)).toMatchObject({ kind: 'matched', manifest: { tag: 'r1' } });
  });

  it('reports an equal hex without layout as unknown', async () => {
    const { src } = source([{ m: older, hex: { a: [5], c: [1, 2, 3, 4] } }]);
    expect(await matchBuild({ flash: FLASH, versionString: '0281.2026-09-12' }, src)).toMatchObject({ kind: 'unknown', reason: 'no-layout', entry: { name: 'c' } });
  });

  it('is unknown without a version string and fetches nothing', async () => {
    const { src, fetched } = source([{ m: newer, hex: { a: [1, 2, 3, 4], b: [] } }]);
    expect(await matchBuild({ flash: FLASH, versionString: null }, src)).toEqual({ kind: 'unknown', reason: 'no-version' });
    expect(fetched).toEqual([]);
  });

  it('never matches the combined layout (add-favourite-settings 1.3)', async () => {
    const m = { ...manifest('r2', [entry('a', '0281.2026-10-26', 'settings-combined.json')]), settingsCombined: 'settings-combined.json' };
    const src: CatalogSource = {
      ...source([{ m, hex: { a: [1, 2, 3, 4] } }]).src,
      layout: async () => ({ ...LAYOUT, combined: true }),
    };
    expect(await matchBuild({ flash: FLASH, versionString: '0281.2026-10-26' }, src)).toMatchObject({ kind: 'unknown', reason: 'no-layout', entry: { name: 'a' } });
  });

  it('ignores settingsCombined of a release when matching entries', async () => {
    const m = { ...newer, settingsCombined: 'settings-combined.json' };
    const loaded: string[] = [];
    const src: CatalogSource = { ...source([{ m, hex: { a: [1, 2, 3, 4], b: [9] } }]).src, layout: async (_m, p) => { loaded.push(p); return LAYOUT; } };
    expect(await matchBuild({ flash: FLASH, versionString: '0281.2026-10-26' }, src)).toMatchObject({ kind: 'matched', entry: { name: 'a' } });
    expect(loaded).toEqual(['layouts/a.json']);
  });
});
