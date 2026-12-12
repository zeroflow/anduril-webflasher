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

describe('[?] keys (quiet-explanations, appearance "Explanation keys are quiet")', () => {
  const css = readFileSync(join(__dirname, '..', 'src/ui/styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].includes('.help-key'));

  it('has rules for the key', () => {
    expect(rules.length).toBeGreaterThan(0);
  });

  it('uses no colour role: only ink, housing and the shared focus ring', () => {
    for (const [, sel, body] of rules) {
      expect(body, sel).not.toMatch(/--accent|--lamp-|--ok-ink|--fault-ink|--caution-line/);
    }
  });

  it('is smaller than the action keys', () => {
    const body = rules.find((m) => m[1].trim() === '.help-key')![2];
    expect(body).toMatch(/min-height:\s*0/);
    expect(body).toMatch(/width:\s*1\.15rem/);
  });
});
