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
      file: 'anduril.r2026-10-26.hank-noctigon-k9.3-219.hex', release: 'r2026-10-26', name: 'hank-noctigon-k9.3-219',
    });
    expect(parseHexFileName('anduril.r2026-09-12+1.hank-dm1.12.hex')?.name).toBe('hank-dm1.12');
    expect(parseHexFileName('README.md')).toBeNull();
  });

  it('lists hex files without a MODELS entry', () => {
    const r = matchHexFiles(models, ['anduril.r2026-10-26.mystery-light.hex']);
    expect(r.hexWithoutModel).toEqual(['anduril.r2026-10-26.mystery-light.hex']);
  });
});
