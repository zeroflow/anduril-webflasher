/**
 * "Settings of this light" inside the Update frame (change add-eeprom-editor, design D8; settings
 * by meaning: add-settings-semantics D5). Markup only; the wizard view routes its actions and
 * control changes to the workflow, which keeps raw numbers as the edit state.
 */
import { hexDump } from '../lib/issue-link';
import { isExperimentalMcu } from '../lib/mcu';
import type { ChoiceOption } from '../lib/semantics';
import { GROUPS, SEMANTICS } from '../lib/semantics';
import { defaultsOf, valuesOf } from '../lib/settings';
import { describe, rangeOf, validate, valueOf, valueText, type Range, type Setting } from '../lib/settings-model';
import type { SettingsState, State, Workflow } from '../workflow/machine';
import { html, type Raw } from './dom';
import { key } from './panel';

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

/** Rows in groups, groups in display order, fields in table order (fields without meaning last, in layout order). */
function groupedRows(st: Editable): { label: string; rows: Row[] }[] {
  const fieldIndex = new Map(st.layout.fields.map((f, i) => [f, i]));
  const rows: Row[] = describe(st.layout, st.current).map((setting) => {
    const fi = fieldIndex.get(setting.field)!;
    const text = st.inputs[fi][setting.index];
    const v = validate(st.layout, setting.field, setting.index, text, setting.raw);
    return { setting, fi, text, edited: 'value' in v ? v.value : null, error: 'error' in v ? v.error : null };
  });
  const order = (r: Row) => (r.setting.info.known ? TABLE_ORDER.get(r.setting.field.name) ?? 0 : Infinity);
  return GROUPS.map((g) => ({
    label: g.label,
    rows: rows.filter((r) => r.setting.info.group === g.id)
      .sort((a, b) => order(a) - order(b) || a.fi - b.fi || a.setting.index - b.setting.index),
  })).filter((g) => g.rows.length);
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
      const raw = r.edited ?? setting.raw;
      const k = setting.info.kind.kind === 'auxPacked' ? setting.info.kind : null;
      return html`<span class="packed"><label>${k?.hi.label ?? 'high'} <select id="${id}-hi" ${data} data-control="hi">${options(range.hi, raw >> 4)}</select></label>
        <label>${k?.lo.label ?? 'low'} <select id="${id}-lo" ${data} data-control="lo">${options(range.lo, raw & 0x0f)}</select></label></span>`;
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

function editable(s: State, st: Editable, wf: Workflow): Raw {
  const experimental = !!s.device && isExperimentalMcu(s.device.mcu);
  const changes = wf.settingsChanges();
  const invalid = wf.editedValues() === null;
  const groups = groupedRows(st);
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
    ${groups.map((g) => html`<tbody><tr class="group"><th scope="colgroup" colspan="3">${g.label}</th></tr>${g.rows.map((r) => row(st, r))}</tbody>`)}</table>
    ${confirm}
    ${st.confirming ? '' : html`<p class="actions">${key(changes.length ? `review ${changes.length} ${changes.length === 1 ? 'change' : 'changes'}` : 'review changes', 'review-settings', 'primary', !!blocker)}
      ${key('undo edits', 'reset-settings', 'plain', changes.length === 0 && !invalid)}</p>
      ${blocker ? html`<p class="muted">${blocker}</p>` : ''}`}`;
}
