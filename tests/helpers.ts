import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
export const REL = join(FIXTURES, 'r2026-10-26');
export const fixture = (...p: string[]) => readFileSync(join(FIXTURES, ...p), 'utf8');
