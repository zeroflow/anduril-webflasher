/**
 * Favourite settings (change add-favourite-settings, design D4): one set, kept in this browser, by
 * meaning (see `toFavourite` / `fromFavourite` in settings-model.ts). The record allows more sets
 * later (`id`, `name`); the page shows one.
 */
import type { Persistence } from './persistence';
import { sameFavouriteElement, type Favourite } from './settings-model';

export const FAVOURITES_FORMAT = 1;
export const DEFAULT_SET = 'default';

export interface FavouriteSet {
  format: typeof FAVOURITES_FORMAT;
  name: string | null;
  /** Release whose combined layout or light the set was last edited against; kept for migration. */
  release: string | null;
  /** ISO time of the last save. */
  savedAt: string;
  items: Favourite[];
}

/** Stored record: the set with its id. */
export interface StoredFavouriteSet extends FavouriteSet {
  id: string;
}

export class FavouritesError extends Error {
  override name = 'FavouritesError';
}

/** A set of a format this page does not know; the stored record is left as it is. */
export class UnknownFavouritesFormat extends FavouritesError {
  constructor(readonly format: unknown) {
    super(`The favourite settings were saved by a newer version of this page (format ${String(format)}) and cannot be read here.`);
  }
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const isKey = (x: unknown): x is { key: string } => isObj(x) && typeof x.key === 'string';
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x);

function isValue(v: unknown): boolean {
  if (!isObj(v)) return false;
  if ('level' in v) return isNum(v.level) && isNum(v.of) && v.of > 0;
  if ('n' in v) return isNum(v.n);
  if ('lastStrobe' in v) return v.lastStrobe === true;
  if ('key' in v) return typeof v.key === 'string';
  if ('hi' in v) return typeof v.hi === 'string' && (v.lo === undefined || typeof v.lo === 'string');
  if ('modes' in v) return Array.isArray(v.modes) && v.modes.every((m) => typeof m === 'string');
  return false;
}

function isFavourite(f: unknown): f is Favourite {
  return isObj(f) && typeof f.field === 'string'
    && (f.element === null || isNum(f.element) || isKey(f.element)) && isValue(f.value);
}

/**
 * Read a set from storage or a file: the known format, else `UnknownFavouritesFormat`; a known
 * format with a malformed body is a `FavouritesError`.
 */
export function parseFavouriteSet(x: unknown): FavouriteSet {
  if (!isObj(x)) throw new FavouritesError('The favourite settings are not readable.');
  if (x.format !== FAVOURITES_FORMAT) throw new UnknownFavouritesFormat(x.format);
  if (!Array.isArray(x.items) || !x.items.every(isFavourite) || typeof x.savedAt !== 'string') {
    throw new FavouritesError('The favourite settings are not readable.');
  }
  return {
    format: FAVOURITES_FORMAT, name: typeof x.name === 'string' ? x.name : null,
    release: typeof x.release === 'string' ? x.release : null, savedAt: x.savedAt, items: x.items as Favourite[],
  };
}

/** A new set of `items`, made now. */
export function favouriteSet(items: Favourite[], release: string | null, now = new Date()): FavouriteSet {
  return { format: FAVOURITES_FORMAT, name: null, release, savedAt: now.toISOString(), items };
}

/** `set` with `fav` added, replacing a favourite of the same element. */
export function withFavourite(items: Favourite[], fav: Favourite): Favourite[] {
  const i = items.findIndex((x) => sameFavouriteElement(x, fav));
  return i < 0 ? [...items, fav] : items.map((x, k) => (k === i ? fav : x));
}

/** `items` without the favourite of the same element as `fav`. */
export function withoutFavourite(items: Favourite[], fav: Favourite): Favourite[] {
  return items.filter((x) => !sameFavouriteElement(x, fav));
}

/** Where the set is kept. The IndexedDB one is the real one; tests and the dev fake use memory. */
export interface FavouritesStore {
  /** The stored set, null when none. Throws `UnknownFavouritesFormat` for a newer format, leaving it stored. */
  load(): Promise<FavouriteSet | null>;
  /** Replace the stored set. Refuses to overwrite a set of a newer format. */
  save(set: FavouriteSet): Promise<void>;
  /** Remove the stored set. */
  clear(): Promise<void>;
}

/**
 * Shared behaviour of the stores over a record get/put/delete: format checks, and persistent
 * storage asked for on the first save (design D4).
 */
export abstract class RecordFavouritesStore implements FavouritesStore {
  constructor(private readonly persistence?: Persistence) {}

  protected abstract get(): Promise<unknown>;
  protected abstract put(record: StoredFavouriteSet): Promise<void>;
  protected abstract delete(): Promise<void>;

  async load(): Promise<FavouriteSet | null> {
    const r = await this.get();
    return r === undefined || r === null ? null : parseFavouriteSet(r);
  }

  async save(set: FavouriteSet): Promise<void> {
    const before = await this.get();
    if (isObj(before) && before.format !== FAVOURITES_FORMAT) throw new UnknownFavouritesFormat(before.format);
    await this.put({ id: DEFAULT_SET, ...parseFavouriteSet(set) });
    if (before === undefined || before === null) await this.persistence?.request();
  }

  clear(): Promise<void> {
    return this.delete();
  }
}

/** In memory, for tests and the dev fake. */
export class MemoryFavouritesStore extends RecordFavouritesStore {
  record: unknown = null;

  protected async get(): Promise<unknown> {
    return this.record === null ? null : structuredClone(this.record);
  }

  protected async put(record: StoredFavouriteSet): Promise<void> {
    this.record = structuredClone(record);
  }

  protected async delete(): Promise<void> {
    this.record = null;
  }
}

/** What the page knows of the stored set. */
export type FavouritesStatus =
  | { kind: 'loading' }
  | { kind: 'ready'; set: FavouriteSet | null }
  /** Storage could not be opened or read, or the set has a newer format; nothing can be saved. */
  | { kind: 'error'; message: string };

/**
 * The one set of the page, shared by the light editor and the favourites section (like the
 * backup library's `LibraryStore`): loads once, saves through the store, and tells subscribers.
 */
export class FavouritesHub {
  private listeners = new Set<(s: FavouritesStatus) => void>();
  private s: FavouritesStatus = { kind: 'loading' };
  private readonly store: Promise<FavouritesStore>;
  private loaded: Promise<void>;

  constructor(store: FavouritesStore | Promise<FavouritesStore>, private readonly now: () => Date = () => new Date()) {
    this.store = Promise.resolve(store);
    this.loaded = this.reload();
  }

  get status(): FavouritesStatus {
    return this.s;
  }

  /** The stored favourites; empty while loading, on error or without a set. */
  get items(): Favourite[] {
    return this.s.kind === 'ready' ? this.s.set?.items ?? [] : [];
  }

  /** Resolves when the first load has finished (successfully or not). */
  ready(): Promise<void> {
    return this.loaded;
  }

  subscribe(fn: (s: FavouritesStatus) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private set(s: FavouritesStatus): void {
    this.s = s;
    for (const fn of this.listeners) fn(s);
  }

  /** Read the stored set again (after an import). */
  async reload(): Promise<void> {
    try {
      this.set({ kind: 'ready', set: await (await this.store).load() });
    } catch (e) {
      this.set({ kind: 'error', message: e instanceof FavouritesError ? e.message : `The favourite settings could not be read (${(e as Error).message}).` });
    }
  }

  private writable(): void {
    if (this.s.kind === 'error') throw new FavouritesError(this.s.message);
    if (this.s.kind === 'loading') throw new FavouritesError('The favourite settings are still loading.');
  }

  /** Store `items` as the set (an empty list removes it). */
  async save(items: Favourite[], release: string | null): Promise<void> {
    this.writable();
    const store = await this.store;
    if (!items.length) {
      await store.clear();
      this.set({ kind: 'ready', set: null });
      return;
    }
    const set = favouriteSet(items, release, this.now());
    await store.save(set);
    this.set({ kind: 'ready', set });
  }

  /** Replace the set as a whole (import); null removes it. */
  async replace(set: FavouriteSet | null): Promise<void> {
    const store = await this.store;
    if (set) await store.save(set);
    else await store.clear();
    this.set({ kind: 'ready', set });
  }

  async clear(): Promise<void> {
    await this.save([], null);
  }
}
