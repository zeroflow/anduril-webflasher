/**
 * Export and import of the backup library (design D5).
 *
 *   anduril-webflasher-backups_<YYYYMMDD-HHMMSS>.zip
 *     library.json   { tool, format: 2, exportedAt, chips: [{ chipId, mcu, serial, name, firstSeen, lastSeen }] }
 *     <safe name or mcu>_<serial>/<single-backup file name without .zip>/flash.hex … backup.json
 *     favourites.json  the favourite settings, when a set is stored (add-favourite-settings D7):
 *                      { format, name, release, savedAt, items }; optional, so `format` stays 2
 *
 * Import takes such an export or a single backup ZIP. Every state is verified (section
 * checksums, recorded content id) before anything is written for it; a state that fails
 * is skipped and named in the report.
 */
import { strFromU8, strToU8, zipSync } from 'fflate';
import { FavouritesError, UnknownFavouritesFormat, parseFavouriteSet, type FavouriteSet } from './favourites';
import {
  BACKUP_FORMAT, BackupFormatError, TOOL, backupBaseName, backupEntries, readBackupEntries, safeName, timestamp, unzip,
} from './backup';
import { libraryKey, loadBackup, type BackupLibrary } from './library';
import { isIspMcu } from './mcu';

export interface LibraryJson {
  tool: string;
  format: number;
  exportedAt: string;
  /** `serial` is null and `modelNumber` set for an ISP model group (add-isp-usbasp D8). */
  chips: { chipId: string; mcu: string; serial: string | null; modelNumber?: string | null; name: string | null; firstSeen: string; lastSeen: string }[];
}

export async function exportAll(
  lib: BackupLibrary, now = new Date(), favourites: FavouriteSet | null = null,
): Promise<{ name: string; bytes: Uint8Array; states: number }> {
  const chips = await lib.chips();
  const files: Record<string, Uint8Array> = {};
  if (favourites) files['favourites.json'] = strToU8(JSON.stringify(favourites, null, 2) + '\n');
  let count = 0;
  const index: LibraryJson = { tool: TOOL, format: BACKUP_FORMAT, exportedAt: now.toISOString(), chips: [] };
  const usedChipDirs = new Set<string>();
  for (const chip of chips.sort((a, b) => a.chipId.localeCompare(b.chipId))) {
    index.chips.push({
      chipId: chip.chipId, mcu: chip.mcu, serial: chip.serial, ...(chip.serial === null ? { modelNumber: chip.modelNumber ?? null } : {}), name: chip.name,
      firstSeen: chip.firstSeen.toISOString(), lastSeen: chip.lastSeen.toISOString(),
    });
    const chipDir = unique(`${safeName(chip.name ?? chip.mcu)}_${chip.serial ?? `model-${chip.modelNumber}`}`, usedChipDirs);
    const usedStateDirs = new Set<string>();
    for (const state of await lib.states(chip.chipId)) {
      const backup = await loadBackup(lib, chip, state);
      const stateDir = unique(backupBaseName({ ...backup, chipName: chip.name }, state.lastSeen), usedStateDirs);
      Object.assign(files, backupEntries(backup, {
        chipName: chip.name, firstSeen: state.firstSeen, lastSeen: state.lastSeen, contentId: state.contentId,
      }, `${chipDir}/${stateDir}/`));
      count++;
    }
  }
  files['library.json'] = strToU8(JSON.stringify(index, null, 2) + '\n');
  return { name: `anduril-webflasher-backups_${timestamp(now)}.zip`, bytes: zipSync(files, { mtime: now }), states: count };
}

function unique(name: string, used: Set<string>): string {
  let out = name;
  for (let i = 2; used.has(out); i++) out = `${name}-${i}`;
  used.add(out);
  return out;
}

export interface ImportReport {
  added: number;
  updated: number;
  /** States not imported, by path in the ZIP, with the reason. */
  skipped: { path: string; reason: string }[];
  /** The file's favourite settings (add-favourite-settings D7): replaced the stored set, or not imported and why. Absent without them. */
  favourites?: { result: 'replaced' } | { result: 'not-imported'; reason: string };
}

/** Where an import puts favourite settings: replaces the stored set. */
export interface FavouritesTarget {
  replace(set: FavouriteSet): Promise<void>;
}

/** Import an export ZIP or a single backup ZIP into `lib`. Throws for a file that is neither. */
export async function importZip(lib: BackupLibrary, bytes: Uint8Array, favourites?: FavouritesTarget): Promise<ImportReport> {
  const files = unzip(bytes);
  const report: ImportReport = { added: 0, updated: 0, skipped: [] };
  let chipsById = new Map<string, LibraryJson['chips'][number]>();
  let prefixes: string[];

  if (files['library.json']) {
    let index: LibraryJson;
    try {
      index = JSON.parse(strFromU8(files['library.json'])) as LibraryJson;
    } catch {
      throw new BackupFormatError('library.json is not valid JSON');
    }
    if (index.format !== BACKUP_FORMAT) {
      throw new BackupFormatError(`unknown export format ${JSON.stringify(index.format ?? null)} (this page reads format ${BACKUP_FORMAT})`);
    }
    chipsById = new Map((index.chips ?? []).map((c) => [c.chipId, c]));
    if (files['favourites.json'] && favourites) report.favourites = await importFavourites(files['favourites.json'], favourites);
    prefixes = Object.keys(files).filter((p) => p.endsWith('/backup.json')).map((p) => p.slice(0, -'backup.json'.length)).sort();
  } else if (files['backup.json']) {
    prefixes = [''];
  } else {
    throw new BackupFormatError('the ZIP holds neither an export (library.json) nor a backup (backup.json)');
  }

  for (const prefix of prefixes) {
    const path = prefix.replace(/\/$/, '') || 'backup';
    let read;
    try {
      read = await readBackupEntries(files, prefix);
    } catch (e) {
      // A single backup in an unknown format is not something to skip silently.
      if (prefix === '') throw e;
      report.skipped.push({ path, reason: (e as Error).message });
      continue;
    }
    const b = read.backup;
    const chipId = libraryKey(b);
    if (!chipId) {
      report.skipped.push({ path, reason: b.serial === null && isIspMcu(b.mcu) && !b.modelNumber
        ? 'no serial number and no model number' : 'the chip is not identified (no serial number)' });
      continue;
    }
    const entry = chipsById.get(chipId);
    const date = (v: string | undefined) => (v && !Number.isNaN(new Date(v).getTime()) ? new Date(v) : undefined);
    try {
      const r = await lib.put({
        backup: b,
        firstSeen: read.firstSeen,
        lastSeen: read.lastSeen,
        chipName: entry ? entry.name : read.chipName,
        chipFirstSeen: date(entry?.firstSeen),
        chipLastSeen: date(entry?.lastSeen),
      });
      report[r.result]++;
    } catch (e) {
      report.skipped.push({ path, reason: (e as Error).message });
    }
  }
  return report;
}

/** Replace the stored favourites with those of a file; a newer or unreadable format leaves them. */
async function importFavourites(data: Uint8Array, target: FavouritesTarget): Promise<NonNullable<ImportReport['favourites']>> {
  let set: FavouriteSet;
  try {
    set = parseFavouriteSet(JSON.parse(strFromU8(data)));
  } catch (e) {
    const reason = e instanceof UnknownFavouritesFormat ? `format ${String(e.format)} is newer than this page`
      : e instanceof FavouritesError ? 'not readable' : 'not valid JSON';
    return { result: 'not-imported', reason };
  }
  try {
    await target.replace(set);
  } catch (e) {
    return { result: 'not-imported', reason: (e as Error).message };
  }
  return { result: 'replaced' };
}

/** One line for the user, e.g. "Imported 3 backups (1 already stored). Skipped: …". */
export function importSummary(r: ImportReport): string {
  const parts = [`Imported ${r.added} new backup${r.added === 1 ? '' : 's'}${r.updated ? ` (${r.updated} already stored)` : ''}.`];
  if (r.skipped.length) parts.push(`Not imported: ${r.skipped.map((s) => `${s.path} (${s.reason})`).join('; ')}.`);
  if (r.favourites?.result === 'replaced') parts.push('The favourite settings were replaced by those in the file.');
  if (r.favourites?.result === 'not-imported') parts.push(`The favourite settings in the file were not imported (${r.favourites.reason}); yours are unchanged.`);
  return parts.join(' ');
}
