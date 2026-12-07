/**
 * Overview "Backups in this browser" (change add-backup-overview, design D2): every stored
 * light, expandable to its states, with download, rename, delete, export and import. No
 * restore here: writing needs the connected light and goes through the wizard.
 */
import { formatSeen } from '../lib/backup';
import type { ChipSummary } from '../lib/library-store';
import type { PersistenceStatus } from '../lib/persistence';
import { download, html, type Raw } from './dom';
import { cancelKey, confirmKey, stateTable } from './library-view';
import type { OverviewModel, OverviewState } from './overview-model';
import { formatSerialGroups, key } from './panel';

function persistenceLine(p: PersistenceStatus | null): Raw {
  switch (p) {
    case 'persistent':
      return html`<p class="muted">The browser keeps these backups until you delete them.</p>`;
    case 'may-be-cleared':
    case 'unsupported':
      return html`<p class="caution">This browser may clear these backups when it runs short of space or when site data is cleared. Use “export all” to keep a copy.</p>`;
    default:
      return html``;
  }
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function chipBody(c: ChipSummary, s: OverviewState): Raw {
  const states = s.expanded.get(c.chipId);
  const p = s.pendingDelete?.chipId === c.chipId ? s.pendingDelete : null;
  const label = c.name ?? `this ${c.mcu} light`;
  return html`<div class="chip-body">
    <form class="name-form overview-name" data-chip="${c.chipId}">
      <label class="field">name of this light
        <input type="text" name="chip-name" maxlength="60" autocomplete="off" value="${c.name ?? ''}" placeholder="e.g. DA1K living room"></label>
      <button type="submit">${c.name ? 'rename' : 'save name'}</button>
    </form>
    ${states === null || states === undefined
      ? html`<p class="muted">Reading the stored backups…</p>`
      : states.length
        ? stateTable(states, {
          chipId: c.chipId,
          pendingDelete: p?.kind === 'state' ? p.contentId : null,
          caption: `Stored states of ${label}`,
        })
        : html`<p class="muted">No backups of this light are stored.</p>`}
    ${c.chipId === s.connected
      ? html`<p class="muted">This light is connected: restore its backups in “Update a light” above.</p>`
      : html`<p class="muted">Connect this light to restore one of its backups.</p>`}
    <p class="actions"><button type="button" data-action="chip-delete" data-chip="${c.chipId}">delete this light</button></p>
    ${p?.kind === 'chip' ? html`<div class="confirm" role="alert">
      <p>Delete ${label} with its name and ${c.stateCount === 1 ? 'its stored backup' : `all ${c.stateCount} stored backups`} from this browser? They cannot be recovered unless you downloaded or exported them.</p>
      <p class="actions">${confirmKey('delete this light and its backups', c.chipId)} ${cancelKey(c.chipId)}</p></div>` : ''}
  </div>`;
}

function chipItem(c: ChipSummary, s: OverviewState): Raw {
  const open = s.expanded.has(c.chipId);
  return html`<li><details class="chip" data-chip="${c.chipId}" ${open ? 'open' : ''}>
    <summary>
      <span class="chip-name">${c.name ?? c.mcu}</span>${c.chipId === s.connected ? html` <span class="tag">connected</span>` : ''}
      <span class="chip-facts">
        ${c.name ? html`<span><span class="visually-hidden">MCU </span>${c.mcu}</span>` : ''}
        <span>serial <span class="num">${formatSerialGroups(c.serial)}</span></span>
        <span>${plural(c.stateCount, 'state', 'states')}</span>
        <span>last seen <span class="num">${formatSeen(c.lastSeen)}</span></span>
      </span>
    </summary>
    ${open ? chipBody(c, s) : ''}
  </details></li>`;
}

/** The overview's content, from the model state. Pure: tested in tests/overview-view.test.ts. */
export function overviewSection(s: OverviewState): Raw {
  if (s.status === 'loading') return html`<p class="muted">Reading the backups in this browser…</p>`;
  if (s.status === 'unavailable') {
    return html`<p class="caution" role="alert">Backups cannot be kept or shown in this browser: its storage could not be opened (${s.error}). Download each backup as ZIP to keep it; the rest of the page works.</p>`;
  }
  const empty = s.chips.length === 0;
  return html`
    ${empty ? '' : persistenceLine(s.persistence)}
    <p class="actions">${empty ? '' : key('export all', 'library-export')}
      <label class="file-key">import<input type="file" id="overview-import" accept=".zip"></label></p>
    ${s.message ? html`<p class="notice" role="status">${s.message}</p>` : ''}
    ${s.error ? html`<p class="caution" role="alert">${s.error}</p>` : ''}
    ${empty
      ? html`<p class="muted">No backups are stored in this browser. A backup is kept here when a light is connected and read; “import” adds an export or a backup ZIP.</p>`
      : html`<p class="muted">${plural(s.chips.length, 'light', 'lights')}, most recently seen first. Open a light to see its stored states.</p>
        <ul class="chip-list">${s.chips.map((c) => chipItem(c, s))}</ul>`}`;
}

export class OverviewView {
  constructor(private root: HTMLElement, private model: OverviewModel) {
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
      void this.run(() => this.model.rename(form.dataset.chip!, input.value.trim() || null));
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
    for (const t of typed) {
      const input = this.root.querySelector<HTMLInputElement>(`.overview-name[data-chip="${CSS.escape(t.chip)}"] input`);
      if (!input) continue;
      input.value = t.value;
      if (t.focused) input.focus();
    }
  }
}
