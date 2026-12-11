/**
 * "Settings of this light" inside the Update frame (change add-eeprom-editor, design D8; settings
 * by meaning: add-settings-semantics D5). Markup only; the wizard view routes its actions and
 * control changes to the workflow, which keeps raw numbers as the edit state.
 */
import { hexDump } from '../lib/issue-link';
import { isExperimentalMcu } from '../lib/mcu';
import { AXIS_FIELDS, rampAxis } from '../lib/ramp-view';
import type { ChoiceOption, GroupId } from '../lib/semantics';
import { GROUPS, SEMANTICS } from '../lib/semantics';
import { defaultsOf, valuesOf } from '../lib/settings';
import {
  describe, elementKey, rangeOf, resolveMatrices, rowElements, validate, valueOf, valueText,
  type CellRef, type Range, type ResolvedMatrix, type Setting,
} from '../lib/settings-model';
import type { SettingsState, State, Workflow } from '../workflow/machine';
import { html, type Raw } from './dom';
import { key } from './panel';
import { rampAxisView, type DragHandle } from './ramp-axis';

const UNKNOWN_REASON: Record<'no-version' | 'no-match' | 'no-layout', string> = {
  'no-version': 'No Anduril version string was found in its flash.',
  'no-match': 'Its firmware is not byte for byte one of the release hex files this page knows, for example a build by the manufacturer or your own build.',
  'no-layout': 'Its firmware is a release hex this page knows, but the settings layout of that build could not be confirmed.',
};

const UNNAMED = 'not named by this build';

/** Input id of a field element; also used to give focus back after a render. */
export const inputId = (field: number, element: number) => `setting-${field}-${element}`;

export function settingsBlock(s: State, wf: Workflow, open: boolean): Raw {
  const st = s.settings;
  if (!st || s.phase.name !== 'ready') return html``;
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
        <p><a href="${st.issueUrl}" target="_blank" rel="noopener">Report this build on GitHub</a>
        <span class="hint">(opens GitHub's issue form with the model, version, flash checksum and the EEPROM below filled in; nothing is sent until you submit it there)</span></p>
        <p class="hint">EEPROM, read-only (${st.eeprom.length} bytes):</p>
        <pre class="eeprom-dump num">${hexDump(st.eeprom)}</pre>`;
    case 'editable':
      return editable(s, st, wf);
  }
}

type Editable = Extract<SettingsState, { kind: 'editable' }>;

interface Row {
  setting: Setting;
  /** Index of the field in the layout. */
  fi: number;
  text: string;
  /** The edited raw number, or null while the input is invalid. */
  edited: number | null;
  error: string | null;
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
function grouped(st: Editable): { groups: Group[]; byKey: Map<string, Row> } {
  const fieldIndex = new Map(st.layout.fields.map((f, i) => [f, i]));
  const byKey = new Map<string, Row>();
  for (const setting of describe(st.layout, st.current)) {
    const fi = fieldIndex.get(setting.field)!;
    const text = st.inputs[fi][setting.index];
    const v = validate(st.layout, setting.field, setting.index, text, setting.raw);
    byKey.set(elementKey(fi, setting.index), { setting, fi, text, edited: 'value' in v ? v.value : null, error: 'error' in v ? v.error : null });
  }
  const matrices = resolveMatrices(st.layout);
  const rows = rowElements(st.layout, matrices).map((e) => byKey.get(elementKey(e.fi, e.index))!);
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

function invalidAttrs(id: string, error: string | null): Raw | string {
  return error ? html`aria-invalid="true" aria-describedby="${id}-err"` : '';
}

function errorText(id: string, error: string | null): Raw | string {
  return error ? html`<span class="field-error" id="${id}-err">${error}</span>` : '';
}

function numberInput(id: string, r: Row, label: string): Raw {
  return html`<input type="text" inputmode="numeric" id="${id}" data-field="${r.fi}" data-element="${r.setting.index}" value="${r.text}" size="6"
    aria-label="${label}" ${invalidAttrs(id, r.error)}>`;
}

/** Unit or "of N" after a number input, plus what the edited number means when that is not obvious. */
function suffix(st: Editable, r: Row, range: Range): Raw | string {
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
function packedSelect(st: Editable, r: Row, part: 'hi' | 'lo', label?: string): Raw {
  const range = rangeOf(st.layout, r.setting.field, r.setting.index);
  const raw = r.edited ?? r.setting.raw;
  const opts = range.kind === 'packed' ? range[part] : [];
  return html`<select id="${inputId(r.fi, r.setting.index)}-${part}" data-field="${r.fi}" data-element="${r.setting.index}" data-control="${part}"${label ? html` aria-label="${label}"` : ''}>${options(opts, part === 'hi' ? raw >> 4 : raw & 0x0f)}</select>`;
}

/** The control of one field element, by kind (design D5). Ids stay stable per field element. */
function control(st: Editable, r: Row): Raw {
  const { setting, fi } = r;
  const id = inputId(fi, setting.index);
  const range = rangeOf(st.layout, setting.field, setting.index);
  const data = html`data-field="${fi}" data-element="${setting.index}"`;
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

function row(st: Editable, r: Row): Raw {
  const { setting } = r;
  const changed = r.edited !== null && r.edited !== setting.raw;
  const showHelp = setting.info.help && (setting.index === 0 || setting.info.help !== SEMANTICS[setting.field.name]?.help);
  return html`<tr${changed ? html` class="changed"` : ''}><th scope="row"><span class="setting-label">${setting.info.label}</span>
      <code>${setting.info.name}</code>${showHelp ? html`<span class="hint setting-help">${setting.info.help}</span>` : ''}</th>
    <td>${valueText(setting.value)}</td>
    <td>${control(st, r)}</td></tr>`;
}

/** Whether a cell differs from the light: the element, or for parts, choices and bits only what the cell shows. */
function cellChanged(r: Row, c: CellRef): boolean {
  if (r.edited === null) return false;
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
function cellControl(st: Editable, r: Row, c: CellRef, label: string): Raw {
  const id = inputId(r.fi, r.setting.index);
  const data = html`data-field="${r.fi}" data-element="${r.setting.index}"`;
  const raw = r.edited ?? r.setting.raw;
  switch (c.cell) {
    case 'element':
      return control(st, r);
    case 'choice':
      return html`<input type="radio" name="${id}" id="${id}-opt-${c.value}" ${data} data-control="set" value="${c.value}" aria-label="${label}" ${raw === c.value ? 'checked' : ''}>`;
    case 'bit':
      return html`<input type="checkbox" id="${id}-bit-${c.value}" ${data} data-control="bit" data-bit="${c.value}" aria-label="${label}" ${(raw >> c.value) & 1 ? 'checked' : ''}>`;
    case 'packed':
      return packedSelect(st, r, c.part, label);
  }
}

/**
 * Notes under a matrix: the help of each column, the help of elements that differ from their column,
 * and values a choice or mask column cannot show.
 */
function matrixNotes(st: Editable, m: ResolvedMatrix, byKey: Map<string, Row>): string[] {
  const notes: string[] = m.columns.flatMap((c) => (c.help ? [`${c.label}: ${c.help}`] : []));
  for (const col of m.columns) {
    const first = col.cells.find((c) => c);
    if (!first) continue;
    if (first.cell === 'element') {
      for (const c of col.cells) {
        const r = c && byKey.get(elementKey(c.fi, c.index));
        if (r?.setting.info.help && r.setting.info.help !== col.help) notes.push(`${r.setting.info.label}: ${r.setting.info.help}`);
      }
    }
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

/** The Anduril name of a row whose cells are parts of one field (aux: `auxrgb_off_mode`), else nothing. */
function rowName(st: Editable, m: ResolvedMatrix, ri: number): Raw | string {
  const names = new Set(m.columns.flatMap((c) => {
    const x = c.cells[ri];
    return x?.cell === 'packed' ? [st.layout.fields[x.fi].name] : [];
  }));
  return names.size === 1 ? html` <code>${[...names][0]}</code>` : '';
}

/** A matrix as a table inside its group (design D1, D2). */
function matrix(st: Editable, m: ResolvedMatrix, byKey: Map<string, Row>): Raw {
  const notes = matrixNotes(st, m, byKey);
  return html`<tr class="matrix-row"><td colspan="3"><div class="matrix-scroll"><table class="matrix" id="matrix-${m.id}">
    <caption><span class="setting-label">${m.label}</span> <span class="hint setting-help">${m.help}</span></caption>
    <thead><tr><td></td>${m.columns.map((c) => html`<th scope="col"><span class="setting-label">${c.label}</span>${c.name ? html` <code>${breakable(c.name)}</code>` : ''}</th>`)}</tr></thead>
    <tbody>${m.rows.map((row, ri) => html`<tr><th scope="row">${row.label}${rowName(st, m, ri)}</th>${m.columns.map((col) => {
      const c = col.cells[ri];
      if (!c) return html`<td class="empty"></td>`;
      const r = byKey.get(elementKey(c.fi, c.index))!;
      const changed = cellChanged(r, c);
      // a changed element or part says what the light has; choices and bits show it by the other row
      const was = changed && (c.cell === 'element' || c.cell === 'packed') ? html` <span class="hint was">was ${valueText(r.setting.value, false)}</span>` : '';
      // the full name of the element, e.g. `channel_mode_args[3]`, on hover; the header has its pattern
      return html`<td title="${r.setting.info.name}"${changed ? html` class="changed"` : ''}>${cellControl(st, r, c, `${m.label}, ${row.label}, ${col.label}`)}${was}</td>`;
    })}</tr>`)}</tbody></table></div>
    ${notes.length ? html`<ul class="hint matrix-notes">${notes.map((n) => html`<li>${n}</li>`)}</ul>` : ''}</td></tr>`;
}

/**
 * A floor or ceiling handle of the ramp axis being dragged (design D4): its field's range and the
 * other end of the same ramp as it is edited now (null while invalid). Null when it is not one.
 */
export function dragHandleOf(s: State, fi: number, index: number, end: string): DragHandle | null {
  const st = s.settings;
  if (st?.kind !== 'editable' || (end !== 'floor' && end !== 'ceil')) return null;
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
function axis(st: Editable, byKey: Map<string, Row>): Raw | string {
  const fields = { floors: st.layout.fields.findIndex((f) => f.name === 'ramp_floors'), ceils: st.layout.fields.findIndex((f) => f.name === 'ramp_ceils') };
  if (fields.floors < 0 || fields.ceils < 0 || !st.layout.facts || !resolveMatrices(st.layout).some((m) => m.id === 'ramps')) return '';
  const values = st.layout.fields.map((f, fi) => Array.from({ length: f.count }, (_, i) => byKey.get(elementKey(fi, i))!.edited));
  const notDrawn = [...byKey.values()].filter((r) => r.edited === null && AXIS_FIELDS.includes(r.setting.field.name)).map((r) => r.setting.info.label);
  const count = Math.min(st.layout.fields[fields.floors].count, st.layout.fields[fields.ceils].count);
  return rampAxisView(rampAxis(st.layout, values), fields, count, notDrawn);
}

function editable(s: State, st: Editable, wf: Workflow): Raw {
  const experimental = !!s.device && isExperimentalMcu(s.device.mcu);
  const changes = wf.settingsChanges();
  const invalid = wf.editedValues() === null;
  const { groups, byKey } = grouped(st);
  const confirm = st.confirming
    ? html`<div class="confirm" role="alert"><p>Write ${st.confirming.length} ${st.confirming.length === 1 ? 'change' : 'changes'} to the light?</p>
        <ul>${st.confirming.map((c) => html`<li>${c.text.label} <code>${c.text.name}</code>: ${c.text.from} → ${c.text.to}</li>`)}</ul>
        <p class="hint">The backup read in this session keeps the settings from before the write.</p>
        <p class="actions">${key('write settings', 'write-settings', 'primary')} ${key('cancel', 'cancel-settings')}</p></div>`
    : '';
  const blocker = invalid ? 'Correct the marked values first.' : changes.length === 0 ? 'Change a value to write it.' : null;
  const meaning = st.layout.facts
    ? html`Each setting is shown by what it means in this build, with the firmware's own name below it. Values are checked against each setting's range; a value this build does not name is kept as it is.`
    : html`This build's layout carries no build facts, so its settings are shown as raw numbers with the firmware's own names, checked only against their type.`;
  return html`<p>Firmware <strong>${st.entry.modelNumber} ${st.entry.name}</strong> from release ${st.release}. ${meaning}</p>
    ${st.saved ? '' : html`<p class="caution">No settings have been saved on this light yet: it runs on the defaults of its firmware, shown below. Writing saves all of them.</p>`}
    ${experimental ? html`<p class="caution"><span class="tag">experimental</span> Writing settings on ${s.device!.mcu} with this page has not yet been confirmed on many lights. Keep your backup.</p>` : ''}
    <table class="settings-table"><thead><tr><th scope="col">setting</th><th scope="col">on the light</th><th scope="col">new value</th></tr></thead>
    ${groups.map((g) => html`<tbody><tr class="group"><th scope="colgroup" colspan="3">${g.label}</th></tr>${g.id === 'ramp' ? axis(st, byKey) : ''}${g.matrices.map((m) => matrix(st, m, byKey))}${g.rows.map((r) => row(st, r))}</tbody>`)}</table>
    ${confirm}
    ${st.confirming ? '' : html`<p class="actions">${key(changes.length ? `review ${changes.length} ${changes.length === 1 ? 'change' : 'changes'}` : 'review changes', 'review-settings', 'primary', !!blocker)}
      ${key('undo edits', 'reset-settings', 'plain', changes.length === 0 && !invalid)}</p>
      ${blocker ? html`<p class="muted">${blocker}</p>` : ''}`}`;
}
