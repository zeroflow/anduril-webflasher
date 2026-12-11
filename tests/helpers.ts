import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import type { EepromLayout } from '../src/lib/manifest';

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
