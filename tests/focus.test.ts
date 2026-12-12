import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { afterFocusMoved, leftOnSpecial } from '../src/ui/focus';

/** Re-render on leaving a number field that holds a special (setting-segments 4.3). */
describe('leaving a number segment field', () => {
  const g = globalThis as Record<string, unknown>;
  const names = ['document', 'HTMLInputElement'] as const;
  let saved: Record<string, unknown>;
  let doc: Document;
  beforeEach(() => {
    const w = new JSDOM('<!doctype html><body><input type="text" id="f" data-specials="0 255" value="0"><input type="text" id="plain" value="0"></body>').window;
    saved = Object.fromEntries(names.map((n) => [n, g[n]]));
    g.document = w.document;
    g.HTMLInputElement = w.HTMLInputElement;
    doc = w.document;
  });
  afterEach(() => { for (const n of names) g[n] = saved[n]; });

  const field = () => doc.getElementById('f') as HTMLInputElement;

  it('asks for a render only when the text is one of the field\'s specials', () => {
    expect(leftOnSpecial(field())).toBe(true);
    field().value = ' 255 ';
    expect(leftOnSpecial(field())).toBe(true);
    for (const v of ['5', '', 'x', '0.0']) {
      field().value = v;
      expect(leftOnSpecial(field()), v).toBe(false);
    }
    expect(leftOnSpecial(doc.getElementById('plain'))).toBe(false);
  });

  it('ignores the blur of a field a render removed', () => {
    const f = field();
    f.remove();
    expect(leftOnSpecial(f)).toBe(false);
  });

  it('skips the render when the focus is back in the field (no render loop)', async () => {
    let renders = 0;
    field().focus();
    afterFocusMoved(false, () => { renders++; }, 'f');
    await new Promise((r) => setTimeout(r, 5));
    expect(renders).toBe(0);
    field().blur();
    afterFocusMoved(false, () => { renders++; }, 'f');
    await new Promise((r) => setTimeout(r, 5));
    expect(renders).toBe(1);
  });
});
