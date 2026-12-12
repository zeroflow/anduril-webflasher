/**
 * What a setting segment draws (change setting-segments, design D4): a small sketch of the
 * behaviour a choice selects, and a short segment label where the option's label is long. Keyed
 * by field name and option key (for specials: their label), never by raw number. A key that is not
 * here gets a text-only segment with the option's own label.
 */

/** A point in the 48 × 12 sketch box; y grows downwards, so 1 is near the top. */
export type Point = readonly [number, number];

/** Polylines drawn in the segment's text colour, plus optional dots (a starting level). */
export interface Shape {
  lines: readonly (readonly Point[])[];
  dots?: readonly Point[];
}

export interface SegmentLook {
  shape?: Shape;
  /** Shown in the segment instead of the option's label, which goes into its title. */
  short?: string;
}

/** Key of the segment that holds the number field (special segments, D3). */
export const NUMBER_SEGMENT = '#number';

export const SKETCH_W = 48;
export const SKETCH_H = 12;

const BOTTOM = 11;
const TOP = 1;
const MID = 6;
const CEILING = 3.2; // about 80 % of the height

/** A straight rising line, floor to ceiling. */
const SMOOTH: Shape = { lines: [[[0, BOTTOM], [SKETCH_W, TOP]]] };

/** A rising staircase with 5 risers. */
const STEPPED: Shape = {
  lines: [[
    [0, 11], [8, 11], [8, 9], [16, 9], [16, 7], [24, 7], [24, 5], [32, 5], [32, 3], [40, 3], [40, 1], [48, 1],
  ]],
};

/** Where 2C goes from a middle level: the ceiling, the top, or the ceiling and then the top. */
const STYLE_2C: Record<string, SegmentLook> = {
  ceiling: {
    short: 'ceiling',
    shape: { lines: [[[4, MID], [18, MID], [18, CEILING], [48, CEILING]]], dots: [[4, MID]] },
  },
  turbo: {
    short: 'turbo',
    shape: { lines: [[[4, MID], [18, MID], [18, TOP], [48, TOP]]], dots: [[4, MID]] },
  },
  ceiling_then_turbo: {
    short: 'ceiling → turbo',
    shape: { lines: [[[4, MID], [16, MID], [16, CEILING], [30, CEILING], [30, TOP], [48, TOP]]], dots: [[4, MID]] },
  },
};

export const SEGMENT_LOOK: Record<string, Record<string, SegmentLook>> = {
  ramp_style: { smooth: { shape: SMOOTH }, stepped: { shape: STEPPED } },
  // a jump, or a short fade, between the same two levels
  smooth_steps_style: {
    off: { shape: { lines: [[[0, 8], [22, 8], [22, TOP], [48, TOP]]] } },
    on: { shape: { lines: [[[0, 8], [16, 8], [28, TOP], [48, TOP]]] } },
  },
  // held from off: keeps rising after a short wait at the floor, or stays there
  dont_ramp_after_moon: {
    ramp_up: { short: 'ramps up', shape: { lines: [[[0, BOTTOM], [14, BOTTOM], [48, TOP]]] } },
    stay_at_moon: { shape: { lines: [[[0, BOTTOM], [48, BOTTOM]]] } },
  },
  ramp_2c_style: STYLE_2C,
  ramp_2c_style_simple: STYLE_2C,
  // specials are keyed by their label; the number segment is the steps
  tint_ramp_style: {
    'smooth': { shape: SMOOTH },
    'middle only': { shape: { lines: [[[0, MID], [48, MID]]] } },
    [NUMBER_SEGMENT]: { shape: STEPPED },
  },
};

/** The look of one segment, or undefined when it is text only. */
export function segmentLook(field: string, key: string): SegmentLook | undefined {
  const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
  if (!own(SEGMENT_LOOK, field)) return undefined;
  const looks = SEGMENT_LOOK[field];
  return own(looks, key) ? looks[key] : undefined;
}

/**
 * Words around the number field of the number segment (D3), by field where the unit or kind does
 * not say it: "after [N] min", "[N] steps".
 */
export const NUMBER_WORDS: Record<string, { before?: string; after?: string }> = {
  autolock_time: { before: 'after', after: 'min' },
  tint_ramp_style: { after: 'steps' },
};
