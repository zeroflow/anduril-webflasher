import { UPDI_DEVICES } from '../../vendor/webupdi/devices';
import type { UpdiMcu } from '../lib/mcu';

export type Section = 'flash' | 'eeprom' | 'fuses' | 'userrow';
export const SECTIONS: readonly Section[] = ['flash', 'eeprom', 'fuses', 'userrow'];

export interface Region {
  address: number;
  size: number;
}

export interface MemoryMap {
  mcu: UpdiMcu;
  deviceId: number;
  flashPageSize: number;
  regions: Record<Section, Region>;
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

function build(mcu: UpdiMcu): MemoryMap {
  const d = UPDI_DEVICES[mcu];
  if (!d?.device_id || d.flash_address === undefined || !d.flash_size || !d.flash_page_size
    || d.eeprom_address === undefined || !d.eeprom_size || d.user_row_address === undefined || !d.user_row_size) {
    throw new Error(`Incomplete device data for ${mcu}`);
  }
  return {
    mcu,
    deviceId: d.device_id,
    flashPageSize: d.flash_page_size,
    regions: {
      flash: { address: d.flash_address, size: d.flash_size },
      eeprom: { address: d.eeprom_address, size: d.eeprom_size },
      fuses: FUSES[mcu],
      userrow: { address: d.user_row_address, size: d.user_row_size },
    },
  };
}

export const MEMORY_MAPS: Record<UpdiMcu, MemoryMap> = {
  attiny1616: build('attiny1616'),
  avr32dd20: build('avr32dd20'),
};

export function signatureToId(sig: Uint8Array): number {
  return (sig[0] << 16) | (sig[1] << 8) | sig[2];
}

export function formatSignature(sig: Uint8Array): string {
  return [...sig.subarray(0, 3)].map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');
}

/** Supported MCU for a signature, or null. */
export function mcuForSignature(sig: Uint8Array): UpdiMcu | null {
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
