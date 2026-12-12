/**
 * Fingerprint index of all upstream releases (add-defaults-match D8): `public/fingerprints.json`.
 *
 *   npm run fingerprints                 # every upstream release
 *   npm run fingerprints -- --out public --cache .cache/fingerprints
 *
 * Downloads each release zip (cached in --cache as <tag>.zip), parses its hex files and writes
 * one fingerprint per hex: entry name, model number, MCU, embedded version string, and length and
 * SHA-256 of the image from address 0. No build. Releases older than 2020-09-27 have no MODELS:
 * their model numbers come from the embedded version string, or else from the entry name in
 * another release's MODELS; the MCU of a release whose MODELS lacks it comes from another
 * release's MODELS by model number (only where all releases agree). Releases that cannot be parsed
 * are listed and left out. Ingest of a new full release adds its fingerprints by itself.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { unzipSync } from 'fflate';
import { UPSTREAM_REPO } from './ingest-lib';
import { modelTable, parseAnyModels, releaseFingerprints, writeFingerprints, type ModelLine, type ModelTable } from './fingerprints-lib';
import type { FingerprintRelease } from '../src/lib/fingerprints';

const { values } = parseArgs({
  options: {
    out: { type: 'string', default: 'public' },
    cache: { type: 'string', default: '.cache/fingerprints' },
  },
});

interface GhRelease {
  tag_name: string;
  assets: { name: string; browser_download_url: string }[];
}

const UA = { 'User-Agent': 'anduril-webflasher-fingerprints' };

async function releases(): Promise<GhRelease[]> {
  const out: GhRelease[] = [];
  const headers: Record<string, string> = { Accept: 'application/vnd.github+json', ...UA };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  for (let page = 1; ; page++) {
    const res = await fetch(`https://api.github.com/repos/${UPSTREAM_REPO}/releases?per_page=100&page=${page}`, { headers });
    if (!res.ok) throw new Error(`GitHub API releases: HTTP ${res.status}`);
    const batch = (await res.json()) as GhRelease[];
    out.push(...batch);
    if (batch.length < 100) return out;
  }
}

async function zipOf(rel: GhRelease, cache: string): Promise<Uint8Array> {
  const file = join(cache, `${rel.tag_name}.zip`);
  if (existsSync(file)) return new Uint8Array(readFileSync(file));
  const asset = rel.assets.find((a) => /^anduril\..+\.zip$/.test(a.name));
  if (!asset) throw new Error(`no anduril.*.zip asset (assets: ${rel.assets.map((a) => a.name).join(', ') || 'none'})`);
  const res = await fetch(asset.browser_download_url, { headers: UA });
  if (!res.ok) throw new Error(`download of ${asset.name}: HTTP ${res.status}`);
  const zip = new Uint8Array(await res.arrayBuffer());
  writeFileSync(file, zip);
  return zip;
}

/** MODELS lines of every release, for older releases whose MODELS is missing or lacks the MCU. */
function allModels(zips: Uint8Array[]): ModelTable {
  const lines: ModelLine[] = [];
  for (const zip of zips) {
    const files = unzipSync(zip, { filter: (f) => f.name.endsWith('/MODELS') || f.name === 'MODELS' });
    for (const text of Object.values(files)) lines.push(...parseAnyModels(new TextDecoder().decode(text)));
  }
  return modelTable(lines);
}

async function main(): Promise<void> {
  mkdirSync(values.cache!, { recursive: true });
  const list = await releases();
  console.log(`${list.length} upstream releases`);
  const zips = new Map<string, Uint8Array>();
  const failed: string[] = [];
  for (const rel of list) {
    try {
      zips.set(rel.tag_name, await zipOf(rel, values.cache!));
    } catch (e) {
      failed.push(`${rel.tag_name}: ${(e as Error).message}`);
    }
  }
  const others = allModels([...zips.values()]);

  const done: FingerprintRelease[] = [];
  let count = 0;
  for (const [tag, zip] of zips) {
    try {
      const { release, problems } = await releaseFingerprints(zip, tag, others);
      done.push(release);
      count += release.hex.length;
      const noVersion = release.hex.filter((h) => !h.version).length;
      const noMcu = release.hex.filter((h) => !h.mcu).length;
      const noModel = release.hex.filter((h) => !h.modelNumber).length;
      console.log(`  ${tag}: ${release.hex.length} hex${noVersion ? `, ${noVersion} without version string` : ''}${noModel ? `, ${noModel} without model number` : ''}${noMcu ? `, ${noMcu} without MCU` : ''}`);
      for (const p of problems) console.log(`    left out: ${p}`);
    } catch (e) {
      failed.push(`${tag}: ${(e as Error).message}`);
    }
  }
  writeFingerprints(values.out!, done);
  console.log(`Wrote ${count} fingerprints of ${done.length} releases to ${join(values.out!, 'fingerprints.json')}`);
  if (failed.length) {
    console.log(`Releases that could not be parsed (${failed.length}):`);
    for (const f of failed) console.log(`  ${f}`);
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
