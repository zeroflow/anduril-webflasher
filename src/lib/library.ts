/**
 * Backup library (change add-backup-library, design D3/D4): completed backups kept in the
 * browser per chip, deduplicated by content, section data stored once per SHA-256.
 *
 * The workflow only sees the `BackupLibrary` interface. `MemoryLibrary` serves tests and
 * is the reference for `IdbLibrary` (library-idb.ts); both share the record logic here.
 */
import { buildBackupZip, contentId, sectionsOf, type Backup, type BackupSection } from './backup';
import { isIspMcu } from './mcu';

export interface StoredChip {
  /** `<mcu>:<serial>`, or `<mcu>:model-<model number>` / `<mcu>:unidentified` for an ISP light (see `libraryKey`). */
  chipId: string;
  mcu: string;
  /** Null for an ISP light: its MCU has no serial number, the entry groups by model. */
  serial: string | null;
  /** Model number the entry groups by; set only when `serial` is null (null: the unidentified group). */
  modelNumber?: string | null;
  /** User's name; never set on a model group (it is not one light). */
  name: string | null;
  firstSeen: Date;
  lastSeen: Date;
}

export interface StoredSection {
  address: number;
  size: number;
  sha256: string;
}

export interface StoredState {
  chipId: string;
  contentId: string;
  firstSeen: Date;
  lastSeen: Date;
  signature: string;
  modelNumber: string | null;
  versionString: string | null;
  flashEmpty: boolean;
  /** The sections the backup has (UPDI: flash, EEPROM, fuses, user row). */
  sections: Record<'flash' | 'eeprom' | 'fuses', StoredSection> & Partial<Record<'userrow' | 'lock', StoredSection>>;
}

export interface StoredBlob {
  sha256: string;
  data: Uint8Array;
}

export interface PutInput {
  backup: Backup;
  /** Default: `backup.createdAt`. Imports pass the recorded times. */
  firstSeen?: Date;
  lastSeen?: Date;
  /** Imported chip name; a non-empty one replaces the stored name. */
  chipName?: string | null;
  /** Imported chip times (an export records them per chip); default: the state's times. */
  chipFirstSeen?: Date;
  chipLastSeen?: Date;
}

export interface PutResult {
  result: 'added' | 'updated';
  state: StoredState;
  chip: StoredChip;
}

export interface BackupLibrary {
  chip(chipId: string): Promise<StoredChip | null>;
  chips(): Promise<StoredChip[]>;
  /** States of a chip, newest (`lastSeen`) first. */
  states(chipId: string): Promise<StoredState[]>;
  blob(sha256: string): Promise<Uint8Array | null>;
  /** Store a backup of an identified chip; same content as a stored state only updates its times. */
  put(input: PutInput): Promise<PutResult>;
  /** Set or clear (null / blank) a chip's name. */
  rename(chipId: string, name: string | null): Promise<void>;
  deleteState(chipId: string, contentId: string): Promise<void>;
  /** The chip, its name and all its states. */
  deleteChip(chipId: string): Promise<void>;
}

export const MODEL_GROUP_NO_NAME = 'Grouped backups cannot be named: they may come from several lights.';

export class LibraryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LibraryError';
  }
}

export function chipIdFor(mcu: string, serial: string): string {
  return `${mcu}:${serial}`;
}

/** Key of the group of an ISP MCU's backups that have neither serial nor model number. */
export const unidentifiedKey = (mcu: string): string => `${mcu}:unidentified`;

/**
 * Library key of a backup (add-isp-usbasp D8): MCU plus serial number. An ISP MCU has no
 * serial number, so its backups group by MCU plus the model number of the firmware read;
 * without a model number (no version string, empty flash) they go to the MCU's unidentified
 * group (keep-unidentified-backups D1). UPDI chips whose serial number could not be read
 * are not stored.
 */
export function libraryKey(b: { mcu: string; serial: string | null; modelNumber: string | null }): string | null {
  if (b.serial) return chipIdFor(b.mcu, b.serial);
  if (isIspMcu(b.mcu)) return b.modelNumber ? `${b.mcu}:model-${b.modelNumber}` : unidentifiedKey(b.mcu);
  return null;
}

/** Whether an entry groups backups (by model, or the unidentified group) instead of naming one chip. */
export const isModelGroup = (c: Pick<StoredChip, 'serial'>): boolean => c.serial === null;

/** Whether an entry is an ISP MCU's group of backups without serial or model number. */
export const isUnidentifiedGroup = (c: Pick<StoredChip, 'serial' | 'modelNumber'>): boolean => c.serial === null && !c.modelNumber;

const minDate = (a: Date, b: Date) => (a.getTime() <= b.getTime() ? a : b);
const maxDate = (a: Date, b: Date) => (a.getTime() >= b.getTime() ? a : b);

export const newestFirst = (a: StoredState, b: StoredState) => b.lastSeen.getTime() - a.lastSeen.getTime();

/** Everything `put` needs, computed before any storage transaction starts. */
export interface PreparedPut {
  chipId: string;
  chip: StoredChip;
  state: StoredState;
  blobs: StoredBlob[];
  chipName: string | null;
}

export async function preparePut(input: PutInput): Promise<PreparedPut> {
  const b = input.backup;
  const chipId = libraryKey(b);
  if (!chipId) {
    throw new LibraryError('The chip is not identified (no serial number); its backup cannot be stored.');
  }
  const group = !b.serial;
  const firstSeen = input.firstSeen ?? b.createdAt;
  const lastSeen = input.lastSeen ?? b.createdAt;
  const present = sectionsOf(b.sections);
  const sha = Object.fromEntries(present.map((s) => [s, b.sections[s]!.sha256])) as Partial<Record<BackupSection, string>>;
  const state: StoredState = {
    chipId,
    contentId: await contentId(sha),
    firstSeen,
    lastSeen,
    signature: b.signature,
    modelNumber: b.modelNumber,
    versionString: b.versionString,
    flashEmpty: b.flashEmpty,
    sections: Object.fromEntries(present.map((s) => [s, { address: b.sections[s]!.address, size: b.sections[s]!.data.length, sha256: sha[s]! }])) as StoredState['sections'],
  };
  const chipName = group ? null : input.chipName?.trim() || null;
  const chip: StoredChip = {
    chipId, mcu: b.mcu, serial: b.serial, ...(group ? { modelNumber: b.modelNumber } : {}), name: chipName,
    firstSeen: minDate(input.chipFirstSeen ?? firstSeen, firstSeen),
    lastSeen: maxDate(input.chipLastSeen ?? lastSeen, lastSeen),
  };
  const blobs = present.map((s) => ({ sha256: sha[s]!, data: b.sections[s]!.data }));
  return { chipId, chip, state, blobs, chipName };
}

/** Merge a new state into a stored one: earliest first seen, latest last seen. */
export function mergeState(stored: StoredState, incoming: StoredState): StoredState {
  return { ...stored, firstSeen: minDate(stored.firstSeen, incoming.firstSeen), lastSeen: maxDate(stored.lastSeen, incoming.lastSeen) };
}

export function mergeChip(stored: StoredChip, incoming: StoredChip, importedName: string | null): StoredChip {
  return {
    ...stored,
    name: importedName ?? stored.name,
    firstSeen: minDate(stored.firstSeen, incoming.firstSeen),
    lastSeen: maxDate(stored.lastSeen, incoming.lastSeen),
  };
}

export function stateKey(chipId: string, contentId: string): string {
  return `${chipId}\n${contentId}`;
}

/** SHA-256 values of all sections a list of states refers to. */
export function referencedBlobs(states: Iterable<StoredState>): Set<string> {
  const out = new Set<string>();
  for (const st of states) for (const s of sectionsOf(st.sections)) out.add(st.sections[s]!.sha256);
  return out;
}

/** Rebuild a full backup from a stored state (for download and restore). */
export async function loadBackup(lib: BackupLibrary, chip: StoredChip, state: StoredState): Promise<Backup> {
  const sections = {} as Backup['sections'];
  for (const s of sectionsOf(state.sections)) {
    const m = state.sections[s]!;
    const data = await lib.blob(m.sha256);
    if (!data) throw new LibraryError(`The stored ${s} data of this state is missing.`);
    sections[s] = { address: m.address, data, sha256: m.sha256 };
  }
  return {
    mcu: chip.mcu,
    signature: state.signature,
    serial: chip.serial,
    createdAt: state.lastSeen,
    modelNumber: state.modelNumber,
    versionString: state.versionString,
    flashEmpty: state.flashEmpty,
    sections,
  };
}

/** A stored state as a backup ZIP with its times and the stored chip name (design D4). */
export async function stateZip(lib: BackupLibrary, chipId: string, contentId: string): Promise<{ name: string; bytes: Uint8Array }> {
  const chip = await lib.chip(chipId);
  const state = chip && (await lib.states(chipId)).find((st) => st.contentId === contentId);
  if (!chip || !state) throw new LibraryError('This backup is no longer stored.');
  const backup = await loadBackup(lib, chip, state);
  return buildBackupZip(backup, { chipName: chip.name, firstSeen: state.firstSeen, lastSeen: state.lastSeen, contentId: state.contentId });
}

const clone = <T>(v: T): T => structuredClone(v);

/** In-memory library, for tests and as the reference behaviour. */
export class MemoryLibrary implements BackupLibrary {
  readonly chipsById = new Map<string, StoredChip>();
  readonly statesByKey = new Map<string, StoredState>();
  readonly blobs = new Map<string, Uint8Array>();

  async chip(chipId: string): Promise<StoredChip | null> {
    const c = this.chipsById.get(chipId);
    return c ? clone(c) : null;
  }

  async chips(): Promise<StoredChip[]> {
    return [...this.chipsById.values()].map(clone);
  }

  async states(chipId: string): Promise<StoredState[]> {
    return [...this.statesByKey.values()].filter((s) => s.chipId === chipId).map(clone).sort(newestFirst);
  }

  async blob(sha256: string): Promise<Uint8Array | null> {
    const b = this.blobs.get(sha256);
    return b ? b.slice() : null;
  }

  async put(input: PutInput): Promise<PutResult> {
    const p = await preparePut(input);
    for (const b of p.blobs) if (!this.blobs.has(b.sha256)) this.blobs.set(b.sha256, b.data.slice());
    const key = stateKey(p.chipId, p.state.contentId);
    const storedState = this.statesByKey.get(key);
    const state = storedState ? mergeState(storedState, p.state) : p.state;
    this.statesByKey.set(key, state);
    const storedChip = this.chipsById.get(p.chipId);
    const chip = storedChip ? mergeChip(storedChip, p.chip, p.chipName) : p.chip;
    this.chipsById.set(p.chipId, chip);
    return { result: storedState ? 'updated' : 'added', state: clone(state), chip: clone(chip) };
  }

  async rename(chipId: string, name: string | null): Promise<void> {
    const c = this.chipsById.get(chipId);
    if (!c) throw new LibraryError('This chip is not stored.');
    if (isModelGroup(c)) throw new LibraryError(MODEL_GROUP_NO_NAME);
    this.chipsById.set(chipId, { ...c, name: name?.trim() || null });
  }

  async deleteState(chipId: string, contentId: string): Promise<void> {
    const key = stateKey(chipId, contentId);
    const st = this.statesByKey.get(key);
    if (!st) return;
    this.statesByKey.delete(key);
    this.dropUnreferenced(referencedBlobs([st]));
  }

  async deleteChip(chipId: string): Promise<void> {
    const gone = [...this.statesByKey.entries()].filter(([, s]) => s.chipId === chipId);
    for (const [k] of gone) this.statesByKey.delete(k);
    this.chipsById.delete(chipId);
    this.dropUnreferenced(referencedBlobs(gone.map(([, s]) => s)));
  }

  private dropUnreferenced(candidates: Set<string>): void {
    const used = referencedBlobs(this.statesByKey.values());
    for (const sha of candidates) if (!used.has(sha)) this.blobs.delete(sha);
  }
}
