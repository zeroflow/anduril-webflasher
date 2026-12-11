import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Workflow, type SettingsState } from '../src/workflow/machine';
import { isExperimentalMcu } from '../src/lib/mcu';
import { FakeProgrammer, type FakeOptions } from '../src/workflow/fake-programmer';
import type { CatalogSource } from '../src/lib/build-match';
import type { EepromLayout, ManifestEntry, ReleaseIndex, ReleaseManifest } from '../src/lib/manifest';
import { parseIntelHex } from '../src/lib/ihex';
import { defaultsOf } from '../src/lib/settings';

const ROOT = join(__dirname, '..', 'public');
const json = <T>(p: string) => JSON.parse(readFileSync(join(ROOT, p), 'utf8')) as T;
const catalog: CatalogSource = {
  index: async () => json<ReleaseIndex>('releases.json'),
  manifest: async (p) => json<ReleaseManifest>(p),
  hexImage: async (e, m) => parseIntelHex(readFileSync(join(ROOT, 'releases', m.tag, 'hex', e.file), 'utf8')).data,
  layout: async (m, p) => json<EepromLayout>(`releases/${m.tag}/${p}`),
};
const manifest = json<ReleaseManifest>('releases/r2026-10-26/manifest.json');
const entry = (name: string) => manifest.entries.find((e) => e.name === name)!;
const image = (e: ManifestEntry) => parseIntelHex(readFileSync(join(ROOT, 'releases', manifest.tag, 'hex', e.file), 'utf8')).data;
const LUME = entry('hank-lume-x1');
const layout = json<EepromLayout>('releases/r2026-10-26/layouts/hank-lume-x1.json');
const idx = (name: string) => layout.fields.findIndex((f) => f.name === name);

function savedEeprom(size = 256, tweak?: (struct: Uint8Array) => void): Uint8Array {
  const e = new Uint8Array(size).fill(0xff);
  e[0] = 0xa5;
  const s = defaultsOf(layout);
  tweak?.(s);
  e.set(s, 1);
  return e;
}
const offsetOf = (name: string) => layout.fields[idx(name)].offset;

async function connected(opts: FakeOptions) {
  const fake = new FakeProgrammer(opts);
  const wf = new Workflow({ programmer: async () => fake, loadHex: async (e) => image(e), autoBackup: true, catalog });
  wf.setManifest(manifest);
  await wf.connect();
  return { wf, fake };
}
const editable = (s: SettingsState | null) => {
  if (s?.kind !== 'editable') throw new Error(`settings are ${s?.kind}`);
  return s;
};

describe('settings editor in the workflow (add-eeprom-editor 4.1, 4.2)', () => {
  it('offers the settings of a light that runs a release hex', async () => {
    const { wf } = await connected({ mcu: 'avr32dd20', flash: image(LUME), eeprom: savedEeprom() });
    const st = editable(wf.state.settings);
    expect(st).toMatchObject({ entry: { name: 'hank-lume-x1' }, release: 'r2026-10-26', saved: true });
    expect(st.current[idx('ramp_ceils')]).toEqual([130, 130, 110]);
  });

  it('shows an unknown build read-only with an issue link', async () => {
    const flash = image(LUME).slice();
    flash[0x2000] ^= 1;
    const { wf } = await connected({ mcu: 'avr32dd20', flash, eeprom: savedEeprom() });
    const s = wf.state.settings;
    expect(s).toMatchObject({ kind: 'unknown', reason: 'no-match' });
    expect(s?.kind === 'unknown' && s.issueUrl).toMatch(/^https:\/\/github\.com\/zeroflow\/anduril-webflasher\/issues\/new\?/);
  });

  it('shows nothing for an empty light', async () => {
    const { wf } = await connected({ mcu: 'avr32dd20' });
    expect(wf.state.settings).toBeNull();
  });

  it('writes one changed byte after confirmation, verifies, and shows the result', async () => {
    const { wf, fake } = await connected({ mcu: 'avr32dd20', flash: image(LUME), eeprom: savedEeprom() });
    wf.editSetting(idx('ramp_ceils'), 0, '120');
    expect(wf.settingsChanges().map((c) => `${c.label}: ${c.old} → ${c.new}`)).toEqual(['ramp_ceils[0]: 130 → 120']);
    wf.reviewSettings();
    expect(editable(wf.state.settings).confirming).toHaveLength(1);
    await wf.writeSettings();
    expect(fake.eepromWrites).toEqual(['6:1']);
    expect(wf.state.phase.name).toBe('ready');
    const st = editable(wf.state.settings);
    expect(st.current[idx('ramp_ceils')][0]).toBe(120);
    expect(st.confirming).toBeNull();
    expect(wf.state.notice?.text).toMatch(/Settings written and verified \(1 change\)/);
    // the session backup is still the copy from before the write
    expect(wf.state.backup!.sections.eeprom.data[6]).toBe(130);
  });

  it('cancelling the confirmation writes nothing and keeps the edits', async () => {
    const { wf, fake } = await connected({ mcu: 'avr32dd20', flash: image(LUME), eeprom: savedEeprom() });
    wf.editSetting(idx('ramp_ceils'), 0, '120');
    wf.reviewSettings();
    wf.cancelSettingsWrite();
    expect(fake.eepromWrites).toEqual([]);
    expect(editable(wf.state.settings).inputs[idx('ramp_ceils')][0]).toBe('120');
  });

  it('refuses invalid values and empty change lists', async () => {
    const { wf } = await connected({ mcu: 'avr32dd20', flash: image(LUME), eeprom: savedEeprom() });
    expect(() => wf.reviewSettings()).toThrow(/Nothing to write/);
    wf.editSetting(idx('ramp_ceils'), 0, '300');
    expect(wf.editedValues()).toBeNull();
    expect(() => wf.reviewSettings()).toThrow(/Correct the marked values/);
  });

  it('writes struct then marker on a light without saved settings', async () => {
    const { wf, fake } = await connected({ mcu: 'avr32dd20', flash: image(LUME) });
    expect(editable(wf.state.settings).saved).toBe(false);
    wf.editSetting(idx('ramp_ceils'), 0, '120');
    wf.reviewSettings();
    await wf.writeSettings();
    expect(fake.eepromWrites[fake.eepromWrites.length - 1]).toBe('0:1');
    expect(fake.eepromWrites).toHaveLength(66);
    expect(editable(wf.state.settings).saved).toBe(true);
  });

  it('reports a read-back mismatch with the first differing field', async () => {
    const { wf, fake } = await connected({ mcu: 'avr32dd20', flash: image(LUME), eeprom: savedEeprom() });
    fake.corruptEepromWrites = true;
    wf.editSetting(idx('ramp_ceils'), 0, '120');
    wf.reviewSettings();
    await wf.writeSettings();
    expect(wf.state.phase).toMatchObject({ name: 'settings-failed', kind: 'verify' });
    expect(wf.state.phase.name === 'settings-failed' && wf.state.phase.error).toMatch(/first at ramp_ceils\[0\].*backup taken before/);
  });

  it('reports a lost connection, and a reconnect reads a new backup', async () => {
    const { wf, fake } = await connected({ mcu: 'avr32dd20', flash: image(LUME), eeprom: savedEeprom(), serial: '0102030405060708090a0b0c0d0e0f10' });
    fake.failEepromWriteAfter = 0;
    wf.editSetting(idx('ramp_ceils'), 0, '120');
    wf.reviewSettings();
    await wf.writeSettings();
    expect(wf.state.phase).toMatchObject({ name: 'settings-failed', kind: 'connection' });
    const before = wf.state.backup;
    await wf.connect();
    expect(wf.state.backup).not.toBe(before);
    expect(editable(wf.state.settings).inputs[idx('ramp_ceils')][0]).toBe('130');
  });

  it('discards edits on a reconnect to the same chip', async () => {
    const { wf } = await connected({ mcu: 'avr32dd20', flash: image(LUME), eeprom: savedEeprom(), serial: '0102030405060708090a0b0c0d0e0f10' });
    wf.editSetting(idx('ramp_ceils'), 0, '120');
    await wf.connect();
    expect(editable(wf.state.settings).inputs[idx('ramp_ceils')][0]).toBe('130');
  });

  it('hides the editor after a flash write', async () => {
    const { wf } = await connected({ mcu: 'avr32dd20', flash: image(LUME), eeprom: savedEeprom() });
    await wf.restoreSessionBackup();
    expect(wf.state.settings).toBeNull();
  });
});

describe('settings by meaning in the workflow (add-settings-semantics 4.1)', () => {
  it('confirms a packed aux change by meaning', async () => {
    const eeprom = savedEeprom(256, (st) => { st[offsetOf('auxrgb_off_mode')] = 16; });
    const { wf, fake } = await connected({ mcu: 'avr32dd20', flash: image(LUME), eeprom });
    wf.editSettingControl(idx('auxrgb_off_mode'), 0, { hi: 0 });
    expect(editable(wf.state.settings).inputs[idx('auxrgb_off_mode')][0]).toBe('0');
    wf.reviewSettings();
    expect(editable(wf.state.settings).confirming!.map((c) => c.text)).toEqual([
      { label: 'Aux LEDs while off', name: 'auxrgb_off_mode', from: 'low, red', to: 'off' },
    ]);
    await wf.writeSettings();
    expect(fake.eepromWrites).toEqual([`${1 + offsetOf('auxrgb_off_mode')}:1`]);
    expect(editable(wf.state.settings).current[idx('auxrgb_off_mode')][0]).toBe(0);
  });

  it('keeps an unnamed colour when another field is written', async () => {
    const eeprom = savedEeprom(256, (st) => { st[offsetOf('auxrgb_off_mode')] = 15; });
    const { wf, fake } = await connected({ mcu: 'avr32dd20', flash: image(LUME), eeprom });
    wf.editSetting(idx('ramp_ceils'), 0, '120');
    wf.reviewSettings();
    expect(editable(wf.state.settings).confirming!.map((c) => c.text.name)).toEqual(['ramp_ceils[0]']);
    await wf.writeSettings();
    expect(fake.eepromWrites).toEqual(['6:1']);
    expect(editable(wf.state.settings).current[idx('auxrgb_off_mode')][0]).toBe(15);
  });

  it('edits nibbles and mask bits from controls, keeping the rest', async () => {
    const eeprom = savedEeprom(256, (st) => { st[offsetOf('auxrgb_off_mode')] = 0x0f; });
    const { wf } = await connected({ mcu: 'avr32dd20', flash: image(LUME), eeprom });
    const aux = idx('auxrgb_off_mode');
    wf.editSettingControl(aux, 0, { hi: 1 });
    expect(editable(wf.state.settings).inputs[aux][0]).toBe(String(0x1f));
    expect(wf.editedValues()).not.toBeNull(); // the unnamed colour is kept, so the value is valid
    wf.editSettingControl(aux, 0, { lo: 4 });
    expect(editable(wf.state.settings).inputs[aux][0]).toBe(String(0x14));
    const mask = idx('channel_modes_enabled');
    const before = editable(wf.state.settings).current[mask][0];
    wf.editSettingControl(mask, 0, { bit: 1, on: !(before & 2) });
    expect(Number(editable(wf.state.settings).inputs[mask][0])).toBe(before ^ 2);
    wf.editSettingControl(idx('strobe_type'), 0, { set: 3 });
    expect(wf.settingsChanges().map((c) => c.label)).toEqual(['channel_modes_enabled', 'strobe_type', 'auxrgb_off_mode']);
  });

  it('refuses a level above the ramp size', async () => {
    const { wf } = await connected({ mcu: 'avr32dd20', flash: image(LUME), eeprom: savedEeprom() });
    wf.editSetting(idx('ramp_ceils'), 0, '160');
    expect(wf.editedValues()).toBeNull();
    expect(() => wf.reviewSettings()).toThrow(/Correct the marked values/);
  });
});

describe('ISP settings are editable, marked experimental (add-settings-semantics 4.2)', () => {
  it('writes the settings of an attiny1634 light', async () => {
    const isp = manifest.entries.find((e) => e.mcu === 'attiny1634' && e.layout)!;
    const ispLayout = json<EepromLayout>(`releases/r2026-10-26/${isp.layout}`);
    const eeprom = new Uint8Array(256).fill(0xff);
    eeprom[0] = 0xa5;
    eeprom.set(defaultsOf(ispLayout), 1);
    const { wf, fake } = await connected({ mcu: 'attiny1634', flash: image(isp), eeprom });
    expect(isExperimentalMcu('attiny1634')).toBe(true);
    const ceil = ispLayout.fields.findIndex((f) => f.name === 'ramp_ceils');
    wf.editSetting(ceil, 0, String(editable(wf.state.settings).current[ceil][0] - 1));
    wf.reviewSettings();
    await wf.writeSettings();
    expect(fake.eepromWrites).toEqual([`${1 + ispLayout.fields[ceil].offset}:1`]);
    expect(wf.state.notice?.text).toMatch(/written and verified/);
  });
});
