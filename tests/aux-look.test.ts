import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { AUX1_BLINK, AUX_COLOURS, RGB_FRAMES, auxColour, auxFrames, isBreathing } from '../src/lib/aux-look';
import type { EepromLayout } from '../src/lib/manifest';
import { ingestedLayouts } from './helpers';

describe('aux look (aux-led-editor 1.1)', () => {
  it('knows nothing of unknown names', () => {
    expect(auxColour('aux_rgb_magenta_e')).toBeUndefined();
    expect(auxColour('toString')).toBeUndefined();
    expect(auxFrames('aux_sparkle_e', 'rgb')).toBeUndefined();
    expect(auxFrames('aux_aw2016_breathing_e', 'rgb')).toBeUndefined();
    expect(auxFrames('constructor', 'aux1')).toBeUndefined();
  });

  it('draws blinking as 19 frames: high on 1, low on 2, 10 and 19', () => {
    const f = auxFrames('aux_blinking_e', 'rgb')!;
    expect(f).toHaveLength(19);
    expect(f[0]).toBe(2);
    const low = f.flatMap((x, i) => (x === 1 ? [i + 1] : []));
    expect(low).toEqual([2, 10, 19]);
    expect(f.filter((x) => x === 0)).toHaveLength(15);
  });

  it('plays the single-colour sequence for every blinking pattern of aux1', () => {
    expect(AUX1_BLINK.join(' ')).toBe('0 1 2 1 0 0 0 0 0 0 1 0 0 0 0 0');
    for (const n of ['aux_blinking_e', 'aux_blinking_2_e', 'aux_blinking_3_e']) expect(auxFrames(n, 'aux1')).toEqual(AUX1_BLINK);
    expect(auxFrames('aux_low_e', 'aux1')).toEqual([1]);
  });

  it('hides voltage again and fills the others', () => {
    expect(auxColour('aux_rgb_voltage_again_e')).toEqual({ hidden: true });
    expect(auxColour('aux_rgb_black_e')).toEqual({ fill: 'var(--led-black)' });
    expect(auxColour('aux_rgb_disco_e')).toMatchObject({ fill: expect.stringContaining('conic-gradient') });
    expect(auxColour('aux_rgb_voltage_e')).toMatchObject({ fill: expect.stringContaining('linear-gradient') });
  });
});

// ---- drift against the Anduril source (1.2) ----

const ANDURIL = join(import.meta.dirname, '..', '..', 'anduril', 'ui', 'anduril');
const H = join(ANDURIL, 'aux-leds.h');
const C = join(ANDURIL, 'aux-leds.c');
const haveSource = existsSync(H) && existsSync(C);

const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
const numbers = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean).map(Number);

describe.skipIf(!haveSource)('aux look against ../anduril (aux-led-editor 1.2)', () => {
  const h = haveSource ? noComments(readFileSync(H, 'utf8')) : '';
  const c = haveSource ? noComments(readFileSync(C, 'utf8')) : '';

  it('has the animations of aux_animations[] for the blinking patterns in enum order', () => {
    const data = numbers(/aux_animations\[\]\s*=\s*\{([\s\S]*?)\};/.exec(h)![1]);
    const rows: number[][] = [];
    for (let i = 0; i < data.length; i += data[i] + 1) rows.push(data.slice(i + 1, i + 1 + data[i]));
    const modes = /typedef enum \{([\s\S]*?)\}\s*aux_modes_t;/.exec(h)![1];
    const blinking = [...modes.matchAll(/\b(aux_blinking\w*_e)\b/g)].map((m) => m[1]);
    expect(blinking).toHaveLength(rows.length);
    expect(Object.fromEntries(blinking.map((n) => [n, RGB_FRAMES[n]]))).toEqual(Object.fromEntries(blinking.map((n, i) => [n, rows[i]])));
  });

  it('knows every colour of aux_rgb_colors_t', () => {
    const colours = /typedef enum \{([\s\S]*?)\}\s*aux_rgb_colors_t;/.exec(h)![1];
    const names = [...colours.matchAll(/\b(aux_rgb_\w+_e)\b/g)].map((m) => m[1]).filter((n) => n !== 'aux_rgb_num_colors_e');
    expect(names.length).toBeGreaterThan(0);
    expect(names.filter((n) => !AUX_COLOURS[n])).toEqual([]);
  });

  it('has the single-colour seq[]', () => {
    expect(numbers(/seq\[\]\s*=\s*\{([\s\S]*?)\};/.exec(c)![1])).toEqual(AUX1_BLINK);
  });
});

// ---- names of the releases (1.3) ----

describe('aux names of the releases (aux-led-editor 1.3)', () => {
  const RELEASES = join(import.meta.dirname, '..', 'public', 'releases');
  const combined = readdirSync(RELEASES).flatMap((tag) => {
    const f = join(RELEASES, tag, 'settings-combined.json');
    return existsSync(f) ? [{ entry: `${tag}/settings-combined`, layout: JSON.parse(readFileSync(f, 'utf8')) as EepromLayout }] : [];
  });

  it('draws or knowingly skips every aux name of every layout', () => {
    expect(combined.length).toBeGreaterThan(0);
    const offending: string[] = [];
    for (const { entry, layout } of [...combined, ...ingestedLayouts()]) {
      for (const p of layout.facts?.auxPatterns ?? []) if (!auxFrames(p.name, 'rgb') && !isBreathing(p.name)) offending.push(`${entry}: pattern ${p.name}`);
      for (const k of layout.facts?.auxColours ?? []) if (!auxColour(k.name)) offending.push(`${entry}: colour ${k.name}`);
    }
    expect(offending).toEqual([]);
  });
});
