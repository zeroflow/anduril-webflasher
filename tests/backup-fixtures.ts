import type { Backup, BackupSection } from '../src/lib/backup';
import { sha256Hex } from '../src/lib/hash';

/** A small attiny1616-like backup; override fields or section contents. */
export async function makeBackup(over: Partial<Backup> = {}, fill: Partial<Record<BackupSection, Uint8Array>> = {}): Promise<Backup> {
  const data: Partial<Record<BackupSection, Uint8Array>> = {
    flash: fill.flash ?? new Uint8Array(256).fill(0x5a),
    eeprom: fill.eeprom ?? new Uint8Array(64).fill(0x01),
    fuses: fill.fuses ?? new Uint8Array(10),
    userrow: fill.userrow ?? new Uint8Array(32).fill(0xff),
  };
  const addr: Record<BackupSection, number> = { flash: 0x8000, eeprom: 0x1400, fuses: 0x1280, userrow: 0x1300, lock: 0 };
  const sections = {} as Backup['sections'];
  for (const s of Object.keys(data) as BackupSection[]) sections[s] = { address: addr[s], data: data[s]!, sha256: await sha256Hex(data[s]!) };
  return {
    mcu: 'attiny1616', signature: '1E 94 21', serial: '304F314D3243E1430B22',
    createdAt: new Date(2026, 11, 7, 9, 8, 7), modelNumber: '0631', versionString: '0631.2025-01-01',
    flashEmpty: false, sections, ...over,
  };
}

