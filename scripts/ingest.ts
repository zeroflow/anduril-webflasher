/**
 * Ingest an Anduril release into public/ (see ingest-lib.ts).
 *
 *   npm run ingest                      # newest upstream release, skip if already ingested
 *   npm run ingest -- --tag r2026-10-26 # a specific release
 *   npm run ingest -- --tag r2026-10-26 --zip ./anduril.r2026-10-26.zip   # offline
 *   npm run ingest -- --force           # re-ingest even if present
 *   npm run ingest -- --tag r2026-10-26 --layouts-only   # (re)build only the EEPROM layouts
 *   npm run ingest -- --no-layouts      # skip the layout step (no Docker needed)
 *   npm run ingest -- --tag r2026-10-26 --combined-only  # rederive only the combined settings layout
 *
 * The layout step (add-eeprom-editor) builds the release in Docker (scripts/layout/); its
 * clone and DFPs are cached in --layout-cache (default .cache/layout). A failing layout step
 * leaves entries without layouts and does not fail the ingest.
 *
 * Writes `changed=true|false` and `tag=<tag>` to $GITHUB_OUTPUT when set.
 */
import { appendFileSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { parseArgs } from 'node:util';
import { join } from 'node:path';
import { IngestError, UPSTREAM_REPO, ingestZip, readIndex } from './ingest-lib';
import { COMBINED_FILE, DockerLayoutBuilder, addCombinedLayout, addLayouts, layoutReport } from './layout-build';

interface GhRelease {
  tag_name: string;
  assets: { name: string; browser_download_url: string }[];
}

const { values } = parseArgs({
  options: {
    tag: { type: 'string' },
    zip: { type: 'string' },
    out: { type: 'string', default: 'public' },
    force: { type: 'boolean', default: false },
    'layouts-only': { type: 'boolean', default: false },
    'no-layouts': { type: 'boolean', default: false },
    'combined-only': { type: 'boolean', default: false },
    'layout-cache': { type: 'string', default: '.cache/layout' },
  },
});

function output(key: string, value: string): void {
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${value}\n`);
}

async function gh<T>(path: string): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/vnd.github+json', 'User-Agent': 'anduril-webflasher-ingest' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(`https://api.github.com${path}`, { headers });
  if (!res.ok) throw new IngestError(`GitHub API ${path}: HTTP ${res.status}`);
  return (await res.json()) as T;
}

async function layouts(releaseDir: string): Promise<void> {
  console.log('Building EEPROM layouts ...');
  const s = await addLayouts(releaseDir, new DockerLayoutBuilder(values['layout-cache']!));
  for (const line of layoutReport(s)) console.log(line);
}

async function main(): Promise<void> {
  const outDir = values.out!;
  let tag = values.tag;

  if (values['combined-only']) {
    if (!tag) throw new IngestError('--combined-only needs --tag');
    if (!readIndex(outDir).releases.some((r) => r.tag === tag)) throw new IngestError(`Release ${tag} is not ingested`);
    const n = addCombinedLayout(join(outDir, 'releases', tag));
    console.log(n ? `Combined settings layout: ${COMBINED_FILE} over ${n} layouts` : 'No layouts; no combined settings layout');
    output('changed', 'true');
    output('tag', tag);
    return;
  }
  if (values['layouts-only']) {
    if (!tag) throw new IngestError('--layouts-only needs --tag');
    if (!readIndex(outDir).releases.some((r) => r.tag === tag)) throw new IngestError(`Release ${tag} is not ingested`);
    await layouts(join(outDir, 'releases', tag));
    output('changed', 'true');
    output('tag', tag);
    return;
  }
  let zip: Uint8Array;
  let zipName: string;

  if (values.zip) {
    if (!tag) throw new IngestError('--zip needs --tag');
    zip = new Uint8Array(readFileSync(values.zip));
    zipName = basename(values.zip);
  } else {
    const rel = await gh<GhRelease>(
      tag ? `/repos/${UPSTREAM_REPO}/releases/tags/${encodeURIComponent(tag)}` : `/repos/${UPSTREAM_REPO}/releases/latest`,
    );
    tag = rel.tag_name;
    if (!values.force && readIndex(outDir).releases.some((r) => r.tag === tag)) {
      console.log(`Release ${tag} is already ingested; nothing to do.`);
      output('changed', 'false');
      output('tag', tag);
      return;
    }
    const asset = rel.assets.find((a) => /^anduril\..+\.zip$/.test(a.name));
    if (!asset) throw new IngestError(`Release ${tag} has no anduril.*.zip asset (assets: ${rel.assets.map((a) => a.name).join(', ') || 'none'})`);
    console.log(`Downloading ${asset.name} ...`);
    const res = await fetch(asset.browser_download_url, { headers: { 'User-Agent': 'anduril-webflasher-ingest' } });
    if (!res.ok) throw new IngestError(`Download of ${asset.name} failed: HTTP ${res.status}`);
    zip = new Uint8Array(await res.arrayBuffer());
    zipName = asset.name;
  }

  const { manifest, releaseDir } = await ingestZip(zip, { tag: tag!, zipName, outDir });
  const verified = manifest.entries.filter((e) => e.verified).length;
  console.log(`Ingested ${tag} into ${releaseDir}`);
  console.log(`  hex entries:        ${manifest.entries.length} (${verified} verified)`);
  console.log(`  models without hex: ${manifest.modelsWithoutHex.map((m) => m.name).join(', ') || '-'}`);
  console.log(`  hex without model:  ${manifest.hexWithoutModel.map((h) => h.file).join(', ') || '-'}`);
  for (const e of manifest.entries.filter((x) => !x.verified)) {
    console.warn(`  WARNING: ${e.file}: embedded model ${e.embeddedModelNumber ?? 'none'} != MODELS ${e.modelNumber}`);
  }
  if (!values['no-layouts']) await layouts(releaseDir);
  output('changed', 'true');
  output('tag', tag!);
}

main().catch((e: unknown) => {
  console.error(e instanceof IngestError ? `Ingest failed: ${e.message}` : e);
  process.exit(1);
});
