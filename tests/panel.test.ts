import { describe, expect, it } from 'vitest';
import { display, formatBytes, key } from '../src/ui/panel';

describe('key', () => {
  it('marks primary and disabled keys', () => {
    expect(key('Read backup', 'backup', 'primary').html).toMatch(/class="primary" data-action="backup"/);
    expect(key('Flash', 'flash', 'primary', true).html).toContain('disabled');
    expect(key('Disconnect', 'disconnect').html).toContain('class=""');
  });
});

describe('display', () => {
  it('shows "no device" when empty', () => {
    const out = display(null).html;
    expect(out).toContain('no device');
    expect(out).toContain('class="display"');
  });

  it('shows the model as blink digits plus mcu, signature, flash size and build', () => {
    const out = display({ mcu: 'attiny1616', signature: '1E 94 21', flashBytes: 16384, modelNumber: '0631', buildDate: '2025-01-01' }).html;
    expect(out).toContain('Version Check blinks for 0631');
    expect(out).toContain('attiny1616');
    expect(out).toContain('1E 94 21');
    expect(out).toContain('16 KiB');
    expect(out).toContain('2025-01-01');
  });

  it('shows "not read" for the model before identification', () => {
    const out = display({ mcu: 'avr32dd20', signature: '1E 95 3A', experimental: true }).html;
    expect(out).toContain('not read');
    expect(out).toContain('experimental');
    expect(out).not.toContain('Version Check blinks');
  });

  it('formats byte counts with a unit', () => {
    expect(formatBytes(32768)).toBe('32 KiB');
    expect(formatBytes(10)).toBe('10 B');
  });
});

describe('display reading', () => {
  it('shows a given neutral reading instead of "no device"', () => {
    expect(display(null, 'locked tinyAVR').html).toContain('locked tinyAVR');
    expect(display(null, 'locked tinyAVR').html).not.toContain('no device');
  });

  it('shows the model name under the blink digits, vendor set apart', () => {
    const out = display({ mcu: 'avr32dd20', signature: '1E 95 3A', modelNumber: '0281', modelName: 'hank-lume-x1', vendor: 'hank' }).html;
    expect(out).toMatch(/class="display-name"><span class="display-vendor">hank<\/span>\s*lume-x1<\/p>/);
  });

  it('shows no name line when the name is unknown', () => {
    expect(display({ mcu: 'avr32dd20', signature: '1E 95 3A', modelNumber: '0281' }).html).not.toContain('display-name');
  });
});

describe('display serial number', () => {
  it('shows the serial in groups of four', () => {
    const out = display({ mcu: 'avr32dd20', signature: '1E 95 3A', serial: '42225361610076140157015800000000' }).html;
    expect(out).toContain('<dt>serial</dt>');
    expect(out).toContain('4222 5361 6100 7614 0157 0158 0000 0000');
  });

  it('says "not identified" for an unreadable serial and omits the row when not given', () => {
    expect(display({ mcu: 'attiny1616', signature: '1E 94 21', serial: null }).html).toContain('not identified');
    expect(display({ mcu: 'attiny1616', signature: '1E 94 21' }).html).not.toContain('serial');
  });
});
