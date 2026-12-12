/**
 * Fingerprints of upstream release zips (add-defaults-match D8): per hex the entry name, model
 * number, MCU, embedded version string, and length and SHA-256 of the image from address 0.
 * No build. Used by `npm run fingerprints` (all upstream releases) and by ingest (one release).
 *
 * Release zips since 2018 differ: hex names are `anduril.<name>.<date>.hex` (2018),
 * `anduril.<date>.<name>.hex`, `anduril.r<date>.<name>.hex` and `anduril.m<model>.r<date>.<name>.hex`;
 * MODELS is missing before 2020-09-27 and has the columns `model name`, `model name mcu` or
 * `model mcu name`. So this does not use `buildManifest`, which needs the current MODELS form.
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { imageFrom0, type Fingerprint, type FingerprintIndex, type FingerprintRelease } from '../src/lib/fingerprints';
import { parseIntelHex } from '../src/lib/ihex';
import { sha256Hex } from '../src/lib/hash';
import { extractVersion, releaseDate } from '../src/lib/version';

export const FINGERPRINTS_FILE = 'fingerprints.json';

export interface ModelLine {
  modelNumber: string;
  name: string;
  mcu: string | null;
}

const MODEL_RE = /^[0-9][0-9a-zA-Z]{3,7}$/;
const MCU_RE = /^(?:attiny|atmega|avr)[0-9a-z]+$/i;
const NAME_RE = /^[a-z0-9][\w.+-]*$/i;

/** MODELS in any of its three column orders; header, error-code and prose lines are skipped. */
export function parseAnyModels(text: string): ModelLine[] {
  const out: ModelLine[] = [];
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim().split(/\s+/);
    if (t.length < 2 || !MODEL_RE.test(t[0])) continue;
    const [name, mcu] = MCU_RE.test(t[1]) ? [t[2], t[1]] : [t[1], t[2] && MCU_RE.test(t[2]) ? t[2] : null];
    if (!name || !NAME_RE.test(name) || !/[a-z]/i.test(name)) continue;
    out.push({ modelNumber: t[0], name, mcu });
  }
  return out;
}

const DATE = 'r?\\d{4}-\\d{2}-\\d{2}[^.]*';
const DATE_FIRST = new RegExp(`^(?:m[^.]+\\.)?${DATE}\\.(.+)$`);
const DATE_LAST = new RegExp(`^(.+)\\.${DATE}$`);

/** Entry name of a hex file in any upstream name form; null for another form. */
export function hexEntryName(file: string): string | null {
  const m = /^anduril\.(.+)\.hex$/.exec(file);
  if (!m) return null;
  return DATE_FIRST.exec(m[1])?.[1] ?? DATE_LAST.exec(m[1])?.[1] ?? null;
}

export interface ReleaseFingerprints {
  release: FingerprintRelease;
  /** Hex files left out, with the reason. */
  problems: string[];
  /** The zip's MODELS lines (empty without MODELS), for the MCU of older releases. */
  models: ModelLine[];
}

const basename = (p: string) => p.slice(p.lastIndexOf('/') + 1);

/** What the MODELS of other releases say, for releases whose own MODELS is missing or lacks the MCU. */
export interface ModelTable {
  mcuOf(modelNumber: string): string | null;
  /** Model number of an entry name; null when unknown or when releases disagree. */
  modelOf(name: string): string | null;
}

/** A table over MODELS lines of many releases; a key with two different values gets none. */
export function modelTable(lines: ModelLine[]): ModelTable {
  const mcu = new Map<string, string | null>();
  const model = new Map<string, string | null>();
  const put = (m: Map<string, string | null>, k: string, v: string) => {
    const prev = m.get(k);
    m.set(k, prev === undefined || prev === v ? v : null);
  };
  for (const l of lines) {
    if (l.mcu) put(mcu, l.modelNumber, l.mcu);
    put(model, l.name, l.modelNumber);
  }
  return { mcuOf: (m) => mcu.get(m) ?? null, modelOf: (n) => model.get(n) ?? null };
}

/**
 * Fingerprints of one release zip. Where the zip's MODELS is missing or has no MCU (older
 * releases), `others` fills model number (by entry name) and MCU (by model number); without it
 * those stay null. Throws when the zip cannot be read or has no hex file.
 */
export async function releaseFingerprints(zip: Uint8Array, tag: string, others?: ModelTable): Promise<ReleaseFingerprints> {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(zip);
  } catch (e) {
    throw new Error(`zip could not be read: ${(e as Error).message}`);
  }
  const paths = Object.keys(files);
  const hexPaths = paths.filter((p) => /(^|\/)hex\/[^/]+\.hex$/.test(p)).sort();
  if (!hexPaths.length) throw new Error('no hex/*.hex files');
  const modelsPath = paths.filter((p) => basename(p) === 'MODELS').sort((a, b) => a.length - b.length)[0];
  const models = modelsPath ? parseAnyModels(new TextDecoder().decode(files[modelsPath])) : [];
  const byName = new Map(models.map((m) => [m.name, m]));
  const known = new Set(models.map((m) => m.modelNumber));

  const hex: Fingerprint[] = [];
  const problems: string[] = [];
  for (const p of hexPaths) {
    const file = basename(p);
    const name = hexEntryName(file);
    if (!name) {
      problems.push(`${file}: unknown file name form`);
      continue;
    }
    let image: Uint8Array;
    try {
      const h = parseIntelHex(new TextDecoder().decode(files[p]));
      image = imageFrom0(h.address, h.data);
    } catch (e) {
      problems.push(`${file}: ${(e as Error).message}`);
      continue;
    }
    // Legacy `<YYYYMMDD><model>` strings count for the model numbers of this release (as on the page).
    const v = extractVersion(image, (m) => known.has(m));
    const version = v.status === 'found' ? v.version : null;
    const line = byName.get(name);
    const modelNumber = line?.modelNumber ?? version?.modelNumber ?? others?.modelOf(name) ?? null;
    hex.push({
      name,
      modelNumber,
      mcu: line?.mcu ?? (modelNumber && others ? others.mcuOf(modelNumber) : null),
      version: version?.raw ?? null,
      length: image.length,
      sha256: await sha256Hex(image),
    });
  }
  return { release: { tag, releaseDate: releaseDate(tag), hex }, problems, models };
}

export function readFingerprints(outDir: string): FingerprintIndex {
  const p = join(outDir, FINGERPRINTS_FILE);
  if (!existsSync(p)) return { schema: 1, releases: [] };
  return JSON.parse(readFileSync(p, 'utf8')) as FingerprintIndex;
}

const newestFirst = (a: FingerprintRelease, b: FingerprintRelease) =>
  (b.releaseDate ?? '').localeCompare(a.releaseDate ?? '') || b.tag.localeCompare(a.tag);

/** JSON with one fingerprint per line: small, and a new release is a readable diff. */
function serialize(index: FingerprintIndex): string {
  const rel = index.releases.map((r) => [
    `    {"tag": ${JSON.stringify(r.tag)}, "releaseDate": ${JSON.stringify(r.releaseDate)}, "hex": [`,
    r.hex.map((h) => `      ${JSON.stringify(h)}`).join(',\n'),
    '    ]}',
  ].join('\n'));
  return `{\n  "schema": 1,\n  "releases": [\n${rel.join(',\n')}\n  ]\n}\n`;
}

/** Write the index with `releases` added or replaced by tag, newest first. */
export function writeFingerprints(outDir: string, releases: FingerprintRelease[]): FingerprintIndex {
  const tags = new Set(releases.map((r) => r.tag));
  const index: FingerprintIndex = {
    schema: 1,
    releases: [...readFingerprints(outDir).releases.filter((r) => !tags.has(r.tag)), ...releases].sort(newestFirst),
  };
  const path = join(outDir, FINGERPRINTS_FILE);
  const tmp = `${path}.tmp-${process.pid}`;
  writeFileSync(tmp, serialize(index));
  renameSync(tmp, path);
  return index;
}
