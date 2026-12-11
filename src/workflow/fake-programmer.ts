import type { Mcu, UpdiMcu } from '../lib/mcu';
import { MEMORY_MAPS, SIGROW_ADDRESS, type MemoryMap, type Protocol, type Section } from './memory-map';
import { NoDeviceError, type ConnectResult, type Programmer } from './programmer';
import { TARGET_NOT_ANSWERING } from './usbasp-programmer';

/**
 * Where the fake keeps each section. UPDI: the real data-space address. ISP parts have no
 * data space; the fake gives each section its own made-up base so one address map holds all.
 */
const ISP_BASE: Record<Section, number> = { flash: 0x0000, eeprom: 0x10000, fuses: 0x20000, lock: 0x30000, userrow: 0x40000 };
const ISP_SIGNATURE = 0x50000;

function fakeAddress(map: MemoryMap, section: Section): number {
  if (map.protocol === 'isp') return ISP_BASE[section];
  const r = map.regions[section];
  if (!r) throw new Error(`${map.mcu} has no ${section} section`);
  return r.address;
}

export interface FakeOptions {
  mcu?: Mcu;
  /** Raw signature, overrides the MCU's signature (for unsupported devices). */
  signature?: [number, number, number];
  locked?: boolean;
  absent?: boolean;
  /** Initial flash content at offset 0. */
  flash?: Uint8Array;
  eeprom?: Uint8Array;
  fuses?: Uint8Array;
  /** ISP lock byte; default 0xFF (no lock bits set). With `locked` the default is 0xFC. */
  lock?: number;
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
 * In-memory UPDI device, or ISP device behind a USBasp for the ISP MCUs. Faults can be
 * injected per operation to exercise the workflow's error paths.
 */
export class FakeProgrammer implements Programmer {
  readonly mem = new Map<number, number>();
  readonly mcu: Mcu;
  readonly protocol: Protocol;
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
  /** EEPROM writes (add-eeprom-editor): `offset:len` per call, in order. */
  eepromWrites: string[] = [];
  /** Throw (connection lost) on the n-th EEPROM write from now (counted from 0). */
  failEepromWriteAfter: number | null = null;
  /** Flip the low bit of the first byte of every EEPROM write (a write that lands wrong). */
  corruptEepromWrites = false;
  /** ISP: chip erase leaves the lock byte as it is (simulates a failed unlock). */
  eraseKeepsLock = false;

  constructor(opts: FakeOptions = {}) {
    this.mcu = opts.mcu ?? 'attiny1616';
    this.locked = opts.locked ?? false;
    this.absent = opts.absent ?? false;
    const map = MEMORY_MAPS[this.mcu];
    this.protocol = map.protocol;
    this.signature = new Uint8Array(opts.signature ?? [(map.deviceId >> 16) & 0xff, (map.deviceId >> 8) & 0xff, map.deviceId & 0xff]);
    const fill = (section: Section, data?: Uint8Array, dflt = 0xff) => {
      const r = map.regions[section];
      if (!r) return;
      const addr = fakeAddress(map, section);
      for (let i = 0; i < r.size; i++) this.mem.set(addr + i, data && i < data.length ? data[i] : dflt);
    };
    fill('flash', opts.flash);
    fill('eeprom', opts.eeprom);
    fill('fuses', opts.fuses, 0x00);
    fill('userrow');
    fill('lock', new Uint8Array([opts.lock ?? (this.locked ? 0xfc : 0xff)]));
    const sigAddress = map.protocol === 'isp' ? ISP_SIGNATURE : SIGROW_ADDRESS;
    for (let i = 0; i < 3; i++) this.mem.set(sigAddress + i, this.signature[i]);
    if (map.serial) this.setSerial(opts.serial ?? DEFAULT_SERIAL[this.mcu as UpdiMcu]);
  }

  private get map(): MemoryMap {
    return MEMORY_MAPS[this.mcu];
  }

  /** Write a serial number into the signature row (test helper: "another chip"). UPDI parts only. */
  setSerial(serial: string | Uint8Array): void {
    const r = this.map.serial;
    if (!r) throw new Error(`${this.mcu} has no serial number`);
    const b = serialBytes(serial);
    for (let i = 0; i < r.size; i++) this.mem.set(r.address + i, i < b.length ? b[i] : 0xff);
  }

  private ensure(): void {
    if (!this.connected) throw new Error('Not connected');
  }

  async connect(): Promise<ConnectResult> {
    this.log.push('connect');
    if (this.absent) throw this.protocol === 'isp' ? new NoDeviceError(TARGET_NOT_ANSWERING) : new NoDeviceError();
    this.connected = true;
    if (this.protocol === 'isp') {
      // ISP reads the signature even on a locked part; the lock byte tells whether memory is readable.
      return { protocol: 'isp', locked: this.locked, signature: new Uint8Array(this.signature) };
    }
    const nvm = this.mcu === 'avr32dd20' ? '2' : '0';
    const family = this.mcu === 'avr32dd20' ? 'AVR' : 'tinyAVR';
    return { protocol: 'updi', family, nvm, locked: this.locked, signature: this.locked ? null : new Uint8Array(this.signature) };
  }

  async readSection(section: Section, mcu: Mcu, offset: number, size: number): Promise<Uint8Array> {
    if (mcu !== this.mcu) throw new Error(`Fake is ${this.mcu}, asked for ${mcu}`);
    return this.read(fakeAddress(this.map, section) + offset, size);
  }

  async readSerial(mcu: Mcu): Promise<Uint8Array | null> {
    const r = MEMORY_MAPS[mcu].serial;
    return r ? this.read(r.address, r.size) : null;
  }

  /** Read from the fake's address map (UPDI: data space). */
  async read(address: number, size: number): Promise<Uint8Array> {
    this.ensure();
    if (this.failReadAfter !== null && this.failReadAfter-- <= 0) {
      this.connected = false;
      this.failReadAfter = null;
      throw new Error('Read timeout');
    }
    // ISP lock bits protect flash and EEPROM; signature, fuses and lock byte stay readable.
    if (this.locked && !(this.protocol === 'isp' && address >= ISP_BASE.fuses)) throw new Error('Device is locked');
    if (this.failSerialRead && address === this.map.serial?.address) throw new Error('Serial read failed');
    this.log.push(`read ${address.toString(16)} ${size}`);
    const out = new Uint8Array(size);
    for (let i = 0; i < size; i++) out[i] = this.mem.get(address + i) ?? 0xff;
    return out;
  }

  async chipErase(): Promise<void> {
    this.ensure();
    this.log.push('chipErase');
    for (const section of ['flash', 'eeprom'] as const) {
      const addr = fakeAddress(this.map, section);
      for (let i = 0; i < this.map.regions[section].size; i++) this.mem.set(addr + i, 0xff);
    }
    // ISP: the erase clears the lock bits unless `eraseKeepsLock` simulates a failed unlock.
    if (this.protocol === 'isp' && !this.eraseKeepsLock) this.mem.set(ISP_BASE.lock, 0xff);
    this.locked = this.protocol === 'isp' && this.eraseKeepsLock;
  }

  async readSignature(): Promise<Uint8Array> {
    return this.read(this.protocol === 'isp' ? ISP_SIGNATURE : SIGROW_ADDRESS, 3);
  }

  async writeEeprom(mcu: Mcu, offset: number, data: Uint8Array): Promise<void> {
    this.ensure();
    if (mcu !== this.mcu) throw new Error(`Fake is ${this.mcu}, asked for ${mcu}`);
    if (this.failEepromWriteAfter !== null && this.failEepromWriteAfter-- <= 0) {
      this.connected = false;
      this.failEepromWriteAfter = null;
      throw new Error('Write timeout');
    }
    const size = this.map.regions.eeprom.size;
    if (offset < 0 || offset + data.length > size) throw new Error('EEPROM write out of range');
    this.eepromWrites.push(`${offset}:${data.length}`);
    this.log.push(`writeEeprom ${offset} ${data.length}`);
    const base = fakeAddress(this.map, 'eeprom');
    for (let i = 0; i < data.length; i++) this.mem.set(base + offset + i, data[i] ^ (this.corruptEepromWrites && i === 0 ? 1 : 0));
  }

  async writeFlashPage(address: number, page: Uint8Array): Promise<void> {
    this.ensure();
    if (this.failWriteAfter !== null && this.failWriteAfter-- <= 0) {
      this.connected = false;
      this.failWriteAfter = null;
      throw new Error(this.protocol === 'isp' ? 'A transfer error has occurred.' : 'No echo received for UPDI command');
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
    return this.region('flash');
  }

  region(section: Section): Uint8Array {
    const r = this.map.regions[section];
    if (!r) throw new Error(`${this.mcu} has no ${section} section`);
    const addr = fakeAddress(this.map, section);
    const out = new Uint8Array(r.size);
    for (let i = 0; i < r.size; i++) out[i] = this.mem.get(addr + i)!;
    return out;
  }
}
