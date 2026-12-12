/**
 * Whether bytes made for one build mean the same on another (add-embeddable-widget D6): the
 * same EEPROM start, marker, struct size and field list, and the same build facts (a layout
 * without facts agrees with none). Defaults are not compared: an image supplies every value. Pure.
 */
import type { BuildFactItem, BuildFacts, EepromLayout } from './manifest';

/** The first difference: what differs and its value in each layout. */
export interface LayoutDifference {
  /** `EEPROM start`, `settings size`, `field 3`, `channel modes`, ... */
  what: string;
  image: string;
  light: string;
}

const FACT_LISTS: { key: keyof Omit<BuildFacts, 'rampSize'>; label: string }[] = [
  { key: 'channelModes', label: 'channel modes' },
  { key: 'strobeModes', label: 'strobe modes' },
  { key: 'auxPatterns', label: 'aux patterns' },
  { key: 'auxColours', label: 'aux colours' },
];

const factText = (items: BuildFactItem[] | undefined) =>
  items ? items.map((i) => `${i.name}=${i.value}`).join(', ') || '(none)' : '(not listed)';

/**
 * Null when `image` (the layout the bytes were made for) and `light` (the light's layout) agree,
 * else the first difference.
 */
export function layoutsAgree(image: EepromLayout, light: EepromLayout): LayoutDifference | null {
  const scalar = (what: string, a: unknown, b: unknown): LayoutDifference | null =>
    a === b ? null : { what, image: String(a), light: String(b) };
  const head = scalar('EEPROM start', image.eepStart, light.eepStart)
    ?? scalar('marker', image.marker, light.marker)
    ?? scalar('settings size', image.size, light.size);
  if (head) return head;

  const n = Math.max(image.fields.length, light.fields.length);
  for (let i = 0; i < n; i++) {
    const a = image.fields[i];
    const b = light.fields[i];
    const text = (f: typeof a) => (f ? `${f.name} at ${f.offset}, ${f.type}×${f.count}` : '(none)');
    if (!a || !b || a.name !== b.name || a.offset !== b.offset || a.type !== b.type || a.count !== b.count) {
      return { what: `field ${(a ?? b).name}`, image: text(a), light: text(b) };
    }
  }

  const fa = image.facts;
  const fb = light.facts;
  // Without the facts on either side, what a value means cannot be compared (D6).
  if (!fa || !fb) return { what: 'build facts', image: fa ? 'listed' : '(not listed)', light: fb ? 'listed' : '(not listed)' };
  const ramp = scalar('ramp size', fa.rampSize, fb.rampSize);
  if (ramp) return ramp;
  for (const { key, label } of FACT_LISTS) {
    const a = factText(fa[key]);
    const b = factText(fb[key]);
    if (a !== b) return { what: label, image: a, light: b };
  }
  return null;
}
