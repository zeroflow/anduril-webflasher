import { describe, expect, it } from 'vitest';
import { storagePersistence } from '../src/lib/persistence';

function stub(persisted: boolean, grant: boolean) {
  const calls = { persist: 0 };
  let state = persisted;
  return {
    calls,
    storage: {
      persisted: async () => state,
      persist: async () => { calls.persist++; state = grant; return grant; },
    },
  };
}

describe('storage persistence', () => {
  it('granted: asks once per page load and reports persistent', async () => {
    const s = stub(false, true);
    const p = storagePersistence(s.storage);
    expect(await p.status()).toBe('may-be-cleared');
    expect(await p.request()).toBe('persistent');
    expect(await p.request()).toBe('persistent');
    expect(s.calls.persist).toBe(1);
    expect(await p.status()).toBe('persistent');
  });

  it('denied: reports that the browser may clear the data', async () => {
    const s = stub(false, false);
    const p = storagePersistence(s.storage);
    expect(await p.request()).toBe('may-be-cleared');
    expect(await p.status()).toBe('may-be-cleared');
  });

  it('already persistent: does not ask again', async () => {
    const s = stub(true, true);
    expect(await storagePersistence(s.storage).request()).toBe('persistent');
    expect(s.calls.persist).toBe(0);
  });

  it('missing API: unsupported, never throws', async () => {
    expect(await storagePersistence(undefined).request()).toBe('unsupported');
    expect(await storagePersistence({}).status()).toBe('unsupported');
  });

  it('a throwing API counts as may be cleared', async () => {
    const p = storagePersistence({ persisted: async () => { throw new Error('x'); }, persist: async () => true });
    expect(await p.status()).toBe('may-be-cleared');
    expect(await p.request()).toBe('may-be-cleared');
  });
});
