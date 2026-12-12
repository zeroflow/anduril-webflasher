# Tasks

## 1. Explanations switch and storage

- [x] 1.1 Create `src/ui/explain.ts` with `EXPLAIN_KEY = 'awf-explain'`, `parseExplain`, `readExplain`, `writeExplain` and `applyExplain` (sets `data-explain` on `<html>`), the same shape as `theme.ts` with "off" as the fallback (design D2, D3); verify unit tests in `tests/explain.test.ts` for stored on/off/junk/missing and for blocked storage on read and write
- [x] 1.2 Extend the inline `<head>` script of `index.html` so it also sets `data-explain` from `awf-explain`. `hardware.html` stays unchanged. Update `tests/theme.test.ts` so `index.html`'s script agrees with `applyTheme` and `applyExplain` for every stored value and survives blocked storage, and `hardware.html` still has only the theme part; verify `npm test -- theme`
- [x] 1.3 Add `mountExplainControl()`, a two-position "explanations: off / on" control in the theme control's style, mounted in the masthead next to `#theme`. Changing it writes the choice, applies it and clears every per-item override (spec "One switch opens every explanation"); verify a jsdom test that switching on sets `data-explain="on"`, stores it, clears overrides, and that the control is a labelled fieldset operable by keyboard

## 2. The `[?]` disclosure

- [x] 2.1 Add `helpKey(key, label)` and `helpText(key, content)` to `src/ui/explain.ts`. They render `<button class="help-key" aria-expanded aria-controls>` named "about <label>" and `<div class="explain" id>`, with `is-open`/`is-closed` and `aria-expanded` from a page-wide override map and the current switch (design D1, D2); verify unit tests for the markup with the switch off/on and with overrides open/closed
- [x] 2.2 Add one delegated `click` listener for `.help-key` that flips the item's override and updates its classes and `aria-expanded` in place without a re-render; verify a jsdom test that a click opens a closed item, that a click with the switch on closes only that item, and that re-rendering the markup keeps the state (spec "Open explanations survive page updates")
- [x] 2.3 Add the CSS in `src/ui/styles.css`: `.explain` hidden by default, shown under `:root[data-explain="on"]` and `.is-open`, hidden under `.is-closed`. `.help-key` is a small square key in ink and housing with the shared focus ring and no colour role (spec appearance "Explanation keys are quiet"); verify `tests/build-css.test.ts` gains checks that `.help-key` uses none of `--accent`, `--lamp-*`, `--ok-ink` or `--fault-ink`, and check both themes by eye in the dev server

## 3. Caution frame

- [x] 3.1 Add the token `--caution-line: light-dark(#8a5a00, #f2b230)` between the token markers and to the fallback block, and add a `--caution-line` vs `--housing` (and `--panel`) entry of at least 3:1 to `tests/contrast.test.ts` (design D4); verify `npm test -- contrast` passes in both themes
- [x] 3.2 Add `.notice.caution` (2px `--caution-line` frame, `.lamp.active`, the word "caution" in housing ink) and a `caution(content)` helper next to the fault notice helper. Cautions get no scroll-into-view and no alert role (spec page-text "Cautions are shown in a caution frame"); verify a view test that the helper's markup has the lamp, the word and no `role="alert"`, and that a caution rendered off-screen does not trigger the fault scroll
- [x] 3.3 Replace every `class="caution"` paragraph in `wizard-view.ts` and `settings-view.ts` (no hex in release, not flashable, empty flash, not identified, other model confirmed, experimental MCU flash, settings never saved, match by defaults, experimental settings write) with the caution frame. The `experimental` tag stays inside the frame; verify `tests/wizard-view.test.ts` and `tests/settings.test.ts` find each one in a caution frame and none in a fault frame
- [x] 3.4 Update the colour table in `docs/guide.md` ("amber: working, an update waiting to be flashed, or caution") and the colour sentence in `README.md` if it lists the meanings; verify both match the modified `appearance` requirement

## 4. Wizard text

- [x] 4.1 Connect step: shorten the visible text to placing the adapter on the pads (battery removal folded in, not a separate step), the adapter keys and "Which adapter do I need?". Move the UPDI/ISP adapter sentence, the USBasp scope and the udev rule into a `[?]`. The `experimental` tag of the USBasp stays visible; verify a `tests/wizard-view.test.ts` case that the udev rule is inside `.explain` and the instruction is not
- [x] 4.2 Flash step: "Settings are reset to the firmware's defaults." as a caution above the flash key; chip erase, why settings are not restored, and "fuses are not changed" in the step's `[?]`; verify a wizard-view test for the spec page-text scenario "Flash step"
- [x] 4.3 Go through the remaining wizard prose (identification results, failure and recovery texts, verify results, restore block, checksums) with the tier table of design D6. Move only explanations into `[?]` and leave refusals, errors and recovery steps visible; verify `npm test` passes and a test that no `.notice.fault` is a descendant of `.explain`

## 5. Settings editor

- [x] 5.1 Settings rows: header becomes `label [?] ☆` on one line. The `[?]` holds the help sentence and "firmware name: `<code>`". Drop the visible `<code>` and `.setting-help`. Fields without semantics keep their Anduril name as the visible label, with no `[?]` unless help exists (design D5); verify `tests/settings.test.ts` for the "Anduril name on request" and "Field without semantics" scenarios
- [x] 5.2 Matrices: move the caption help into a `[?]` on the caption and each `.matrix-notes` item plus the column's Anduril name into a `[?]` on its column header (row header where the field differs per row). Keep the cell tooltip; verify `tests/matrices.test.ts` for the "Column explanation" scenario and that no `.matrix-notes` list remains
- [x] 5.3 Ramp axis: keep the "levels" labelling visible and move "not brightness" and "drag a floor or ceiling" into a `[?]` next to "Ramp". Make the per-ramp text lines `.visually-hidden`; verify `tests/ramp-view.test.ts` for "Levels, not brightness" and "Ramps as text for assistive technology"
- [x] 5.4 Editor intro and issue-report aside into a `[?]` next to "Settings of this light" and next to the report link. "Change a value to write it.", "was …" and "other bits … kept" stay visible; verify a settings test for "Compact settings table" (switch off: no description, Anduril name or column list visible) and "Explanations switch on"
- [x] 5.5 Update the editor description in `docs/guide.md` (today "readable label with the firmware's own name below it") to describe the `[?]` and the explanations switch; verify the text matches the modified "Settings are shown by name"

## 6. Lower sections

- [x] 6.1 `index.html`: move the section intros of "Favourite settings", "Backups in this browser" and "All firmware in this release" into `[?]` regions in their `<h2>`, as static markup that the head script's `data-explain` already controls; verify an `index.html` test that each intro is inside `.explain` and each heading has a `.help-key`
- [x] 6.2 Favourites view: move `INTRO` into the section's `[?]`. The empty-state line and "cannot be edited yet" stay visible; verify `tests/favourites-view.test.ts`
- [x] 6.3 Overview: "This MCU has no serial number …" and the "page asks first" reason into a `[?]`; "This browser may clear these backups …" as a caution; "Use “export all” to keep a copy." and "Connect this light to restore …" stay instructions; verify `tests/overview.test.ts`
- [x] 6.4 Catalog: the ISP/USBasp sentence of the section intro goes with the intro into the `[?]`. The per-row "Needs a USBasp." stays visible; verify `tests/catalog-ui.test.ts`

## 7. Integration checks

- [x] 7.1 With the dev server and `?fake=avr32dd20&hex=hank-lume-x1&settings=unnamed`, `?fake=attiny1634&hex=hank-emisar-2ch-fet&settings=unnamed` and no fake: check in both themes that each settings row is one line with the switch off, everything opens with it on, a reload with "on" shows the section intros without a flash, and a caution and a fault look different from each other and from body text
- [x] 7.2 Keyboard-only pass: tab to a `[?]` in a heading, a table header and the switch, toggle each with Enter and Space, and check that the focus ring is visible and that the accessible name and expanded state are right (browser accessibility tree)
- [x] 7.3 `npm run build` and `npm test` pass; refresh `docs/screenshots/wizard-light.png` and `wizard-dark.png` so they show the new look

## Workflow follow-up

- Archive the change after review; the `page-text` spec is created and the `appearance` and
  `eeprom-editing` deltas are synced.

## 8. Tooltips and redundant counts

- [x] 8.1 `helpKey(key, label, tip?)` sets `title` when the plain-text tip is at most `TIP_MAX` (160) characters; settings rows, matrix captions, columns and row names, the ramp axis, the read-only table and the overview's restore reason pass their text; verify `tests/explain.test.ts` (short vs long) and a page-text test that "Ramp style" has its tooltip and no section intro has one
- [x] 8.2 Catalog: drop the visible "N entries in <release>" / "N of M entries" line; keep it as a visually hidden live region for search results; verify a page-text test
- [x] 8.3 Favourites editor: drop "(on N of M builds)" from settings, options and matrix rows, and the build count from its intro; update the `favourite-settings` spec delta and `docs/guide.md`; verify `tests/favourites-view.test.ts`

## 9. Only what is not obvious

- [x] 9.1 Drop help that repeats its label: the ramp caption, floor and ceiling columns, the per-group matrix captions; matrix headings no longer repeat their group ("Per ramp", "Per channel mode", "Per strobe mode"); rewrite the ramp axis help to say why levels are not brightness; verify `tests/page-text.test.ts` "obvious explanations get no [?]" and the ramp axis tests
- [x] 9.2 Firmware names as the label's tooltip, not in a `[?]`; settings without help get no `[?]`; verify "Anduril name on hover" and "no firmware name is shown inside an explanation"
- [x] 9.3 Aux headings "RGB aux LEDs" and "Single-colour aux LED" with the reason both exist; a channel modes explanation with 3C and 9H while on; verify the "two kinds of aux LEDs" and "channel modes explained" tests
- [x] 9.4 Check every help text against the Anduril manual and source (r2026-10-26): tactical slots 1H/2H/3H, "Turbo style", Simple UI switch, aux brightness, manual memory timer (overflow above 36 min, `ramp-mode.c` FIXME), how to set values on the light; verify "tactical slots are holds" and `npm test`
- [x] 9.5 Update the spec deltas (`eeprom-editing`, `page-text`), proposal, design D5 and the editor section of `docs/guide.md`; `openspec validate quiet-explanations` passes
- [x] 9.6 Browser check with `?fake=avr32dd20&hex=hank-lume-x1&settings=unnamed`: tooltips on labels, no `[?]` on floor and ceiling, the channel modes `[?]`
