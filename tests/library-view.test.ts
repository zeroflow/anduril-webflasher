import { describe, expect, it } from 'vitest';
import { librarySection } from '../src/ui/library-view';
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
  it('lists states in the given (newest first) order with dates, model, version and the empty marker', () => {
    const out = librarySection({ view: view(), suggestedName: '0631 sofirn-sp10-pro', pendingDelete: null, canRestore: true }).html;
    expect(out.indexOf('2026-12-07 10:55')).toBeLessThan(out.indexOf('2026-06-01 09:00'));
    expect(out.indexOf('2026-06-01 09:00')).toBeLessThan(out.indexOf('muted">seen 2026-01-01 08:00'));
    expect(out).toContain('first seen 2026-01-01 08:00');
    expect(out).toContain('0631.2025-01-01');
    expect(out).toMatch(/<span class="tag">empty<\/span>/);
    expect(out).toContain('3 stored states');
    expect(out).toContain('this backup');
    expect(out).toContain('placeholder="0631 sofirn-sp10-pro"');
    expect(out).toContain('kept in this browser');
    expect(out).toContain('until you delete them');
    expect(out.match(/data-action="state-restore"/g)).toHaveLength(3);
    expect(out).toContain('flash f1c00000, EEPROM eec00000');
  });

  it('asks before deleting, naming what is deleted', () => {
    const one = librarySection({ view: view(), suggestedName: null, pendingDelete: { kind: 'state', contentId: 'b' }, canRestore: true }).html;
    expect(one.match(/class="confirm"/g)).toHaveLength(1);
    expect(one).toContain('delete this backup');
    const chip = librarySection({ view: view({ chip: { ...view().chip!, name: 'DA1K living room' } }), suggestedName: null, pendingDelete: { kind: 'chip' }, canRestore: true }).html;
    expect(chip).toContain('Delete DA1K living room with its name and all 3 stored backups');
  });

  it('recommends export when storage may be cleared, and shows storage errors', () => {
    const out = librarySection({ view: view({ persistence: 'may-be-cleared', error: 'The backup was not kept in this browser: x.' }), suggestedName: null, pendingDelete: null, canRestore: false }).html;
    expect(out).toMatch(/may clear these backups.*export all/);
    expect(out).toContain('role="alert">The backup was not kept');
    expect(out).toMatch(/data-action="state-restore" data-content="c" disabled/);
  });

  it('shows no list for a chip without stored states', () => {
    const out = librarySection({ view: view({ chip: null, states: [], stored: null }), suggestedName: null, pendingDelete: null, canRestore: true }).html;
    expect(out).not.toContain('states-list');
    expect(out).not.toContain('chip-name');
    expect(out).toContain('library-export');
  });

  it('formats seen times as local date and minute', () => {
    expect(formatSeen(new Date(2026, 11, 7, 9, 5, 59))).toBe('2026-12-07 09:05');
  });
});
