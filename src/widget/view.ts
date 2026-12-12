/**
 * What `<anduril-light>` shows (add-embeddable-widget, spec "What the component shows"): the
 * page's display, status line and keys (`src/ui/panel.ts`), the step with its progress, the
 * confirmation, the notice and the result. Pure: state in, HTML out.
 */
import { display, key, lampWord, notice, statusLine, type DisplayData, type StatusLineInput } from '../ui/panel';
import { html, type Raw } from '../ui/dom';
import { ISP_NO_DEVICE_CAUSES, NO_DEVICE_CAUSES } from '../ui/advice';
import { extractVersion } from '../lib/version';
import type { SessionState } from '../core/session';
import { writeCheck, writeCheckText } from '../lib/write-check';

export interface ViewInput {
  state: SessionState;
  /** Web Serial and WebUSB available in this browser. */
  apis: { serial: boolean; usb: boolean };
  /** A call waits for the user to choose the adapter with a connect key (D4). */
  waitingForConnect: boolean;
  /** An operation runs (the confirmation waits for the user). */
  busy: boolean;
}

export const UNSUPPORTED_TEXT =
  'This browser cannot reach a light: it has neither Web Serial nor WebUSB. Use Chrome or Edge (UPDI and ISP lights) or a recent Firefox (UPDI lights only).';

/** Display data of the connected light, from the session device, backup and build match. */
export function displayData(s: SessionState): DisplayData | null {
  const d = s.device;
  if (!d) return null;
  const out: DisplayData = { mcu: d.mcu, signature: d.signature, flashBytes: d.flashBytes, serial: d.protocol === 'isp' ? undefined : d.serial };
  if (s.backup) {
    const v = extractVersion(s.backup.sections.flash.data);
    if (v.status === 'found') {
      out.modelNumber = v.version.modelNumber;
      out.buildDate = v.version.buildDate;
      out.devSuffix = v.version.devSuffix;
    }
    if (s.match?.kind === 'matched') {
      out.modelNumber = s.match.entry.modelNumber;
      out.modelName = s.match.entry.name;
      out.vendor = s.match.entry.vendor;
    }
  }
  return out;
}

function readingWord(s: SessionState): string {
  const p = s.phase.name;
  if (p === 'connecting') return 'connecting';
  if (s.notice?.code === 'locked') return 'locked';
  return 'no device';
}

function progressBar(label: string, done: number, total: number): Raw {
  const p = total > 0 ? Math.round((done / total) * 100) : 0;
  // The width is set through the CSSOM after rendering (no inline style: host CSPs may forbid it).
  return html`<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p}" aria-label="${label}">
    <div class="progress-fill" data-width="${p}"></div></div><p class="progress-text">${label}: ${p} %</p>`;
}

function statusOf(v: ViewInput): Raw {
  const s = v.state;
  // Nothing tried yet (or started over); after a failed connect the adapter lamp says why.
  if (!s.device && !s.backup && s.phase.name === 'idle' && !s.adapter) return html``;
  const p = s.phase;
  const link: StatusLineInput['link'] = p.name === 'connecting' ? 'connecting'
    : s.notice?.code === 'no-light' ? 'no-light'
      : s.notice?.code === 'locked' ? 'locked'
        : p.name === 'failed' && p.code === 'connection' ? 'lost'
          : s.device ? 'connected' : 'lost';
  const i: StatusLineInput = { link, busy: v.busy && p.name !== 'confirming', protocol: s.adapter ?? undefined };
  if (s.backup) {
    i.zipSaved = s.zipSaved;
    if (s.keep) i.keep = s.keep.kind === 'kept' ? { lamp: 'ok', word: s.keep.word } : { lamp: 'fault', word: `not kept by the page: ${s.keep.message}` };
  }
  return statusLine(i);
}

function connectKeys(v: ViewInput, waiting: boolean): Raw {
  const keys = [
    v.apis.serial ? key('UPDI adapter (serial)', 'connect-updi', waiting ? 'primary' : 'plain') : '',
    v.apis.usb ? key('USBasp (ISP)', 'connect-usbasp') : '',
  ];
  return html`<p class="actions">${keys}${waiting ? key('cancel', 'connect-cancel') : ''}</p>`;
}

function step(v: ViewInput): Raw {
  const s = v.state;
  const p = s.phase;
  if (!v.apis.serial && !v.apis.usb) return html`<p>${UNSUPPORTED_TEXT}</p>`;
  if (v.waitingForConnect) {
    return html`<h3>Connect the light</h3><p>Choose the adapter the light is connected to. The browser then asks which device to use.</p>${connectKeys(v, true)}`;
  }
  switch (p.name) {
    case 'connecting':
      return html`<h3>Connecting…</h3><p>Choose the adapter in the browser dialog.</p>`;
    case 'reading':
      return p.section === 'catalog'
        ? html`<h3>Identifying the build…</h3><p class="progress-text">Comparing the flash with the firmware catalog.</p>`
        : html`<h3>Reading the light…</h3>${progressBar(`reading ${p.section}`, p.progress.done, p.progress.total)}`;
    case 'confirming':
      return html`<div class="confirm" role="group" aria-label="confirm the settings write">
        <h3>Write ${p.changes.length} ${p.changes.length === 1 ? 'setting' : 'settings'} to the light?</h3>
        <ul class="changes">${p.changes.map((c) => html`<li><strong>${c.text.label}</strong> ${c.text.from} → ${c.text.to}</li>`)}</ul>
        <p class="hint">The backup read before this write holds the settings it replaces.</p>
        <p class="actions">${key('write', 'confirm-write', 'primary')}${key('cancel', 'confirm-cancel')}</p></div>`;
    case 'writing':
      return html`<h3>Writing settings…</h3>${progressBar('writing settings', p.progress.done, p.progress.total)}<p class="hint">Do not remove the adapter.</p>`;
    case 'verifying':
      return html`<h3>Writing settings…</h3>${progressBar('reading the EEPROM back to compare', p.progress.done, p.progress.total)}`;
    case 'failed':
      return html`<div class="result bad"><h3>${lampWord('fault', p.code === 'verify' ? 'settings not verified' : 'connection lost')}</h3>
        <p class="hint">${s.backup ? 'Save the backup taken before the write: it holds the previous settings.' : 'Reconnect the light and try again.'}</p></div>`;
    case 'ready':
      if (s.written !== null) {
        return html`<div class="result ok"><h3>${lampWord('ok', 'settings written and verified')}</h3>
          <p>${s.written} ${s.written === 1 ? 'change' : 'changes'}. The light starts with them after it is disconnected.</p></div>`;
      }
      return s.backup ? readHint(s) : html``;
    case 'idle':
      return html`${connectKeys(v, false)}${s.notice?.code === 'no-light' ? noLightAdvice(s) : ''}`;
  }
}

/** After reading: whether the build is known, and how (add-defaults-match D6, D7). */
function readHint(s: SessionState): Raw {
  const m = s.match;
  if (m?.kind !== 'matched') return html`<p class="hint">The light is read (its build is not in the catalog with a settings layout).</p>`;
  if (m.evidence === 'identical') return html`<p class="hint">The light is read.</p>`;
  const which = html`matched by default values, not by an identical build: ${m.entry.modelNumber} ${m.entry.name} from release ${m.manifest.tag}`;
  const fits = writeCheck(m.layout, s.eeprom ?? s.backup!.sections.eeprom.data, m.evidence);
  if (!fits.writable) return html`<p class="hint">The light is read. Its firmware was ${which}. Its settings cannot be written: ${writeCheckText(fits)}</p>`;
  return html`<p class="hint">The light is read.</p><p class="hint"><span class="tag">experimental</span> Its firmware was ${which}. Keep the backup.</p>`;
}

function noLightAdvice(s: SessionState): Raw {
  const causes = s.adapter === 'isp' ? ISP_NO_DEVICE_CAUSES : NO_DEVICE_CAUSES;
  return html`<p>Likely causes:</p><ul>${causes.map((c) => html`<li>${c}</li>`)}</ul>`;
}

/** The whole view inside the shadow root. */
export function view(v: ViewInput): Raw {
  const s = v.state;
  // The result of a write is the result panel; the same words in the notice would repeat it.
  const shownNotice = s.notice && !(s.phase.name === 'ready' && s.written !== null) ? notice(s.notice) : '';
  return html`<div class="root" part="panel">
    ${display(displayData(s), readingWord(s))}
    ${statusOf(v)}
    <div class="step" aria-live="polite">${step(v)}</div>
    ${shownNotice}
  </div>`;
}
