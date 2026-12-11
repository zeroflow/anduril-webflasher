/**
 * "Settings of this light" inside the Update frame (change add-eeprom-editor, design D8).
 * Markup only; the wizard view routes its actions and input changes to the workflow.
 */
import { hexDump } from '../lib/issue-link';
import { isExperimentalMcu } from '../lib/mcu';
import { elementLabel, typeRange, validate } from '../lib/settings';
import type { SettingsState, State, Workflow } from '../workflow/machine';
import { html, type Raw } from './dom';
import { key } from './panel';

const UNKNOWN_REASON: Record<'no-version' | 'no-match' | 'no-layout', string> = {
  'no-version': 'No Anduril version string was found in its flash.',
  'no-match': 'Its firmware is not byte for byte one of the release hex files this page knows, for example a build by the manufacturer or your own build.',
  'no-layout': 'Its firmware is a release hex this page knows, but the settings layout of that build could not be confirmed.',
};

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

function editable(s: State, st: Extract<SettingsState, { kind: 'editable' }>, wf: Workflow): Raw {
  const experimental = !!s.device && isExperimentalMcu(s.device.mcu);
  const changes = wf.settingsChanges();
  const invalid = wf.editedValues() === null;
  const rows = st.layout.fields.flatMap((f, fi) => Array.from({ length: f.count }, (_, i) => {
    const text = st.inputs[fi][i];
    const bad = validate(f, text) === null;
    const changed = !bad && validate(f, text) !== st.current[fi][i];
    const [lo, hi] = typeRange(f.type);
    const label = elementLabel(f, i);
    return html`<tr${changed ? html` class="changed"` : ''}><th scope="row"><label for="${inputId(fi, i)}"><code>${label}</code></label></th>
      <td class="num">${st.current[fi][i]}</td>
      <td><input type="text" inputmode="numeric" id="${inputId(fi, i)}" data-field="${fi}" data-element="${i}" value="${text}" size="6"
        ${st.readOnly ? 'disabled' : ''} ${bad ? html`aria-invalid="true" aria-describedby="${inputId(fi, i)}-err"` : ''}>
        ${bad ? html`<span class="field-error" id="${inputId(fi, i)}-err">${lo} to ${hi}</span>` : ''}</td></tr>`;
  }));
  const confirm = st.confirming
    ? html`<div class="confirm" role="alert"><p>Write ${st.confirming.length} ${st.confirming.length === 1 ? 'change' : 'changes'} to the light?</p>
        <ul>${st.confirming.map((c) => html`<li><code>${c.label}</code>: <span class="num">${c.old} → ${c.new}</span></li>`)}</ul>
        <p class="hint">The backup read in this session keeps the settings from before the write.</p>
        <p class="actions">${key('write settings', 'write-settings', 'primary')} ${key('cancel', 'cancel-settings')}</p></div>`
    : '';
  const blocker = st.readOnly ?? (invalid ? 'Correct the marked values first.' : changes.length === 0 ? 'Change a value to write it.' : null);
  return html`<p>Firmware <strong>${st.entry.modelNumber} ${st.entry.name}</strong> from release ${st.release}: this build's settings are shown with the firmware's own names.
    Values are only checked against their type; the light's own limits are not checked yet.</p>
    ${st.saved ? '' : html`<p class="caution">No settings have been saved on this light yet: it runs on the defaults of its firmware, shown below. Writing saves all of them.</p>`}
    ${st.readOnly ? html`<p class="caution"><span class="tag">experimental</span> ${st.readOnly}</p>`
      : experimental ? html`<p class="caution"><span class="tag">experimental</span> Writing settings on ${s.device!.mcu} with this page has not yet been confirmed on many lights. Keep your backup.</p>` : ''}
    <table class="settings-table"><thead><tr><th scope="col">setting</th><th scope="col">on the light</th><th scope="col">new value</th></tr></thead>
    <tbody>${rows}</tbody></table>
    ${confirm}
    ${st.confirming ? '' : html`<p class="actions">${key(changes.length ? `review ${changes.length} ${changes.length === 1 ? 'change' : 'changes'}` : 'review changes', 'review-settings', 'primary', !!blocker)}
      ${key('undo edits', 'reset-settings', 'plain', changes.length === 0 && !invalid)}</p>
      ${blocker ? html`<p class="muted">${blocker}</p>` : ''}`}`;
}
