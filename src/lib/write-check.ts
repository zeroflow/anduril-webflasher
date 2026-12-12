/**
 * Write conditions for a build matched by its default values (add-defaults-match D6). A build
 * matched by an identical hex is never checked.
 */
import { layoutEvidence, type EepromLayout, type LayoutEvidence } from './manifest';
import { decode } from './settings';
import { validate } from './settings-model';

export type WriteCheck =
  | { writable: true }
  /** No marker at the layout's start, and the EEPROM is not blank. */
  | { writable: false; reason: 'marker' }
  /** Saved values outside the range their field allows, by field name. */
  | { writable: false; reason: 'range'; fields: string[] };

/**
 * Whether the settings of a light may be written: always for evidence `identical`; for `defaults`
 * only with the marker at `eepStart` and every saved element in its range (the editor's own
 * check; fields without meaning get their type range), or a blank EEPROM (all `0xFF`).
 */
export function writeCheck(layout: EepromLayout, eeprom: Uint8Array, evidence: LayoutEvidence = layoutEvidence(layout)): WriteCheck {
  if (evidence === 'identical') return { writable: true };
  if (eeprom[layout.eepStart] !== layout.marker) {
    return eeprom.every((b) => b === 0xff) ? { writable: true } : { writable: false, reason: 'marker' };
  }
  const { values } = decode(layout, eeprom);
  const fields: string[] = [];
  layout.fields.forEach((f, fi) => {
    if (values[fi].some((v, i) => 'error' in validate(layout, f, i, String(v)))) fields.push(f.name);
  });
  return fields.length ? { writable: false, reason: 'range', fields } : { writable: true };
}

/** Why writing is refused, in a sentence. */
export function writeCheckText(c: Exclude<WriteCheck, { writable: true }>): string {
  return c.reason === 'marker'
    ? 'The settings are not where this layout puts them: the EEPROM holds data, but not the Anduril marker at the layout\'s start.'
    : `Saved values are outside the range this build allows: ${c.fields.join(', ')}.`;
}
