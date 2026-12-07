import { describe, expect, it } from 'vitest';
import { librarySection, stateTable } from '../src/ui/library-view';
import { formatSeen } from '../src/lib/backup';
import type { LibraryView } from '../src/workflow/machine';
import type { StoredState } from '../src/lib/library';

const st = (id: string, last: Date, over: Partial<StoredState> = {}): StoredState => ({
  chipId: 'attiny1616:AA', contentId: id, firstSeen: new Date(2026, 0, 1, 8, 0), lastSeen: last, signature: '1E 94 21',
  modelNumber: '0631', versionString: '0631.2025-01-01', flashEmpty: false,
  sections: { flash: { address: 0, size: 1, sha256: `f1${id}`.padEnd(64, '0') }, eeprom: { address: 0, size: 1, sha256: `ee${id}`.padEnd(64, '0') } } as StoredState['sections'], ...over,
});

const view = (over: Partial<LibraryView> = {}): LibraryView => ({
  chip: { chipId: 'attiny1616:AA', mcu: 'attiny1616', serial: 'AA', name: null, firstSeen: new Date(2026, 0, 1), lastSeen: new Date(2026, 11, 7) },
  states: [
    st('c', new Date(2026, 11, 7, 10, 55)),
    st('b', new Date(2026, 5, 1, 9, 0), { modelNumber: null, versionString: null, flashEmpty: true }),
    st('a', new Date(2026, 0, 1, 8, 0)),
  ],
  stored: 'added', current: 'c', error: null, persistence: 'persistent', ...over,
});

describe('library section', () => {
  it('lists states in the table in the given (newest first) order, with the wizard\'s extras', () => {
    const out = librarySection({ view: view(), suggestedName: '0631 sofirn-sp10-pro', pendingDelete: null, canRestore: true }).html;
    expect(out.indexOf('2026-12-07 10:55')).toBeLessThan(out.indexOf('2026-06-01 09:00'));
    expect(out).toContain('3 stored states');
    expect(out).toContain('this backup');
    expect(out).toContain('placeholder="0631 sofirn-sp10-pro"');
    expect(out).toContain('kept in this browser');
    expect(out.match(/data-action="state-restore"/g)).toHaveLength(3);
    expect(out).toContain('<table class="states">');
  });

  it('drops the "kept in this browser" line once the session\'s state is gone', () => {
    const out = librarySection({ view: view({ current: 'gone' }), suggestedName: null, pendingDelete: null, canRestore: true }).html;
    expect(out).not.toContain('kept in this browser');
  });

  it('asks before deleting, naming what is deleted', () => {
    const one = librarySection({ view: view(), suggestedName: null, pendingDelete: { kind: 'state', contentId: 'b' }, canRestore: true }).html;
    expect(one.match(/class="confirm"/g)).toHaveLength(1);
    expect(one).toContain('delete this backup');
    const chip = librarySection({ view: view({ chip: { ...view().chip!, name: 'DA1K living room' } }), suggestedName: null, pendingDelete: { kind: 'chip' }, canRestore: true }).html;
    expect(chip).toContain('Delete DA1K living room with its name and all 3 stored backups');
  });

  it('shows storage errors and disabled restores; export, import and persistence live in the overview', () => {
    const out = librarySection({ view: view({ persistence: 'may-be-cleared', error: 'The backup was not kept in this browser: x.' }), suggestedName: null, pendingDelete: null, canRestore: false }).html;
    expect(out).toContain('role="alert">The backup was not kept');
    expect(out).toMatch(/data-action="state-restore" data-content="c" disabled/);
    expect(out).not.toContain('library-export');
    expect(out).not.toContain('library-import');
    expect(out).not.toContain('may clear these backups');
    expect(out).toContain('<a href="#backups">all backups in this browser</a>');
  });

  it('shows no list for a chip without stored states', () => {
    const out = librarySection({ view: view({ chip: null, states: [], stored: null }), suggestedName: null, pendingDelete: null, canRestore: true }).html;
    expect(out).not.toContain('states-list');
    expect(out).not.toContain('chip-name');
    expect(out).toContain('href="#backups"');
  });

  it('formats seen times as local date and minute', () => {
    expect(formatSeen(new Date(2026, 11, 7, 9, 5, 59))).toBe('2026-12-07 09:05');
  });
});

describe('state table', () => {
  const states = view().states;
  const cells = (row: string) => [...row.matchAll(/<td data-label="(\w+)"[^>]*>([\s\S]*?)<\/td>/g)].map((m) => [m[1], m[2]]);
  const rows = (out: string) => [...out.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => m[1]).filter((r) => r.includes('<td'));

  it('has the fixed column headers', () => {
    const out = stateTable(states).html;
    expect([...out.matchAll(/<th scope="col">(\w+)<\/th>/g)].map((m) => m[1])).toEqual(['date', 'model', 'version', 'content', 'actions']);
  });

  it('keeps the given order and fills every column per row', () => {
    const r = rows(stateTable(states).html);
    expect(r).toHaveLength(3);
    expect(r.map((x) => cells(x).map(([label]) => label))).toEqual(Array(3).fill(['date', 'model', 'version', 'content', 'actions']));
    expect(cells(r[0])[0][1]).toContain('2026-12-07 10:55');
    expect(cells(r[0])[0][1]).toContain('first seen 2026-01-01 08:00');
    expect(cells(r[2])[0][1]).not.toContain('first seen');
    expect(cells(r[0])[1][1]).toContain('0631');
    expect(cells(r[0])[2][1]).toContain('0631.2025-01-01');
    expect(cells(r[1])[1][1]).toContain('no firmware');
  });

  it('shows the empty marker and short checksums in the content column', () => {
    const r = rows(stateTable(states).html);
    expect(cells(r[1])[3][1]).toMatch(/<span class="tag">empty<\/span>/);
    expect(cells(r[0])[3][1]).not.toContain('empty');
    const text = (h: string) => h.replace(/<[^>]+>/g, '');
    expect(text(cells(r[0])[3][1])).toBe('flash f1c00000, EEPROM eec00000');
    expect(cells(r[2])[3][1]).toContain('f1a00000');
  });

  it('offers restore only when asked to, enabled or disabled', () => {
    expect(stateTable(states).html).not.toContain('state-restore');
    expect(stateTable(states, { restore: 'enabled' }).html.match(/data-action="state-restore" data-content="\w"\s*>/g)).toHaveLength(3);
    expect(stateTable(states, { restore: 'disabled' }).html).toMatch(/data-action="state-restore" data-content="c" disabled/);
  });

  it('marks the current state and adds the chip to actions for the overview', () => {
    const out = stateTable(states, { current: 'b', chipId: 'attiny1616:AA' }).html;
    expect(out.match(/this backup/g)).toHaveLength(1);
    expect(out).toMatch(/<tr class="current">\s*<td data-label="date"><span class="num">2026-06-01 09:00/);
    expect(out).toContain('data-action="state-download" data-content="a" data-chip="attiny1616:AA"');
  });

  it('shows first seen only when it differs at the shown precision', () => {
    const same = stateTable([st('x', new Date(2026, 0, 1, 8, 0, 30))]).html;
    expect(same).not.toContain('first seen');
  });

  it('puts a delete confirmation right below its row', () => {
    const out = stateTable(states, { pendingDelete: 'b', chipId: 'x:1' }).html;
    expect(out.match(/class="confirm"/g)).toHaveLength(1);
    expect(out.indexOf('confirm-row')).toBeGreaterThan(out.indexOf('data-content="b"'));
    expect(out.indexOf('confirm-row')).toBeLessThan(out.indexOf('data-content="a"'));
    expect(out).toContain('data-action="confirm-delete" data-chip="x:1"');
  });
});
