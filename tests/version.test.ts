import { describe, expect, it } from 'vitest';
import { decodeModelNumber, extractVersion, releaseDate } from '../src/lib/version';
import { parseIntelHex } from '../src/lib/ihex';
import { fixture } from './helpers';

const enc = (s: string) => new TextEncoder().encode(s);
const flashWith = (...strings: string[]) => {
  const parts = [new Uint8Array([0x0c, 0x94, 0x31, 0x00])];
  for (const s of strings) parts.push(enc(s), new Uint8Array([0x00, 0xff, 0x12]));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};

describe('extractVersion', () => {
  it('finds 0453.2026-10-26 in the fireflies-lume10 release hex', () => {
    const { data } = parseIntelHex(fixture('r2026-10-26', 'anduril.r2026-10-26.fireflies-lume10.hex'));
    const r = extractVersion(data);
    expect(r.status).toBe('found');
    if (r.status !== 'found') return;
    expect(r.version).toMatchObject({ modelNumber: '0453', buildDate: '2026-10-26', isDevBuild: false });
  });

  it('decodes a-f encoded as :;<=>? (1632==20 -> 1632dd20)', () => {
    const { data } = parseIntelHex(fixture('r2026-10-26', 'anduril.r2026-10-26.thefreeman-avr32dd20-devkit.hex'));
    const r = extractVersion(data);
    expect(r.status).toBe('found');
    if (r.status !== 'found') return;
    expect(r.version.raw).toBe('1632==20.2026-10-26');
    expect(r.version.modelNumber).toBe('1632dd20');
    expect(decodeModelNumber('0:;<=>?')).toBe('0abcdef');
  });

  it('recognises development builds', () => {
    const r = extractVersion(flashWith('0452.2025-07-07+158#1'));
    expect(r.status).toBe('found');
    if (r.status !== 'found') return;
    expect(r.version).toEqual({
      raw: '0452.2025-07-07+158#1', modelNumber: '0452', buildDate: '2025-07-07', devSuffix: '+158#1', isDevBuild: true,
    });
  });

  it('returns none when no version string exists', () => {
    expect(extractVersion(flashWith('hello', 'Anduril')).status).toBe('none');
    expect(extractVersion(new Uint8Array(0)).status).toBe('none');
  });

  it('returns ambiguous for several distinct strings, ignores duplicates', () => {
    expect(extractVersion(flashWith('0453.2026-10-26', '0453.2026-10-26')).status).toBe('found');
    const r = extractVersion(flashWith('0453.2026-10-26', '0451.2025-01-01'));
    expect(r.status).toBe('ambiguous');
    expect(r.candidates.map((c) => c.modelNumber)).toEqual(['0453', '0451']);
  });

  it('does not start a match in the middle of a longer run of model characters', () => {
    expect(extractVersion(flashWith('123456789.2026-10-26')).status).toBe('none');
  });

  it('parses release dates from tags', () => {
    expect(releaseDate('r2026-10-26')).toBe('2026-10-26');
    expect(releaseDate('r2026-09-12+1')).toBe('2026-09-12');
    expect(releaseDate('nightly')).toBeNull();
  });
});

describe('extractVersion: empty flash', () => {
  it('reports an all-0xFF image as empty (DA1K after a failed write, 2026-12-07)', async () => {
    const { createHash } = await import('node:crypto');
    const img = new Uint8Array(0x8000).fill(0xff);
    expect(createHash('sha256').update(img).digest('hex')).toBe('2d864c0b789a43214eee8524d3182075125e5ca2cd527f3582ec87ffd94076bc');
    expect(extractVersion(img)).toEqual({ status: 'empty', candidates: [] });
  });

  it('does not report an image with any non-0xFF byte as empty', () => {
    const img = new Uint8Array(0x8000).fill(0xff);
    img[0x4000] = 0x00;
    expect(extractVersion(img).status).toBe('none');
  });
});
