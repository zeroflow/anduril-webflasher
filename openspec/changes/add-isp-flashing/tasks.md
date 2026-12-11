# Tasks

## 1. USBasp writes

- [x] 1.1 Add `controlTransferOut` to `UsbDeviceLike` and a `WRITEFLASH` (6) request to the transport, packing `wValue` = address and `wIndex` = page size low byte | ((FIRST|LAST) + ((page size & 0xF00) >> 4)) << 8 (design D2); a non-`ok` status or short write throws; verify unit tests against the mock device for the attiny85 (64 B) and attiny1634 (32 B) packing
- [x] 1.2 Implement `UsbaspProgrammer.writeFlashPage(address, page)` (page-size check against the connected MCU) and `chipErase()` as TRANSMIT `AC 80 00 00`, erase pause (10 ms attiny85, 20 ms attiny1634) and re-entering programming mode with the stage-1 retries (design D1); verify mock tests for the request order (erase, pause, CONNECT, ENABLEPROG) and for ENABLEPROG failing after the erase → `NoDeviceError`
- [x] 1.3 Give `FakeProgrammer` ISP erase (flash, EEPROM and lock to `FF`) and page writes; verify `npm test`

## 2. Workflow

- [x] 2.1 Remove the ISP write gates (`flashBlocker`, `requireCanWrite`, `ISP_READ_ONLY`) so `flash()`, `restoreSessionBackup()`, `restoreState()` and `restoreFile()` run on ISP lights through the unchanged `write()`; verify machine tests on the fake: an identified attiny1634 light flashes, verifies and reports `fusesUnchanged`, and a forced read-back mismatch gives `failed`/`verify` with the offset
- [x] 2.2 Name the source in the restore confirmation for ISP (stored model-group state, file) instead of "a chip with unknown serial number"; the session backup restores without asking (design D5); verify machine tests for both paths
- [x] 2.3 Unlock locked ISP lights in `confirmEraseLocked()`: chip erase, re-read signature and lock byte, fail if still read-protected, else `lockedPath` and `ready` (design D3); verify machine tests for erase → ready and for a lock byte that stays protected
- [x] 2.4 Recovery after a reconnect: on the fake, fail a write (connection error), reconnect, and restore the pre-write state from the model group; verify a machine test that the earlier state is listed and the restore (after confirmation) writes its flash

## 3. Catalog

- [x] 3.1 Add `'isp'` to `Flashable`, return it from `flashableFor()` for ISP MCUs, accept it in `isBrowserFlashable()`, and give `entryStatus()` `flashable`/`experimental` for ISP entries with a detail text naming the USBasp (design D6); verify `tests/catalog-ui.test.ts` and the identify tests (an identified attiny85 `0111` is now `identified`, not `not-flashable`)
- [x] 3.2 Regenerate `public/releases/r2026-10-26/manifest.json` with `npm run ingest -- --tag r2026-10-26 --force` (or, offline, a one-off script setting `flashable` from `flashableFor(mcu)`); verify the git diff changes only `flashable` of the 59 attiny85/attiny1634 entries

## 4. UI and texts

- [x] 4.1 Wizard: flash and restore actions for ISP lights, the locked ISP text with the erase key and its confirmation; drop the stage-1 "read only" offer (hex download plus avrdude example) for flashable entries; verify `tests/wizard-view.test.ts`
- [x] 4.2 Overview: drop `readOnly` so a connected ISP light gets "restore flash" on its model group's states; verify `tests/overview.test.ts`
- [x] 4.3 Update `hardware.html` and `README.md`: ISP lights flash in the browser over a USBasp (experimental), avrdude stays an alternative; verify the hardware page renders and `npm run build` passes

## 5. Hardware check

- [x] 5.1 On the attiny1634 light through the page: back up, flash the matching release hex, verify; then read the light with `avrdude -c usbasp -p t1634 -U flash:r:after.hex:i` and compare with the release hex; restore the session backup and compare again with the earlier avrdude dump; verify all three comparisons match and record the result and timings in `design.md`

## Workflow follow-up

- Leaving experimental for attiny85 / attiny1634 as its own change.
