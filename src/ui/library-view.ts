/**
 * Backup library section of the backup step (design D8). Pure string templates; the
 * wizard handles the actions (`data-action`, `data-content`).
 */
import { formatSeen } from '../lib/backup';
import type { StoredState } from '../lib/library';
import type { LibraryView } from '../workflow/machine';
import { html, type Raw } from './dom';
import { key } from './panel';

/** What the UI holds besides the workflow state: a delete waiting for confirmation. */
export type PendingDelete = { kind: 'state'; contentId: string } | { kind: 'chip' } | null;

export interface LibrarySectionInput {
  view: LibraryView;
  /** Suggested name (the identified model), shown as placeholder. */
  suggestedName: string | null;
  pendingDelete: PendingDelete;
  /** Restores possible now (workflow in a state that allows writing). */
  canRestore: boolean;
}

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
  if (st.firstSeen.getTime() === st.lastSeen.getTime()) return html`<span class="num">${formatSeen(st.lastSeen)}</span>`;
  return html`<span class="num">${formatSeen(st.lastSeen)}</span><span class="state-first muted">first seen ${formatSeen(st.firstSeen)}</span>`;
}

function contentCell(st: StoredState): Raw {
  const sums = html`<span class="state-sums" title="first digits of the SHA-256 of flash and EEPROM, to tell states apart"><span class="sum">flash <span class="num">${st.sections.flash.sha256.slice(0, 8)}</span></span>, <span class="sum">EEPROM <span class="num">${st.sections.eeprom.sha256.slice(0, 8)}</span></span></span>`;
  return st.flashEmpty ? html`<span class="tag">empty</span> ${sums}` : sums;
}

function stateRow(st: StoredState, o: StateTableOptions): Raw {
  const chip = o.chipId ? html` data-chip="${o.chipId}"` : '';
  const btn = (action: string, label: string, disabled = false) =>
    html`<button type="button" class="link-btn" data-action="${action}" data-content="${st.contentId}"${chip} ${disabled ? 'disabled' : ''}>${label}</button>`;
  const model = st.flashEmpty ? html`<span class="muted">no firmware</span>` : st.modelNumber ? html`<span class="num">${st.modelNumber}</span>` : html`<span class="muted">unknown</span>`;
  const version = st.versionString ? html`<span class="num">${st.versionString}</span>` : html`<span class="muted">–</span>`;
  const row = html`<tr${st.contentId === o.current ? html` class="current"` : ''}>
    <td data-label="date">${seenCell(st)}${st.contentId === o.current ? html` <span class="tag">this backup</span>` : ''}</td>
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

function persistenceLine(v: LibraryView): Raw {
  switch (v.persistence) {
    case 'persistent':
      return html`<p class="muted">The browser keeps these backups until you delete them.</p>`;
    case 'may-be-cleared':
    case 'unsupported':
      return html`<p class="caution">This browser may clear these backups when it runs short of space or when site data is cleared. Use “export all” to keep a copy.</p>`;
    default:
      return html``;
  }
}

function storedLine(v: LibraryView): Raw {
  // The session's state may have been deleted since (here or in the overview).
  if (!v.states.some((st) => st.contentId === v.current)) return html``;
  if (v.stored === 'added') return html`<p>This backup is kept in this browser.</p>`;
  if (v.stored === 'updated') return html`<p>This backup is already kept in this browser: the light has not changed since an earlier backup.</p>`;
  return html``;
}

export function librarySection(i: LibrarySectionInput): Raw {
  const v = i.view;
  const chip = v.chip;
  return html`<section class="block library" aria-labelledby="library-title"><h3 id="library-title">Backups in this browser</h3>
    ${v.error ? html`<p class="caution" role="alert">${v.error}</p>` : ''}
    ${storedLine(v)}
    ${chip ? html`
      <form id="chip-name-form" class="name-form">
        <label class="field">name of this light
          <input type="text" id="chip-name" maxlength="60" autocomplete="off" value="${chip.name ?? ''}" placeholder="${i.suggestedName ?? 'e.g. DA1K living room'}" data-suggested="${i.suggestedName ?? ''}"></label>
        <button type="submit">${chip.name ? 'rename' : 'save name'}</button>
      </form>
      ${v.states.length
        ? html`<p class="muted">${v.states.length} stored ${v.states.length === 1 ? 'state' : 'states'} of this light, newest first. Restoring writes the flash only.</p>
          ${stateTable(v.states, {
            restore: i.canRestore ? 'enabled' : 'disabled',
            current: v.current,
            pendingDelete: i.pendingDelete?.kind === 'state' ? i.pendingDelete.contentId : null,
            caption: 'Stored states of this light',
          })}`
        : html`<p class="muted">No backups of this light are stored.</p>`}` : ''}
    ${persistenceLine(v)}
    <p class="actions">${key('export all', 'library-export')}
      <label class="file-key">import<input type="file" id="library-import" accept=".zip"></label>
      ${chip ? key('delete this light', 'chip-delete') : ''}</p>
    ${i.pendingDelete?.kind === 'chip' && chip ? html`<div class="confirm" role="alert">
      <p>Delete ${chip.name ?? 'this light'} with its name and all ${v.states.length} stored ${v.states.length === 1 ? 'backup' : 'backups'} from this browser?</p>
      <p class="actions">${confirmKey('delete this light and its backups')} ${cancelKey()}</p></div>` : ''}
  </section>`;
}
