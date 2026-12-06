/**
 * Development only (never in the production build): `?fake=attiny1616&model=0631&date=2025-01-01`
 * replaces the serial port with an in-memory light. Extra flags: `locked`, `absent`.
 */
import type { UpdiMcu } from './lib/mcu';
import { FakeProgrammer } from './workflow/fake-programmer';
import type { Programmer } from './workflow/programmer';

export function fakeProgrammerFromUrl(search: string): (() => Promise<Programmer>) | null {
  const q = new URLSearchParams(search);
  const mcu = q.get('fake') as UpdiMcu | null;
  if (!mcu) return null;
  const flash = new Uint8Array(0x2000).fill(0x5a);
  if (q.get('model')) flash.set(new TextEncoder().encode(`${q.get('model')}.${q.get('date') ?? '2025-01-01'}\0`), 0x90);
  let device: FakeProgrammer | null = null;
  return async () => {
    const next = new FakeProgrammer({ mcu, flash, locked: q.has('locked'), absent: q.has('absent'), eeprom: new Uint8Array([1, 2, 3]) });
    if (device) (next as unknown as { mem: Map<number, number> }).mem = device.mem;
    device = next;
    await new Promise((r) => setTimeout(r, 150));
    return next;
  };
}
