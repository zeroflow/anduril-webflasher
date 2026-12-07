/**
 * Anduril version-string extraction (design D5).
 *
 * Anduril stores `MODEL_NUMBER "." VERSION_NUMBER` as a plain ASCII PROGMEM string,
 * e.g. `0453.2026-10-26`, or `0452.2025-07-07+158#1` for development builds.
 *
 * Upstream's `bin/build.sh` encodes the hex letters a-f of a model number as the
 * ASCII characters that follow `9` (`sed 'y/abcdefABCDEF/:;<=>?:;<=>?/'`), so the
 * model `1632dd20` is stored as `1632==20`. Those characters are accepted here and
 * decoded back, so the reported model number equals the one in `MODELS`.
 */

export interface VersionInfo {
  /** The string as found in flash. */
  raw: string;
  /** Decoded model number (as written in MODELS). */
  modelNumber: string;
  /** Build date `YYYY-MM-DD`. */
  buildDate: string;
  /** Development suffix such as `+158#1`, if present. */
  devSuffix?: string;
  isDevBuild: boolean;
}

export type VersionResult =
  | { status: 'found'; version: VersionInfo; candidates: VersionInfo[] }
  | { status: 'none'; candidates: [] }
  /** Every byte is 0xFF: erased flash, no firmware. */
  | { status: 'empty'; candidates: [] }
  | { status: 'ambiguous'; candidates: VersionInfo[] };

const MODEL_CHARS = '0-9a-z:;<=>?';
const VERSION_RE = new RegExp(
  `(?<![${MODEL_CHARS}])([0-9][${MODEL_CHARS}]{3,7})\\.(\\d{4}-\\d{2}-\\d{2})(\\+\\d+#\\d+)?`,
  'g',
);

const ENCODED_HEX = ':;<=>?';

export function decodeModelNumber(encoded: string): string {
  let out = '';
  for (const ch of encoded) {
    const i = ENCODED_HEX.indexOf(ch);
    out += i >= 0 ? 'abcdef'[i] : ch;
  }
  return out;
}

/** Latin-1 view of the bytes so that every byte maps to exactly one char. */
function bytesToLatin1(bytes: Uint8Array): string {
  let s = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    s += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return s;
}

export function isErased(bytes: Uint8Array): boolean {
  return bytes.every((b) => b === 0xff);
}

export function extractVersion(flash: Uint8Array): VersionResult {
  if (flash.length > 0 && isErased(flash)) return { status: 'empty', candidates: [] };
  const text = bytesToLatin1(flash);
  const seen = new Map<string, VersionInfo>();
  for (const m of text.matchAll(VERSION_RE)) {
    const raw = m[0];
    if (seen.has(raw)) continue;
    const info: VersionInfo = {
      raw,
      modelNumber: decodeModelNumber(m[1]),
      buildDate: m[2],
      isDevBuild: m[3] !== undefined,
    };
    if (m[3]) info.devSuffix = m[3];
    seen.set(raw, info);
  }
  const candidates = [...seen.values()];
  if (candidates.length === 0) return { status: 'none', candidates: [] };
  if (candidates.length === 1) return { status: 'found', version: candidates[0], candidates };
  return { status: 'ambiguous', candidates };
}

/** `r2026-10-26` or `r2026-09-12+1` -> `2026-10-26` / `2026-09-12`. */
export function releaseDate(tag: string): string | null {
  const m = /^r?(\d{4}-\d{2}-\d{2})/.exec(tag);
  return m ? m[1] : null;
}
