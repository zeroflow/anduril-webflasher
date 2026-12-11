import { describe as group, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EepromLayout } from '../src/lib/manifest';
import { defaultsOf, valuesOf, type Values } from '../src/lib/settings';
import { describe, describeChange, rangeOf, toRaw, valueText, type Setting } from '../src/lib/settings-model';
import { ingestedLayouts } from './helpers';

const load = (name: string, tag = 'r2026-10-26') =>
  JSON.parse(readFileSync(join(import.meta.dirname, '..', 'public', 'releases', tag, 'layouts', `${name}.json`), 'utf8')) as EepromLayout;
const e01 = load('fireflies-e01');
const fet = load('hank-emisar-2ch-fet');
const d4v2 = load('hank-emisar-d4v2');

/** The build's defaults with one field element set to `n`. */
function withValue(layout: EepromLayout, name: string, index: number, n: number): Values {
  const v = valuesOf(layout, defaultsOf(layout));
  v[layout.fields.findIndex((f) => f.name === name)][index] = n;
  return v;
}
function setting(layout: EepromLayout, name: string, index: number, n: number): Setting {
  return describe(layout, withValue(layout, name, index, n)).find((s) => s.field.name === name && s.index === index)!;
}
const text = (layout: EepromLayout, name: string, index: number, n: number) => valueText(setting(layout, name, index, n).value);

group('describe (3.1)', () => {
  it('shows a ceiling as a level of the ramp size', () => {
    const s = setting(d4v2, 'ramp_ceils', 0, 130);
    expect(s.value).toEqual({ kind: 'level', level: 130, of: 150 });
    expect(s.info).toMatchObject({ name: 'ramp_ceils[0]', label: 'Ceiling, smooth ramp', group: 'ramp', known: true });
    expect(valueText(s.value)).toBe('level 130 of 150');
  });

  it('names strobe_type by the build, whose order differs', () => {
    expect(setting(e01, 'strobe_type', 0, 2).value).toMatchObject({ kind: 'choice', key: 'lightning_storm' });
    expect(setting(fet, 'strobe_type', 0, 3).value).toMatchObject({ kind: 'choice', key: 'lightning_storm' });
    expect(text(fet, 'strobe_type', 0, 2)).toBe('police colour strobe');
    expect(text(e01, 'strobe_type', 0, 3)).toBe('candle');
  });

  it('splits packed aux bytes into pattern and colour', () => {
    expect(setting(d4v2, 'auxrgb_off_mode', 0, 16).value).toMatchObject({ hi: { key: 'aux_low' }, lo: { key: 'aux_rgb_red' } });
    expect(text(d4v2, 'auxrgb_off_mode', 0, 16)).toBe('low, red');
    expect(setting(d4v2, 'auxrgb_off_mode', 0, 15).value).toMatchObject({ hi: { key: 'aux_off' }, lo: { unnamed: 15 } });
    expect(text(d4v2, 'auxrgb_off_mode', 0, 15)).toBe('off');
    expect(text(d4v2, 'auxrgb_off_mode', 0, 0x1f)).toBe('low, 15 (not named by this build)');
    expect(text(d4v2, 'auxrgb_lockout_mode', 0, 57)).toBe('blinking, voltage');
  });

  it('shows channel_modes_enabled as the build’s channel modes', () => {
    const s = setting(fet, 'channel_modes_enabled', 0, 0b1001);
    expect(s.value).toEqual({ kind: 'modes', on: [{ key: 'cm_ch1', label: 'channel 1' }, { key: 'cm_blend', label: 'blend' }], otherBits: 0 });
    expect(valueText(s.value)).toBe('channel 1, blend');
    expect(text(fet, 'channel_modes_enabled', 0, 0b1001 | (1 << 14))).toBe('channel 1, blend, other bits 0x4000');
  });

  it('shows tactical slots as levels, strobes or the last strobe', () => {
    expect(setting(fet, 'tactical_levels', 2, 152).value).toEqual({ kind: 'strobe', key: 'tactical_strobe', label: 'tactical strobe' });
    expect(setting(fet, 'tactical_levels', 2, 153).value).toMatchObject({ key: 'police_color_strobe' });
    expect(setting(fet, 'tactical_levels', 0, 0).value).toEqual({ kind: 'lastStrobe' });
    expect(text(fet, 'tactical_levels', 0, 140)).toBe('level 140 of 150');
    expect(setting(fet, 'tactical_levels', 0, 200).value).toEqual({ kind: 'unnamed', n: 200 });
  });

  it('shows numbers with units and special values', () => {
    expect(text(d4v2, 'therm_ceil', 0, 45)).toBe('45 °C');
    expect(text(d4v2, 'voltage_correction', 0, 20)).toBe('+0.00 V');
    expect(text(d4v2, 'voltage_correction', 0, 13)).toBe('-0.07 V');
    expect(text(d4v2, 'autolock_time', 0, 0)).toBe('off');
    expect(text(d4v2, 'manual_memory', 0, 0)).toBe('off (last level)');
    expect(text(d4v2, 'aux_high_ramp_level', 0, 24)).toBe('above level 24 of 150');
    expect(text(d4v2, 'ramp_style', 0, 1)).toBe('stepped');
    expect(text(d4v2, 'ramp_style', 0, 7)).toBe('7 (not named by this build)');
  });

  it('labels array elements from build facts', () => {
    const s = setting(fet, 'strobe_channels', 3, 1);
    expect(s.info.label).toBe('Channel, lightning storm');
    expect(valueText(s.value)).toBe('channel 2');
    expect(setting(fet, 'channel_mode_args', 3, 128).info.label).toBe('Tint, blend');
  });
});

group('rangeOf', () => {
  const f = (l: EepromLayout, n: string) => l.fields.find((x) => x.name === n)!;
  it('takes levels from the ramp size and raw fields from the type', () => {
    expect(rangeOf(d4v2, f(d4v2, 'ramp_ceils'), 0)).toEqual({ kind: 'numeric', lo: 1, hi: 150, specials: [] });
    expect(rangeOf(fet, f(fet, 'strobe_type'), 0)).toMatchObject({ kind: 'choices', options: { length: 6 } });
    expect(rangeOf(e01, f(e01, 'strobe_type'), 0)).toMatchObject({ kind: 'choices', options: { length: 5 } });
  });
});

group('round trip and fallback (3.2)', () => {
  const layouts = ingestedLayouts();
  const roundTrip = (l: EepromLayout, values: Values) => {
    const back = describe(l, values).map((s) => toRaw(l, s));
    return back;
  };
  const flat = (v: Values) => v.flat();

  it('reproduces the defaults of every ingested layout', () => {
    for (const { entry, layout } of layouts) {
      const v = valuesOf(layout, defaultsOf(layout));
      expect(roundTrip(layout, v), entry).toEqual(flat(v));
    }
  });

  it('reproduces values the build does not name', () => {
    for (const { entry, layout } of layouts) {
      const v = valuesOf(layout, defaultsOf(layout));
      layout.fields.forEach((f, fi) => {
        for (let i = 0; i < f.count; i++) {
          // unnamed nibbles, bits and choices, out-of-range levels: 0xEF / 0xBEEF / -77
          v[fi][i] = f.type === 'u16' ? 0xbeef : f.type === 'i8' ? -77 : 0xef;
        }
      });
      expect(roundTrip(layout, v), entry).toEqual(flat(v));
    }
  });

  it('describes fields without meaning and schema 1 layouts as raw within the type range', () => {
    const extra: EepromLayout = {
      ...d4v2, size: d4v2.size + 1, defaults: `${d4v2.defaults}07`,
      fields: [...d4v2.fields, { name: 'fancy_new_setting', offset: d4v2.size, type: 'u8', count: 1 }],
    };
    const s = describe(extra, valuesOf(extra, defaultsOf(extra))).find((x) => x.field.name === 'fancy_new_setting')!;
    expect(s.info).toMatchObject({ known: false, label: 'fancy_new_setting', group: 'other' });
    expect(s.value).toEqual({ kind: 'raw', n: 7 });
    expect(rangeOf(extra, s.field, 0)).toEqual({ kind: 'numeric', lo: 0, hi: 255, specials: [] });

    const { facts: _facts, ...rest } = d4v2;
    const v1: EepromLayout = { ...rest, schema: 1 };
    const all = describe(v1, valuesOf(v1, defaultsOf(v1)));
    expect(all.every((x) => x.value.kind === 'raw' && !x.info.known)).toBe(true);
    const therm = v1.fields.find((x) => x.name === 'therm_cal_offset')!;
    expect(rangeOf(v1, therm, 0)).toEqual({ kind: 'numeric', lo: -128, hi: 127, specials: [] });
  });

  it('refuses to encode a named value the target build lacks', () => {
    const police = setting(fet, 'strobe_type', 0, 2);
    expect(() => toRaw(e01, police)).toThrow(/no police_color_strobe/);
    expect(toRaw(e01, setting(fet, 'strobe_type', 0, 3))).toBe(2); // lightning storm, other build order
  });
});

group('describeChange', () => {
  it('lists a change by meaning', () => {
    const f = d4v2.fields.find((x) => x.name === 'auxrgb_off_mode')!;
    expect(describeChange(d4v2, { field: f, index: 0, label: 'auxrgb_off_mode', old: 16, new: 15 }))
      .toEqual({ label: 'Aux LEDs while off', name: 'auxrgb_off_mode', from: 'low, red', to: 'off' });
    const c = d4v2.fields.find((x) => x.name === 'ramp_ceils')!;
    expect(describeChange(d4v2, { field: c, index: 0, label: 'ramp_ceils[0]', old: 130, new: 120 }))
      .toMatchObject({ name: 'ramp_ceils[0]', from: 'level 130', to: 'level 120' });
  });
});
