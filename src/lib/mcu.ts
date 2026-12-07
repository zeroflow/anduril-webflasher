/** MCUs that this page can flash over serial UPDI. */
export const UPDI_MCUS = ['attiny1616', 'avr32dd20'] as const;
export type UpdiMcu = (typeof UPDI_MCUS)[number];

export type Flashable = 'updi' | 'download-only';

export function isUpdiMcu(mcu: string): mcu is UpdiMcu {
  return (UPDI_MCUS as readonly string[]).includes(mcu);
}

export function flashableFor(mcu: string): Flashable {
  return isUpdiMcu(mcu) ? 'updi' : 'download-only';
}

/**
 * MCUs whose in-browser flashing has not yet been confirmed on real hardware
 * (design risk "NVM P:2 path untested upstream", task 8.3). Remove an MCU from this
 * list once its hardware spike has passed.
 */
// avr32dd20 left this list after the hardware spike (task 1.3) passed on an Emisar DA1K.
export const EXPERIMENTAL_MCUS: readonly string[] = [];

export function isExperimentalMcu(mcu: string): boolean {
  return EXPERIMENTAL_MCUS.includes(mcu);
}
