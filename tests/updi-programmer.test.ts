import { describe, expect, it } from 'vitest';
import { UpdiProgrammer } from '../src/workflow/updi-programmer';
import { MEMORY_MAPS } from '../src/workflow/memory-map';

/** A programmer whose WebUPDI application only logs data-space reads. */
function programmer(): { p: UpdiProgrammer; reads: string[] } {
  const reads: string[] = [];
  const p = new UpdiProgrammer({} as SerialPort);
  (p as unknown as { app: unknown }).app = {
    readData: async (address: number, size: number) => {
      reads.push(`${address.toString(16)}:${size}`);
      return new Uint8Array(size);
    },
  };
  return { p, reads };
}

describe('UpdiProgrammer.readSection (design D2)', () => {
  it('reads each section at its data-space address, as before the change', async () => {
    for (const mcu of ['attiny1616', 'avr32dd20'] as const) {
      const map = MEMORY_MAPS[mcu];
      for (const section of map.sections) {
        const { p, reads } = programmer();
        const r = map.regions[section]!;
        await p.readSection(section, mcu, 0x10, 8);
        expect(reads).toEqual([`${(r.address + 0x10).toString(16)}:8`]);
      }
    }
  });

  it('splits long reads into 256-byte UPDI transfers', async () => {
    const { p, reads } = programmer();
    await p.readSection('flash', 'attiny1616', 0, 600);
    expect(reads).toEqual(['8000:256', '8100:256', '8200:88']);
  });

  it('reads the serial number from the signature row', async () => {
    const { p, reads } = programmer();
    expect(await p.readSerial('attiny1616')).toHaveLength(10);
    expect(reads).toEqual(['1103:10']);
  });

  it('has no lock section on UPDI parts', async () => {
    const { p } = programmer();
    await expect(p.readSection('lock', 'attiny1616', 0, 1)).rejects.toThrow(/no lock section/);
  });
});
