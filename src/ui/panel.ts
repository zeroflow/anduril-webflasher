/**
 * Front-panel parts: keys and the display readout. Pure string templates,
 * tested in tests/panel.test.ts.
 */
import { blinkReadout } from './blink';
import { html, type Raw } from './dom';

export type KeyKind = 'primary' | 'danger' | 'plain';

export function key(label: string, action: string, kind: KeyKind = 'plain', disabled = false): Raw {
  return html`<button type="button" class="${kind === 'plain' ? '' : kind}" data-action="${action}" ${disabled ? 'disabled' : ''}>${label}</button>`;
}

export interface DisplayData {
  mcu: string;
  signature: string;
  /** Flash size in bytes. */
  flashBytes?: number;
  /** From the identified version string; absent until identified. */
  modelNumber?: string;
  /** Catalog name of that model, e.g. `hank-lume-x1`, and its vendor (`hank`). */
  modelName?: string;
  vendor?: string;
  buildDate?: string;
  devSuffix?: string;
  experimental?: boolean;
  /** Name the user gave this chip in the backup library. */
  chipName?: string;
  /** Chip serial number (hex); null = could not be read; undefined = not shown. */
  serial?: string | null;
}

/** Serial number in groups of four hex digits, so it can be read and compared. */
export function formatSerialGroups(serial: string): string {
  return serial.match(/.{1,4}/g)!.join(' ');
}

const THIN = ' ';

/** Byte count with its unit: 16 KiB, 512 B. */
export function formatBytes(n: number): string {
  return n >= 1024 && n % 1024 === 0 ? `${n / 1024}${THIN}KiB` : `${n}${THIN}B`;
}

/** `hank-lume-x1` -> vendor `hank` set apart, then `lume-x1`. */
function modelNameLine(name: string, vendor?: string): Raw {
  const rest = vendor && name.startsWith(`${vendor}-`) ? name.slice(vendor.length + 1) : null;
  return rest
    ? html`<p class="display-name"><span class="display-vendor">${vendor}</span> ${rest}</p>`
    : html`<p class="display-name">${name}</p>`;
}

/**
 * The device readout. Without device data it shows a neutral reading, by default
 * "no device" (or e.g. "locked", "connecting").
 */
export function display(d: DisplayData | null, reading = 'no device'): Raw {
  if (!d) {
    return html`<div class="display" role="group" aria-label="device readout">
      <span class="display-model-none" aria-hidden="true">----</span>
      <span class="display-empty">${reading}</span></div>`;
  }
  return html`<div class="display" role="group" aria-label="device readout">
    <div>${d.modelNumber ? blinkReadout(d.modelNumber) : html`<span class="display-model-none" aria-hidden="true">----</span><span class="visually-hidden">model not read yet</span>`}${d.modelName ? modelNameLine(d.modelName, d.vendor) : ''}</div>
    <dl class="readout">
      ${d.chipName ? html`<dt>name</dt><dd>${d.chipName}</dd>` : ''}
      <dt>model</dt><dd>${d.modelNumber ?? 'not read'}</dd>
      <dt>mcu</dt><dd>${d.mcu}${d.experimental ? html` <span class="tag">experimental</span>` : ''}</dd>
      <dt>signature</dt><dd>${d.signature}</dd>
      ${d.serial !== undefined ? html`<dt>serial</dt><dd class="serial">${d.serial ? formatSerialGroups(d.serial) : 'not identified'}</dd>` : ''}
      ${d.flashBytes ? html`<dt>flash</dt><dd>${formatBytes(d.flashBytes)}</dd>` : ''}
      ${d.buildDate ? html`<dt>build</dt><dd>${d.buildDate}${d.devSuffix ? ` ${d.devSuffix}` : ''}</dd>` : ''}
    </dl></div>`;
}
