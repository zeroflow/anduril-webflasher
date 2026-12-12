/**
 * Link to report a firmware build the settings editor does not know (change add-eeprom-editor,
 * design D9). It only opens GitHub's new-issue form with the fields filled in; nothing is sent
 * until the user submits the form on GitHub.
 */
import { fingerprintText, type FingerprintMatch } from './fingerprints';

export const ISSUE_REPO = 'zeroflow/anduril-webflasher';

export interface UnknownBuildReport {
  mcu: string;
  modelNumber: string | null;
  versionString: string | null;
  flashSha256: string;
  eeprom: Uint8Array;
  pageVersion: string;
  /** Upstream release hex files the flash equals (add-defaults-match D8); empty for none. */
  fingerprint: FingerprintMatch[];
}

/** 16 bytes per line, offset prefix: `0000: A5 00 01 …`. */
export function hexDump(bytes: Uint8Array): string {
  const lines: string[] = [];
  for (let i = 0; i < bytes.length; i += 16) {
    const row = [...bytes.subarray(i, i + 16)].map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');
    lines.push(`${i.toString(16).toUpperCase().padStart(4, '0')}: ${row}`);
  }
  return lines.join('\n');
}

export function unknownBuildIssueUrl(r: UnknownBuildReport): string {
  const title = `Settings editor: unknown build ${r.versionString ?? `(no version string, ${r.mcu})`}`;
  const body = [
    'The settings editor does not know the firmware build on this light.',
    '',
    `- MCU: ${r.mcu}`,
    `- Model number: ${r.modelNumber ?? 'none'}`,
    `- Version string: ${r.versionString ?? 'none'}`,
    `- Flash SHA-256: ${r.flashSha256}`,
    `- Upstream release hex: ${fingerprintText(r.fingerprint)}`,
    `- Page version: ${r.pageVersion}`,
    '',
    'Where did this firmware come from (factory, vendor download, own build)?',
    '',
    '',
    'Please attach the backup ZIP of this light (the "save ZIP" key on the page): working out the settings of a build needs its flash.',
    '',
    `EEPROM (${r.eeprom.length} bytes):`,
    '```',
    hexDump(r.eeprom),
    '```',
  ].join('\n');
  const q = new URLSearchParams({ title, body });
  return `https://github.com/${ISSUE_REPO}/issues/new?${q.toString()}`;
}
