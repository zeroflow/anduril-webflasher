import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fingerprintText, matchFingerprints, type FingerprintIndex } from '../src/lib/fingerprints';
import { catalogSource } from '../src/lib/catalog-source';
import type { CatalogSource } from '../src/lib/build-match';
import type { EepromLayout, ReleaseIndex, ReleaseManifest } from '../src/lib/manifest';
import { parseIntelHex } from '../src/lib/ihex';
import { Workflow } from '../src/workflow/machine';
import { FakeProgrammer } from '../src/workflow/fake-programmer';
import { settingsBlock } from '../src/ui/settings-view';
import { unmatchedFlash } from './helpers';

const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

describe('matchFingerprints (add-defaults-match 6.3)', () => {
  const flash = Uint8Array.from({ length: 64 }, (_, i) => i);
  const fp = (version: string | null, length: number, sum = sha(flash.subarray(0, length))) =>
    ({ name: 'hank-emisar-d4v2', modelNumber: '0113', mcu: 'attiny1634', version, length, sha256: sum });
  const index = (...hex: ReturnType<typeof fp>[][]): FingerprintIndex =>
    ({ schema: 1, releases: hex.map((h, i) => ({ tag: `r2023-1${i}-01`, releaseDate: `2023-1${i}-01`, hex: h })) });

  it('names the release and entry whose hex equals the flash over its length', async () => {
    expect(await matchFingerprints(flash, '0113.2023-10-01', index([fp('0113.2023-10-01', 40)]))).toEqual([{ tag: 'r2023-10-01', name: 'hank-emisar-d4v2' }]);
  });

  it('hashes only fingerprints with the exact version string', async () => {
    expect(await matchFingerprints(flash, '0113.2023-10-02', index([fp('0113.2023-10-01', 40)]))).toEqual([]);
    expect(await matchFingerprints(flash, null, index([fp(null, 40)]))).toEqual([]);
  });

  it('does not match another image, or one longer than the flash', async () => {
    expect(await matchFingerprints(flash, 'v', index([fp('v', 40, sha(flash.subarray(0, 41)))]))).toEqual([]);
    expect(await matchFingerprints(flash.subarray(0, 30), 'v', index([fp('v', 40)]))).toEqual([]);
  });

  it('lists every release with the same hex', async () => {
    const m = await matchFingerprints(flash, 'v', index([fp('v', 40)], [fp('v', 40)]));
    expect(fingerprintText(m)).toBe('hank-emisar-d4v2 (r2023-10-01), hank-emisar-d4v2 (r2023-11-01)');
    expect(fingerprintText([])).toBe('none');
  });
});

describe('loadFingerprints', () => {
  afterEach(() => vi.unstubAllGlobals());
  const serve = (status: number, body = '') => vi.stubGlobal('fetch', async () => new Response(body, { status }));

  it('reads fingerprints.json below the base, null on 404, fails on other errors', async () => {
    const idx: FingerprintIndex = { schema: 1, releases: [] };
    serve(200, JSON.stringify(idx));
    expect(await catalogSource('https://x.example/').fingerprints!()).toEqual(idx);
    serve(404);
    expect(await catalogSource('https://x.example/').fingerprints!()).toBeNull();
    serve(500);
    await expect(catalogSource('https://x.example/').fingerprints!()).rejects.toThrow(/fingerprints\.json: HTTP 500/);
  });
});

describe('unknown build in the workflow (add-defaults-match 6.3, 6.4)', () => {
  const ROOT = join(__dirname, '..', 'public');
  const json = <T>(p: string) => JSON.parse(readFileSync(join(ROOT, p), 'utf8')) as T;
  const manifest = json<ReleaseManifest>('releases/r2026-10-26/manifest.json');
  const LUME = manifest.entries.find((e) => e.name === 'hank-lume-x1')!;
  const image = parseIntelHex(readFileSync(join(ROOT, 'releases', manifest.tag, 'hex', LUME.file), 'utf8')).data;
  // A light whose build the catalog cannot match, but whose flash is an (older) upstream hex.
  const flash = unmatchedFlash(image);

  function catalog(fingerprints?: () => Promise<FingerprintIndex | null>): CatalogSource {
    return {
      index: async () => json<ReleaseIndex>('releases.json'),
      layoutIndex: async () => json<ReleaseIndex>('layout-releases.json'),
      manifest: async (p) => json<ReleaseManifest>(p),
      hexImage: async (e, m) => parseIntelHex(readFileSync(join(ROOT, 'releases', m.tag, 'hex', e.file), 'utf8')).data,
      layout: async (m, p) => json<EepromLayout>(`releases/${m.tag}/${p}`),
      ...(fingerprints ? { fingerprints } : {}),
    };
  }
  const OLD: FingerprintIndex = {
    schema: 1,
    releases: [{ tag: 'r2023-10-01', releaseDate: '2023-10-01', hex: [
      { name: 'hank-lume-x1', modelNumber: LUME.modelNumber, mcu: 'avr32dd20', version: LUME.embeddedVersion, length: image.length, sha256: sha(flash.subarray(0, image.length)) },
    ] }],
  };

  async function settings(src: CatalogSource) {
    const wf = new Workflow({ programmer: async () => new FakeProgrammer({ mcu: 'avr32dd20', flash }), loadHex: async () => image, autoBackup: true, catalog: src });
    wf.setManifest(manifest);
    await wf.connect();
    const st = wf.state.settings;
    if (st?.kind !== 'unknown') throw new Error(`settings are ${st?.kind}`);
    return { st, wf, body: new URL(st.issueUrl).searchParams.get('body')! };
  }

  it('names the matching upstream release in the read-only section and in the issue', async () => {
    const { st, wf, body } = await settings(catalog(async () => OLD));
    expect(st.fingerprint).toEqual([{ tag: 'r2023-10-01', name: 'hank-lume-x1' }]);
    expect(body).toContain('- Upstream release hex: hank-lume-x1 (r2023-10-01)');
    const html = settingsBlock(wf.state, wf, true).html;
    expect(html).toMatch(/upstream release hex\s+<span class="num">hank-lume-x1<\/span> of <span class="num">r2023-10-01<\/span>/);
    expect(html).toContain("the settings layout of that build is not in this page's catalog");
  });

  it('says none when no fingerprint matches', async () => {
    const other = structuredClone(OLD);
    other.releases[0].hex[0].sha256 = '00'.repeat(32);
    const { st, wf, body } = await settings(catalog(async () => other));
    expect(st.fingerprint).toEqual([]);
    expect(body).toContain('- Upstream release hex: none');
    expect(settingsBlock(wf.state, wf, true).html).not.toContain('upstream release hex');
  });

  it('says none when the catalog has no fingerprints.json, or it cannot be read', async () => {
    for (const src of [catalog(), catalog(async () => null), catalog(async () => { throw new Error('HTTP 500'); })]) {
      const { st, body } = await settings(src);
      expect(st).toMatchObject({ kind: 'unknown', reason: 'no-match', fingerprint: [] });
      expect(body).toContain('- Upstream release hex: none');
    }
  });
});
