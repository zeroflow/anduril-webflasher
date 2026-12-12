import { describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { SEMANTICS } from '../src/lib/semantics';
import { NUMBER_SEGMENT, NUMBER_WORDS, SEGMENT_LOOK, segmentLook } from '../src/lib/setting-look';
import { shapeSvg } from '../src/ui/settings-view';

/** Option keys of a field: its choice keys, or its specials (keyed by label) and the number segment. */
function keysOf(field: string): string[] {
  const k = SEMANTICS[field]?.kind;
  if (!k) return [];
  if (k.kind === 'choice') return k.options.map((o) => o.key);
  if (k.kind === 'number' || k.kind === 'level') return [...Object.values(k.specials ?? {}), NUMBER_SEGMENT];
  return [];
}

describe('setting look (setting-segments 2.1)', () => {
  it('keys every look by a field of SEMANTICS and one of its option keys or specials', () => {
    for (const [field, looks] of Object.entries(SEGMENT_LOOK)) {
      expect(SEMANTICS[field], field).toBeDefined();
      for (const key of Object.keys(looks)) expect(keysOf(field), `${field}.${key}`).toContain(key);
    }
    for (const field of Object.keys(NUMBER_WORDS)) expect(keysOf(field), field).toContain(NUMBER_SEGMENT);
  });

  it('covers the settings with a shape', () => {
    for (const f of ['ramp_style', 'smooth_steps_style', 'dont_ramp_after_moon', 'ramp_2c_style', 'ramp_2c_style_simple']) {
      for (const key of keysOf(f)) expect(segmentLook(f, key)?.shape, `${f}.${key}`).toBeDefined();
    }
    for (const key of ['smooth', 'middle only', NUMBER_SEGMENT]) expect(segmentLook('tint_ramp_style', key)?.shape, key).toBeDefined();
  });

  it('returns nothing for unknown fields and keys', () => {
    expect(segmentLook('simple_ui_active', 'full')).toBeUndefined();
    expect(segmentLook('ramp_style', 'wobbly')).toBeUndefined();
    expect(segmentLook('fancy_new_setting', 'smooth')).toBeUndefined();
    expect(segmentLook('constructor', 'toString')).toBeUndefined();
    expect(segmentLook('ramp_style', 'constructor')).toBeUndefined();
  });

  it('gives long labels a short form', () => {
    expect(segmentLook('ramp_2c_style', 'ceiling_then_turbo')?.short).toBe('ceiling → turbo');
    expect(segmentLook('ramp_2c_style_simple', 'turbo')?.short).toBe('turbo');
  });
});

describe('shape sketches (setting-segments 2.2)', () => {
  const svg = (field: string, key: string) => {
    const d = new JSDOM(`<body>${shapeSvg(segmentLook(field, key)!.shape!).html}</body>`).window.document;
    return d.querySelector('svg')!;
  };
  const points = (line: Element) => line.getAttribute('points')!.split(' ').map((p) => p.split(',').map(Number));

  it('is decorative, in the text colour, in a 48 × 12 box', () => {
    const s = svg('ramp_style', 'smooth');
    expect(s.getAttribute('aria-hidden')).toBe('true');
    expect(s.getAttribute('focusable')).toBe('false');
    expect(s.getAttribute('viewBox')).toBe('0 0 48 12');
    expect(s.querySelector('polyline')!.getAttribute('stroke')).toBe('currentColor');
  });

  it('draws the smooth ramp as a single rising line', () => {
    const lines = svg('ramp_style', 'smooth').querySelectorAll('polyline');
    expect(lines).toHaveLength(1);
    const p = points(lines[0]);
    expect(p).toHaveLength(2);
    expect(p[1][0]).toBeGreaterThan(p[0][0]);
    expect(p[1][1]).toBeLessThan(p[0][1]); // y grows downwards
  });

  it('draws the stepped ramp as a staircase with 5 risers', () => {
    const lines = svg('ramp_style', 'stepped').querySelectorAll('polyline');
    expect(lines).toHaveLength(1);
    const p = points(lines[0]);
    const risers = p.slice(1).filter((q, i) => q[0] === p[i][0] && q[1] < p[i][1]);
    expect(risers).toHaveLength(5);
    // never falls
    expect(p.slice(1).every((q, i) => q[1] <= p[i][1] && q[0] >= p[i][0])).toBe(true);
  });
});
