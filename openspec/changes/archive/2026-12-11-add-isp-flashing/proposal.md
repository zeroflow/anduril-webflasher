# Proposal

## Why

Since `add-isp-usbasp` (archived 2026-12-11), the page reads ISP lights (attiny85, attiny1634)
through a USBasp: connect, backup, identify. To update them, the user still has to leave the page and
run avrdude. The read path is checked on attiny1634 hardware, so the write half can now follow. With it,
Hank-kit owners get the same guided update as UPDI lights: backup, flash, verify, restore.

## What Changes

- **Flash ISP lights over a USBasp.** For an ISP light the guided workflow writes like a UPDI light:
  chip erase, paged flash write, read-back verify of the whole image, then a fuse check against
  the backup. Only flash is written; fuses and lock bits are never written.
- **Restore on ISP lights.** "Restore" offers the same sources as on UPDI lights: the session backup,
  a stored state from the light's model group, and a backup ZIP or flash hex file. A stored or file
  backup always asks first, because the page cannot tell whether it came from this light.
- **Reconnecting an ISP light.** Without a serial number every reconnect starts a new session and reads
  a new backup, as today. Nothing extra is needed for recovery: the backup taken before flashing is kept
  in the light's model group, so after a failed write it is still listed and can be restored.
- **Locked ISP lights.** A read-protected ISP light can be unlocked with chip erase after confirmation,
  as on the UPDI locked path. Flash and EEPROM are lost, and no backup exists.
- **Catalog.** attiny85 and attiny1634 entries become browser-flashable over a USBasp. A new
  classification `isp` sits next to `updi` and `download-only`, and the r2026-10-26 manifest is
  re-ingested. They show as "Flash in browser (experimental)", and both MCUs stay experimental.
- **Texts.** The page no longer says ISP lights are read only. The hardware page and README describe
  flashing over the USBasp. avrdude remains as an alternative.
- **Not in this change:** writing fuses, lock bits or EEPROM; other ISP programmers; leaving
  experimental.

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `isp-flashing`: two requirements change. "ISP lights are only read" becomes flashing, verify and
  restore over the USBasp. "Locked ISP lights are reported" gains unlocking via chip erase. The
  experimental marking covers flashing.
- `firmware-catalog`: entries for attiny85 and attiny1634 are classified as browser-flashable over a
  USBasp (`isp`) instead of download-only.

## Impact

- `src/workflow/usbasp-programmer.ts`: chip erase (TRANSMIT `AC 80 00 00`, pause, re-enter
  programming mode) and paged flash writes (USBasp WRITEFLASH with page size and block flags).
  `UsbDeviceLike` gains `controlTransferOut`.
- `src/workflow/machine.ts`: the ISP write gates (`ISP_READ_ONLY`) go away, and the locked path gets ISP
  erase.
- `src/lib/mcu.ts`, `src/lib/manifest.ts`, `scripts/ingest-lib.ts`: a `Flashable` value `isp`, and
  `isBrowserFlashable` accepts it. `public/releases/r2026-10-26/manifest.json` is regenerated.
- `src/ui/catalog-model.ts`, `src/ui/wizard-view.ts`, `src/ui/overview-view.ts`: the flash and restore
  actions for ISP lights and the catalog status texts.
- `FakeProgrammer`: writes and erase in ISP mode, plus tests.
- `hardware.html`, `README.md`.
- No new dependencies. A hardware check of a flash on an attiny1634 light is needed. attiny85 stays
  unchecked, by the earlier decision.
