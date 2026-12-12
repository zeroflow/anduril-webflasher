import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import type { EepromLayout } from '../src/lib/manifest';
import { findBytes, hexBytes } from '../src/lib/defaults-match';

export const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
export const REL = join(FIXTURES, 'r2026-10-26');
export const fixture = (...p: string[]) => readFileSync(join(FIXTURES, ...p), 'utf8');

const RELEASES = join(import.meta.dirname, '..', 'public', 'releases');

/** Every ingested layout with its release and entry name. */
export function ingestedLayouts(): { entry: string; layout: EepromLayout }[] {
  const out: { entry: string; layout: EepromLayout }[] = [];
  for (const tag of readdirSync(RELEASES)) {
    const dir = join(RELEASES, tag, 'layouts');
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir)) {
      out.push({ entry: `${tag}/${f.replace(/\.json$/, '')}`, layout: JSON.parse(readFileSync(join(dir, f), 'utf8')) as EepromLayout });
    }
  }
  return out;
}

/**
 * A copy of a release image that no catalog build matches: one code byte flipped (no identical
 * match), and one byte of every ingested layout's defaults found in it (no match by defaults).
 */
export function unmatchedFlash(image: Uint8Array): Uint8Array {
  const flash = image.slice();
  flash[0x2000] ^= 1;
  for (const { layout } of ingestedLayouts()) {
    for (const at of findBytes(flash, hexBytes(layout.defaults), Infinity)) flash[at + 1] ^= 0xff;
  }
  return flash;
}

/**
 * Vendor-like firmware from a release image (add-defaults-match): one code byte flipped (no
 * identical match) and the version string's date replaced by `date`; the build's defaults stay.
 */
export function vendorFlash(image: Uint8Array, date = '2025-11-02'): Uint8Array {
  const flash = image.slice();
  flash[0x2000] ^= 1;
  const text = String.fromCharCode(...flash);
  const m = /(\d{4}\.)(\d{4}-\d{2}-\d{2})/.exec(text)!;
  for (let i = 0; i < 10; i++) flash[m.index + m[1].length + i] = date.charCodeAt(i);
  return flash;
}
