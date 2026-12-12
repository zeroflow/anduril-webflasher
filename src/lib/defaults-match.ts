/**
 * Defaults match (add-defaults-match D2, D4): a build's default bytes (the `cfg` initializer,
 * `sizeof(Config)` long) found exactly once in a firmware image ties the build's layout to it.
 * Shared by ingest and the page.
 */
import type { HexImage } from './ihex';

/** Layouts shorter than this are never matched by defaults (design, Risks). */
export const MIN_DEFAULTS_SIZE = 16;

export function hexBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(2 * i, 2 * i + 2), 16);
  return out;
}

/** The image a hex defines from address 0, gaps `0xFF`. */
export function imageFromZero(img: HexImage): Uint8Array {
  if (img.address === 0) return img.data;
  const out = new Uint8Array(img.address + img.data.length).fill(0xff);
  out.set(img.data, img.address);
  return out;
}

/** Offsets of `needle` in `hay`, at most `limit` of them (overlapping hits count). */
export function findBytes(hay: Uint8Array, needle: Uint8Array, limit = 2): number[] {
  const hits: number[] = [];
  if (!needle.length) return hits;
  const first = needle[0];
  outer: for (let i = hay.indexOf(first); i !== -1 && i + needle.length <= hay.length; i = hay.indexOf(first, i + 1)) {
    for (let k = 1; k < needle.length; k++) if (hay[i + k] !== needle[k]) continue outer;
    hits.push(i);
    if (hits.length >= limit) break;
  }
  return hits;
}

export type DefaultsSearch =
  | { kind: 'once'; address: number }
  | { kind: 'none' }
  | { kind: 'several' }
  | { kind: 'too-short' };

/** Where the defaults (lowercase hex) occur in `image`. */
export function searchDefaults(image: Uint8Array, defaults: string): DefaultsSearch {
  if (defaults.length / 2 < MIN_DEFAULTS_SIZE) return { kind: 'too-short' };
  const hits = findBytes(image, hexBytes(defaults));
  if (hits.length === 0) return { kind: 'none' };
  if (hits.length > 1) return { kind: 'several' };
  return { kind: 'once', address: hits[0] };
}
