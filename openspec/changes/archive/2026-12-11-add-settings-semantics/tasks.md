# Tasks

## 1. Build facts at ingest

- [x] 1.1 Extend `scripts/layout/extract.py` with the facts step (design D1): `rampSize` from the DWARF count of `pwm1_levels`; `channelModes` from `enum channel_modes_e` without `NUM_CHANNEL_MODES`; `strobeModes`, `auxPatterns`, `auxColours` from the enums containing `strobe_mode_END`, `aux_num_modes_e`, `aux_rgb_num_colors_e`, sentinels dropped; `noLayout` with a reason when `rampSize` is missing or a fact needed by a field in the layout is missing; verify by running it in the container on `fireflies-e01`, `hank-emisar-2ch-fet` and `hank-lume-x1` of `r2026-10-26`: ramp size 150 in all; e01 strobes party, tactical, lightning, candle, bike with no channel modes and no aux colours; 2ch-fet strobes with `police_color_strobe_e` as 2 and `lightning_storm_e` as 3, channel modes `CM_CH1` (0) … `CM_AUXWHT` (11)
- [x] 1.2 Add `BuildFacts`, `facts?` and `schema: 1 | 2` to `EepromLayout` in `src/lib/manifest.ts` and write schema 2 with `facts` in `scripts/layout-lib.ts` / `layout-build.ts` (design D2); verify `tests/layout-lib.test.ts` and `tests/layout-build.test.ts` with a stubbed extract output: facts are copied verbatim, and a `noLayout` for missing facts becomes a `layoutNote`
- [x] 1.3 Re-ingest `r2026-10-26` and `r2026-09-12` with `--layouts-only` (spec "Build facts cover already ingested releases"); verify with a script over the git diff that only `schema` and `facts` changed in `layouts/*.json` (fields, offsets, defaults, hex files and manifests unchanged) and that the number of entries with a layout is the same as before (89 and 59); if `r2026-09-12` loses layouts because its enums are named differently, extend the recognition in 1.1 first; record the result in `design.md`

## 2. Semantics table

- [x] 2.1 Add `src/lib/semantics.ts` with the `FieldMeaning` type, kinds `level`, `tacticalSlot`, `choice`, `buildChoice`, `auxPacked`, `channelMask`, `number`, `raw`, groups, and the portable key and label derivation for fact names (`lightning_storm_e` → `lightning_storm` → "lightning storm", `CM_BLEND` → `cm_blend` → "blend", with an override map) (design D3); verify unit tests for key and label derivation, including an unknown future name
- [x] 2.2 Fill the table for all field names in the ingested layouts, each entry with label, group, help, kind, range and per-element labels for arrays (`ramp_floors`, `ramp_ceils`, `ramp_stepss`, `tactical_levels`, `strobe_delays`, …); check each meaning against the Anduril source at `r2026-10-26` and cite the source file in a comment (not from memory; for example `voltage_correction` = 20 on the D4v2); decide the open question on `MAX_THERM_CEIL` and similar per-hardware limits here and note the decision in `design.md`; verify the coverage test of 2.3 passes
- [x] 2.3 Add the coverage test (design D6): read every `public/releases/*/layouts/*.json` and fail on a field name missing from the table, naming the field and an entry; verify it fails with a fake extra field and passes on the real layouts
- [x] 2.4 Report fields without meaning in the ingest summary, using the same lookup as 2.3 (spec "Ingest reports fields without meaning"); verify `tests/ingest.test.ts`: an extra field is listed with its entries and the entry still gets its layout; no output line when everything is covered

## 3. Settings model

- [x] 3.1 Add `src/lib/settings-model.ts` with `describe`, `toRaw`, `rangeOf`, `describeChange`, each taking the layout (and its facts) as a parameter, no module state (design D4); verify `tests/settings-model.test.ts` with the real layouts of `fireflies-e01`, `hank-emisar-2ch-fet` and `hank-emisar-d4v2`: `ramp_ceils[0]` 130 → level 130 of 150; `strobe_type` 2 on e01 and 3 on 2ch-fet → `lightning_storm`; `auxrgb_off_mode` 16 → low, red; 15 → off with colour unnamed 15; 57 → blinking, voltage; `channel_modes_enabled` with bits 0 and 3 → `cm_ch1`, `cm_blend`; `tactical_levels` 152 → strobe index 1 of the build, 0 → last used strobe
- [x] 3.2 Round trip and fallback: for every ingested layout, `toRaw(describe(values))` equals the values for the build's defaults and for a fixture with unnamed values; fields not in the table and schema 1 layouts without facts describe as raw with the type range; verify the round-trip test over all layouts passes
- [x] 3.3 Replace type-only validation with `rangeOf` (spec "Values are checked by type"), keeping `planWrite` and `verify` in `src/lib/settings.ts` unchanged; verify `tests/settings.test.ts`: level 160 invalid on ramp size 150 with the allowed range in the message, 300 invalid for a raw `u8`, existing write-plan tests unchanged and green

## 4. Workflow and ISP writes

- [x] 4.1 Machine: keep raw numbers as the edit state, add edits from controls that set one field element's raw value (select, checkbox mask, packed pattern/colour), and validate with `rangeOf`; changes and the confirmation list come from `describeChange` (design D4, spec "Changes are confirmed before writing"); verify `tests/settings-workflow.test.ts`: aux off change confirms as "low, red → off", an unnamed colour stays unchanged when another field is written
- [x] 4.2 Remove `ISP_SETTINGS_WRITE_ENABLED` and its read-only path; ISP MCUs edit like UPDI with the experimental notice (design D7, spec "Editing works on UPDI and ISP lights"); verify `tests/settings-workflow.test.ts` changed from "ISP read-only" to "attiny1634 editable and marked experimental", and `npm test` green

## 5. Editor view

- [x] 5.1 `src/ui/settings-view.ts`: groups as `<tbody>` with heading rows, label + Anduril name + help per row, value on the light by meaning (design D5, spec "Settings are shown by name"); verify `tests/wizard-view.test.ts`: groups in table order, `ramp_ceils[0]` row shows "level 130 of 150" and `ramp_ceils[0]`, a field without meaning shows its raw value
- [x] 5.2 Controls per kind: level input with "of N", selects for choices and build choices, two selects for packed aux, checkboxes for channel modes, tactical select with level input, number with unit, raw input; unnamed values as a selected extra option; keep stable ids so focus and caret restore in `wizard-view.ts` still work; verify view tests for each control kind and the unnamed option, plus a test that typing in a level input keeps focus
- [x] 5.3 Texts: replace "Values are only checked against their type" and the raw confirm list with the meaning-based ones; no new hues (appearance spec); verify view tests for the confirm list and `tests/contrast.test.ts` / `tests/build-css.test.ts` green
- [x] 5.4 Dev fake (`src/dev-fake.ts`): matched lights for a two-channel build with aux LEDs and an ISP (attiny1634) build, with saved settings including an unnamed aux colour; verify in the dev server: edit a level, a strobe, aux pattern/colour and a channel mode, confirm, write, verified
- [x] 5.5 Docs: update "Change a light's settings" in `docs/guide.md` (settings by meaning, names from the build, unnamed values kept, ISP experimental) and add a short "how meaning is derived" note to `docs/ideas/eeprom-editor.md`; verify the guide texts match the page

## 6. Hardware check

- [x] 6.1 On a matched UPDI light and on the Emisar D4v2 (attiny1634, USBasp): change one level (`ramp_ceils[0]`), one build choice (`strobe_type`) and one packed aux field through the new controls; write, verify, check on the light, reconnect and compare; record in `docs/ideas/eeprom-editor.md`

## Workflow follow-up

- Archive the change with `openspec-archive-change` after the hardware check, syncing `eeprom-editing` and `firmware-catalog`.
- Follow-up: refine the UI/UX when the programmer loses contact (e.g. the clip lifted off the light) — maintainer note from the 6.1 check.
- Next: phase 3 (portable favourite settings, interactive ramp view) on top of `settings-model.ts`; see `docs/ideas/eeprom-editor.md`.
