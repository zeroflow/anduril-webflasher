# Tasks

Depends on `add-settings-views` (matrices and ramp axis) being done first.

## 1. Combined layout at ingest

- [x] 1.1 Add `combineLayouts(layouts)` to `scripts/layout-lib.ts` and `combined`, `builds`, `settingsCombined` to the types in `src/lib/manifest.ts` (design D1): union of fields and facts, renumbered facts with `builds` counts, largest ramp size and counts, most common default by meaning, synthetic offsets; no `channel_modes_enabled` (more than 16 combined channel modes, see D1); verify `tests/layout-lib.test.ts` with three fixture layouts (one without channel modes, two with different strobe orders): field union, fact union with counts, `strobe_channels` count = combined strobe modes, defaults by majority, and `describe` / `rangeOf` work on the result
- [x] 1.2 Write `releases/<tag>/settings-combined.json` and `settingsCombined` in the manifest during ingest and with `--layouts-only`, deriving from the layout files without a firmware build; no file for a release without layouts; verify `tests/ingest.test.ts` and run it for `r2026-10-26` and `r2026-09-12`: only the new file and the manifest field change in the git diff; `tint_ramp_style` and police colour strobe are present with build counts below the total
- [x] 1.3 Build match ignores the combined layout and the write path refuses a layout with `combined: true` (spec "The combined layout is never written to a light"); verify a unit test for each

## 2. Portable values

- [x] 2.1 Add `portable: false` to `therm_cal_offset`, `voltage_correction`, `jump_start_level` and `aw2016_level_*` in `src/lib/semantics.ts` (design D3); verify a test that lists exactly these plus `raw` kinds as non-portable
- [x] 2.2 Add `toFavourite` and `fromFavourite` to `src/lib/settings-model.ts` (design D2); verify `tests/settings-model.test.ts` across `fireflies-e01`, `hank-emisar-2ch-fet`, `hank-emisar-d4v2` and the combined layout: lightning storm 2 on e01 → `{ key: 'lightning_storm' }` → 3 on 2ch-fet; police colour strobe → not available on e01; blend tint addressed by `{ key: 'cm_blend' }` and mapped to the right `channel_mode_args` index; level 130 of 150 round trip; unnamed aux colour and `voltage_correction` → reason; rotation with a mode the target lacks → not available as a whole
- [x] 2.3 Assert no favourite produced from the combined layout contains a combined fact number; verify by a property test over all elements of the combined layout

## 3. Storage

- [x] 3.1 Add a `FavouritesStore` interface with an IndexedDB implementation (database `anduril-webflasher-favourites`, store `sets`, record of design D4) and an in-memory one; first save requests persistent storage through the existing persistence module; verify tests with `fake-indexeddb` as the library tests do: save, load after reopen, unknown format on load is refused without losing it

## 4. Favourites section and editor

- [x] 4.1 Section "Favourite settings" below the update frame (design D5): list by label and value text, "edit", "remove all" with confirmation, empty state; works without Web Serial; verify `tests/favourites-view.test.ts` and a check in a browser without Web Serial (dev server, feature off)
- [x] 4.2 Settings view mode `favourites` over the combined layout: favourite checkbox per row and matrix cell, unmarked elements disabled with the combined default, "(on N of M builds)" for options and fields below the total, non-portable settings hidden, no write keys; save and cancel; verify view tests: marking auto lock at 10 min and saving lists "Auto lock 10 min"; cancel leaves the store unchanged; `voltage_correction` absent
- [x] 4.3 Load the combined layout of the newest release that has one; without any, the section says favourites cannot be edited yet; verify a test with a catalog without `settingsCombined`

## 5. Light editor: marks and apply

- [x] 5.1 Favourite toggle per row and matrix cell of a matched light (design D6), shown only when portable and convertible, with the reason otherwise; toggling saves at once and writes nothing to the light; verify workflow and view tests: marking an edited ceiling 120 stores level 120 of 150; unnamed aux colour shows the reason
- [x] 5.2 "apply favourites" action in the workflow: `fromFavourite` per item, set as input texts, report applied / already set / not available with reasons; existing review, confirm, write and verify unchanged; verify `tests/settings-workflow.test.ts`: lightning storm applied to a 2ch-fet fake gives `strobe_type` 3 and confirms as a change; on an e01 fake police colour strobe is reported and `strobe_type` unchanged; nothing is written before confirmation
- [x] 5.3 Dev fake: favourites flow end to end in the dev server: edit favourites without a light, connect a matched fake light, apply, review, write, verified; then connect a second fake build and apply the same set

## 6. Export and import

- [x] 6.1 `exportAll` adds `favourites.json` when a set is stored; `importZip` replaces the set for a known format, reports an unknown format, and leaves the set for files without it (design D7, spec "Export and import of the library"); verify `tests/library-transfer.test.ts`: export with and without favourites, import replaces, old export leaves the set, unknown format reported and backups still imported

## 7. Docs and hardware

- [x] 7.1 Guide section "Favourite settings" in `docs/guide.md` (by meaning, edit without a light, calibration excluded, apply is reviewed like any edit, export); verify the texts match the page
- [x] 7.2 Hardware check: favourites made without a light (ramp ceiling, aux off, a strobe mode, auto lock) applied to a UPDI light; write, verify, check on the light; record in `docs/ideas/eeprom-editor.md`. The Emisar D4v2 (USBasp) part is deferred (decided 2026-12-11), see follow-up

## Workflow follow-up

- Archive with `openspec-archive-change` after the hardware check, syncing `favourite-settings` (new), `firmware-catalog` and `backup-library`.
- Later: favourites applied to the Emisar D4v2 over USBasp (deferred from 7.2).
- Later: several named sets, sharing a set as its own file, migration of a whole EEPROM between builds using `toFavourite` / `fromFavourite`.
