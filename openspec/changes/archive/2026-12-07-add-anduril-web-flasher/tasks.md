# Tasks

## 1. Hardware spike (de-risk the UPDI core first)

- [x] 1.1 Run the hosted WebUPDI page with the thefreeman UPDI pogo adapter against the Fireflies Stellar X4 and the Emisar DA1K; record signature, MCU and whether connect works in `docs/hardware-log.md` (verify: log has one entry per light)
- [x] 1.2 For each UPDI light from 1.1, read the full flash with WebUPDI's read function and confirm the Anduril version string appears in the dump; record result in `docs/hardware-log.md`
- [x] 1.3 When the D3AA arrives, repeat 1.1–1.2 on avr32dd20 (NVM P:2) and record the result; open an upstream WebUPDI issue/report with the outcome (verify: log entry + link to upstream report) — done on an Emisar DA1K instead of the D3AA; report: https://github.com/manuelkasper/webupdi/issues/1

## 2. Project scaffold

- [x] 2.1 Create Vite + TypeScript + Vitest project (`package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`) and verify `npm run build` and `npm test` succeed on an empty app
- [x] 2.2 Vendor WebUPDI `serialupdi/`, `devices.ts` and `intel-hex-parser.ts` into `vendor/webupdi/` with LICENSE and `UPSTREAM.md` (commit hash, list of local patches); verify the project still type-checks with `npx tsc --noEmit`
- [x] 2.3 Extend README (purpose, browser requirements, link to upstream Anduril and WebUPDI, note that bundled Anduril hex files are GPL-3.0 while this repo is MIT); verify README renders on GitHub
- [x] 2.4 Add GitHub Pages deploy workflow (build on push to `main`) and verify the empty app is reachable at `https://zeroflow.github.io/anduril-webflasher/`

## 3. Shared firmware parsing

- [x] 3.1 Implement `MODELS` parser (model number as string, MCU, name; handles `1632dd20` and comment lines) with Vitest fixtures from `r2026-10-26`; verify tests pass
- [x] 3.2 Implement hex-file-name to model matching and the `modelsWithoutHex` / `hexWithoutModel` lists; verify with fixture (expect the three `noctigon-k9.3-tintramp-*` entries without hex)
- [x] 3.3 Implement version-string extraction over a flash image (release, dev suffix, none, ambiguous) per design D5; verify tests including `fireflies-lume10` -> `0453.2026-10-26`
- [x] 3.4 Implement Intel HEX write (for backups) and confirm round-trip read/write equality in tests

## 4. Catalog ingest (CI)

- [x] 4.1 Write the ingest script (download release zip, parse, cross-check embedded model numbers, write `public/releases/<tag>/manifest.json`, hex files, readmes, update `public/releases.json`); verify running it for `r2026-10-26` produces 89 hex entries, all `verified`
- [x] 4.2 Make ingest fail with a clear error on missing `MODELS` or `hex/` without touching existing release data; verify with a broken fixture zip in tests
- [x] 4.4 Copy upstream LICENSE into each release directory and link upstream tag + source in the manifest; verify presence in the generated output

## 5. Catalog UI

- [x] 5.1 Render the catalog table (model number, MCU, name, vendor, flashable badge, download link, readme link) from `releases.json` + manifest; verify in the dev server that `0453 fireflies-lume10` shows MCU `avr32dd20`
- [x] 5.2 Add search/filter by model number, name, vendor, MCU; verify filtering `0453` leaves one entry (Vitest for the filter function)
- [x] 5.3 Add release selector (newest default) and show "no hex in this release" / "unknown model" / "not verified" states; verify with manifest fixtures in tests
- [x] 5.4 Show "browser not supported" notice when Web Serial is missing while keeping catalog and downloads usable; verify in Firefox
- [x] 5.5 Change the unsupported-browser notice (`src/main.ts`, `src/ui/wizard-view.ts`) and the `hardware.html` troubleshooting list to "needs a browser with Web Serial (e.g. Chrome, Edge, recent Firefox)"; verify in Firefox with `dom.webserial.enabled` off (notice shown) and on (connect step shown)

## 6. Workflow engine

- [x] 6.1 Implement the workflow state machine (design D6) with a fake programmer interface; verify Vitest covers ordering, backup-before-write, MCU mismatch refusal, other-model confirmation, locked path, verify failure and reconnect
- [x] 6.2 Implement the real programmer adapter over vendored WebUPDI (connect, signature, read section, chip erase, write flash, read back) with progress callbacks; verify against a light from the hardware spike

## 7. Backup and identification

- [x] 7.1 Implement full backup (flash, EEPROM, fuses, user row), downloads with file names and `_backup.json` per design D7; verify on a UPDI light that the flash backup re-reads to the same SHA-256
- [x] 7.2 Detect locked devices and show the locked message instead of a backup; verify with the fake programmer (and on hardware if a locked light is available)
- [x] 7.3 Wire identification (signature -> MCU, backup -> version string -> catalog entry, MCU cross-check, update/up-to-date/not-in-release states, manual selection limited to MCU with Version Check hint); verify state tests and on a real light that the matching hex is offered
- [x] 7.4 Detect an empty flash (all `0xFF`) before the version search per design D5: "flash is empty" message, manual selection with the earlier-backup hint instead of Version Check, `empty` in backup file names; verify with Vitest using an all-`0xFF` 32 KiB avr32dd20 image (SHA-256 `2d864c0b…`, as read from the DA1K on 2026-12-07)
- [x] 7.5 Start the backup automatically after a supported, unlocked device connects (not when locked, not again on reconnect with a session backup); verify with Vitest (`autoBackup`) and on the dev server

## 8. Flashing, verify and restore

- [x] 8.1 Implement flash with chip erase, write, read-back verify and the pre-flash notice that settings reset; verify on a UPDI light that verify passes and fuses equal the backup afterwards
- [x] 8.2 Implement restore from a saved flash backup with MCU check; verify by restoring the backup from 7.1 and comparing SHA-256 of a fresh read
- [x] 8.3 Label avr32dd20 entries "experimental" until task 1.3 has passed; verify label shows in the UI

## 9. Hardware help and integration

- [x] 9.1 Write the hardware help page (serial UPDI adapter + resistor, thefreeman pogo adapter with photo/pinout, USBasp adapters marked as ISP-only); verify it is linked from the connect step
- [x] 9.2 End-to-end on the deployed Pages site: backup -> identify -> update -> verify on at least one attiny1616 light and (after 1.3) one avr32dd20 light; record results in `docs/hardware-log.md`

## Workflow follow-up

- Propose the ISP/USBasp (WebUSB) flasher as a separate change once the classic Hank adapters (2x3 and 2+4 headers) and the D4S/D4v2 lights have been checked. The 4+2 kit is available from JLHawaii (https://jlhawaii808.com/products/emisar-noctigon-d4v2-d4sv2-kr4-reflashing-kit).
- Offer the read-to-file backup feature upstream to WebUPDI.
- Explore keeping backups in browser storage, tied to the chip's serial number (`openspec-explore`; notes in `docs/ideas/backup-storage.md`).
- Task 4.3, moved here at archive time (2026-12-07), not verified yet: the scheduled + manually dispatchable ingest workflow (`.github/workflows/ingest.yml`, optional tag input) exists and is on `main`, but has not yet committed a new release on GitHub. Check on the first new upstream Anduril release after `r2026-10-26`: the daily run creates the data commit `data: ingest Anduril <tag>` on `main` and starts the Pages deploy; the release selector then appears on the page.
- Archive this change after the end-to-end checks pass (done 2026-12-07).
