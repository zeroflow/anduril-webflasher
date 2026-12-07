# Tasks

## 1. Workflow state

- [x] 1.1 Change `State.notice` to `{ level: 'fault' | 'info'; text: string } | null` (design D3): `notify()` and every "Refused:" site set `fault`, the different-light message sets `info`. Verify with workflow tests: restoring an attiny1616 ZIP on an avr32dd20 sets a `fault` notice naming both MCUs; reconnecting another chip of the same type sets an `info` notice.
- [x] 1.2 Picker cancelled in `connect()` (`NotFoundError` from `requestPort`) returns to `disconnected` without a notice; other port errors set a `fault` notice. Verify with a workflow test for each case using the fake programmer factory.
- [x] 1.3 Add `zipSaved` to the session state (reset by `resetSession()`) and `markZipSaved()`. Verify with a workflow test: false after backup, true after `markZipSaved()`, false again after start over and after another chip connects.
- [x] 1.4 Add `startOver()` (design D5): today's `disconnect()` plus a guard that refuses during `erasing`, `backing-up` and `flashing`; remove `disconnect()` or keep it as an alias for tests only. Verify with workflow tests: from `verified` it returns to `disconnected` with no device, backup, selection or notice and the library store still holds the chip; during `flashing` it throws "Busy".

## 2. Frame: status line, start over, faults

- [x] 2.1 Add `statusLine()` to `src/ui/panel.ts` (design D2): link lamp + word, backup-kept lamp + word (with the "not kept" reason taken from `library.error` or a missing serial), ZIP lamp + word, keys "save ZIP" and "start over" (disabled while writing). Verify with `tests/panel.test.ts`: every lamp has its word; "save ZIP" is absent before a backup; "start over" is disabled for `flashing`.
- [x] 2.2 Render the status line under the display in `WizardView` for every phase past `disconnected` (in `no-device` and `unsupported` only the link item and start over). Remove the "connected over UPDI · disconnect" line and the phase "disconnect" keys. Wire `save ZIP` to download plus `markZipSaved()`. Verify in fake mode (`?fake`) that the line stays in place across connected → backing-up → ready → flashing → verified, and with the existing wizard tests updated.
- [x] 2.3 Start-over confirmation when the session backup is neither kept nor saved (design D5), with "save ZIP" and "start over without the backup". Verify with a view test (library error set, `zipSaved` false → confirmation shown; `zipSaved` true → no confirmation) and in fake mode with storage blocked.
- [x] 2.4 Render notices by level (design D3): `.notice.fault` with lamp and status word ("refused"/"error"), `role="alert"`; `info` quiet with `role="status"`. Add the styles using existing tokens only. Verify with a template test for both levels and `tests/contrast.test.ts` (no literals, floors hold).
- [x] 2.5 Scroll rules (design D4): `revealIfHidden(el, block)`; new fault → reveal it; phase change → reveal the `data-focus` anchor of the phase body; none on first render. Verify in headless Chrome (fake mode): scroll to the restore-file picker, choose a ZIP for another MCU → the refusal ends up inside the viewport; finish a backup while scrolled to the catalog → the firmware choice is in view; with reduced motion the jump is instant.

## 3. Frame: expected path only

- [x] 3.1 Reduce the backup step content: no stored-states block, no always-visible checksums; add `checksumDetails()` (design D9) collapsed under the backup content and a link "backups of this light" to the overview row. Explanatory prose becomes `.hint`, the chip-erase notice loses its frame (design D10). Verify with wizard tests that `#library-title`, `table.states` and `.sha` outside `details.sums` are absent in `ready`, and that the four SHA-256 values are present inside the closed `details.sums`.
- [x] 3.2 Keep "Restore a saved backup" (file) and the restore/other-model confirmations in the frame. Verify with the existing restore tests and a fake-mode restore from file.

## 4. Overview

- [x] 4.1 Name as heading and fixed facts grid (design D6): line 1 name (or MCU) plus tag, line 2 `.chip-facts` grid with labels, MCU always shown; container query stacks facts below ~40 rem. Verify in headless Chrome at 1100 px with a long-named connected light above a short-named one (fact columns start at the same x, measured with `getBoundingClientRect`) and at 380 px (no horizontal page scroll), plus template tests in `tests/overview.test.ts`.
- [x] 4.2 Reverse-set marker tags (`.tag.mark`) for "connected" and "this backup"; other tags unchanged. Verify by screenshot in light and dark and a template test that both markers carry `.mark`.
- [x] 4.3 Persistence as a lamp line: ok lamp "kept until you delete them", unlit lamp "may be cleared by the browser" plus the "export all" recommendation. Verify with template tests for both states and the unsupported case.
- [x] 4.4 Overview notices by level: import refusal and storage errors as fault notices, import summary as info; bring a new fault into view. Verify with a template test and in headless Chrome importing a non-ZIP file while the overview is scrolled partly out of view.
- [x] 4.5 Connected light's body (design D7): `setConnected(chipId, { suggestedName, canRestore, current })`; open the row once per connection; name field with suggestion; `stateTable` with `restore` and `current`; "restore flash" forwarded to the workflow through a callback from `main.ts`. Verify with overview tests (row opens on connect, stays closed after the user closes it, restore disabled before the backup is read) and in fake mode: restore a stored state from the overview → the page brings the flashing progress in the frame into view and ends verified.
- [x] 4.6 Remove `librarySection` from the wizard and move its remaining pieces (stored line, error line) into the status line (2.1) or the overview body. Verify that `npm run typecheck` passes with no unused exports and that `tests/library-view.test.ts` is updated to the table and overview body.

## 5. Stored-state table

- [x] 5.1 Fingerprint mark (design D8): `fingerprint(sha256Hex)` in `panel.ts` drawing a 2×8 monochrome strip from the first 16 bits, `role="img"`, `currentColor`. Verify with a unit test: equal hashes give equal markup, hashes differing in the first 16 bits give different markup, no colour value appears in the output.
- [x] 5.2 Content cell: flash and EEPROM each as mark plus 8 hex digits; `checksumDetails()` per state for the four full SHA-256 values. Verify with a library-view test for two states that differ only in EEPROM (flash marks equal, EEPROM marks different) and in headless Chrome at 380 px that an opened checksums block does not cause horizontal page scroll.

## 6. Integration

- [x] 6.1 Screenshot set in light and dark (headless Chrome, fake mode, scratchpad): disconnected, connected, backing-up, ready (kept, ZIP not saved), refusal visible, flashing, verified, failed, start-over confirmation, overview with connected long-named light and a second light, overview narrow. Review against `appearance` (one meaning per colour, no new hues, faults read as faults, panel stays the darkest and loudest element). Verify by the reviewed set plus `npm test`, `npm run typecheck` and `npm run build` passing.
- [x] 6.2 Update `README.md` where it describes the wizard's backup library block and disconnect. Verify by reading the section against the new page.

## 7. Display: model and build once (design D11, after the hardware check)

- [x] 7.1 Version Check dots in rows of five, fixed-width digit cells, 0 as a short bar; build date as a small readout in groups below the model name. Verify with a panel test (zero bars counted, three date groups) and screenshots at 1100, 800 and 380 px in light and dark (date on one line at 1100 px, no horizontal scroll at 380 px).
- [x] 7.2 Remove the `model` row; `build` row as lamp word (latest / r… available / not in r… / flashed r…). Verify with panel and wizard-view tests.
- [x] 7.3 Firmware section without restated model and build for an identified light; "flash a different model" folded, open state kept across renders and when a different model is selected. Verify with wizard-view tests.
- [x] 7.4 Flash key names the release, "again" when up to date, the model only for a hand-chosen hex. Verify with wizard-view tests for update, up to date and a different model.

- [x] 7.5 Amber up arrow for "r… available" (spec: amber also marks an update waiting to be flashed); README colour sentence updated. Verify with a panel/wizard-view test and a screenshot in light and dark.

## Workflow follow-up

- [x] Hardware check with the DA1K (avr32dd20) and Stellar X4 (attiny1616): restore the X4's ZIP onto the DA1K (the refusal is visible and in view), save a ZIP late in the session, start over between the two lights, and restore a stored state from the overview. Passed 2026-12-07: refusal very prominent, ZIP saved late, start over and restore from the overview work. The display feedback from that check became group 7.
- [x] Mark the "styling change" follow-up in `openspec/changes/archive/2026-12-07-add-backup-overview/tasks.md` as carried by this change (archived file: note only).
- [x] Archive the change after review.
