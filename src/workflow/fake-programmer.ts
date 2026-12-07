import type { UpdiMcu } from '../lib/mcu';
import { MEMORY_MAPS, SIGROW_ADDRESS } from './memory-map';
import { NoDeviceError, type ConnectResult, type Programmer } from './programmer';

export interface FakeOptions {
  mcu?: UpdiMcu;
  /** Raw signature, overrides the MCU's signature (for unsupported devices). */
  signature?: [number, number, number];
  locked?: boolean;
  absent?: boolean;
  /** Initial flash content at offset 0. */
  flash?: Uint8Array;
  eeprom?: Uint8Array;
  fuses?: Uint8Array;
  /**
   * Serial number in the signature row: hex string or bytes, padded with 0xFF to the
   * MCU's SERNUM size. Defaults to a fixed serial per MCU (`DEFAULT_SERIAL`).
   */
  serial?: string | Uint8Array;
}

/** Default fake serial numbers (made up, not real chips). */
export const DEFAULT_SERIAL: Record<UpdiMcu, string> = {
  attiny1616: '46414B4531363136AA01',
  avr32dd20: '46414B45333244443230AA0100000000',
};

/** Hex string (spaces allowed) to bytes. */
export function serialBytes(serial: string | Uint8Array): Uint8Array {
  if (serial instanceof Uint8Array) return serial;
  const clean = serial.replace(/\s+/g, '');
  if (!/^([0-9a-fA-F]{2})*$/.test(clean)) throw new Error(`Invalid serial hex: ${serial}`);
  return new Uint8Array(clean.match(/../g)?.map((h) => parseInt(h, 16)) ?? []);
}

/**
 * In-memory UPDI device. Faults can be injected per operation to exercise the
 * workflow's error paths.
 */
export class FakeProgrammer implements Programmer {
  readonly mem = new Map<number, number>();
  readonly mcu: UpdiMcu;
  locked: boolean;
  absent: boolean;
  connected = false;
  signature: Uint8Array;
  log: string[] = [];

  /** Throw (as if the cable was pulled) on the n-th read/write call from now. */
  failReadAfter: number | null = null;
  failWriteAfter: number | null = null;
  /** Reads of the serial number region throw (connection stays up). */
  failSerialRead = false;
  /** Flip a bit in every written page at this offset (simulates a bad write). */
  corruptWrites = false;

  constructor(opts: FakeOptions = {}) {
    this.mcu = opts.mcu ?? 'attiny1616';
    this.locked = opts.locked ?? false;
    this.absent = opts.absent ?? false;
    const map = MEMORY_MAPS[this.mcu];
    this.signature = new Uint8Array(opts.signature ?? [(map.deviceId >> 16) & 0xff, (map.deviceId >> 8) & 0xff, map.deviceId & 0xff]);
    const fill = (addr: number, size: number, data?: Uint8Array, dflt = 0xff) => {
      for (let i = 0; i < size; i++) this.mem.set(addr + i, data && i < data.length ? data[i] : dflt);
    };
    fill(map.regions.flash.address, map.regions.flash.size, opts.flash);
    fill(map.regions.eeprom.address, map.regions.eeprom.size, opts.eeprom);
    fill(map.regions.fuses.address, map.regions.fuses.size, opts.fuses, 0x00);
    fill(map.regions.userrow.address, map.regions.userrow.size);
    for (let i = 0; i < 3; i++) this.mem.set(SIGROW_ADDRESS + i, this.signature[i]);
    this.setSerial(opts.serial ?? DEFAULT_SERIAL[this.mcu]);
  }

  /** Write a serial number into the signature row (test helper: "another chip"). */
  setSerial(serial: string | Uint8Array): void {
    const r = MEMORY_MAPS[this.mcu].serial;
    const b = serialBytes(serial);
    for (let i = 0; i < r.size; i++) this.mem.set(r.address + i, i < b.length ? b[i] : 0xff);
  }

  private ensure(): void {
    if (!this.connected) throw new Error('Not connected');
  }

  async connect(): Promise<ConnectResult> {
    this.log.push('connect');
    if (this.absent) throw new NoDeviceError();
    this.connected = true;
    const nvm = this.mcu === 'avr32dd20' ? '2' : '0';
    const family = this.mcu === 'avr32dd20' ? 'AVR' : 'tinyAVR';
    return { family, nvm, locked: this.locked, signature: this.locked ? null : new Uint8Array(this.signature) };
  }

  async read(address: number, size: number): Promise<Uint8Array> {
    this.ensure();
    if (this.failReadAfter !== null && this.failReadAfter-- <= 0) {
      this.connected = false;
      this.failReadAfter = null;
      throw new Error('Read timeout');
    }
    if (this.locked) throw new Error('Device is locked');
    if (this.failSerialRead && address === MEMORY_MAPS[this.mcu].serial.address) throw new Error('Serial read failed');
    this.log.push(`read ${address.toString(16)} ${size}`);
    const out = new Uint8Array(size);
    for (let i = 0; i < size; i++) out[i] = this.mem.get(address + i) ?? 0xff;
    return out;
  }

  async chipErase(): Promise<void> {
    this.ensure();
    this.log.push('chipErase');
    const map = MEMORY_MAPS[this.mcu];
    for (const r of [map.regions.flash, map.regions.eeprom]) {
      for (let i = 0; i < r.size; i++) this.mem.set(r.address + i, 0xff);
    }
    this.locked = false;
  }

  async readSignature(): Promise<Uint8Array> {
    return this.read(SIGROW_ADDRESS, 3);
  }

  async writeFlashPage(address: number, page: Uint8Array): Promise<void> {
    this.ensure();
    if (this.failWriteAfter !== null && this.failWriteAfter-- <= 0) {
      this.connected = false;
      this.failWriteAfter = null;
      throw new Error('No echo received for UPDI command');
    }
    this.log.push(`write ${address.toString(16)} ${page.length}`);
    for (let i = 0; i < page.length; i++) this.mem.set(address + i, page[i] ^ (this.corruptWrites && i === 0 ? 1 : 0));
  }

  async disconnect(): Promise<void> {
    this.log.push('disconnect');
    this.connected = false;
  }

  /** Flash content from offset 0 (test helper). */
  flashImage(): Uint8Array {
    const r = MEMORY_MAPS[this.mcu].regions.flash;
    const out = new Uint8Array(r.size);
    for (let i = 0; i < r.size; i++) out[i] = this.mem.get(r.address + i)!;
    return out;
  }

  region(section: 'eeprom' | 'fuses'): Uint8Array {
    const r = MEMORY_MAPS[this.mcu].regions[section];
    const out = new Uint8Array(r.size);
    for (let i = 0; i < r.size; i++) out[i] = this.mem.get(r.address + i)!;
    return out;
  }
}
