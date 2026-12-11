/**
 * IndexedDB store of the favourite settings (add-favourite-settings D4). A database of its own,
 * `anduril-webflasher-favourites` version 1 with store `sets` (key `id`), so the backup library's
 * database stays at version 1 and older pages keep opening it.
 */
import { FavouritesError, RecordFavouritesStore, DEFAULT_SET, type StoredFavouriteSet } from './favourites';
import type { Persistence } from './persistence';

export const FAVOURITES_DB = 'anduril-webflasher-favourites';
const VERSION = 1;

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export class IdbFavouritesStore extends RecordFavouritesStore {
  private constructor(private readonly db: IDBDatabase, persistence?: Persistence) {
    super(persistence);
  }

  static open(factory: IDBFactory = indexedDB, persistence?: Persistence, name = FAVOURITES_DB): Promise<IdbFavouritesStore> {
    return new Promise((resolve, reject) => {
      let r: IDBOpenDBRequest;
      try {
        r = factory.open(name, VERSION);
      } catch (e) {
        reject(e);
        return;
      }
      r.onupgradeneeded = () => {
        if (!r.result.objectStoreNames.contains('sets')) r.result.createObjectStore('sets', { keyPath: 'id' });
      };
      r.onsuccess = () => resolve(new IdbFavouritesStore(r.result, persistence));
      r.onerror = () => reject(r.error ?? new FavouritesError('The browser storage could not be opened.'));
      r.onblocked = () => reject(new FavouritesError('The browser storage is blocked by another tab of this page.'));
    });
  }

  close(): void {
    this.db.close();
  }

  private async run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const t = this.db.transaction(['sets'], mode);
    const done = new Promise<void>((resolve, reject) => {
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error ?? new FavouritesError('The browser storage transaction was aborted.'));
    });
    const [v] = await Promise.all([req(fn(t.objectStore('sets'))), done]);
    return v;
  }

  protected get(): Promise<unknown> {
    return this.run('readonly', (s) => s.get(DEFAULT_SET));
  }

  protected async put(record: StoredFavouriteSet): Promise<void> {
    await this.run('readwrite', (s) => s.put(record));
  }

  protected async delete(): Promise<void> {
    await this.run('readwrite', (s) => s.delete(DEFAULT_SET));
  }
}
