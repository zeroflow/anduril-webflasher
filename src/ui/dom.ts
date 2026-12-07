const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function esc(v: unknown): string {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
}

/** Tagged template that escapes interpolations unless they are `raw()` values. */
export class Raw {
  constructor(readonly html: string) {}
}
export const raw = (html: string) => new Raw(html);

export function html(strings: TemplateStringsArray, ...values: unknown[]): Raw {
  let out = strings[0];
  values.forEach((v, i) => {
    if (v instanceof Raw) out += v.html;
    else if (Array.isArray(v)) out += v.map((x) => (x instanceof Raw ? x.html : esc(x))).join('');
    else if (v === false || v === null || v === undefined) out += '';
    else out += esc(v);
    out += strings[i + 1];
  });
  return new Raw(out);
}

export function download(name: string, content: string | Uint8Array, mime = 'application/octet-stream'): void {
  const blob = new Blob([content as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** True when an element's box is not fully inside the viewport (vertically). */
export function outsideViewport(rect: { top: number; bottom: number }, viewportHeight: number): boolean {
  return rect.top < 0 || rect.bottom > viewportHeight;
}

/** True when the top edge of an element is above the viewport or in its last `margin` px. */
export function topOutsideViewport(rect: { top: number }, viewportHeight: number, margin = 80): boolean {
  return rect.top < 0 || rect.top > viewportHeight - margin;
}

/**
 * Bring `el` into view when it is hidden; no animation with reduced motion.
 * `whole` (faults): when not fully visible, scroll the least needed to show it.
 * `top` (the active step's content, which may be taller than the screen): when its top
 * edge is out of view, scroll so that it starts at the top.
 */
export function revealIfHidden(el: Element | null, mode: 'whole' | 'top' = 'whole'): void {
  if (!el) return;
  const rect = el.getBoundingClientRect();
  const hidden = mode === 'whole' ? outsideViewport(rect, window.innerHeight) : topOutsideViewport(rect, window.innerHeight);
  if (!hidden) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ block: mode === 'whole' ? 'nearest' : 'start', behavior: reduce ? 'auto' : 'smooth' });
}
