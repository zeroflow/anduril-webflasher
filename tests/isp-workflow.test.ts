import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ISP_NO_MODEL_NOTICE, ISP_NO_SERIAL_NOTICE, ISP_READ_ONLY, chipIdOf, SERIAL_UNREADABLE_NOTICE, Workflow, type WorkflowDeps } from '../src/workflow/machine';
import { MemoryLibrary } from '../src/lib/library';
import { buildBackupZip } from '../src/lib/backup';
import { unzipSync } from 'fflate';
import { TARGET_NOT_ANSWERING } from '../src/workflow/usbasp-programmer';
import { fakeProgrammerFromUrl } from '../src/dev-fake';
import { FakeProgrammer, type FakeOptions } from '../src/workflow/fake-programmer';
import { isBrowserFlashable, type ReleaseManifest } from '../src/lib/manifest';

const ROOT = join(__dirname, '..', 'public');
const manifest = JSON.parse(readFileSync(join(ROOT, 'releases/r2026-10-26/manifest.json'), 'utf8')) as ReleaseManifest;

/** A flash image with an Anduril version string at 0x80. */
function firmware(version: string, size = 0x1000): Uint8Array {
  const img = new Uint8Array(size).fill(0x5a);
  img.set(new TextEncoder().encode(`${version}\0`), 0x80);
  return img;
}

function setup(opts: FakeOptions, extra: Partial<WorkflowDeps> = {}) {
  const fake = new FakeProgrammer(opts);
  const wf = new Workflow({
    programmer: async () => fake,
    loadHex: async () => new Uint8Array(0),
    now: () => new Date(2026, 11, 11, 7, 0, 0),
    autoBackup: true,
    ...extra,
  });
  wf.setManifest(manifest);
  return { wf, fake };
}

describe('ISP lights: catalog stays download-only in stage 1 (task 2.3)', () => {
  it('keeps attiny85 and attiny1634 entries out of browser flashing', () => {
    const isp = manifest.entries.filter((e) => e.mcu === 'attiny85' || e.mcu === 'attiny1634');
    expect(isp.length).toBeGreaterThan(0);
    expect(isp.some(isBrowserFlashable)).toBe(false);
  });

  it('identifies an attiny85 light as not flashable in the browser, with model and date', async () => {
    const t = setup({ mcu: 'attiny85', flash: firmware('0111.2025-01-01') });
    await t.wf.connect();
    expect(t.wf.state.identification).toMatchObject({ kind: 'not-flashable', version: { modelNumber: '0111', buildDate: '2025-01-01' }, entry: { modelNumber: '0111' } });
    expect(t.wf.state.selected).toBeNull();
    expect(t.wf.choices()).toEqual([]);
  });

  it('identifies the legacy version string of the spike light (0113, attiny1634)', async () => {
    const t = setup({ mcu: 'attiny1634', flash: firmware('202112130113') });
    await t.wf.connect();
    expect(t.wf.state.identification).toMatchObject({ kind: 'not-flashable', version: { modelNumber: '0113', buildDate: '2021-12-13' } });
    expect(t.wf.state.backup?.modelNumber).toBe('0113');
  });
});


describe('ISP lights: read path on the fake (task 4.2)', () => {
  it('backs up flash, EEPROM, fuses and lock, without a user row', async () => {
    const t = setup({ mcu: 'attiny85', flash: firmware('0111.2025-01-01'), eeprom: new Uint8Array([7, 8]), fuses: new Uint8Array([0x62, 0xdf, 0xff]) });
    await t.wf.connect();
    const b = t.wf.state.backup!;
    expect(Object.keys(b.sections)).toEqual(['flash', 'eeprom', 'fuses', 'lock']);
    expect(b.sections.flash.data).toHaveLength(0x2000);
    expect(b.sections.eeprom.data).toHaveLength(512);
    expect(b.sections.eeprom.data.subarray(0, 2)).toEqual(new Uint8Array([7, 8]));
    expect(b.sections.fuses.data).toEqual(new Uint8Array([0x62, 0xdf, 0xff]));
    expect(b.sections.lock!.data).toEqual(new Uint8Array([0xff]));
    expect(b.sections.userrow).toBeUndefined();
    expect(b.serial).toBeNull();
  });

  it('reads no serial number and says the MCU has none (not that reading failed)', async () => {
    const t = setup({ mcu: 'attiny1634', flash: firmware('202112130113') });
    await t.wf.connect();
    expect(t.wf.state.device).toEqual({ mcu: 'attiny1634', signature: '1E 94 12', serial: null });
    expect(t.wf.state.notice).toEqual({ level: 'info', text: ISP_NO_SERIAL_NOTICE });
    expect(t.wf.state.notice?.text).not.toBe(SERIAL_UNREADABLE_NOTICE);
  });

  it('keeps the backup in the library under MCU plus model number (D8)', async () => {
    const library = new MemoryLibrary();
    const t = setup({ mcu: 'attiny1634', flash: firmware('202112130113') }, { library });
    await t.wf.connect();
    expect(t.wf.state.library).toMatchObject({ stored: 'added', error: null });
    expect(t.wf.state.library!.chip).toMatchObject({ chipId: 'attiny1634:model-0113', mcu: 'attiny1634', serial: null, modelNumber: '0113', name: null });
    expect(t.wf.state.library!.states.map((s) => s.contentId)).toEqual([t.wf.state.library!.current]);
    expect(chipIdOf(t.wf.state.device!, '0113')).toBe('attiny1634:model-0113');
  });

  it('puts a second light of the same model into the same group, and another model into its own', async () => {
    const library = new MemoryLibrary();
    await setup({ mcu: 'attiny1634', flash: firmware('202112130113') }, { library }).wf.connect();
    await setup({ mcu: 'attiny1634', flash: firmware('202112130113'), eeprom: new Uint8Array([1]) }, { library }).wf.connect();
    await setup({ mcu: 'attiny1634', flash: firmware('0273.2024-04-20') }, { library }).wf.connect();
    expect((await library.chips()).map((c) => c.chipId).sort()).toEqual(['attiny1634:model-0113', 'attiny1634:model-0273']);
    expect(await library.states('attiny1634:model-0113')).toHaveLength(2);
  });

  it('does not keep a backup without a model number, and says why', async () => {
    const library = new MemoryLibrary();
    const t = setup({ mcu: 'attiny85', flash: new Uint8Array(0x2000).fill(0x11) }, { library });
    await t.wf.connect();
    expect(t.wf.state.backup).not.toBeNull();
    expect(t.wf.state.library).toBeNull();
    expect(t.wf.state.notice).toEqual({ level: 'info', text: ISP_NO_MODEL_NOTICE });
    expect(await library.chips()).toEqual([]);
  });

  it('refuses to name a model group', async () => {
    const library = new MemoryLibrary();
    await setup({ mcu: 'attiny1634', flash: firmware('202112130113') }, { library }).wf.connect();
    await expect(library.rename('attiny1634:model-0113', 'D4v2')).rejects.toThrow(/cannot be named/);
  });

  it('reports a read-protected light as locked and offers no erase', async () => {
    const t = setup({ mcu: 'attiny85', locked: true });
    await t.wf.connect();
    expect(t.wf.state.phase).toEqual({ name: 'locked', protocol: 'isp', family: undefined, nvm: undefined });
    expect(t.wf.state.backup).toBeNull();
    await expect(t.wf.confirmEraseLocked()).rejects.toThrow(ISP_READ_ONLY);
    expect(t.fake.log).not.toContain('chipErase');
  });

  it('reports a target that does not answer with the pogo hint', async () => {
    const t = setup({ mcu: 'attiny1634', absent: true });
    await t.wf.connect();
    expect(t.wf.state.phase).toEqual({ name: 'no-device', error: TARGET_NOT_ANSWERING, protocol: 'isp' });
  });

  it('offers neither flashing nor restore', async () => {
    const t = setup({ mcu: 'attiny85', flash: firmware('0111.2025-01-01') });
    await t.wf.connect();
    expect(t.wf.flashBlocker()).toBe(ISP_READ_ONLY);
    await expect(t.wf.flash()).rejects.toThrow(ISP_READ_ONLY);
    await expect(t.wf.restoreSessionBackup()).rejects.toThrow(ISP_READ_ONLY);
    const zip = buildBackupZip(t.wf.state.backup!);
    await expect(t.wf.restoreFile(zip.name, zip.bytes)).rejects.toThrow(ISP_READ_ONLY);
    expect(t.fake.log.some((l) => l.startsWith('write') || l === 'chipErase')).toBe(false);
  });

  it('saves a backup ZIP with flash, EEPROM, fuses and lock hex files', async () => {
    const t = setup({ mcu: 'attiny85', flash: firmware('0111.2025-01-01') });
    await t.wf.connect();
    const zip = buildBackupZip(t.wf.state.backup!);
    expect(zip.name).toBe('0111_attiny85_20261211-070000.zip');
    expect(Object.keys(unzipSync(zip.bytes)).sort()).toEqual(['backup.json', 'eeprom.hex', 'flash.hex', 'fuses.hex', 'lock.hex']);
  });
});

describe('dev path ?fake=<isp mcu> (task 4.1)', () => {
  it('walks connect, backup and identify for ?fake=attiny85&model=0111&date=2025-01-01', async () => {
    const programmer = fakeProgrammerFromUrl('?fake=attiny85&model=0111&date=2025-01-01')!;
    const wf = new Workflow({ programmer, loadHex: async () => new Uint8Array(0), autoBackup: true });
    wf.setManifest(manifest);
    await wf.connect();
    expect(wf.state.device?.mcu).toBe('attiny85');
    expect(wf.state.backup?.sections.lock).toBeDefined();
    expect(wf.state.identification).toMatchObject({ kind: 'not-flashable', version: { modelNumber: '0111' } });
  });

  it('accepts a legacy version string for ?fake=attiny1634', async () => {
    const programmer = fakeProgrammerFromUrl('?fake=attiny1634&version=202112130113')!;
    const wf = new Workflow({ programmer, loadHex: async () => new Uint8Array(0), autoBackup: true });
    wf.setManifest(manifest);
    await wf.connect();
    expect(wf.state.identification).toMatchObject({ kind: 'not-flashable', version: { modelNumber: '0113', buildDate: '2021-12-13' } });
  });
});
