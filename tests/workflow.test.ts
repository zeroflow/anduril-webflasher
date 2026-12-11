import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DIFFERENT_LIGHT_NOTICE, SERIAL_UNREADABLE_NOTICE, Workflow, type State, type WorkflowDeps } from '../src/workflow/machine';
import { MemoryLibrary } from '../src/lib/library';
import { LibraryStore } from '../src/lib/library-store';
import { MEMORY_MAPS } from '../src/workflow/memory-map';
import { DEFAULT_SERIAL, FakeProgrammer, type FakeOptions } from '../src/workflow/fake-programmer';
import { parseIntelHex, toIntelHex } from '../src/lib/ihex';
import { backupMeta, backupZipName, buildBackupZip } from '../src/lib/backup';
import { unzipSync, strFromU8, strToU8, zipSync } from 'fflate';
import type { ManifestEntry, ReleaseManifest } from '../src/lib/manifest';

const ROOT = join(__dirname, '..', 'public');
const manifest = JSON.parse(readFileSync(join(ROOT, 'releases/r2026-10-26/manifest.json'), 'utf8')) as ReleaseManifest;
const hexOf = (e: ManifestEntry) => parseIntelHex(readFileSync(join(ROOT, 'releases', manifest.tag, 'hex', e.file), 'utf8')).data;
const byNum = (n: string) => manifest.entries.find((e) => e.modelNumber === n)!;

/** A flash image that looks like Anduril `model.date` for the fake light. */
function firmware(model: string, date: string, mcuFill = 0x5a): Uint8Array {
  const img = new Uint8Array(0x1000).fill(mcuFill);
  img.set(new TextEncoder().encode(`${model}.${date}\0`), 0x80);
  return img;
}

function setup(opts: FakeOptions = {}, m: ReleaseManifest = manifest, autoBackup = false, extra: Partial<WorkflowDeps> = {}) {
  const fakes: FakeProgrammer[] = [];
  let next: FakeProgrammer = new FakeProgrammer(opts);
  let clock = new Date(2026, 11, 6, 21, 5, 9);
  const wf = new Workflow({
    programmer: async () => { fakes.push(next); return next; },
    loadHex: async (e) => hexOf(e),
    now: () => clock,
    autoBackup,
    ...extra,
  });
  wf.setManifest(m);
  return {
    wf,
    get fake() { return next; },
    /** Simulate unplug/replug: the next connect uses a new programmer on the same device memory. */
    replug() { const old = next; next = new FakeProgrammer({ mcu: old.mcu }); (next as any).mem = old.mem; (next as any).locked = old.locked; },
    /** Unplug and connect another chip of the same type with the same memory content but another serial. */
    swapChip(serial: string | Uint8Array) { this.replug(); next.setSerial(serial); },
    get phase(): State['phase'] { return wf.state.phase; },
    setClock(d: Date) { clock = d; },
  };
}

describe('workflow: normal update', () => {
  it('walks connect -> backup -> identify -> offer -> flash -> verify in order', async () => {
    const t = setup({ mcu: 'attiny1616', flash: firmware('0631', '2025-07-07'), fuses: new Uint8Array([1, 2, 3]) });
    expect(t.wf.steps().connect).toBe('active');
    expect(t.wf.flashBlocker()).toMatch(/Connect/);

    await t.wf.connect();
    expect(t.phase.name).toBe('connected');
    expect(t.wf.state.device).toEqual({ mcu: 'attiny1616', signature: '1E 94 21', serial: DEFAULT_SERIAL.attiny1616 });
    expect(t.wf.steps()).toMatchObject({ connect: 'done', backup: 'active' });
    expect(t.wf.flashBlocker()).toMatch(/backup first/);

    await t.wf.backup();
    expect(t.phase.name).toBe('ready');
    expect(t.wf.state.identification).toMatchObject({ kind: 'identified', status: 'update', entry: { modelNumber: '0631' } });
    expect(t.wf.state.selected?.modelNumber).toBe('0631');
    expect(t.wf.steps()).toMatchObject({ backup: 'done', identify: 'done', offer: 'done', flash: 'active' });
    expect(t.wf.flashBlocker()).toBeNull();

    await t.wf.flash();
    expect(t.phase).toMatchObject({ name: 'verified', fusesUnchanged: true, target: { kind: 'update', release: 'r2026-10-26' } });
    expect(t.wf.steps().verify).toBe('done');
    const written = hexOf(byNum('0631'));
    expect(t.fake.flashImage().subarray(0, written.length)).toEqual(written);
    // chip erase before any write, verify after
    const log = t.fake.log;
    expect(log.indexOf('chipErase')).toBeGreaterThan(log.findIndex((l) => l.startsWith('read 8000')));
    expect(log.findIndex((l) => l.startsWith('write'))).toBeGreaterThan(log.lastIndexOf('chipErase'));
  });

  it('backup covers flash, EEPROM, fuses and user row with checksums and file names', async () => {
    const t = setup({ mcu: 'avr32dd20', flash: firmware('0453', '2026-10-26'), eeprom: new Uint8Array([9, 8, 7]) });
    await t.wf.connect();
    await t.wf.backup();
    const b = t.wf.state.backup!;
    expect(b.sections.flash.data).toHaveLength(0x8000);
    expect(b.sections.eeprom.data.subarray(0, 3)).toEqual(new Uint8Array([9, 8, 7]));
    expect(b.sections.fuses.data).toHaveLength(16);
    expect(b.sections.userrow!.data).toHaveLength(32);
    expect(b.sections.flash.sha256).toMatch(/^[0-9a-f]{64}$/);
    const zip = buildBackupZip(b);
    expect(zip.name).toBe('0453_avr32dd20_20261206-210509.zip');
    const files = unzipSync(zip.bytes);
    expect(Object.keys(files).sort()).toEqual(['backup.json', 'eeprom.hex', 'flash.hex', 'fuses.hex', 'userrow.hex']);
    // flash backup file re-reads to the same bytes
    expect(parseIntelHex(strFromU8(files['flash.hex'])).data).toEqual(b.sections.flash.data);
    expect(JSON.parse(strFromU8(files['backup.json']))).toMatchObject({ format: 2, serial: DEFAULT_SERIAL.avr32dd20, chipName: null });
    expect(t.wf.state.identification).toMatchObject({ kind: 'identified', status: 'up-to-date' });
  });

  it('names backups "unknown" when no version string is found', async () => {
    const t = setup({ flash: new Uint8Array(64).fill(0x11) });
    await t.wf.connect();
    await t.wf.backup();
    expect(backupZipName(t.wf.state.backup!)).toBe('unknown_attiny1616_20261206-210509.zip');
  });

  it('reports an all-0xFF flash as empty and names backups "empty"', async () => {
    const t = setup({ mcu: 'avr32dd20', flash: new Uint8Array(0x8000).fill(0xff) });
    await t.wf.connect();
    await t.wf.backup();
    expect(backupZipName(t.wf.state.backup!)).toBe('empty_avr32dd20_20261206-210509.zip');
    expect(backupMeta(t.wf.state.backup!)).toMatchObject({ modelNumber: null, flashEmpty: true });
    expect(t.wf.state.identification).toMatchObject({ kind: 'manual', reason: 'empty' });
    expect(t.wf.choices().every((e) => e.mcu === 'avr32dd20')).toBe(true);
  });
});

describe('workflow: connect outcomes', () => {
  it('reports no device', async () => {
    const t = setup({ absent: true });
    await t.wf.connect();
    expect(t.phase).toMatchObject({ name: 'no-device' });
  });

  it('reports unsupported signatures with the raw signature', async () => {
    const t = setup({ signature: [0x1e, 0x94, 0x22] }); // attiny816
    await t.wf.connect();
    expect(t.phase).toEqual({ name: 'unsupported', signature: '1E 94 22', deviceName: expect.any(String) });
    expect(t.wf.flashBlocker()).not.toBeNull();
  });

  it('stays disconnected when the port picker is cancelled', async () => {
    const wf = new Workflow({ programmer: async () => { throw new Error('No port selected'); }, loadHex: async () => new Uint8Array() });
    await wf.connect();
    expect(wf.state.phase.name).toBe('disconnected');
  });
});

describe('workflow: gating', () => {
  let t: ReturnType<typeof setup>;
  beforeEach(async () => {
    t = setup({ mcu: 'attiny1616', flash: firmware('0451', '2025-01-01') });
    await t.wf.connect();
  });

  it('refuses to flash without a backup', async () => {
    t.wf.select(byNum('0451'));
    await expect(t.wf.flash()).rejects.toThrow(/backup first/);
    expect(t.fake.log.some((l) => l.startsWith('write') || l === 'chipErase')).toBe(false);
  });

  it('refuses an MCU mismatch and names both MCUs', async () => {
    await t.wf.backup();
    t.wf.select(byNum('0453')); // avr32dd20 hex on attiny1616
    expect(t.wf.state.notice?.text).toMatch(/avr32dd20.*attiny1616/);
    expect(t.wf.state.selected?.modelNumber).toBe('0451');
  });

  it('requires confirmation naming both models for another model', async () => {
    await t.wf.backup();
    t.wf.select(byNum('0452'));
    expect(t.wf.otherModelPending()).toEqual({ identified: '0451', selected: '0452' });
    expect(t.wf.flashBlocker()).toMatch(/different model/);
    await expect(t.wf.flash()).rejects.toThrow(/different model/);
    t.wf.confirmOtherModel();
    await t.wf.flash();
    expect(t.phase.name).toBe('verified');
    // changing the selection drops the confirmation
    t.wf.select(byNum('0613'));
    expect(t.wf.state.otherModelConfirmed).toBe(false);
  });

  it('switching release re-identifies and drops selection', async () => {
    await t.wf.backup();
    const older: ReleaseManifest = { ...manifest, tag: 'r2024-01-01', releaseDate: '2024-01-01', entries: manifest.entries.filter((e) => e.modelNumber !== '0451') };
    t.wf.setManifest(older);
    expect(t.wf.state.identification).toMatchObject({ kind: 'not-in-release' });
    expect(t.wf.state.selected).toBeNull();
  });
});

describe('workflow: identification fallbacks', () => {
  it('falls back to manual selection limited to the MCU when no version is found', async () => {
    const t = setup({ mcu: 'attiny1616', flash: new Uint8Array(32).fill(0) });
    await t.wf.connect();
    await t.wf.backup();
    expect(t.wf.state.identification).toEqual({ kind: 'manual', reason: 'none', candidates: [] });
    expect(t.wf.state.selected).toBeNull();
    const choices = t.wf.choices();
    expect(choices.length).toBe(20);
    expect(choices.every((e) => e.mcu === 'attiny1616')).toBe(true);
    t.wf.select(choices[0]);
    expect(t.wf.otherModelPending()).toBeNull();
    expect(t.wf.flashBlocker()).toBeNull();
  });

  it('rejects an identified model whose catalog MCU differs', async () => {
    const t = setup({ mcu: 'attiny1616', flash: firmware('0453', '2026-10-26') });
    await t.wf.connect();
    await t.wf.backup();
    expect(t.wf.state.identification).toMatchObject({ kind: 'manual', reason: 'mcu-mismatch', catalogMcu: 'avr32dd20' });
  });

  it('shows candidates and does not choose when ambiguous', async () => {
    const img = firmware('0451', '2025-01-01');
    img.set(new TextEncoder().encode('0452.2025-01-01\0'), 0x200);
    const t = setup({ flash: img });
    await t.wf.connect();
    await t.wf.backup();
    expect(t.wf.state.identification).toMatchObject({ kind: 'manual', reason: 'ambiguous' });
    expect(t.wf.state.selected).toBeNull();
  });
});

describe('workflow: locked devices', () => {
  it('offers no backup; erase only after confirmation; then manual selection and flash', async () => {
    const t = setup({ mcu: 'attiny1616', locked: true, flash: firmware('0631', '2025-01-01'), eeprom: new Uint8Array([1, 2]) });
    await t.wf.connect();
    expect(t.phase).toMatchObject({ name: 'locked', family: 'tinyAVR' });
    await expect(t.wf.backup()).rejects.toThrow();

    t.wf.declineEraseLocked();
    expect(t.phase.name).toBe('locked');
    expect(t.fake.log).not.toContain('chipErase');

    await t.wf.confirmEraseLocked();
    expect(t.phase.name).toBe('ready');
    expect(t.wf.state.lockedPath).toBe(true);
    expect(t.wf.state.device?.mcu).toBe('attiny1616');
    expect(t.fake.region('eeprom').subarray(0, 2)).toEqual(new Uint8Array([0xff, 0xff]));
    expect(t.wf.choices().every((e) => e.mcu === 'attiny1616')).toBe(true);
    expect(t.wf.steps().offer).toBe('active');

    t.wf.select(byNum('0631'));
    await t.wf.flash();
    expect(t.phase).toMatchObject({ name: 'verified', fusesUnchanged: null });
  });
});

describe('workflow: failures and recovery', () => {
  it('reports a failed backup on connection loss, offers nothing, allows retry', async () => {
    const t = setup({ flash: firmware('0631', '2025-01-01') });
    await t.wf.connect();
    t.fake.failReadAfter = 5;
    await t.wf.backup();
    expect(t.phase).toMatchObject({ name: 'backup-failed' });
    expect(t.wf.state.backup).toBeNull();
    expect(t.wf.flashBlocker()).toMatch(/backup first/);
    t.replug();
    await t.wf.connect();
    await t.wf.backup();
    expect(t.wf.state.backup).not.toBeNull();
  });

  it('verify failure keeps backup, allows retry and restore of the session backup', async () => {
    const original = firmware('0631', '2025-01-01');
    const t = setup({ flash: original });
    await t.wf.connect();
    await t.wf.backup();
    t.fake.corruptWrites = true;
    await t.wf.flash();
    expect(t.phase).toMatchObject({ name: 'failed', kind: 'verify' });
    expect(t.wf.state.backup).not.toBeNull();
    expect(t.wf.state.selected?.modelNumber).toBe('0631');

    t.fake.corruptWrites = false;
    await t.wf.restoreSessionBackup();
    expect(t.phase).toMatchObject({ name: 'verified', target: { kind: 'restore' } });
    expect(t.fake.flashImage()).toEqual(t.wf.state.backup!.sections.flash.data);
  });

  it('connection lost during write: reconnect keeps backup and selected hex, flash again', async () => {
    const t = setup({ flash: firmware('0631', '2025-01-01') });
    await t.wf.connect();
    await t.wf.backup();
    t.fake.failWriteAfter = 3;
    await t.wf.flash();
    expect(t.phase).toMatchObject({ name: 'failed', kind: 'connection' });

    t.replug();
    await t.wf.connect();
    expect(t.phase.name).toBe('ready');
    expect(t.wf.state.backup).not.toBeNull();
    expect(t.wf.state.selected?.modelNumber).toBe('0631');
    await t.wf.flash();
    expect(t.phase.name).toBe('verified');
  });

  it('restores a saved backup file only onto the same MCU', async () => {
    const t = setup({ mcu: 'attiny1616', flash: firmware('0631', '2025-01-01') });
    await t.wf.connect();
    await t.wf.backup();
    const flashFile = { name: 'unknown_attiny1616_20261206-210509_flash.hex', content: strToU8(toIntelHex(t.wf.state.backup!.sections.flash.data)) };

    await t.wf.restoreFile(flashFile.name.replace('attiny1616', 'avr32dd20'), flashFile.content);
    expect(t.wf.state.notice?.text).toMatch(/avr32dd20.*attiny1616/);
    expect(t.fake.log).not.toContain('chipErase');

    await t.wf.restoreFile('random.hex', flashFile.content);
    expect(t.wf.state.notice?.text).toMatch(/cannot tell the MCU/);

    await t.wf.flash(); // update first
    await t.wf.restoreFile(flashFile.name, flashFile.content);
    expect(t.phase).toMatchObject({ name: 'verified', target: { kind: 'restore', label: flashFile.name } });
    expect(t.fake.flashImage()).toEqual(t.wf.state.backup!.sections.flash.data);
  });

  it('does not write EEPROM during an update', async () => {
    const t = setup({ flash: firmware('0631', '2025-01-01'), eeprom: new Uint8Array([4, 5, 6]) });
    await t.wf.connect();
    await t.wf.backup();
    await t.wf.flash();
    // chip erase cleared it and nothing wrote it back
    expect(t.fake.region('eeprom').every((b) => b === 0xff)).toBe(true);
    expect(t.fake.log.filter((l) => l.startsWith('write')).every((l) => /^write [89a-f][0-9a-f]{3} /.test(l))).toBe(true);
  });
});

it('toIntelHex is used for backups at offset 0', () => {
  expect(toIntelHex(new Uint8Array([1]))).toMatch(/^:01000000/);
});

describe('workflow: automatic backup after connect', () => {
  it('reads the backup right after connecting a supported, unlocked device', async () => {
    const t = setup({ mcu: 'avr32dd20', flash: firmware('0453', '2026-10-26') }, manifest, true);
    await t.wf.connect();
    expect(t.wf.state.backup).not.toBeNull();
    expect(t.wf.state.identification).toMatchObject({ kind: 'identified', status: 'up-to-date' });
    expect(t.phase.name).toBe('ready');
  });

  it('does not start a backup on a locked device', async () => {
    const t = setup({ mcu: 'attiny1616', locked: true }, manifest, true);
    await t.wf.connect();
    expect(t.phase.name).toBe('locked');
    expect(t.wf.state.backup).toBeNull();
  });

  it('does not read again when the same device reconnects with a backup in this session', async () => {
    const t = setup({ mcu: 'avr32dd20', flash: firmware('0453', '2026-10-26') }, manifest, true);
    await t.wf.connect();
    const first = t.wf.state.backup;
    t.replug();
    await t.wf.connect();
    expect(t.wf.state.backup).toBe(first);
    expect(t.phase.name).toBe('ready');
  });
});

describe('workflow: chip serial number', () => {
  it('reads the serial number at connect, before the backup', async () => {
    const t = setup({ mcu: 'avr32dd20', serial: '42 22 53 61 61 00 76 14 01 57 01 58 00 00 00 00' }, manifest, true);
    await t.wf.connect();
    expect(t.wf.state.device?.serial).toBe('42225361610076140157015800000000');
    expect(t.wf.state.notice).toBeNull();
    const log = t.fake.log;
    expect(log.indexOf('read 1110 16')).toBeGreaterThanOrEqual(0);
    expect(log.indexOf('read 1110 16')).toBeLessThan(log.findIndex((l) => l.startsWith('read 8000')));
  });

  it('reads the attiny1616 serial at 0x1103', async () => {
    const t = setup({ mcu: 'attiny1616', serial: '304F314D3243E1430B22' });
    await t.wf.connect();
    expect(t.wf.state.device?.serial).toBe('304F314D3243E1430B22');
    expect(t.fake.log).toContain('read 1103 10');
  });

  it('a failed serial read leaves the chip unidentified, with a notice, and the backup is still read', async () => {
    const t = setup({ flash: firmware('0631', '2025-01-01') }, manifest, true);
    t.fake.failSerialRead = true;
    await t.wf.connect();
    expect(t.wf.state.device?.serial).toBeNull();
    expect(t.wf.state.notice?.text).toBe(SERIAL_UNREADABLE_NOTICE);
    expect(t.wf.state.backup).not.toBeNull();
    expect(t.wf.flashBlocker()).toBeNull();
  });

  it('an all-0xFF serial leaves the chip unidentified, with a notice, and the backup is still read', async () => {
    const t = setup({ serial: new Uint8Array(10).fill(0xff) }, manifest, true);
    await t.wf.connect();
    expect(t.wf.state.device?.serial).toBeNull();
    expect(t.wf.state.notice?.text).toMatch(/cannot be identified/);
    expect(t.wf.state.backup).not.toBeNull();
  });

  it('no serial while locked; read after the locked-path erase', async () => {
    const t = setup({ mcu: 'attiny1616', locked: true });
    await t.wf.connect();
    expect(t.phase.name).toBe('locked');
    expect(t.wf.state.device).toBeNull();
    await t.wf.confirmEraseLocked();
    expect(t.wf.state.device?.serial).toBe(DEFAULT_SERIAL.attiny1616);
    expect(t.fake.log.indexOf('read 1103 10')).toBeGreaterThan(t.fake.log.indexOf('chipErase'));
  });
});

describe('workflow: reconnect compares the chip serial number', () => {
  async function interrupted(autoBackup: boolean) {
    const t = setup({ flash: firmware('0631', '2025-01-01') }, manifest, autoBackup);
    await t.wf.connect();
    if (!autoBackup) await t.wf.backup();
    t.fake.failWriteAfter = 3;
    await t.wf.flash();
    expect(t.phase).toMatchObject({ name: 'failed', kind: 'connection' });
    return t;
  }

  it('same serial: keeps backup and selection', async () => {
    const t = await interrupted(true);
    const backup = t.wf.state.backup;
    t.replug();
    await t.wf.connect();
    expect(t.phase.name).toBe('ready');
    expect(t.wf.state.backup).toBe(backup);
    expect(t.wf.state.selected?.modelNumber).toBe('0631');
    expect(t.wf.state.notice).toBeNull();
  });

  it('different serial: resets the session, says so, and reads a new backup', async () => {
    const t = await interrupted(true);
    const backup = t.wf.state.backup;
    t.swapChip('0102030405060708090A');
    await t.wf.connect();
    expect(t.wf.state.notice?.text).toBe(DIFFERENT_LIGHT_NOTICE);
    expect(t.wf.state.device?.serial).toBe('0102030405060708090A');
    expect(t.wf.state.backup).not.toBeNull();
    expect(t.wf.state.backup).not.toBe(backup);
    expect(t.fake.log.some((l) => l.startsWith('read 8000'))).toBe(true);
  });

  it('different serial without auto backup: flashing stays blocked until a new backup', async () => {
    const t = await interrupted(false);
    t.swapChip('0102030405060708090A');
    await t.wf.connect();
    expect(t.phase.name).toBe('connected');
    expect(t.wf.state.backup).toBeNull();
    expect(t.wf.state.selected).toBeNull();
    expect(t.wf.flashBlocker()).toMatch(/backup first/);
  });

  it('unreadable serial on reconnect: treated as a different chip', async () => {
    const t = await interrupted(false);
    t.swapChip(new Uint8Array(10).fill(0xff));
    await t.wf.connect();
    expect(t.phase.name).toBe('connected');
    expect(t.wf.state.backup).toBeNull();
    expect(t.wf.state.notice?.text).toContain(DIFFERENT_LIGHT_NOTICE);
    expect(t.wf.state.notice?.text).toContain(SERIAL_UNREADABLE_NOTICE);
  });

  it('unreadable serial on both connects never matches', async () => {
    const t = setup({ serial: new Uint8Array(10).fill(0xff), flash: firmware('0631', '2025-01-01') });
    await t.wf.connect();
    await t.wf.backup();
    t.replug();
    await t.wf.connect();
    expect(t.phase.name).toBe('connected');
    expect(t.wf.state.backup).toBeNull();
  });
});

describe('workflow: restore from a backup ZIP', () => {
  async function withBackup(opts: FakeOptions = {}) {
    const t = setup({ mcu: 'attiny1616', flash: firmware('0631', '2025-01-01'), ...opts });
    await t.wf.connect();
    await t.wf.backup();
    const zip = buildBackupZip(t.wf.state.backup!);
    await t.wf.flash(); // the light now runs something else
    expect(t.phase.name).toBe('verified');
    t.fake.log.length = 0;
    return { t, zip };
  }
  const wrote = (t: { fake: FakeProgrammer }) => t.fake.log.some((l) => l === 'chipErase' || l.startsWith('write'));

  it('same chip: writes the flash only', async () => {
    const { t, zip } = await withBackup();
    await t.wf.restoreFile(zip.name, zip.bytes);
    expect(t.phase).toMatchObject({ name: 'verified', target: { kind: 'restore', label: zip.name } });
    expect(t.fake.flashImage()).toEqual(t.wf.state.backup!.sections.flash.data);
    expect(t.fake.log.filter((l) => l.startsWith('write')).every((l) => /^write [89a-f][0-9a-f]{3} /.test(l))).toBe(true);
  });

  it('other chip of the same type: refused until confirmed, naming both chips', async () => {
    const { t, zip } = await withBackup();
    t.swapChip('0102030405060708090A');
    await t.wf.connect();
    await t.wf.backup();
    t.fake.log.length = 0;
    await t.wf.restoreFile(zip.name, zip.bytes);
    expect(wrote(t)).toBe(false);
    expect(t.wf.state.restorePending).toEqual({
      label: zip.name,
      backupChip: `serial ${DEFAULT_SERIAL.attiny1616}`,
      connectedChip: 'serial 0102030405060708090A',
    });
    t.wf.cancelRestore();
    expect(t.wf.state.restorePending).toBeNull();
    await expect(t.wf.confirmRestore()).rejects.toThrow(/Nothing to confirm/);
    await t.wf.restoreFile(zip.name, zip.bytes);
    await t.wf.confirmRestore();
    expect(t.phase).toMatchObject({ name: 'verified', target: { kind: 'restore' } });
    expect(t.wf.state.restorePending).toBeNull();
  });

  it('names the backup chip by its name when the ZIP has one', async () => {
    const t = setup({ mcu: 'attiny1616', flash: firmware('0631', '2025-01-01'), serial: '0102030405060708090A' });
    await t.wf.connect();
    await t.wf.backup();
    const other = { ...t.wf.state.backup!, serial: '11111111111111111111' };
    const zip = buildBackupZip(other, { chipName: 'Stellar X4 kitchen' });
    await t.wf.restoreFile(zip.name, zip.bytes);
    expect(t.wf.state.restorePending?.backupChip).toBe('Stellar X4 kitchen');
  });

  it('other MCU: refused, both MCUs named', async () => {
    const t = setup({ mcu: 'avr32dd20', flash: firmware('0453', '2026-10-26') });
    await t.wf.connect();
    await t.wf.backup();
    const { zip } = await withBackup();
    t.fake.log.length = 0;
    await t.wf.restoreFile(zip.name, zip.bytes);
    expect(t.wf.state.notice?.text).toMatch(/for attiny1616, but the connected light has avr32dd20/);
    expect(wrote(t)).toBe(false);
  });

  it('wrong checksum: refused, nothing written', async () => {
    const { t, zip } = await withBackup();
    const files = unzipSync(zip.bytes);
    const meta = JSON.parse(strFromU8(files['backup.json']));
    meta.sections.flash.sha256 = 'f'.repeat(64);
    files['backup.json'] = strToU8(JSON.stringify(meta));
    await t.wf.restoreFile(zip.name, zipSync(files));
    expect(t.wf.state.notice?.text).toMatch(/flash\.hex does not match its recorded checksum.*Nothing was written/);
    expect(wrote(t)).toBe(false);
    expect(t.phase.name).toBe('verified');
  });

  it('old-style _flash.hex still restorable; unnamed .hex refused', async () => {
    const { t } = await withBackup();
    const hex = strToU8(toIntelHex(t.wf.state.backup!.sections.flash.data));
    await t.wf.restoreFile('flash.hex', hex);
    expect(t.wf.state.notice?.text).toMatch(/cannot tell the MCU/);
    expect(wrote(t)).toBe(false);
    await t.wf.restoreFile('0631_attiny1616_20261206-210509_flash.hex', hex);
    expect(t.phase).toMatchObject({ name: 'verified', target: { kind: 'restore', label: '0631_attiny1616_20261206-210509_flash.hex' } });
    expect(t.fake.flashImage()).toEqual(t.wf.state.backup!.sections.flash.data);
  });
});

describe('workflow: backup library', () => {
  const chipId = `attiny1616:${DEFAULT_SERIAL.attiny1616}`;

  it('stores the backup of an identified chip and lists it', async () => {
    const library = new MemoryLibrary();
    let asked = 0;
    let granted = false;
    const persistence = {
      status: async () => (granted ? 'persistent' as const : 'may-be-cleared' as const),
      request: async () => { asked++; granted = true; return 'persistent' as const; },
    };
    const t = setup({ flash: firmware('0631', '2025-01-01') }, manifest, true, { library, persistence });
    await t.wf.connect();
    expect(t.wf.state.library).toMatchObject({ stored: 'added', error: null, chip: { chipId, name: null } });
    expect(t.wf.state.library!.states).toHaveLength(1);
    expect(t.wf.state.library!.states[0]).toMatchObject({ modelNumber: '0631', flashEmpty: false });
    expect(asked).toBe(1);
    expect(t.wf.state.library!.persistence).toBe('persistent');
  });

  it('an unknown chip shows no list before its first backup', async () => {
    const t = setup({ flash: firmware('0631', '2025-01-01') }, manifest, false, { library: new MemoryLibrary() });
    await t.wf.connect();
    expect(t.wf.state.library).toEqual({ chip: null, states: [], stored: null, current: null, error: null, persistence: null });
  });

  it('a known chip lists its states at connect, before the new backup', async () => {
    const library = new MemoryLibrary();
    const t = setup({ flash: firmware('0631', '2025-01-01') }, manifest, true, { library });
    await t.wf.connect();
    await t.wf.startOver();
    expect(t.wf.state.library).toBeNull();
    const t2 = setup({ flash: firmware('0631', '2025-01-01') }, manifest, false, { library });
    await t2.wf.connect();
    expect(t2.wf.state.library!.states).toHaveLength(1);
    expect(t2.wf.state.library!.stored).toBeNull();
  });

  it('unchanged light: no new state, last seen raised; changed EEPROM: new state', async () => {
    const library = new MemoryLibrary();
    const t = setup({ flash: firmware('0631', '2025-01-01'), eeprom: new Uint8Array([1]) }, manifest, true, { library });
    await t.wf.connect();
    await t.wf.startOver();
    t.setClock(new Date(2026, 11, 8, 8, 0, 0));
    t.replug();
    await t.wf.connect();
    expect(t.wf.state.library).toMatchObject({ stored: 'updated' });
    expect(t.wf.state.library!.states).toHaveLength(1);
    expect(t.wf.state.library!.states[0].lastSeen).toEqual(new Date(2026, 11, 8, 8, 0, 0));
    expect(t.wf.state.library!.states[0].firstSeen).toEqual(new Date(2026, 11, 6, 21, 5, 9));

    await t.wf.startOver();
    t.fake.mem.set(MEMORY_MAPS.attiny1616.regions.eeprom.address, 0x42);
    t.replug();
    await t.wf.connect();
    expect(t.wf.state.library).toMatchObject({ stored: 'added' });
    expect(t.wf.state.library!.states).toHaveLength(2);
  });

  it('skips an unidentified chip', async () => {
    const library = new MemoryLibrary();
    const t = setup({ serial: new Uint8Array(10).fill(0xff) }, manifest, true, { library });
    await t.wf.connect();
    expect(t.wf.state.backup).not.toBeNull();
    expect(t.wf.state.library).toBeNull();
    expect(library.chipsById.size).toBe(0);
  });

  it('a locked device stores nothing', async () => {
    const library = new MemoryLibrary();
    const t = setup({ locked: true }, manifest, true, { library });
    await t.wf.connect();
    await t.wf.confirmEraseLocked();
    expect(library.chipsById.size).toBe(0);
  });

  it('a failing put is a library error; the backup stays and flashing is enabled', async () => {
    const library = new MemoryLibrary();
    library.put = async () => { throw new Error('QuotaExceededError'); };
    const t = setup({ flash: firmware('0631', '2025-01-01') }, manifest, true, { library });
    await t.wf.connect();
    expect(t.wf.state.backup).not.toBeNull();
    expect(t.wf.state.library!.error).toMatch(/not kept in this browser: QuotaExceededError/);
    expect(t.wf.state.library!.stored).toBeNull();
    expect(t.wf.flashBlocker()).toBeNull();
    await t.wf.flash();
    expect(t.phase.name).toBe('verified');
  });

  it('storage that cannot be opened: reported, flashing not blocked', async () => {
    const library = Promise.reject(new Error('IndexedDB is disabled'));
    library.catch(() => undefined);
    const t = setup({ flash: firmware('0631', '2025-01-01') }, manifest, true, { library });
    await t.wf.connect();
    expect(t.wf.state.library!.error).toMatch(/IndexedDB is disabled/);
    expect(t.wf.flashBlocker()).toBeNull();
  });

  it('restores a stored state; renames and deletes through the store show up', async () => {
    const store = new LibraryStore(new MemoryLibrary());
    const t = setup({ flash: firmware('0631', '2025-01-01') }, manifest, true, { library: store });
    await t.wf.connect();
    const chipId = t.wf.state.library!.chip!.chipId;
    const original = t.wf.state.backup!.sections.flash.data;
    await store.rename(chipId, 'Stellar X4 kitchen');
    await vi.waitFor(() => expect(t.wf.state.library!.chip!.name).toBe('Stellar X4 kitchen'));

    await t.wf.flash();
    expect(t.fake.flashImage()).not.toEqual(original);
    const contentId = t.wf.state.library!.states[0].contentId;
    await t.wf.restoreState(contentId);
    expect(t.phase).toMatchObject({ name: 'verified', target: { kind: 'restore' } });
    expect(t.fake.flashImage()).toEqual(original);
    expect(t.fake.region('eeprom').every((b) => b === 0xff)).toBe(true); // EEPROM not restored

    await store.deleteState(chipId, contentId);
    await vi.waitFor(() => expect(t.wf.state.library!.states.some((st) => st.contentId === contentId)).toBe(false));
    expect(t.wf.state.library!.chip).not.toBeNull();
    await store.deleteChip(chipId);
    await vi.waitFor(() => expect(t.wf.state.library!.chip).toBeNull());
  });

  it('restoring a backup ZIP of an identified chip also keeps it in the library', async () => {
    const t = setup({ flash: firmware('0631', '2025-01-01') }, manifest, false);
    await t.wf.connect();
    await t.wf.backup();
    const zip = buildBackupZip(t.wf.state.backup!, { chipName: 'from file' });
    const library = new MemoryLibrary();
    const t2 = setup({ flash: firmware('0451', '2025-01-01') }, manifest, true, { library });
    await t2.wf.connect();
    await t2.wf.restoreFile(zip.name, zip.bytes);
    expect(t2.phase.name).toBe('verified');
    expect(t2.wf.state.library!.states).toHaveLength(2);
    expect(t2.wf.state.library!.chip!.name).toBe('from file');
  });
});

describe('workflow: library changes from elsewhere on the page (LibraryStore)', () => {
  const chipId = `attiny1616:${DEFAULT_SERIAL.attiny1616}`;

  it('deleting the connected chip through the store empties the list; backup and flashing stay', async () => {
    const store = new LibraryStore(new MemoryLibrary());
    const t = setup({ flash: firmware('0631', '2025-01-01') }, manifest, true, { library: store });
    await t.wf.connect();
    expect(t.wf.state.library!.states).toHaveLength(1);
    await store.deleteChip(chipId);
    await vi.waitFor(() => expect(t.wf.state.library!.chip).toBeNull());
    expect(t.wf.state.library!.states).toEqual([]);
    expect(t.wf.state.backup).not.toBeNull();
    expect(t.wf.flashBlocker()).toBeNull();
    await t.wf.flash();
    expect(t.phase.name).toBe('verified');
  });

  it('a rename through the store shows in the workflow', async () => {
    const store = new LibraryStore(new MemoryLibrary());
    const t = setup({ flash: firmware('0631', '2025-01-01') }, manifest, true, { library: store });
    await t.wf.connect();
    await store.rename(chipId, 'DA1K living room');
    await vi.waitFor(() => expect(t.wf.state.library!.chip!.name).toBe('DA1K living room'));
  });

  it('an import through the store lists the imported states of the connected chip', async () => {
    const src = new MemoryLibrary();
    const t0 = setup({ flash: firmware('0631', '2025-01-01') }, manifest, true, { library: src });
    await t0.wf.connect();
    await src.rename(chipId, 'imported name');
    const exp = await new LibraryStore(src).exportAll();

    const store = new LibraryStore(new MemoryLibrary());
    const t = setup({ flash: firmware('0631', '2025-01-01') }, manifest, false, { library: store });
    await t.wf.connect();
    expect(t.wf.state.library!.chip).toBeNull();
    await store.importZip(exp.bytes);
    await vi.waitFor(() => expect(t.wf.state.library!.states).toHaveLength(1));
    expect(t.wf.state.library!.chip!.name).toBe('imported name');
  });

  it('changes to another chip do not reload', async () => {
    const store = new LibraryStore(new MemoryLibrary());
    const t = setup({ flash: firmware('0631', '2025-01-01') }, manifest, true, { library: store });
    await t.wf.connect();
    const before = t.wf.state.library;
    await store.put({ backup: { ...t.wf.state.backup!, serial: '00112233445566778899' } });
    await new Promise((r) => setTimeout(r, 0));
    expect(t.wf.state.library).toBe(before);
  });
});

describe('workflow: notices, ZIP flag and start over (rework-page-hierarchy)', () => {
  it('refusals are faults, a different light is information', async () => {
    const t = setup({ mcu: 'avr32dd20', flash: firmware('0281', '2025-01-01') });
    await t.wf.connect();
    await t.wf.backup();
    const other = { ...t.wf.state.backup!, mcu: 'attiny1616' as const };
    const zip = buildBackupZip(other);
    await t.wf.restoreFile(zip.name, zip.bytes);
    expect(t.wf.state.notice).toEqual({ level: 'fault', text: 'Refused: the backup is for attiny1616, but the connected light has avr32dd20.' });

    t.swapChip('0102030405060708090A0B0C0D0E0F10');
    await t.wf.connect();
    expect(t.wf.state.notice).toEqual({ level: 'info', text: DIFFERENT_LIGHT_NOTICE });
  });

  it('notify() is a fault unless told otherwise', () => {
    const t = setup();
    t.wf.notify('boom');
    expect(t.wf.state.notice).toEqual({ level: 'fault', text: 'boom' });
    t.wf.notify('connect first', 'info');
    expect(t.wf.state.notice).toEqual({ level: 'info', text: 'connect first' });
  });

  it('a cancelled port picker returns quietly; other port errors are faults', async () => {
    const cancel = Object.assign(new Error('No port selected by the user.'), { name: 'NotFoundError' });
    const t = setup({}, manifest, false, { programmer: async () => { throw cancel; } });
    await t.wf.connect();
    expect(t.phase.name).toBe('disconnected');
    expect(t.wf.state.notice).toBeNull();

    const busy = Object.assign(new Error('Failed to open serial port.'), { name: 'NetworkError' });
    const t2 = setup({}, manifest, false, { programmer: async () => { throw busy; } });
    await t2.wf.connect();
    expect(t2.phase.name).toBe('disconnected');
    expect(t2.wf.state.notice).toEqual({ level: 'fault', text: 'Failed to open serial port.' });
  });

  it('zipSaved: false after backup, true once saved, reset by start over and by another chip', async () => {
    const t = setup({ flash: firmware('0631', '2025-01-01') });
    await t.wf.connect();
    t.wf.markZipSaved();
    expect(t.wf.state.zipSaved).toBe(false); // nothing to save yet
    await t.wf.backup();
    expect(t.wf.state.zipSaved).toBe(false);
    t.wf.markZipSaved();
    expect(t.wf.state.zipSaved).toBe(true);
    t.swapChip('0102030405060708090A');
    await t.wf.connect();
    await t.wf.backup();
    expect(t.wf.state.zipSaved).toBe(false);
    t.wf.markZipSaved();
    await t.wf.startOver();
    expect(t.wf.state.zipSaved).toBe(false);
  });

  it('start over after verify returns to step 1 and keeps the stored backups', async () => {
    const library = new MemoryLibrary();
    const t = setup({ flash: firmware('0631', '2025-01-01') }, manifest, false, { library });
    await t.wf.connect();
    await t.wf.backup();
    await t.wf.flash();
    expect(t.phase.name).toBe('verified');
    await t.wf.startOver();
    expect(t.phase.name).toBe('disconnected');
    expect(t.wf.state).toMatchObject({ device: null, backup: null, selected: null, notice: null, library: null });
    expect(t.wf.steps().connect).toBe('active');
    expect(await library.chips()).toHaveLength(1);
  });

  it('start over is refused while flashing', async () => {
    const t = setup({ flash: firmware('0631', '2025-01-01') });
    await t.wf.connect();
    await t.wf.backup();
    let refused: unknown = null;
    const off = t.wf.subscribe((s) => {
      if (s.phase.name === 'flashing' && refused === null) {
        expect(t.wf.busy()).toBe(true);
        t.wf.startOver().catch((e) => { refused = e; });
      }
    });
    await t.wf.flash();
    off();
    expect((refused as Error | null)?.message).toBe('Busy');
    expect(t.phase.name).toBe('verified');
  });
});
