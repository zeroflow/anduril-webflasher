/**
 * Power texts for attiny85 lights (add-t85-isp-power-warning): on every attiny85 driver the ISP lines
 * MOSI and MISO are also the LED channels, so the LEDs pulse with the data and can pull the USB supply
 * down until the USBasp drops off. The trigger is the MCU, not the model (D1): it holds for unknown
 * firmware too. The texts inform; they never block or ask (D2).
 */
import { html, type Raw } from './dom';
import { caution } from './panel';

/** Whether the ISP lines of this MCU drive the LEDs. */
export const pulsesLeds = (mcu: string | undefined): boolean => mcu === 'attiny85';

const POWER_LINK = html`<a href="hardware.html#isp-power" target="_blank" rel="noopener">How to power attiny85 lights</a>`;

/** Catalog row: seen before anything is plugged in (D5). */
export function powerNote(mcu: string): Raw {
  return pulsesLeds(mcu)
    ? html`<span class="status-detail">Needs a current-limited supply while flashing: its LEDs pulse with the ISP data. ${POWER_LINK}</span>`
    : html``;
}

/** Flash step and settings confirmation (D3). */
export function powerCaution(mcu: string | undefined): Raw {
  return pulsesLeds(mcu)
    ? caution(html`The LEDs of this light pulse while the page talks to it. USB power from the USBasp alone can break the connection; use a current-limited supply. ${POWER_LINK}`)
    : html``;
}

/** After a lost connection: the likely cause, besides the advice the page gives anyway (D4). */
export function powerCause(mcu: string | undefined): Raw {
  return pulsesLeds(mcu)
    ? html`<p><strong>Likely cause: USB power.</strong> The LEDs of this light pulse with the data and can pull the USB supply down until the USBasp drops off. ${POWER_LINK}</p>`
    : html``;
}
