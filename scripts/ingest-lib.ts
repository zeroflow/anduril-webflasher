/**
 * Turns an Anduril release zip into site data (design D3/D4):
 *
 *   public/releases/<tag>/manifest.json
 *   public/releases/<tag>/hex/<original hex file names>
 *   public/releases/<tag>/readme/readme.<name>.md
 *   public/releases/<tag>/LICENSE           (upstream GPL-3.0 license)
 *   public/releases.json                    (index, newest first)
 *
 * Everything is validated and assembled in memory first, then written to a temporary
 * directory and renamed into place, so a failing ingest never touches published data.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { parseModels } from '../src/lib/models';
import { matchHexFiles } from '../src/lib/catalog';
import { extractVersion, releaseDate } from '../src/lib/version';
import { parseIntelHex } from '../src/lib/ihex';
import { sha256Hex } from '../src/lib/hash';
import { flashableFor } from '../src/lib/mcu';
import {
  sortReleasesNewestFirst,
  type ManifestEntry,
  type ReleaseIndex,
  type ReleaseManifest,
  type UnmatchedHex,
} from '../src/lib/manifest';

export const UPSTREAM_REPO = 'ToyKeeper/anduril';

export class IngestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IngestError';
  }
}

export interface IngestOptions {
  tag: string;
  zipName: string;
  /** Site data root, normally `public`. */
  outDir: string;
}

export interface IngestResult {
  manifest: ReleaseManifest;
  releaseDir: string;
}

interface ZipLayout {
  modelsText: string;
  hexFiles: Map<string, Uint8Array>;
  readmes: Map<string, Uint8Array>;
  license: Uint8Array | null;
}

function basename(p: string): string {
  return p.slice(p.lastIndexOf('/') + 1);
}

/** Locates MODELS, hex/ and readmes; the zip normally has one top-level folder. */
export function readZipLayout(zip: Uint8Array): ZipLayout {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(zip);
  } catch (e) {
    throw new IngestError(`Release zip could not be read: ${(e as Error).message}`);
  }
  const paths = Object.keys(files);

  const modelsPath = paths
    .filter((p) => basename(p) === 'MODELS' && p.split('/').length <= 2)
    .sort((a, b) => a.length - b.length)[0];
  const missing: string[] = [];
  if (!modelsPath) missing.push('MODELS file');
  const root = modelsPath ? modelsPath.slice(0, modelsPath.length - 'MODELS'.length) : '';

  const hexPrefix = `${root}hex/`;
  const hexPaths = paths.filter((p) => p.startsWith(hexPrefix) && p.endsWith('.hex') && !p.slice(hexPrefix.length).includes('/'));
  if (hexPaths.length === 0) missing.push('hex/ directory with .hex files');
  if (missing.length) throw new IngestError(`Release zip is missing: ${missing.join(', ')}`);

  const hexFiles = new Map<string, Uint8Array>();
  for (const p of hexPaths) hexFiles.set(basename(p), files[p]);

  const readmes = new Map<string, Uint8Array>();
  for (const p of paths) {
    if (p.startsWith(root) && !p.slice(root.length).includes('/') && /^readme\..+\.md$/.test(basename(p))) {
      readmes.set(basename(p), files[p]);
    }
  }

  return {
    modelsText: new TextDecoder().decode(files[modelsPath]),
    hexFiles,
    readmes,
    license: files[`${root}LICENSE`] ?? null,
  };
}

async function embedded(hex: Uint8Array): Promise<{ embeddedVersion: string | null; embeddedModelNumber: string | null }> {
  const { data } = parseIntelHex(new TextDecoder().decode(hex));
  const v = extractVersion(data);
  if (v.status !== 'found') return { embeddedVersion: null, embeddedModelNumber: null };
  return { embeddedVersion: v.version.raw, embeddedModelNumber: v.version.modelNumber };
}

export async function buildManifest(zip: Uint8Array, tag: string, zipName: string): Promise<{ manifest: ReleaseManifest; layout: ZipLayout }> {
  const layout = readZipLayout(zip);
  const models = parseModels(layout.modelsText);
  if (models.length === 0) throw new IngestError('MODELS file contains no model lines');

  const match = matchHexFiles(models, [...layout.hexFiles.keys()]);
  // Nothing matched means the hex names are in a form we do not know: refuse rather than publish an empty catalog.
  if (match.matched.length === 0) {
    const files = [...layout.hexFiles.keys()].sort();
    throw new IngestError(`None of the ${files.length} hex files matches a MODELS line (e.g. ${files[0]}); has the hex file name form changed?`);
  }

  const entries: ManifestEntry[] = [];
  for (const { file, model } of match.matched) {
    const bytes = layout.hexFiles.get(file)!;
    const emb = await embedded(bytes);
    const readmeName = `readme.${model.name}.md`;
    const entry: ManifestEntry = {
      file,
      name: model.name,
      vendor: model.vendor,
      modelNumber: model.modelNumber,
      mcu: model.mcu,
      flashable: flashableFor(model.mcu),
      ...emb,
      verified: emb.embeddedModelNumber === model.modelNumber,
      sha256: await sha256Hex(bytes),
    };
    if (layout.readmes.has(readmeName)) entry.readme = `readme/${readmeName}`;
    if (model.note) entry.note = model.note;
    entries.push(entry);
  }

  const hexWithoutModel: UnmatchedHex[] = [];
  for (const file of match.hexWithoutModel) {
    const bytes = layout.hexFiles.get(file)!;
    hexWithoutModel.push({ file, ...(await embedded(bytes)), sha256: await sha256Hex(bytes) });
  }

  const manifest: ReleaseManifest = {
    schema: 1,
    tag,
    releaseDate: releaseDate(tag),
    zip: zipName,
    zipSha256: await sha256Hex(zip),
    source: {
      release: `https://github.com/${UPSTREAM_REPO}/releases/tag/${encodeURIComponent(tag)}`,
      tree: `https://github.com/${UPSTREAM_REPO}/tree/${encodeURIComponent(tag)}`,
      license: 'LICENSE',
    },
    entries,
    modelsWithoutHex: match.modelsWithoutHex.map(({ modelNumber, mcu, name, vendor, note }) =>
      note ? { modelNumber, mcu, name, vendor, note } : { modelNumber, mcu, name, vendor },
    ),
    hexWithoutModel,
  };
  return { manifest, layout };
}

export function readIndex(outDir: string): ReleaseIndex {
  const p = join(outDir, 'releases.json');
  if (!existsSync(p)) return { schema: 1, releases: [] };
  return JSON.parse(readFileSync(p, 'utf8')) as ReleaseIndex;
}

function writeAtomic(path: string, content: string): void {
  const tmp = `${path}.tmp-${process.pid}`;
  writeFileSync(tmp, content);
  renameSync(tmp, path);
}

export async function ingestZip(zip: Uint8Array, opts: IngestOptions): Promise<IngestResult> {
  if (!/^[A-Za-z0-9._+-]+$/.test(opts.tag)) throw new IngestError(`Unsafe release tag: ${opts.tag}`);
  const { manifest, layout } = await buildManifest(zip, opts.tag, opts.zipName);
  if (!layout.license) throw new IngestError('Release zip is missing: LICENSE (required when redistributing GPL hex files)');

  const releasesDir = join(opts.outDir, 'releases');
  const releaseDir = join(releasesDir, opts.tag);
  const staging = join(releasesDir, `.staging-${opts.tag}-${process.pid}`);
  rmSync(staging, { recursive: true, force: true });
  mkdirSync(join(staging, 'hex'), { recursive: true });
  try {
    for (const e of manifest.entries) writeFileSync(join(staging, 'hex', e.file), layout.hexFiles.get(e.file)!);
    for (const h of manifest.hexWithoutModel) writeFileSync(join(staging, 'hex', h.file), layout.hexFiles.get(h.file)!);
    const usedReadmes = manifest.entries.filter((e) => e.readme).map((e) => e.readme!.slice('readme/'.length));
    if (usedReadmes.length) {
      mkdirSync(join(staging, 'readme'));
      for (const r of usedReadmes) writeFileSync(join(staging, 'readme', r), layout.readmes.get(r)!);
    }
    writeFileSync(join(staging, 'LICENSE'), layout.license!);
    writeFileSync(join(staging, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

    const old = `${releaseDir}.old-${process.pid}`;
    if (existsSync(releaseDir)) renameSync(releaseDir, old);
    renameSync(staging, releaseDir);
    rmSync(old, { recursive: true, force: true });
  } catch (e) {
    rmSync(staging, { recursive: true, force: true });
    throw e;
  }

  const index = readIndex(opts.outDir);
  const others = index.releases.filter((r) => r.tag !== opts.tag);
  others.push({
    tag: opts.tag,
    releaseDate: manifest.releaseDate,
    hexCount: manifest.entries.length + manifest.hexWithoutModel.length,
    manifest: `releases/${opts.tag}/manifest.json`,
  });
  writeAtomic(join(opts.outDir, 'releases.json'), JSON.stringify({ schema: 1, releases: sortReleasesNewestFirst(others) }, null, 2) + '\n');

  return { manifest, releaseDir };
}
