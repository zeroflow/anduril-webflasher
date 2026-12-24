import { describe, expect, it } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { MemoryLibrary, type BackupLibrary } from '../src/lib/library';
import { exportAll, importSummary, importZip } from '../src/lib/library-transfer';
import { buildBackupZip } from '../src/lib/backup';
import { makeBackup } from './backup-fixtures';

const day = (d: number) => new Date(2026, 11, d, 12, 0, 0);

async function seeded(): Promise<MemoryLibrary> {
  const lib = new MemoryLibrary();
  const a = await lib.put({ backup: await makeBackup({ createdAt: day(1) }) });
  await lib.put({ backup: await makeBackup({ createdAt: day(3) }, { eeprom: new Uint8Array(64).fill(9) }) });
  await lib.rename(a.chip.chipId, 'Stellar X4 kitchen');
  await lib.put({ backup: await makeBackup({ mcu: 'avr32dd20', signature: '1E 95 3A', serial: '42225361610076140157015800000000', createdAt: day(2), modelNumber: null, versionString: null, flashEmpty: true }, { flash: new Uint8Array(512).fill(0xff) }) });
  return lib;
}

async function snapshot(lib: BackupLibrary) {
  const chips = (await lib.chips()).sort((a, b) => a.chipId.localeCompare(b.chipId));
  return Promise.all(chips.map(async (c) => ({ chip: c, states: await lib.states(c.chipId) })));
}

describe('library export and import', () => {
  it('exports and re-imports an ISP model group (D8)', async () => {
    const lib = new MemoryLibrary();
    await lib.put({ backup: await makeBackup({ ...{ mcu: 'attiny1634', signature: '1E 94 12', serial: null, modelNumber: '0113', versionString: '202112130113' }, createdAt: day(4) }) });
    const exp = await exportAll(lib, new Date(2026, 11, 7, 10, 11, 12));
    const files = Object.keys(unzipSync(exp.bytes));
    expect(files.some((f) => f.startsWith('attiny1634_model-0113/'))).toBe(true);
    const index = JSON.parse(strFromU8(unzipSync(exp.bytes)['library.json']));
    expect(index.chips).toEqual([expect.objectContaining({ chipId: 'attiny1634:model-0113', serial: null, modelNumber: '0113' })]);
    const fresh = new MemoryLibrary();
    expect(await importZip(fresh, exp.bytes)).toEqual({ added: 1, updated: 0, skipped: [] });
    expect(await snapshot(fresh)).toEqual(await snapshot(lib));
  });

  it('imports a single ISP backup ZIP into its model group', async () => {
    const lib = new MemoryLibrary();
    const zip = buildBackupZip(await makeBackup({ mcu: 'attiny1634', signature: '1E 94 12', serial: null, modelNumber: '0113', versionString: '202112130113' }));
    expect(await importZip(lib, zip.bytes)).toMatchObject({ added: 1 });
    expect((await lib.chips()).map((c) => c.chipId)).toEqual(['attiny1634:model-0113']);
  });

  it('imports a single backup ZIP of an ISP light without a model number into the unidentified group', async () => {
    const lib = new MemoryLibrary();
    const zip = buildBackupZip(await makeBackup({ mcu: 'attiny85', signature: '1E 93 0B', serial: null, modelNumber: null, versionString: null }));
    expect(await importZip(lib, zip.bytes)).toEqual({ added: 1, updated: 0, skipped: [] });
    expect(await lib.chips()).toEqual([expect.objectContaining({ chipId: 'attiny85:unidentified', serial: null, modelNumber: null, name: null })]);
  });

  it('exports and re-imports the unidentified group with all its states', async () => {
    const lib = new MemoryLibrary();
    const t85 = { mcu: 'attiny85', signature: '1E 93 0B', serial: null, modelNumber: null, versionString: null };
    await lib.put({ backup: await makeBackup({ ...t85, createdAt: day(4) }) });
    await lib.put({ backup: await makeBackup({ ...t85, createdAt: day(5) }, { eeprom: new Uint8Array(64).fill(4) }) });
    const exp = await exportAll(lib, new Date(2026, 11, 7, 10, 11, 12));
    const unzipped = unzipSync(exp.bytes);
    expect(Object.keys(unzipped).some((f) => f.startsWith('attiny85_unidentified/'))).toBe(true);
    const index = JSON.parse(strFromU8(unzipped['library.json']));
    expect(index.chips).toEqual([expect.objectContaining({ chipId: 'attiny85:unidentified', serial: null, modelNumber: null })]);
    const fresh = new MemoryLibrary();
    expect(await importZip(fresh, exp.bytes)).toEqual({ added: 2, updated: 0, skipped: [] });
    expect(await snapshot(fresh)).toEqual(await snapshot(lib));
  });

  it('export -> import into an empty library gives the same chips, names and states', async () => {
    const lib = await seeded();
    const exp = await exportAll(lib, new Date(2026, 11, 7, 10, 11, 12));
    expect(exp.name).toBe('anduril-webflasher-backups_20261207-101112.zip');
    expect(exp.states).toBe(3);
    const files = Object.keys(unzipSync(exp.bytes)).sort();
    expect(files).toContain('library.json');
    expect(files).toContain('Stellar_X4_kitchen_304F314D3243E1430B22/Stellar_X4_kitchen_attiny1616_20261203-120000/flash.hex');
    expect(files).toContain('avr32dd20_42225361610076140157015800000000/empty_avr32dd20_20261202-120000/backup.json');
    const index = JSON.parse(strFromU8(unzipSync(exp.bytes)['library.json']));
    expect(index).toMatchObject({ tool: 'anduril-webflasher', format: 2, chips: [{ serial: '304F314D3243E1430B22', name: 'Stellar X4 kitchen' }, { name: null }] });

    const fresh = new MemoryLibrary();
    const report = await importZip(fresh, exp.bytes);
    expect(report).toEqual({ added: 3, updated: 0, skipped: [] });
    expect(await snapshot(fresh)).toEqual(await snapshot(lib));
    expect(fresh.blobs.size).toBe(lib.blobs.size);
  });

  it('re-import does not duplicate and keeps the earliest first seen and latest last seen', async () => {
    const lib = await seeded();
    const exp = await exportAll(lib);
    // the light was seen again after the export
    await lib.put({ backup: await makeBackup({ createdAt: day(20) }) });
    // and another browser had seen it before
    const other = new MemoryLibrary();
    await other.put({ backup: await makeBackup({ createdAt: new Date(2025, 0, 1) }) });
    const report = await importZip(lib, exp.bytes);
    expect(report).toEqual({ added: 0, updated: 3, skipped: [] });
    const chipId = 'attiny1616:304F314D3243E1430B22';
    const states = await lib.states(chipId);
    expect(states).toHaveLength(2);
    expect(states[0]).toMatchObject({ firstSeen: day(1), lastSeen: day(20) });

    const r2 = await importZip(lib, (await exportAll(other)).bytes);
    expect(r2.updated).toBe(1);
    expect((await lib.states(chipId)).find((s) => s.lastSeen.getTime() === day(20).getTime())!.firstSeen).toEqual(new Date(2025, 0, 1));
    expect((await lib.chip(chipId))!.name).toBe('Stellar X4 kitchen'); // an empty imported name keeps the stored one
  });

  it('a corrupt state is skipped and named; the others are imported', async () => {
    const exp = await exportAll(await seeded());
    const files = unzipSync(exp.bytes);
    const bad = Object.keys(files).find((p) => p.startsWith('avr32dd20_') && p.endsWith('/flash.hex'))!;
    files[bad] = strToU8(':0100000000FF\n:00000001FF\n');
    const fresh = new MemoryLibrary();
    const report = await importZip(fresh, zipSync(files));
    expect(report.added).toBe(2);
    expect(report.skipped).toEqual([{ path: bad.replace(/\/flash\.hex$/, ''), reason: expect.stringMatching(/flash\.hex has 1 bytes/) }]);
    expect(importSummary(report)).toMatch(/^Imported 2 new backups\. Not imported: avr32dd20_.*flash\.hex has 1 bytes/);
    expect(await fresh.chip('avr32dd20:42225361610076140157015800000000')).toBeNull();
  });

  it('a wrong recorded content id is rejected', async () => {
    const exp = await exportAll(await seeded());
    const files = unzipSync(exp.bytes);
    const meta = Object.keys(files).find((p) => p.endsWith('/backup.json'))!;
    const m = JSON.parse(strFromU8(files[meta]));
    m.contentId = '0'.repeat(64);
    files[meta] = strToU8(JSON.stringify(m));
    const report = await importZip(new MemoryLibrary(), zipSync(files));
    expect(report.skipped).toHaveLength(1);
    expect(report.skipped[0].reason).toMatch(/content id/);
  });

  it('rejects an unknown export format and other ZIPs', async () => {
    const files = unzipSync((await exportAll(await seeded())).bytes);
    const index = JSON.parse(strFromU8(files['library.json']));
    index.format = 7;
    files['library.json'] = strToU8(JSON.stringify(index));
    const lib = new MemoryLibrary();
    await expect(importZip(lib, zipSync(files))).rejects.toThrow(/unknown export format 7/);
    expect(lib.chipsById.size).toBe(0);
    await expect(importZip(lib, zipSync({ 'readme.txt': strToU8('hi') }))).rejects.toThrow(/neither an export/);
  });

  it('imports a single backup ZIP with its chip name', async () => {
    const zip = buildBackupZip(await makeBackup({ createdAt: day(4) }), { chipName: 'from file', firstSeen: day(2) });
    const lib = new MemoryLibrary();
    expect(await importZip(lib, zip.bytes)).toEqual({ added: 1, updated: 0, skipped: [] });
    const chip = (await lib.chips())[0];
    expect(chip).toMatchObject({ name: 'from file', firstSeen: day(2), lastSeen: day(4) });
  });

  it('skips a single backup of an unidentified chip', async () => {
    const zip = buildBackupZip(await makeBackup({ serial: null }));
    const report = await importZip(new MemoryLibrary(), zip.bytes);
    expect(report.skipped).toEqual([{ path: 'backup', reason: expect.stringMatching(/not identified/) }]);
  });
});

describe('favourites in the export (add-favourite-settings 6.1)', () => {
  const SET = { format: 1 as const, name: null, release: 'r2026-10-26', savedAt: '2026-12-11T10:00:00.000Z', items: [
    { field: 'autolock_time', element: null, value: { n: 10 } },
    { field: 'channel_mode_args', element: { key: 'cm_blend' }, value: { n: 77 } },
  ] };
  const target = () => {
    const t = { set: null as unknown, replace: async (s: unknown) => { t.set = s; } };
    return t;
  };

  it('exports favourites.json only when a set is stored', async () => {
    const lib = await seeded();
    expect(unzipSync((await exportAll(lib, day(9))).bytes)['favourites.json']).toBeUndefined();
    const files = unzipSync((await exportAll(lib, day(9), SET)).bytes);
    expect(JSON.parse(strFromU8(files['favourites.json']))).toEqual(SET);
    expect(JSON.parse(strFromU8(files['library.json'])).format).toBe(2);
  });

  it('import replaces the stored set and says so', async () => {
    const t = target();
    const report = await importZip(new MemoryLibrary(), (await exportAll(await seeded(), day(9), SET)).bytes, t);
    expect(t.set).toEqual(SET);
    expect(report.favourites).toEqual({ result: 'replaced' });
    expect(report.added).toBeGreaterThan(0);
    expect(importSummary(report)).toContain('The favourite settings were replaced by those in the file.');
  });

  it('an export without favourites and a single backup ZIP leave the set', async () => {
    const t = target();
    const old = await importZip(new MemoryLibrary(), (await exportAll(await seeded(), day(9))).bytes, t);
    expect(old.favourites).toBeUndefined();
    const single = buildBackupZip(await makeBackup());
    await importZip(new MemoryLibrary(), single.bytes, t);
    expect(t.set).toBeNull();
  });

  it('reports favourites of an unknown format and still imports the backups', async () => {
    const files = unzipSync((await exportAll(await seeded(), day(9))).bytes);
    files['favourites.json'] = strToU8(JSON.stringify({ format: 2, sets: [] }));
    const t = target();
    const lib = new MemoryLibrary();
    const report = await importZip(lib, zipSync(files), t);
    expect(t.set).toBeNull();
    expect(report.favourites).toEqual({ result: 'not-imported', reason: 'format 2 is newer than this page' });
    expect(report.added).toBeGreaterThan(0);
    expect((await lib.chips()).length).toBeGreaterThan(0);
    expect(importSummary(report)).toMatch(/were not imported \(format 2 is newer than this page\); yours are unchanged/);
  });
});
