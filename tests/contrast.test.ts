/**
 * Enforces the appearance spec on the stylesheet itself:
 * - every colour is a role token defined between the tokens:start / tokens:end markers,
 * - the light-dark() pairs meet the contrast floors in both themes,
 * - the fallback block for browsers without light-dark() repeats the light values.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The page's stylesheet and the widget's shadow stylesheet (add-embeddable-widget 3.4). */
const SHEETS = ['src/ui/styles.css', 'src/widget/widget.css'];

type Theme = 'light' | 'dark';

function parseTokens(block: string): Record<string, { light: string; dark: string }> {
  const out: Record<string, { light: string; dark: string }> = {};
  for (const m of block.matchAll(/(--[a-z0-9-]+):\s*light-dark\(\s*(#[0-9a-f]{6})\s*,\s*(#[0-9a-f]{6})\s*\)/gi)) {
    out[m[1]] = { light: m[2].toLowerCase(), dark: m[3].toLowerCase() };
  }
  return out;
}

function parseFallback(block: string): Record<string, string> {
  const at = block.indexOf('@supports not');
  const out: Record<string, string> = {};
  for (const m of block.slice(at).matchAll(/(--[a-z0-9-]+):\s*(#[0-9a-f]{6})\s*;/gi)) out[m[1]] = m[2].toLowerCase();
  return out;
}

function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const TEXT = 4.5;
const MARK = 3;

/** [foreground, background, floor, what] */
const PAIRS: [string, string, number, string][] = [
  ['--housing-ink', '--housing', TEXT, 'text on housing'],
  ['--housing-ink', '--panel', TEXT, 'text on panel'],
  ['--housing-muted', '--housing', TEXT, 'secondary text on housing'],
  ['--housing-muted', '--panel', TEXT, 'secondary text on panel'],
  ['--housing', '--housing-ink', TEXT, 'selected theme position'],
  ['--accent-ink', '--accent', TEXT, 'primary key label'],
  ['--accent', '--housing', MARK, 'focus ring / primary key on housing'],
  ['--accent', '--panel', MARK, 'focus ring / primary key on panel'],
  ['--display-ink', '--display-bg', TEXT, 'display text'],
  ['--display-muted', '--display-bg', TEXT, 'display labels'],
  ['--lamp-ok', '--bezel', MARK, 'ok lamp in bezel'],
  ['--lamp-active', '--bezel', MARK, 'active lamp in bezel'],
  ['--lamp-fault', '--bezel', MARK, 'fault lamp in bezel'],
  ['--lamp-active', '--display-bg', MARK, 'blink dots and progress fill'],
  ['--ok-ink', '--housing', TEXT, 'ok text on housing'],
  ['--ok-ink', '--panel', TEXT, 'ok text on panel'],
  ['--fault-ink', '--housing', TEXT, 'fault text on housing'],
  ['--fault-ink', '--panel', TEXT, 'fault text on panel'],
  ['--lamp-ok', '--panel', MARK, 'verified result frame'],
  ['--lamp-fault', '--panel', MARK, 'fault frame / destructive key border'],
  ['--housing-ink', '--panel', MARK, 'key border'],
  // quiet-explanations D4: the caution frame's line; its word and text stay in housing ink
  ['--caution-line', '--housing', MARK, 'caution frame on housing'],
  ['--caution-line', '--panel', MARK, 'caution frame on panel'],
];

describe.each(SHEETS)('appearance tokens of %s', (file) => {
  const CSS = readFileSync(join(__dirname, '..', file), 'utf8');
  const START = CSS.indexOf('/* tokens:start */');
  const END = CSS.indexOf('/* tokens:end */');
  const TOKEN_BLOCK = CSS.slice(START, END);
  const tokens = parseTokens(TOKEN_BLOCK);

  it('has a delimited token block', () => {
    expect(START).toBeGreaterThan(-1);
    expect(END).toBeGreaterThan(START);
    expect(Object.keys(tokens).length).toBeGreaterThanOrEqual(15);
  });

  it('uses no colour literal outside the token block', () => {
    const outside = CSS.slice(0, START) + CSS.slice(END);
    const code = outside.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(code.match(/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(|\boklch\(/gi) ?? []).toEqual([]);
  });

  it('fallback block repeats every light value', () => {
    const fb = parseFallback(TOKEN_BLOCK);
    for (const [name, v] of Object.entries(tokens)) expect(fb[name], name).toBe(v.light);
  });

  for (const theme of ['light', 'dark'] as Theme[]) {
    it.each(PAIRS)(`${theme}: %s on %s ≥ %d (%s)`, (fg, bg, floor) => {
      expect(tokens[fg], fg).toBeDefined();
      expect(tokens[bg], bg).toBeDefined();
      expect(contrast(tokens[fg][theme], tokens[bg][theme])).toBeGreaterThanOrEqual(floor);
    });
  }

  // aux-led-editor 3.2 (appearance "Black lamp stays visible"): only the page draws the aux editor
  if (file === 'src/ui/styles.css') {
    for (const theme of ['light', 'dark'] as Theme[]) {
      it.each([['--housing'], ['--panel']])(`${theme}: aux lamp bezel on %s ≥ 3 (a black lamp stays visible)`, (bg) => {
        expect(tokens['--led-bezel'], '--led-bezel').toBeDefined();
        expect(contrast(tokens['--led-bezel'][theme], tokens[bg][theme])).toBeGreaterThanOrEqual(MARK);
      });
    }
  }

  it('display stays the darkest surface in both themes', () => {
    for (const theme of ['light', 'dark'] as Theme[]) {
      const d = luminance(tokens['--display-bg'][theme]);
      for (const s of ['--housing', '--panel']) expect(d, `${theme} ${s}`).toBeLessThan(luminance(tokens[s][theme]));
    }
  });
});
