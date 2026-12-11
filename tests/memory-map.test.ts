import { describe, expect, it } from 'vitest';
import { formatSerial, mcuForSignature, MEMORY_MAPS } from '../src/workflow/memory-map';
import { isExperimentalMcu } from '../src/lib/mcu';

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

describe('ISP parts (add-isp-usbasp, design D3)', () => {
  it('detects attiny85 and attiny1634 from their ISP signatures', () => {
    expect(mcuForSignature(bytes('1E 93 0B'))).toBe('attiny85');
    expect(mcuForSignature(bytes('1E 94 12'))).toBe('attiny1634');
  });

  it('has flash, EEPROM, 3 fuse bytes and a lock byte, no user row and no serial', () => {
    expect(MEMORY_MAPS.attiny85).toMatchObject({
      protocol: 'isp', flashPageSize: 64, sections: ['flash', 'eeprom', 'fuses', 'lock'],
      regions: { flash: { address: 0, size: 0x2000 }, eeprom: { address: 0, size: 512 }, fuses: { address: 0, size: 3 }, lock: { address: 0, size: 1 } },
    });
    expect(MEMORY_MAPS.attiny1634).toMatchObject({
      protocol: 'isp', flashPageSize: 32, sections: ['flash', 'eeprom', 'fuses', 'lock'],
      regions: { flash: { address: 0, size: 0x4000 }, eeprom: { address: 0, size: 256 }, fuses: { address: 0, size: 3 }, lock: { address: 0, size: 1 } },
    });
    for (const mcu of ['attiny85', 'attiny1634'] as const) {
      expect(MEMORY_MAPS[mcu].regions.userrow).toBeUndefined();
      expect(MEMORY_MAPS[mcu].serial).toBeUndefined();
    }
  });

  it('keeps the UPDI parts on UPDI with a user row', () => {
    expect(MEMORY_MAPS.attiny1616.protocol).toBe('updi');
    expect(MEMORY_MAPS.attiny1616.sections).toEqual(['flash', 'eeprom', 'fuses', 'userrow']);
  });

  it('marks the ISP parts experimental until the hardware checks pass', () => {
    expect(isExperimentalMcu('attiny85')).toBe(true);
    expect(isExperimentalMcu('attiny1634')).toBe(true);
    expect(isExperimentalMcu('attiny1616')).toBe(false);
  });
});
