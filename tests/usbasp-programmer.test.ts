import { describe, expect, it } from 'vitest';
import {
  BLOCKFLAG, isReadProtected, platformKind, REQ, TARGET_NOT_ANSWERING, USBASP_BUSY, UsbaspProgrammer, UsbaspTransport,
  usbaspDriverNote, usbaspOpenError, grantedUsbasps, type UsbDeviceLike,
} from '../src/workflow/usbasp-programmer';
import { AdapterError, NoDeviceError } from '../src/workflow/programmer';

interface Call { request: number; value: number; index: number; length: number; out?: Uint8Array }

/**
 * A USBasp with an ISP target behind it, answering like the old Hank-kit firmware
 * measured in the spike: GETCAPABILITIES and SETISPSCK give `ok` with 0 bytes.
 */
class MockUsbasp implements UsbDeviceLike {
  opened = false;
  configuration: unknown | null = null;
  claimed = false;
  calls: Call[] = [];
  flash = new Uint8Array(0x4000).map((_, i) => i & 0xff);
  eeprom = new Uint8Array(256).map((_, i) => 255 - (i & 0xff));
  signature = [0x1e, 0x94, 0x12];
  fuses = { l: 0xe2, h: 0xde, e: 0xff };
  lock = 0xff;
  /** ENABLEPROG answers in order; the last one repeats. */
  enableAnswers = [0];
  /** Answer GETCAPABILITIES with 4 bytes (newer firmware). */
  capabilities: number[] | null = null;
  /** Throw on the n-th control transfer (counted from 0). */
  failAt: number | null = null;
  openError: Error | null = null;
  claimError: Error | null = null;
  /** Answer of WRITEFLASH: status and how many bytes were taken (default all). */
  writeStatus = 'ok';
  writeShort = false;
  /** Order of requests and pauses, when a test records them together. */
  trace: string[] = [];

  async open() { if (this.openError) throw this.openError; this.opened = true; }
  async close() { this.opened = false; }
  async selectConfiguration() { this.configuration = {}; }
  async claimInterface() { if (this.claimError) throw this.claimError; this.claimed = true; }
  async releaseInterface() { this.claimed = false; }

  async controlTransferOut(setup: { request: number; value: number; index: number }, data: Uint8Array) {
    if (this.failAt !== null && this.calls.length === this.failAt) throw Object.assign(new Error('A transfer error has occurred.'), { name: 'NetworkError' });
    this.calls.push({ request: setup.request, value: setup.value, index: setup.index, length: data.length, out: new Uint8Array(data) });
    this.trace.push(`out ${setup.request}`);
    if (setup.request === REQ.WRITEEEPROM) {
      if (this.writeStatus === 'ok' && !this.writeShort) this.eeprom.set(data, setup.value);
      return { status: this.writeStatus, bytesWritten: this.writeShort ? data.length - 1 : data.length };
    }
    if (setup.request !== REQ.WRITEFLASH) return { status: 'stall', bytesWritten: 0 };
    if (this.writeStatus === 'ok' && !this.writeShort) this.flash.set(data, setup.value);
    return { status: this.writeStatus, bytesWritten: this.writeShort ? data.length - 1 : data.length };
  }

  async controlTransferIn(setup: { request: number; value: number; index: number }, length: number) {
    if (this.failAt !== null && this.calls.length === this.failAt) throw Object.assign(new Error('A transfer error has occurred.'), { name: 'NetworkError' });
    this.calls.push({ request: setup.request, value: setup.value, index: setup.index, length });
    this.trace.push(setup.request === REQ.TRANSMIT ? `transmit ${(setup.value & 0xff).toString(16)} ${(setup.value >> 8).toString(16)}` : `in ${setup.request}`);
    const ok = (bytes: number[]) => ({ status: 'ok', data: new DataView(new Uint8Array(bytes).buffer) });
    switch (setup.request) {
      case REQ.CONNECT: case REQ.DISCONNECT: case REQ.SETISPSCK: return ok([]);
      case REQ.GETCAPABILITIES: return ok(this.capabilities ?? []);
      case REQ.ENABLEPROG: {
        const a = this.enableAnswers.length > 1 ? this.enableAnswers.shift()! : this.enableAnswers[0];
        return ok([a]);
      }
      case REQ.TRANSMIT: {
        const [b0, b1, b2] = [setup.value & 0xff, setup.value >> 8, setup.index & 0xff];
        let v = 0;
        if (b0 === 0x30) v = this.signature[b2];
        else if (b0 === 0x50 && b1 === 0x00) v = this.fuses.l;
        else if (b0 === 0x58 && b1 === 0x08) v = this.fuses.h;
        else if (b0 === 0x50 && b1 === 0x08) v = this.fuses.e;
        else if (b0 === 0x58 && b1 === 0x00) v = this.lock;
        else if (b0 === 0xac && b1 === 0x80) { this.flash.fill(0xff); this.eeprom.fill(0xff); this.lock = 0xff; }
        return ok([0, b0, b1, v]);
      }
      case REQ.READFLASH: return ok([...this.flash.subarray(setup.value, setup.value + length)]);
      case REQ.READEEPROM: return ok([...this.eeprom.subarray(setup.value, setup.value + length)]);
      default: return { status: 'stall' };
    }
  }
}

const noSleep = async () => {};
const sleeps: number[] = [];
const recordSleep = async (ms: number) => { sleeps.push(ms); };

describe('UsbaspTransport (task 3.1)', () => {
  it('opens configuration 1 and claims interface 0', async () => {
    const d = new MockUsbasp();
    await new UsbaspTransport(d).open();
    expect(d).toMatchObject({ opened: true, claimed: true });
    expect(d.configuration).not.toBeNull();
  });

  it('packs the 4-byte ISP instruction into wValue and wIndex and returns byte 3', async () => {
    const d = new MockUsbasp();
    const t = new UsbaspTransport(d);
    expect(await t.transmit(0x30, 0x00, 0x02, 0x00)).toBe(0x12);
    expect(await t.transmit(0x58, 0x08, 0x00, 0x00)).toBe(0xde);
    expect(d.calls).toEqual([
      { request: 3, value: 0x0030, index: 0x0002, length: 4 },
      { request: 3, value: 0x0858, index: 0x0000, length: 4 },
    ]);
  });

  it('reads flash and EEPROM in blocks of 200 bytes with the address in wValue', async () => {
    const d = new MockUsbasp();
    const t = new UsbaspTransport(d);
    const flash = await t.readMemory('flash', 100, 450);
    expect(flash).toEqual(d.flash.subarray(100, 550));
    expect(d.calls).toEqual([
      { request: 4, value: 100, index: 0, length: 200 },
      { request: 4, value: 300, index: 0, length: 200 },
      { request: 4, value: 500, index: 0, length: 50 },
    ]);
    d.calls = [];
    expect(await t.readMemory('eeprom', 0, 256)).toEqual(d.eeprom);
    expect(d.calls.map((c) => [c.request, c.value, c.length])).toEqual([[7, 0, 200], [7, 200, 56]]);
  });

  it('treats the empty ok of old firmware as "not supported" for GETCAPABILITIES and SETISPSCK', async () => {
    const t = new UsbaspTransport(new MockUsbasp());
    expect(await t.capabilities()).toBeNull();
    expect(await t.setSck(0)).toBe(false);
  });

  it('reads capabilities from newer firmware', async () => {
    const d = new MockUsbasp();
    d.capabilities = [0x01, 0x00, 0x00, 0x00];
    expect(await new UsbaspTransport(d).capabilities()).toBe(1);
  });

  it('packs WRITEFLASH for an attiny85 page (64 B): address in wValue, size and FIRST|LAST in wIndex', async () => {
    const d = new MockUsbasp();
    const page = new Uint8Array(64).fill(0x5a);
    await new UsbaspTransport(d).writeFlashPage(0x1fc0, page);
    expect(d.calls).toEqual([{ request: 6, value: 0x1fc0, index: 0x0340, length: 64, out: page }]);
    expect(BLOCKFLAG.FIRST | BLOCKFLAG.LAST).toBe(3);
  });

  it('packs WRITEFLASH for an attiny1634 page (32 B)', async () => {
    const d = new MockUsbasp();
    await new UsbaspTransport(d).writeFlashPage(0x3fe0, new Uint8Array(32));
    expect(d.calls[0]).toMatchObject({ request: 6, value: 0x3fe0, index: 0x0320, length: 32 });
  });

  it('puts page size bits 8–11 in the upper nibble of the flags byte', async () => {
    const d = new MockUsbasp();
    await new UsbaspTransport(d).writeFlashPage(0, new Uint8Array(0x100));
    expect(d.calls[0].index).toBe(0x1300);
  });

  it('throws on a failed or short flash write', async () => {
    const d = new MockUsbasp();
    d.writeStatus = 'stall';
    await expect(new UsbaspTransport(d).writeFlashPage(0x40, new Uint8Array(64))).rejects.toThrow(/flash write at 0x40 failed \(stall\)/);
    const d2 = new MockUsbasp();
    d2.writeShort = true;
    await expect(new UsbaspTransport(d2).writeFlashPage(0x40, new Uint8Array(64))).rejects.toThrow(/Short flash write at 0x40 \(63\/64 bytes\)/);
  });

  it('throws on a stalled request', async () => {
    await expect(new UsbaspTransport(new MockUsbasp()).request(99)).rejects.toThrow(/request 99 failed \(stall\)/);
  });
});

describe('UsbaspProgrammer (task 3.2)', () => {
  it('connects: CONNECT, 50 ms pause, ENABLEPROG, signature, lock byte', async () => {
    sleeps.length = 0;
    const d = new MockUsbasp();
    const p = new UsbaspProgrammer(d, { sleep: recordSleep });
    expect(await p.connect()).toEqual({ protocol: 'isp', locked: false, signature: new Uint8Array([0x1e, 0x94, 0x12]) });
    expect(sleeps).toEqual([50]);
    const order = d.calls.map((c) => c.request);
    expect(order.indexOf(REQ.CONNECT)).toBeLessThan(order.indexOf(REQ.ENABLEPROG));
  });

  it('retries ENABLEPROG after longer pauses when the target does not answer at first', async () => {
    sleeps.length = 0;
    const d = new MockUsbasp();
    d.enableAnswers = [1, 0];
    const info = await new UsbaspProgrammer(d, { sleep: recordSleep }).connect();
    expect(info.signature).toEqual(new Uint8Array([0x1e, 0x94, 0x12]));
    expect(sleeps).toEqual([50, 100]);
    expect(d.calls.filter((c) => c.request === REQ.DISCONNECT)).toHaveLength(1);
  });

  it('reports a target that never answers as NoDeviceError with the pogo hint', async () => {
    sleeps.length = 0;
    const d = new MockUsbasp();
    d.enableAnswers = [1];
    const err = await new UsbaspProgrammer(d, { sleep: recordSleep }).connect().catch((e) => e);
    expect(err).toBeInstanceOf(NoDeviceError);
    expect(err.message).toBe(TARGET_NOT_ANSWERING);
    expect(err.message).toMatch(/press the adapter on and try again/);
    expect(sleeps).toEqual([50, 100, 300]);
  });

  it('reads flash, EEPROM, fuses (low, high, extended) and lock by section', async () => {
    const d = new MockUsbasp();
    const p = new UsbaspProgrammer(d, { sleep: noSleep });
    await p.connect();
    expect(await p.readSection('flash', 'attiny1634', 0, 0x4000)).toEqual(d.flash);
    expect(await p.readSection('eeprom', 'attiny1634', 0, 256)).toEqual(d.eeprom);
    expect(await p.readSection('fuses', 'attiny1634', 0, 3)).toEqual(new Uint8Array([0xe2, 0xde, 0xff]));
    expect(await p.readSection('lock', 'attiny1634', 0, 1)).toEqual(new Uint8Array([0xff]));
    expect(await p.readSerial()).toBeNull();
  });

  it('refuses reads outside a section and sections the MCU does not have', async () => {
    const p = new UsbaspProgrammer(new MockUsbasp(), { sleep: noSleep });
    await expect(p.readSection('eeprom', 'attiny1634', 200, 100)).rejects.toThrow(/outside/);
    await expect(p.readSection('userrow', 'attiny1634', 0, 1)).rejects.toThrow(/no userrow/);
  });

  it('reports a read-protected part (lock mode 3) as locked', async () => {
    const d = new MockUsbasp();
    d.lock = 0xfc;
    expect((await new UsbaspProgrammer(d, { sleep: noSleep }).connect()).locked).toBe(true);
    expect(isReadProtected(0xff)).toBe(false);
    expect(isReadProtected(0xfe)).toBe(false); // mode 2: programming disabled, reading allowed
    expect(isReadProtected(0xfc)).toBe(true);
  });

  it('throws when a transfer fails mid-read', async () => {
    const d = new MockUsbasp();
    const p = new UsbaspProgrammer(d, { sleep: noSleep });
    await p.connect();
    d.failAt = d.calls.length + 3;
    await expect(p.readSection('flash', 'attiny1634', 0, 0x4000)).rejects.toThrow(/transfer error/);
  });

  it('chip erase: erase instruction, erase pause, then CONNECT and ENABLEPROG again (attiny1634: 20 ms)', async () => {
    const d = new MockUsbasp();
    const p = new UsbaspProgrammer(d, { sleep: async (ms) => { d.trace.push(`sleep ${ms}`); } });
    await p.connect();
    d.trace = [];
    await p.chipErase();
    expect(d.trace).toEqual(['transmit ac 80', 'sleep 20', `in ${REQ.CONNECT}`, 'sleep 50', `in ${REQ.ENABLEPROG}`]);
    expect(d.flash.every((b) => b === 0xff)).toBe(true);
  });

  it('chip erase pauses 10 ms on an attiny85', async () => {
    sleeps.length = 0;
    const d = new MockUsbasp();
    d.signature = [0x1e, 0x93, 0x0b];
    const p = new UsbaspProgrammer(d, { sleep: recordSleep });
    await p.connect();
    sleeps.length = 0;
    await p.chipErase();
    expect(sleeps).toEqual([10, 50]);
  });

  it('reports a target that stops answering after the erase as NoDeviceError', async () => {
    const d = new MockUsbasp();
    const p = new UsbaspProgrammer(d, { sleep: noSleep });
    await p.connect();
    d.enableAnswers = [1];
    const err = await p.chipErase().catch((e) => e);
    expect(err).toBeInstanceOf(NoDeviceError);
    expect(err.message).toBe(TARGET_NOT_ANSWERING);
  });

  it('writes whole pages of the connected part and refuses other sizes or unaligned addresses', async () => {
    const d = new MockUsbasp();
    const p = new UsbaspProgrammer(d, { sleep: noSleep });
    await p.connect();
    const page = new Uint8Array(32).map((_, i) => i);
    await p.writeFlashPage(0x20, page);
    expect(d.flash.subarray(0x20, 0x40)).toEqual(page);
    expect(d.calls.at(-1)).toMatchObject({ request: REQ.WRITEFLASH, value: 0x20, index: 0x0320 });
    await expect(p.writeFlashPage(0, new Uint8Array(64))).rejects.toThrow(/attiny1634 flash pages are 32 bytes/);
    await expect(p.writeFlashPage(0x10, page)).rejects.toThrow(/page-aligned/);
    await expect(p.writeFlashPage(0x4000, page)).rejects.toThrow(/outside/);
  });

  it('refuses to write before a supported part is connected', async () => {
    await expect(new UsbaspProgrammer(new MockUsbasp(), { sleep: noSleep }).writeFlashPage(0, new Uint8Array(32))).rejects.toThrow(/No supported ISP part/);
  });

  it('always sends DISCONNECT and releases the device, even when the device is gone', async () => {
    const d = new MockUsbasp();
    const p = new UsbaspProgrammer(d, { sleep: noSleep });
    await p.connect();
    await p.disconnect();
    expect(d.calls.at(-1)?.request).toBe(REQ.DISCONNECT);
    expect(d).toMatchObject({ opened: false, claimed: false });
    d.failAt = d.calls.length;
    await expect(p.disconnect()).resolves.toBeUndefined();
  });
});

describe('WebUSB errors (task 3.3)', () => {
  const securityError = Object.assign(new Error('Access denied.'), { name: 'SecurityError' });

  it('explains access denied with the udev rule on Linux', async () => {
    const d = new MockUsbasp();
    d.openError = securityError;
    const err = await new UsbaspProgrammer(d, { sleep: noSleep, platform: 'Linux' }).connect().catch((e) => e);
    expect(err).toBeInstanceOf(AdapterError);
    expect(err.message).toMatch(/udev rule SUBSYSTEM=="usb", ATTR\{idVendor\}=="16c0", ATTR\{idProduct\}=="05dc"/);
  });

  it('explains access denied with WinUSB and Zadig on Windows', () => {
    expect(usbaspOpenError(securityError, 'Windows').message).toMatch(/WinUSB driver: install it with Zadig/);
    expect(usbaspOpenError(Object.assign(new Error('Access denied.'), { name: 'NetworkError' }), 'Windows').message).toMatch(/WinUSB/);
  });

  it('reports a device held by another program or tab as busy', async () => {
    const d = new MockUsbasp();
    d.claimError = Object.assign(new Error('Unable to claim interface.'), { name: 'NetworkError' });
    const err = await new UsbaspProgrammer(d, { sleep: noSleep, platform: 'Windows' }).connect().catch((e) => e);
    expect(err).toBeInstanceOf(AdapterError);
    expect(err.message).toBe(USBASP_BUSY);
    expect(d.opened).toBe(false);
  });

  it('passes other errors on with their message', () => {
    expect(usbaspOpenError(new Error('boom')).message).toBe('The USBasp could not be opened: boom');
  });

  it('gives a driver note per platform', () => {
    expect(usbaspDriverNote('Windows')).toMatch(/WinUSB.*Zadig.*avrdude 7 or newer/);
    expect(usbaspDriverNote('Linux')).toMatch(/udev rule/);
    expect(usbaspDriverNote('macOS')).toMatch(/needs no driver/);
    expect(platformKind('Win32')).toBe('windows');
    expect(platformKind('MacIntel')).toBe('mac');
    expect(platformKind('Linux x86_64')).toBe('linux');
  });

  it('lists only granted USBasps', async () => {
    const usbasp = Object.assign(new MockUsbasp(), { vendorId: 0x16c0, productId: 0x05dc });
    const other = Object.assign(new MockUsbasp(), { vendorId: 0x1234, productId: 0x0001 });
    const usb = { getDevices: async () => [other, usbasp], requestDevice: async () => usbasp };
    expect(await grantedUsbasps(usb)).toEqual([usbasp]);
    expect(await grantedUsbasps(null)).toEqual([]);
  });
});

describe('USBasp EEPROM write (add-eeprom-editor D6)', () => {
  it('sends WRITEEEPROM (8) with the address in wValue and the bytes as data', async () => {
    const d = new MockUsbasp();
    await new UsbaspTransport(d).writeEeprom(0x12, Uint8Array.of(1, 2));
    expect(d.calls).toEqual([{ request: 8, value: 0x12, index: 0, length: 2, out: Uint8Array.of(1, 2) }]);
    expect(d.eeprom.subarray(0x12, 0x14)).toEqual(Uint8Array.of(1, 2));
  });

  it('throws on a failed or short EEPROM write', async () => {
    const d = new MockUsbasp();
    d.writeStatus = 'stall';
    await expect(new UsbaspTransport(d).writeEeprom(4, Uint8Array.of(1))).rejects.toThrow(/EEPROM write at 0x4 failed \(stall\)/);
    const d2 = new MockUsbasp();
    d2.writeShort = true;
    await expect(new UsbaspTransport(d2).writeEeprom(4, Uint8Array.of(1, 2))).rejects.toThrow(/Short EEPROM write at 0x4 \(1\/2 bytes\)/);
  });

  it('splits at the 4-byte EEPROM page and refuses writes outside the EEPROM', async () => {
    const d = new MockUsbasp();
    const p = new UsbaspProgrammer(d, { sleep: noSleep });
    await p.connect();
    d.calls.length = 0;
    await p.writeEeprom('attiny1634', 2, Uint8Array.of(9, 8, 7));
    expect(d.calls.map((c) => [c.request, c.value, c.length])).toEqual([[8, 2, 2], [8, 4, 1]]);
    await expect(p.writeEeprom('attiny1634', 255, Uint8Array.of(1, 2))).rejects.toThrow(/outside the attiny1634 EEPROM/);
  });
});
