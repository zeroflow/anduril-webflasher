import { describe, expect, it } from 'vitest';
import { formatSerial, MEMORY_MAPS } from '../src/workflow/memory-map';

const bytes = (hex: string) => new Uint8Array(hex.split(' ').map((h) => parseInt(h, 16)));

describe('serial number region', () => {
  it('matches the SIGROW layout read on hardware', () => {
    expect(MEMORY_MAPS.avr32dd20.serial).toEqual({ address: 0x1110, size: 16 });
    expect(MEMORY_MAPS.attiny1616.serial).toEqual({ address: 0x1103, size: 10 });
  });

  it('formats the DA1K (avr32dd20) read', () => {
    expect(formatSerial(bytes('42 22 53 61 61 00 76 14 01 57 01 58 00 00 00 00'))).toBe('42225361610076140157015800000000');
  });

  it('formats the Stellar X4 (attiny1616) read', () => {
    expect(formatSerial(bytes('30 4F 31 4D 32 43 E1 43 0B 22'))).toBe('304F314D3243E1430B22');
  });

  it('returns null for a blank row', () => {
    expect(formatSerial(new Uint8Array(16).fill(0xff))).toBeNull();
    expect(formatSerial(new Uint8Array(10))).toBeNull();
    expect(formatSerial(new Uint8Array(0))).toBeNull();
  });
});
