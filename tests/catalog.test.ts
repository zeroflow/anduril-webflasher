import { describe, expect, it } from 'vitest';
import { parseModels } from '../src/lib/models';
import { matchHexFiles, parseHexFileName } from '../src/lib/catalog';
import { fixture } from './helpers';

describe('hex name matching (r2026-10-26)', () => {
  const models = parseModels(fixture('r2026-10-26', 'MODELS'));
  const files = fixture('r2026-10-26', 'hex-files.txt').trim().split('\n');
  const result = matchHexFiles(models, files);

  it('matches all 89 hex files', () => {
    expect(result.matched).toHaveLength(89);
    expect(result.hexWithoutModel).toEqual([]);
  });

  it('reports exactly the three noctigon-k9.3-tintramp-* models without hex', () => {
    expect(result.modelsWithoutHex.map((m) => m.name).sort()).toEqual([
      'noctigon-k9.3-tintramp-219', 'noctigon-k9.3-tintramp-fet', 'noctigon-k9.3-tintramp-nofet',
    ]);
  });

  it('handles dots in names and release suffixes', () => {
    expect(parseHexFileName('anduril.r2026-10-26.hank-noctigon-k9.3-219.hex')).toEqual({
      file: 'anduril.r2026-10-26.hank-noctigon-k9.3-219.hex', modelNumber: null, release: 'r2026-10-26', name: 'hank-noctigon-k9.3-219',
    });
    expect(parseHexFileName('anduril.r2026-09-12+1.hank-dm1.12.hex')?.name).toBe('hank-dm1.12');
    expect(parseHexFileName('README.md')).toBeNull();
  });

  it('lists hex files without a MODELS entry', () => {
    const r = matchHexFiles(models, ['anduril.r2026-10-26.mystery-light.hex']);
    expect(r.hexWithoutModel).toEqual(['anduril.r2026-10-26.mystery-light.hex']);
  });
});

describe('hex name matching with model numbers in the name (r2026-12-11)', () => {
  const models = parseModels(fixture('r2026-12-11', 'MODELS'));
  const files = fixture('r2026-12-11', 'hex-files.txt').trim().split('\n');
  const result = matchHexFiles(models, files);

  it('matches all 97 hex files', () => {
    expect(files).toHaveLength(97);
    expect(result.matched).toHaveLength(97);
    expect(result.hexWithoutModel).toEqual([]);
    for (const { file, model } of result.matched) expect(parseHexFileName(file)?.modelNumber).toBe(model.modelNumber);
  });

  it('reports only the models upstream ships no hex for', () => {
    expect(result.modelsWithoutHex.map((m) => m.name).sort()).toEqual([
      'noctigon-k9.3-tintramp-219', 'noctigon-k9.3-tintramp-fet', 'noctigon-k9.3-tintramp-nofet', 'thefreeman-avr32dd20-devkit',
    ]);
  });

  it('parses the model number, describe releases, dotted names and number suffixes', () => {
    expect(parseHexFileName('anduril.m0441.r2026-12-11.fireflies-e01.hex')).toEqual({
      file: 'anduril.m0441.r2026-12-11.fireflies-e01.hex', modelNumber: '0441', release: 'r2026-12-11', name: 'fireflies-e01',
    });
    expect(parseHexFileName('anduril.m0261.r2026-12-11.hank-noctigon-k9.3.hex')).toMatchObject({ modelNumber: '0261', name: 'hank-noctigon-k9.3' });
    expect(parseHexFileName('anduril.m0441.r2026-12-11-1-g66a469d.fireflies-e01.hex')).toMatchObject({ release: 'r2026-12-11-1-g66a469d', name: 'fireflies-e01' });
    expect(parseHexFileName('anduril.m1632dd20.r2026-12-11.thefreeman-avr32dd20-devkit.hex')?.modelNumber).toBe('1632dd20');
  });

  it('matches the dotted name to its model', () => {
    const k93 = result.matched.find((x) => x.model.name === 'hank-noctigon-k9.3');
    expect(k93?.file).toBe('anduril.m0261.r2026-12-11.hank-noctigon-k9.3.hex');
  });

  it('leaves a hex unmatched when its file-name model number disagrees with MODELS', () => {
    const r = matchHexFiles(models, ['anduril.m0999.r2026-12-11.fireflies-e01.hex']);
    expect(r.matched).toEqual([]);
    expect(r.hexWithoutModel).toEqual(['anduril.m0999.r2026-12-11.fireflies-e01.hex']);
    expect(r.modelsWithoutHex.map((m) => m.name)).toContain('fireflies-e01');
  });
});
