import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ISP_NO_MODEL_NOTICE, ISP_NO_SERIAL_NOTICE, chipIdOf, recoveryNotice, SERIAL_UNREADABLE_NOTICE, Workflow, type WorkflowDeps } from '../src/workflow/machine';
import { MemoryLibrary } from '../src/lib/library';
import { buildBackupZip } from '../src/lib/backup';
import { unzipSync } from 'fflate';
import { TARGET_NOT_ANSWERING } from '../src/workflow/usbasp-programmer';
import { fakeProgrammerFromUrl } from '../src/dev-fake';
import { FakeProgrammer, type FakeOptions } from '../src/workflow/fake-programmer';
import { isBrowserFlashable, type ManifestEntry, type ReleaseManifest } from '../src/lib/manifest';
import { parseIntelHex, toIntelHex } from '../src/lib/ihex';

const ROOT = join(__dirname, '..', 'public');
const manifest = JSON.parse(readFileSync(join(ROOT, 'releases/r2026-10-26/manifest.json'), 'utf8')) as ReleaseManifest;
const hexOf = (e: ManifestEntry) => parseIntelHex(readFileSync(join(ROOT, 'releases', manifest.tag, 'hex', e.file), 'utf8')).data;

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
    loadHex: async (e) => hexOf(e),
    now: () => new Date(2026, 11, 11, 7, 0, 0),
    autoBackup: true,
    ...extra,
  });
  wf.setManifest(manifest);
  return { wf, fake };
}

describe('ISP lights: catalog is flashable over a USBasp (add-isp-flashing 3.1)', () => {
  it('offers attiny85 and attiny1634 entries for browser flashing', () => {
    const isp = manifest.entries.filter((e) => e.mcu === 'attiny85' || e.mcu === 'attiny1634');
    expect(isp).toHaveLength(59);
    expect(isp.every((e) => e.flashable === 'isp' && isBrowserFlashable(e))).toBe(true);
  });

  it('identifies an attiny85 light with model 0111, and selects its hex', async () => {
    const t = setup({ mcu: 'attiny85', flash: firmware('0111.2025-01-01') });
    await t.wf.connect();
    expect(t.wf.state.identification).toMatchObject({ kind: 'identified', version: { modelNumber: '0111', buildDate: '2025-01-01' }, entry: { modelNumber: '0111' } });
    expect(t.wf.state.selected?.modelNumber).toBe('0111');
    expect(t.wf.choices().length).toBeGreaterThan(0);
    expect(t.wf.choices().every((e) => e.mcu === 'attiny85')).toBe(true);
  });

  it('identifies the legacy version string of the spike light (0113, attiny1634)', async () => {
    const t = setup({ mcu: 'attiny1634', flash: firmware('202112130113') });
    await t.wf.connect();
    expect(t.wf.state.identification).toMatchObject({ kind: 'identified', version: { modelNumber: '0113', buildDate: '2021-12-13' } });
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
    expect(chipIdOf(t.wf.state.device!, { modelNumber: '0113' })).toBe('attiny1634:model-0113');
  });

  it('puts a second light of the same model into the same group, and another model into its own', async () => {
    const library = new MemoryLibrary();
    await setup({ mcu: 'attiny1634', flash: firmware('202112130113') }, { library }).wf.connect();
    await setup({ mcu: 'attiny1634', flash: firmware('202112130113'), eeprom: new Uint8Array([1]) }, { library }).wf.connect();
    await setup({ mcu: 'attiny1634', flash: firmware('0273.2024-04-20') }, { library }).wf.connect();
    expect((await library.chips()).map((c) => c.chipId).sort()).toEqual(['attiny1634:model-0113', 'attiny1634:model-0273']);
    expect(await library.states('attiny1634:model-0113')).toHaveLength(2);
  });

  it('keeps a backup without a model number in the MCU\'s unidentified group and links the light to it (keep-unidentified-backups 2.1)', async () => {
    const library = new MemoryLibrary();
    const t = setup({ mcu: 'attiny85', flash: new Uint8Array(0x2000).fill(0x11) }, { library });
    await t.wf.connect();
    expect(t.wf.state.backup).toMatchObject({ modelNumber: null, serial: null });
    expect(t.wf.state.library).toMatchObject({ stored: 'added', error: null });
    expect(t.wf.state.library!.chip).toMatchObject({ chipId: 'attiny85:unidentified', serial: null, modelNumber: null, name: null });
    expect(t.wf.state.library!.current).toBe(t.wf.state.library!.states[0].contentId);
    expect(t.wf.state.notice).toEqual({ level: 'info', text: ISP_NO_MODEL_NOTICE });
    expect(ISP_NO_MODEL_NOTICE).toMatch(/is kept in this browser/);
    expect((await library.chips()).map((c) => c.chipId)).toEqual(['attiny85:unidentified']);
    // the same light again: no second state
    await setup({ mcu: 'attiny85', flash: new Uint8Array(0x2000).fill(0x11) }, { library }).wf.connect();
    expect(await library.states('attiny85:unidentified')).toHaveLength(1);
  });

  it.each([
    ['with a model number', firmware('0111.2025-01-01')],
    ['without a model number', new Uint8Array(0x2000).fill(0x11)],
  ])('does not say the backup is kept when storing it failed (%s)', async (_, flash) => {
    const library = new MemoryLibrary();
    library.put = async () => { throw new Error('quota exceeded'); };
    const t = setup({ mcu: 'attiny85', flash }, { library });
    await t.wf.connect();
    expect(t.wf.state.library!.error).toMatch(/was not kept in this browser: quota exceeded/);
    expect(t.wf.state.notice).toMatchObject({ level: 'info', text: expect.stringContaining('no serial number') });
    expect(t.wf.state.notice!.text).not.toMatch(/kept/);
  });

  it('links an ISP light to no entry before its backup is read', async () => {
    const t = setup({ mcu: 'attiny85', flash: new Uint8Array(0x2000).fill(0x11) }, { library: new MemoryLibrary(), autoBackup: false });
    await t.wf.connect();
    expect(t.wf.state.backup).toBeNull();
    expect(t.wf.state.library).toBeNull();
    expect(chipIdOf(t.wf.state.device!)).toBeNull();
  });

  it('refuses to name a model group', async () => {
    const library = new MemoryLibrary();
    await setup({ mcu: 'attiny1634', flash: firmware('202112130113') }, { library }).wf.connect();
    await expect(library.rename('attiny1634:model-0113', 'D4v2')).rejects.toThrow(/cannot be named/);
  });

  it('reports a target that does not answer with the pogo hint', async () => {
    const t = setup({ mcu: 'attiny1634', absent: true });
    await t.wf.connect();
    expect(t.wf.state.phase).toEqual({ name: 'no-device', error: TARGET_NOT_ANSWERING, protocol: 'isp' });
  });

  it('saves a backup ZIP with flash, EEPROM, fuses and lock hex files', async () => {
    const t = setup({ mcu: 'attiny85', flash: firmware('0111.2025-01-01') });
    await t.wf.connect();
    const zip = buildBackupZip(t.wf.state.backup!);
    expect(zip.name).toBe('0111_attiny85_20261211-070000.zip');
    expect(Object.keys(unzipSync(zip.bytes)).sort()).toEqual(['backup.json', 'eeprom.hex', 'flash.hex', 'fuses.hex', 'lock.hex']);
  });
});

const LIGHT_0273 = () => firmware('0273.2024-04-20', 0x4000);

describe('ISP lights: flash and verify (add-isp-flashing 2.1)', () => {
  it('flashes an identified attiny1634 light, verifies it and reports the fuses unchanged', async () => {
    const t = setup({ mcu: 'attiny1634', flash: LIGHT_0273(), eeprom: new Uint8Array([9, 9]), fuses: new Uint8Array([0xe2, 0xde, 0xff]) });
    await t.wf.connect();
    expect(t.wf.state.selected?.modelNumber).toBe('0273');
    expect(t.wf.flashBlocker()).toBeNull();
    await t.wf.flash();
    expect(t.wf.state.phase).toMatchObject({ name: 'verified', target: { kind: 'update', entry: { modelNumber: '0273' } }, fusesUnchanged: true });
    const hex = hexOf(t.wf.state.selected!);
    expect(t.fake.flashImage().subarray(0, hex.length)).toEqual(hex);
    expect(t.fake.flashImage().subarray(hex.length).every((b) => b === 0xff)).toBe(true);
    expect(t.fake.region('eeprom').every((b) => b === 0xff)).toBe(true); // chip erase clears the settings
    expect(t.fake.region('fuses')).toEqual(new Uint8Array([0xe2, 0xde, 0xff]));
    expect(t.fake.log.filter((l) => l.startsWith('write')).every((l) => l.endsWith(' 32'))).toBe(true);
  });

  it('reports the first differing offset when the read-back differs', async () => {
    const t = setup({ mcu: 'attiny1634', flash: LIGHT_0273() });
    await t.wf.connect();
    t.fake.corruptWrites = true;
    await t.wf.flash();
    expect(t.wf.state.phase).toMatchObject({ name: 'failed', kind: 'verify', error: expect.stringMatching(/^Verify failed at flash offset 0x0:/) });
  });

  it('restores the session backup after a failed verify without asking', async () => {
    const t = setup({ mcu: 'attiny1634', flash: LIGHT_0273() });
    await t.wf.connect();
    t.fake.corruptWrites = true;
    await t.wf.flash();
    t.fake.corruptWrites = false;
    await t.wf.restoreSessionBackup();
    expect(t.wf.state.restorePending).toBeNull();
    expect(t.wf.state.phase).toMatchObject({ name: 'verified', target: { kind: 'restore', label: 'backup from this session' } });
    expect(t.fake.flashImage()).toEqual(LIGHT_0273());
  });
});

describe('ISP lights: restore asks for stored and file backups (add-isp-flashing 2.2)', () => {
  it('asks before restoring a stored state of the model group, naming the source', async () => {
    const library = new MemoryLibrary();
    const t = setup({ mcu: 'attiny1634', flash: LIGHT_0273() }, { library });
    await t.wf.connect();
    await t.wf.flash();
    const before = t.wf.state.library!.states.at(-1)!;
    await t.wf.restoreState(before.contentId);
    expect(t.wf.state.restorePending).toEqual({
      label: expect.stringMatching(/^stored backup of /),
      backupChip: 'stored backup of model 0273',
      connectedChip: 'the connected light',
      unknownOrigin: true,
    });
    expect(t.wf.state.restorePending!.backupChip).not.toMatch(/unknown serial/);
    expect(t.wf.state.phase.name).toBe('verified'); // nothing written yet
    await t.wf.confirmRestore();
    expect(t.wf.state.phase).toMatchObject({ name: 'verified', target: { kind: 'restore' } });
    expect(t.fake.flashImage()).toEqual(LIGHT_0273());
  });

  it('asks before restoring a backup ZIP and a flash hex file, naming the file', async () => {
    const t = setup({ mcu: 'attiny1634', flash: LIGHT_0273() });
    await t.wf.connect();
    const zip = buildBackupZip(t.wf.state.backup!);
    await t.wf.restoreFile(zip.name, zip.bytes);
    expect(t.wf.state.restorePending).toMatchObject({ label: zip.name, backupChip: `file ${zip.name}`, unknownOrigin: true });
    t.wf.cancelRestore();
    const hexName = '0273_attiny1634_20261211-070000_flash.hex';
    await t.wf.restoreFile(hexName, new TextEncoder().encode(toIntelHex(LIGHT_0273())));
    expect(t.wf.state.restorePending).toMatchObject({ label: hexName, backupChip: `file ${hexName}`, unknownOrigin: true });
    expect(t.fake.log.some((l) => l.startsWith('write') || l === 'chipErase')).toBe(false);
    t.wf.cancelRestore();
    expect(t.fake.log.some((l) => l.startsWith('write') || l === 'chipErase')).toBe(false);
  });
});

describe('ISP lights: recovery after a failed write and a reconnect (add-isp-flashing 2.4)', () => {
  it('starts a new session, lists the pre-write backup in the model group and restores it after confirmation', async () => {
    const library = new MemoryLibrary();
    let clock = new Date(2026, 11, 11, 7, 0, 0);
    const t = setup({ mcu: 'attiny1634', flash: LIGHT_0273() }, { library, now: () => clock });
    await t.wf.connect();
    const before = t.wf.state.library!.current!;
    t.fake.failWriteAfter = 100; // the pogo adapter slips after 100 pages (past the version string)
    await t.wf.flash();
    expect(t.wf.state.phase).toMatchObject({ name: 'failed', kind: 'connection' });
    expect(t.fake.flashImage()).not.toEqual(LIGHT_0273());

    clock = new Date(2026, 11, 11, 7, 5, 0);
    await t.wf.connect();
    expect(t.wf.state.backup!.createdAt).toEqual(clock); // a new backup of the half-written light
    expect(t.wf.state.library!.chip?.chipId).toBe('attiny1634:model-0273');
    const ids = t.wf.state.library!.states.map((st) => st.contentId);
    expect(ids).toContain(before);
    expect(t.wf.state.library!.current).not.toBe(before);

    await t.wf.restoreState(before);
    expect(t.wf.state.restorePending).toMatchObject({ backupChip: 'stored backup of model 0273', unknownOrigin: true });
    await t.wf.confirmRestore();
    expect(t.wf.state.phase).toMatchObject({ name: 'verified', target: { kind: 'restore' } });
    expect(t.fake.flashImage()).toEqual(LIGHT_0273());
  });
});

describe('ISP lights: the pre-write model group stays linked after a failed write (add-isp-flashing D4)', () => {
  async function failed(failAfter: number, other?: string, extra: Partial<WorkflowDeps> = {}) {
    const library = new MemoryLibrary();
    const t = setup({ mcu: 'attiny1634', flash: LIGHT_0273() }, { library, ...extra });
    await t.wf.connect();
    const before = t.wf.state.library!.current!;
    if (other) {
      t.wf.select(manifest.entries.find((e) => e.modelNumber === other)!);
      t.wf.confirmOtherModel();
    }
    t.fake.failWriteAfter = failAfter;
    await t.wf.flash();
    return { ...t, library, before };
  }
  async function failedThenReconnected(failAfter: number, other?: string) {
    const t = await failed(failAfter, other);
    expect(t.wf.state.recovery).toEqual({ chipId: 'attiny1634:model-0273', contentId: t.before, mcu: 'attiny1634', modelNumber: '0273', reconnected: false });
    await t.wf.connect();
    expect(t.wf.state.recovery?.reconnected).toBe(true);
    return t;
  }

  it('lists the earlier backup when the write failed before the version string (no model number now)', async () => {
    const t = await failedThenReconnected(3); // version string of 0273 is at offset 112, page 3
    expect(t.wf.state.backup!.modelNumber).toBeNull();
    expect(t.wf.state.library!.chip?.chipId).toBe('attiny1634:model-0273');
    expect(t.wf.state.library!.states.map((st) => st.contentId)).toEqual([t.before]);
    expect(t.wf.state.notice?.text).toBe(recoveryNotice('0273'));
    await t.wf.restoreState(t.before);
    await t.wf.confirmRestore();
    expect(t.wf.state.phase).toMatchObject({ name: 'verified', target: { kind: 'restore' } });
    expect(t.fake.flashImage()).toEqual(LIGHT_0273());
    expect(t.wf.state.recovery).toBeNull();
  });

  it('lists the earlier backup when another model was being flashed, and does not store the half-written backup', async () => {
    const t = await failedThenReconnected(100, '0264');
    expect(t.wf.state.backup!.modelNumber).toBe('0264');
    expect(t.wf.state.library!.chip?.chipId).toBe('attiny1634:model-0273');
    expect(t.wf.state.library!.states.map((st) => st.contentId)).toEqual([t.before]);
    expect(await t.library.states('attiny1634:model-0264')).toEqual([]);
    expect(t.wf.state.notice?.text).toBe(recoveryNotice('0273'));
  });

  it('does not store the half-written backup in the recovery group either (same model)', async () => {
    const t = await failedThenReconnected(100);
    expect(t.wf.state.backup!.modelNumber).toBe('0273');
    expect((await t.library.states('attiny1634:model-0273')).map((st) => st.contentId)).toEqual([t.before]);
  });

  it('"restore backup" after the reconnect restores the pre-write backup, not the half-written one', async () => {
    const t = await failedThenReconnected(100);
    t.fake.corruptWrites = true;
    await t.wf.flash(); // second attempt fails too (verify; the connection stays up)
    expect(t.wf.state.phase).toMatchObject({ name: 'failed', kind: 'verify' });
    t.fake.corruptWrites = false;
    await t.wf.restoreSessionBackup();
    expect(t.wf.state.restorePending).toMatchObject({ backupChip: 'stored backup of model 0273', unknownOrigin: true });
    await t.wf.confirmRestore();
    expect(t.wf.state.phase).toMatchObject({ name: 'verified' });
    expect(t.fake.flashImage()).toEqual(LIGHT_0273());
  });

  it('"restore backup" before the reconnect writes the session backup without asking', async () => {
    const t = await failed(100);
    t.fake.connected = true; // the adapter is pressed on again without reconnecting
    await t.wf.restoreSessionBackup();
    expect(t.wf.state.restorePending).toBeNull();
    expect(t.fake.flashImage()).toEqual(LIGHT_0273());
  });

  it('ends after a verified write, and shows the light\'s own group again', async () => {
    const t = await failedThenReconnected(100, '0264');
    await t.wf.flash(); // 0264 is selected by identification of the half-written light
    expect(t.wf.state.phase.name).toBe('verified');
    expect(t.wf.state.recovery).toBeNull();
    expect(t.wf.state.library?.chip?.chipId ?? null).not.toBe('attiny1634:model-0273');
  });

  it('is not set when only the fuse read after a passing verify fails', async () => {
    const t = setup({ mcu: 'attiny1634', flash: LIGHT_0273() }, { library: new MemoryLibrary() });
    await t.wf.connect();
    const pages = Math.ceil(hexOf(t.wf.state.selected!).length / 32);
    t.fake.failReadAfter = Math.ceil((pages * 32) / 256); // all verify reads pass, the fuse read fails
    await t.wf.flash();
    expect(t.wf.state.phase).toMatchObject({ name: 'failed', kind: 'connection' });
    expect(t.wf.state.recovery).toBeNull();
  });

  it('survives a reconnect that reads as locked or unsupported', async () => {
    const t = await failed(3);
    t.fake.locked = true;
    await t.wf.connect();
    expect(t.wf.state.phase.name).toBe('locked');
    expect(t.wf.state.recovery?.modelNumber).toBe('0273');
    t.fake.locked = false;
    t.fake.signature = new Uint8Array([0xff, 0xff, 0xff]);
    await t.wf.connect();
    expect(t.wf.state.phase.name).toBe('unsupported');
    expect(t.wf.state.recovery?.modelNumber).toBe('0273');
    t.fake.signature = new Uint8Array([0x1e, 0x94, 0x12]);
    await t.wf.connect();
    expect(t.wf.state.library!.states.map((st) => st.contentId)).toEqual([t.before]);
  });

  it('is not set when the pre-write backup was not stored', async () => {
    const library = Promise.reject(new Error('quota'));
    library.catch(() => undefined);
    const t = await failed(100, undefined, { library });
    expect(t.wf.state.recovery).toBeNull();
  });

  it('ends on start over and when a light with another MCU connects', async () => {
    const t = await failedThenReconnected(3);
    await t.wf.startOver();
    expect(t.wf.state.recovery).toBeNull();
    const u = await failedThenReconnected(3);
    (u.wf as unknown as { deps: WorkflowDeps }).deps.programmer = async () => new FakeProgrammer({ mcu: 'attiny85', flash: firmware('0111.2025-01-01') });
    await u.wf.connect();
    expect(u.wf.state.recovery).toBeNull();
  });

  it('keeps the group of the first failure when a second write fails too', async () => {
    const t = await failedThenReconnected(100, '0264');
    t.fake.failWriteAfter = 100;
    await t.wf.flash();
    expect(t.wf.state.recovery?.modelNumber).toBe('0273');
  });

  it('sets no recovery group on UPDI lights', async () => {
    const fake = new FakeProgrammer({ mcu: 'attiny1616', flash: firmware('0631.2025-01-01') });
    const wf = new Workflow({ programmer: async () => fake, loadHex: async (e) => hexOf(e), autoBackup: true, library: new MemoryLibrary() });
    wf.setManifest(manifest);
    await wf.connect();
    fake.failWriteAfter = 5;
    await wf.flash();
    expect(wf.state.recovery).toBeNull();
  });
});

const CUSTOM_T85 = () => new Uint8Array(0x2000).fill(0x11); // custom build: no version string

describe('ISP lights: recovery without a model number (keep-unidentified-backups 2.2)', () => {
  it('keeps the pre-write backup in the unidentified group and restores it after the reconnect', async () => {
    const library = new MemoryLibrary();
    let clock = new Date(2026, 11, 19, 7, 0, 0);
    const t = setup({ mcu: 'attiny85', flash: CUSTOM_T85() }, { library, now: () => clock });
    await t.wf.connect();
    const before = t.wf.state.library!.current!;
    t.wf.select(manifest.entries.find((e) => e.modelNumber === '0111')!);
    t.fake.failWriteAfter = 40;
    await t.wf.flash();
    expect(t.wf.state.phase).toMatchObject({ name: 'failed', kind: 'connection' });
    expect(t.wf.state.recovery).toEqual({ chipId: 'attiny85:unidentified', contentId: before, mcu: 'attiny85', modelNumber: null, reconnected: false });

    clock = new Date(2026, 11, 19, 7, 5, 0);
    await t.wf.connect();
    expect(t.wf.state.recovery?.reconnected).toBe(true);
    expect(t.wf.state.notice?.text).toBe(recoveryNotice(null));
    expect(recoveryNotice(null)).toMatch(/"restore flash" in the top row/); // the key the overview really shows
    expect(recoveryNotice(null)).toMatch(/did not finish\. The backups without a serial or model number from before that write/);
    expect(t.wf.state.library!.chip?.chipId).toBe('attiny85:unidentified');
    expect(t.wf.state.library!.states.map((st) => st.contentId)).toEqual([before]);

    await t.wf.restoreSessionBackup(); // "restore backup from before the write"
    expect(t.wf.state.restorePending).toMatchObject({ unknownOrigin: true, backupChip: expect.stringMatching(/without serial or model number/) });
    await t.wf.confirmRestore();
    expect(t.wf.state.phase).toMatchObject({ name: 'verified', target: { kind: 'restore' } });
    expect(t.fake.flashImage()).toEqual(CUSTOM_T85());
    expect(t.wf.state.recovery).toBeNull();
  });
});

describe('ISP lights: restore from the MCU\'s unidentified group (keep-unidentified-backups 2.3)', () => {
  async function withCustomStored() {
    const library = new MemoryLibrary();
    await setup({ mcu: 'attiny85', flash: CUSTOM_T85() }, { library }).wf.connect();
    const [custom] = await library.states('attiny85:unidentified');
    return { library, custom };
  }

  it('asks, then writes the custom state onto an attiny85 light with model 0111', async () => {
    const { library, custom } = await withCustomStored();
    const t = setup({ mcu: 'attiny85', flash: firmware('0111.2025-01-01', 0x2000) }, { library });
    await t.wf.connect();
    expect(t.wf.state.library!.chip?.chipId).toBe('attiny85:model-0111');
    expect(t.wf.restorableChipIds()).toEqual(['attiny85:model-0111', 'attiny85:unidentified']);
    await t.wf.restoreState(custom.contentId, 'attiny85:unidentified');
    expect(t.wf.state.restorePending).toMatchObject({ unknownOrigin: true, connectedChip: 'the connected light' });
    expect(t.fake.log.some((l) => l.startsWith('write') || l === 'chipErase')).toBe(false);
    await t.wf.confirmRestore();
    expect(t.wf.state.phase).toMatchObject({ name: 'verified', target: { kind: 'restore' } });
    expect(t.fake.flashImage()).toEqual(CUSTOM_T85());
  });

  it('refuses the group on an attiny1634 light, and entries of other lights', async () => {
    const { library, custom } = await withCustomStored();
    const t = setup({ mcu: 'attiny1634', flash: LIGHT_0273() }, { library });
    await t.wf.connect();
    expect(t.wf.restorableChipIds()).toEqual(['attiny1634:model-0273', 'attiny1634:unidentified']);
    await expect(t.wf.restoreState(custom.contentId, 'attiny85:unidentified')).rejects.toThrow(/another light/);
    await expect(t.wf.restoreState(custom.contentId, 'attiny85:model-0111')).rejects.toThrow(/another light/);
    expect(t.wf.state.restorePending).toBeNull();
  });

  it('offers no unidentified group on a UPDI light', async () => {
    const fake = new FakeProgrammer({ mcu: 'attiny1616', flash: firmware('0631.2025-01-01') });
    const wf = new Workflow({ programmer: async () => fake, loadHex: async (e) => hexOf(e), autoBackup: true, library: new MemoryLibrary() });
    wf.setManifest(manifest);
    await wf.connect();
    expect(wf.restorableChipIds()).toEqual([expect.stringMatching(/^attiny1616:/)]);
  });
});

describe('ISP lights: unlocking a locked light (add-isp-flashing 2.3)', () => {
  it('erases after confirmation, reads the lock bits as unlocked and offers flashing without a backup', async () => {
    const t = setup({ mcu: 'attiny85', locked: true });
    await t.wf.connect();
    expect(t.wf.state.phase).toEqual({ name: 'locked', protocol: 'isp', family: undefined, nvm: undefined });
    expect(t.wf.state.backup).toBeNull();
    await t.wf.confirmEraseLocked();
    expect(t.fake.log).toContain('chipErase');
    expect(t.wf.state).toMatchObject({ phase: { name: 'ready' }, lockedPath: true, backup: null, device: { mcu: 'attiny85', serial: null }, notice: null });
    expect(t.wf.state.library).toBeNull();
    t.wf.select(manifest.entries.find((e) => e.modelNumber === '0111')!);
    expect(t.wf.flashBlocker()).toBeNull();
    await t.wf.flash();
    expect(t.wf.state.phase).toMatchObject({ name: 'verified', fusesUnchanged: null });
  });

  it('fails when the lock bits still prevent reading after the erase', async () => {
    const t = setup({ mcu: 'attiny85', locked: true });
    await t.wf.connect();
    t.fake.eraseKeepsLock = true;
    await t.wf.confirmEraseLocked();
    expect(t.wf.state.phase).toEqual({ name: 'no-device', protocol: 'isp', error: expect.stringMatching(/^Erase failed: the lock bits still prevent reading \(lock byte 0xfc\)\. Flash and EEPROM were erased, but the light is still locked/) });
    expect(t.wf.state.lockedPath).toBe(false);
  });

  it('writes nothing when the user declines', async () => {
    const t = setup({ mcu: 'attiny85', locked: true });
    await t.wf.connect();
    t.wf.declineEraseLocked();
    expect(t.wf.state.notice?.text).toMatch(/Nothing was written/);
    expect(t.fake.log).not.toContain('chipErase');
  });
});

describe('FakeProgrammer in ISP mode writes (add-isp-flashing 1.3)', () => {
  it('erases flash, EEPROM and the lock byte to FF and writes pages', async () => {
    const fake = new FakeProgrammer({ mcu: 'attiny1634', flash: firmware('0273.2024-04-20'), eeprom: new Uint8Array([1, 2]), lock: 0xfc, locked: true });
    await fake.connect();
    await fake.chipErase();
    expect(fake.locked).toBe(false);
    expect(fake.region('flash').every((b) => b === 0xff)).toBe(true);
    expect(fake.region('eeprom').every((b) => b === 0xff)).toBe(true);
    expect(fake.region('lock')).toEqual(new Uint8Array([0xff]));
    await fake.writeFlashPage(0x20, new Uint8Array(32).fill(0x42));
    expect(fake.flashImage().subarray(0x20, 0x40).every((b) => b === 0x42)).toBe(true);
  });

  it('keeps the lock byte with eraseKeepsLock, and still reads signature and lock while locked', async () => {
    const fake = new FakeProgrammer({ mcu: 'attiny85', locked: true });
    fake.eraseKeepsLock = true;
    await fake.connect();
    await fake.chipErase();
    expect(fake.locked).toBe(true);
    expect(await fake.readSignature()).toEqual(new Uint8Array([0x1e, 0x93, 0x0b]));
    expect(await fake.readSection('lock', 'attiny85', 0, 1)).toEqual(new Uint8Array([0xfc]));
    await expect(fake.readSection('flash', 'attiny85', 0, 1)).rejects.toThrow(/locked/);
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
    expect(wf.state.identification).toMatchObject({ kind: 'identified', version: { modelNumber: '0111' } });
  });

  it('accepts a legacy version string for ?fake=attiny1634', async () => {
    const programmer = fakeProgrammerFromUrl('?fake=attiny1634&version=202112130113')!;
    const wf = new Workflow({ programmer, loadHex: async () => new Uint8Array(0), autoBackup: true });
    wf.setManifest(manifest);
    await wf.connect();
    expect(wf.state.identification).toMatchObject({ kind: 'identified', version: { modelNumber: '0113', buildDate: '2021-12-13' } });
  });
});
