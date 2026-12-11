/**
 * One library per page, shared by the wizard and the overview (change add-backup-overview,
 * design D1). Wraps the `BackupLibrary` promise and tells subscribers which chips a
 * successful write touched (`'*'` after an import), so every view can reload.
 */
import { exportAll, importZip, type ImportReport } from './library-transfer';
import type { FavouritesHub } from './favourites';
import type { BackupLibrary, PutInput, PutResult, StoredChip, StoredState } from './library';

/** A stored chip with the number of its states, for the overview. */
export interface ChipSummary extends StoredChip {
  stateCount: number;
}

/** Chip ids touched by a write; `'*'` when any chip may have changed. */
export type Touched = readonly string[] | '*';

export class LibraryStore implements BackupLibrary {
  private listeners = new Set<(touched: Touched) => void>();
  private readonly lib: Promise<BackupLibrary>;

  /** `favourites`: exported with the library and replaced by an import (add-favourite-settings D7). */
  constructor(lib: BackupLibrary | Promise<BackupLibrary>, private readonly favourites?: FavouritesHub) {
    this.lib = Promise.resolve(lib);
    this.lib.catch(() => undefined); // reported by each call
  }

  /** Resolves when storage is open; rejects with the open error. */
  ready(): Promise<void> {
    return this.lib.then(() => undefined);
  }

  subscribe(fn: (touched: Touched) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(touched: Touched): void {
    for (const fn of this.listeners) fn(touched);
  }

  async chip(chipId: string): Promise<StoredChip | null> {
    return (await this.lib).chip(chipId);
  }

  async chips(): Promise<StoredChip[]> {
    return (await this.lib).chips();
  }

  async states(chipId: string): Promise<StoredState[]> {
    return (await this.lib).states(chipId);
  }

  async blob(sha256: string): Promise<Uint8Array | null> {
    return (await this.lib).blob(sha256);
  }

  /** Every stored chip with its state count, most recently seen first. */
  async summaries(): Promise<ChipSummary[]> {
    const lib = await this.lib;
    const chips = await lib.chips();
    const counts = await Promise.all(chips.map((c) => lib.states(c.chipId).then((st) => st.length)));
    return chips.map((c, i) => ({ ...c, stateCount: counts[i] })).sort((a, b) => b.lastSeen.getTime() - a.lastSeen.getTime());
  }

  async put(input: PutInput): Promise<PutResult> {
    const r = await (await this.lib).put(input);
    this.notify([r.chip.chipId]);
    return r;
  }

  async rename(chipId: string, name: string | null): Promise<void> {
    await (await this.lib).rename(chipId, name);
    this.notify([chipId]);
  }

  async deleteState(chipId: string, contentId: string): Promise<void> {
    await (await this.lib).deleteState(chipId, contentId);
    this.notify([chipId]);
  }

  async deleteChip(chipId: string): Promise<void> {
    await (await this.lib).deleteChip(chipId);
    this.notify([chipId]);
  }

  /** Import an export or single backup ZIP (see library-transfer); notifies `'*'` once. */
  async importZip(bytes: Uint8Array): Promise<ImportReport> {
    // Writes go to the inner library: one notification for the whole file, not one per state.
    const report = await importZip(await this.lib, bytes, this.favourites);
    if (report.added + report.updated > 0) this.notify('*');
    return report;
  }

  async exportAll(now = new Date()): Promise<{ name: string; bytes: Uint8Array; states: number }> {
    const fav = this.favourites?.status;
    return exportAll(await this.lib, now, fav?.kind === 'ready' ? fav.set : null);
  }
}

/** True when a notification concerns `chipId`. */
export function touches(touched: Touched, chipId: string | null): boolean {
  return chipId !== null && (touched === '*' || touched.includes(chipId));
}
