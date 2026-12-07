/**
 * Persistent browser storage (design D7). Without it the browser may clear the backup
 * library under storage pressure; with it, data stays until the user deletes it.
 */
export type PersistenceStatus = 'persistent' | 'may-be-cleared' | 'unsupported';

export interface Persistence {
  /** Current status, without asking the browser for anything. */
  status(): Promise<PersistenceStatus>;
  /** Ask for persistent storage (once per page load); returns the resulting status. */
  request(): Promise<PersistenceStatus>;
}

type StorageLike = Pick<StorageManager, 'persist' | 'persisted'>;

export function storagePersistence(storage: Partial<StorageLike> | undefined = globalThis.navigator?.storage): Persistence {
  let asked: Promise<PersistenceStatus> | null = null;
  const supported = !!storage && typeof storage.persist === 'function' && typeof storage.persisted === 'function';
  const status = async (): Promise<PersistenceStatus> => {
    if (!supported) return 'unsupported';
    try {
      return (await storage!.persisted!()) ? 'persistent' : 'may-be-cleared';
    } catch {
      return 'may-be-cleared';
    }
  };
  return {
    status,
    request() {
      if (!supported) return Promise.resolve('unsupported');
      asked ??= (async () => {
        try {
          if (await storage!.persisted!()) return 'persistent';
          return (await storage!.persist!()) ? 'persistent' : 'may-be-cleared';
        } catch {
          return 'may-be-cleared';
        }
      })();
      return asked;
    },
  };
}
