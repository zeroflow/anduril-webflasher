/**
 * Backup files (design D7): one Intel HEX per section at offset 0, plus `_backup.json`.
 * File names: `<model|empty|unknown>_<mcu>_<YYYYMMDD-HHMMSS>_<section>.hex`.
 */
import { toIntelHex } from './ihex';

export type BackupSection = 'flash' | 'eeprom' | 'fuses' | 'userrow';

export interface BackupSectionData {
  /** Device address the data was read from. */
  address: number;
  data: Uint8Array;
  sha256: string;
}

export interface Backup {
  mcu: string;
  /** e.g. `1E 94 21` */
  signature: string;
  createdAt: Date;
  /** Model number found in flash, if exactly one version string was found. */
  modelNumber: string | null;
  versionString: string | null;
  /** Flash is erased (all 0xFF): no firmware installed. */
  flashEmpty: boolean;
  sections: Record<BackupSection, BackupSectionData>;
}

export interface BackupFile {
  name: string;
  mime: string;
  content: string;
}

const pad = (n: number) => String(n).padStart(2, '0');

export function timestamp(d: Date): string {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

/** Characters safe in a file name (model numbers are alphanumeric anyway). */
const safe = (s: string) => s.replace(/[^0-9A-Za-z.-]/g, '_');

export function backupBaseName(b: Pick<Backup, 'modelNumber' | 'mcu' | 'createdAt'> & { flashEmpty?: boolean }): string {
  return `${safe(b.modelNumber ?? (b.flashEmpty ? 'empty' : 'unknown'))}_${safe(b.mcu)}_${timestamp(b.createdAt)}`;
}

export function backupFiles(b: Backup): BackupFile[] {
  const base = backupBaseName(b);
  const order: BackupSection[] = ['flash', 'eeprom', 'fuses', 'userrow'];
  const files: BackupFile[] = order.map((s) => ({
    name: `${base}_${s}.hex`,
    mime: 'text/plain',
    content: toIntelHex(b.sections[s].data, 0),
  }));
  const meta = {
    tool: 'anduril-webflasher',
    createdAt: b.createdAt.toISOString(),
    mcu: b.mcu,
    signature: b.signature,
    modelNumber: b.modelNumber,
    versionString: b.versionString,
    flashEmpty: b.flashEmpty,
    sections: Object.fromEntries(
      order.map((s) => [s, {
        file: `${base}_${s}.hex`,
        deviceAddress: `0x${b.sections[s].address.toString(16)}`,
        size: b.sections[s].data.length,
        sha256: b.sections[s].sha256,
      }]),
    ),
  };
  files.push({ name: `${base}_backup.json`, mime: 'application/json', content: JSON.stringify(meta, null, 2) + '\n' });
  return files;
}

/** MCU from a flash backup file name written by this page, e.g. `0453_avr32dd20_20261206-120000_flash.hex`. */
export function mcuFromBackupFileName(name: string): string | null {
  const m = /(?:^|_)((?:attiny|atmega|avr)[0-9a-z]+)_\d{8}-\d{6}_flash\.hex$/i.exec(name);
  return m ? m[1].toLowerCase() : null;
}
