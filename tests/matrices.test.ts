import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ingestedLayouts } from './helpers';
import type { EepromLayout } from '../src/lib/manifest';
import { elementKey, resolveMatrices, rowElements, type ResolvedMatrix } from '../src/lib/settings-model';

const layoutOf = (name: string) =>
  JSON.parse(readFileSync(join(import.meta.dirname, '..', 'public', 'releases', 'r2026-10-26', 'layouts', `${name}.json`), 'utf8')) as EepromLayout;

/** A matrix as names: row labels and, per column, the Anduril names of its cells. */
function shape(layout: EepromLayout, m: ResolvedMatrix) {
  return {
    rows: m.rows.map((r) => r.label),
    columns: Object.fromEntries(m.columns.map((c) => [c.label, c.cells.map((x) => {
      if (!x) return null;
      const n = layout.fields[x.fi].name;
      if (x.cell === 'element') return `${n}[${x.index}]`;
      if (x.cell === 'packed') return `${n}.${x.part}`;
      return `${n}=${x.value}`;
    })])),
  };
}

/** Problems of a partition into rows and matrices: elements shown nowhere, more than once, or with a packed part missing. */
function coverageErrors(layout: EepromLayout, matrices: ResolvedMatrix[], rows: { fi: number; index: number }[]): string[] {
  const places = new Map<string, string[]>();
  const add = (k: string, where: string) => places.set(k, [...(places.get(k) ?? []), where]);
  for (const r of rows) add(elementKey(r.fi, r.index), 'row');
  const parts = new Map<string, Set<string>>();
  for (const m of matrices) {
    const seen = new Set<string>();
    for (const c of m.columns) for (const x of c.cells) {
      if (!x) continue;
      const k = elementKey(x.fi, x.index);
      if (!seen.has(k)) { seen.add(k); add(k, m.id); }
      if (x.cell === 'packed') parts.set(k, (parts.get(k) ?? new Set()).add(x.part));
    }
  }
  const errors: string[] = [];
  layout.fields.forEach((f, fi) => {
    for (let i = 0; i < f.count; i++) {
      const k = elementKey(fi, i);
      const p = places.get(k) ?? [];
      if (p.length !== 1) errors.push(`${f.name}[${i}] shown ${p.length === 0 ? 'nowhere' : `in ${p.join(', ')}`}`);
      const ps = parts.get(k);
      if (ps && ps.size !== 2) errors.push(`${f.name}[${i}] has only the ${[...ps].join('')} part`);
    }
  });
  return errors;
}

describe('matrices (add-settings-views 1.1)', () => {
  it('resolves the ramp and strobe matrices of a single-channel light without aux', () => {
    const l = layoutOf('fireflies-e01');
    const ms = resolveMatrices(l);
    expect(ms.map((m) => m.id)).toEqual(['ramps', 'strobes']);
    expect(shape(l, ms[0])).toEqual({
      rows: ['smooth ramp', 'stepped ramp', 'Simple UI ramp'],
      columns: {
        floor: ['ramp_floors[0]', 'ramp_floors[1]', 'ramp_floors[2]'],
        ceiling: ['ramp_ceils[0]', 'ramp_ceils[1]', 'ramp_ceils[2]'],
        steps: ['ramp_stepss[0]', 'ramp_stepss[1]', 'ramp_stepss[2]'],
      },
    });
    // no channel modes in this build: no channel column
    expect(shape(l, ms[1])).toEqual({
      rows: ['party strobe', 'tactical strobe', 'lightning storm', 'candle', 'bike flasher'],
      columns: {
        'start mode': ['strobe_type=0', 'strobe_type=1', 'strobe_type=2', 'strobe_type=3', 'strobe_type=4'],
        speed: ['strobe_delays[0]', 'strobe_delays[1]', null, null, null],
      },
    });
    expect(ms[1].columns[0].name).toBe('strobe_type');
  });

  it('resolves the channel, strobe and aux matrices of a two-channel light', () => {
    const l = layoutOf('hank-emisar-2ch-fet');
    const ms = resolveMatrices(l);
    expect(ms.map((m) => m.id)).toEqual(['ramps', 'aux-rgb', 'channels', 'strobes']);
    const ch = shape(l, ms[2]);
    expect(ch.rows).toEqual(['channel 1', 'channel 2', 'both channels', 'blend', 'auto', 'aux red', 'aux yellow', 'aux green', 'aux cyan', 'aux blue', 'aux purple', 'aux white']);
    expect(Object.keys(ch.columns)).toEqual(['now', 'manual memory', 'in rotation', 'tint', 'manual memory tint']);
    expect(ch.columns.now[3]).toBe('channel_mode=3');
    expect(ch.columns['manual memory'][0]).toBe('manual_memory_channel_mode=0');
    expect(ch.columns['in rotation'][11]).toBe('channel_modes_enabled=11');
    expect(ch.columns.tint[11]).toBe('channel_mode_args[11]');
    expect(ch.columns['manual memory tint'][0]).toBe('manual_memory_channel_args[0]');
    const st = shape(l, ms[3]);
    expect(st.rows).toEqual(['party strobe', 'tactical strobe', 'police colour strobe', 'lightning storm', 'candle', 'bike flasher']);
    expect(st.columns.channel).toEqual([0, 1, 2, 3, 4, 5].map((i) => `strobe_channels[${i}]`));
    expect(st.columns.speed).toEqual(['strobe_delays[0]', 'strobe_delays[1]', null, null, null, null]);
    expect(shape(l, ms[1])).toEqual({
      rows: ['while off', 'in lockout'],
      columns: { pattern: ['auxrgb_off_mode.hi', 'auxrgb_lockout_mode.hi'], colour: ['auxrgb_off_mode.lo', 'auxrgb_lockout_mode.lo'] },
    });
    // drawn as aux blocks, the others as tables (aux-led-editor 2.1)
    expect(ms.map((m) => m.display)).toEqual([undefined, 'aux', undefined, undefined]);
  });

  it('leaves out the tint columns of a build without them', () => {
    const l = layoutOf('hank-emisar-d4v2');
    const ms = resolveMatrices(l);
    expect(ms.map((m) => m.id)).toEqual(['ramps', 'aux-rgb', 'channels', 'strobes']);
    const ch = shape(l, ms[2]);
    expect(ch.rows).toEqual(['main', 'aux red', 'aux yellow', 'aux green', 'aux cyan', 'aux blue', 'aux purple', 'aux white']);
    expect(Object.keys(ch.columns)).toEqual(['now', 'manual memory', 'in rotation']);
  });

  it('gives the single-colour aux LED the aux shape with one column', () => {
    const entry = ingestedLayouts().find((e) => e.entry.startsWith('r2026-10-26/') && e.layout.fields.some((f) => f.name === 'aux1_mode'))!;
    const m = resolveMatrices(entry.layout).find((x) => x.id === 'aux1')!;
    expect(shape(entry.layout, m)).toEqual({ rows: ['while off', 'in lockout'], columns: { pattern: ['aux1_mode.lo', 'aux1_mode.hi'] } });
    expect(m.display).toBe('aux');
    expect(resolveMatrices(entry.layout).some((x) => x.id === 'aux-rgb')).toBe(false);
  });

  it('has no matrices without build facts', () => {
    const { facts: _, ...bare } = layoutOf('hank-emisar-2ch-fet');
    expect(resolveMatrices(bare as EepromLayout)).toEqual([]);
  });
});

describe('matrix coverage (add-settings-views 1.2)', () => {
  const layouts = ingestedLayouts();

  it('shows every field element of every ingested layout exactly once, as a row or a cell', () => {
    expect(layouts.length).toBeGreaterThan(100);
    for (const { entry, layout } of layouts) {
      const ms = resolveMatrices(layout);
      expect(coverageErrors(layout, ms, rowElements(layout, ms)), entry).toEqual([]);
    }
  });

  it('fails when a matrix column is removed while its field is no longer a row', () => {
    const l = layoutOf('hank-emisar-2ch-fet');
    const ms = resolveMatrices(l);
    const rows = rowElements(l, ms);
    const cut = ms.map((m) => (m.id === 'ramps' ? { ...m, columns: m.columns.filter((c) => c.label !== 'steps') } : m));
    expect(coverageErrors(l, cut, rows)).toEqual(['ramp_stepss[0] shown nowhere', 'ramp_stepss[1] shown nowhere', 'ramp_stepss[2] shown nowhere']);
    const half = ms.map((m) => (m.id === 'aux-rgb' ? { ...m, columns: m.columns.filter((c) => c.label !== 'colour') } : m));
    expect(coverageErrors(l, half, rows)).toEqual(['auxrgb_off_mode[0] has only the hi part', 'auxrgb_lockout_mode[0] has only the hi part']);
    // and an element shown both as a row and in a matrix
    expect(coverageErrors(l, ms, [...rows, { fi: l.fields.findIndex((f) => f.name === 'ramp_ceils'), index: 0 }])).toEqual(['ramp_ceils[0] shown in row, ramps']);
  });
});
