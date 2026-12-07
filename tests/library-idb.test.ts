import { describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { IdbLibrary } from '../src/lib/library-idb';
import { librarySuite } from './library-suite';
import { makeBackup } from './backup-fixtures';

librarySuite('IdbLibrary', () => IdbLibrary.open(new IDBFactory()));

describe('IdbLibrary: storage', () => {
  it('keeps chips, names, states and blobs after closing and reopening', async () => {
    const factory = new IDBFactory();
    const lib = await IdbLibrary.open(factory);
    const b = await makeBackup();
    const { chip, state } = await lib.put({ backup: b });
    await lib.rename(chip.chipId, 'Stellar X4');
    lib.close();

    const again = await IdbLibrary.open(factory);
    expect(await again.chip(chip.chipId)).toMatchObject({ name: 'Stellar X4', serial: '304F314D3243E1430B22' });
    const states = await again.states(chip.chipId);
    expect(states).toEqual([state]);
    expect(states[0].lastSeen).toBeInstanceOf(Date);
    expect(await again.blob(b.sections.flash.sha256)).toEqual(b.sections.flash.data);
    again.close();
  });

  it('a failed rename changes nothing and leaves the database usable', async () => {
    const lib = await IdbLibrary.open(new IDBFactory());
    await expect(lib.rename('attiny1616:00', 'x')).rejects.toThrow(/not stored/);
    const { result } = await lib.put({ backup: await makeBackup() });
    expect(result).toBe('added');
  });
});
