import { describe, expect, it } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import {
  backupZipName, buildBackupZip, contentId, readBackupZip, BackupFormatError, type Backup, type BackupSection,
} from '../src/lib/backup';
import { sha256Hex } from '../src/lib/hash';

export async function makeBackup(over: Partial<Backup> = {}, fill: Partial<Record<BackupSection, Uint8Array>> = {}): Promise<Backup> {
  const data: Record<BackupSection, Uint8Array> = {
    flash: fill.flash ?? new Uint8Array(256).fill(0x5a),
    eeprom: fill.eeprom ?? new Uint8Array(64).fill(0x01),
    fuses: fill.fuses ?? new Uint8Array(10),
    userrow: fill.userrow ?? new Uint8Array(32).fill(0xff),
  };
  const addr: Record<BackupSection, number> = { flash: 0x8000, eeprom: 0x1400, fuses: 0x1280, userrow: 0x1300 };
  const sections = {} as Backup['sections'];
  for (const s of Object.keys(data) as BackupSection[]) sections[s] = { address: addr[s], data: data[s], sha256: await sha256Hex(data[s]) };
  return {
    mcu: 'attiny1616', signature: '1E 94 21', serial: '304F314D3243E1430B22',
    createdAt: new Date(2026, 11, 7, 9, 8, 7), modelNumber: '0631', versionString: '0631.2025-01-01',
    flashEmpty: false, sections, ...over,
  };
}

const shas = (b: Backup) => ({ flash: b.sections.flash.sha256, eeprom: b.sections.eeprom.sha256, fuses: b.sections.fuses.sha256, userrow: b.sections.userrow.sha256 });

describe('backup ZIP', () => {
  it('round trips build -> read with metadata', async () => {
    const b = await makeBackup();
    const firstSeen = new Date(2026, 0, 1, 1, 2, 3);
    const lastSeen = new Date(2026, 11, 7, 10, 0, 0);
    const zip = buildBackupZip(b, { chipName: 'DA1K living room', firstSeen, lastSeen });
    const r = await readBackupZip(zip.bytes);
    expect(r.backup).toEqual(b);
    expect(r.chipName).toBe('DA1K living room');
    expect(r.firstSeen).toEqual(firstSeen);
    expect(r.lastSeen).toEqual(lastSeen);
    expect(r.contentId).toBe(await contentId(shas(b)));
    const meta = JSON.parse(strFromU8(unzipSync(zip.bytes)['backup.json']));
    expect(meta).toMatchObject({ tool: 'anduril-webflasher', format: 2, serial: '304F314D3243E1430B22', chipName: 'DA1K living room', mcu: 'attiny1616' });
    expect(meta.sections.flash).toEqual({ file: 'flash.hex', deviceAddress: '0x8000', size: 256, sha256: b.sections.flash.sha256 });
  });

  it('records an unknown serial as null', async () => {
    const b = await makeBackup({ serial: null });
    const r = await readBackupZip(buildBackupZip(b).bytes);
    expect(r.backup.serial).toBeNull();
  });

  it('names the file by chip name, else model, else empty / unknown', async () => {
    const b = await makeBackup();
    expect(backupZipName(b, { chipName: 'DA1K living room' })).toBe('DA1K_living_room_attiny1616_20261207-090807.zip');
    expect(backupZipName(b, { chipName: '  ' })).toBe('0631_attiny1616_20261207-090807.zip');
    expect(backupZipName(b)).toBe('0631_attiny1616_20261207-090807.zip');
    expect(backupZipName({ ...b, modelNumber: null, flashEmpty: true })).toBe('empty_attiny1616_20261207-090807.zip');
    expect(backupZipName({ ...b, modelNumber: null })).toBe('unknown_attiny1616_20261207-090807.zip');
    expect(backupZipName(b, { lastSeen: new Date(2027, 0, 2, 3, 4, 5) })).toBe('0631_attiny1616_20270102-030405.zip');
  });

  it('rejects a tampered section', async () => {
    const files = unzipSync(buildBackupZip(await makeBackup()).bytes);
    const meta = JSON.parse(strFromU8(files['backup.json']));
    meta.sections.eeprom.sha256 = '0'.repeat(64);
    files['backup.json'] = strToU8(JSON.stringify(meta));
    await expect(readBackupZip(zipSync(files))).rejects.toThrow(/eeprom\.hex does not match its recorded checksum/);
  });

  it('rejects a section with changed bytes', async () => {
    const other = await makeBackup({}, { flash: new Uint8Array(256).fill(0x11) });
    const files = unzipSync(buildBackupZip(await makeBackup()).bytes);
    files['flash.hex'] = unzipSync(buildBackupZip(other).bytes)['flash.hex'];
    await expect(readBackupZip(zipSync(files))).rejects.toBeInstanceOf(BackupFormatError);
  });

  it('rejects unknown formats and non-ZIP data', async () => {
    const files = unzipSync(buildBackupZip(await makeBackup()).bytes);
    const meta = JSON.parse(strFromU8(files['backup.json']));
    meta.format = 3;
    files['backup.json'] = strToU8(JSON.stringify(meta));
    await expect(readBackupZip(zipSync(files))).rejects.toThrow(/unknown backup format 3/);
    await expect(readBackupZip(strToU8('not a zip'))).rejects.toBeInstanceOf(BackupFormatError);
  });

  it('contentId depends only on the section contents, not on time or chip', async () => {
    const a = await makeBackup();
    const b = await makeBackup({ serial: '0102030405060708090A', createdAt: new Date(2020, 0, 1) });
    expect(await contentId(shas(a))).toBe(await contentId(shas(b)));
    const c = await makeBackup({}, { eeprom: new Uint8Array(64).fill(0x02) });
    expect(await contentId(shas(c))).not.toBe(await contentId(shas(a)));
    expect(await contentId(shas(a))).toMatch(/^[0-9a-f]{64}$/);
  });
});
