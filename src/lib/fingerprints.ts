/**
 * Fingerprints of every upstream release hex (add-defaults-match D8): which release an unknown
 * light runs, without a build. `public/fingerprints.json` is written by `npm run fingerprints`
 * and by ingest; the page reads it only for a build it cannot match with a layout.
 */
import { sha256Hex } from './hash';

export interface Fingerprint {
  /** Entry name as in MODELS or the hex file name, e.g. `hank-emisar-d4v2`. */
  name: string;
  modelNumber: string | null;
  mcu: string | null;
  /** Version string embedded in the hex as the page reads it from flash; null when there is none. */
  version: string | null;
  /** Length of the image the hex defines from address 0. */
  length: number;
  /** SHA-256 of that image, gaps filled with 0xFF. */
  sha256: string;
}

export interface FingerprintRelease {
  tag: string;
  releaseDate: string | null;
  hex: Fingerprint[];
}

export interface FingerprintIndex {
  schema: 1;
  /** Newest first. */
  releases: FingerprintRelease[];
}

export interface FingerprintMatch {
  tag: string;
  name: string;
}

/** `bytes` as the image from address 0 (gaps and the space before `address` are 0xFF). */
export function imageFrom0(address: number, data: Uint8Array): Uint8Array {
  if (address === 0) return data;
  const img = new Uint8Array(address + data.length).fill(0xff);
  img.set(data, address);
  return img;
}

/**
 * Releases and entries whose hex equals the flash over the hex's length; only fingerprints with
 * the light's exact version string are hashed. Newest release first.
 */
export async function matchFingerprints(flash: Uint8Array, versionString: string | null, index: FingerprintIndex): Promise<FingerprintMatch[]> {
  if (!versionString) return [];
  const hashes = new Map<number, Promise<string>>();
  const out: FingerprintMatch[] = [];
  for (const r of index.releases) {
    for (const h of r.hex) {
      if (h.version !== versionString || h.length > flash.length) continue;
      let sum = hashes.get(h.length);
      if (!sum) hashes.set(h.length, (sum = sha256Hex(flash.subarray(0, h.length))));
      if ((await sum) === h.sha256) out.push({ tag: r.tag, name: h.name });
    }
  }
  return out;
}

/** `hank-emisar-d4v2 (r2023-10-01)`, several joined by commas; `none` for no match. */
export function fingerprintText(matches: FingerprintMatch[]): string {
  return matches.length ? matches.map((m) => `${m.name} (${m.tag})`).join(', ') : 'none';
}
