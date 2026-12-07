/**
 * Backup library section of the backup step (design D8). Pure string templates; the
 * wizard handles the actions (`data-action`, `data-content`).
 */
import type { StoredState } from '../lib/library';
import type { LibraryView } from '../workflow/machine';
import { html, type Raw } from './dom';
import { key } from './panel';

const pad = (n: number) => String(n).padStart(2, '0');

/** `2026-12-07 10:55` in local time. */
export function formatSeen(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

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

function stateItem(st: StoredState, i: LibrarySectionInput): Raw {
  const pending = i.pendingDelete?.kind === 'state' && i.pendingDelete.contentId === st.contentId;
  const what = st.flashEmpty
    ? html`<span class="tag">empty</span> no firmware`
    : st.modelNumber
      ? html`model <span class="num">${st.modelNumber}</span>${st.versionString ? html`, <span class="num">${st.versionString}</span>` : ''}`
      : 'model unknown';
  const seen = st.firstSeen.getTime() === st.lastSeen.getTime()
    ? html`seen ${formatSeen(st.lastSeen)}`
    : html`last seen ${formatSeen(st.lastSeen)}, first seen ${formatSeen(st.firstSeen)}`;
  return html`<li>
    <p class="state-what">${what}${st.contentId === i.view.current ? html` <span class="tag">this backup</span>` : ''}</p>
    <p class="state-seen muted">${seen}<br><span title="first digits of the SHA-256 of flash and EEPROM, to tell states apart">flash ${st.sections.flash.sha256.slice(0, 8)}, EEPROM ${st.sections.eeprom.sha256.slice(0, 8)}</span></p>
    <p class="state-actions">
      <button type="button" class="link-btn" data-action="state-download" data-content="${st.contentId}">download</button>
      <button type="button" class="link-btn" data-action="state-restore" data-content="${st.contentId}" ${i.canRestore ? '' : 'disabled'}>restore flash</button>
      <button type="button" class="link-btn" data-action="state-delete" data-content="${st.contentId}">delete</button></p>
    ${pending ? html`<div class="confirm" role="alert"><p>Delete this backup from this browser? It cannot be recovered unless you downloaded or exported it.</p>
      <p class="actions">${key('delete this backup', 'confirm-delete', 'danger')} ${key('keep it', 'cancel-delete')}</p></div>` : ''}
  </li>`;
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
          <ul class="states-list">${v.states.map((st) => stateItem(st, i))}</ul>`
        : html`<p class="muted">No backups of this light are stored.</p>`}` : ''}
    ${persistenceLine(v)}
    <p class="actions">${key('export all', 'library-export')}
      <label class="file-key">import<input type="file" id="library-import" accept=".zip"></label>
      ${chip ? key('delete this light', 'chip-delete') : ''}</p>
    ${i.pendingDelete?.kind === 'chip' && chip ? html`<div class="confirm" role="alert">
      <p>Delete ${chip.name ?? 'this light'} with its name and all ${v.states.length} stored ${v.states.length === 1 ? 'backup' : 'backups'} from this browser?</p>
      <p class="actions">${key('delete this light and its backups', 'confirm-delete', 'danger')} ${key('keep it', 'cancel-delete')}</p></div>` : ''}
  </section>`;
}
