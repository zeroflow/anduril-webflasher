/**
 * Anduril settings in EEPROM (change add-eeprom-editor, design D5). Pure: no DOM, no programmer.
 *
 * EEPROM holds `[eepStart] = marker`, then `Config cfg` byte for byte (`fsm/eeprom.c`). Without
 * the marker the firmware runs on the build's defaults, which the layout carries.
 */
import type { EepromLayout, FieldType, LayoutField } from './manifest';

/** One value per element, per field, in layout order. */
export type Values = number[][];

export interface Decoded {
  /** The marker is present: the values were read from EEPROM, else they are the build's defaults. */
  saved: boolean;
  values: Values;
}

export interface Change {
  field: LayoutField;
  index: number;
  /** `ramp_ceils[0]`, or the bare name for a scalar. */
  label: string;
  old: number;
  new: number;
}

export interface WriteStep {
  /** Offset into the EEPROM section. */
  offset: number;
  bytes: Uint8Array;
}

export interface WritePlan {
  /** Intended content of the settings block: marker followed by the struct (`size + 1` bytes). */
  image: Uint8Array;
  /** In order; on a first write the marker is the last, separate step. */
  steps: WriteStep[];
}

const RANGE: Record<FieldType, [number, number]> = { u8: [0, 255], i8: [-128, 127], u16: [0, 65535] };
const WIDTH: Record<FieldType, number> = { u8: 1, i8: 1, u16: 2 };

export function typeRange(type: FieldType): [number, number] {
  return RANGE[type];
}

export function elementLabel(field: LayoutField, index: number): string {
  return field.count === 1 ? field.name : `${field.name}[${index}]`;
}

export function defaultsOf(layout: EepromLayout): Uint8Array {
  const out = new Uint8Array(layout.size);
  for (let i = 0; i < layout.size; i++) out[i] = parseInt(layout.defaults.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function readValue(struct: Uint8Array, at: number, type: FieldType): number {
  if (type === 'u16') return struct[at] | (struct[at + 1] << 8);
  if (type === 'i8') return struct[at] >= 0x80 ? struct[at] - 0x100 : struct[at];
  return struct[at];
}

function writeValue(struct: Uint8Array, at: number, type: FieldType, v: number): void {
  if (type === 'u16') {
    struct[at] = v & 0xff;
    struct[at + 1] = (v >> 8) & 0xff;
  } else {
    struct[at] = v & 0xff;
  }
}

/** Values of a struct image (`size` bytes). */
export function valuesOf(layout: EepromLayout, struct: Uint8Array): Values {
  return layout.fields.map((f) =>
    Array.from({ length: f.count }, (_, i) => readValue(struct, f.offset + i * WIDTH[f.type], f.type)));
}

/** Struct image of values (`size` bytes). */
export function encode(layout: EepromLayout, values: Values): Uint8Array {
  const out = new Uint8Array(layout.size);
  layout.fields.forEach((f, fi) => {
    for (let i = 0; i < f.count; i++) writeValue(out, f.offset + i * WIDTH[f.type], f.type, values[fi][i]);
  });
  return out;
}

export function isSaved(layout: EepromLayout, eeprom: Uint8Array): boolean {
  return eeprom[layout.eepStart] === layout.marker;
}

/** Settings as the light uses them: from EEPROM with the marker, else the build's defaults. */
export function decode(layout: EepromLayout, eeprom: Uint8Array): Decoded {
  const saved = isSaved(layout, eeprom);
  const struct = saved ? eeprom.subarray(layout.eepStart + 1, layout.eepStart + 1 + layout.size) : defaultsOf(layout);
  return { saved, values: valuesOf(layout, struct) };
}

/** A whole number within the field's type, or null. Accepts surrounding blanks only. */
export function validate(field: LayoutField, input: string): number | null {
  const t = input.trim();
  if (!/^-?\d+$/.test(t)) return null;
  const v = Number(t);
  const [lo, hi] = RANGE[field.type];
  return v >= lo && v <= hi ? v : null;
}

export function diff(layout: EepromLayout, before: Values, edited: Values): Change[] {
  const out: Change[] = [];
  layout.fields.forEach((field, fi) => {
    for (let i = 0; i < field.count; i++) {
      if (before[fi][i] !== edited[fi][i]) {
        out.push({ field, index: i, label: elementLabel(field, i), old: before[fi][i], new: edited[fi][i] });
      }
    }
  });
  return out;
}

/** Split [start, end) of EEPROM offsets at page boundaries. */
function pages(start: number, bytes: Uint8Array, pageSize: number): WriteStep[] {
  const steps: WriteStep[] = [];
  let i = 0;
  while (i < bytes.length) {
    const offset = start + i;
    const room = pageSize - (offset % pageSize);
    const n = Math.min(room, bytes.length - i);
    steps.push({ offset, bytes: bytes.slice(i, i + n) });
    i += n;
  }
  return steps;
}

/**
 * What to write for `edited` on a light whose EEPROM is `eeprom`. With the marker present, only
 * the runs of changed bytes; without it the whole struct, then the marker on its own, so an
 * interrupted first write leaves no marker and the light keeps its defaults. No changes: no steps.
 */
export function planWrite(layout: EepromLayout, eeprom: Uint8Array, edited: Values, pageSize: number): WritePlan {
  const struct = encode(layout, edited);
  const image = new Uint8Array(layout.size + 1);
  image[0] = layout.marker;
  image.set(struct, 1);
  const base = layout.eepStart + 1;
  const { saved, values } = decode(layout, eeprom);
  if (diff(layout, values, edited).length === 0) return { image, steps: [] };

  if (!saved) {
    return { image, steps: [...pages(base, struct, pageSize), { offset: layout.eepStart, bytes: Uint8Array.of(layout.marker) }] };
  }
  const steps: WriteStep[] = [];
  let i = 0;
  while (i < layout.size) {
    if (struct[i] === eeprom[base + i]) { i++; continue; }
    let j = i;
    while (j < layout.size && struct[j] !== eeprom[base + j]) j++;
    steps.push(...pages(base + i, struct.slice(i, j), pageSize));
    i = j;
  }
  return { image, steps };
}

/**
 * Compare a read-back of the EEPROM section with the intended block. Returns null when equal,
 * else the label of the first differing field element (`marker` for the marker byte).
 */
export function verify(layout: EepromLayout, image: Uint8Array, eeprom: Uint8Array): string | null {
  const block = eeprom.subarray(layout.eepStart, layout.eepStart + image.length);
  if (block[0] !== image[0]) return 'marker';
  for (let k = 1; k < image.length; k++) {
    if (block[k] === image[k]) continue;
    const at = k - 1;
    for (const f of layout.fields) {
      const w = WIDTH[f.type];
      if (at >= f.offset && at < f.offset + w * f.count) return elementLabel(f, Math.floor((at - f.offset) / w));
    }
    return `byte ${at}`;
  }
  return null;
}
