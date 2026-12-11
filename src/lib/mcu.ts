/** MCUs that this page can flash over serial UPDI. */
export const UPDI_MCUS = ['attiny1616', 'avr32dd20'] as const;
export type UpdiMcu = (typeof UPDI_MCUS)[number];

/** MCUs that this page reads and flashes over ISP with a USBasp (add-isp-usbasp, add-isp-flashing). */
export const ISP_MCUS = ['attiny85', 'attiny1634'] as const;
export type IspMcu = (typeof ISP_MCUS)[number];

/** Every MCU the page can connect to. */
export type Mcu = UpdiMcu | IspMcu;

/** How the browser flashes an entry's MCU: serial UPDI adapter, USBasp (ISP), or not at all. */
export type Flashable = 'updi' | 'isp' | 'download-only';

export function isUpdiMcu(mcu: string): mcu is UpdiMcu {
  return (UPDI_MCUS as readonly string[]).includes(mcu);
}

export function isIspMcu(mcu: string): mcu is IspMcu {
  return (ISP_MCUS as readonly string[]).includes(mcu);
}

export function flashableFor(mcu: string): Flashable {
  return isUpdiMcu(mcu) ? 'updi' : isIspMcu(mcu) ? 'isp' : 'download-only';
}

/**
 * MCUs whose in-browser support has not yet been confirmed on real hardware
 * (design risk "NVM P:2 path untested upstream", task 8.3). Remove an MCU from this
 * list once its hardware spike has passed.
 */
// avr32dd20 left this list after the hardware spike (task 1.3) passed on an Emisar DA1K.
// attiny85 and attiny1634 (USBasp, change add-isp-usbasp) stay until tasks 7.1 / 7.2 pass.
export const EXPERIMENTAL_MCUS: readonly string[] = ['attiny85', 'attiny1634'];

export function isExperimentalMcu(mcu: string): boolean {
  return EXPERIMENTAL_MCUS.includes(mcu);
}
