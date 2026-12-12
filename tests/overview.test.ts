import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { MemoryLibrary } from '../src/lib/library';
import { LibraryStore } from '../src/lib/library-store';
import { readBackupZip } from '../src/lib/backup';
import { OverviewModel, type OverviewState } from '../src/ui/overview-model';
import { overviewSection } from '../src/ui/overview-view';
import type { Persistence } from '../src/lib/persistence';
import { makeBackup } from './backup-fixtures';

const day = (d: number) => new Date(2026, 11, d, 12, 0, 0);
const DD = { mcu: 'avr32dd20' as const, signature: '1E 95 3A', serial: '42225361610076140157015800000000' };
const T16 = 'attiny1616:304F314D3243E1430B22';
const DD_ID = `avr32dd20:${DD.serial}`;

/** Two lights: the attiny1616 (two states, seen on day 3) and the DA1K (one state, day 5). */
async function seeded() {
  const lib = new MemoryLibrary();
  await lib.put({ backup: await makeBackup({ createdAt: day(1) }) });
  await lib.put({ backup: await makeBackup({ createdAt: day(3) }, { eeprom: new Uint8Array(64).fill(9) }) });
  await lib.put({ backup: await makeBackup({ ...DD, createdAt: day(5), modelNumber: null, versionString: null, flashEmpty: true }, { flash: new Uint8Array(512).fill(0xff) }) });
  await lib.rename(DD_ID, 'DA1K living room');
  return lib;
}

function persistence(initial: 'persistent' | 'may-be-cleared' = 'may-be-cleared') {
  let status: 'persistent' | 'may-be-cleared' = initial;
  let asked = 0;
  const p: Persistence = { status: async () => status, request: async () => { asked++; status = 'persistent'; return status; } };
  return { p, get asked() { return asked; } };
}

async function model(lib: MemoryLibrary, per = persistence().p) {
  const store = new LibraryStore(lib);
  const m = new OverviewModel(store, per);
  await m.load();
  return { m, store };
}

const settle = () => new Promise((r) => setTimeout(r, 0));

describe('overview model', () => {
  it('lists every stored light, most recently seen first, with its state count', async () => {
    const { m } = await model(await seeded());
    expect(m.state.status).toBe('ready');
    expect(m.state.chips.map((c) => [c.chipId, c.name, c.stateCount])).toEqual([[DD_ID, 'DA1K living room', 1], [T16, null, 2]]);
    expect(m.state.persistence).toBe('may-be-cleared');
  });

  it('loads states only when a light is expanded', async () => {
    const { m } = await model(await seeded());
    expect(m.state.expanded.size).toBe(0);
    await m.expand(T16);
    expect(m.state.expanded.get(T16)!.map((s) => s.lastSeen)).toEqual([day(3), day(1)]);
    m.collapse(T16);
    expect(m.state.expanded.has(T16)).toBe(false);
  });

  it('storage that cannot be opened: unavailable, with the reason', async () => {
    const open = Promise.reject(new Error('IndexedDB is disabled'));
    const m = new OverviewModel(new LibraryStore(open));
    await m.load();
    expect(m.state).toMatchObject({ status: 'unavailable', error: 'IndexedDB is disabled', chips: [] });
  });

  it('delete of a state: cancel removes nothing, confirm removes only that state', async () => {
    const lib = await seeded();
    const { m } = await model(lib);
    await m.expand(T16);
    const [newer, older] = m.state.expanded.get(T16)!;
    m.askDelete({ kind: 'state', chipId: T16, contentId: older.contentId });
    m.askDelete(null);
    await m.confirmDelete();
    expect(lib.statesByKey.size).toBe(3);

    m.askDelete({ kind: 'state', chipId: T16, contentId: older.contentId });
    await m.confirmDelete();
    await settle();
    expect(lib.statesByKey.size).toBe(2);
    expect((await lib.states(T16)).map((s) => s.contentId)).toEqual([newer.contentId]);
    expect(await lib.states(DD_ID)).toHaveLength(1);
    expect(m.state.expanded.get(T16)).toHaveLength(1);
    expect(m.state.chips.find((c) => c.chipId === T16)!.stateCount).toBe(1);
  });

  it('delete of a light: cancel removes nothing, confirm removes only that light with name and states', async () => {
    const lib = await seeded();
    const { m } = await model(lib);
    m.askDelete({ kind: 'chip', chipId: DD_ID });
    m.askDelete(null);
    await m.confirmDelete();
    expect(lib.chipsById.size).toBe(2);

    m.askDelete({ kind: 'chip', chipId: DD_ID });
    await m.confirmDelete();
    await settle();
    expect([...lib.chipsById.keys()]).toEqual([T16]);
    expect(await lib.states(DD_ID)).toEqual([]);
    expect(await lib.states(T16)).toHaveLength(2);
    expect(m.state.chips.map((c) => c.chipId)).toEqual([T16]);
  });

  it('renames a light without a connection; an empty name clears it', async () => {
    const lib = await seeded();
    const { m } = await model(lib);
    await m.rename(T16, 'Stellar X4 kitchen');
    await settle();
    expect(m.state.chips.find((c) => c.chipId === T16)!.name).toBe('Stellar X4 kitchen');
    await m.rename(T16, null);
    await settle();
    expect((await lib.chip(T16))!.name).toBeNull();
  });

  it('downloads a state as a backup ZIP with its times, chip name and checksums', async () => {
    const lib = await seeded();
    await lib.rename(T16, 'kitchen');
    const { m } = await model(lib);
    await m.expand(T16);
    const older = m.state.expanded.get(T16)![1];
    const zip = await m.download(T16, older.contentId);
    expect(zip.name).toBe('kitchen_attiny1616_20261201-120000.zip');
    const read = await readBackupZip(zip.bytes);
    expect(read).toMatchObject({ chipName: 'kitchen', firstSeen: day(1), lastSeen: day(1) });
    expect(read.backup.sections.eeprom.sha256).toBe(older.sections.eeprom.sha256);
  });

  it('export all, then import into an empty browser: listed at once, persistence requested', async () => {
    const { m: src } = await model(await seeded());
    const exp = await src.exportAll(day(7));
    expect(exp.states).toBe(3);

    const per = persistence();
    const { m } = await model(new MemoryLibrary(), per.p);
    expect(m.state.chips).toEqual([]);
    await m.importFile('export.zip', exp.bytes);
    expect(m.state.message).toEqual({ level: 'info', text: 'export.zip: Imported 3 new backups.' });
    expect(m.state.chips).toHaveLength(2);
    expect(per.asked).toBe(1);
    expect(m.state.persistence).toBe('persistent');

    await m.importFile('export.zip', exp.bytes);
    expect(m.state.message).toEqual({ level: 'info', text: 'export.zip: Imported 0 new backups (3 already stored).' });
  });

  it('a file that is no backup is refused and named', async () => {
    const { m } = await model(new MemoryLibrary());
    await m.importFile('notes.zip', new Uint8Array([1, 2, 3]));
    expect(m.state.message?.level).toBe('fault');
    expect(m.state.message?.text).toMatch(/^Refused: notes.zip could not be imported: .*Nothing was imported\.$/);
  });

  it('reloads after a change elsewhere on the page (e.g. the wizard stores a backup)', async () => {
    const lib = new MemoryLibrary();
    const { m, store } = await model(lib);
    await store.put({ backup: await makeBackup({ createdAt: day(2) }) });
    await settle();
    expect(m.state.chips.map((c) => [c.chipId, c.stateCount])).toEqual([[T16, 1]]);
    await store.put({ backup: await makeBackup({ createdAt: day(4) }) });
    await settle();
    expect(m.state.chips[0].lastSeen).toEqual(day(4));
  });

  it('opens the connected light once per connection, also when it is stored only after connecting', async () => {
    const { m, store } = await model(await seeded());
    m.setConnected(T16, { suggestedName: null, canRestore: false, current: null });
    await settle();
    expect(m.state.expanded.get(T16)).toHaveLength(2);
    m.collapse(T16);
    m.setConnected(T16, { suggestedName: 'x', canRestore: true, current: null }); // same connection, new details
    await settle();
    expect(m.state.expanded.has(T16)).toBe(false);
    expect(m.state.connectedInfo?.canRestore).toBe(true);
    m.setConnected(null);
    m.setConnected(T16, null);
    await settle();
    expect(m.state.expanded.has(T16)).toBe(true); // a new connection opens it again

    // a light that is not stored yet opens once its first backup is stored
    const NEW = { ...DD, serial: '0102030405060708090A0B0C0D0E0F10' };
    m.setConnected(`avr32dd20:${NEW.serial}`, null);
    await settle();
    expect(m.state.expanded.has(`avr32dd20:${NEW.serial}`)).toBe(false);
    await store.put({ backup: await makeBackup({ ...NEW, createdAt: day(6) }) });
    await settle(); await settle();
    expect(m.state.expanded.get(`avr32dd20:${NEW.serial}`)).toHaveLength(1);
  });

  it('drops a pending delete whose light was deleted elsewhere', async () => {
    const { m, store } = await model(await seeded());
    m.askDelete({ kind: 'chip', chipId: DD_ID });
    await store.deleteChip(DD_ID);
    await settle();
    expect(m.state.pendingDelete).toBeNull();
  });
});

const base = (over: Partial<OverviewState> = {}): OverviewState => ({
  status: 'ready', error: null, connected: null, connectedInfo: null, pendingDelete: null, persistence: 'persistent', message: null, models: new Map(),
  chips: [
    { chipId: DD_ID, mcu: 'avr32dd20', serial: DD.serial, name: 'DA1K living room', firstSeen: day(5), lastSeen: day(5), stateCount: 1 },
    { chipId: T16, mcu: 'attiny1616', serial: '304F314D3243E1430B22', name: null, firstSeen: day(1), lastSeen: day(3), stateCount: 2 },
  ],
  expanded: new Map(), ...over,
});

describe('overview template', () => {
  it('shows an ISP model group by model, without serial or name form, with "restore flash" (D8, add-isp-flashing 4.2)', () => {
    const G = 'attiny1634:model-0113';
    const state = { chipId: G, contentId: 'c1', firstSeen: day(4), lastSeen: day(4), signature: '1E 94 12', modelNumber: '0113', versionString: '202112130113', flashEmpty: false,
      sections: { flash: { address: 0, size: 1, sha256: 'a'.repeat(64) }, eeprom: { address: 0, size: 1, sha256: 'b'.repeat(64) }, fuses: { address: 0, size: 3, sha256: 'c'.repeat(64) } } };
    const out = overviewSection(base({
      chips: [{ chipId: G, mcu: 'attiny1634', serial: null, modelNumber: '0113', name: null, firstSeen: day(4), lastSeen: day(4), stateCount: 1 }],
      connected: G, connectedInfo: { suggestedName: null, canRestore: true, current: 'c1' }, expanded: new Map([[G, [state]]]),
    })).html;
    expect(out).toContain('<h3 class="chip-name">model 0113</h3>'); // not in the catalog
    expect(out).toContain('none, grouped by model');
    expect(out).not.toContain('name="chip-name"');
    expect(out).toContain('state-restore');
    expect(out).toContain('delete these backups');
    expect(out).toContain('cannot tell which light of this model a backup was taken from');
    expect(out).not.toContain('not supported yet');
    // quiet-explanations 6.3: the reasons are behind [?], the instruction and status stay visible
    const d = new JSDOM(out).window.document;
    const p = (t: string) => [...d.querySelectorAll('p')].find((x) => x.textContent!.includes(t))!;
    expect(p('This MCU has no serial number').closest('.explain')).not.toBeNull();
    expect(p('cannot tell which light of this model').closest('.explain')).not.toBeNull();
    expect(p('This light is connected.').closest('.explain')).toBeNull();
    expect(d.querySelectorAll('.help-key')).toHaveLength(2);
  });

  it('names a model group by its catalog name, vendor set apart, as in the device readout', () => {
    const G = 'attiny1634:model-0273';
    const out = overviewSection(base({
      chips: [{ chipId: G, mcu: 'attiny1634', serial: null, modelNumber: '0273', name: null, firstSeen: day(4), lastSeen: day(4), stateCount: 1 }],
      models: new Map([['0273', { name: 'hank-noctigon-dm11-boost', vendor: 'hank' }]]),
      pendingDelete: { kind: 'chip', chipId: G }, expanded: new Map([[G, []]]),
    })).html;
    expect(out).toContain('<h3 class="chip-name"><span class="chip-vendor">hank</span> noctigon-dm11-boost</h3>');
    expect(out).toContain('the stored backup of hank noctigon-dm11-boost (model 0273, attiny1634)');
  });

  it('rows: name (or MCU) as heading, then MCU, grouped serial, state count, last seen in fixed facts; connected marked', () => {
    const out = overviewSection(base({ connected: T16 })).html;
    const items = out.split('<li>').slice(1);
    expect(items).toHaveLength(2);
    const facts = (item: string) => [...item.matchAll(/<span class="fact fact-(\w+)">/g)].map((m) => m[1]);
    expect(items[0]).toMatch(/<h3 class="chip-name">DA1K living room<\/h3>/);
    expect(facts(items[0])).toEqual(['mcu', 'serial', 'states', 'seen']);
    expect(facts(items[1])).toEqual(['mcu', 'serial', 'states', 'seen']); // same columns whatever the name
    expect(items[0]).toContain('<span class="fact-value">avr32dd20</span>');
    expect(items[0]).toContain('<span class="num">4222 5361 6100 7614 0157 0158 0000 0000</span>');
    expect(items[0]).toContain('1 state<');
    expect(items[0]).toContain('<span class="num">2026-12-05 12:00</span>');
    expect(items[0]).not.toContain('connected</span>');
    expect(items[1]).toMatch(/<h3 class="chip-name">attiny1616<\/h3> <span class="tag mark">connected<\/span>/);
    expect(items[1]).toContain('<span class="num">304F 314D 3243 E143 0B22</span>');
    expect(items[1]).toContain('2 states');
    expect(out).toContain('2 lights, most recently seen first');
    expect(out).toContain('library-export');
    expect(out).toContain('id="overview-import"');
    expect(out).toContain('until you delete them');
    expect(out).not.toContain('<table');
  });

  it('an expanded light shows its state table without restore, rename and delete', async () => {
    const lib = await seeded();
    const states = await lib.states(T16);
    const out = overviewSection(base({ expanded: new Map([[T16, states]]) })).html;
    expect(out).toMatch(/<details class="chip" data-chip="attiny1616:304F314D3243E1430B22" open>/);
    expect(out.match(/<table class="states">/g)).toHaveLength(1);
    expect(out.match(/data-action="state-download"/g)).toHaveLength(2);
    expect(out).not.toContain('state-restore');
    expect(out).toContain(`data-chip="${T16}"`);
    expect(out).toContain('class="name-form overview-name"');
    expect(out).toContain('data-action="chip-delete"');
    expect(out).toContain('Connect this light to restore');
    const hint = [...new JSDOM(out).window.document.querySelectorAll('p')].find((x) => x.textContent!.includes('Connect this light to restore'))!;
    expect(hint.closest('.explain')).toBeNull();
  });

  it('the connected light: restore (disabled until the backup is read), "this backup" and the suggested name', async () => {
    const lib = await seeded();
    const states = await lib.states(T16);
    const info = { suggestedName: '0631 sofirn-sp10-pro', canRestore: false, current: states[0].contentId };
    const off = overviewSection(base({ connected: T16, connectedInfo: info, expanded: new Map([[T16, states]]) })).html;
    expect(off.match(/data-action="state-restore" data-content="\w+" data-chip="[^"]+" disabled/g)).toHaveLength(2);
    expect(off).toContain('<span class="tag mark">this backup</span>');
    expect(off).toContain('placeholder="0631 sofirn-sp10-pro" data-suggested="0631 sofirn-sp10-pro"');
    expect(off).toContain('available once the backup of this session has been read');
    const on = overviewSection(base({ connected: T16, connectedInfo: { ...info, canRestore: true }, expanded: new Map([[T16, states]]) })).html;
    expect(on.match(/data-action="state-restore" data-content="\w+" data-chip="[^"]+"\s*>/g)).toHaveLength(2);
    // another light in the same overview gets no restore
    const other = overviewSection(base({ connected: T16, connectedInfo: { ...info, canRestore: true }, expanded: new Map([[DD_ID, await lib.states(DD_ID)]]) })).html;
    expect(other).not.toContain('state-restore');
  });

  it('import refusal and storage errors are faults; an import summary is information', () => {
    const refused = overviewSection(base({ message: { level: 'fault', text: 'Refused: x.zip could not be imported: bad. Nothing was imported.' } })).html;
    expect(refused).toContain('<strong class="notice-word">refused</strong> x.zip could not be imported');
    expect(overviewSection(base({ error: 'Deleting the light failed: x' })).html).toContain('<strong class="notice-word">error</strong> Deleting the light failed');
    expect(overviewSection(base({ status: 'unavailable', error: 'off', chips: [] })).html).toContain('class="notice fault"');
  });

  it('confirmations name what is deleted', async () => {
    const lib = await seeded();
    const states = await lib.states(T16);
    const one = overviewSection(base({ expanded: new Map([[T16, states]]), pendingDelete: { kind: 'state', chipId: T16, contentId: states[1].contentId } })).html;
    expect(one.match(/class="confirm"/g)).toHaveLength(1);
    expect(one).toContain('delete this backup');
    const chip = overviewSection(base({ expanded: new Map([[DD_ID, []]]), pendingDelete: { kind: 'chip', chipId: DD_ID } })).html;
    expect(chip).toContain('Delete DA1K living room with its name and its stored backup from this browser?');
    expect(chip).toContain(`data-action="confirm-delete" data-chip="${DD_ID}"`);
  });

  it('empty library: says so and still offers import', () => {
    const out = overviewSection(base({ chips: [] })).html;
    expect(out).toContain('No backups are stored in this browser');
    expect(out).toContain('id="overview-import"');
    expect(out).not.toContain('library-export');
    expect(out).not.toContain('until you delete them'); // nothing stored, nothing to keep
  });

  it('storage unavailable: says backups cannot be kept or shown', () => {
    const out = overviewSection(base({ status: 'unavailable', error: 'IndexedDB is disabled', chips: [] })).html;
    expect(out).toContain('Backups cannot be kept or shown in this browser');
    expect(out).toContain('IndexedDB is disabled');
    expect(out).not.toContain('overview-import');
  });

  it('persistence denied recommends export all; import results are shown', () => {
    const out = overviewSection(base({ persistence: 'may-be-cleared', message: { level: 'info', text: 'x.zip: Imported 1 new backup.' } })).html;
    // a caution frame (quiet-explanations 6.3), with the instruction in it
    expect(out).toMatch(/<div class="notice caution"><span class="lamp active" aria-hidden="true"><\/span>\s*<p><strong class="notice-word">caution<\/strong> This browser may clear these backups[^<]*Use “export all” to keep a copy\.<\/p>/);
    expect(out).not.toContain('role="alert"');
    expect(out).toContain('role="status">x.zip: Imported 1 new backup.');
    const kept = overviewSection(base({ persistence: 'persistent' })).html;
    expect(kept).toMatch(/<span class="lamp ok" aria-hidden="true"><\/span><span>The browser keeps these backups until you delete them/);
    expect(overviewSection(base({ persistence: 'unsupported' })).html).toContain('may clear these backups');
  });
});
