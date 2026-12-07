import { describe, expect, it } from 'vitest';
import { parseModels } from '../src/lib/models';
import { fixture } from './helpers';

describe('parseModels (r2026-10-26)', () => {
  const models = parseModels(fixture('r2026-10-26', 'MODELS'));

  it('finds every model line and skips header, error-code and prose lines', () => {
    expect(models).toHaveLength(92);
    expect(models.find((m) => m.modelNumber === 'Model')).toBeUndefined();
    expect(models.find((m) => m.modelNumber.startsWith('1969'))).toBeUndefined();
  });

  it('splits by MCU as in design (20/10/35/27)', () => {
    const count = (mcu: string) => models.filter((m) => m.mcu === mcu).length;
    expect([count('attiny1616'), count('avr32dd20'), count('attiny1634'), count('attiny85')]).toEqual([20, 10, 35, 27]);
  });

  it('keeps model number as string, with leading zeros', () => {
    expect(models.find((m) => m.name === 'fireflies-lume10')).toEqual({
      modelNumber: '0453', mcu: 'avr32dd20', name: 'fireflies-lume10', vendor: 'fireflies',
    });
  });

  it('keeps non-numeric model numbers exactly as written', () => {
    expect(models.find((m) => m.name === 'thefreeman-avr32dd20-devkit')?.modelNumber).toBe('1632dd20');
  });

  it('captures trailing notes and ignores them for the name', () => {
    const m = models.find((x) => x.modelNumber === '0716')!;
    expect(m.name).toBe('wurkkos-fc13');
    expect(m.note).toBe('(may ship with 0715) (also, TS30S Pro)');
  });

  it('handles comment-only and blank input', () => {
    expect(parseModels('# comment\n\nModel MCU Name\n-----  ---  ----\n')).toEqual([]);
    expect(parseModels('0111\tattiny85\thank-emisar-d4\r\n')).toHaveLength(1);
  });
});
