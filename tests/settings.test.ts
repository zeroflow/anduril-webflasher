import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EepromLayout } from '../src/lib/manifest';
import { decode, defaultsOf, diff, encode, planWrite, verify, type Values } from '../src/lib/settings';
import { validate } from '../src/lib/settings-model';

const layout = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'public', 'releases', 'r2026-10-26', 'layouts', 'hank-lume-x1.json'), 'utf8')) as EepromLayout;
const field = (name: string) => layout.fields.find((f) => f.name === name)!;
const fi = (name: string) => layout.fields.findIndex((f) => f.name === name);
const PAGE = 32;

/** A 256-byte EEPROM holding marker + struct (defaults with tweaks). */
function savedEeprom(tweak?: (s: Uint8Array) => void): Uint8Array {
  const e = new Uint8Array(256).fill(0xff);
  const s = defaultsOf(layout);
  tweak?.(s);
  e[0] = 0xa5;
  e.set(s, 1);
  return e;
}
const blank = () => new Uint8Array(256).fill(0xff);
const clone = (v: Values) => v.map((x) => [...x]);

describe('the real hank-lume-x1 layout', () => {
  it('has the spike offsets', () => {
    expect(layout.size).toBe(65);
    expect(field('ramp_ceils')).toEqual({ name: 'ramp_ceils', offset: 5, type: 'u8', count: 3 });
    expect(field('channel_modes_enabled')).toMatchObject({ offset: 17, type: 'u16' });
    expect(field('therm_cal_offset')).toMatchObject({ offset: 54, type: 'i8' });
  });
});

describe('decode', () => {
  it('reads saved values after the marker', () => {
    const d = decode(layout, savedEeprom((s) => { s[5] = 0x82; s[17] = 0x34; s[18] = 0x12; s[54] = 0xfe; }));
    expect(d.saved).toBe(true);
    expect(d.values[fi('ramp_ceils')][0]).toBe(130);
    expect(d.values[fi('channel_modes_enabled')][0]).toBe(0x1234);
    expect(d.values[fi('therm_cal_offset')][0]).toBe(-2);
  });
  it('uses the defaults without the marker', () => {
    const d = decode(layout, blank());
    expect(d.saved).toBe(false);
    expect(encode(layout, d.values)).toEqual(defaultsOf(layout));
  });
});

describe('validate by range (add-settings-semantics 3.3)', () => {
  const ok = (name: string, input: string, current?: number, index = 0) => validate(layout, field(name), index, input, current);
  it('checks levels against the ramp size and states the range', () => {
    expect(ok('ramp_ceils', '120')).toEqual({ value: 120 });
    expect(ok('ramp_ceils', ' 7 ')).toEqual({ value: 7 });
    expect(ok('ramp_ceils', '160')).toEqual({ error: '1 to 150' });
    expect(ok('ramp_ceils', '0')).toEqual({ error: '1 to 150' });
    expect(ok('ramp_ceils', '1.5')).toEqual({ error: '1 to 150' });
    expect(ok('ramp_ceils', '')).toEqual({ error: '1 to 150' });
    expect(ok('manual_memory', '0')).toEqual({ value: 0 });
    expect(ok('manual_memory', '151')).toEqual({ error: '1 to 150, or 0 = off (last level)' });
  });
  it('checks choices, units and packed fields', () => {
    expect(ok('therm_ceil', '71')).toEqual({ error: '30 to 70' });
    expect(ok('therm_cal_offset', '-128')).toEqual({ value: -128 });
    expect(ok('therm_cal_offset', '-129')).toHaveProperty('error');
    expect(ok('strobe_type', '5')).toEqual({ value: 5 });
    expect(ok('strobe_type', '6')).toHaveProperty('error');
    expect(ok('auxrgb_off_mode', '15')).toHaveProperty('error');
    expect(ok('auxrgb_off_mode', '31', 15)).toEqual({ value: 31 }); // pattern changed, unnamed colour kept
    expect(ok('channel_modes_enabled', '511')).toEqual({ value: 511 });
    expect(ok('channel_modes_enabled', '65535')).toHaveProperty('error');
  });
  it('accepts the value already on the light, even outside the range', () => {
    expect(ok('therm_ceil', '90', 90)).toEqual({ value: 90 });
    expect(ok('therm_ceil', '91', 90)).toHaveProperty('error');
  });
  it('checks fields without meaning against their type', () => {
    const raw = { name: 'fancy_new_setting', offset: layout.size, type: 'u8' as const, count: 1 };
    const l: EepromLayout = { ...layout, fields: [...layout.fields, raw] };
    expect(validate(l, raw, 0, '255')).toEqual({ value: 255 });
    expect(validate(l, raw, 0, '300')).toEqual({ error: '0 to 255' });
  });
});

describe('diff', () => {
  it('lists changed elements with labels', () => {
    const before = decode(layout, savedEeprom()).values;
    const edited = clone(before);
    edited[fi('ramp_ceils')][0] = 120;
    edited[fi('ramp_style')][0] = 1;
    expect(diff(layout, before, edited).map((c) => `${c.label}: ${c.old} → ${c.new}`)).toEqual([
      `ramp_style: ${before[fi('ramp_style')][0]} → 1`,
      `ramp_ceils[0]: ${before[fi('ramp_ceils')][0]} → 120`,
    ]);
  });
});

describe('planWrite', () => {
  it('refuses the combined layout of a release (add-favourite-settings 1.3)', () => {
    const e = savedEeprom();
    const edited = clone(decode(layout, e).values);
    edited[fi('ramp_ceils')][0] = 120;
    expect(() => planWrite({ ...layout, combined: true }, e, edited, PAGE)).toThrow(/combined settings layout is never written/);
  });
  it('writes one byte for one changed u8', () => {
    const e = savedEeprom();
    const edited = clone(decode(layout, e).values);
    edited[fi('ramp_ceils')][0] = 120;
    const p = planWrite(layout, e, edited, PAGE);
    expect(p.steps).toEqual([{ offset: 1 + 5, bytes: Uint8Array.of(120) }]);
    expect(p.image[0]).toBe(0xa5);
    expect(p.image[1 + 5]).toBe(120);
  });
  it('writes both bytes of a u16 when both change, little-endian', () => {
    const e = savedEeprom();
    const edited = clone(decode(layout, e).values);
    edited[fi('channel_modes_enabled')][0] = 0x0302;
    const p = planWrite(layout, e, edited, PAGE);
    expect(p.steps).toEqual([{ offset: 18, bytes: Uint8Array.of(0x02, 0x03) }]);
  });
  it('splits a run at the EEPROM page boundary', () => {
    // offsets 31 and 32 are struct bytes 30 and 31 (manual_memory_channel_args[0..1])
    const e = savedEeprom();
    const edited = clone(decode(layout, e).values);
    const args = fi('manual_memory_channel_args');
    expect(layout.fields[args].offset).toBe(30);
    edited[args][0] = 7;
    edited[args][1] = 8;
    expect(planWrite(layout, e, edited, PAGE).steps).toEqual([
      { offset: 31, bytes: Uint8Array.of(7) },
      { offset: 32, bytes: Uint8Array.of(8) },
    ]);
  });
  it('writes the whole struct and then the marker on a light without the marker', () => {
    const e = blank();
    const edited = clone(decode(layout, e).values);
    edited[fi('ramp_ceils')][0] = 120;
    const p = planWrite(layout, e, edited, PAGE);
    const last = p.steps[p.steps.length - 1];
    expect(last).toEqual({ offset: 0, bytes: Uint8Array.of(0xa5) });
    const body = new Uint8Array(65);
    for (const s of p.steps.slice(0, -1)) body.set(s.bytes, s.offset - 1);
    const want = defaultsOf(layout);
    want[5] = 120;
    expect(body).toEqual(want);
    expect(p.steps.slice(0, -1).map((s) => s.offset)).toEqual([1, 32, 64]);
  });
  it('has nothing to write without changes', () => {
    const e = savedEeprom();
    expect(planWrite(layout, e, decode(layout, e).values, PAGE).steps).toEqual([]);
    expect(planWrite(layout, blank(), decode(layout, blank()).values, PAGE).steps).toEqual([]);
  });
});

describe('verify', () => {
  it('passes on an equal read-back and names the first differing field', () => {
    const e = savedEeprom();
    const edited = clone(decode(layout, e).values);
    edited[fi('ramp_ceils')][1] = 99;
    const p = planWrite(layout, e, edited, PAGE);
    const good = e.slice();
    for (const s of p.steps) good.set(s.bytes, s.offset);
    expect(verify(layout, p.image, good)).toBeNull();
    expect(verify(layout, p.image, e)).toBe('ramp_ceils[1]');
    const noMarker = good.slice();
    noMarker[0] = 0xff;
    expect(verify(layout, p.image, noMarker)).toBe('marker');
    const u16 = good.slice();
    u16[1 + 18] ^= 1;
    expect(verify(layout, p.image, u16)).toBe('channel_modes_enabled');
  });
});
