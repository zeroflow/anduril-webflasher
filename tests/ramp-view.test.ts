import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EepromLayout } from '../src/lib/manifest';
import { defaultsOf, valuesOf } from '../src/lib/settings';
import { rampAxis, rampStops, type AxisValues } from '../src/lib/ramp-view';

const layout = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'public', 'releases', 'r2026-10-26', 'layouts', 'hank-emisar-2ch-fet.json'), 'utf8')) as EepromLayout;
const ix = (name: string) => layout.fields.findIndex((f) => f.name === name);

/** The build's defaults with some elements set (`name` or `name[i]`). */
function values(set: Record<string, number | null> = {}): AxisValues {
  const v: AxisValues = valuesOf(layout, defaultsOf(layout)).map((r) => [...r]);
  for (const [k, n] of Object.entries(set)) {
    const m = /^(\w+)(?:\[(\d+)\])?$/.exec(k)!;
    v[ix(m[1])][Number(m[2] ?? 0)] = n;
  }
  return v;
}

describe('ramp stops (nearest_level)', () => {
  it('spreads the steps from floor to ceiling in integer arithmetic', () => {
    expect(rampStops(20, 120, 5)).toEqual([20, 45, 70, 95, 120]);
    expect(rampStops(1, 150, 7)).toEqual([1, 25, 50, 75, 100, 125, 150]);
    expect(rampStops(10, 20, 4)).toEqual([10, 13, 16, 20]);
  });
  it('uses the midpoint for one step', () => {
    expect(rampStops(20, 120, 1)).toEqual([70]);
    expect(rampStops(20, 121, 1)).toEqual([70]);
  });
});

describe('rampAxis (add-settings-views 2.2)', () => {
  it('gives the stepped ramp its stops and the smooth ramp none', () => {
    const a = rampAxis(layout, values({ 'ramp_floors[1]': 20, 'ramp_ceils[1]': 120, 'ramp_stepss[1]': 5, 'ramp_floors[0]': 1, 'ramp_ceils[0]': 150 }));
    expect(a.rampSize).toBe(150);
    expect(a.ramps.find((r) => r.index === 1)).toEqual({ index: 1, label: 'stepped ramp', floor: 20, ceil: 120, stops: [20, 45, 70, 95, 120] });
    expect(a.ramps.find((r) => r.index === 0)).toEqual({ index: 0, label: 'smooth ramp', floor: 1, ceil: 150, stops: null });
  });

  it('gives a one-step ramp its midpoint', () => {
    const a = rampAxis(layout, values({ 'ramp_floors[1]': 20, 'ramp_ceils[1]': 120, 'ramp_stepss[1]': 1 }));
    expect(a.ramps[1].stops).toEqual([70]);
  });

  it('marks the Simple UI ramp active when Simple UI is on, whatever the ramp style', () => {
    expect(rampAxis(layout, values({ simple_ui_active: 1, ramp_style: 0 })).active).toBe(2);
    expect(rampAxis(layout, values({ simple_ui_active: 1, ramp_style: 1 })).active).toBe(2);
    expect(rampAxis(layout, values({ simple_ui_active: 0, ramp_style: 1 })).active).toBe(1);
    expect(rampAxis(layout, values({ simple_ui_active: 0, ramp_style: 0 })).active).toBe(0);
  });

  it('steps the Simple UI ramp only with a stepped ramp style (nearest_level)', () => {
    const set = { 'ramp_floors[2]': 20, 'ramp_ceils[2]': 120, 'ramp_stepss[2]': 5 };
    expect(rampAxis(layout, values({ ...set, ramp_style: 1 })).ramps[2].stops).toEqual([20, 45, 70, 95, 120]);
    expect(rampAxis(layout, values({ ...set, ramp_style: 0 })).ramps[2].stops).toBeNull();
  });

  it('draws level settings as markers and leaves out what is not a level', () => {
    const a = rampAxis(layout, values({
      manual_memory: 65, jump_start_level: 0, aux_low_ramp_level: 255, aux_high_ramp_level: 40,
      'tactical_levels[0]': 120, 'tactical_levels[1]': 30, 'tactical_levels[2]': 152, bike_flasher_brightness: 50,
    }));
    expect(a.markers).toEqual([
      { field: 'manual_memory', index: 0, label: 'manual memory', level: 65 },
      { field: 'aux_high_ramp_level', index: 0, label: 'aux high', level: 40, above: true },
      { field: 'tactical_levels', index: 0, label: 'tactical 1', level: 120 },
      { field: 'tactical_levels', index: 1, label: 'tactical 2', level: 30 },
      { field: 'bike_flasher_brightness', index: 0, label: 'bike flasher', level: 50 },
    ]);
    const none = rampAxis(layout, values({ manual_memory: 0, aux_low_ramp_level: 255, 'tactical_levels[2]': 0 }));
    expect(none.markers.map((m) => m.label)).not.toContain('manual memory');
    expect(none.markers.map((m) => m.label)).not.toContain('aux low');
    expect(none.markers.map((m) => m.label)).not.toContain('tactical 3');
  });

  it('omits a ramp with an invalid value and a marker with an invalid value', () => {
    const a = rampAxis(layout, values({ 'ramp_ceils[0]': null, 'ramp_stepss[1]': null, manual_memory: null }));
    expect(a.ramps.map((r) => r.index)).toEqual([2]);
    expect(a.markers.map((m) => m.field)).not.toContain('manual_memory');
  });
});
