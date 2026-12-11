import { UPDI_DEVICES } from '../../vendor/webupdi/devices';
import type { Mcu, UpdiMcu } from '../lib/mcu';

/**
 * Memory sections of a backup. `userrow` exists only on UPDI parts, `lock` (the ISP lock
 * byte) only on ISP parts; a memory map lists the sections its MCU has in `sections`.
 */
export type Section = 'flash' | 'eeprom' | 'fuses' | 'userrow' | 'lock';
export const SECTIONS: readonly Section[] = ['flash', 'eeprom', 'fuses', 'userrow', 'lock'];

export type Protocol = 'updi' | 'isp';

export interface Region {
  address: number;
  size: number;
}

export interface MemoryMap {
  mcu: Mcu;
  protocol: Protocol;
  deviceId: number;
  flashPageSize: number;
  /**
   * EEPROM write unit (add-eeprom-editor D6): one EEPROM write must not cross it. UPDI: WebUPDI's
   * `eeprom_page_size` (attiny1616 32, avr32dd20 1); ISP: the datasheet EEPROM page (4).
   */
  eepromPageSize: number;
  /** The sections this MCU has, in backup order. */
  sections: readonly Section[];
  /**
   * Where each section lives. UPDI: data-space address. ISP has no data space: each section
   * has its own commands and starts at 0.
   */
  regions: Partial<Record<Section, Region>> & Record<'flash' | 'eeprom' | 'fuses', Region>;
  /** Factory serial number (SERNUM) in the signature row; read on hardware 2026-12-07. None on ISP parts. */
  serial?: Region;
}

/** Signature row address on both tinyAVR 1-series and AVR DD. */
export const SIGROW_ADDRESS = 0x1100;

/**
 * Fuse locations are not part of WebUPDI's `devices.ts`; they follow the datasheets and
 * avrdude's `fuses` memory (tinyAVR 1-series: FUSE at 0x1280; AVR DD: FUSE at 0x1050).
 */
const FUSES: Record<UpdiMcu, Region> = {
  attiny1616: { address: 0x1280, size: 0x0a },
  avr32dd20: { address: 0x1050, size: 0x10 },
};

/** SERNUM in SIGROW: tinyAVR 1-series SERNUM0–9 at +0x03, AVR DD SERNUM0–15 at +0x10. */
const SERIAL: Record<UpdiMcu, Region> = {
  attiny1616: { address: SIGROW_ADDRESS + 0x03, size: 10 },
  avr32dd20: { address: SIGROW_ADDRESS + 0x10, size: 16 },
};

function build(mcu: UpdiMcu): MemoryMap {
  const d = UPDI_DEVICES[mcu];
  if (!d?.device_id || d.flash_address === undefined || !d.flash_size || !d.flash_page_size
    || d.eeprom_address === undefined || !d.eeprom_size || !d.eeprom_page_size || d.user_row_address === undefined || !d.user_row_size) {
    throw new Error(`Incomplete device data for ${mcu}`);
  }
  return {
    mcu,
    protocol: 'updi',
    deviceId: d.device_id,
    flashPageSize: d.flash_page_size,
    eepromPageSize: d.eeprom_page_size,
    sections: ['flash', 'eeprom', 'fuses', 'userrow'],
    regions: {
      flash: { address: d.flash_address, size: d.flash_size },
      eeprom: { address: d.eeprom_address, size: d.eeprom_size },
      fuses: FUSES[mcu],
      userrow: { address: d.user_row_address, size: d.user_row_size },
    },
    serial: SERIAL[mcu],
  };
}

/**
 * ISP parts (design D3 of add-isp-usbasp), from avrdude's part database and the datasheets.
 * attiny1634 was confirmed on hardware in spike part 2 (2026-12-11); attiny85 is still assumed.
 * Fuses are 3 bytes (low, high, extended), lock is 1 byte. No user row, no serial number.
 */
function ispMap(mcu: Mcu, deviceId: number, flashSize: number, flashPageSize: number, eepromSize: number): MemoryMap {
  return {
    mcu,
    protocol: 'isp',
    deviceId,
    flashPageSize,
    eepromPageSize: 4,
    sections: ['flash', 'eeprom', 'fuses', 'lock'],
    regions: {
      flash: { address: 0, size: flashSize },
      eeprom: { address: 0, size: eepromSize },
      fuses: { address: 0, size: 3 },
      lock: { address: 0, size: 1 },
    },
  };
}

export const MEMORY_MAPS: Record<Mcu, MemoryMap> = {
  attiny1616: build('attiny1616'),
  avr32dd20: build('avr32dd20'),
  attiny85: ispMap('attiny85', 0x1e930b, 0x2000, 64, 512),
  attiny1634: ispMap('attiny1634', 0x1e9412, 0x4000, 32, 256),
};

/** Region of a section the MCU has; throws for a section it does not have. */
export function regionOf(map: MemoryMap, section: Section): Region {
  const r = map.regions[section];
  if (!r) throw new Error(`${map.mcu} has no ${section} section`);
  return r;
}

export function signatureToId(sig: Uint8Array): number {
  return (sig[0] << 16) | (sig[1] << 8) | sig[2];
}

export function formatSignature(sig: Uint8Array): string {
  return [...sig.subarray(0, 3)].map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');
}

/**
 * Serial number bytes as uppercase hex without spaces; null when the row is blank
 * (all 0xFF or all 0x00), i.e. the chip cannot be identified.
 */
export function formatSerial(bytes: Uint8Array): string | null {
  if (bytes.length === 0 || bytes.every((b) => b === 0xff) || bytes.every((b) => b === 0x00)) return null;
  return [...bytes].map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join('');
}

/** Supported MCU for a signature, or null. */
export function mcuForSignature(sig: Uint8Array): Mcu | null {
  const id = signatureToId(sig);
  for (const map of Object.values(MEMORY_MAPS)) if (map.deviceId === id) return map.mcu;
  return null;
}

/** Any UPDI device name WebUPDI knows for a signature (for "not supported" messages). */
export function knownDeviceName(sig: Uint8Array): string | null {
  const id = signatureToId(sig);
  for (const [name, info] of Object.entries(UPDI_DEVICES)) if (info.device_id === id) return name;
  return null;
}

/** Split an EEPROM write at `offset` so that no piece crosses a `pageSize` boundary. */
export function eepromChunks(offset: number, data: Uint8Array, pageSize: number): { offset: number; bytes: Uint8Array }[] {
  const out: { offset: number; bytes: Uint8Array }[] = [];
  let i = 0;
  while (i < data.length) {
    const at = offset + i;
    const n = Math.min(pageSize - (at % pageSize), data.length - i);
    out.push({ offset: at, bytes: data.slice(i, i + n) });
    i += n;
  }
  return out;
}
