/**
 * Development only (never in the production build): `?fake=attiny1616&model=0631&date=2025-01-01`
 * replaces the serial port with an in-memory light. Extra flags: `locked`, `absent`,
 * `slow` (delays every read and write, to see progress), `failwrite` (write fails part-way),
 * `empty` (erased flash, all 0xFF), `serial=<hex>` (chip serial number; an empty value
 * gives an unreadable all-0xFF serial), `serial2=<hex>` (alternate between the two serials
 * on every connect: a "different light" on reconnect), `eeprom=<hex>` (EEPROM content).
 */
import type { UpdiMcu } from './lib/mcu';
import { FakeProgrammer, serialBytes } from './workflow/fake-programmer';
import type { Programmer } from './workflow/programmer';

export function fakeProgrammerFromUrl(search: string): (() => Promise<Programmer>) | null {
  const q = new URLSearchParams(search);
  const mcu = q.get('fake') as UpdiMcu | null;
  if (!mcu) return null;
  const flash = new Uint8Array(0x2000).fill(q.has('empty') ? 0xff : 0x5a);
  if (q.get('model')) flash.set(new TextEncoder().encode(`${q.get('model')}.${q.get('date') ?? '2025-01-01'}\0`), 0x90);
  const serials = [q.get('serial'), q.get('serial2')].filter((s): s is string => s !== null);
  let device: FakeProgrammer | null = null;
  let connects = 0;
  return async () => {
    const serial = serials.length ? serials[connects++ % serials.length] : undefined;
    const next = new FakeProgrammer({ mcu, flash, locked: q.has('locked'), absent: q.has('absent'), eeprom: q.get('eeprom') ? serialBytes(q.get('eeprom')!) : new Uint8Array([1, 2, 3]) });
    if (device) (next as unknown as { mem: Map<number, number> }).mem = device.mem;
    if (serial !== undefined) next.setSerial(serial);
    if (q.has('failwrite')) next.failWriteAfter = 20;
    if (q.has('slow')) {
      const pause = () => new Promise((r) => setTimeout(r, 40));
      const read = next.read.bind(next);
      const write = next.writeFlashPage.bind(next);
      next.read = async (a, n) => { await pause(); return read(a, n); };
      next.writeFlashPage = async (a, p) => { await pause(); return write(a, p); };
    }
    device = next;
    await new Promise((r) => setTimeout(r, 150));
    return next;
  };
}
