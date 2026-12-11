# Tasks

## 1. Matrix declaration

- [x] 1.1 Add `MATRICES` to `src/lib/semantics.ts` (design D1): ramp (rows from `ramp_floors` elements; columns floor, ceiling, steps), channels (rows from `channelModes`; columns `channel_mode` choice, `manual_memory_channel_mode` choice, `channel_modes_enabled` bit, `channel_mode_args`, `manual_memory_channel_args`), strobes (rows from `strobeModes`; columns `strobe_type` choice, `strobe_channels`, `strobe_delays`), aux (rows off, lockout; columns pattern, colour from `auxrgb_off_mode` / `auxrgb_lockout_mode`; `aux1_mode` variant); verify a unit test that resolves each matrix for `fireflies-e01`, `hank-emisar-2ch-fet` and `hank-emisar-d4v2` with the expected rows and columns, and that `strobe_delays` cells exist only for party and tactical
- [x] 1.2 Coverage test: for every ingested layout, each field element is shown exactly once, as a row or as a matrix cell; verify it fails when a matrix column is removed and passes on the real layouts

## 2. Ramp axis model

- [x] 2.1 Re-read `nearest_level` and `ramp_update_config` in `ui/anduril/ramp-mode.c` at r2026-10-26 and confirm the stop formula and the active-ramp rule of the design's Context; note the result in `design.md` if anything differs
- [x] 2.2 Add `src/lib/ramp-view.ts` with `rampAxis(layout, values)` (design D3, D5); verify `tests/ramp-view.test.ts`: floor 20, ceiling 120, 5 steps → stops 20, 45, 70, 95, 120; 1 step → 70; smooth ramp has no stops; `simple_ui_active` on → active 2 regardless of `ramp_style`; `manual_memory` 0, `aux_low_ramp_level` 255 and a tactical strobe slot give no marker; an invalid (null) ceiling omits that ramp

## 3. Matrix view

- [x] 3.1 Render matrices in `src/ui/settings-view.ts` through the existing `control()` (design D2); fields covered by a matrix are no longer rows; ids stay `setting-<field>-<element>`; choice columns as radios, bit column as checkboxes; Anduril names in headers or per cell; verify `tests/wizard-view.test.ts`: ramp group shows a 3×3 table and no `ramp_floors` rows, channel matrix of `hank-emisar-2ch-fet` has a row per channel mode, a cell with level 160 is invalid with the range, a changed cell is marked
- [x] 3.2 Confirmation and focus: a cell edit appears in the confirmation with label, `ramp_stepss[1]`, "7 → 5"; typing in a matrix cell keeps focus and caret across renders; verify view and workflow tests
- [x] 3.3 Styles in `styles.css`: matrix tables within the settings block, horizontal scroll on narrow widths, no new hues (appearance spec); verify `tests/contrast.test.ts` and `tests/build-css.test.ts` green

## 4. Ramp axis view

- [x] 4.1 Inline SVG of `rampAxis` above the ramp matrix: lanes per ramp, active ramp emphasised, stops, labelled markers, "levels, not brightness" label, text alternative (design D3); verify view tests for stops at the expected x positions, the active lane and the text alternative
- [x] 4.2 Drag floor and ceiling handles (design D4): pointer to whole level, clamp to range and to the other handle, send the same edit as the input; verify a DOM test with synthetic pointer events: dragging the smooth ceiling to 130 sets the ceiling cell to 130 and marks it changed; dragging a floor below 1 stops at 1; floor cannot pass ceiling
- [x] 4.3 Dev fake: check in the dev server with a two-channel aux build and a single-channel build: matrices, axis, drag, confirm, write, verified

## 5. Docs and hardware

- [x] 5.1 Update "Change a light's settings" in `docs/guide.md` (matrices, ramp axis, levels not brightness, drag); verify the texts match the page
- [x] 5.2 Hardware check on one matched light: change a stepped ramp's floor by dragging and its steps in the matrix, write, verify, and confirm on the light that the stepped ramp stops where the axis showed; record in `docs/ideas/eeprom-editor.md`

## Workflow follow-up

- Archive with `openspec-archive-change` after the hardware check, syncing `eeprom-editing`.
- Next: `add-favourite-settings` builds on the matrices of this change.
