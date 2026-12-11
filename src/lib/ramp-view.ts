/**
 * The ramps as levels (change add-settings-views, design D3, D5): spans from floor to ceiling, the
 * levels a stepped ramp stops at, the ramp in use and the other settings that are a level. Pure;
 * levels only, never brightness (that needs the ramp tables per channel).
 *
 * Stops follow Anduril's `nearest_level` and the ramp in use its `ramp_update_config`
 * (ui/anduril/ramp-mode.c, checked at r2026-10-26):
 *   which = simple_ui_active ? 2 : ramp_style
 *   n = ramp_stepss[1 + simple_ui_active]; if (ramp_style && n == 1) → (floor + ceil) >> 1
 *   if (!ramp_style) → any level from floor to ceil (smooth)
 *   step i = floor + (i * (ceil - floor) / (n - 1)), integer division, i = 0 .. n-1
 */
import type { EepromLayout } from './manifest';
import { elementInfo, valueOf } from './settings-model';

export interface AxisRamp {
  /** 0 smooth, 1 stepped, 2 Simple UI. */
  index: number;
  label: string;
  floor: number;
  ceil: number;
  /** Levels the ramp stops at, ascending; null for a smooth ramp. */
  stops: number[] | null;
}

export interface AxisMarker {
  field: string;
  index: number;
  label: string;
  level: number;
  /** "above level N" (aux thresholds). */
  above?: boolean;
}

export interface RampAxis {
  rampSize: number;
  /** The ramp the light uses now. */
  active: 0 | 1 | 2;
  ramps: AxisRamp[];
  markers: AxisMarker[];
}

/** Edited raw numbers by field index and element; null where the input is invalid. */
export type AxisValues = (number | null)[][];

const RAMP_LABELS = ['smooth ramp', 'stepped ramp', 'Simple UI ramp'];

/** Level settings drawn as markers (D5), in drawing order; a marker is drawn when the value is a level. */
const MARKERS: { field: string; label: (i: number) => string }[] = [
  { field: 'manual_memory', label: () => 'manual memory' },
  { field: 'jump_start_level', label: () => 'jump start' },
  { field: 'aux_low_ramp_level', label: () => 'aux low' },
  { field: 'aux_high_ramp_level', label: () => 'aux high' },
  { field: 'tactical_levels', label: (i) => `tactical ${i + 1}` },
  { field: 'bike_flasher_brightness', label: () => 'bike flasher' },
];

/** Fields the axis draws: the ramps and the markers. */
export const AXIS_FIELDS = ['ramp_style', 'simple_ui_active', 'ramp_floors', 'ramp_ceils', 'ramp_stepss', ...MARKERS.map((m) => m.field)];

/** The levels a stepped ramp with `n` steps stops at, as `nearest_level` computes them. */
export function rampStops(floor: number, ceil: number, n: number): number[] {
  if (n === 1) return [(floor + ceil) >> 1];
  const range = ceil - floor;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const level = floor + Math.floor((i * range) / (n - 1));
    if (out[out.length - 1] !== level) out.push(level);
  }
  return out;
}

export function rampAxis(layout: EepromLayout, values: AxisValues): RampAxis {
  const fi = (name: string) => layout.fields.findIndex((f) => f.name === name);
  const get = (name: string, i = 0): number | null | undefined => {
    const f = fi(name);
    return f < 0 || i >= layout.fields[f].count ? undefined : values[f][i];
  };
  const style = get('ramp_style') ?? 0;
  const simple = get('simple_ui_active') ?? 0;
  const active = (simple ? 2 : style ? 1 : 0) as 0 | 1 | 2;
  const rampSize = layout.facts?.rampSize ?? 0;

  const ramps: AxisRamp[] = [];
  const count = Math.min(...['ramp_floors', 'ramp_ceils'].map((n) => (fi(n) < 0 ? 0 : layout.fields[fi(n)].count)));
  for (let i = 0; i < count; i++) {
    const floor = get('ramp_floors', i);
    const ceil = get('ramp_ceils', i);
    if (floor == null || ceil == null) continue;
    // the smooth ramp never steps; the Simple UI ramp steps only with a stepped ramp style
    const stepped = i === 1 || (i === 2 && style !== 0);
    let stops: number[] | null = null;
    if (stepped) {
      const n = get('ramp_stepss', i);
      if (n === null) continue;
      if (n !== undefined && n >= 1 && floor <= ceil) stops = rampStops(floor, ceil, n);
    }
    ramps.push({ index: i, label: RAMP_LABELS[i] ?? `ramp ${i}`, floor, ceil, stops });
  }

  const markers: AxisMarker[] = [];
  for (const m of MARKERS) {
    const f = fi(m.field);
    if (f < 0) continue;
    const field = layout.fields[f];
    for (let i = 0; i < field.count; i++) {
      const n = values[f][i];
      if (n === null) continue;
      const v = valueOf(layout, elementInfo(layout, field, i), n);
      if (v.kind !== 'level') continue;
      markers.push({ field: m.field, index: i, label: m.label(i), level: v.level, ...(v.above ? { above: true } : {}) });
    }
  }
  return { rampSize, active, ramps, markers };
}
