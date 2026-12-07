# Tasks

## 1. Shared library store

- [x] 1.1 Add `LibraryStore` (design D1) over a `BackupLibrary` promise: implements `BackupLibrary`, adds `importZip`, `exportAll`, `subscribe(fn)` and notifies with the touched chip ids after each successful write (`'*'` after an import). Verify with unit tests on `MemoryLibrary`: each write notifies once with the right ids, a failed write does not notify, a rejected open makes every call reject with the open error.
- [x] 1.2 Move the state ZIP builder to a shared `stateZip(lib, chipId, contentId)` in `library.ts` (design D4) and use it in `Workflow.stateZip`. Verify that the existing workflow and library tests pass unchanged.
- [x] 1.3 Pass the store to the workflow in `main.ts`; the workflow subscribes and calls `refreshLibrary()` when the connected chip (or `'*'`) is touched. Verify with workflow tests: deleting the connected chip through the store empties `state.library` states while `state.backup` and flash gating stay; an import through the store lists the imported states of the connected chip.

## 2. State table

- [x] 2.1 Replace the state list in `library-view.ts` with `stateTable(states, opts)` (design D3): columns date, model, version, content (empty marker, short flash/EEPROM checksums), actions; restore only with `canRestore`; current-state marker. Verify with template tests: column headers present, rows newest first in the given order, no restore action without `canRestore`, empty marker and checksums in the content column.
- [x] 2.2 Add table styles with stacked rows below a breakpoint (`data-label` per cell). Verify in headless Chrome at 1100 px and 380 px wide that no horizontal page scroll appears (`document.documentElement.scrollWidth <= innerWidth`) and every column is readable.

## 3. Overview

- [x] 3.1 Add the `#backups` section to `index.html` and `OverviewView` (design D2), mounted from `main.ts` with the store and the `Persistence` object, also when Web Serial is missing: lights most recently seen first with name or MCU, MCU, grouped serial, state count, last seen, the connected light marked; empty-library and storage-unavailable messages. Verify with template tests for the summary lines, empty library and storage error, and in fake mode with two stored lights and no connection.
- [x] 3.2 Expandable lights with the state table (states loaded on expand), per-state download and delete, rename, "delete this light", each delete with confirmation (`PendingDelete` with `chipId`, design D4). Verify with tests on `MemoryLibrary`: cancel removes nothing, confirm removes only the chosen state or light; in fake mode that a downloaded ZIP restores through the wizard.
- [x] 3.3 Move "Export all", "Import" and the persistence line from the wizard section to the overview (design D5), remove `Workflow.exportLibrary` / `importLibrary`, and add the "all backups in this browser" link in the wizard section. Move the export/import workflow tests to the store or overview. Verify that import reports added/skipped states in the overview and that the wizard section shows no export/import any more.
- [x] 3.4 Keep views consistent (spec "Overview and connected light stay consistent"): the overview reloads on store notifications; the wizard refreshes for the connected chip. Verify in fake mode: a connect adds the light to an open overview; renaming the connected light in the overview updates the readout; deleting it in the overview empties the wizard list while flashing stays enabled.

## 4. Check and docs

- [x] 4.1 Check the overview and the table against the `appearance` spec in light and dark (headless Chrome screenshots in the scratchpad: overview collapsed and expanded, confirm dialog, narrow width) and run `tests/contrast.test.ts`.
- [x] 4.2 Update `README.md` (overview, actions without a connection, export/import location). Verify that the README renders and links resolve.
- [x] 4.3 Run `npm test`, `npm run typecheck`, `npm run build`, and a fake-mode walkthrough: no light connected (overview lists stored lights), browser without Web Serial (overview still works, e.g. `navigator.serial` removed via a CDP script), connect, delete and rename across views, export, clear site data, import. Verify all steps behave as in the spec.

## Workflow follow-up

- [x] Hardware check: connect a light with the overview open and confirm the overview updates; restore a ZIP downloaded from the overview. Passed 2026-12-07 (DA1K and Stellar X4), see `docs/ideas/backup-storage.md`.
- [x] Then the styling change (fingerprint marks, name as heading, persistence status line, collapsed checksums). Carried by `rework-page-hierarchy` (archived 2026-12-07). Also from the hardware check:
  - the "connected" tag in the overview needs its own look;
  - with a long name plus the tag, the MCU/serial/states/last seen line wraps under the name while other rows keep it on one line: give the summary a fixed layout so rows align;
  - a refusal (e.g. restoring an attiny1616 ZIP onto an avr32dd20) is easy to miss: the notice is as grey as any other and the page does not scroll to it. Refusals and errors should read as errors (fault colour per `appearance`) and be brought into view.
- Archive the change after review.
