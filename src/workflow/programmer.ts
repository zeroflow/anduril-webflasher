/**
 * What the workflow needs from a UPDI programmer. Implemented over WebUPDI by
 * `updi-programmer.ts` and by `fake-programmer.ts` for tests.
 *
 * Any method may throw; the workflow treats a thrown error during an operation as a
 * lost or broken connection.
 */
export interface ConnectResult {
  /** SIB family string, e.g. `tinyAVR` or `AVR`. */
  family: string;
  /** SIB NVM version, e.g. `0` (tinyAVR) or `2` (AVR DD). */
  nvm: string;
  /** Lock bits prevent reading memory. */
  locked: boolean;
  /** 3 signature bytes; null when the device is locked. */
  signature: Uint8Array | null;
}

export class NoDeviceError extends Error {
  constructor(message = 'No UPDI device answered') {
    super(message);
    this.name = 'NoDeviceError';
  }
}

export interface Programmer {
  /** Open the port, initialise UPDI, enter programming mode if not locked. */
  connect(): Promise<ConnectResult>;
  /** Read `size` bytes from data space; any size (split internally). */
  read(address: number, size: number): Promise<Uint8Array>;
  /** Chip erase via the UPDI erase key: clears flash (and EEPROM unless EESAVE), unlocks. Re-enters programming mode. */
  chipErase(): Promise<void>;
  /** Signature bytes (needs an unlocked device in programming mode). */
  readSignature(): Promise<Uint8Array>;
  /** Write one full flash page at `address` (page aligned, length = page size). */
  writeFlashPage(address: number, page: Uint8Array): Promise<void>;
  disconnect(): Promise<void>;
}
