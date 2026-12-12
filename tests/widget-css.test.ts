import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');
const WIDGET = read('src/widget/widget.css');
const PAGE = read('src/ui/styles.css');

const tokenBlock = (css: string) => css.slice(css.indexOf('/* tokens:start */'), css.indexOf('/* tokens:end */'));
const tokens = (css: string) => Object.fromEntries(
  [...tokenBlock(css).matchAll(/(--[a-z0-9-]+):\s*(light-dark\([^)]*\)|#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2].replace(/\s+/g, ' ')]),
);

/** Top-level and nested selectors of a stylesheet (comments removed, at-rule preludes skipped). */
function selectors(css: string): string[] {
  const code = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out: string[] = [];
  for (const m of code.matchAll(/([^{}]+)\{/g)) {
    const prelude = m[1].trim();
    if (prelude.startsWith('@')) continue;
    out.push(...prelude.split(',').map((s) => s.trim()));
  }
  return out;
}

describe('widget stylesheet (add-embeddable-widget 3.4)', () => {
  it('puts no container on :host, which would collapse it in shrink-to-fit parents (review 6.6)', () => {
    const code = WIDGET.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of code.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (m[1].includes(':host')) expect(m[2]).not.toMatch(/container(-type)?\s*:/);
    }
    expect(code).toMatch(/\.root\s*\{[^}]*container-type:\s*inline-size/);
  });

  it('has no global selectors and loads no fonts or imports', () => {
    const global = selectors(WIDGET).filter((s) => /(^|[\s>+~])(:root|html|body)\b/.test(s) || s === '*' || s.startsWith('* '));
    expect(global).toEqual([]);
    expect(WIDGET.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/@font-face|@import/);
  });

  it('sets the tokens on :host only and leaves color-scheme to the host', () => {
    const block = tokenBlock(WIDGET).replace(/\/\*[\s\S]*?\*\//g, '');
    expect(selectors(block).every((s) => s === ':host')).toBe(true);
    expect(WIDGET.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/color-scheme\s*:/);
  });

  it('uses the page\'s colour tokens unchanged', () => {
    // LED colours and the aux lamp bezel are content of the aux editor, which the widget does not draw (aux-led-editor)
    const roles = Object.fromEntries(Object.entries(tokens(PAGE)).filter(([k]) => !k.startsWith('--led-')));
    expect(tokens(WIDGET)).toEqual(roles);
  });

  it('offers accent, background and font custom properties with a system font fallback', () => {
    expect(WIDGET).toMatch(/var\(--anduril-accent,/);
    expect(WIDGET).toMatch(/var\(--anduril-background,/);
    expect(WIDGET).toMatch(/var\(--anduril-font, 'Archivo Variable'[^;]*system-ui/);
  });
});
