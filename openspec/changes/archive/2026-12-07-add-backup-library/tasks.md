# Tasks

## 1. Chip identity

- [x] 1.1 Add the `serial` region per MCU to `MEMORY_MAPS` (design D1) and a helper that formats the SERNUM bytes as hex and returns `null` for all-`0xFF` / all-`0x00`. Verify with a unit test using the two hardware reads from `docs/ideas/backup-storage.md` (DA1K → `42225361610076140157015800000000`, Stellar X4 → `304F314D3243E1430B22`) and an all-`0xFF` row.
- [x] 1.2 Give `fake-programmer.ts` and `src/dev-fake.ts` a SIGROW image with a configurable serial (and a URL parameter `serial=` in dev fake mode). Verify that `tests/workflow.test.ts` still passes and that fake mode shows the configured serial.
- [x] 1.3 Read the serial in `connect()` after the signature is accepted, and after the chip erase on the locked path; store it on `state.device`; show it in the device readout. Verify with workflow tests: serial present after connect, `null` on read error or all-`0xFF` with a notice and the backup still read, `null` while locked and set after the locked-path erase.
- [x] 1.4 Change the reconnect check (`machine.ts:221`) to compare the serial, with `null` never matching, and set the "different light" notice on mismatch (design D2). Verify with workflow tests: interrupted write → reconnect same serial keeps backup and selection; different serial resets the session and runs a new backup; unreadable serial resets too.

## 2. Backup ZIP

- [x] 2.1 Move `fflate` from `devDependencies` to `dependencies`. Verify that `npm ci && npm run build` succeeds and `scripts/ingest.ts` still runs in `tests/ingest.test.ts`.
- [x] 2.2 Rewrite `lib/backup.ts` to build the single-backup ZIP and `backup.json` `format: 2` with serial and chip name (design D5), plus `contentId` computation and a reader that parses a backup ZIP and verifies all section checksums. Verify with unit tests: round trip build → read, file name with name / model / `empty` / `unknown`, a tampered section is rejected, `contentId` is independent of time and chip.
- [x] 2.3 Replace the five download links in `wizard-view.ts` with one "save backup (ZIP)" action, keeping the per-section checksums on screen. Verify in fake mode that one ZIP downloads and unpacks to four `.hex` files plus `backup.json`, and that `avrdude`-style Intel HEX parsing of `flash.hex` in a test returns the backed-up bytes.
- [x] 2.4 Extend `restoreFile` to accept a backup ZIP (design D6): MCU from `backup.json`, flash checksum checked before writing, confirmation naming both chips when the serial differs; the hex path stays as today. Verify with workflow tests for: ZIP same chip, ZIP other chip (refused until confirmed), ZIP other MCU (refused, both MCUs named), ZIP with wrong checksum (nothing written), old-style `_flash.hex` still restorable, unnamed `.hex` refused.

## 3. Backup library

- [x] 3.1 Define the `BackupLibrary` interface and an in-memory implementation for tests (design D3), with `put` deduplication by `[chipId, contentId]`, `rename`, `deleteState`, `deleteChip` and blob cleanup. Verify with unit tests: same content twice → one state with raised `lastSeen`; EEPROM change → second state; two chips with identical content → separate states, one shared blob; deleting the last state referencing a blob removes the blob.
- [x] 3.2 Implement the IndexedDB version with the three stores from design D4, each `put` in one transaction. Add `fake-indexeddb` as a dev dependency and run the same test suite as 3.1 against it. Verify that both implementations pass the shared tests and that data survives closing and reopening the database.
- [x] 3.3 Wire the library into the workflow as optional `deps.library`: store after every completed backup of an identified chip, skip unidentified chips, turn storage errors into a notice without touching flash gating. Verify with workflow tests using the in-memory library and one whose `put` throws (flash still enabled after the backup).
- [x] 3.4 Request persistence after the first successful store per page load and expose the status (design D7). Verify with a unit test on a stubbed `navigator.storage` (granted, denied, missing API).
- [x] 3.5 Add export all and import (design D5): `library.json` plus one folder per state; import of an export or a single backup ZIP with checksum and `contentId` checks and merge rules. Verify with unit tests: export → import into an empty library gives the same chips, names and states; re-import does not duplicate and keeps earliest `firstSeen` / latest `lastSeen`; a corrupt state is skipped and named; unknown `format` is rejected.

## 4. Library UI

- [x] 4.1 Add the library section to the backup step (design D8): chip name field with the model name as placeholder, list of states newest first with first/last seen, model, version, "empty" marker, per-state download and restore. Verify in fake mode with an in-memory library seeded with three states, including after a reload with the IndexedDB library.
- [x] 4.2 Add delete state / delete chip with confirmation, and "Export all" / "Import" with the persistence status line. Verify in fake mode: deleting asks first and removes only what was chosen; export downloads one ZIP; importing it into a fresh browser profile lists the states when the fake chip connects.
- [x] 4.3 Check the new section against the `appearance` spec (keys, notices, display panel, light and dark) in headless Chrome screenshots. Verify by reviewing the screenshots in the scratchpad and that `tests/contrast.test.ts` still passes.
- [x] 4.4 Update `README.md` (backups kept in the browser, ZIP format, export/import, privacy note that serial numbers stay local) and mark `docs/ideas/backup-storage.md` as taken up by this change. Verify that the README renders and links resolve.

## 5. Integration check

- [x] 5.1 Run `npm test`, `npm run typecheck` and `npm run build`. In fake mode go through: first connect (backup stored), reconnect same chip (no new state), change fake EEPROM (new state), reconnect a different serial during recovery (session reset), restore from library, export, clear site data, import. Verify all steps behave as in the specs.
- [x] 5.2 On hardware (DA1K and Stellar X4), connect each light twice and confirm the same serial is read both times and only one state is stored per light; restore a stored state and verify. Record the result in `docs/ideas/backup-storage.md`.

## Workflow follow-up

- [x] Verify serial uniqueness with a second chip of the same type when one is available (assumption in proposal and design). avr32dd20 confirmed 2026-12-11 (DA1K vs. D3AA, see `docs/ideas/backup-storage.md`; archived file: note only). attiny1616 still unchecked.
- Archive the change after review.
