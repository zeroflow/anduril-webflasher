/**
 * What the workflow needs from a programmer. Implemented over WebUPDI by
 * `updi-programmer.ts`, over WebUSB for a USBasp by `usbasp-programmer.ts`, and by
 * `fake-programmer.ts` for tests.
 *
 * The workflow asks for memory sections, not addresses (design D2 of add-isp-usbasp):
 * UPDI maps a section to its data-space address, ISP has separate commands per section.
 *
 * Any method may throw; the workflow treats a thrown error during an operation as a
 * lost or broken connection.
 */
import type { Mcu } from '../lib/mcu';
import type { Protocol, Section } from './memory-map';

export interface ConnectResult {
  protocol: Protocol;
  /** Lock bits prevent reading memory. */
  locked: boolean;
  /** 3 signature bytes; null when the device is locked and the signature cannot be read. */
  signature: Uint8Array | null;
  /** UPDI only: SIB family string, e.g. `tinyAVR` or `AVR`. */
  family?: string;
  /** UPDI only: SIB NVM version, e.g. `0` (tinyAVR) or `2` (AVR DD). */
  nvm?: string;
}

export class NoDeviceError extends Error {
  constructor(message = 'No UPDI device answered') {
    super(message);
    this.name = 'NoDeviceError';
  }
}

/**
 * The adapter could not be opened or chosen (access denied, in use, driver missing). Its
 * message is shown as is; `level: 'info'` for guidance such as a closed USBasp chooser.
 */
export class AdapterError extends Error {
  constructor(message: string, readonly level: 'fault' | 'info' = 'fault') {
    super(message);
    this.name = 'AdapterError';
  }
}

export interface Programmer {
  readonly protocol: Protocol;
  /** Open the device, reach the target, enter programming mode if not locked. */
  connect(): Promise<ConnectResult>;
  /** Read `size` bytes of a section of `mcu`, starting `offset` bytes into it; any size (split internally). */
  readSection(section: Section, mcu: Mcu, offset: number, size: number): Promise<Uint8Array>;
  /** Raw factory serial number bytes; null when the MCU has none (ISP parts). */
  readSerial(mcu: Mcu): Promise<Uint8Array | null>;
  /** Chip erase: clears flash (and EEPROM unless EESAVE), unlocks. Re-enters programming mode. */
  chipErase(): Promise<void>;
  /** Signature bytes (needs an unlocked device in programming mode). */
  readSignature(): Promise<Uint8Array>;
  /** Write one full flash page at `address` (UPDI data space; page aligned, length = page size). */
  writeFlashPage(address: number, page: Uint8Array): Promise<void>;
  /**
   * Write `data` into the EEPROM of `mcu` at `offset` bytes into the section (add-eeprom-editor
   * D6). Splits at the MCU's EEPROM page size internally.
   */
  writeEeprom(mcu: Mcu, offset: number, data: Uint8Array): Promise<void>;
  disconnect(): Promise<void>;
}
