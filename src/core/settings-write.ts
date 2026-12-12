/**
 * Writing a settings block and reading it back (add-embeddable-widget D1): the sequence the
 * page's `Workflow.writeSettings()` and the core session share. No DOM, no storage.
 */
import type { Mcu } from '../lib/mcu';
import type { EepromLayout } from '../lib/manifest';
import { planWrite, verify, type Values, type WritePlan } from '../lib/settings';
import { MEMORY_MAPS } from '../workflow/memory-map';
import type { Programmer } from '../workflow/programmer';

export type SettingsWriteStage = 'write' | 'verify';

export type SettingsWriteResult =
  /** The read-back equals the intended block. */
  | { ok: true; plan: WritePlan; readBack: Uint8Array }
  /** The read-back differs, first at `field` (`marker` for the marker byte). */
  | { ok: false; plan: WritePlan; readBack: Uint8Array; field: string };

/**
 * Write `edited` to a light whose EEPROM is `eeprom` (only changed bytes, or the whole struct and
 * then the marker on a light that never saved settings), then read the EEPROM back and compare
 * the settings block. A programmer error (lost connection) is thrown as is.
 */
export async function writeSettingsBlock(
  prog: Programmer, mcu: Mcu, layout: EepromLayout, eeprom: Uint8Array, edited: Values,
  onProgress?: (stage: SettingsWriteStage, done: number, total: number) => void,
): Promise<SettingsWriteResult> {
  const map = MEMORY_MAPS[mcu];
  const plan = planWrite(layout, eeprom, edited, map.eepromPageSize);
  const total = plan.steps.reduce((n, x) => n + x.bytes.length, 0);
  let done = 0;
  for (const step of plan.steps) {
    onProgress?.('write', done, total);
    await prog.writeEeprom(mcu, step.offset, step.bytes);
    done += step.bytes.length;
  }
  onProgress?.('verify', 0, map.regions.eeprom.size);
  const readBack = await prog.readSection('eeprom', mcu, 0, map.regions.eeprom.size);
  onProgress?.('verify', readBack.length, readBack.length);
  const field = verify(layout, plan.image, readBack);
  return field ? { ok: false, plan, readBack, field } : { ok: true, plan, readBack };
}
