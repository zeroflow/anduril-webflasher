/**
 * Parser for the `MODELS` file shipped in every Anduril release zip.
 *
 * Table lines look like `0453      avr32dd20   fireflies-lume10` and may carry a
 * trailing note such as `(may ship with 0715)`. Header lines, the
 * `1969-07-20  (any)` error-code line and the prose below the table do not have an
 * MCU in the second column and are skipped.
 */

export interface ModelEntry {
  /** Model number exactly as written in MODELS (e.g. `0453`, `1632dd20`). */
  modelNumber: string;
  /** MCU type as written in MODELS (e.g. `attiny1616`). */
  mcu: string;
  /** Build name, equal to the hex file name suffix (e.g. `fireflies-lume10`). */
  name: string;
  /** First dash-separated part of the name (e.g. `fireflies`, `hank`). */
  vendor: string;
  /** Trailing remark from MODELS, if any. */
  note?: string;
}

const LINE_RE = /^([0-9a-fA-F][0-9a-zA-Z]*)\s+((?:attiny|atmega|avr)[0-9a-z]+)\s+(\S+)(?:\s+(.*\S))?\s*$/;

export function vendorOf(name: string): string {
  return name.split('-')[0];
}

export function parseModels(text: string): ModelEntry[] {
  const entries: ModelEntry[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const m = LINE_RE.exec(rawLine);
    if (!m) continue;
    const [, modelNumber, mcu, name, note] = m;
    const entry: ModelEntry = { modelNumber, mcu, name, vendor: vendorOf(name) };
    if (note) entry.note = note;
    entries.push(entry);
  }
  return entries;
}
