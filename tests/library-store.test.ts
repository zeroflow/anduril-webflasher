import { describe, expect, it } from 'vitest';
import { MemoryLibrary, stateZip } from '../src/lib/library';
import { LibraryStore, touches, type Touched } from '../src/lib/library-store';
import { buildBackupZip, readBackupZip } from '../src/lib/backup';
import { makeBackup } from './backup-fixtures';

const day = (d: number) => new Date(2026, 11, d, 12, 0, 0);
const OTHER = { mcu: 'avr32dd20' as const, signature: '1E 95 3A', serial: '42225361610076140157015800000000' };

function watched(lib = new MemoryLibrary()) {
  const store = new LibraryStore(lib);
  const seen: Touched[] = [];
  store.subscribe((t) => seen.push(t));
  return { lib, store, seen };
}

describe('LibraryStore', () => {
  it('notifies once per write with the touched chip id', async () => {
    const { store, seen } = watched();
    const r = await store.put({ backup: await makeBackup({ createdAt: day(1) }) });
    const id = r.chip.chipId;
    await store.rename(id, 'kitchen');
    await store.deleteState(id, r.state.contentId);
    await store.deleteChip(id);
    expect(seen).toEqual([[id], [id], [id], [id]]);
  });

  it('reads pass through without notifying', async () => {
    const { store, seen, lib } = watched();
    const r = await lib.put({ backup: await makeBackup({ createdAt: day(1) }) });
    expect(await store.chips()).toHaveLength(1);
    expect(await store.chip(r.chip.chipId)).toMatchObject({ serial: r.chip.serial });
    expect(await store.states(r.chip.chipId)).toHaveLength(1);
    expect(await store.blob(r.state.sections.flash.sha256)).not.toBeNull();
    expect(seen).toEqual([]);
  });

  it('a failed write does not notify', async () => {
    const lib = new MemoryLibrary();
    lib.put = async () => { throw new Error('QuotaExceededError'); };
    const { store, seen } = watched(lib);
    await expect(store.put({ backup: await makeBackup() })).rejects.toThrow('QuotaExceededError');
    await expect(store.rename('attiny1616:none', 'x')).rejects.toThrow(/not stored/);
    await expect(store.importZip(new Uint8Array([1, 2, 3]))).rejects.toThrow();
    expect(seen).toEqual([]);
  });

  it('an import notifies once with "*"', async () => {
    const src = new MemoryLibrary();
    await src.put({ backup: await makeBackup({ createdAt: day(1) }) });
    await src.put({ backup: await makeBackup({ ...OTHER, createdAt: day(2) }) });
    const exp = await new LibraryStore(src).exportAll(day(7));
    expect(exp.states).toBe(2);
    const { store, seen, lib } = watched();
    expect(await store.importZip(exp.bytes)).toEqual({ added: 2, updated: 0, skipped: [] });
    expect(seen).toEqual(['*']);
    expect(lib.chipsById.size).toBe(2);
  });

  it('imports a single backup ZIP', async () => {
    const { store, seen } = watched();
    const zip = buildBackupZip(await makeBackup(), { chipName: 'from file' });
    expect(await store.importZip(zip.bytes)).toMatchObject({ added: 1 });
    expect((await store.chips())[0].name).toBe('from file');
    expect(seen).toEqual(['*']);
  });

  it('a rejected open makes every call reject with the open error', async () => {
    const open = Promise.reject(new Error('IndexedDB is disabled'));
    const store = new LibraryStore(open);
    const seen: Touched[] = [];
    store.subscribe((t) => seen.push(t));
    const b = await makeBackup();
    for (const call of [
      () => store.ready(), () => store.chips(), () => store.chip('x'), () => store.states('x'), () => store.blob('x'),
      () => store.put({ backup: b }), () => store.rename('x', null), () => store.deleteState('x', 'y'), () => store.deleteChip('x'),
      () => store.importZip(new Uint8Array()), () => store.exportAll(),
    ]) await expect(call()).rejects.toThrow('IndexedDB is disabled');
    expect(seen).toEqual([]);
  });

  it('unsubscribe stops notifications', async () => {
    const store = new LibraryStore(new MemoryLibrary());
    const seen: Touched[] = [];
    const off = store.subscribe((t) => seen.push(t));
    off();
    await store.put({ backup: await makeBackup() });
    expect(seen).toEqual([]);
  });

  it('touches matches a chip id or "*"', () => {
    expect(touches(['a'], 'a')).toBe(true);
    expect(touches(['a'], 'b')).toBe(false);
    expect(touches('*', 'b')).toBe(true);
    expect(touches('*', null)).toBe(false);
  });
});

describe('stateZip', () => {
  it('builds the backup ZIP of a stored state with chip name and times', async () => {
    const lib = new MemoryLibrary();
    await lib.put({ backup: await makeBackup({ createdAt: day(1) }) });
    const r = await lib.put({ backup: await makeBackup({ createdAt: day(3) }) });
    await lib.rename(r.chip.chipId, 'Stellar X4 kitchen');
    const zip = await stateZip(lib, r.chip.chipId, r.state.contentId);
    expect(zip.name).toBe('Stellar_X4_kitchen_attiny1616_20261203-120000.zip');
    const read = await readBackupZip(zip.bytes);
    expect(read).toMatchObject({ chipName: 'Stellar X4 kitchen', firstSeen: day(1), lastSeen: day(3) });
    expect(read.backup.sections.flash.sha256).toBe(r.state.sections.flash.sha256);
    await expect(stateZip(lib, r.chip.chipId, 'gone')).rejects.toThrow(/no longer stored/);
  });
});
