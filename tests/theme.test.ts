import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { applyTheme, colorSchemeFor, parseTheme, readTheme, THEME_KEY, THEMES, writeTheme, type ThemeChoice } from '../src/ui/theme';

function memoryStore(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k: string) => (k in data ? data[k] : null),
    setItem: (k: string, v: string) => { data[k] = v; },
  };
}

const throwing = {
  getItem: () => { throw new Error('SecurityError'); },
  setItem: () => { throw new Error('QuotaExceededError'); },
};

describe('theme choice', () => {
  it('round-trips each option through storage', () => {
    for (const t of THEMES) {
      const s = memoryStore();
      expect(writeTheme(t, s)).toBe(true);
      expect(s.data[THEME_KEY]).toBe(t);
      expect(readTheme(s)).toBe(t);
    }
  });

  it('defaults to system when nothing or garbage is stored', () => {
    expect(readTheme(memoryStore())).toBe('system');
    expect(readTheme(memoryStore({ [THEME_KEY]: 'sepia' }))).toBe('system');
    expect(parseTheme(undefined)).toBe('system');
    expect(readTheme(null)).toBe('system');
  });

  it('falls back to system without throwing when storage throws', () => {
    expect(readTheme(throwing)).toBe('system');
    expect(writeTheme('dark', throwing)).toBe(false);
  });

  it('maps each option to a color-scheme value', () => {
    expect(colorSchemeFor('system')).toBe('light dark');
    expect(colorSchemeFor('light')).toBe('light');
    expect(colorSchemeFor('dark')).toBe('dark');
    const root = { style: { colorScheme: '' } };
    applyTheme('dark', root);
    expect(root.style.colorScheme).toBe('dark');
  });
});

describe('inline head script', () => {
  for (const page of ['index.html', 'hardware.html']) {
    const src = readFileSync(join(__dirname, '..', page), 'utf8');
    const head = src.slice(0, src.indexOf('</head>'));
    const inline = [...head.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);

    it(`${page} has one inline theme script before the stylesheet`, () => {
      expect(inline).toHaveLength(1);
      expect(inline[0]).toContain(THEME_KEY);
    });

    const cases: (ThemeChoice | 'junk' | null)[] = ['system', 'light', 'dark', 'junk', null];
    it.each(cases)(`${page} agrees with applyTheme for stored %s`, (stored) => {
      const root = { style: { colorScheme: '' } };
      const store = memoryStore(stored === null ? {} : { [THEME_KEY]: stored });
      runInNewContext(inline[0], { localStorage: store, document: { documentElement: root } });
      const expected = { style: { colorScheme: '' } };
      applyTheme(readTheme(store), expected);
      expect(root.style.colorScheme).toBe(expected.style.colorScheme);
    });

    it(`${page} script survives blocked storage`, () => {
      const root = { style: { colorScheme: '' } };
      expect(() => runInNewContext(inline[0], { localStorage: throwing, document: { documentElement: root } })).not.toThrow();
    });
  }
});
