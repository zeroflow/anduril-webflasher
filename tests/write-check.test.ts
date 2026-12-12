import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EepromLayout } from '../src/lib/manifest';
import { defaultsOf } from '../src/lib/settings';
import { writeCheck, writeCheckText } from '../src/lib/write-check';

const base = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'public', 'releases', 'r2026-10-26', 'layouts', 'hank-lume-x1.json'), 'utf8')) as EepromLayout;
const layout: EepromLayout = { ...base, evidence: 'defaults' };
const at = (name: string) => layout.eepStart + 1 + layout.fields.find((f) => f.name === name)!.offset;

/** avr32dd20 EEPROM with the build's defaults saved at the layout's start. */
function saved(tweak?: (e: Uint8Array) => void): Uint8Array {
  const e = new Uint8Array(256).fill(0xff);
  e[layout.eepStart] = layout.marker;
  e.set(defaultsOf(layout), layout.eepStart + 1);
  tweak?.(e);
  return e;
}

describe('writeCheck for evidence defaults (add-defaults-match 5.1)', () => {
  it('marker present and every value in range: writable', () => {
    expect(writeCheck(layout, saved())).toEqual({ writable: true });
  });

  it('never saved (all 0xFF): writable with the defaults', () => {
    expect(writeCheck(layout, new Uint8Array(256).fill(0xff))).toEqual({ writable: true });
  });

  it('marker at 0x80 with data: blocked, the settings are not where the layout puts them', () => {
    const e = new Uint8Array(256).fill(0xff);
    e[0x80] = layout.marker;
    e.set(defaultsOf(layout), 0x81);
    const c = writeCheck(layout, e);
    expect(c).toEqual({ writable: false, reason: 'marker' });
    expect(writeCheckText(c as Exclude<typeof c, { writable: true }>)).toMatch(/not where this layout puts them/);
  });

  it('ramp_style 7: blocked, naming ramp_style', () => {
    const c = writeCheck(layout, saved((e) => { e[at('ramp_style')] = 7; }));
    expect(c).toEqual({ writable: false, reason: 'range', fields: ['ramp_style'] });
    expect(writeCheckText(c as Exclude<typeof c, { writable: true }>)).toContain('ramp_style');
  });

  it('fields without meaning only get their type range, so they never block', () => {
    const odd: EepromLayout = { ...layout, fields: layout.fields.map((f) => (f.name === 'ramp_style' ? { ...f, name: 'fancy_new_setting' } : f)) };
    expect(writeCheck(odd, saved((e) => { e[at('ramp_style')] = 0xee; }))).toEqual({ writable: true });
  });

  it('evidence identical is never checked', () => {
    const bad = saved((e) => { e[at('ramp_style')] = 7; });
    expect(writeCheck(base, bad)).toEqual({ writable: true });
    expect(writeCheck({ ...layout, evidence: 'identical' }, bad)).toEqual({ writable: true });
    expect(writeCheck(layout, bad, 'identical')).toEqual({ writable: true });
  });
});
