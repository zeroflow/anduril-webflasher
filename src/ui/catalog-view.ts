import type { ReleaseManifest } from '../lib/manifest';
import { isIspMcu } from '../lib/mcu';
import { catalogRows, filterRows, statusText, type CatalogFilter, type CatalogRow } from './catalog-model';
import { powerNote } from './isp-power';
import { hexUrl, readmeUrl } from '../lib/catalog-source';
import { html, type Raw } from './dom';


export interface CatalogCallbacks {
  /** User asked to flash this row in the browser. */
  onFlash(row: CatalogRow): void;
}

/** Status column of a row: label, flash key, and what the light needs. */
export function statusCell(r: CatalogRow): Raw {
  const st = statusText(r);
  const canFlash = r.status === 'flashable' || r.status === 'experimental';
  const usbasp = canFlash && isIspMcu(r.mcu);
  return html`<span class="status" title="${st.detail}">${st.label}</span>
        ${canFlash ? html`<button type="button" class="link-btn use" data-flash="${r.key}">use this hex</button>` : ''}
        ${usbasp ? html`<span class="status-detail">Needs a USBasp.</span>${powerNote(r.mcu)}` : ''}
        ${r.status === 'not-verified' || r.status === 'unknown-model' || r.status === 'no-hex' ? html`<span class="status-detail">${st.detail}</span>` : ''}`;
}

export class CatalogView {
  private manifest: ReleaseManifest | null = null;
  private rows: CatalogRow[] = [];
  private filter: CatalogFilter = { query: '', mcu: '' };

  constructor(private root: HTMLElement, private cb: CatalogCallbacks) {
    root.innerHTML = html`
      <div class="catalog-tools">
        <label class="field grow">search
          <input type="search" id="cat-q" placeholder="Model number, name or vendor, e.g. 0453 or wurkkos" autocomplete="off">
        </label>
        <label class="field">mcu
          <select id="cat-mcu"><option value="">all</option></select>
        </label>
      </div>
      <p class="visually-hidden" id="cat-count" aria-live="polite"></p>
      <div class="table-wrap"><table class="catalog">
        <thead><tr><th scope="col">model</th><th scope="col">mcu</th><th scope="col">name</th><th scope="col">vendor</th><th scope="col">flashing</th><th scope="col">files</th></tr></thead>
        <tbody id="cat-body"></tbody>
      </table></div>`.html;
    const q = root.querySelector<HTMLInputElement>('#cat-q')!;
    const mcu = root.querySelector<HTMLSelectElement>('#cat-mcu')!;
    q.addEventListener('input', () => { this.filter = { ...this.filter, query: q.value }; this.renderBody(); });
    mcu.addEventListener('change', () => { this.filter = { ...this.filter, mcu: mcu.value }; this.renderBody(); });
    root.querySelector('#cat-body')!.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('button[data-flash]');
      if (!btn) return;
      const row = this.rows.find((r) => r.key === btn.dataset.flash);
      if (row) this.cb.onFlash(row);
    });
  }

  setManifest(m: ReleaseManifest): void {
    this.manifest = m;
    this.rows = catalogRows(m);
    const mcus = [...new Set(this.rows.map((r) => r.mcu).filter((x) => x !== '?'))].sort();
    const sel = this.root.querySelector<HTMLSelectElement>('#cat-mcu')!;
    sel.innerHTML = html`<option value="">all</option>${mcus.map((x) => html`<option value="${x}">${x}</option>`)}`.html;
    sel.value = mcus.includes(this.filter.mcu) ? this.filter.mcu : '';
    this.filter.mcu = sel.value;
    this.renderBody();
  }

  private renderBody(): void {
    const m = this.manifest;
    if (!m) return;
    const shown = filterRows(this.rows, this.filter);
    this.root.querySelector('#cat-count')!.textContent =
      shown.length === this.rows.length ? `${this.rows.length} entries in ${m.tag}` : `${shown.length} of ${this.rows.length} entries in ${m.tag}`;
    const body = this.root.querySelector('#cat-body')!;
    body.innerHTML = shown.length
      ? shown.map((r) => this.row(m, r).html).join('')
      : html`<tr><td colspan="6" class="empty">No entry matches. Search by model number (as blinked by Version Check), name, vendor or MCU.</td></tr>`.html;
  }

  private row(m: ReleaseManifest, r: CatalogRow): Raw {
    return html`<tr class="st-${r.status}">
      <td class="num">${r.modelNumber}</td>
      <td>${r.mcu}</td>
      <td>${r.name}${r.note ? html`<span class="note">${r.note}</span>` : ''}</td>
      <td>${r.vendor}</td>
      <td>${statusCell(r)}</td>
      <td class="files">${r.file ? html`<a href="${hexUrl(m, r.file)}" download="${r.file}">download hex</a>` : ''}
        ${r.readme ? html`<a href="${readmeUrl(m, r.readme)}" target="_blank" rel="noopener">readme</a>` : ''}</td>
    </tr>`;
  }
}
