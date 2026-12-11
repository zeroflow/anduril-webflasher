/**
 * IndexedDB backup library (design D4). Database `anduril-webflasher`, version 1:
 *
 *   chips   key chipId                 StoredChip
 *   states  key [chipId, contentId]    StoredState, index chipId
 *   blobs   key sha256                 { sha256, data }
 *
 * Every change runs in one read-write transaction over the stores it touches. Hashing
 * (`preparePut`) happens before the transaction, because a transaction closes as soon as
 * it waits on anything that is not an IndexedDB request.
 */
import {
  LibraryError, MODEL_GROUP_NO_NAME, isModelGroup, mergeChip, mergeState, newestFirst, preparePut, referencedBlobs,
  type BackupLibrary, type PutInput, type PutResult, type StoredBlob, type StoredChip, type StoredState,
} from './library';

export const DB_NAME = 'anduril-webflasher';
const DB_VERSION = 1;
type StoreName = 'chips' | 'states' | 'blobs';

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export class IdbLibrary implements BackupLibrary {
  private constructor(private db: IDBDatabase) {}

  /** Open (and create on first use) the library database. */
  static open(factory: IDBFactory = indexedDB, name = DB_NAME): Promise<IdbLibrary> {
    return new Promise((resolve, reject) => {
      let r: IDBOpenDBRequest;
      try {
        r = factory.open(name, DB_VERSION);
      } catch (e) {
        reject(e);
        return;
      }
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains('chips')) db.createObjectStore('chips', { keyPath: 'chipId' });
        if (!db.objectStoreNames.contains('states')) {
          db.createObjectStore('states', { keyPath: ['chipId', 'contentId'] }).createIndex('chipId', 'chipId');
        }
        if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs', { keyPath: 'sha256' });
      };
      r.onsuccess = () => resolve(new IdbLibrary(r.result));
      r.onerror = () => reject(r.error ?? new LibraryError('The browser storage could not be opened.'));
      r.onblocked = () => reject(new LibraryError('The browser storage is blocked by another tab of this page.'));
    });
  }

  close(): void {
    this.db.close();
  }

  /** Run `fn` in one transaction; resolves after the transaction has committed. */
  private tx<T>(stores: StoreName[], mode: IDBTransactionMode, fn: (t: IDBTransaction) => Promise<T>): Promise<T> {
    const t = this.db.transaction(stores, mode);
    const done = new Promise<void>((resolve, reject) => {
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error ?? new LibraryError('The browser storage transaction was aborted.'));
    });
    const result = fn(t).catch((e) => {
      try { t.abort(); } catch { /* already finished */ }
      throw e;
    });
    return Promise.all([result, done]).then(([v]) => v);
  }

  chip(chipId: string): Promise<StoredChip | null> {
    return this.tx(['chips'], 'readonly', async (t) => (await req(t.objectStore('chips').get(chipId))) ?? null);
  }

  chips(): Promise<StoredChip[]> {
    return this.tx(['chips'], 'readonly', (t) => req(t.objectStore('chips').getAll()));
  }

  states(chipId: string): Promise<StoredState[]> {
    return this.tx(['states'], 'readonly', async (t) =>
      ((await req(t.objectStore('states').index('chipId').getAll(chipId))) as StoredState[]).sort(newestFirst));
  }

  blob(sha256: string): Promise<Uint8Array | null> {
    return this.tx(['blobs'], 'readonly', async (t) => ((await req(t.objectStore('blobs').get(sha256))) as StoredBlob | undefined)?.data ?? null);
  }

  async put(input: PutInput): Promise<PutResult> {
    const p = await preparePut(input);
    return this.tx(['chips', 'states', 'blobs'], 'readwrite', async (t) => {
      const blobs = t.objectStore('blobs');
      for (const b of p.blobs) {
        if ((await req(blobs.count(b.sha256))) === 0) await req(blobs.add(b));
      }
      const states = t.objectStore('states');
      const storedState = (await req(states.get([p.chipId, p.state.contentId]))) as StoredState | undefined;
      const state = storedState ? mergeState(storedState, p.state) : p.state;
      await req(states.put(state));
      const chips = t.objectStore('chips');
      const storedChip = (await req(chips.get(p.chipId))) as StoredChip | undefined;
      const chip = storedChip ? mergeChip(storedChip, p.chip, p.chipName) : p.chip;
      await req(chips.put(chip));
      return { result: storedState ? 'updated' : 'added', state, chip } as PutResult;
    });
  }

  rename(chipId: string, name: string | null): Promise<void> {
    return this.tx(['chips'], 'readwrite', async (t) => {
      const chips = t.objectStore('chips');
      const c = (await req(chips.get(chipId))) as StoredChip | undefined;
      if (!c) throw new LibraryError('This chip is not stored.');
      if (isModelGroup(c)) throw new LibraryError(MODEL_GROUP_NO_NAME);
      await req(chips.put({ ...c, name: name?.trim() || null }));
    });
  }

  deleteState(chipId: string, contentId: string): Promise<void> {
    return this.tx(['states', 'blobs'], 'readwrite', async (t) => {
      const states = t.objectStore('states');
      const st = (await req(states.get([chipId, contentId]))) as StoredState | undefined;
      if (!st) return;
      await req(states.delete([chipId, contentId]));
      await this.dropUnreferenced(t, referencedBlobs([st]));
    });
  }

  deleteChip(chipId: string): Promise<void> {
    return this.tx(['chips', 'states', 'blobs'], 'readwrite', async (t) => {
      const states = t.objectStore('states');
      const gone = (await req(states.index('chipId').getAll(chipId))) as StoredState[];
      for (const st of gone) await req(states.delete([st.chipId, st.contentId]));
      await req(t.objectStore('chips').delete(chipId));
      await this.dropUnreferenced(t, referencedBlobs(gone));
    });
  }

  /** Delete those `candidates` no remaining state refers to (a scan of `states`, which is small). */
  private async dropUnreferenced(t: IDBTransaction, candidates: Set<string>): Promise<void> {
    const used = referencedBlobs((await req(t.objectStore('states').getAll())) as StoredState[]);
    const blobs = t.objectStore('blobs');
    for (const sha of candidates) if (!used.has(sha)) await req(blobs.delete(sha));
  }
}
