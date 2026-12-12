import { describe, expect, it } from 'vitest';
import { hexDump, unknownBuildIssueUrl } from '../src/lib/issue-link';

describe('unknownBuildIssueUrl', () => {
  const eeprom = Uint8Array.from({ length: 512 }, (_, i) => i & 0xff);
  const url = unknownBuildIssueUrl({
    mcu: 'attiny85', modelNumber: '0111', versionString: '0111.2024-04-20', flashSha256: 'ab'.repeat(32), eeprom, pageVersion: 'abc1234',
    fingerprint: [],
  });

  it('opens the new-issue form of this project with the fields filled in', () => {
    const u = new URL(url);
    expect(`${u.origin}${u.pathname}`).toBe('https://github.com/zeroflow/anduril-webflasher/issues/new');
    expect(u.searchParams.get('title')).toBe('Settings editor: unknown build 0111.2024-04-20');
    const body = u.searchParams.get('body')!;
    for (const s of ['- MCU: attiny85', '- Model number: 0111', '- Version string: 0111.2024-04-20', `- Flash SHA-256: ${'ab'.repeat(32)}`, '- Page version: abc1234', 'EEPROM (512 bytes):', '01F0: F0 F1']) {
      expect(body).toContain(s);
    }
  });

  it('names the fingerprint result, or none, and asks for the backup ZIP (add-defaults-match 6.4)', () => {
    const body = new URL(url).searchParams.get('body')!;
    expect(body).toContain('- Upstream release hex: none');
    expect(body).toMatch(/Please attach the backup ZIP of this light/);
    const found = new URL(unknownBuildIssueUrl({
      mcu: 'attiny1634', modelNumber: '0113', versionString: '0113.2023-10-01', flashSha256: '00', eeprom, pageVersion: 'dev',
      fingerprint: [{ tag: 'r2023-10-01', name: 'hank-emisar-d4v2' }, { tag: 'r2023-10-31', name: 'hank-emisar-d4v2' }],
    })).searchParams.get('body')!;
    expect(found).toContain('- Upstream release hex: hank-emisar-d4v2 (r2023-10-01), hank-emisar-d4v2 (r2023-10-31)');
  });

  it('stays below 8 KB for a 512-byte EEPROM', () => {
    expect(url.length).toBeLessThan(8192);
  });

  it('names a missing version string', () => {
    const u = new URL(unknownBuildIssueUrl({ mcu: 'avr32dd20', modelNumber: null, versionString: null, flashSha256: '00', eeprom: new Uint8Array(1), pageVersion: 'dev', fingerprint: [] }));
    expect(u.searchParams.get('title')).toBe('Settings editor: unknown build (no version string, avr32dd20)');
    expect(u.searchParams.get('body')).toContain('- Version string: none');
  });
});

describe('hexDump', () => {
  it('prints 16 bytes per line with offsets', () => {
    expect(hexDump(Uint8Array.from([0xa5, 0, 1, ...new Array(14).fill(0xff)]))).toBe('0000: A5 00 01 FF FF FF FF FF FF FF FF FF FF FF FF FF\n0010: FF');
  });
});
