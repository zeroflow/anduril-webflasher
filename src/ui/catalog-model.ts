/** DOM-free catalog logic: rows, statuses and filtering (tested in tests/catalog-ui.test.ts). */
import { parseHexFileName } from '../lib/catalog';
import { isExperimentalMcu, isIspMcu } from '../lib/mcu';
import { isBrowserFlashable, type ManifestEntry, type ReleaseManifest } from '../lib/manifest';

export type RowStatus =
  | 'flashable'       // verified entry the browser flashes (UPDI adapter or USBasp)
  | 'experimental'    // the same, on an MCU not yet confirmed on hardware
  | 'isp'             // download only, needs a programmer this page does not drive
  | 'not-verified'    // embedded model number differs from MODELS
  | 'no-hex'          // MODELS entry without hex in this release
  | 'unknown-model';  // hex without MODELS entry

export interface CatalogRow {
  key: string;
  modelNumber: string;
  mcu: string;
  name: string;
  vendor: string;
  note?: string;
  file?: string;
  readme?: string;
  entry?: ManifestEntry;
  status: RowStatus;
}

export function entryStatus(e: ManifestEntry): RowStatus {
  if (!e.verified) return 'not-verified';
  if (!isBrowserFlashable(e)) return 'isp';
  return isExperimentalMcu(e.mcu) ? 'experimental' : 'flashable';
}

export const STATUS_TEXT: Record<RowStatus, { label: string; detail: string }> = {
  flashable: { label: 'Flash in browser', detail: 'UPDI light: back up, update and verify on this page.' },
  experimental: { label: 'Flash in browser (experimental)', detail: 'Flashing this MCU has not yet been confirmed on real hardware with this page.' },
  isp: { label: 'Download only', detail: 'This light needs an ISP programmer (USBasp). Flash it with avrdude.' },
  'not-verified': { label: 'Not verified', detail: 'The model number inside the hex does not match MODELS. Not offered for flashing.' },
  'no-hex': { label: 'No hex in this release', detail: 'MODELS lists this light, but the release has no hex file for it.' },
  'unknown-model': { label: 'Unknown model', detail: 'This hex matches no MODELS entry. Download only.' },
};

/** Label and detail of a row; flashable ISP entries say that the light needs a USBasp (add-isp-flashing D6). */
export function statusText(r: Pick<CatalogRow, 'status' | 'mcu'>): { label: string; detail: string } {
  const t = STATUS_TEXT[r.status];
  if ((r.status === 'flashable' || r.status === 'experimental') && isIspMcu(r.mcu)) {
    const unconfirmed = r.status === 'experimental' ? ` ${STATUS_TEXT.experimental.detail}` : '';
    return { label: t.label, detail: `ISP light: needs a USBasp. Back up, update and verify on this page.${unconfirmed}` };
  }
  return t;
}

export function catalogRows(m: ReleaseManifest): CatalogRow[] {
  const rows: CatalogRow[] = m.entries.map((e) => ({
    key: e.file,
    modelNumber: e.modelNumber,
    mcu: e.mcu,
    name: e.name,
    vendor: e.vendor,
    note: e.note,
    file: e.file,
    readme: e.readme,
    entry: e,
    status: entryStatus(e),
  }));
  for (const x of m.modelsWithoutHex) {
    rows.push({ key: `nohex:${x.name}`, modelNumber: x.modelNumber, mcu: x.mcu, name: x.name, vendor: x.vendor, note: x.note, status: 'no-hex' });
  }
  for (const h of m.hexWithoutModel) {
    const name = parseHexFileName(h.file)?.name ?? h.file.replace(/\.hex$/, '');
    rows.push({ key: h.file, modelNumber: h.embeddedModelNumber ?? '?', mcu: '?', name, vendor: name.split('-')[0], file: h.file, status: 'unknown-model' });
  }
  return rows.sort((a, b) => a.modelNumber.localeCompare(b.modelNumber) || a.name.localeCompare(b.name));
}

export interface CatalogFilter {
  query: string;
  /** '' = all MCUs */
  mcu: string;
}

/**
 * A row matches when every whitespace-separated term matches one field: model number
 * (prefix), or name, vendor or MCU (substring). Case-insensitive.
 */
export function filterRows(rows: CatalogRow[], f: CatalogFilter): CatalogRow[] {
  const terms = f.query.toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((r) => {
    if (f.mcu && r.mcu !== f.mcu) return false;
    return terms.every((t) =>
      r.modelNumber.toLowerCase().includes(t)
      || r.name.toLowerCase().includes(t)
      || r.vendor.toLowerCase().includes(t)
      || r.mcu.toLowerCase().includes(t));
  });
}
