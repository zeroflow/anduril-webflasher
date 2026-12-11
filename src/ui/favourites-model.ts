/**
 * State and actions of the section "Favourite settings" (change add-favourite-settings, design D5).
 * No DOM here: `FavouritesView` renders `state` and forwards user actions. Works without a light
 * and without Web Serial; nothing here writes to a light.
 */
import type { CatalogSource } from '../lib/build-match';
import type { FavouritesHub, FavouritesStatus } from '../lib/favourites';
import type { EepromLayout } from '../lib/manifest';
import { defaultsOf, valuesOf, type Values } from '../lib/settings';
import {
  describe, elementKey, favouriteLabel, favouriteValueText, fromFavourite, toFavourite, validate, valueOf, type Favourite,
} from '../lib/settings-model';
import { applySettingEdit, type SettingEdit } from '../workflow/machine';
import type { EditorData } from './settings-view';

/** The combined layout the editor works on: of the newest release that has one (D1). */
export type CombinedStatus =
  | { kind: 'loading' }
  | { kind: 'ready'; layout: EepromLayout; release: string }
  /** No release has a combined layout, or it could not be loaded. */
  | { kind: 'none'; error?: string };

export interface FavouritesEditing {
  inputs: string[][];
  marked: Set<string>;
  /** Stored favourites the combined layout cannot show (e.g. a channel rotation marked on a light); kept on save. */
  hidden: Favourite[];
  /** Why "save" was refused. */
  error: string | null;
}

export interface FavouritesState {
  status: FavouritesStatus;
  combined: CombinedStatus;
  editing: FavouritesEditing | null;
  confirmRemove: boolean;
}

/** Combined layout of the newest release that has one (task 4.3), or null. */
export async function newestCombined(src: CatalogSource): Promise<{ layout: EepromLayout; release: string } | null> {
  const index = await src.index();
  for (const r of index.releases) {
    const m = await src.manifest(r.manifest);
    if (!m.settingsCombined) continue;
    const layout = await src.layout(m, m.settingsCombined);
    if (layout.combined) return { layout, release: m.tag };
  }
  return null;
}

export class FavouritesModel {
  private s: FavouritesState;
  private listeners = new Set<(s: FavouritesState) => void>();

  constructor(private readonly hub: FavouritesHub) {
    this.s = { status: hub.status, combined: { kind: 'loading' }, editing: null, confirmRemove: false };
    hub.subscribe((status) => this.set({ status }));
  }

  get state(): FavouritesState {
    return this.s;
  }

  subscribe(fn: (s: FavouritesState) => void): () => void {
    this.listeners.add(fn);
    fn(this.s);
    return () => this.listeners.delete(fn);
  }

  private set(patch: Partial<FavouritesState>): void {
    this.s = { ...this.s, ...patch };
    for (const fn of this.listeners) fn(this.s);
  }

  /** Load the combined layout from the catalog (task 4.3). */
  async loadCombined(src: CatalogSource): Promise<void> {
    try {
      const c = await newestCombined(src);
      this.set({ combined: c ? { kind: 'ready', ...c } : { kind: 'none' } });
    } catch (e) {
      this.set({ combined: { kind: 'none', error: (e as Error).message } });
    }
  }

  /** The stored favourites by label and value text. */
  list(): { label: string; value: string }[] {
    const set = this.s.status.kind === 'ready' ? this.s.status.set : null;
    return (set?.items ?? []).map((f) => ({ label: favouriteLabel(f), value: favouriteValueText(f) }));
  }

  private layout(): EepromLayout {
    if (this.s.combined.kind !== 'ready') throw new Error('Favourites cannot be edited yet: no release with a combined settings layout.');
    return this.s.combined.layout;
  }

  private defaults(): Values {
    const l = this.layout();
    return valuesOf(l, defaultsOf(l));
  }

  /** The editor's data for the settings view (favourites mode), or null when not editing. */
  editor(): EditorData | null {
    const e = this.s.editing;
    if (!e || this.s.combined.kind !== 'ready') return null;
    return { layout: this.s.combined.layout, current: this.defaults(), inputs: e.inputs, mode: { kind: 'favourites', marked: e.marked } };
  }

  /** Open the editor with the stored favourites marked (D5). */
  edit(): void {
    const layout = this.layout();
    if (this.s.status.kind !== 'ready') throw new Error(this.s.status.kind === 'error' ? this.s.status.message : 'The favourite settings are still loading.');
    const current = this.defaults();
    const inputs = current.map((v) => v.map(String));
    const marked = new Set<string>();
    const hidden: Favourite[] = [];
    for (const fav of this.s.status.set?.items ?? []) {
      const r = fromFavourite(layout, fav, current);
      if ('reason' in r) {
        hidden.push(fav);
        continue;
      }
      inputs[r.fi][r.index] = String(r.raw);
      marked.add(elementKey(r.fi, r.index));
    }
    this.set({ editing: { inputs, marked, hidden, error: null }, confirmRemove: false });
  }

  private editing(): FavouritesEditing {
    if (!this.s.editing) throw new Error('Not editing favourites');
    return this.s.editing;
  }

  /** Include or leave out one element; left out, it goes back to the default. */
  mark(fi: number, index: number, on: boolean): void {
    const e = this.editing();
    const marked = new Set(e.marked);
    const inputs = e.inputs.map((r) => [...r]);
    const k = elementKey(fi, index);
    if (on) marked.add(k);
    else {
      marked.delete(k);
      inputs[fi][index] = String(this.defaults()[fi][index]);
    }
    this.set({ editing: { ...e, marked, inputs, error: null } });
  }

  /** Text typed into a number input of a marked element. */
  editText(fi: number, index: number, text: string): void {
    const e = this.editing();
    if (!e.marked.has(elementKey(fi, index))) return;
    const inputs = e.inputs.map((r) => [...r]);
    inputs[fi][index] = text;
    this.set({ editing: { ...e, inputs, error: null } });
  }

  /** A select or checkbox edit of a marked element (whole value, nibble or bit). */
  editControl(fi: number, index: number, edit: SettingEdit): void {
    const e = this.editing();
    const layout = this.layout();
    const v = validate(layout, layout.fields[fi], index, e.inputs[fi][index], this.defaults()[fi][index]);
    const base = 'value' in v ? v.value : this.defaults()[fi][index];
    this.editText(fi, index, String(applySettingEdit(base, edit)));
  }

  /** Store the marked elements by meaning, with the favourites the editor could not show. */
  async save(): Promise<void> {
    const e = this.editing();
    const layout = this.layout();
    const current = this.defaults();
    const values = current.map((v) => [...v]);
    const errors: string[] = [];
    for (const k of e.marked) {
      const [fi, index] = k.split(':').map(Number);
      const v = validate(layout, layout.fields[fi], index, e.inputs[fi][index], current[fi][index]);
      if ('error' in v) errors.push(`${layout.fields[fi].name}: ${v.error}`);
      else values[fi][index] = v.value;
    }
    const items: Favourite[] = [...e.hidden];
    for (const st of describe(layout, values)) {
      const fi = layout.fields.indexOf(st.field);
      if (!e.marked.has(elementKey(fi, st.index))) continue;
      const fav = toFavourite(layout, { ...st, value: valueOf(layout, st.info, values[fi][st.index]) });
      if ('reason' in fav) errors.push(`${st.info.label}: ${fav.reason}`);
      else items.push(fav);
    }
    if (errors.length) {
      this.set({ editing: { ...e, error: `Correct the marked values first. ${errors.join('; ')}.` } });
      return;
    }
    const release = this.s.combined.kind === 'ready' ? this.s.combined.release : null;
    try {
      await this.hub.save(items, release);
    } catch (err) {
      this.set({ editing: { ...e, error: (err as Error).message } });
      return;
    }
    this.set({ editing: null });
  }

  cancel(): void {
    this.set({ editing: null });
  }

  askRemoveAll(): void {
    this.set({ confirmRemove: true });
  }

  cancelRemoveAll(): void {
    this.set({ confirmRemove: false });
  }

  async removeAll(): Promise<void> {
    await this.hub.clear();
    this.set({ confirmRemove: false, editing: null });
  }
}
