import type { Flashable } from './mcu';

/** One hex file of a release (design D4). */
export interface ManifestEntry {
  file: string;
  name: string;
  vendor: string;
  modelNumber: string;
  mcu: string;
  flashable: Flashable;
  /** Version string as stored in the hex, e.g. `0453.2026-10-26`; null if none/ambiguous. */
  embeddedVersion: string | null;
  /** Decoded model number from the embedded version string. */
  embeddedModelNumber: string | null;
  /** Embedded model number equals the MODELS model number. */
  verified: boolean;
  sha256: string;
  /** Path relative to the release directory, e.g. `readme/readme.fireflies-lume10.md`. */
  readme?: string;
  note?: string;
}

export interface UnmatchedHex {
  file: string;
  embeddedVersion: string | null;
  embeddedModelNumber: string | null;
  sha256: string;
}

export interface ModelWithoutHex {
  modelNumber: string;
  mcu: string;
  name: string;
  vendor: string;
  note?: string;
}

export interface ReleaseManifest {
  schema: 1;
  tag: string;
  releaseDate: string | null;
  zip: string;
  zipSha256: string;
  source: {
    release: string;
    tree: string;
    /** Upstream LICENSE copied next to the manifest. */
    license: string;
  };
  entries: ManifestEntry[];
  modelsWithoutHex: ModelWithoutHex[];
  hexWithoutModel: UnmatchedHex[];
}

export interface ReleaseIndexEntry {
  tag: string;
  releaseDate: string | null;
  hexCount: number;
  /** Path relative to the site root. */
  manifest: string;
}

export interface ReleaseIndex {
  schema: 1;
  /** Newest first. */
  releases: ReleaseIndexEntry[];
}

/** The browser flashes only entries that pass both checks (design D4). */
export function isBrowserFlashable(e: ManifestEntry): boolean {
  return e.verified && (e.flashable === 'updi' || e.flashable === 'isp');
}

export function sortReleasesNewestFirst(list: ReleaseIndexEntry[]): ReleaseIndexEntry[] {
  return [...list].sort((a, b) => {
    const da = a.releaseDate ?? '';
    const db = b.releaseDate ?? '';
    if (da !== db) return da < db ? 1 : -1;
    return a.tag < b.tag ? 1 : a.tag > b.tag ? -1 : 0;
  });
}
