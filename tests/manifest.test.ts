import { describe, expect, it } from 'vitest';
import { layoutEvidence } from '../src/lib/manifest';

describe('layoutEvidence', () => {
  it('reads a missing evidence as identical (add-defaults-match D1)', () => {
    expect(layoutEvidence({})).toBe('identical');
    expect(layoutEvidence({ evidence: 'identical' })).toBe('identical');
    expect(layoutEvidence({ evidence: 'defaults' })).toBe('defaults');
  });
});
