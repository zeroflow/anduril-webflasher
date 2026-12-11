# Tasks

## 1. Workflow: settings after a flash

- [x] 1.1 Make `checkSettings()` take `{ flash, versionString, eeprom }` and guard with a per-call token (design D2); verify the existing `tests/settings-workflow.test.ts` passes unchanged
- [x] 1.2 Add flashing stage `'settings'` to `write()`: after the fuse check read the EEPROM, then match the written image and enter `verified` with the editor; a read failure enters `verified` with `settings: { kind: 'error' }` and no recovery (design D1); verify workflow tests with the fake programmer: update r2026-09-12 → r2026-10-26 gives an editable state naming the new entry with `saved: false`; a restore of an unmatched image gives no editable state; a connection loss during the read still reports `verified`
- [x] 1.3 Allow `reviewSettings()` and `writeSettings()` in phase `verified` and return to the starting phase after a successful write; keep `settings` on `chooseAgain()` (design D3); verify a workflow test: flash, apply favourites, review, write → phase `verified` with the same target, the read-back equals the favourites, and no new backup was read

## 2. UI: settings with the flash result

- [x] 2.1 Render `settingsBlock()` in `verified`, open by default, after the result, showing only `editable` and `error` there; update the result's settings line (design D4); verify `tests/wizard-view.test.ts`: verified update shows the editor open with "no settings saved yet"; verified unmatched restore shows no editor and "reconnect to see them"
- [x] 2.2 Reveal `#settings-details` after a settings write that returns to `verified`; verify a view test of the scroll target

## 3. UI: actions above and below the table

- [x] 3.1 Extract `settingsActions()` and render it above and below `settingsTable()` with `aria-label`s; move the apply report and the confirmation above the table and hide both bars while confirming (design D5); verify settings view tests: two "apply favourites" keys, both disabled states and blocker texts match, confirmation precedes the table
- [x] 3.2 Reveal `.confirm` when the confirmation opens; verify a wizard view test and a manual check in the dev server with the fake light (review from the bottom key scrolls to the confirmation)

## 4. Docs and end-to-end check

- [x] 4.1 Update `docs/guide.md`: flash step 5 (settings can be changed right after flashing, e.g. apply favourites) and "Change a light's settings" (after a flash, action keys above the list); verify the texts match the page
- [x] 4.2 Dev server with the fake programmer: flash a matched fake light to a newer release, apply favourites from the top keys, review, write, verified, result still shown; then a hardware check on a UPDI light, recorded in `docs/ideas/eeprom-editor.md`

## Workflow follow-up

- Archive with `openspec-archive-change` after the hardware check, syncing `eeprom-editing`.
- Later: offer to carry the previous settings over to the new firmware.
