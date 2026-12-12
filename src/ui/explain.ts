/**
 * Explanations behind `[?]` keys, and the page-wide "explanations" switch (quiet-explanations).
 *
 * Whether an explanation region is visible is decided in CSS from `data-explain` on the root
 * element and the region's `is-open` / `is-closed` class (design D2). The switch is stored like the
 * theme (`theme.ts`) and applied before the first paint by the inline script in index.html's
 * <head>; tests/theme.test.ts checks that both agree. Per-item overrides last for the page view:
 * the views re-render through innerHTML, and `helpKey` / `helpText` read the overrides each time,
 * so what the user opened stays open.
 */
import { html, type Raw } from './dom';

export const EXPLAIN_CHOICES = ['off', 'on'] as const;
export type ExplainChoice = (typeof EXPLAIN_CHOICES)[number];
export const EXPLAIN_KEY = 'awf-explain';

type Store = Pick<Storage, 'getItem' | 'setItem'>;
interface Root { dataset: Record<string, string | undefined> }

export function parseExplain(v: unknown): ExplainChoice {
  return v === 'on' ? 'on' : 'off';
}

function defaultStore(): Store | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // access itself can throw when storage is blocked
  }
}

export function readExplain(store: Store | null = defaultStore()): ExplainChoice {
  try {
    return parseExplain(store?.getItem(EXPLAIN_KEY));
  } catch {
    return 'off';
  }
}

/** Returns false when the choice could not be stored; the page still switches. */
export function writeExplain(c: ExplainChoice, store: Store | null = defaultStore()): boolean {
  try {
    if (!store) return false;
    store.setItem(EXPLAIN_KEY, c);
    return true;
  } catch {
    return false;
  }
}

/** The switch position the views render with; follows the last `applyExplain`. */
let current: ExplainChoice = 'off';

export function explainOn(): boolean {
  return current === 'on';
}

function docRoot(): Root | null {
  return typeof document === 'undefined' ? null : document.documentElement;
}

export function applyExplain(c: ExplainChoice, root: Root | null = docRoot()): void {
  current = c;
  if (root) root.dataset.explain = c;
}

// ---------------------------------------------------------------- per-item state

type Override = 'open' | 'closed';
const overrides = new Map<string, Override>();

/** Forget what was opened or closed one by one (the switch overrides it). */
export function clearOverrides(): void {
  overrides.clear();
}

export function isOpen(key: string): boolean {
  const o = overrides.get(key);
  return o ? o === 'open' : explainOn();
}

/** A stable element id for a help key (keys carry `:`, `[`, `]`). */
export function helpId(key: string): string {
  return 'help-' + key.replace(/[^A-Za-z0-9_-]/g, (c) => `_${c.charCodeAt(0).toString(16)}`);
}

function regionClass(key: string): string {
  const o = overrides.get(key);
  return o === 'open' ? 'explain is-open' : o === 'closed' ? 'explain is-closed' : 'explain';
}

/** Longest explanation that is also shown as the key's tooltip; longer ones only open in place. */
export const TIP_MAX = 160;

/** The tooltip of a key: the explanation as plain text when it is short, else null. */
export function tipOf(text: string | undefined): string | null {
  const t = text?.replace(/\s+/g, ' ').trim();
  return t && t.length <= TIP_MAX ? t : null;
}

/**
 * The `[?]` key, placed after the label or line it explains. `tip`, the explanation as plain
 * text, becomes the key's tooltip when it is short: a quick look on hover, while a click still
 * opens it in place (keyboard, touch and the switch work as before).
 */
export function helpKey(key: string, label: string, tip?: string): Raw {
  const t = tipOf(tip);
  return html`<button type="button" class="help-key" data-help="${key}" aria-expanded="${String(isOpen(key))}" aria-controls="${helpId(key)}" aria-label="about ${label}"${t ? html` title="${t}"` : ''}>?</button>`;
}

/** The explanation region, placed below the line its key sits in. */
export function helpText(key: string, content: Raw | string): Raw {
  return html`<div class="${regionClass(key)}" id="${helpId(key)}">${content}</div>`;
}

/** Bring every key and region under `scope` in line with the switch and the overrides. */
export function syncHelp(scope: ParentNode): void {
  for (const k of scope.querySelectorAll<HTMLElement>('.help-key[data-help]')) {
    const key = k.dataset.help!;
    k.setAttribute('aria-expanded', String(isOpen(key)));
    const region = (k.ownerDocument ?? document).getElementById(helpId(key));
    if (region) region.className = regionClass(key);
  }
}

/** Flip one item in place, without a re-render. */
export function toggleHelp(key: string, doc: Document = document): void {
  overrides.set(key, isOpen(key) ? 'closed' : 'open');
  const open = String(isOpen(key));
  for (const k of doc.querySelectorAll<HTMLElement>('.help-key[data-help]')) {
    if (k.dataset.help === key) k.setAttribute('aria-expanded', open);
  }
  const region = doc.getElementById(helpId(key));
  if (region) region.className = regionClass(key);
}

let listening = false;

/** One delegated listener for every `[?]` on the page, also ones rendered later. */
export function listenForHelpKeys(doc: Document = document): void {
  if (listening) return;
  listening = true;
  doc.addEventListener('click', (ev) => {
    const key = (ev.target as Element | null)?.closest?.<HTMLElement>('.help-key[data-help]');
    if (!key) return;
    ev.preventDefault();
    toggleHelp(key.dataset.help!, doc);
  });
}

/** Renders the off/on switch into `el`, applies the stored choice and wires up the keys. */
export function mountExplainControl(el: HTMLElement, store: Store | null = defaultStore()): void {
  const choice = readExplain(store);
  el.innerHTML = html`<fieldset class="theme-switch explain-switch"><legend>explanations</legend><div class="positions">${EXPLAIN_CHOICES.map((c) =>
    html`<label><input type="radio" name="explain" value="${c}" ${c === choice ? 'checked' : ''}><span>${c}</span></label>`)}</div></fieldset>`.html;
  el.addEventListener('change', (ev) => {
    const input = ev.target as HTMLInputElement;
    if (input.name !== 'explain') return;
    const c = parseExplain(input.value);
    writeExplain(c, store);
    applyExplain(c);
    clearOverrides();
    syncHelp(el.ownerDocument);
  });
  applyExplain(choice);
  listenForHelpKeys(el.ownerDocument);
  syncHelp(el.ownerDocument);
}

/** Test hook: back to a first visit. */
export function resetExplainForTests(): void {
  current = 'off';
  overrides.clear();
}
