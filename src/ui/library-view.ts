/**
 * Stored-state table, shared by every light in the overview (change add-backup-overview D3,
 * rework-page-hierarchy D7–D9). Pure string templates; the overview handles the actions
 * (`data-action`, `data-content`, `data-chip`).
 */
import { BACKUP_SECTIONS, formatSeen } from '../lib/backup';
import type { StoredState } from '../lib/library';
import { html, type Raw } from './dom';
import { checksumDetails, shortSum } from './panel';

/** What the UI holds besides the workflow state: a delete waiting for confirmation. */
/** In the overview it names the chip (`chipId`); in the wizard it is the connected one. */
export type PendingDelete = { kind: 'state'; contentId: string; chipId?: string } | { kind: 'chip'; chipId?: string } | null;

export interface StateTableOptions {
  /** Restore action: offered (enabled or disabled) only for the connected light; absent: none. */
  restore?: 'enabled' | 'disabled';
  /** Content id of this session's backup, marked in its row. */
  current?: string | null;
  /** Content id of a state whose delete waits for confirmation. */
  pendingDelete?: string | null;
  /** Chip the rows belong to, set as `data-chip` on the actions (overview). */
  chipId?: string;
  /** Accessible table name. */
  caption?: string;
}

const COLUMNS = ['date', 'model', 'version', 'content', 'actions'] as const;

function seenCell(st: StoredState): Raw {
  // Compared as shown (to the minute): seconds apart is not worth a second line.
  if (formatSeen(st.firstSeen) === formatSeen(st.lastSeen)) return html`<span class="num">${formatSeen(st.lastSeen)}</span>`;
  return html`<span class="num">${formatSeen(st.lastSeen)}</span><span class="state-first muted">first seen ${formatSeen(st.firstSeen)}</span>`;
}

function contentCell(st: StoredState): Raw {
  // Fingerprint marks plus the first hex digits tell states apart; the full SHA-256 of
  // every section is collapsed below (design D8/D9).
  const sums = html`<span class="state-sums" title="first digits of the SHA-256 of flash and EEPROM, to tell states apart">${shortSum('flash', st.sections.flash.sha256)}${shortSum('EEPROM', st.sections.eeprom.sha256)}</span>`;
  const full = Object.fromEntries(BACKUP_SECTIONS.filter((sec) => st.sections[sec]).map((sec) => [sec, st.sections[sec]]));
  return html`${st.flashEmpty ? html`<span class="tag">empty</span> ` : ''}${sums}${checksumDetails(full)}`;
}

function stateRow(st: StoredState, o: StateTableOptions): Raw {
  const chip = o.chipId ? html` data-chip="${o.chipId}"` : '';
  const btn = (action: string, label: string, disabled = false) =>
    html`<button type="button" class="link-btn" data-action="${action}" data-content="${st.contentId}"${chip} ${disabled ? 'disabled' : ''}>${label}</button>`;
  const model = st.flashEmpty ? html`<span class="muted">no firmware</span>` : st.modelNumber ? html`<span class="num">${st.modelNumber}</span>` : html`<span class="muted">unknown</span>`;
  const version = st.versionString ? html`<span class="num">${st.versionString}</span>` : html`<span class="muted">–</span>`;
  const row = html`<tr${st.contentId === o.current ? html` class="current"` : ''}>
    <td data-label="date">${seenCell(st)}${st.contentId === o.current ? html` <span class="tag mark">this backup</span>` : ''}</td>
    <td data-label="model">${model}</td>
    <td data-label="version">${version}</td>
    <td data-label="content">${contentCell(st)}</td>
    <td data-label="actions" class="state-actions"><span class="keys">${btn('state-download', 'download')}
      ${o.restore ? btn('state-restore', 'restore flash', o.restore === 'disabled') : ''}
      ${btn('state-delete', 'delete')}</span></td>
  </tr>`;
  if (o.pendingDelete !== st.contentId) return row;
  return html`${row}<tr class="confirm-row"><td colspan="${COLUMNS.length}"><div class="confirm" role="alert"><p>Delete this backup from this browser? It cannot be recovered unless you downloaded or exported it.</p>
    <p class="actions">${confirmKey('delete this backup', o.chipId)} ${cancelKey(o.chipId)}</p></div></td></tr>`;
}

/** Keys of a delete confirmation; the overview adds the chip they concern. */
export function confirmKey(label: string, chipId?: string): Raw {
  return html`<button type="button" class="danger" data-action="confirm-delete"${chipId ? html` data-chip="${chipId}"` : ''}>${label}</button>`;
}

export function cancelKey(chipId?: string): Raw {
  return html`<button type="button" data-action="cancel-delete"${chipId ? html` data-chip="${chipId}"` : ''}>keep it</button>`;
}

/** Stored states in fixed columns, in the given (newest first) order (design D3). */
export function stateTable(states: StoredState[], o: StateTableOptions = {}): Raw {
  return html`<div class="states-wrap"><table class="states">
    ${o.caption ? html`<caption class="visually-hidden">${o.caption}</caption>` : ''}
    <thead><tr>${COLUMNS.map((c) => html`<th scope="col">${c}</th>`)}</tr></thead>
    <tbody>${states.map((st) => stateRow(st, o))}</tbody></table></div>`;
}
