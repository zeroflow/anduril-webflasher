/**
 * USBasp programmer over WebUSB (change add-isp-usbasp, design D4; writes: add-isp-flashing).
 *
 * Written from the USBasp protocol (vendor control requests), not from avrdude's or the
 * USBasp firmware's code. Behaviour of the old Hank-kit firmware measured in the spike
 * (design "Spike results"): GETCAPABILITIES and SETISPSCK answer `ok` with 0 bytes, and the
 * target needs a pause after CONNECT before ENABLEPROG succeeds.
 */
import type { Mcu } from '../lib/mcu';
import { eepromChunks, MEMORY_MAPS, mcuForSignature, regionOf, type Section } from './memory-map';
import { AdapterError, NoDeviceError, type ConnectResult, type Programmer } from './programmer';

export const USBASP_VENDOR_ID = 0x16c0;
export const USBASP_PRODUCT_ID = 0x05dc;
export const USBASP_FILTER = { vendorId: USBASP_VENDOR_ID, productId: USBASP_PRODUCT_ID };

export const REQ = {
  CONNECT: 1,
  DISCONNECT: 2,
  TRANSMIT: 3,
  READFLASH: 4,
  ENABLEPROG: 5,
  WRITEFLASH: 6,
  READEEPROM: 7,
  WRITEEEPROM: 8,
  SETISPSCK: 10,
  GETCAPABILITIES: 127,
} as const;

/** Bytes per READFLASH / READEEPROM transfer. */
export const READ_BLOCK = 200;
/** Pause after CONNECT, then the retry pauses before ENABLEPROG (spike: 0 ms failed, 20 ms worked). */
export const ENABLE_PAUSES_MS = [50, 100, 300] as const;

/** WRITEFLASH block flags (high byte of wIndex, low nibble). */
export const BLOCKFLAG = { FIRST: 1, LAST: 2 } as const;

/**
 * Pause after the chip erase instruction (add-isp-flashing D1): datasheet tWD_ERASE
 * (attiny85 4.5 ms, attiny1634 9 ms) with margin. Unknown parts get the longer one.
 */
export const ERASE_PAUSE_MS: Partial<Record<Mcu, number>> = { attiny85: 10, attiny1634: 20 };
const ERASE_PAUSE_DEFAULT_MS = 20;

/** What the driver uses of a WebUSB `USBDevice` (kept minimal so tests can mock it). */
export interface UsbDeviceLike {
  readonly opened: boolean;
  readonly configuration: unknown | null;
  open(): Promise<void>;
  close(): Promise<void>;
  selectConfiguration(value: number): Promise<void>;
  claimInterface(n: number): Promise<void>;
  releaseInterface(n: number): Promise<void>;
  controlTransferIn(
    setup: { requestType: 'vendor'; recipient: 'device'; request: number; value: number; index: number },
    length: number,
  ): Promise<{ status: string; data?: DataView }>;
  controlTransferOut(
    setup: { requestType: 'vendor'; recipient: 'device'; request: number; value: number; index: number },
    data: Uint8Array,
  ): Promise<{ status: string; bytesWritten: number }>;
}

const sleepMs = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** The USBasp's vendor requests, one method each. */
export class UsbaspTransport {
  constructor(readonly device: UsbDeviceLike, private sleep: (ms: number) => Promise<void> = sleepMs) {}

  async open(): Promise<void> {
    if (!this.device.opened) await this.device.open();
    if (this.device.configuration === null) await this.device.selectConfiguration(1);
    await this.device.claimInterface(0);
  }

  async close(): Promise<void> {
    try { await this.device.releaseInterface(0); } catch { /* not claimed or gone */ }
    try { await this.device.close(); } catch { /* already closed or gone */ }
  }

  /** One vendor IN request; a status other than `ok` (stall, babble) throws. */
  async request(request: number, value = 0, index = 0, length = 4): Promise<Uint8Array> {
    const r = await this.device.controlTransferIn({ requestType: 'vendor', recipient: 'device', request, value, index }, length);
    if (r.status !== 'ok') throw new Error(`USBasp request ${request} failed (${r.status})`);
    const d = r.data;
    return d ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(0);
  }

  async connect(): Promise<void> {
    await this.request(REQ.CONNECT);
  }

  async disconnect(): Promise<void> {
    await this.request(REQ.DISCONNECT);
  }

  /** ENABLEPROG: true when the target answered (programming mode). */
  async enableProg(): Promise<boolean> {
    const r = await this.request(REQ.ENABLEPROG, 0, 0, 1);
    return r.length >= 1 && r[0] === 0;
  }

  /** CONNECT, pause, ENABLEPROG; on no answer DISCONNECT and retry after a longer pause. */
  async enterProgmode(pauses: readonly number[] = ENABLE_PAUSES_MS): Promise<boolean> {
    for (const pause of pauses) {
      await this.connect();
      await this.sleep(pause);
      if (await this.enableProg()) return true;
      await this.disconnect();
    }
    return false;
  }

  /** One 4-byte ISP instruction; returns the 4th byte the target shifted out. */
  async transmit(b0: number, b1: number, b2: number, b3: number): Promise<number> {
    const r = await this.request(REQ.TRANSMIT, b0 | (b1 << 8), b2 | (b3 << 8), 4);
    if (r.length < 4) throw new Error(`USBasp ISP transmit returned ${r.length} of 4 bytes`);
    return r[3];
  }

  /** READFLASH / READEEPROM in blocks of at most `READ_BLOCK` bytes, address in wValue. */
  async readMemory(kind: 'flash' | 'eeprom', offset: number, size: number): Promise<Uint8Array> {
    const req = kind === 'flash' ? REQ.READFLASH : REQ.READEEPROM;
    const out = new Uint8Array(size);
    for (let off = 0; off < size; off += READ_BLOCK) {
      const n = Math.min(READ_BLOCK, size - off);
      const addr = offset + off;
      if (addr + n > 0x10000) throw new Error('Addresses above 64 KiB need SETLONGADDRESS (not needed for attiny85/1634)');
      const chunk = await this.request(req, addr, 0, n);
      if (chunk.length !== n) throw new Error(`Short ${kind} read at 0x${addr.toString(16)} (${chunk.length}/${n} bytes)`);
      out.set(chunk, off);
    }
    return out;
  }

  /**
   * WRITEFLASH of one whole page at byte address `address` (add-isp-flashing D2): wValue is the
   * address, wIndex low byte the page size, high byte the block flags FIRST | LAST plus the page
   * size bits 8–11 in the upper nibble. With LAST the firmware writes the page and waits for it.
   */
  async writeFlashPage(address: number, page: Uint8Array): Promise<void> {
    if (address < 0 || address + page.length > 0x10000) throw new Error('Addresses above 64 KiB need SETLONGADDRESS (not needed for attiny85/1634)');
    const size = page.length;
    const index = (size & 0xff) | (((BLOCKFLAG.FIRST | BLOCKFLAG.LAST) + ((size & 0xf00) >> 4)) << 8);
    const r = await this.device.controlTransferOut(
      { requestType: 'vendor', recipient: 'device', request: REQ.WRITEFLASH, value: address, index }, page);
    if (r.status !== 'ok') throw new Error(`USBasp flash write at 0x${address.toString(16)} failed (${r.status})`);
    if (r.bytesWritten !== size) throw new Error(`Short flash write at 0x${address.toString(16)} (${r.bytesWritten}/${size} bytes)`);
  }

  /**
   * WRITEEEPROM at byte address `address` (add-eeprom-editor D6): wValue is the address, the data
   * goes in the transfer; the firmware writes byte by byte and waits for each (as avrdude's
   * `usbasp` EEPROM write). Not yet confirmed on hardware: task 6.3.
   */
  async writeEeprom(address: number, data: Uint8Array): Promise<void> {
    if (address < 0 || address + data.length > 0x10000) throw new Error('EEPROM address out of range');
    const r = await this.device.controlTransferOut(
      { requestType: 'vendor', recipient: 'device', request: REQ.WRITEEEPROM, value: address, index: 0 }, data);
    if (r.status !== 'ok') throw new Error(`USBasp EEPROM write at 0x${address.toString(16)} failed (${r.status})`);
    if (r.bytesWritten !== data.length) throw new Error(`Short EEPROM write at 0x${address.toString(16)} (${r.bytesWritten}/${data.length} bytes)`);
  }

  /** GETCAPABILITIES; null when the firmware does not support it (old firmware: empty `ok`). */
  async capabilities(): Promise<number | null> {
    try {
      const r = await this.request(REQ.GETCAPABILITIES, 0, 0, 4);
      return r.length >= 4 ? (r[0] | (r[1] << 8) | (r[2] << 16) | (r[3] << 24)) >>> 0 : null;
    } catch {
      return null;
    }
  }

  /** SETISPSCK; false when the firmware does not support it (old firmware: empty `ok`). */
  async setSck(option: number): Promise<boolean> {
    try {
      const r = await this.request(REQ.SETISPSCK, option, 0, 4);
      return r.length >= 1 && r[0] === 0;
    } catch {
      return false;
    }
  }
}

/** ISP instructions (AVR serial programming). */
const ISP = {
  signature: (i: number) => [0x30, 0x00, i, 0x00] as const,
  lfuse: [0x50, 0x00, 0x00, 0x00] as const,
  hfuse: [0x58, 0x08, 0x00, 0x00] as const,
  efuse: [0x50, 0x08, 0x00, 0x00] as const,
  lock: [0x58, 0x00, 0x00, 0x00] as const,
  chipErase: [0xac, 0x80, 0x00, 0x00] as const,
};

/**
 * Read protection: lock mode 3 (LB1 = LB2 = 0) disables verification, i.e. reading flash
 * and EEPROM. Lock mode 2 (LB2 = 0, LB1 = 1) only disables programming; reading still works.
 */
export function isReadProtected(lock: number): boolean {
  return (lock & 0x03) === 0x00;
}

export const TARGET_NOT_ANSWERING =
  'The light does not answer the USBasp. Check that the pogo adapter touches the pads, the battery is out and the cable sits in the USBasp, then press the adapter on and try again.';

export class UsbaspProgrammer implements Programmer {
  readonly protocol = 'isp' as const;
  readonly usb: UsbaspTransport;
  private readonly platform: string | undefined;
  private readonly sleep: (ms: number) => Promise<void>;
  /** The connected part, from its signature (null before connect or for an unknown part). */
  private mcu: Mcu | null = null;

  constructor(device: UsbDeviceLike, opts: { sleep?: (ms: number) => Promise<void>; platform?: string } = {}) {
    this.sleep = opts.sleep ?? sleepMs;
    this.usb = new UsbaspTransport(device, this.sleep);
    this.platform = opts.platform;
  }

  async connect(): Promise<ConnectResult> {
    try {
      await this.usb.open();
    } catch (e) {
      await this.usb.close();
      throw usbaspOpenError(e, this.platform);
    }
    // Optional on newer firmware; the old Hank-kit firmware answers both with an empty `ok`.
    await this.usb.capabilities();
    await this.usb.setSck(0);
    if (!(await this.usb.enterProgmode())) throw new NoDeviceError(TARGET_NOT_ANSWERING);
    const signature = await this.readSignature();
    const lock = await this.usb.transmit(...ISP.lock);
    return { protocol: 'isp', locked: isReadProtected(lock), signature };
  }

  async readSignature(): Promise<Uint8Array> {
    const sig = new Uint8Array(3);
    for (let i = 0; i < 3; i++) sig[i] = await this.usb.transmit(...ISP.signature(i));
    this.mcu = mcuForSignature(sig);
    return sig;
  }

  async readSection(section: Section, mcu: Mcu, offset: number, size: number): Promise<Uint8Array> {
    const r = regionOf(MEMORY_MAPS[mcu], section);
    if (offset < 0 || offset + size > r.size) throw new Error(`${section} read outside ${mcu} ${section} (0x${offset.toString(16)}+${size})`);
    switch (section) {
      case 'flash':
      case 'eeprom':
        return this.usb.readMemory(section, offset, size);
      case 'fuses': {
        const all = new Uint8Array([await this.usb.transmit(...ISP.lfuse), await this.usb.transmit(...ISP.hfuse), await this.usb.transmit(...ISP.efuse)]);
        return all.slice(offset, offset + size);
      }
      case 'lock':
        return new Uint8Array([await this.usb.transmit(...ISP.lock)]).slice(offset, offset + size);
      default:
        throw new Error(`${mcu} has no ${section} section`);
    }
  }

  /** ISP parts have no factory serial number. */
  async readSerial(): Promise<Uint8Array | null> {
    return null;
  }

  /**
   * Chip erase as avrdude does it on a USBasp (add-isp-flashing D1): the erase instruction,
   * the erase pause, then programming mode again with the connect retries. Clears flash,
   * EEPROM (EESAVE not programmed) and the lock bits; fuses stay.
   */
  async chipErase(): Promise<void> {
    await this.usb.transmit(...ISP.chipErase);
    await this.sleep((this.mcu && ERASE_PAUSE_MS[this.mcu]) ?? ERASE_PAUSE_DEFAULT_MS);
    if (!(await this.usb.enterProgmode())) throw new NoDeviceError(TARGET_NOT_ANSWERING);
  }

  /** Write one whole flash page; `address` is the byte address in flash (page aligned). */
  async writeFlashPage(address: number, page: Uint8Array): Promise<void> {
    if (!this.mcu) throw new Error('No supported ISP part connected');
    const pageSize = MEMORY_MAPS[this.mcu].flashPageSize;
    if (page.length !== pageSize || address % pageSize !== 0) {
      throw new Error(`${this.mcu} flash pages are ${pageSize} bytes at page-aligned addresses (got ${page.length} bytes at 0x${address.toString(16)})`);
    }
    if (address + pageSize > MEMORY_MAPS[this.mcu].regions.flash.size) throw new Error(`Page at 0x${address.toString(16)} is outside the ${this.mcu} flash`);
    await this.usb.writeFlashPage(address, page);
  }

  async writeEeprom(mcu: Mcu, offset: number, data: Uint8Array): Promise<void> {
    const map = MEMORY_MAPS[mcu];
    if (offset < 0 || offset + data.length > regionOf(map, 'eeprom').size) throw new Error(`EEPROM write outside the ${mcu} EEPROM (0x${offset.toString(16)}+${data.length})`);
    for (const c of eepromChunks(offset, data, map.eepromPageSize)) await this.usb.writeEeprom(c.offset, c.bytes);
  }

  /** Always releases the ISP lines and the device, even after a failure. */
  async disconnect(): Promise<void> {
    try { await this.usb.disconnect(); } catch { /* device may be gone */ }
    await this.usb.close();
  }
}

/**
 * Page message for a failure to open the USBasp (task 3.3). `platform` is the browser's
 * platform string (e.g. `Windows`, `Linux`, `macOS`).
 */
export function usbaspOpenError(e: unknown, platform?: string): AdapterError {
  const err = e as Error;
  const os = platformKind(platform);
  if (err?.name === 'SecurityError' || (err?.name === 'NetworkError' && /access denied/i.test(err.message))) {
    return new AdapterError(accessDeniedText(os));
  }
  if (err?.name === 'NetworkError' || err?.name === 'InvalidStateError') {
    return new AdapterError(USBASP_BUSY);
  }
  return new AdapterError(`The USBasp could not be opened: ${err?.message ?? String(e)}`);
}

export const USBASP_BUSY =
  'The USBasp is in use by another program or browser tab. Close avrdude or other programs using the USBasp, and other tabs of this page, then try again.';

export const UDEV_RULE = 'SUBSYSTEM=="usb", ATTR{idVendor}=="16c0", ATTR{idProduct}=="05dc", MODE="0660", TAG+="uaccess"';

export type PlatformKind = 'windows' | 'linux' | 'mac' | 'other';

export function platformKind(platform?: string): PlatformKind {
  const p = (platform ?? '').toLowerCase();
  if (p.includes('win')) return 'windows';
  if (p.includes('mac')) return 'mac';
  if (p.includes('linux') || p.includes('android') || p.includes('chrome os') || p.includes('cros')) return 'linux';
  return 'other';
}

function accessDeniedText(os: PlatformKind): string {
  if (os === 'linux') return `The browser may not access the USBasp. Add the udev rule ${UDEV_RULE} (for example in /etc/udev/rules.d/50-usbasp.rules), replug the USBasp and try again.`;
  if (os === 'windows') return 'The browser may not access the USBasp. It needs the WinUSB driver: install it with Zadig (choose USBasp, then WinUSB), replug the USBasp and try again.';
  return 'The browser may not access the USBasp. Replug it and try again; if it still fails, check that no other program uses it.';
}

/**
 * What the USBasp needs on this platform, shown before the chooser opens and again when the
 * chooser was closed without a device (spec isp-flashing "USBasp driver guidance").
 */
export function usbaspDriverNote(platform?: string): string {
  switch (platformKind(platform)) {
    case 'windows':
      return 'On Windows the USBasp needs the WinUSB driver, or the browser does not list it. Install it once with Zadig: Options → List All Devices, choose USBasp, choose WinUSB, Install. avrdude 7 or newer keeps working with WinUSB; avrdude 6 does not.';
    case 'linux':
      return `On Linux the browser needs access to the USBasp: add the udev rule ${UDEV_RULE}, then replug the USBasp.`;
    case 'mac':
      return 'On macOS the USBasp needs no driver.';
    default:
      return `The USBasp needs the WinUSB driver on Windows (install with Zadig) and the udev rule ${UDEV_RULE} on Linux; macOS needs nothing.`;
  }
}

/** The browser's WebUSB, if any (typed locally; see `UsbDeviceLike`). */
export interface UsbLike {
  getDevices(): Promise<UsbDeviceLike[]>;
  requestDevice(options: { filters: { vendorId: number; productId: number }[] }): Promise<UsbDeviceLike>;
}

export function webUsb(): UsbLike | null {
  return typeof navigator !== 'undefined' && 'usb' in navigator ? (navigator as unknown as { usb: UsbLike }).usb : null;
}

export function webUsbSupported(): boolean {
  return webUsb() !== null;
}

/** Granted USBasps that are plugged in. */
export async function grantedUsbasps(usb: UsbLike | null = webUsb()): Promise<UsbDeviceLike[]> {
  if (!usb) return [];
  const all = await usb.getDevices();
  return all.filter((d) => {
    const ids = d as unknown as { vendorId?: number; productId?: number };
    return ids.vendorId === USBASP_VENDOR_ID && ids.productId === USBASP_PRODUCT_ID;
  });
}

/** The browser's platform string for messages. */
export function browserPlatform(): string | undefined {
  if (typeof navigator === 'undefined') return undefined;
  const n = navigator as Navigator & { userAgentData?: { platform?: string } };
  return n.userAgentData?.platform || n.platform || undefined;
}
