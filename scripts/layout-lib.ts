/**
 * Pure helpers of the ingest layout step (add-eeprom-editor, design D1–D3). The build itself
 * runs in the container of `scripts/layout/`; see `layout-build.ts`.
 */
import { parseHexFileName } from '../src/lib/catalog';

/**
 * The upstream commit a release's hex files were built from: the abbreviated hash of a
 * `git describe` name in the hex file names (`anduril.r2026-09-12-1-g66a469d.x.hex` → `66a469d`),
 * else the tag itself. Throws when the hex names disagree.
 */
export function buildCommit(tag: string, hexFiles: string[]): string {
  const commits = new Set<string>();
  for (const f of hexFiles) {
    const p = parseHexFileName(f);
    if (!p) continue;
    const m = /-g([0-9a-f]{7,40})$/.exec(p.release);
    commits.add(m ? m[1] : p.release === tag ? tag : p.release);
  }
  if (commits.size > 1) throw new Error(`hex files name different builds: ${[...commits].join(', ')}`);
  return commits.size ? [...commits][0] : tag;
}

/**
 * Fallback for a build commit that is not published upstream: the tag plus the C version
 * string upstream's `bin/version-string.sh c` would derive from the describe name
 * (`r2026-09-12-1-g66a469d` → `2026-09-12+1`). Null when the hex names carry no describe suffix.
 */
export function describeFallback(hexFiles: string[]): { tag: string; version: string } | null {
  for (const f of hexFiles) {
    const p = parseHexFileName(f);
    const m = p && /^(r(\d{4}-\d{2}-\d{2}))-(\d+)-g[0-9a-f]{7,40}$/.exec(p.release);
    if (m) return { tag: m[1], version: `${m[2]}+${m[3]}` };
  }
  return null;
}
