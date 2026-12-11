/**
 * Section "Favourite settings" below the update frame (change add-favourite-settings, design D5):
 * the stored favourites by meaning, and an editor over the settings of all builds of the newest
 * release with a combined layout. Works without a light and without Web Serial; it never writes
 * to a light, so it has no write key.
 */
import { elementKey } from '../lib/settings-model';
import { html, type Raw } from './dom';
import type { FavouritesModel, FavouritesState } from './favourites-model';
import { key, notice } from './panel';
import { dragLevel, type DragHandle } from './ramp-axis';
import { dragHandleOf, settingsTable } from './settings-view';
import { settingEdit } from './wizard-view';

const INTRO = 'Settings you want on every light, chosen once and kept in this browser. They are stored by meaning: a strobe mode by its name, a level of the ramp, a tint by its channel mode. In “Settings of this light” of a connected light, “apply favourites” fills in those that fit its build, for you to review and write.';

function list(m: FavouritesModel): Raw {
  const items = m.list();
  if (!items.length) return html`<p class="muted" id="favourites-empty">No favourite settings yet. Choose them with “edit”, or mark settings with ☆ in the settings of a connected light.</p>`;
  return html`<ul class="favourites-list" id="favourites-list">${items.map((i) => html`<li><span class="setting-label">${i.label}</span> ${i.value}</li>`)}</ul>`;
}

function editor(s: FavouritesState, m: FavouritesModel): Raw {
  const ed = m.editor()!;
  const e = s.editing!;
  const release = s.combined.kind === 'ready' ? s.combined.release : '';
  const total = ed.layout.builds ?? 0;
  return html`<div class="favourites-editor" id="favourites-editor">
    <p>All settings of the ${total} builds of release ${release} with a known settings layout. Mark a setting to include it; unmarked settings show the most common default and are not part of your favourites.
      Calibration of one light (temperature, voltage, jump start, aux driver current) is never a favourite.</p>
    ${e.hidden.length ? html`<p class="hint">Also kept, not shown here: ${e.hidden.length === 1 ? 'one favourite' : `${e.hidden.length} favourites`} marked on a light that the settings of all builds cannot show, such as the channel modes in rotation.</p>` : ''}
    ${settingsTable(ed)}
    ${e.error ? html`<p class="field-error" role="alert">${e.error}</p>` : ''}
    <p class="actions">${key('save', 'fav-save', 'primary')} ${key('cancel', 'fav-cancel')}</p></div>`;
}

/** The section's markup for a state. */
export function favouritesSection(s: FavouritesState, m: FavouritesModel): Raw {
  if (s.status.kind === 'loading') return html`<p class="muted">Reading the favourite settings…</p>`;
  if (s.status.kind === 'error') return html`${notice({ level: 'fault', text: s.status.message })}`;
  if (s.editing && s.combined.kind === 'ready') return editor(s, m);
  const hasItems = m.list().length > 0;
  const editable = s.combined.kind === 'ready';
  const cannot = s.combined.kind === 'none'
    ? html`<p class="muted" id="favourites-cannot-edit">Favourites cannot be edited yet: no release on this page has the settings of all its builds${s.combined.error ? ` (${s.combined.error})` : ''}.</p>`
    : s.combined.kind === 'loading' ? html`<p class="muted">Loading the settings of all builds…</p>` : '';
  return html`<p class="hint">${INTRO}</p>
    ${list(m)}
    ${cannot}
    <p class="actions">${key('edit', 'fav-edit', 'plain', !editable)} ${hasItems ? key('remove all', 'fav-remove-all') : ''}</p>
    ${s.confirmRemove && hasItems ? html`<div class="confirm" role="alert"><p>Remove all favourite settings from this browser? Lights are not changed.</p>
      <p class="actions">${key('remove all favourites', 'fav-remove-confirm', 'primary')} ${key('cancel', 'fav-remove-cancel')}</p></div>` : ''}`;
}

export class FavouritesView {
  private drag: DragHandle | null = null;

  constructor(private readonly root: HTMLElement, private readonly model: FavouritesModel, private readonly onError: (message: string) => void = () => undefined) {
    root.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
      if (btn && !btn.disabled) void this.act(btn.dataset.action!);
    });
    root.addEventListener('input', (ev) => {
      const t = ev.target as HTMLElement;
      if (t instanceof HTMLInputElement && t.type === 'text' && t.dataset.field !== undefined && t.dataset.element !== undefined) {
        void this.run(() => model.editText(Number(t.dataset.field), Number(t.dataset.element), t.value));
      }
    });
    root.addEventListener('change', (ev) => {
      const t = ev.target as HTMLElement;
      if (t instanceof HTMLInputElement && t.dataset.mark) {
        const [fi, index] = t.dataset.mark.split(':').map(Number);
        void this.run(() => model.mark(fi, index, t.checked));
        return;
      }
      if ((t instanceof HTMLSelectElement || t instanceof HTMLInputElement) && t.dataset.control && t.dataset.field !== undefined) {
        const edit = settingEdit(t);
        if (edit) void this.run(() => model.editControl(Number(t.dataset.field), Number(t.dataset.element), edit));
      }
    });
    // Ramp axis: a marked floor or ceiling can be dragged, as in the light editor.
    root.addEventListener('pointerdown', (ev) => {
      const h = (ev.target as Element | null)?.closest?.('[data-handle]') as HTMLElement | null;
      if (!h || ev.button !== 0) return;
      this.drag = dragHandleOf(model.editor(), Number(h.dataset.field), Number(h.dataset.element), h.dataset.handle ?? '');
      if (this.drag) ev.preventDefault();
    });
    root.addEventListener('pointermove', (ev) => {
      if (!this.drag) return;
      if (ev.buttons === 0) { this.drag = null; return; }
      this.dragTo(ev.clientX);
    });
    const end = (ev: PointerEvent) => {
      if (this.drag && ev.type === 'pointerup') this.dragTo(ev.clientX);
      this.drag = null;
    };
    root.addEventListener('pointerup', end);
    root.addEventListener('pointercancel', end);
    model.subscribe(() => this.render());
  }

  private dragTo(clientX: number): void {
    const d = this.drag!;
    const ed = this.model.editor();
    const svg = this.root.querySelector('#ramp-axis');
    if (!ed || !svg || !ed.layout.facts || !(ed.mode.kind === 'favourites' && ed.mode.marked.has(elementKey(d.fi, d.index)))) { this.drag = null; return; }
    const level = dragLevel(clientX, svg.getBoundingClientRect(), ed.layout.facts.rampSize, d);
    if (ed.inputs[d.fi][d.index] !== String(level)) void this.run(() => this.model.editText(d.fi, d.index, String(level)));
  }

  private async run(fn: () => Promise<void> | void): Promise<void> {
    try {
      await fn();
    } catch (e) {
      this.onError((e as Error).message);
    }
  }

  private act(action: string): Promise<void> {
    const m = this.model;
    switch (action) {
      case 'fav-edit': return this.run(() => m.edit());
      case 'fav-save': return this.run(() => m.save());
      case 'fav-cancel': return this.run(() => m.cancel());
      case 'fav-remove-all': return this.run(() => m.askRemoveAll());
      case 'fav-remove-confirm': return this.run(() => m.removeAll());
      case 'fav-remove-cancel': return this.run(() => m.cancelRemoveAll());
      default: return Promise.resolve();
    }
  }

  private render(): void {
    // Re-rendering replaces the inputs: keep the focused input and its caret, as the wizard does.
    const doc = typeof document === 'undefined' ? null : document;
    const active = doc?.activeElement;
    const focus = doc && (active instanceof HTMLInputElement || active instanceof HTMLSelectElement) && active.id && this.root.contains(active)
      ? { id: active.id, start: active instanceof HTMLInputElement && active.type === 'text' ? active.selectionStart : null, end: active instanceof HTMLInputElement && active.type === 'text' ? active.selectionEnd : null } : null;
    this.root.innerHTML = favouritesSection(this.model.state, this.model).html;
    if (focus) {
      const el = doc!.getElementById(focus.id);
      if ((el instanceof HTMLInputElement || el instanceof HTMLSelectElement) && !el.disabled) {
        el.focus({ preventScroll: true });
        if (el instanceof HTMLInputElement && el.type === 'text' && focus.start !== null) el.setSelectionRange(focus.start, focus.end);
      }
    }
  }
}
