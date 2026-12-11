import { describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import {
  MemoryFavouritesStore, UnknownFavouritesFormat, favouriteSet, parseFavouriteSet, withFavourite, withoutFavourite,
  type FavouritesStore,
} from '../src/lib/favourites';
import { FAVOURITES_DB, IdbFavouritesStore } from '../src/lib/favourites-idb';
import type { Persistence, PersistenceStatus } from '../src/lib/persistence';
import type { Favourite } from '../src/lib/settings-model';

const AUTOLOCK: Favourite = { field: 'autolock_time', element: null, value: { n: 10 } };
const CEIL: Favourite = { field: 'ramp_ceils', element: 0, value: { level: 120, of: 150 } };
const TINT: Favourite = { field: 'channel_mode_args', element: { key: 'cm_blend' }, value: { n: 77 } };

function persistence() {
  const p = { asked: 0, status: async (): Promise<PersistenceStatus> => 'may-be-cleared', request: async (): Promise<PersistenceStatus> => { p.asked++; return 'persistent'; } };
  return p satisfies Persistence;
}

function suite(name: string, make: (p?: Persistence) => Promise<FavouritesStore>) {
  describe(name, () => {
    it('is empty at first', async () => {
      expect(await (await make()).load()).toBeNull();
    });

    it('saves and loads a set', async () => {
      const s = await make();
      const set = favouriteSet([AUTOLOCK, CEIL, TINT], 'r2026-10-26', new Date('2026-12-11T10:00:00Z'));
      await s.save(set);
      expect(await s.load()).toEqual(set);
    });

    it('asks for persistent storage on the first save only', async () => {
      const p = persistence();
      const s = await make(p);
      await s.save(favouriteSet([AUTOLOCK], null));
      await s.save(favouriteSet([CEIL], null));
      expect(p.asked).toBe(1);
    });

    it('clears the set', async () => {
      const s = await make();
      await s.save(favouriteSet([AUTOLOCK], null));
      await s.clear();
      expect(await s.load()).toBeNull();
    });
  });
}

suite('MemoryFavouritesStore', async (p) => new MemoryFavouritesStore(p));
suite('IdbFavouritesStore', (p) => IdbFavouritesStore.open(new IDBFactory(), p));

describe('IdbFavouritesStore: storage', () => {
  it('keeps the set after closing and reopening', async () => {
    const factory = new IDBFactory();
    const s = await IdbFavouritesStore.open(factory);
    const set = favouriteSet([AUTOLOCK, TINT], 'r2026-10-26');
    await s.save(set);
    s.close();
    const again = await IdbFavouritesStore.open(factory);
    expect(await again.load()).toEqual(set);
    again.close();
  });

  it('refuses a set of an unknown format without losing it', async () => {
    const factory = new IDBFactory();
    // a newer page wrote format 2
    await new Promise<void>((resolve) => {
      const r = factory.open(FAVOURITES_DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('sets', { keyPath: 'id' });
      r.onsuccess = () => {
        const t = r.result.transaction(['sets'], 'readwrite');
        t.objectStore('sets').put({ id: 'default', format: 2, sets: ['future'] });
        t.oncomplete = () => { r.result.close(); resolve(); };
      };
    });
    const s = await IdbFavouritesStore.open(factory);
    await expect(s.load()).rejects.toBeInstanceOf(UnknownFavouritesFormat);
    await expect(s.save(favouriteSet([AUTOLOCK], null))).rejects.toBeInstanceOf(UnknownFavouritesFormat);
    await expect(s.load()).rejects.toThrow(/newer version of this page \(format 2\)/);
    s.close();
  });

  it('leaves the backup library database alone', async () => {
    const factory = new IDBFactory();
    (await IdbFavouritesStore.open(factory)).close();
    expect((await factory.databases()).map((d) => d.name)).toEqual([FAVOURITES_DB]);
  });
});

describe('favourite set helpers', () => {
  it('replaces a favourite of the same element and removes it again', () => {
    const items = withFavourite([AUTOLOCK, TINT], { ...TINT, value: { n: 5 } });
    expect(items).toEqual([AUTOLOCK, { ...TINT, value: { n: 5 } }]);
    expect(withoutFavourite(items, TINT)).toEqual([AUTOLOCK]);
    expect(withFavourite(items, CEIL)).toHaveLength(3);
  });

  it('refuses malformed sets', () => {
    expect(() => parseFavouriteSet({ format: 1, savedAt: 'x', items: [{ field: 'a', element: null, value: { what: 1 } }] })).toThrow(/not readable/);
    expect(() => parseFavouriteSet({ format: 3 })).toThrow(UnknownFavouritesFormat);
  });
});
