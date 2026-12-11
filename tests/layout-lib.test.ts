import { describe, expect, it } from 'vitest';
import { buildCommit, describeFallback } from '../scripts/layout-lib';

describe('buildCommit', () => {
  it('takes the hash of a git describe name', () => {
    expect(buildCommit('r2026-09-12', [
      'anduril.r2026-09-12-1-g66a469d.fireflies-e01.hex',
      'anduril.r2026-09-12-1-g66a469d.hank-noctigon-k9.3.hex',
    ])).toBe('66a469d');
  });
  it('uses the tag when the hex names carry it', () => {
    expect(buildCommit('r2026-10-26', ['anduril.r2026-10-26.hank-lume-x1.hex'])).toBe('r2026-10-26');
  });
  it('uses the tag without hex files', () => {
    expect(buildCommit('r2026-10-26', [])).toBe('r2026-10-26');
  });
  it('refuses mixed builds', () => {
    expect(() => buildCommit('r2026-10-26', ['anduril.r2026-10-26.a.hex', 'anduril.r2026-10-26-2-gabcdef0.b.hex'])).toThrow(/different builds/);
  });
});

describe('describeFallback', () => {
  it('derives tag and C version string from a describe name', () => {
    expect(describeFallback(['anduril.r2026-09-12-1-g66a469d.fireflies-e01.hex'])).toEqual({ tag: 'r2026-09-12', version: '2026-09-12+1' });
  });
  it('is null for plain tags', () => {
    expect(describeFallback(['anduril.r2026-10-26.hank-lume-x1.hex'])).toBeNull();
  });
});
