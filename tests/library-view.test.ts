import { describe, expect, it } from 'vitest';
import { stateTable } from '../src/ui/library-view';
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

describe('seen times', () => {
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
    const sums = (h: string) => h.slice(0, h.indexOf('<details')).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    expect(sums(cells(r[0])[3][1])).toBe('flash f1c00000EEPROM eec00000');
    expect(cells(r[2])[3][1]).toContain('f1a00000');
    expect(cells(r[0])[3][1].match(/class="fp"/g)).toHaveLength(2);
  });

  it('two states that differ only in EEPROM: equal flash marks, different EEPROM marks (task 5.2)', () => {
    const flash = 'ab12'.padEnd(64, '0');
    const a = st('a', new Date(2026, 0, 1), { sections: { flash: { address: 0, size: 1, sha256: flash }, eeprom: { address: 0, size: 1, sha256: '1111'.padEnd(64, '0') } } as StoredState['sections'] });
    const b = st('b', new Date(2026, 0, 2), { sections: { flash: { address: 0, size: 1, sha256: flash }, eeprom: { address: 0, size: 1, sha256: '2222'.padEnd(64, '0') } } as StoredState['sections'] });
    const marks = (row: string) => [...row.matchAll(/<span class="fp"[^>]*>[\s\S]*?<\/span>/g)].map((m) => m[0]);
    const [ra, rb] = rows(stateTable([b, a]).html);
    expect(marks(ra)[0]).toBe(marks(rb)[0]);
    expect(marks(ra)[1]).not.toBe(marks(rb)[1]);
  });

  it('keeps the full checksums of each state collapsed', () => {
    const r = rows(stateTable(states).html);
    const cell = cells(r[0])[3][1];
    expect(cell).toMatch(/<details class="sums"><summary>checksums<\/summary>/);
    expect(cell).toContain('f1c'.padEnd(64, '0'));
    expect(cell).toContain('eec'.padEnd(64, '0'));
  });

  it('offers restore only when asked to, enabled or disabled', () => {
    expect(stateTable(states).html).not.toContain('state-restore');
    expect(stateTable(states, { restore: 'enabled' }).html.match(/data-action="state-restore" data-content="\w"\s*>/g)).toHaveLength(3);
    expect(stateTable(states, { restore: 'disabled' }).html).toMatch(/data-action="state-restore" data-content="c" disabled/);
  });

  it('marks the current state and adds the chip to actions for the overview', () => {
    const out = stateTable(states, { current: 'b', chipId: 'attiny1616:AA' }).html;
    expect(out.match(/<span class="tag mark">this backup<\/span>/g)).toHaveLength(1);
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
