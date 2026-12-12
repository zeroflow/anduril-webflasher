/**
 * "Settings of this light" inside the Update frame (change add-eeprom-editor, design D8; settings
 * by meaning: add-settings-semantics D5). Markup only; the wizard view routes its actions and
 * control changes to the workflow, which keeps raw numbers as the edit state.
 */
import { hexDump } from '../lib/issue-link';
import type { EepromLayout } from '../lib/manifest';
import { isExperimentalMcu } from '../lib/mcu';
import { AXIS_FIELDS, rampAxis } from '../lib/ramp-view';
import type { ChoiceOption, FactList, GroupId } from '../lib/semantics';
import { GROUPS, SEMANTICS, isPortable } from '../lib/semantics';
import { defaultsOf, valuesOf, type Values } from '../lib/settings';
import {
  describe, elementKey, favouriteValueText, findFavourite, rangeOf, resolveMatrices, rowElements, toFavourite, validate, valueOf, valueText,
  type CellRef, type Favourite, type Range, type ResolvedMatrix, type Setting,
} from '../lib/settings-model';
import type { SettingsState, State, Workflow } from '../workflow/machine';
import { html, type Raw } from './dom';
import { caution, key } from './panel';
import { RAMP_AXIS_HELP, rampAxisView, type DragHandle } from './ramp-axis';
import { helpKey, helpText } from './explain';

const UNKNOWN_REASON: Record<'no-version' | 'no-match' | 'no-layout' | 'ambiguous', string> = {
  'no-version': 'No Anduril version string was found in its flash.',
  'no-match': 'Its firmware is not byte for byte one of the release hex files this page knows, for example a build by the manufacturer or your own build, and the default settings of no known build of its model were found in it.',
  'no-layout': 'Its firmware is a release hex this page knows, but the settings layout of that build could not be confirmed.',
  'ambiguous': 'The default settings of several known builds of its model were found in its firmware, and their settings layouts differ.',
};

const UNNAMED = 'not named by this build';

/** Input id of a field element; also used to give focus back after a render. */
export const inputId = (field: number, element: number) => `setting-${field}-${element}`;

/**
 * What the editor shows (add-favourite-settings D5): the settings of a connected light, or the
 * favourites over a release's combined layout. One view for both, so they cannot drift.
 */
export interface EditorData {
  layout: EepromLayout;
  /** The light's values; for favourites the combined layout's defaults. */
  current: Values;
  /** Raw numbers as text, per field and element. */
  inputs: string[][];
  mode: EditorMode;
}

export type EditorMode =
  /** `favourites`: the stored set, for the marks (D6); null without favourites storage. */
  | { kind: 'light'; favourites: Favourite[] | null }
  /** `marked`: element keys (`fi:index`) that are part of the favourites being edited. */
  | { kind: 'favourites'; marked: ReadonlySet<string> };

export function settingsBlock(s: State, wf: Workflow, open: boolean): Raw {
  const st = s.settings;
  if (!st || (s.phase.name !== 'ready' && s.phase.name !== 'verified')) return html``;
  // After a flash only the editor or why it is missing (add-settings-after-flash D2).
  if (s.phase.name === 'verified' && st.kind === 'unknown') return html``;
  return html`<details class="block" id="settings-details" ${open || (st.kind === 'editable' && st.confirming) ? 'open' : ''}>
    <summary>Settings of this light</summary>${body(s, st, wf)}</details>`;
}

function body(s: State, st: SettingsState, wf: Workflow): Raw {
  switch (st.kind) {
    case 'checking':
      return html`<p class="muted">Checking which firmware build the light runs…</p>`;
    case 'error':
      return html`<p class="muted">${st.message}</p>`;
    case 'unknown':
      return html`<p><strong>The settings of this light cannot be edited here: the page does not know its firmware build.</strong> ${UNKNOWN_REASON[st.reason]}
        Without the exact build, a value could land on the wrong byte.</p>
        ${st.fingerprint.length ? html`<p>Its firmware is the upstream release hex
          ${st.fingerprint.map((f, i) => html`${i ? ', ' : ''}<span class="num">${f.name}</span> of <span class="num">${f.tag}</span>`)}
          byte for byte, but the settings layout of that build is not in this page's catalog.</p>` : ''}
        <p><a href="${st.issueUrl}" target="_blank" rel="noopener">Report this build on GitHub</a>${helpKey('settings:report', 'the report')}</p>
        ${helpText('settings:report', html`<p>The link opens GitHub's issue form with the model, version, flash checksum, the matching upstream release if any and the EEPROM below filled in. Nothing is sent until you submit it there. Please attach the backup ZIP to the issue.</p>`)}
        <p class="hint">EEPROM, read-only (${st.eeprom.length} bytes):</p>
        <pre class="eeprom-dump num">${hexDump(st.eeprom)}</pre>`;
    case 'blocked':
      return blocked(st);
    case 'editable':
      return editable(s, st, wf);
  }
}

type Editable = Extract<SettingsState, { kind: 'editable' }>;

/** The light editor's data, with the stored favourites for the marks. */
export function lightEditor(st: Editable, favourites: Favourite[] | null): EditorData {
  return { layout: st.layout, current: st.current, inputs: st.inputs, mode: { kind: 'light', favourites } };
}

/** The light editor of a state, or null when its settings are not editable. */
export function lightEditorOf(s: State): EditorData | null {
  return s.settings?.kind === 'editable' ? lightEditor(s.settings, s.favourites) : null;
}

const favMode = (ed: EditorData) => ed.mode.kind === 'favourites';

interface Row {
  setting: Setting;
  /** Index of the field in the layout. */
  fi: number;
  text: string;
  /** The edited raw number, or null while the input is invalid. */
  edited: number | null;
  error: string | null;
  /** Favourites editor: the element is not marked, so its control shows the default and is off. */
  disabled: boolean;
}

const TABLE_ORDER = new Map(Object.keys(SEMANTICS).map((k, i) => [k, i]));

interface Group {
  id: GroupId;
  label: string;
  matrices: ResolvedMatrix[];
  rows: Row[];
}

/**
 * Matrices and rows in groups, groups in display order (add-settings-views D1): elements a matrix
 * shows are not rows; rows in table order (fields without meaning last, in layout order).
 * `byKey` has the Row of every field element, for the matrix cells.
 */
function grouped(st: EditorData): { groups: Group[]; byKey: Map<string, Row> } {
  const fieldIndex = new Map(st.layout.fields.map((f, i) => [f, i]));
  const byKey = new Map<string, Row>();
  const marked = st.mode.kind === 'favourites' ? st.mode.marked : null;
  for (const setting of describe(st.layout, st.current)) {
    const fi = fieldIndex.get(setting.field)!;
    const text = st.inputs[fi][setting.index];
    const v = validate(st.layout, setting.field, setting.index, text, setting.raw);
    const k = elementKey(fi, setting.index);
    byKey.set(k, { setting, fi, text, edited: 'value' in v ? v.value : null, error: 'error' in v ? v.error : null, disabled: !!marked && !marked.has(k) });
  }
  // favourites: only settings that can be favourites (D3); matrices lose their other cells
  const shown = (r: Row) => !marked || (r.setting.info.known && isPortable(r.setting.field.name, r.setting.index));
  const matrices = resolveMatrices(st.layout).map((m) => ({
    ...m,
    columns: m.columns.map((c) => ({ ...c, cells: c.cells.map((x) => (x && shown(byKey.get(elementKey(x.fi, x.index))!) ? x : null)) }))
      .filter((c) => c.cells.some((x) => x)),
  })).filter((m) => m.columns.length);
  const rows = rowElements(st.layout, matrices).map((e) => byKey.get(elementKey(e.fi, e.index))!).filter(shown);
  const order = (r: Row) => (r.setting.info.known ? TABLE_ORDER.get(r.setting.field.name) ?? 0 : Infinity);
  const groups = GROUPS.map((g) => ({
    id: g.id,
    label: g.label,
    matrices: matrices.filter((m) => m.group === g.id),
    rows: rows.filter((r) => r.setting.info.group === g.id)
      .sort((a, b) => order(a) - order(b) || a.fi - b.fi || a.setting.index - b.setting.index),
  })).filter((g) => g.rows.length || g.matrices.length);
  return { groups, byKey };
}

function options(opts: ChoiceOption[], selected: number | null, value: (o: ChoiceOption) => number = (o) => o.value): Raw {
  const named = opts.some((o) => value(o) === selected);
  return html`${selected !== null && !named ? html`<option value="${selected}" selected>${selected} (${UNNAMED})</option>` : ''}${opts.map((o) =>
    html`<option value="${value(o)}" ${value(o) === selected ? 'selected' : ''}>${o.label}</option>`)}`;
}

/** " (on N of M builds)" for something only some builds of a combined layout have, else "". */
export function buildsNote(layout: EepromLayout, builds: number | undefined): string {
  return layout.combined && layout.builds && builds !== undefined && builds < layout.builds ? ` (on ${builds} of ${layout.builds} builds)` : '';
}

/** Options of a fact list with their build notes in a combined layout. */
function noted(layout: EepromLayout, fact: FactList, opts: ChoiceOption[]): ChoiceOption[] {
  if (!layout.combined) return opts;
  const list = layout.facts?.[fact] ?? [];
  return opts.map((o) => ({ ...o, label: o.label + buildsNote(layout, list.find((i) => i.value === o.value)?.builds) }));
}

/** `rangeOf` with the options of fact lists noted by build count (combined layout only). */
function rangeFor(layout: EepromLayout, r: Row): Range {
  const range = rangeOf(layout, r.setting.field, r.setting.index);
  const k = r.setting.info.kind;
  if (!layout.combined) return range;
  switch (range.kind) {
    case 'choices': return k.kind === 'buildChoice' ? { ...range, options: noted(layout, k.fact, range.options) } : range;
    case 'packed': return k.kind === 'auxPacked' ? { ...range, hi: noted(layout, k.hi.fact, range.hi), lo: noted(layout, k.lo.fact, range.lo) } : range;
    case 'mask': return { ...range, options: noted(layout, 'channelModes', range.options) };
    case 'tactical': return { ...range, strobes: noted(layout, 'strobeModes', range.strobes) };
    default: return range;
  }
}

const off = (r: Row) => (r.disabled ? ' disabled' : '');

function invalidAttrs(id: string, error: string | null): Raw | string {
  return error ? html`aria-invalid="true" aria-describedby="${id}-err"` : '';
}

function errorText(id: string, error: string | null): Raw | string {
  return error ? html`<span class="field-error" id="${id}-err">${error}</span>` : '';
}

function numberInput(id: string, r: Row, label: string): Raw {
  return html`<input type="text" inputmode="numeric" id="${id}" data-field="${r.fi}" data-element="${r.setting.index}" value="${r.text}" size="6"
    aria-label="${label}" ${invalidAttrs(id, r.error)}${off(r)}>`;
}

/** Unit or "of N" after a number input, plus what the edited number means when that is not obvious. */
function suffix(st: EditorData, r: Row, range: Range): Raw | string {
  const k = r.setting.info.kind;
  const parts: string[] = [];
  if (k.kind === 'level' && range.kind === 'numeric') parts.push(`of ${st.layout.facts!.rampSize}`);
  if (k.kind === 'number' && k.unit && !k.display) parts.push(k.unit);
  if (r.edited !== null && (k.kind === 'number' || k.kind === 'level')) {
    const v = valueOf(st.layout, r.setting.info, r.edited);
    if (v.kind === 'special' || (v.kind === 'number' && k.kind === 'number' && k.display)) parts.push(`= ${valueText(v)}`);
  }
  return parts.length ? html`<span class="hint">${parts.join(' ')}</span>` : '';
}

/** One nibble of a packed element as a select; `label` when it stands alone (a matrix cell). */
function packedSelect(st: EditorData, r: Row, part: 'hi' | 'lo', label?: string): Raw {
  const range = rangeFor(st.layout, r);
  const raw = r.edited ?? r.setting.raw;
  const opts = range.kind === 'packed' ? range[part] : [];
  return html`<select id="${inputId(r.fi, r.setting.index)}-${part}" data-field="${r.fi}" data-element="${r.setting.index}" data-control="${part}"${label ? html` aria-label="${label}"` : ''}${off(r)}>${options(opts, part === 'hi' ? raw >> 4 : raw & 0x0f)}</select>`;
}

/** The control of one field element, by kind (design D5). Ids stay stable per field element. */
function control(st: EditorData, r: Row): Raw {
  const { setting, fi } = r;
  const id = inputId(fi, setting.index);
  const range = rangeFor(st.layout, r);
  const data = html`data-field="${fi}" data-element="${setting.index}"${off(r)}`;
  const label = setting.info.label;
  switch (range.kind) {
    case 'numeric':
      return html`${numberInput(id, r, label)} ${suffix(st, r, range)}${errorText(id, r.error)}`;
    case 'choices':
      return html`<select id="${id}" ${data} data-control="set" aria-label="${label}">${options(range.options, r.edited ?? setting.raw)}</select>`;
    case 'packed': {
      const k = setting.info.kind.kind === 'auxPacked' ? setting.info.kind : null;
      return html`<span class="packed"><label>${k?.hi.label ?? 'high'} ${packedSelect(st, r, 'hi')}</label>
        <label>${k?.lo.label ?? 'low'} ${packedSelect(st, r, 'lo')}</label></span>`;
    }
    case 'mask': {
      const raw = r.edited ?? setting.raw;
      const named = range.options.reduce((acc, o) => acc | (1 << o.value), 0);
      const other = raw & ~named;
      return html`<fieldset class="modes"><legend class="visually-hidden">${label}</legend>${range.options.map((o) =>
        html`<label><input type="checkbox" id="${id}-bit-${o.value}" ${data} data-control="bit" data-bit="${o.value}" ${(raw >> o.value) & 1 ? 'checked' : ''}> ${o.label}</label> `)}
        ${other ? html`<span class="hint">other bits 0x${other.toString(16)} kept</span>` : ''}</fieldset>`;
    }
    case 'tactical': {
      const raw = r.edited;
      const R = range.rampSize;
      const isLevel = raw === null || (raw >= 1 && raw <= R);
      // choosing "level" keeps the light's level, else the build's default level, else 1
      const def = valuesOf(st.layout, defaultsOf(st.layout))[fi][setting.index];
      const fallback = setting.raw >= 1 && setting.raw <= R ? setting.raw : def >= 1 && def <= R ? def : 1;
      const strobeValue = (o: ChoiceOption) => R + 1 + o.value;
      const selected = isLevel ? null : raw;
      const named = raw === 0 || range.strobes.some((o) => strobeValue(o) === raw);
      return html`<select id="${id}-kind" ${data} data-control="tactical" data-level="${fallback}" aria-label="${label}">
          <option value="level" ${isLevel ? 'selected' : ''}>level</option>
          <option value="0" ${raw === 0 ? 'selected' : ''}>last used strobe</option>
          ${selected !== null && !named ? html`<option value="${selected}" selected>${selected} (${UNNAMED})</option>` : ''}
          ${range.strobes.map((o) => html`<option value="${strobeValue(o)}" ${strobeValue(o) === raw ? 'selected' : ''}>${o.label}</option>`)}
        </select>
        ${isLevel ? html` ${numberInput(id, r, `${label}, level`)} <span class="hint">of ${R}</span>${raw === null ? errorText(id, `1 to ${R}`) : ''}` : ''}`;
    }
  }
}

/**
 * The favourite mark of one field element (add-favourite-settings D5, D6). Favourites editor: a
 * checkbox that includes the element. Light editor: a toggle that stores the edited value by
 * meaning, or the reason it cannot; nothing for settings that are never favourites.
 */
export function favouriteMark(st: EditorData, r: Row, label: string): Raw | string {
  const k = elementKey(r.fi, r.setting.index);
  if (st.mode.kind === 'favourites') {
    return html`<label class="fav-mark"><input type="checkbox" id="fav-${r.fi}-${r.setting.index}" data-mark="${k}" ${st.mode.marked.has(k) ? 'checked' : ''}>
      <span class="visually-hidden">include ${label}</span></label>`;
  }
  const favs = st.mode.favourites;
  if (!favs || !r.setting.info.known || !isPortable(r.setting.field.name, r.setting.index)) return '';
  const stored = findFavourite(st.layout, favs, r.setting.field, r.setting.index);
  if (stored) {
    return html`<button type="button" class="fav-toggle" data-fav="${k}" aria-pressed="true" title="favourite: ${favouriteValueText(stored)}">★<span class="visually-hidden">favourite ${label}: ${favouriteValueText(stored)}</span></button>`;
  }
  if (r.edited === null) return '';
  const fav = toFavourite(st.layout, { ...r.setting, value: valueOf(st.layout, r.setting.info, r.edited) });
  if ('reason' in fav) return html`<span class="hint fav-reason">not a favourite: ${fav.reason}</span>`;
  return html`<button type="button" class="fav-toggle" data-fav="${k}" aria-pressed="false" title="make a favourite">☆<span class="visually-hidden">make ${label} a favourite</span></button>`;
}

/** Keys of `[?]` explanations, apart per editor: both can be on the page at once. */
const helpPrefix = (st: EditorData) => (favMode(st) ? 'fav' : 'light');

/** "firmware name: `ramp_style`", the last line of a setting's explanation. */
const firmwareName = (name: Raw | string) => html`<p>firmware name: <code>${name}</code></p>`;

function row(st: EditorData, r: Row): Raw {
  const { setting } = r;
  const fav = favMode(st);
  const changed = !fav && r.edited !== null && r.edited !== setting.raw;
  const help = setting.info.help && (setting.index === 0 || setting.info.help !== SEMANTICS[setting.field.name]?.help) ? setting.info.help : null;
  const mark = favouriteMark(st, r, setting.info.label);
  // A field without meaning has its Anduril name as its label, and a [?] only with help (D5).
  const label = setting.info.known ? html`<span class="setting-label">${setting.info.label}</span>` : html`<code class="setting-label">${setting.info.name}</code>`;
  const k = `${helpPrefix(st)}:setting:${setting.info.name}`;
  const explained = setting.info.known || help;
  return html`<tr${changed ? html` class="changed"` : ''}${r.disabled ? html` class="unmarked"` : ''}><th scope="row">${label}${buildsNote(st.layout, setting.field.builds)}${explained ? helpKey(k, setting.info.label) : ''}${!fav && mark ? html` ${mark}` : ''}${explained ? helpText(k, html`${help ? html`<p>${help}</p>` : ''}${setting.info.known ? firmwareName(setting.info.name) : ''}`) : ''}</th>
    <td>${fav ? mark : valueText(setting.value)}</td>
    <td>${control(st, r)}</td></tr>`;
}

/** Whether a cell differs from the light: the element, or for parts, choices and bits only what the cell shows. */
function cellChanged(r: Row, c: CellRef): boolean {
  if (r.edited === null || r.disabled) return false;
  const was = r.setting.raw;
  const now = r.edited;
  switch (c.cell) {
    case 'element': return now !== was;
    case 'choice': return now !== was && (now === c.value || was === c.value);
    case 'bit': return ((now >> c.value) & 1) !== ((was >> c.value) & 1);
    case 'packed': return c.part === 'hi' ? now >> 4 !== was >> 4 : (now & 0x0f) !== (was & 0x0f);
  }
}

/** The control of one cell (design D2): element cells are the row's control, the others one input of it. */
function cellControl(st: EditorData, r: Row, c: CellRef, label: string): Raw {
  const id = inputId(r.fi, r.setting.index);
  const data = html`data-field="${r.fi}" data-element="${r.setting.index}"`;
  const raw = r.edited ?? r.setting.raw;
  switch (c.cell) {
    case 'element':
      return control(st, r);
    case 'choice':
      return html`<input type="radio" name="${id}" id="${id}-opt-${c.value}" ${data} data-control="set" value="${c.value}" aria-label="${label}" ${raw === c.value ? 'checked' : ''}${off(r)}>`;
    case 'bit':
      return html`<input type="checkbox" id="${id}-bit-${c.value}" ${data} data-control="bit" data-bit="${c.value}" aria-label="${label}" ${(raw >> c.value) & 1 ? 'checked' : ''}${off(r)}>`;
    case 'packed':
      return packedSelect(st, r, c.part, label);
  }
}

/** The help of a column's elements that differ from the column's own (shown in the column's [?]). */
function elementNotes(m: ResolvedMatrix, ci: number, byKey: Map<string, Row>): string[] {
  const col = m.columns[ci];
  const first = col.cells.find((c) => c);
  if (first?.cell !== 'element') return [];
  const notes: string[] = [];
  for (const c of col.cells) {
    const r = c && byKey.get(elementKey(c.fi, c.index));
    if (r?.setting.info.help && r.setting.info.help !== col.help) notes.push(`${r.setting.info.label}: ${r.setting.info.help}`);
  }
  return notes;
}

/** Status under a matrix: values a choice or mask column cannot show, which are kept. */
function matrixStatus(m: ResolvedMatrix, byKey: Map<string, Row>): string[] {
  const notes: string[] = [];
  for (const col of m.columns) {
    const first = col.cells.find((c) => c);
    if (!first) continue;
    if (first.cell === 'choice' || first.cell === 'bit') {
      const r = byKey.get(elementKey(first.fi, first.index))!;
      const raw = r.edited ?? r.setting.raw;
      const rows = new Set(m.rows.map((x) => x.index));
      if (first.cell === 'choice' && !rows.has(raw)) notes.push(`${r.setting.info.label}: ${raw} (${UNNAMED}), kept until you choose a row.`);
      if (first.cell === 'bit') {
        const other = raw & ~m.rows.reduce((acc, x) => acc | (1 << x.index), 0);
        if (other) notes.push(`${r.setting.info.label}: other bits 0x${other.toString(16)} kept.`);
      }
    }
  }
  return notes;
}

/** A long Anduril name that may wrap after its underscores (`manual_memory_channel_args[…]`). */
function breakable(name: string): Raw {
  return html`${name.split('_').map((part, i) => html`${i ? html`_<wbr>` : ''}${part}`)}`;
}

/** The Anduril name of a row whose cells are parts of one field (aux: `auxrgb_off_mode`), else null. */
function rowName(st: EditorData, m: ResolvedMatrix, ri: number): string | null {
  const names = new Set(m.columns.flatMap((c) => {
    const x = c.cells[ri];
    return x?.cell === 'packed' ? [st.layout.fields[x.fi].name] : [];
  }));
  return names.size === 1 ? [...names][0] : null;
}

/**
 * Where a matrix puts the favourite mark of each field element it shows: an element cell has its
 * own; a packed byte (both cells of an aux row) has one in the row header; a choice or bit column
 * (one scalar field over all rows) has one in the column header.
 */
function rowMark(st: EditorData, m: ResolvedMatrix, ri: number, byKey: Map<string, Row>, label: string): Raw | string {
  const x = m.columns.map((c) => c.cells[ri]).find((c) => c?.cell === 'packed');
  return x ? html` ${favouriteMark(st, byKey.get(elementKey(x.fi, x.index))!, label)}` : '';
}

function columnMark(st: EditorData, m: ResolvedMatrix, ci: number, byKey: Map<string, Row>): Raw | string {
  const col = m.columns[ci];
  const x = col.cells.find((c) => c);
  if (!x || (x.cell !== 'choice' && x.cell !== 'bit')) return '';
  return html` ${favouriteMark(st, byKey.get(elementKey(x.fi, x.index))!, `${m.label}, ${col.label}`)}`;
}

/** A matrix row's label, with its build note in a combined layout. */
function matrixRowLabel(st: EditorData, m: ResolvedMatrix, ri: number): string {
  const rows = MATRIX_FACT[m.id];
  if (!rows || !st.layout.combined) return m.rows[ri].label;
  return m.rows[ri].label + buildsNote(st.layout, st.layout.facts?.[rows]?.find((i) => i.value === m.rows[ri].index)?.builds);
}

const MATRIX_FACT: Record<string, FactList | undefined> = { channels: 'channelModes', strobes: 'strobeModes' };

/** A matrix as a table inside its group (design D1, D2). */
function matrix(st: EditorData, m: ResolvedMatrix, byKey: Map<string, Row>): Raw {
  const status = favMode(st) ? [] : matrixStatus(m, byKey);
  const k = `${helpPrefix(st)}:matrix:${m.id}`;
  const column = (c: ResolvedMatrix['columns'][number], ci: number) => {
    const notes = favMode(st) ? [] : elementNotes(m, ci, byKey);
    const explained = c.help || c.name || notes.length;
    return html`<th scope="col"><span class="setting-label">${c.label}</span>${explained ? helpKey(`${k}:col:${ci}`, c.label) : ''}${columnMark(st, m, ci, byKey)}${explained ? helpText(`${k}:col:${ci}`, html`${c.help ? html`<p>${c.help}</p>` : ''}${notes.map((n) => html`<p>${n}</p>`)}${c.name ? firmwareName(breakable(c.name)) : ''}`) : ''}</th>`;
  };
  const rowHead = (row: ResolvedMatrix['rows'][number], ri: number) => {
    const name = rowName(st, m, ri);
    return html`<th scope="row">${matrixRowLabel(st, m, ri)}${name ? helpKey(`${k}:row:${ri}`, row.label) : ''}${rowMark(st, m, ri, byKey, `${m.label}, ${row.label}`)}${name ? helpText(`${k}:row:${ri}`, firmwareName(name)) : ''}</th>`;
  };
  return html`<tr class="matrix-row"><td colspan="3"><div class="matrix-scroll"><table class="matrix" id="matrix-${m.id}">
    <caption><span class="setting-label">${m.label}</span>${helpKey(k, m.label)}${helpText(k, html`<p>${m.help}</p>`)}</caption>
    <thead><tr><td></td>${m.columns.map(column)}</tr></thead>
    <tbody>${m.rows.map((row, ri) => html`<tr>${rowHead(row, ri)}${m.columns.map((col) => {
      const c = col.cells[ri];
      if (!c) return html`<td class="empty"></td>`;
      const r = byKey.get(elementKey(c.fi, c.index))!;
      const changed = !favMode(st) && cellChanged(r, c);
      // a changed element or part says what the light has; choices and bits show it by the other row
      const was = changed && (c.cell === 'element' || c.cell === 'packed') ? html` <span class="hint was">was ${valueText(r.setting.value, false)}</span>` : '';
      const label = `${m.label}, ${row.label}, ${col.label}`;
      const mark = c.cell === 'element' ? favouriteMark(st, r, label) : '';
      // the full name of the element, e.g. `channel_mode_args[3]`, on hover; the header has its pattern
      return html`<td title="${r.setting.info.name}"${changed ? html` class="changed"` : r.disabled && c.cell === 'element' ? html` class="unmarked"` : ''}>${cellControl(st, r, c, label)}${mark ? html` ${mark}` : ''}${was}</td>`;
    })}</tr>`)}</tbody></table></div>
    ${status.map((n) => html`<p class="hint matrix-status">${n}</p>`)}</td></tr>`;
}

/**
 * A floor or ceiling handle of the ramp axis being dragged (design D4): its field's range and the
 * other end of the same ramp as it is edited now (null while invalid). Null when it is not one.
 */
export function dragHandleOf(st: EditorData | null, fi: number, index: number, end: string): DragHandle | null {
  if (!st || (end !== 'floor' && end !== 'ceil')) return null;
  if (st.mode.kind === 'favourites' && !st.mode.marked.has(elementKey(fi, index))) return null;
  const field = st.layout.fields[fi];
  const otherName = end === 'floor' ? 'ramp_ceils' : 'ramp_floors';
  const ofi = st.layout.fields.findIndex((f) => f.name === otherName);
  if (!field || field.name !== (end === 'floor' ? 'ramp_floors' : 'ramp_ceils') || index >= field.count || ofi < 0 || index >= st.layout.fields[ofi].count) return null;
  const range = rangeOf(st.layout, field, index);
  if (range.kind !== 'numeric') return null;
  const v = validate(st.layout, st.layout.fields[ofi], index, st.inputs[ofi][index], st.current[ofi][index]);
  return { fi, index, handle: end, lo: range.lo, hi: range.hi, other: 'value' in v ? v.value : null };
}

/** The ramp axis above the ramp matrix (design D3), from the edited values; nothing without ramps. */
function axis(st: EditorData, byKey: Map<string, Row>): Raw | string {
  const fields = { floors: st.layout.fields.findIndex((f) => f.name === 'ramp_floors'), ceils: st.layout.fields.findIndex((f) => f.name === 'ramp_ceils') };
  if (fields.floors < 0 || fields.ceils < 0 || !st.layout.facts || !resolveMatrices(st.layout).some((m) => m.id === 'ramps')) return '';
  // favourites: markers only for marked settings that can be favourites; ramps show their values or defaults
  const ramp = new Set(['ramp_style', 'simple_ui_active', 'ramp_floors', 'ramp_ceils', 'ramp_stepss']);
  const drawn = (r: Row) => !favMode(st) || ramp.has(r.setting.field.name) || (!r.disabled && isPortable(r.setting.field.name, r.setting.index));
  const values = st.layout.fields.map((f, fi) => Array.from({ length: f.count }, (_, i) => {
    const r = byKey.get(elementKey(fi, i))!;
    return drawn(r) ? r.edited : null;
  }));
  const notDrawn = [...byKey.values()].filter((r) => r.edited === null && AXIS_FIELDS.includes(r.setting.field.name)).map((r) => r.setting.info.label);
  const count = Math.min(st.layout.fields[fields.floors].count, st.layout.fields[fields.ceils].count);
  return rampAxisView(rampAxis(st.layout, values), fields, count, notDrawn);
}

/** What "apply favourites" did (add-favourite-settings D6): applied, already set, not available with reasons. */
function applyReport(st: Editable): Raw | string {
  const r = st.applied;
  if (!r) return '';
  const item = (i: { label: string; value: string; reason?: string }) => html`<li>${i.label}: ${i.value}${i.reason ? html` <span class="hint">(${i.reason})</span>` : ''}</li>`;
  const n = (k: number) => `${k} ${k === 1 ? 'favourite' : 'favourites'}`;
  return html`<div class="apply-report" role="status"><p>Favourites applied as edits: ${n(r.applied.length)} changed, ${n(r.alreadySet.length)} already set${r.notAvailable.length ? html`, ${n(r.notAvailable.length)} not available on this build` : ''}. Nothing is written until you review and confirm.</p>
    ${r.applied.length ? html`<p class="hint">Changed:</p><ul>${r.applied.map(item)}</ul>` : ''}
    ${r.notAvailable.length ? html`<p class="hint">Not available on this build, left out:</p><ul>${r.notAvailable.map(item)}</ul>` : ''}</div>`;
}

/** The grouped table of settings with matrices and ramp axis, for either mode (D5). */
export function settingsTable(st: EditorData): Raw {
  const { groups, byKey } = grouped(st);
  const head = favMode(st)
    ? html`<th scope="col">setting</th><th scope="col">favourite</th><th scope="col">value</th>`
    : html`<th scope="col">setting</th><th scope="col">on the light</th><th scope="col">new value</th>`;
  return html`<table class="settings-table${favMode(st) ? ' favourites-table' : ''}"><thead><tr>${head}</tr></thead>
    ${groups.map((g) => {
      const ax = g.id === 'ramp' ? axis(st, byKey) : '';
      const k = `${helpPrefix(st)}:ramp-axis`;
      const head = ax ? html`${g.label}${helpKey(k, 'the ramp axis')}${helpText(k, html`<p>${RAMP_AXIS_HELP}</p>`)}` : g.label;
      return html`<tbody><tr class="group"><th scope="colgroup" colspan="3">${head}</th></tr>${ax}${g.matrices.map((m) => matrix(st, m, byKey))}${g.rows.map((r) => row(st, r))}</tbody>`;
    })}</table>`;
}

/**
 * The editor's actions with the reason review is blocked (add-settings-after-flash D5); rendered
 * above and below the table, so both rows always show the same state.
 */
function settingsActions(s: State, st: Editable, wf: Workflow, where: 'top' | 'bottom'): Raw {
  const changes = wf.settingsChanges();
  const invalid = wf.editedValues() === null;
  const blocker = invalid ? 'Correct the marked values first.' : changes.length === 0 ? 'Change a value to write it.' : null;
  const label = where === 'top' ? 'settings actions' : 'settings actions, end of list';
  return html`<p class="actions" role="group" aria-label="${label}">${key(changes.length ? `review ${changes.length} ${changes.length === 1 ? 'change' : 'changes'}` : 'review changes', 'review-settings', 'primary', !!blocker)}
      ${s.favourites?.length ? key('apply favourites', 'apply-favourites') : ''}
      ${key('undo edits', 'reset-settings', 'plain', changes.length === 0 && !invalid)}</p>
      ${blocker ? html`<p class="muted">${blocker}</p>` : ''}`;
}

/** "0281 hank-lume-x1 from release r2025-07-07, matched by default values" (add-defaults-match D7). */
function byDefaults(st: { entry: { modelNumber: string; name: string }; release: string }): Raw {
  return html`matched by default values, not by an identical build: <strong>${st.entry.modelNumber} ${st.entry.name}</strong> from release ${st.release}`;
}

/** Matched by default values, but not writable (add-defaults-match D6): by name, read-only. */
function blocked(st: Extract<SettingsState, { kind: 'blocked' }>): Raw {
  const rows = describe(st.layout, st.current).map((x) => {
    const k = `blocked:setting:${x.info.name}`;
    const label = x.info.known ? html`<span class="setting-label">${x.info.label}</span>${helpKey(k, x.info.label)}` : html`<code class="setting-label">${x.info.name}</code>`;
    return html`<tr><th scope="row">${label}${x.info.known ? helpText(k, html`${x.info.help ? html`<p>${x.info.help}</p>` : ''}${firmwareName(x.info.name)}`) : ''}</th><td>${valueText(x.value)}</td></tr>`;
  });
  return html`<p><strong>The settings of this light cannot be written here.</strong> Its firmware was ${byDefaults(st)}. ${st.why}</p>
    <p><a href="${st.issueUrl}" target="_blank" rel="noopener">Report this build on GitHub</a>${helpKey('settings:report', 'the report')}</p>
    ${helpText('settings:report', html`<p>The link opens GitHub's issue form with the model, version, flash checksum and the EEPROM below filled in. Nothing is sent until you submit it there.</p>`)}
    ${st.saved ? html`<p class="hint">Settings as this layout reads them, read-only:</p>
    <table class="settings-table"><thead><tr><th scope="col">setting</th><th scope="col">value</th></tr></thead><tbody>${rows}</tbody></table>` : ''}
    <p class="hint">EEPROM, read-only (${st.eeprom.length} bytes):</p>
    <pre class="eeprom-dump num">${hexDump(st.eeprom)}</pre>`;
}

function editable(s: State, st: Editable, wf: Workflow): Raw {
  const experimental = !!s.device && isExperimentalMcu(s.device.mcu);
  const ed = lightEditor(st, s.favourites);
  // The confirmation and the apply report sit above the table, next to the top actions (D5).
  const top = st.confirming
    ? html`<div class="confirm" role="alert" tabindex="-1"><p>Write ${st.confirming.length} ${st.confirming.length === 1 ? 'change' : 'changes'} to the light?</p>
        <ul>${st.confirming.map((c) => html`<li>${c.text.label} <code>${c.text.name}</code>: ${c.text.from} → ${c.text.to}</li>`)}</ul>
        <p class="hint">The backup read in this session keeps the settings from before the write.</p>
        <p class="actions">${key('write settings', 'write-settings', 'primary')} ${key('cancel', 'cancel-settings')}</p></div>`
    : html`${settingsActions(s, st, wf, 'top')}${applyReport(st)}`;
  const meaning = st.layout.facts
    ? html`Each setting is shown by what it means in this build; its [?] says what it does and gives the firmware's own name. Values are checked against each setting's range; a value this build does not name is kept as it is.`
    : html`This build's layout carries no build facts, so its settings are shown as raw numbers with the firmware's own names, checked only against their type.`;
  return html`<p>Firmware <strong>${st.entry.modelNumber} ${st.entry.name}</strong> from release ${st.release}.${helpKey('settings:intro', 'Settings of this light')}</p>
    ${helpText('settings:intro', html`<p>${meaning}</p>`)}
    ${st.saved ? '' : caution('No settings have been saved on this light yet: it runs on the defaults of its firmware, shown below. Writing saves all of them.')}
    ${st.evidence === 'defaults' ? caution(html`<span class="tag">experimental</span> This light's firmware was ${byDefaults(st)}. Its settings struct and defaults equal that build's, so the values below should land on the right bytes, but names of strobes or channel modes may differ. Keep your backup.`) : ''}
    ${experimental ? caution(html`<span class="tag">experimental</span> Writing settings on ${s.device!.mcu} with this page has not yet been confirmed on many lights. Keep your backup.`) : ''}
    ${top}
    ${settingsTable(ed)}
    ${st.confirming ? '' : settingsActions(s, st, wf, 'bottom')}`;
}
