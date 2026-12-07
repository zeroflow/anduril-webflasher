# Proposal

## Why

Updating Anduril on a flashlight today means installing avrdude, picking the right
`.hex` out of ~90 files by hand, and hoping the model number was read correctly from
the Version Check blink-out. Using the wrong file bricks the light until it is
reflashed. A browser page that reads the light first, identifies what is installed,
and only then offers the matching update removes most of that risk and needs no
local toolchain.

## What Changes

- New static web app, hosted on GitHub Pages, built on top of the UPDI core of
  [WebUPDI](https://github.com/manuelkasper/webupdi) (MIT, TypeScript port of pymcuprog).
- A firmware catalog generated from the official release zip of
  [ToyKeeper/anduril](https://github.com/ToyKeeper/anduril/releases): every `.hex` is
  listed with its model number, MCU and name from the release's `MODELS` file, so
  each file is unambiguously tied to one device.
- A guided workflow for UPDI lights (attiny1616, avr32dd20):
  **Connect -> Backup -> Identify -> Offer update -> Flash -> Verify**.
- Full read-out backup (flash, EEPROM, fuses, user row) as a download, required before
  any write.
- Firmware identification from the backup: the Anduril version string
  (`MMMM.YYYY-MM-DD`) stored in flash, cross-checked against the UPDI device signature.
- Lights with ISP-only MCUs (attiny85, attiny1634) are listed in the catalog as
  download-only in this change. In-browser ISP flashing via USBasp/WebUSB is a planned
  follow-up change, not part of this one.

## Capabilities

### New Capabilities
- `firmware-catalog`: ingesting an Anduril release and presenting all hex files with
  model number, MCU, name and whether they can be flashed in the browser.
- `device-backup`: reading the complete memory of a connected UPDI light and offering
  it as downloadable files.
- `firmware-identification`: determining MCU, model number and build date of the
  firmware on a connected light, and matching it to a catalog entry.
- `updi-flashing`: the guided, safety-gated update of a UPDI light with a catalog hex,
  including verification.

### Modified Capabilities
<!-- none: new repository -->

## Impact

- New repository `zeroflow/anduril-webflasher` (public, GitHub Pages).
- Dependency: WebUPDI `serialupdi/` and `devices.ts` (MIT), vendored or as a submodule.
- Depends on the release layout of ToyKeeper/anduril (zip name, `MODELS` format, hex
  file naming). Changes upstream may break catalog generation.
- Flashing needs a browser with the Web Serial API: Chromium-based browsers and recent
  Firefox versions. Safari has no Web Serial.
- Hardware: works with simple serial-UPDI adapters (USB-serial + resistor), e.g. the
  thefreeman UPDI pogo adapter. Classic Hank/Emisar adapters are passive USBasp
  adapters for ISP lights and are out of scope here.
- WebUPDI's NVM P:2 path (AVR DD) is untested upstream; this project will be among the
  first to exercise it on real hardware.
