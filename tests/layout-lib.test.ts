import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildCommit, combineLayouts, describeFallback } from '../scripts/layout-lib';
import type { EepromLayout } from '../src/lib/manifest';
import { defaultsOf, encode, valuesOf } from '../src/lib/settings';
import { describe as describeValues, rangeOf, valueText } from '../src/lib/settings-model';

describe('buildCommit', () => {
  it('takes the hash of a git describe name', () => {
    expect(buildCommit('r2026-09-12', [
      'anduril.r2026-09-12-1-g66a469d.fireflies-e01.hex',
      'anduril.r2026-09-12-1-g66a469d.hank-noctigon-k9.3.hex',
    ])).toBe('66a469d');
  });
  it('uses the tag when the hex names carry it', () => {
    expect(buildCommit('r2026-10-26', ['anduril.r2026-10-26.hank-lume-x1.hex'])).toBe('r2026-10-26');
  });
  it('uses the tag without hex files', () => {
    expect(buildCommit('r2026-10-26', [])).toBe('r2026-10-26');
  });
  it('reads the release from names that carry a model number', () => {
    expect(buildCommit('r2026-12-11', ['anduril.m0441.r2026-12-11-1-g66a469d.fireflies-e01.hex'])).toBe('66a469d');
    expect(buildCommit('r2026-12-11', ['anduril.m0281.r2026-12-11.hank-lume-x1.hex'])).toBe('r2026-12-11');
  });
  it('refuses mixed builds', () => {
    expect(() => buildCommit('r2026-10-26', ['anduril.r2026-10-26.a.hex', 'anduril.r2026-10-26-2-gabcdef0.b.hex'])).toThrow(/different builds/);
  });
});

describe('describeFallback', () => {
  it('derives tag and C version string from a describe name', () => {
    expect(describeFallback(['anduril.r2026-09-12-1-g66a469d.fireflies-e01.hex'])).toEqual({ tag: 'r2026-09-12', version: '2026-09-12+1' });
  });
  it('reads a describe name that follows a model number', () => {
    expect(describeFallback(['anduril.m0441.r2026-12-11-1-g66a469d.fireflies-e01.hex'])).toEqual({ tag: 'r2026-12-11', version: '2026-12-11+1' });
  });
  it('is null for plain tags', () => {
    expect(describeFallback(['anduril.r2026-10-26.hank-lume-x1.hex'])).toBeNull();
  });
});

const load = (name: string) =>
  JSON.parse(readFileSync(join(import.meta.dirname, '..', 'public', 'releases', 'r2026-10-26', 'layouts', `${name}.json`), 'utf8')) as EepromLayout;

/** A copy of `l` whose defaults have field `name` element `index` set to `n`. */
function withDefault(l: EepromLayout, name: string, index: number, n: number): EepromLayout {
  const v = valuesOf(l, defaultsOf(l));
  v[l.fields.findIndex((f) => f.name === name)][index] = n;
  return { ...l, defaults: [...encode(l, v)].map((b) => b.toString(16).padStart(2, '0')).join('') };
}

describe('combineLayouts', () => {
  // e01: no channel modes, lightning storm = 2; 2ch-fet and d4v2: police colour strobe at 2,
  // lightning storm = 3; strobe_type defaults lightning (e01), lightning (fet), tactical (d4v2)
  const e01 = withDefault(load('fireflies-e01'), 'strobe_type', 0, 2);
  const fet = withDefault(load('hank-emisar-2ch-fet'), 'strobe_type', 0, 3);
  const d4v2 = withDefault(load('hank-emisar-d4v2'), 'strobe_type', 0, 1);
  const c = combineLayouts([e01, fet, d4v2]);
  const field = (name: string) => c.fields.find((f) => f.name === name);
  const values = valuesOf(c, defaultsOf(c));
  const setting = (name: string, index = 0) => describeValues(c, values).find((s) => s.field.name === name && s.index === index)!;

  it('is marked combined and counts its builds', () => {
    expect(c.combined).toBe(true);
    expect(c.builds).toBe(3);
    expect(c.facts!.rampSize).toBe(150);
  });

  it('has the union of the fields, with how many builds have each', () => {
    expect(field('ramp_ceils')).toMatchObject({ count: 3, builds: 3 });
    expect(field('channel_mode_args')).toMatchObject({ builds: 1 });
    expect(field('channel_mode')).toMatchObject({ builds: 2 });
    expect(field('channel_modes_enabled')).toBeUndefined();
    const names = new Set([e01, fet, d4v2].flatMap((l) => l.fields.map((f) => f.name)));
    names.delete('channel_modes_enabled');
    expect(new Set(c.fields.map((f) => f.name))).toEqual(names);
  });

  it('lays fields out contiguously', () => {
    let at = 0;
    for (const f of c.fields) {
      expect(f.offset).toBe(at);
      at += f.count * (f.type === 'u16' ? 2 : 1);
    }
    expect(c.size).toBe(at);
    expect(c.defaults.length).toBe(at * 2);
  });

  it('has the union of the facts, renumbered, with build counts', () => {
    const strobes = c.facts!.strobeModes!;
    expect(strobes.map((s) => s.value)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(strobes.find((s) => s.name === 'police_color_strobe_e')).toMatchObject({ value: 2, builds: 2 });
    expect(strobes.find((s) => s.name === 'lightning_storm_e')).toMatchObject({ value: 3, builds: 3 });
    const modes = c.facts!.channelModes!;
    expect(modes).toHaveLength(13);
    expect(modes.map((m) => m.value)).toEqual(modes.map((_, i) => i));
    expect(modes.find((m) => m.name === 'CM_AUXRED')).toMatchObject({ builds: 2 });
    expect(modes.find((m) => m.name === 'CM_BLEND')).toMatchObject({ builds: 1 });
    expect(modes.find((m) => m.name === 'CM_MAIN')).toMatchObject({ builds: 1 });
  });

  it('sizes elementsFrom fields by the combined facts', () => {
    expect(field('strobe_channels')!.count).toBe(c.facts!.strobeModes!.length);
    expect(field('channel_mode_args')!.count).toBe(13);
  });

  it('takes the most common default by meaning, not by number', () => {
    // raw numbers 2, 3, 1 all differ; by meaning lightning storm wins 2 to 1
    expect(setting('strobe_type').value).toMatchObject({ kind: 'choice', key: 'lightning_storm' });
  });

  it('maps elementsFrom defaults by key', () => {
    const blend = c.facts!.channelModes!.find((m) => m.name === 'CM_BLEND')!.value;
    const fetArgs = valuesOf(fet, defaultsOf(fet))[fet.fields.findIndex((f) => f.name === 'channel_mode_args')];
    expect(setting('channel_mode_args', blend).raw).toBe(fetArgs[3]);
    expect(setting('channel_mode_args', blend).info.label).toBe('Tint, blend');
  });

  it('works with describe and rangeOf', () => {
    expect(valueText(setting('ramp_ceils').value)).toMatch(/^level \d+ of 150$/);
    expect(rangeOf(c, field('strobe_type')!, 0)).toMatchObject({ kind: 'choices' });
    expect(rangeOf(c, field('strobe_channels')!, 0)).toMatchObject({ kind: 'choices', options: expect.arrayContaining([expect.objectContaining({ key: 'cm_main' })]) });
    expect(describeValues(c, values).every((s) => s.value.kind !== 'raw' || !s.info.known)).toBe(true);
  });
});
