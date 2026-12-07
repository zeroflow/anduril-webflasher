/**
 * Three-way display scheme: system / light / dark.
 *
 * The stylesheet defines every colour with light-dark(), so switching only sets
 * `color-scheme` on the root element. The inline script in the <head> of every page
 * does the same before first paint; tests/theme.test.ts checks that both agree.
 */
import { html } from './dom';

export const THEMES = ['system', 'light', 'dark'] as const;
export type ThemeChoice = (typeof THEMES)[number];
export const THEME_KEY = 'awf-theme';

type Store = Pick<Storage, 'getItem' | 'setItem'>;
interface Root { style: { colorScheme: string } }

export function parseTheme(v: unknown): ThemeChoice {
  return v === 'light' || v === 'dark' ? v : 'system';
}

/** The value for the root element's `color-scheme`. */
export function colorSchemeFor(t: ThemeChoice): string {
  return t === 'system' ? 'light dark' : t;
}

function defaultStore(): Store | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // access itself can throw when storage is blocked
  }
}

export function readTheme(store: Store | null = defaultStore()): ThemeChoice {
  try {
    return parseTheme(store?.getItem(THEME_KEY));
  } catch {
    return 'system';
  }
}

/** Returns false when the choice could not be stored; the page still switches. */
export function writeTheme(t: ThemeChoice, store: Store | null = defaultStore()): boolean {
  try {
    if (!store) return false;
    store.setItem(THEME_KEY, t);
    return true;
  } catch {
    return false;
  }
}

export function applyTheme(t: ThemeChoice, root: Root = document.documentElement): void {
  root.style.colorScheme = colorSchemeFor(t);
}

/** Renders the three-position selector into `el` and wires it up. */
export function mountThemeControl(el: HTMLElement, store: Store | null = defaultStore()): void {
  const current = readTheme(store);
  el.innerHTML = html`<fieldset class="theme-switch"><legend class="visually-hidden">theme</legend><div class="positions">${THEMES.map((t) =>
    html`<label><input type="radio" name="theme" value="${t}" ${t === current ? 'checked' : ''}><span>${t}</span></label>`)}</div></fieldset>`.html;
  el.addEventListener('change', (ev) => {
    const input = ev.target as HTMLInputElement;
    if (input.name !== 'theme') return;
    const t = parseTheme(input.value);
    writeTheme(t, store);
    applyTheme(t);
  });
  applyTheme(current);
}
