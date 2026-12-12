import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkImage } from '../src/lib/image-check';
import { toIntelHex } from '../src/lib/ihex';
import { defaultsOf, valuesOf } from '../src/lib/settings';
import type { EepromLayout } from '../src/lib/manifest';

const layout = JSON.parse(readFileSync(join(__dirname, '..', 'public/releases/r2026-10-26/layouts/hank-lume-x1.json'), 'utf8')) as EepromLayout;
const ceil = layout.fields.find((f) => f.name === 'ramp_ceils')!;

/** A whole 256-byte EEPROM with the marker and the build's defaults. */
function eeprom(tweak?: (e: Uint8Array) => void): Uint8Array {
  const e = new Uint8Array(256).fill(0xff);
  e[layout.eepStart] = layout.marker;
  e.set(defaultsOf(layout), layout.eepStart + 1);
  tweak?.(e);
  return e;
}

describe('checkImage (add-embeddable-widget 1.4)', () => {
  it('accepts a valid image as bytes and as Intel HEX', () => {
    const e = eeprom();
    const r = checkImage(layout, e);
    expect(r).toEqual({ ok: true, values: valuesOf(layout, defaultsOf(layout)) });
    expect(checkImage(layout, toIntelHex(e, 0))).toEqual(r);
  });

  it('refuses a short image', () => {
    const r = checkImage(layout, eeprom().slice(0, layout.size));
    expect(r).toEqual({ ok: false, problems: [`the image has ${layout.size} bytes; the settings block of this build needs ${layout.size + 1}`] });
  });

  it('refuses an image without the marker', () => {
    const r = checkImage(layout, eeprom((e) => { e[0] = 0xff; }));
    expect(r.ok).toBe(false);
    expect(!r.ok && r.problems).toEqual(['no settings marker: EEPROM address 0 holds 0xFF, not 0xA5']);
  });

  it('names a field holding a value out of range', () => {
    const r = checkImage(layout, eeprom((e) => { e[1 + ceil.offset] = 0; }));
    expect(!r.ok && r.problems).toEqual([expect.stringMatching(/^ramp_ceils\[0\] = 0 is out of range \(1 to 150/)]);
  });

  it('accepts a value out of range when the light holds it already', () => {
    const bad = eeprom((e) => { e[1 + ceil.offset] = 0; });
    const current = valuesOf(layout, bad.subarray(1, 1 + layout.size));
    expect(checkImage(layout, bad, current).ok).toBe(true);
  });

  it('ignores bytes after the settings block', () => {
    expect(checkImage(layout, eeprom((e) => e.fill(0x12, layout.size + 1))).ok).toBe(true);
    expect(checkImage(layout, eeprom().slice(0, layout.size + 1)).ok).toBe(true);
  });

  it('refuses broken Intel HEX and HEX not at address 0', () => {
    expect(checkImage(layout, ':nonsense')).toMatchObject({ ok: false, problems: [expect.stringMatching(/^not a usable image/)] });
    expect(checkImage(layout, toIntelHex(eeprom(), 0x10))).toMatchObject({ ok: false, problems: [expect.stringMatching(/address 16, not 0/)] });
  });
});
