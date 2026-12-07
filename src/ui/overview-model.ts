/**
 * State and actions of the overview "Backups in this browser" (change add-backup-overview,
 * design D2/D4). No DOM here: `OverviewView` renders `state` and forwards user actions.
 * Works without a connection; reloads after every library change on the page (design D1).
 */
import { stateZip, type StoredState } from '../lib/library';
import type { ChipSummary, LibraryStore } from '../lib/library-store';
import { importSummary } from '../lib/library-transfer';
import type { Persistence, PersistenceStatus } from '../lib/persistence';
import type { PendingDelete } from './library-view';

export interface OverviewState {
  /** `loading` until storage answered; `unavailable` when it cannot be opened. */
  status: 'loading' | 'ready' | 'unavailable';
  /** Why storage is unavailable, or why the last action failed. */
  error: string | null;
  chips: ChipSummary[];
  /** States of the expanded chips (loaded on expand); `null` while loading. */
  expanded: ReadonlyMap<string, StoredState[] | null>;
  /** Chip id of the connected light, if it is identified. */
  connected: string | null;
  pendingDelete: PendingDelete;
  persistence: PersistenceStatus | null;
  /** Result of the last import, for the user. */
  message: string | null;
}

export class OverviewModel {
  private s: OverviewState = {
    status: 'loading', error: null, chips: [], expanded: new Map(), connected: null, pendingDelete: null, persistence: null, message: null,
  };
  private listeners = new Set<(s: OverviewState) => void>();
  private loads = 0;

  constructor(private store: LibraryStore, private persistence?: Persistence) {
    store.subscribe(() => void this.load());
  }

  get state(): OverviewState {
    return this.s;
  }

  subscribe(fn: (s: OverviewState) => void): () => void {
    this.listeners.add(fn);
    fn(this.s);
    return () => this.listeners.delete(fn);
  }

  private set(patch: Partial<OverviewState>): void {
    this.s = { ...this.s, ...patch };
    for (const fn of this.listeners) fn(this.s);
  }

  /** (Re)read chips, the expanded chips' states and the persistence status. */
  async load(): Promise<void> {
    const n = ++this.loads;
    try {
      await this.store.ready();
    } catch (e) {
      this.set({ status: 'unavailable', error: (e as Error).message, chips: [], expanded: new Map() });
      return;
    }
    try {
      const chips = await this.store.summaries();
      const ids = new Set(chips.map((c) => c.chipId));
      const expanded = new Map<string, StoredState[] | null>();
      for (const id of this.s.expanded.keys()) if (ids.has(id)) expanded.set(id, await this.store.states(id));
      const persistence = (await this.persistence?.status()) ?? null;
      if (n !== this.loads) return; // a later load is under way
      this.set({ status: 'ready', chips, expanded, persistence, pendingDelete: this.stillThere(this.s.pendingDelete, expanded, ids) });
    } catch (e) {
      if (n === this.loads) this.set({ status: 'ready', error: `The backups in this browser could not be read: ${(e as Error).message}` });
    }
  }

  /** A pending delete whose target is gone is dropped. */
  private stillThere(p: PendingDelete, expanded: Map<string, StoredState[] | null>, ids: Set<string>): PendingDelete {
    if (!p?.chipId || !ids.has(p.chipId)) return null;
    if (p.kind === 'state' && !expanded.get(p.chipId)?.some((st) => st.contentId === p.contentId)) return null;
    return p;
  }

  setConnected(chipId: string | null): void {
    if (chipId !== this.s.connected) this.set({ connected: chipId });
  }

  async expand(chipId: string): Promise<void> {
    if (this.s.expanded.has(chipId)) return;
    this.set({ expanded: new Map(this.s.expanded).set(chipId, null) });
    try {
      const states = await this.store.states(chipId);
      if (this.s.expanded.has(chipId)) this.set({ expanded: new Map(this.s.expanded).set(chipId, states) });
    } catch (e) {
      this.fail('Reading the backups', e);
    }
  }

  collapse(chipId: string): void {
    if (!this.s.expanded.has(chipId)) return;
    const expanded = new Map(this.s.expanded);
    expanded.delete(chipId);
    const p = this.s.pendingDelete;
    this.set({ expanded, pendingDelete: p?.chipId === chipId ? null : p });
  }

  askDelete(p: PendingDelete): void {
    this.set({ pendingDelete: p, error: null });
  }

  /** Delete what `askDelete` named; nothing is removed before this call. */
  async confirmDelete(): Promise<void> {
    const p = this.s.pendingDelete;
    this.set({ pendingDelete: null });
    if (!p?.chipId) return;
    try {
      if (p.kind === 'state') await this.store.deleteState(p.chipId, p.contentId);
      else await this.store.deleteChip(p.chipId);
    } catch (e) {
      this.fail(p.kind === 'state' ? 'Deleting the backup' : 'Deleting the light', e);
    }
  }

  async rename(chipId: string, name: string | null): Promise<void> {
    try {
      await this.store.rename(chipId, name);
    } catch (e) {
      this.fail('Renaming the light', e);
    }
  }

  /** A stored state as backup ZIP (as defined in device-backup). */
  download(chipId: string, contentId: string): Promise<{ name: string; bytes: Uint8Array }> {
    return stateZip(this.store, chipId, contentId);
  }

  exportAll(now?: Date): Promise<{ name: string; bytes: Uint8Array; states: number }> {
    return this.store.exportAll(now);
  }

  /** Import an export or single backup ZIP; the result goes to `message`. */
  async importFile(fileName: string, bytes: Uint8Array): Promise<void> {
    try {
      const report = await this.store.importZip(bytes);
      this.set({ message: `${fileName}: ${importSummary(report)}`, error: null });
      if (report.added + report.updated > 0) {
        await this.persistence?.request();
        await this.load();
      }
    } catch (e) {
      this.set({ message: `Refused: ${fileName} could not be imported: ${(e as Error).message}. Nothing was imported.` });
    }
  }

  /** Show an error of an action in the overview. */
  report(message: string): void {
    this.set({ error: message });
  }

  private fail(what: string, e: unknown): void {
    this.set({ error: `${what} failed: ${(e as Error).message}` });
  }
}
