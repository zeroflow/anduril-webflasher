import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { catalogSource, catalogUrl, hexUrl } from '../src/lib/catalog-source';
import type { ReleaseManifest } from '../src/lib/manifest';

const PUBLIC = join(__dirname, '..', 'public');

/** Serves `public/` below `base` and records every requested URL. */
function stubFetch(base: string) {
  const urls: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    urls.push(url);
    if (!url.startsWith(base)) return new Response('', { status: 404 });
    const path = decodeURIComponent(url.slice(base.length));
    try {
      return new Response(readFileSync(join(PUBLIC, path)));
    } catch {
      return new Response('', { status: 404 });
    }
  });
  return urls;
}

afterEach(() => vi.unstubAllGlobals());

describe('catalog source with a base URL (add-embeddable-widget 1.1)', () => {
  it('joins base and path with one slash', () => {
    expect(catalogUrl('./', 'releases.json')).toBe('./releases.json');
    expect(catalogUrl('https://mirror.example/awf', 'releases.json')).toBe('https://mirror.example/awf/releases.json');
    expect(catalogUrl('https://mirror.example/awf/', 'releases.json')).toBe('https://mirror.example/awf/releases.json');
  });

  it('fetches index, manifest, hex and layout below a stub base URL', async () => {
    const base = 'https://mirror.example/awf/';
    const urls = stubFetch(base);
    const src = catalogSource(base);
    const index = await src.index();
    const m = await src.manifest(index.releases.find((r) => r.tag === 'r2026-10-26')!.manifest);
    const entry = m.entries.find((e) => e.name === 'hank-lume-x1')!;
    const hex = await src.hexImage(entry, m);
    const layout = await src.layout(m, entry.layout!);
    expect(hex.length).toBeGreaterThan(1000);
    expect(layout.fields.length).toBeGreaterThan(0);
    expect(urls).toEqual([
      `${base}releases.json`,
      `${base}releases/r2026-10-26/manifest.json`,
      `${base}releases/r2026-10-26/hex/${entry.file}`,
      `${base}releases/r2026-10-26/layouts/hank-lume-x1.json`,
    ]);
  });

  it('caches manifests per path', async () => {
    const base = 'https://mirror.example/';
    const urls = stubFetch(base);
    const src = catalogSource(base);
    await src.manifest('releases/r2026-10-26/manifest.json');
    await src.manifest('releases/r2026-10-26/manifest.json');
    expect(urls).toHaveLength(1);
  });

  it('page links stay relative to the page', () => {
    const m = { tag: 'r2026-10-26' } as ReleaseManifest;
    expect(hexUrl(m, 'a b.hex')).toBe('./releases/r2026-10-26/hex/a%20b.hex');
  });
});

describe('layoutIndex (add-defaults-match 4.1)', () => {
  const base = 'https://catalog.example/';
  const INDEX = { schema: 1, releases: [{ tag: 'r2025-07-07', releaseDate: '2025-07-07', hexCount: 77, manifest: 'releases/r2025-07-07/manifest.json' }] };
  const serve = (status: number, body = '') => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => { urls.push(url); return new Response(body, { status }); });
    return urls;
  };

  it('reads layout-releases.json below the base', async () => {
    const urls = serve(200, JSON.stringify(INDEX));
    expect(await catalogSource(base).layoutIndex()).toEqual(INDEX);
    expect(urls).toEqual([`${base}layout-releases.json`]);
  });

  it('is empty when the catalog has no layout-releases.json (404)', async () => {
    serve(404);
    expect(await catalogSource(base).layoutIndex()).toEqual({ schema: 1, releases: [] });
  });

  it('fails on other HTTP errors', async () => {
    serve(503);
    await expect(catalogSource(base).layoutIndex()).rejects.toThrow(/layout-releases\.json: HTTP 503/);
  });
});
