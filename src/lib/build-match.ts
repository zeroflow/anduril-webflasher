/**
 * Which catalog build runs on a light (change add-eeprom-editor, design D4): the light's flash
 * must equal a catalog hex over every byte the hex defines. A matching version string only picks
 * the candidates; it is never enough on its own.
 */
import type { EepromLayout, ManifestEntry, ReleaseIndex, ReleaseManifest } from './manifest';

export interface CatalogSource {
  index(): Promise<ReleaseIndex>;
  manifest(path: string): Promise<ReleaseManifest>;
  /** The hex as a flash image from address 0 (gaps 0xFF), checksum-checked. */
  hexImage(entry: ManifestEntry, manifest: ReleaseManifest): Promise<Uint8Array>;
  layout(manifest: ReleaseManifest, path: string): Promise<EepromLayout>;
}

export type BuildMatch =
  | { kind: 'matched'; entry: ManifestEntry; manifest: ReleaseManifest; layout: EepromLayout }
  /** `no-version`: no version string in flash; `no-match`: no catalog hex equals the flash; `no-layout`: one does, without layout. */
  | { kind: 'unknown'; reason: 'no-version' | 'no-match' | 'no-layout'; entry?: ManifestEntry; manifest?: ReleaseManifest };

export interface FlashFacts {
  flash: Uint8Array;
  versionString: string | null;
}

/** Every byte of `image` equals `flash` at the same address (flash may be longer). */
export function flashEquals(flash: Uint8Array, image: Uint8Array): boolean {
  if (image.length > flash.length) return false;
  for (let i = 0; i < image.length; i++) if (flash[i] !== image[i]) return false;
  return true;
}

export async function matchBuild(facts: FlashFacts, src: CatalogSource): Promise<BuildMatch> {
  if (!facts.versionString) return { kind: 'unknown', reason: 'no-version' };
  const index = await src.index();
  let equalWithoutLayout: { entry: ManifestEntry; manifest: ReleaseManifest } | null = null;
  for (const r of index.releases) {
    const manifest = await src.manifest(r.manifest);
    for (const entry of manifest.entries) {
      if (entry.embeddedVersion !== facts.versionString) continue;
      if (!flashEquals(facts.flash, await src.hexImage(entry, manifest))) continue;
      if (entry.layout) {
        const layout = await src.layout(manifest, entry.layout);
        // the combined layout of a release stands for all builds and never matches a light (add-favourite-settings D1)
        if (!layout.combined) return { kind: 'matched', entry, manifest, layout };
      }
      equalWithoutLayout ??= { entry, manifest };
    }
  }
  return equalWithoutLayout
    ? { kind: 'unknown', reason: 'no-layout', ...equalWithoutLayout }
    : { kind: 'unknown', reason: 'no-match' };
}
