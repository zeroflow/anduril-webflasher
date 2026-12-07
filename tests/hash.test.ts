import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { sha256, sha256Hex } from '../src/lib/hash';

const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');

describe('pure-JS SHA-256 fallback (pages without crypto.subtle)', () => {
  it('matches known vectors', () => {
    expect(hex(sha256(new Uint8Array()))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(hex(sha256(new TextEncoder().encode('abc')))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('matches node:crypto across block-boundary lengths and a full flash image', () => {
    for (const n of [55, 56, 63, 64, 65, 119, 120, 1000, 16384, 32768]) {
      const data = Uint8Array.from({ length: n }, (_, i) => (i * 31 + 7) & 0xff);
      expect(hex(sha256(data)), String(n)).toBe(createHash('sha256').update(data).digest('hex'));
    }
  });

  it('sha256Hex falls back when crypto.subtle is missing', async () => {
    const orig = Object.getOwnPropertyDescriptor(globalThis, 'crypto')!;
    Object.defineProperty(globalThis, 'crypto', { value: {}, configurable: true });
    try {
      expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    } finally {
      Object.defineProperty(globalThis, 'crypto', orig);
    }
  });
});
