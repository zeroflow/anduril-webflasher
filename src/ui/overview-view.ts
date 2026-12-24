/**
 * Overview "Backups in this browser" (change add-backup-overview, design D2): every stored
 * light, expandable to its states, with download, rename, delete, export and import. Restore
 * is offered only for the connected light (and the unidentified group of its ISP MCU); the
 * write goes through the wizard.
 */
import { formatSeen } from '../lib/backup';
import { isModelGroup, isUnidentifiedGroup } from '../lib/library';
import type { ChipSummary } from '../lib/library-store';
import type { PersistenceStatus } from '../lib/persistence';
import { download, html, revealIfHidden, type Raw } from './dom';
import { cancelKey, confirmKey, stateTable } from './library-view';
import type { OverviewModel, OverviewState } from './overview-model';
import { caution, formatSerialGroups, key, lampWord, notice } from './panel';
import { helpKey, helpText } from './explain';

/** Persistence as a status-lamp line (spec backup-library "Persistent storage is requested"). */
function persistenceLine(p: PersistenceStatus | null): Raw {
  switch (p) {
    case 'persistent':
      return html`<p class="persist">${lampWord('ok', 'The browser keeps these backups until you delete them.')}</p>`;
    case 'may-be-cleared':
    case 'unsupported':
      return caution('This browser may clear these backups when it runs short of space or when site data is cleared. Use “export all” to keep a copy.');
    default:
      return html``;
  }
}

const ASKS = 'The page asks before restoring, because it cannot tell which light of this model a backup was taken from.';
const ASKS_UNIDENTIFIED = 'The page asks before restoring, because it cannot tell which light a backup was taken from.';
const UNIDENTIFIED_HELP = 'These backups have neither a serial number nor a model number: the MCU has no serial number, and no model number was found in the flash (custom firmware, other firmware, or an empty flash). They may come from several lights, are told apart by date and checksums, and cannot be named.';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Catalog name of a model group, as in the device readout: `hank noctigon-dm11-boost`; the unidentified group by its MCU. */
function groupName(c: ChipSummary, s: OverviewState): { text: string; heading: Raw } {
  if (isUnidentifiedGroup(c)) return { text: `${c.mcu}, no serial or model number`, heading: html`${c.mcu}, no serial or model number` };
  const m = c.modelNumber ? s.models.get(c.modelNumber) : undefined;
  if (!m) return { text: `model ${c.modelNumber ?? '?'}`, heading: html`model ${c.modelNumber ?? '?'}` };
  const rest = m.vendor && m.name.startsWith(`${m.vendor}-`) ? m.name.slice(m.vendor.length + 1) : null;
  return rest
    ? { text: `${m.vendor} ${rest}`, heading: html`<span class="chip-vendor">${m.vendor}</span> ${rest}` }
    : { text: m.name, heading: html`${m.name}` };
}

/** Row heading: the user's name, else the MCU; a model group (ISP, no serial) by its catalog name (D8). */
const chipHeading = (c: ChipSummary, s: OverviewState): Raw | string => (isModelGroup(c) ? groupName(c, s).heading : c.name ?? c.mcu);

function chipBody(c: ChipSummary, s: OverviewState): Raw {
  const states = s.expanded.get(c.chipId);
  const p = s.pendingDelete?.chipId === c.chipId ? s.pendingDelete : null;
  const group = isModelGroup(c);
  const unidentified = isUnidentifiedGroup(c);
  const label = group ? groupName(c, s).text : c.name ?? `this ${c.mcu} light`;
  // The connected light (design D7): name suggestion, restore and "this backup".
  const conn = c.chipId === s.connected ? s.connectedInfo : null;
  // The MCU's unidentified group while another ISP light of that MCU is connected (keep-unidentified-backups D3).
  const also = !conn && s.connectedInfo?.alsoRestore === c.chipId ? s.connectedInfo : null;
  const restoreOn = conn ?? also;
  const suggested = conn?.suggestedName ?? '';
  const asks = unidentified ? ASKS_UNIDENTIFIED : ASKS;
  return html`<div class="chip-body">
    ${unidentified
      ? html`<p class="hint">Backups without serial or model number.${helpKey(`overview:group:${c.chipId}`, 'this group')}</p>
        ${helpText(`overview:group:${c.chipId}`, html`<p>${UNIDENTIFIED_HELP}</p>`)}`
      : group
      ? html`<p class="hint">Backups of this model.${helpKey(`overview:group:${c.chipId}`, 'grouping by model')}</p>
        ${helpText(`overview:group:${c.chipId}`, html`<p>This MCU has no serial number, so its backups are grouped by the model number of the firmware read. Backups of several lights of this model can be listed here, and they cannot be named.</p>`)}`
      : html`<form class="name-form overview-name" data-chip="${c.chipId}">
      <label class="field">name of this light
        <input type="text" name="chip-name" maxlength="60" autocomplete="off" value="${c.name ?? ''}" placeholder="${suggested || 'e.g. DA1K living room'}" data-suggested="${suggested}"></label>
      <button type="submit">${c.name ? 'rename' : 'save name'}</button>
    </form>`}
    ${states === null || states === undefined
      ? html`<p class="muted">Reading the stored backups…</p>`
      : states.length
        ? stateTable(states, {
          chipId: c.chipId,
          pendingDelete: p?.kind === 'state' ? p.contentId : null,
          caption: `Stored states of ${label}`,
          ...(restoreOn ? { restore: restoreOn.canRestore ? 'enabled' as const : 'disabled' as const, current: conn ? conn.current : null } : {}),
        })
        : html`<p class="muted">No backups of this light are stored.</p>`}
    ${conn
      ? html`<p class="hint">This light is connected. “restore flash” writes only the flash; the progress shows in “Update a light” above.${conn.canRestore ? '' : ' It is available once the backup of this session has been read.'}${group ? helpKey(`overview:asks:${c.chipId}`, unidentified ? 'restoring from this group' : 'restoring a model group', asks) : ''}</p>
        ${group ? helpText(`overview:asks:${c.chipId}`, html`<p>${asks}</p>`) : ''}`
      : also
        ? html`<p class="hint">An ${c.mcu} light is connected. “restore flash” writes only the flash of one of these backups onto it; the progress shows in “Update a light” above.${also.canRestore ? '' : ' It is available once the backup of this session has been read.'}${helpKey(`overview:asks:${c.chipId}`, 'restoring from this group', asks)}</p>
          ${helpText(`overview:asks:${c.chipId}`, html`<p>${asks}</p>`)}`
        : group ? '' : html`<p class="hint">Connect this light to restore one of its backups.</p>`}
    <p class="actions"><button type="button" data-action="chip-delete" data-chip="${c.chipId}">${group ? 'delete these backups' : 'delete this light'}</button></p>
    ${p?.kind === 'chip' ? html`<div class="confirm" role="alert">
      <p>${group
        ? `Delete ${c.stateCount === 1 ? 'the stored backup' : `all ${c.stateCount} stored backups`} of ${label}${unidentified ? '' : ` (model ${c.modelNumber ?? '?'}, ${c.mcu})`}`
        : `Delete ${label} with its name and ${c.stateCount === 1 ? 'its stored backup' : `all ${c.stateCount} stored backups`}`} from this browser? They cannot be recovered unless you downloaded or exported them.</p>
      <p class="actions">${confirmKey(group ? 'delete these backups' : 'delete this light and its backups', c.chipId)} ${cancelKey(c.chipId)}</p></div>` : ''}
  </div>`;
}

/** One fact of a light: label and value in a fixed column (design D6). */
function fact(name: string, label: string, value: Raw | string): Raw {
  return html`<span class="fact fact-${name}"><span class="fact-label">${label}</span> <span class="fact-value">${value}</span></span>`;
}

function chipItem(c: ChipSummary, s: OverviewState): Raw {
  const open = s.expanded.has(c.chipId);
  return html`<li><details class="chip" data-chip="${c.chipId}" ${open ? 'open' : ''}>
    <summary>
      <span class="chip-head"><h3 class="chip-name">${chipHeading(c, s)}</h3>${c.chipId === s.connected ? html` <span class="tag mark">connected</span>` : ''}</span>
      <span class="chip-facts">
        ${fact('mcu', 'mcu', c.mcu)}
        ${fact('serial', 'serial', c.serial === null ? html`<span class="muted">${isUnidentifiedGroup(c) ? 'none, no model number' : 'none, grouped by model'}</span>` : html`<span class="num">${formatSerialGroups(c.serial)}</span>`)}
        ${fact('states', 'stored', plural(c.stateCount, 'state', 'states'))}
        ${fact('seen', 'last seen', html`<span class="num">${formatSeen(c.lastSeen)}</span>`)}
      </span>
    </summary>
    ${open ? chipBody(c, s) : ''}
  </details></li>`;
}

/** The overview's content, from the model state. Pure: tested in tests/overview-view.test.ts. */
export function overviewSection(s: OverviewState): Raw {
  if (s.status === 'loading') return html`<p class="muted">Reading the backups in this browser…</p>`;
  if (s.status === 'unavailable') {
    return notice({ level: 'fault', text: `Backups cannot be kept or shown in this browser: its storage could not be opened (${s.error}). Download each backup as ZIP to keep it; the rest of the page works.` });
  }
  const empty = s.chips.length === 0;
  return html`
    ${empty ? '' : persistenceLine(s.persistence)}
    <p class="actions">${empty ? '' : key('export all', 'library-export')}
      <label class="file-key">import<input type="file" id="overview-import" accept=".zip"></label></p>
    ${s.message ? notice(s.message) : ''}
    ${s.error ? notice({ level: 'fault', text: s.error }) : ''}
    ${empty
      ? html`<p class="muted">No backups are stored in this browser. A backup is kept here when a light is connected and read; “import” adds an export or a backup ZIP.</p>`
      : html`<p class="muted">${plural(s.chips.length, 'light', 'lights')}, most recently seen first. Open a light to see its stored states.</p>
        <ul class="chip-list">${s.chips.map((c) => chipItem(c, s))}</ul>`}`;
}

export interface OverviewOptions {
  /** Restore a stored state of entry `chipId` onto the connected light (the workflow writes; design D7). */
  onRestore?(contentId: string, chipId: string): Promise<void>;
}

export class OverviewView {
  private rendered = false;
  private lastFault: string | null = null;

  constructor(private root: HTMLElement, private model: OverviewModel, private opts: OverviewOptions = {}) {
    root.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
      if (btn && !btn.disabled) void this.act(btn.dataset.action!, btn.dataset.chip, btn.dataset.content);
    });
    // `toggle` does not bubble.
    root.addEventListener('toggle', (ev) => {
      const d = ev.target as HTMLDetailsElement;
      if (!(d instanceof HTMLDetailsElement) || !d.dataset.chip) return;
      if (d.open) void this.model.expand(d.dataset.chip);
      else this.model.collapse(d.dataset.chip);
    }, true);
    root.addEventListener('submit', (ev) => {
      const form = ev.target as HTMLFormElement;
      if (!form.classList.contains('overview-name')) return;
      ev.preventDefault();
      const input = form.querySelector<HTMLInputElement>('input[name="chip-name"]')!;
      // With no name stored yet, an empty field confirms the suggested name (the identified
      // model of the connected light); emptying an existing name clears it.
      const name = input.value.trim() || (input.defaultValue === '' ? input.dataset.suggested ?? '' : '');
      void this.run(() => this.model.rename(form.dataset.chip!, name || null));
    });
    root.addEventListener('change', (ev) => {
      const t = ev.target as HTMLElement;
      if (t instanceof HTMLInputElement && t.id === 'overview-import' && t.files?.[0]) {
        const f = t.files[0];
        t.value = '';
        void f.arrayBuffer().then((buf) => this.run(() => this.model.importFile(f.name, new Uint8Array(buf))));
      }
    });
    model.subscribe((s) => this.render(s));
    void model.load();
  }

  private async run(fn: () => Promise<void> | void): Promise<void> {
    try {
      await fn();
    } catch (e) {
      this.model.report((e as Error).message); // shown in the overview, next to the action
    }
  }

  private act(action: string, chipId?: string, contentId?: string): Promise<void> {
    const m = this.model;
    switch (action) {
      case 'state-download': return this.run(async () => { const z = await m.download(chipId!, contentId!); download(z.name, z.bytes, 'application/zip'); });
      case 'state-restore': return this.opts.onRestore ? this.opts.onRestore(contentId!, chipId!) : Promise.resolve();
      case 'state-delete': return this.run(() => m.askDelete({ kind: 'state', chipId: chipId!, contentId: contentId! }));
      case 'chip-delete': return this.run(() => m.askDelete({ kind: 'chip', chipId: chipId! }));
      case 'cancel-delete': return this.run(() => m.askDelete(null));
      case 'confirm-delete': return this.run(() => m.confirmDelete());
      case 'library-export': return this.run(async () => { const z = await m.exportAll(); download(z.name, z.bytes, 'application/zip'); });
      default: return Promise.resolve();
    }
  }

  private render(s: OverviewState): void {
    // Keep what the user is typing in a name field across re-renders.
    const active = document.activeElement;
    const typed = [...this.root.querySelectorAll<HTMLInputElement>('.overview-name input')]
      .filter((i) => i.value !== i.defaultValue || i === active)
      .map((i) => ({ chip: i.closest<HTMLFormElement>('form')!.dataset.chip!, value: i.value, focused: i === active }));
    this.root.innerHTML = overviewSection(s).html;
    // A new refusal or error is brought into view (spec appearance "New faults are brought into view").
    const fault = s.message?.level === 'fault' ? s.message.text : s.error;
    if (this.rendered && fault && fault !== this.lastFault) revealIfHidden(this.root.querySelector('.notice.fault'), 'whole');
    this.lastFault = fault ?? null;
    this.rendered = true;
    for (const t of typed) {
      const input = this.root.querySelector<HTMLInputElement>(`.overview-name[data-chip="${CSS.escape(t.chip)}"] input`);
      if (!input) continue;
      input.value = t.value;
      if (t.focused) input.focus();
    }
  }
}
