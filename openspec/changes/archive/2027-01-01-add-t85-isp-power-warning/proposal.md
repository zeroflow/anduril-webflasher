# Proposal

## Why

On every attiny85 Anduril driver, the ISP lines MOSI (PB0) and MISO (PB1) are also the two LED
channels (on the D4S: 1×7135 and the direct-drive FET). While the USBasp talks to the chip, the LEDs
pulse with the data. Powered from the USBasp, the pulses pull the USB supply down until the USBasp
drops off the bus. On a user's Emisar D4S (2026-12-19) the backup read survived, but the flash write
broke off at about 30 % with `controlTransferOut: A transfer error has occurred`. avrdude 8.3 failed
the same way (`wrong count at writing ffffffff`), so the page is not the cause. The page gave no hint
of the cause. The same light flashed on the first try once a current-limited bench supply (4 V,
200 mA) fed the battery spring and the driver's ground ring, with the USBasp's power jumper pulled.

## What Changes

- The catalog entries of attiny85 lights state, before anything is connected, that the light needs a
  current-limited supply while flashing, and link to the hardware help.
- When the signature of a connected light reads attiny85, the page shows a caution before flashing
  and before a settings write: the LEDs pulse while the page talks to the light, and USB power alone
  can break the connection. The caution informs; it does not block or ask for confirmation.
- When the connection to an attiny85 is lost during a read or a write, the error names the likely
  cause (USB power collapsing under the LED pulses) and the remedy, besides the existing advice.
- The hardware help gets a section on powering attiny85 lights: why the LEDs pulse, the setup that
  worked, and that other attiny85 lights are reached with a SOIC-8 clip. It also corrects the claim
  that "D4S-era boards" have a 2×3 header: the Emisar D4S is the only attiny85 light with programming
  pads, and the 4+2 kit came with the D4v2.
- The warning is tied to the MCU (the attiny85 signature), not to a list of models. It covers every
  attiny85 light, including ones whose firmware is unknown.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `isp-flashing`: adds the attiny85 power caution while connected, the power cause in the errors of
  an interrupted attiny85 read or write, and the attiny85 power section in the hardware help.
- `firmware-catalog`: attiny85 entries carry the power note and its link.

## Impact

- Page UI: catalog row text for attiny85 entries (`src/ui/catalog-model.ts`), a caution in the
  wizard's flash step and settings confirmation, the failure texts after a lost ISP connection
  (`src/ui/wizard-view.ts`).
- `hardware.html`: new section (anchor `#isp-power`), corrected header and kit wording in `#usbasp`.
- No change to the programmer, the workflow machine, or what is written to a light.
- The embeddable widget (`<anduril-light>`) is not changed by this change (see design.md).
