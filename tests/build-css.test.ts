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

describe('aux LED editor styles (aux-led-editor 3.1, appearance "LED colours are content")', () => {
  const raw = readFileSync(join(__dirname, '..', 'src/ui/styles.css'), 'utf8');
  const START = raw.indexOf('/* tokens:start */');
  const END = raw.indexOf('/* tokens:end */');
  const css = (raw.slice(0, START) + raw.slice(END)).replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
  const aux = rules.filter((r) => /\.aux\b|\.aux-/.test(r.sel));

  it('has rules for segments, sketches and lamps', () => {
    for (const s of ['.aux-sketch', '.aux-lamp .lamp', '.aux-choices.aux-dim']) expect(aux.some((r) => r.sel.includes(s)), s).toBe(true);
    // the segment style is shared with the setting segments (setting-segments D1)
    expect(rules.some((r) => r.sel === '.seg')).toBe(true);
  });

  it('uses no colour role', () => {
    for (const r of aux) expect(r.body, r.sel).not.toMatch(/--accent|--lamp-ok|--lamp-active|--lamp-fault/);
  });

  it('uses the LED colours only in aux rules', () => {
    for (const r of rules.filter((x) => /--led-/.test(x.body))) expect(r.sel).toMatch(/\.aux\b|\.aux-/);
  });
});

describe('setting segment styles (setting-segments 6.1)', () => {
  const raw = readFileSync(join(__dirname, '..', 'src/ui/styles.css'), 'utf8');
  const START = raw.indexOf('/* tokens:start */');
  const END = raw.indexOf('/* tokens:end */');
  const css = (raw.slice(0, START) + raw.slice(END)).replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
  const seg = rules.filter((r) => /\.segs?\b|\.seg-|\.inert-setting/.test(r.sel));

  it('has rules for segments, text-only segments, sketches and settings without effect', () => {
    for (const s of ['.segs', '.seg-text', '.seg-sketch', '.seg-number', '.inert-setting']) expect(seg.some((r) => r.sel.includes(s)), s).toBe(true);
    expect(seg.find((r) => r.sel === '.seg-text')!.body).toMatch(/min-height:\s*2\.25rem/);
  });

  it('uses no colour role and no LED colour', () => {
    for (const r of seg) expect(r.body, r.sel).not.toMatch(/--accent|--lamp-|--led-/);
  });
});
