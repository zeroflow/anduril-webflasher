/** Behaviour every BackupLibrary implementation must have (design D3/D4). */
import { describe, expect, it } from 'vitest';
import { isModelGroup, isUnidentifiedGroup, type BackupLibrary } from '../src/lib/library';
import { makeBackup } from './backup-fixtures';

const day = (d: number) => new Date(2026, 11, d, 12, 0, 0);

export function librarySuite(name: string, create: () => Promise<BackupLibrary>): void {
  describe(`${name}: put and deduplication`, () => {
    it('stores a first backup with its chip', async () => {
      const lib = await create();
      const b = await makeBackup({ createdAt: day(1) });
      const r = await lib.put({ backup: b });
      expect(r.result).toBe('added');
      expect(r.chip).toEqual({ chipId: 'attiny1616:304F314D3243E1430B22', mcu: 'attiny1616', serial: '304F314D3243E1430B22', name: null, firstSeen: day(1), lastSeen: day(1) });
      const states = await lib.states(r.chip.chipId);
      expect(states).toHaveLength(1);
      expect(states[0]).toMatchObject({ modelNumber: '0631', versionString: '0631.2025-01-01', flashEmpty: false, firstSeen: day(1), lastSeen: day(1) });
      expect(states[0].sections.flash).toEqual({ address: 0x8000, size: 256, sha256: b.sections.flash.sha256 });
      expect(await lib.blob(b.sections.flash.sha256)).toEqual(b.sections.flash.data);
    });

    it('same content twice: one state, lastSeen raised', async () => {
      const lib = await create();
      await lib.put({ backup: await makeBackup({ createdAt: day(1) }) });
      const r = await lib.put({ backup: await makeBackup({ createdAt: day(5) }) });
      expect(r.result).toBe('updated');
      const states = await lib.states(r.chip.chipId);
      expect(states).toHaveLength(1);
      expect(states[0]).toMatchObject({ firstSeen: day(1), lastSeen: day(5) });
      expect((await lib.chip(r.chip.chipId))!.lastSeen).toEqual(day(5));
    });

    it('EEPROM change: a second state, listed newest first', async () => {
      const lib = await create();
      await lib.put({ backup: await makeBackup({ createdAt: day(1) }) });
      const r = await lib.put({ backup: await makeBackup({ createdAt: day(2) }, { eeprom: new Uint8Array(64).fill(7) }) });
      expect(r.result).toBe('added');
      const states = await lib.states(r.chip.chipId);
      expect(states.map((s) => s.lastSeen)).toEqual([day(2), day(1)]);
      expect(states[0].sections.flash.sha256).toBe(states[1].sections.flash.sha256);
    });

    it('two chips with identical content: separate states, one shared blob', async () => {
      const lib = await create();
      const a = await lib.put({ backup: await makeBackup() });
      const b = await lib.put({ backup: await makeBackup({ serial: '0102030405060708090A' }) });
      expect(b.result).toBe('added');
      expect(a.chip.chipId).not.toBe(b.chip.chipId);
      expect(await lib.states(a.chip.chipId)).toHaveLength(1);
      expect(await lib.states(b.chip.chipId)).toHaveLength(1);
      expect((await lib.chips()).length).toBe(2);
      // deleting one chip keeps the blob the other still uses
      await lib.deleteChip(a.chip.chipId);
      expect(await lib.blob(b.state.sections.flash.sha256)).not.toBeNull();
    });

    it('refuses a backup without serial number', async () => {
      const lib = await create();
      await expect(lib.put({ backup: await makeBackup({ serial: null }) })).rejects.toThrow(/not identified/);
      expect(await lib.chips()).toEqual([]);
    });

    it('groups an ISP backup (no serial number) by MCU and model number, without a name (D8)', async () => {
      const lib = await create();
      const r = await lib.put({ backup: await makeBackup({ mcu: 'attiny1634', signature: '1E 94 12', serial: null, modelNumber: '0113', versionString: '202112130113' }), chipName: 'ignored' });
      expect(r.chip).toMatchObject({ chipId: 'attiny1634:model-0113', serial: null, modelNumber: '0113', name: null });
      await lib.put({ backup: await makeBackup({ mcu: 'attiny1634', signature: '1E 94 12', serial: null, modelNumber: '0113', versionString: '202112130113' }, { eeprom: new Uint8Array(64).fill(3) }) });
      expect(await lib.states('attiny1634:model-0113')).toHaveLength(2);
      await expect(lib.rename('attiny1634:model-0113', 'D4v2')).rejects.toThrow(/cannot be named/);
    });

    it('keeps an ISP backup without a model number in the MCU\'s unidentified group (keep-unidentified-backups D1)', async () => {
      const lib = await create();
      const t85 = { mcu: 'attiny85', signature: '1E 93 0B', serial: null, modelNumber: null, versionString: null };
      const r = await lib.put({ backup: await makeBackup({ ...t85, createdAt: day(1) }), chipName: 'ignored' });
      expect(r.result).toBe('added');
      expect(r.chip).toMatchObject({ chipId: 'attiny85:unidentified', mcu: 'attiny85', serial: null, modelNumber: null, name: null });
      expect(isUnidentifiedGroup(r.chip)).toBe(true);
      expect(isModelGroup(r.chip)).toBe(true);
      // the same content again only updates "last seen"
      const again = await lib.put({ backup: await makeBackup({ ...t85, createdAt: day(4) }) });
      expect(again.result).toBe('updated');
      const states = await lib.states('attiny85:unidentified');
      expect(states).toHaveLength(1);
      expect(states[0]).toMatchObject({ firstSeen: day(1), lastSeen: day(4), modelNumber: null });
      // different content: a second state of the same group
      await lib.put({ backup: await makeBackup({ ...t85, createdAt: day(5) }, { eeprom: new Uint8Array(64).fill(9) }) });
      expect(await lib.states('attiny85:unidentified')).toHaveLength(2);
      await expect(lib.rename('attiny85:unidentified', 'D4S')).rejects.toThrow(/cannot be named/);
      // one group per MCU
      const other = await lib.put({ backup: await makeBackup({ ...t85, mcu: 'attiny1634', signature: '1E 94 12' }) });
      expect(other.chip.chipId).toBe('attiny1634:unidentified');
      expect((await lib.chips()).length).toBe(2);
    });

    it('still refuses a UPDI backup whose serial number could not be read', async () => {
      const lib = await create();
      await expect(lib.put({ backup: await makeBackup({ serial: null, modelNumber: null, versionString: null }) })).rejects.toThrow(/not identified/);
      expect(await lib.chips()).toEqual([]);
    });
  });

  describe(`${name}: names and deletion`, () => {
    it('renames and clears a chip name', async () => {
      const lib = await create();
      const { chip } = await lib.put({ backup: await makeBackup() });
      await lib.rename(chip.chipId, '  DA1K living room ');
      expect((await lib.chip(chip.chipId))!.name).toBe('DA1K living room');
      await lib.put({ backup: await makeBackup({ createdAt: day(9) }) });
      expect((await lib.chip(chip.chipId))!.name).toBe('DA1K living room');
      await lib.rename(chip.chipId, ' ');
      expect((await lib.chip(chip.chipId))!.name).toBeNull();
    });

    it('deleting a state keeps the others; the last reference to a blob removes it', async () => {
      const lib = await create();
      const one = await lib.put({ backup: await makeBackup({ createdAt: day(1) }) });
      const two = await lib.put({ backup: await makeBackup({ createdAt: day(2) }, { eeprom: new Uint8Array(64).fill(7) }) });
      await lib.deleteState(two.chip.chipId, two.state.contentId);
      const left = await lib.states(one.chip.chipId);
      expect(left.map((s) => s.contentId)).toEqual([one.state.contentId]);
      expect(await lib.blob(two.state.sections.eeprom.sha256)).toBeNull();
      expect(await lib.blob(two.state.sections.flash.sha256)).not.toBeNull(); // shared with state one
      await lib.deleteState(one.chip.chipId, one.state.contentId);
      expect(await lib.blob(one.state.sections.flash.sha256)).toBeNull();
      expect(await lib.chip(one.chip.chipId)).not.toBeNull(); // the chip and its name stay
    });

    it('deleting a chip removes it, its name and all its states', async () => {
      const lib = await create();
      const { chip, state } = await lib.put({ backup: await makeBackup() });
      await lib.rename(chip.chipId, 'x');
      await lib.deleteChip(chip.chipId);
      expect(await lib.chip(chip.chipId)).toBeNull();
      expect(await lib.states(chip.chipId)).toEqual([]);
      expect(await lib.blob(state.sections.flash.sha256)).toBeNull();
    });

    it('keeps every distinct state, including the oldest', async () => {
      const lib = await create();
      let chipId = '';
      for (let i = 0; i < 25; i++) {
        chipId = (await lib.put({ backup: await makeBackup({ createdAt: day(1 + i) }, { eeprom: new Uint8Array(64).fill(i) }) })).chip.chipId;
      }
      const states = await lib.states(chipId);
      expect(states).toHaveLength(25);
      expect(states.at(-1)!.firstSeen).toEqual(day(1));
    });
  });
}
