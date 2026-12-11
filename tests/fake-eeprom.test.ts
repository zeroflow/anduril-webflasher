import { describe, expect, it } from 'vitest';
import { FakeProgrammer } from '../src/workflow/fake-programmer';

describe('FakeProgrammer EEPROM writes', () => {
  it('writes into its image and reads back', async () => {
    const p = new FakeProgrammer({ mcu: 'attiny1616' });
    await p.connect();
    await p.writeEeprom('attiny1616', 3, Uint8Array.of(1, 2));
    expect(await p.readSection('eeprom', 'attiny1616', 2, 4)).toEqual(Uint8Array.of(0xff, 1, 2, 0xff));
    expect(p.eepromWrites).toEqual(['3:2']);
  });
  it('can land a write wrong or lose the connection', async () => {
    const p = new FakeProgrammer({ mcu: 'attiny1634' });
    await p.connect();
    p.corruptEepromWrites = true;
    await p.writeEeprom('attiny1634', 0, Uint8Array.of(0xa4));
    expect((await p.readSection('eeprom', 'attiny1634', 0, 1))[0]).toBe(0xa5);
    p.failEepromWriteAfter = 0;
    await expect(p.writeEeprom('attiny1634', 0, Uint8Array.of(1))).rejects.toThrow(/timeout/);
  });
});
