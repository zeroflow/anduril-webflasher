/** Power texts for attiny85 lights over ISP (add-t85-isp-power-warning). */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import { Workflow } from '../src/workflow/machine';
import { WizardView } from '../src/ui/wizard-view';
import { statusCell } from '../src/ui/catalog-view';
import { catalogRows } from '../src/ui/catalog-model';
import { MemoryLibrary } from '../src/lib/library';
import { FakeProgrammer, type FakeOptions } from '../src/workflow/fake-programmer';
import { parseIntelHex } from '../src/lib/ihex';
import type { EepromLayout, ManifestEntry, ReleaseIndex, ReleaseManifest } from '../src/lib/manifest';
import type { CatalogSource } from '../src/lib/build-match';

const PUB = join(__dirname, '..', 'public');
const json = <T>(p: string) => JSON.parse(readFileSync(join(PUB, p), 'utf8')) as T;
const manifest = json<ReleaseManifest>('releases/r2026-10-26/manifest.json');
const entry = (name: string) => manifest.entries.find((e) => e.name === name)!;
const hexOf = (e: ManifestEntry, tag = manifest.tag) => parseIntelHex(readFileSync(join(PUB, 'releases', tag, 'hex', e.file), 'utf8')).data;
const catalog: CatalogSource = {
  index: async () => json<ReleaseIndex>('releases.json'),
  layoutIndex: async () => ({ schema: 1, releases: [] }),
  manifest: async (p) => json<ReleaseManifest>(p),
  hexImage: async (e, m) => hexOf(e, m.tag),
  layout: async (m, p) => json<EepromLayout>(`releases/${m.tag}/${p}`),
};
const T85 = entry('hank-emisar-d4s');
const T1634 = entry('hank-emisar-d4sv2');
const LINK = 'href="hardware.html#isp-power"';
const CAUSE = 'Likely cause: USB power.';
const CAUTION = 'USB power from the USBasp alone can break the connection';

function setup(opts: FakeOptions, autoBackup = true) {
  const fake = new FakeProgrammer(opts);
  const wf = new Workflow({ programmer: async () => fake, loadHex: async (e) => hexOf(e), autoBackup, library: new MemoryLibrary(), catalog });
  wf.setManifest(manifest);
  const root = { addEventListener() {}, innerHTML: '', querySelector: () => null } as unknown as HTMLElement;
  const view = new WizardView(root, wf, { serialSupported: true, usbSupported: true, onError: () => {} });
  return { fake, wf, out: () => view.markup(wf.state) };
}
const LIGHTS = [
  { mcu: 'attiny85', e: T85, power: true },
  { mcu: 'attiny1634', e: T1634, power: false },
] as const;

describe('catalog', () => {
  const cell = (e: ManifestEntry) => statusCell(catalogRows(manifest).find((r) => r.key === e.file)!).html;
  it('attiny85 rows carry the power note with its link, attiny1634 rows do not (2.1)', () => {
    expect(cell(T85)).toContain('Needs a USBasp.');
    expect(cell(T85)).toContain('Needs a current-limited supply while flashing');
    expect(cell(T85)).toContain(LINK);
    expect(cell(T85)).toContain('use this hex');
    expect(cell(T1634)).toContain('Needs a USBasp.');
    expect(cell(T1634)).not.toContain('supply');
  });
  it('every attiny85 row has it, and no other row', () => {
    for (const r of catalogRows(manifest).filter((x) => x.status === 'experimental' || x.status === 'flashable'))
      expect(statusCell(r).html.includes(LINK), r.name).toBe(r.mcu === 'attiny85');
  });
});

describe.each(LIGHTS)('wizard: $mcu', ({ mcu, e, power }) => {
  it('caution in the flash step, flash key enabled and no question (3.1)', async () => {
    const t = setup({ mcu, flash: hexOf(e) });
    await t.wf.connect();
    const flash = /<h3 aria-labelledby="flash-step-h">[\s\S]*?<\/section>/.exec(t.out())![0];
    expect(/<div class="notice caution">(?:(?!<\/div>)[\s\S])*can break the connection(?:(?!<\/div>)[\s\S])*isp-power/.test(flash)).toBe(power);
    expect(flash).toMatch(/data-action="flash" >/);
    await t.wf.flash();
    expect(t.wf.state.phase.name).toBe('verified');
  });

  it('caution in the settings confirmation; confirming writes (3.2)', async () => {
    const t = setup({ mcu, flash: hexOf(e) });
    await t.wf.connect();
    const layout = json<EepromLayout>(`releases/${manifest.tag}/${e.layout}`);
    t.wf.editSetting(layout.fields.findIndex((f) => f.name === 'ramp_ceils'), 0, '110');
    t.wf.reviewSettings();
    const all = t.out();
    const from = all.indexOf('<div class="confirm" role="alert" tabindex="-1">');
    const confirm = all.slice(from, all.indexOf('data-action="write-settings"', from));
    expect(from).toBeGreaterThan(0);
    expect(confirm.includes(CAUTION)).toBe(power);
    expect(confirm.includes(LINK)).toBe(power);
    await t.wf.writeSettings();
    expect(t.out()).toContain('Settings written and verified (1 change)');
  });

  it('interrupted flash: cause besides the advice (4.1)', async () => {
    const t = setup({ mcu, flash: hexOf(e) });
    await t.wf.connect();
    t.fake.failWriteAfter = 3;
    await t.wf.flash();
    const result = /<div class="result bad"[\s\S]*?<\/div>/.exec(t.out())![0];
    expect(result).toContain('Flashing was interrupted');
    expect(result.includes(CAUSE)).toBe(power);
    expect(result.includes(LINK)).toBe(power);
    expect(result).toContain('data-action="connect"');
    expect(result).toContain('Press the adapter on and reconnect.');
    expect(t.out()).toContain('data-action="download-backup"');
  });

  it('failed verify: no power cause (4.1)', async () => {
    const t = setup({ mcu, flash: hexOf(e) });
    await t.wf.connect();
    t.fake.corruptWrites = true;
    await t.wf.flash();
    expect(t.out()).toContain('Verify failed');
    expect(t.out()).not.toContain(CAUSE);
  });

  it('interrupted settings write (4.2)', async () => {
    const t = setup({ mcu, flash: hexOf(e) });
    await t.wf.connect();
    const layout = json<EepromLayout>(`releases/${manifest.tag}/${e.layout}`);
    t.wf.editSetting(layout.fields.findIndex((f) => f.name === 'ramp_ceils'), 0, '110');
    t.wf.reviewSettings();
    t.fake.failEepromWriteAfter = 0;
    await t.wf.writeSettings();
    const out = t.out();
    expect(out).toContain('Writing settings was interrupted');
    expect(out.includes(CAUSE)).toBe(power);
    expect(out).toContain('data-action="retry-settings"');
    expect(out).toContain('data-action="connect"');
  });

  it('failed backup read (4.3)', async () => {
    const t = setup({ mcu, flash: hexOf(e) }, false);
    await t.wf.connect();
    t.fake.failReadAfter = 5;
    await t.wf.backup();
    const out = t.out();
    expect(out).toContain('Backup failed');
    expect(out.includes(CAUSE)).toBe(power);
    expect(out.includes(LINK)).toBe(power);
    expect(out).toContain('data-action="backup"');
  });

  it('a locked light is not a lost connection (4.3)', async () => {
    const t = setup({ mcu, locked: true });
    await t.wf.connect();
    expect(t.out()).toContain('The light is locked');
    expect(t.out()).not.toContain(CAUSE);
  });
});

it('attiny85 with unknown firmware shows the caution too (3.3)', async () => {
  const t = setup({ mcu: 'attiny85', flash: new Uint8Array(0x2000).fill(0x11) });
  await t.wf.connect();
  expect(t.wf.state.identification?.kind).toBe('manual');
  expect(t.out()).toContain(CAUTION);
});

describe('hardware help', () => {
  const doc = new JSDOM(readFileSync(join(__dirname, '..', 'hardware.html'), 'utf8')).window.document;
  it('has the section the links point to (1.1)', () => {
    expect(doc.getElementById('isp-power')?.tagName).toBe('H3');
  });
  it('names the pads of each generation and the clip (1.2)', () => {
    const text = doc.body.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('Emisar D4S has 2×3 pads. It is the only attiny85 light with programming pads');
    expect(text).toContain('4+2 pads of D4v2-generation boards (attiny1634)');
    expect(text).toContain('SOIC-8 clip');
    expect(text).not.toContain('D4S-era');
  });
});
