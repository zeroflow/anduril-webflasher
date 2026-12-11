import { parseIntelHex } from '../lib/ihex';
import { sha256Hex } from '../lib/hash';
import type { EepromLayout, ManifestEntry, ReleaseIndex, ReleaseManifest } from '../lib/manifest';
import type { CatalogSource } from '../lib/build-match';

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return (await res.json()) as T;
}

export const loadIndex = () => getJson<ReleaseIndex>('releases.json');
export const loadManifest = (path: string) => getJson<ReleaseManifest>(path);

export const releaseDir = (m: ReleaseManifest) => `releases/${encodeURIComponent(m.tag)}`;
export const hexUrl = (m: ReleaseManifest, file: string) => `${releaseDir(m)}/hex/${encodeURIComponent(file)}`;
export const readmeUrl = (m: ReleaseManifest, readme: string) => `${releaseDir(m)}/${readme.split('/').map(encodeURIComponent).join('/')}`;

/** Fetch a catalog hex, check its SHA-256 against the manifest, return the flash image from offset 0. */
export async function loadHexImage(entry: ManifestEntry, m: ReleaseManifest): Promise<Uint8Array> {
  const res = await fetch(hexUrl(m, entry.file));
  if (!res.ok) throw new Error(`${entry.file}: HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const sum = await sha256Hex(bytes);
  if (sum !== entry.sha256) throw new Error(`${entry.file} does not match the catalog checksum; not flashing.`);
  const img = parseIntelHex(new TextDecoder().decode(bytes));
  if (img.address !== 0) throw new Error(`${entry.file} does not start at address 0.`);
  return img.data;
}

/** Layout of a catalog entry (add-eeprom-editor D3); `path` is relative to the release directory. */
export const loadLayout = (m: ReleaseManifest, path: string) =>
  getJson<EepromLayout>(`${releaseDir(m)}/${path.split('/').map(encodeURIComponent).join('/')}`);

/** The catalog as the build matcher reads it, with manifests cached per path. */
export function catalogSource(): CatalogSource {
  const manifests = new Map<string, Promise<ReleaseManifest>>();
  return {
    index: loadIndex,
    manifest: (path) => {
      let m = manifests.get(path);
      if (!m) manifests.set(path, (m = loadManifest(path)));
      return m;
    },
    hexImage: loadHexImage,
    layout: loadLayout,
  };
}
