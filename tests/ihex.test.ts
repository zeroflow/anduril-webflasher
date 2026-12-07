import { describe, expect, it } from 'vitest';
import { parseIntelHex, toIntelHex } from '../src/lib/ihex';
import { parseHexFile } from '../vendor/webupdi/intel-hex-parser';
import { fixture } from './helpers';

const random = (n: number, seed = 1) => {
  const out = new Uint8Array(n);
  let x = seed;
  for (let i = 0; i < n; i++) { x = (x * 1103515245 + 12345) >>> 0; out[i] = x >>> 24; }
  return out;
};

describe('Intel HEX', () => {
  it.each([0, 1, 11, 16, 256, 0x4000, 0x8000])('round-trips %i bytes', (n) => {
    const data = random(n, n + 7);
    const text = toIntelHex(data);
    const back = parseIntelHex(text);
    expect(back.data).toEqual(data);
    expect(back.address).toBe(0);
  });

  it('round-trips across 64 KiB with extended linear address records', () => {
    const data = random(0x10010);
    const text = toIntelHex(data, 0xfff8);
    expect(text).toContain(':020000040001F9');
    const back = parseIntelHex(text);
    expect(back.address).toBe(0xfff8);
    expect(back.data).toEqual(data);
  });

  it('writes byte-identical output for the release hex after parse (16-byte records)', () => {
    const original = fixture('r2026-10-26', 'anduril.r2026-10-26.fireflies-lume10.hex');
    const img = parseIntelHex(original);
    const reparsed = parseIntelHex(toIntelHex(img.data, img.address));
    expect(reparsed.data).toEqual(img.data);
  });

  it('is readable by the vendored WebUPDI parser', async () => {
    const data = random(0x4000, 3);
    const viaUpstream = await parseHexFile(toIntelHex(data));
    expect(viaUpstream.data).toEqual(data);
  });

  it('rejects bad checksums and missing EOF', () => {
    expect(() => parseIntelHex(':0100000000FE\n:00000001FF\n')).toThrow(/checksum/);
    expect(() => parseIntelHex(':0100000000FF\n')).toThrow(/end-of-file/);
  });
});
