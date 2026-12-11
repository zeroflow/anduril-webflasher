/**
 * Checking an EEPROM image a host page wants to write (add-embeddable-widget D8): Intel HEX text
 * or bytes from EEPROM address 0, covering the settings block, with the marker, every value in
 * its field's range for the light's build. Bytes after the block are ignored. Pure.
 */
import { parseIntelHex } from './ihex';
import type { EepromLayout } from './manifest';
import { elementLabel, valuesOf, type Values } from './settings';
import { validate } from './settings-model';

export type ImageCheck =
  | { ok: true; values: Values }
  | { ok: false; problems: string[] };

const hex2 = (n: number) => `0x${n.toString(16).toUpperCase().padStart(2, '0')}`;

/** The image as bytes from EEPROM address 0; a string is read as Intel HEX. */
export function imageBytes(image: string | Uint8Array): Uint8Array {
  if (image instanceof Uint8Array) return image;
  const hex = parseIntelHex(image);
  if (hex.address !== 0 && hex.data.length > 0) throw new Error(`the Intel HEX starts at address ${hex.address}, not 0`);
  return hex.data;
}

/**
 * Check `image` against `layout`. `current` are the light's values: a value equal to the light's
 * own passes, as in the page's editor (`validate()`).
 */
export function checkImage(layout: EepromLayout, image: string | Uint8Array, current?: Values): ImageCheck {
  let bytes: Uint8Array;
  try {
    bytes = imageBytes(image);
  } catch (e) {
    return { ok: false, problems: [`not a usable image: ${(e as Error).message}`] };
  }
  const need = layout.eepStart + 1 + layout.size;
  if (bytes.length < need) {
    return { ok: false, problems: [`the image has ${bytes.length} bytes; the settings block of this build needs ${need}`] };
  }
  const problems: string[] = [];
  const marker = bytes[layout.eepStart];
  if (marker !== layout.marker) {
    problems.push(`no settings marker: EEPROM address ${layout.eepStart} holds ${hex2(marker)}, not ${hex2(layout.marker)}`);
  }
  const values = valuesOf(layout, bytes.subarray(layout.eepStart + 1, need));
  layout.fields.forEach((f, fi) => {
    for (let i = 0; i < f.count; i++) {
      const v = validate(layout, f, i, String(values[fi][i]), current?.[fi]?.[i]);
      if ('error' in v) problems.push(`${elementLabel(f, i)} = ${values[fi][i]} is out of range (${v.error})`);
    }
  });
  return problems.length ? { ok: false, problems } : { ok: true, values };
}
