# Tasks

## 1. Names to pictures

- [x] 1.1 Create `src/lib/aux-look.ts` with `AUX_COLOURS` (fill per `aux_rgb_*_e` name, disco/rainbow/voltage as gradients, `aux_rgb_voltage_again_e` as `hidden`), `RGB_FRAMES` (off/low/high and the three `aux_animations[]` rows) and `AUX1_FRAMES` (off/low/high and the single-colour `seq[]` for every `aux_blinking*` name) (design D4); verify unit tests in `tests/aux-look.test.ts` that unknown names return nothing, blinking has 19 frames with 2 at frame 1 and 1 at frames 2, 10, 19, and the aux1 blink is `0 1 2 1 0 0 0 0 0 0 1 0 0 0 0 0`
- [x] 1.2 Add a drift test that, when `../anduril/ui/anduril/aux-leds.h` and `aux-leds.c` exist, parses `aux_animations[]`, the colour enum and the aux1 `seq[]` and compares them with `aux-look.ts`, and is skipped otherwise; verify it passes against the local Anduril checkout
- [x] 1.3 Add a test over every `settings-combined.json` in `public/releases` that every `auxPatterns` and `auxColours` name is either in `aux-look.ts` or an AW2016 breathing pattern; verify it passes and lists the offending name on failure

## 2. Aux blocks in the editor

- [x] 2.1 Add `display: 'aux'` to `MatrixDecl` and set it on `aux-rgb` and `aux1` in `semantics.ts`; `resolveMatrices` carries it through (design D1); verify `tests/matrices.test.ts` still resolves both with the same rows and columns and exposes the marker
- [x] 2.2 In `settings-view.ts`, render matrices marked `aux` with a new `auxBlocks()`: heading with label and `[?]`, one block per row with the row label (tooltip = `rowName`), the pattern segments and the colour lamps as radios using the existing `data-field`/`data-element`/`data-control` protocol and a per-editor group name (design D2); verify a `tests/wizard-view.test.ts` case that no `<select>` is rendered for `auxrgb_off_mode`, the checked radios match "low" and "voltage", and changing a radio produces the same `{ hi }`/`{ lo }` edit the select did
- [x] 2.3 Keep the cell status: the changed mark and the "was …" note per block, and the unnamed value as an extra checked text choice "N (not named by this build)" (spec "Unnamed colour as a segment"); port the existing aux cases at `tests/wizard-view.test.ts:534` and `:554` to the radios and verify they pass with the same confirmation line
- [x] 2.4 Omit `hidden` colours; when the stored colour is hidden, check the voltage lamp without changing the edit model (design D5); verify a test with `auxrgb_lockout_mode` = blinking + voltage again: no "voltage again" choice, voltage checked, and the confirmation is empty after an unrelated edit
- [x] 2.5 Single-colour aux: segments only, sketches from `AUX1_FRAMES`, each block writes only its own nibble of `aux1_mode`; verify a test that choosing a lockout pattern leaves the off nibble unchanged
- [x] 2.6 Favourite marks: RGB marks on the block labels, the `aux1_mode` mark once at its heading (design D6); verify `tests/favourites-view.test.ts` finds one mark per aux element in both the light and the favourites editor, and unmarked elements' radios are disabled in the favourites editor
- [x] 2.7 Update `tests/page-text.test.ts` for the "Two kinds of aux LEDs" scenario (headings and `[?]` text unchanged) and verify `npm test` passes

## 3. Look

- [x] 3.1 Add `--led-*` colour properties and the segment, sketch and colour lamp styles to `src/ui/styles.css`: chosen segment in reverse, sketch in `currentColor`, colour lamp in the `.lamp` bezel with an ink ring and bold name when chosen, dimmed colour row when the pattern is off, label above the rows under 40rem, focus ring through `:has(:focus-visible)` (design D3); verify `tests/build-css.test.ts` checks that the aux styles use none of `--accent`, `--lamp-ok`, `--lamp-active` or `--lamp-fault`, and that `--led-*` is used only by aux selectors
- [x] 3.2 Add the bezel against housing to `tests/contrast.test.ts` for both themes (at least 3:1, so a black lamp stays visible) (spec appearance "Black lamp stays visible"); verify `npm test -- contrast`
- [x] 3.3 Check both themes, a 9-pattern AW2016 build, a build with `black` and keyboard-only operation by eye in the dev server (`src/dev-fake.ts`), including the favourites editor; verify by screenshots attached to the change's PR

## 4. Documentation

- [x] 4.1 Update `docs/guide.md` (lines 103-105 and 138-142: aux LEDs as pattern segments with timing sketches and colour lamps, "voltage again" not offered) and the colour table at line 317 (LED colours in the aux editor are content, not a meaning); verify both match the delta specs

## Workflow follow-up

- Sync the delta specs and archive the change once the PR is merged.
