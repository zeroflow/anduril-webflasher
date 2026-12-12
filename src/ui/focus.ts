/**
 * Focus across re-renders. The views replace their markup through innerHTML on every edit, so they
 * note the focused control before and give the focus back after: inputs, selects and radios by id
 * (with the caret of a text field), and keys by the attribute that names their action.
 */

type Kept = { id: string; start: number | null; end: number | null } | { selector: string };

const KEY_ATTRS = ['data-help', 'data-fav', 'data-mark', 'data-action'];

/** Note the focused control inside `root`; the returned function gives it back after a render. */
export function keepFocus(root: HTMLElement): () => void {
  const doc = typeof document === 'undefined' ? null : document;
  const active = doc?.activeElement;
  let kept: Kept | null = null;
  if (doc && active && root.contains(active)) {
    if ((active instanceof HTMLInputElement || active instanceof HTMLSelectElement) && active.id) {
      const text = active instanceof HTMLInputElement && active.type === 'text';
      kept = { id: active.id, start: text ? active.selectionStart : null, end: text ? active.selectionEnd : null };
    } else if (typeof HTMLButtonElement !== 'undefined' && active instanceof HTMLButtonElement) {
      const attr = KEY_ATTRS.find((a) => active.hasAttribute(a));
      if (attr) kept = { selector: `button[${attr}="${active.getAttribute(attr)!.replace(/["\\]/g, '\\$&')}"]` };
    }
  }
  return () => {
    if (!kept || !doc) return;
    if ('selector' in kept) {
      const el = root.querySelector<HTMLButtonElement>(kept.selector);
      if (el && !el.disabled) el.focus({ preventScroll: true });
      return;
    }
    const el = doc.getElementById(kept.id);
    if ((el instanceof HTMLInputElement || el instanceof HTMLSelectElement) && !el.disabled) {
      el.focus({ preventScroll: true });
      if (el instanceof HTMLInputElement && el.type === 'text' && kept.start !== null) el.setSelectionRange(kept.start, kept.end);
    }
  };
}

/**
 * Whether a text field that sits in a number segment was left holding one of its specials, so the
 * segments must be drawn again to show that special as chosen (setting-segments D3).
 */
export function leftOnSpecial(t: EventTarget | null): boolean {
  // a render that replaces the focused field also blurs it (Chrome): that is not the user leaving
  if (!(t instanceof HTMLInputElement) || !t.isConnected || t.type !== 'text' || t.dataset.specials === undefined) return false;
  const v = t.value.trim();
  return /^-?\d+$/.test(v) && t.dataset.specials.split(' ').map(Number).includes(Number(v));
}

/** Whether a pointer is down that went down inside `root`; follows its pointerdown and the next pointerup. */
export function trackPointer(root: HTMLElement): () => boolean {
  let down = false;
  root.addEventListener('pointerdown', () => {
    down = true;
    if (typeof document !== 'undefined') document.addEventListener('pointerup', () => { down = false; }, { once: true, capture: true });
  }, true);
  return () => down;
}

/**
 * Run `fn` once the focus has moved on (D3): after this event, and while a pointer is down, only
 * after its click, so the render does not replace the control being clicked. `left`: the id of the
 * field that was left.
 */
export function afterFocusMoved(pointerDown: boolean, fn: () => void, left?: string): void {
  // skipped when the focus is back in the field by then (a render gave it back)
  const run = () => { if (!left || typeof document === 'undefined' || document.activeElement?.id !== left) fn(); };
  const later = () => { setTimeout(run, 0); };
  if (pointerDown && typeof document !== 'undefined') document.addEventListener('pointerup', later, { once: true, capture: true });
  else later();
}
