/**
 * Backup files (change add-backup-library, design D5): one ZIP per backup with an Intel
 * HEX file per section at offset 0 plus `backup.json` (`format: 2`).
 *
 *   <name|model|empty|unknown>_<mcu>_<YYYYMMDD-HHMMSS>.zip
 *     flash.hex  eeprom.hex  fuses.hex  userrow.hex  backup.json      (UPDI)
 *     flash.hex  eeprom.hex  fuses.hex  lock.hex     backup.json      (ISP, add-isp-usbasp)
 *
 * Flash backups saved before this format (`…_<mcu>_<date>_flash.hex`) stay restorable;
 * see `mcuFromBackupFileName`.
 */
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { sha256Hex } from './hash';
import { parseIntelHex, toIntelHex } from './ihex';

export type BackupSection = 'flash' | 'eeprom' | 'fuses' | 'userrow' | 'lock';
/** Every section a backup can have, in file and checksum order. */
export const BACKUP_SECTIONS: readonly BackupSection[] = ['flash', 'eeprom', 'fuses', 'userrow', 'lock'];
/** Sections every backup has; `userrow` (UPDI) and `lock` (ISP) depend on the MCU. */
export const REQUIRED_SECTIONS: readonly BackupSection[] = ['flash', 'eeprom', 'fuses'];

export const BACKUP_FORMAT = 2;
export const TOOL = 'anduril-webflasher';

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
  /** Chip serial number (hex), null when it could not be read. */
  serial: string | null;
  createdAt: Date;
  /** Model number found in flash, if exactly one version string was found. */
  modelNumber: string | null;
  versionString: string | null;
  /** Flash is erased (all 0xFF): no firmware installed. */
  flashEmpty: boolean;
  sections: BackupSections;
}

export type BackupSections = Record<'flash' | 'eeprom' | 'fuses', BackupSectionData> & Partial<Record<'userrow' | 'lock', BackupSectionData>>;

/** The sections a backup has, in `BACKUP_SECTIONS` order. */
export function sectionsOf(sections: Partial<Record<BackupSection, unknown>>): BackupSection[] {
  return BACKUP_SECTIONS.filter((s) => sections[s] !== undefined);
}

/** What a backup ZIP adds to a backup: the chip's name and the state's seen times. */
export interface BackupContext {
  chipName?: string | null;
  /** Default: `createdAt`. */
  firstSeen?: Date;
  /** Default: `createdAt`. Also the time in the file name. */
  lastSeen?: Date;
  /** Recorded so an import can check it; known for states from the library. */
  contentId?: string;
}

export interface BackupMeta {
  tool: string;
  format: number;
  createdAt: string;
  firstSeen: string;
  lastSeen: string;
  mcu: string;
  signature: string;
  serial: string | null;
  chipName: string | null;
  modelNumber: string | null;
  versionString: string | null;
  flashEmpty: boolean;
  /** Content identity (see `contentId`), when known. */
  contentId?: string;
  sections: Partial<Record<BackupSection, { file: string; deviceAddress: string; size: number; sha256: string }>>;
}

export class BackupFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupFormatError';
  }
}

const pad = (n: number) => String(n).padStart(2, '0');

export function timestamp(d: Date): string {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

/** `2026-12-07 10:55` in local time, as the page shows times. */
export function formatSeen(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Characters safe in a file name. */
export const safeName = (s: string) => s.trim().replace(/[^0-9A-Za-z.-]+/g, '_');

/** `<name|model|empty|unknown>_<mcu>_<YYYYMMDD-HHMMSS>` */
export function backupBaseName(b: { chipName?: string | null; modelNumber: string | null; flashEmpty?: boolean; mcu: string }, time: Date): string {
  const label = b.chipName?.trim() ? b.chipName : b.modelNumber ?? (b.flashEmpty ? 'empty' : 'unknown');
  return `${safeName(label)}_${safeName(b.mcu)}_${timestamp(time)}`;
}

export function backupZipName(b: Backup, ctx: BackupContext = {}): string {
  return `${backupBaseName({ ...b, chipName: ctx.chipName }, ctx.lastSeen ?? b.createdAt)}.zip`;
}

/**
 * Content identity of a backup: SHA-256 over the checksums of the sections it has (UPDI:
 * flash, EEPROM, fuses, user row, unchanged since add-backup-library). Depends only on
 * the memory contents, not on time or chip (design D4).
 */
export function contentId(sha: Partial<Record<BackupSection, string>>): Promise<string> {
  return sha256Hex(sectionsOf(sha).map((s) => `${s}:${sha[s]}\n`).join(''));
}

export function backupMeta(b: Backup, ctx: BackupContext = {}): BackupMeta {
  return {
    tool: TOOL,
    format: BACKUP_FORMAT,
    createdAt: b.createdAt.toISOString(),
    firstSeen: (ctx.firstSeen ?? b.createdAt).toISOString(),
    lastSeen: (ctx.lastSeen ?? b.createdAt).toISOString(),
    mcu: b.mcu,
    signature: b.signature,
    serial: b.serial,
    chipName: ctx.chipName?.trim() || null,
    modelNumber: b.modelNumber,
    versionString: b.versionString,
    flashEmpty: b.flashEmpty,
    ...(ctx.contentId ? { contentId: ctx.contentId } : {}),
    sections: Object.fromEntries(
      sectionsOf(b.sections).map((s) => [s, {
        file: `${s}.hex`,
        deviceAddress: `0x${b.sections[s]!.address.toString(16)}`,
        size: b.sections[s]!.data.length,
        sha256: b.sections[s]!.sha256,
      }]),
    ) as BackupMeta['sections'],
  };
}

/** The files of one backup, keyed by path below `prefix` (export folders use a prefix). */
export function backupEntries(b: Backup, ctx: BackupContext = {}, prefix = ''): Record<string, Uint8Array> {
  const out: Record<string, Uint8Array> = {};
  for (const s of sectionsOf(b.sections)) out[`${prefix}${s}.hex`] = strToU8(toIntelHex(b.sections[s]!.data, 0));
  out[`${prefix}backup.json`] = strToU8(JSON.stringify(backupMeta(b, ctx), null, 2) + '\n');
  return out;
}

export function buildBackupZip(b: Backup, ctx: BackupContext = {}): { name: string; bytes: Uint8Array } {
  const mtime = ctx.lastSeen ?? b.createdAt;
  return { name: backupZipName(b, ctx), bytes: zipSync(backupEntries(b, ctx), { mtime }) };
}

/** A backup read back from a ZIP, with what the ZIP records beyond the backup itself. */
export interface ReadBackup {
  backup: Backup;
  chipName: string | null;
  firstSeen: Date;
  lastSeen: Date;
  contentId: string;
}

export function isZip(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

export function unzip(bytes: Uint8Array): Record<string, Uint8Array> {
  try {
    return unzipSync(bytes);
  } catch (e) {
    throw new BackupFormatError(`not a readable ZIP file (${(e as Error).message})`);
  }
}

const date = (v: unknown, what: string): Date => {
  const d = typeof v === 'string' ? new Date(v) : null;
  if (!d || Number.isNaN(d.getTime())) throw new BackupFormatError(`backup.json has no valid ${what}`);
  return d;
};

/**
 * Parse the backup stored at `prefix` in unzipped `files` and verify every section's
 * size and SHA-256 against `backup.json`. Throws `BackupFormatError` on any mismatch.
 */
export async function readBackupEntries(files: Record<string, Uint8Array>, prefix = ''): Promise<ReadBackup> {
  const metaBytes = files[`${prefix}backup.json`];
  if (!metaBytes) throw new BackupFormatError('backup.json is missing');
  let meta: BackupMeta;
  try {
    meta = JSON.parse(strFromU8(metaBytes)) as BackupMeta;
  } catch {
    throw new BackupFormatError('backup.json is not valid JSON');
  }
  if (meta.format !== BACKUP_FORMAT) throw new BackupFormatError(`unknown backup format ${JSON.stringify(meta.format ?? null)} (this page reads format ${BACKUP_FORMAT})`);
  if (typeof meta.mcu !== 'string' || !meta.sections) throw new BackupFormatError('backup.json has no MCU or sections');
  const sections = {} as Backup['sections'];
  for (const s of BACKUP_SECTIONS) {
    const m = meta.sections[s];
    if (!m) {
      if (REQUIRED_SECTIONS.includes(s)) throw new BackupFormatError(`backup.json lists no ${s} section`);
      continue;
    }
    const raw = files[`${prefix}${m.file}`];
    if (!raw) throw new BackupFormatError(`${m.file} is missing`);
    let data: Uint8Array;
    try {
      const img = parseIntelHex(strFromU8(raw));
      if (img.address !== 0) throw new Error('does not start at offset 0');
      data = img.data;
    } catch (e) {
      throw new BackupFormatError(`${m.file} is not a valid backup hex (${(e as Error).message})`);
    }
    if (data.length !== m.size) throw new BackupFormatError(`${m.file} has ${data.length} bytes, backup.json says ${m.size}`);
    const sha = await sha256Hex(data);
    if (sha !== m.sha256) throw new BackupFormatError(`${m.file} does not match its recorded checksum`);
    sections[s] = { address: parseInt(m.deviceAddress, 16), data, sha256: sha };
  }
  const createdAt = date(meta.createdAt, 'createdAt');
  const backup: Backup = {
    mcu: meta.mcu,
    signature: meta.signature,
    serial: meta.serial ?? null,
    createdAt,
    modelNumber: meta.modelNumber ?? null,
    versionString: meta.versionString ?? null,
    flashEmpty: !!meta.flashEmpty,
    sections,
  };
  const id = await contentId(Object.fromEntries(sectionsOf(sections).map((s) => [s, sections[s]!.sha256])));
  if (meta.contentId !== undefined && meta.contentId !== id) throw new BackupFormatError('the recorded content id does not match the sections');
  return {
    backup,
    chipName: meta.chipName?.trim() || null,
    firstSeen: meta.firstSeen ? date(meta.firstSeen, 'firstSeen') : createdAt,
    lastSeen: meta.lastSeen ? date(meta.lastSeen, 'lastSeen') : createdAt,
    contentId: id,
  };
}

/** Read and verify a single-backup ZIP. */
export async function readBackupZip(bytes: Uint8Array): Promise<ReadBackup> {
  return readBackupEntries(unzip(bytes));
}

/** MCU from a flash backup file name written by this page, e.g. `0453_avr32dd20_20261206-120000_flash.hex`. */
export function mcuFromBackupFileName(name: string): string | null {
  const m = /(?:^|_)((?:attiny|atmega|avr)[0-9a-z]+)_\d{8}-\d{6}_flash\.hex$/i.exec(name);
  return m ? m[1].toLowerCase() : null;
}
