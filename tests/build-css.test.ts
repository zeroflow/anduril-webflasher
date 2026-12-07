/** The built stylesheet must keep light-dark() native so the manual theme switch works. */
import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

describe('production CSS', () => {
  it('keeps light-dark() and does not lower it to a prefers-color-scheme switch', () => {
    const out = mkdtempSync(join(tmpdir(), 'awf-build-'));
    try {
      execFileSync('npx', ['vite', 'build', '--outDir', out, '--logLevel', 'silent'], { cwd: join(__dirname, '..'), stdio: 'pipe' });
      const css = readdirSync(join(out, 'assets')).filter((f) => f.endsWith('.css'))
        .map((f) => readFileSync(join(out, 'assets', f), 'utf8')).join('\n');
      expect(css).toMatch(/--housing:light-dark\(/);
      expect(css).not.toContain('lightningcss-light');
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  }, 60_000);
});
