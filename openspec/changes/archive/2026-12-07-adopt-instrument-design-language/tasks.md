# Tasks

## 1. Tokens and typeface

- [x] 1.1 Replace `@fontsource/atkinson-hyperlegible` with `@fontsource-variable/archivo` in `package.json`, `src/main.ts` and `src/hardware.ts`. Verify that `npm run build` succeeds and that the built `dist/` contains the Archivo font files and no request to a third-party origin.
- [x] 1.2 Rewrite the token block of `src/ui/styles.css` with the role tokens from design D2. Each token is a plain light declaration followed by `light-dark()`. Replace every colour literal outside the block with a token. Verify with a test that greps `styles.css` and finds no hex/rgb literal outside the token block.
- [x] 1.3 Add `tests/contrast.test.ts`. It parses the token block, then computes WCAG ratios for text on housing, muted on housing, label on accent, display ink on display and each lamp on bezel, in light and dark. Derive `--ok-ink` / `--fault-ink` until it passes. Verify that it fails when `--accent` is set to `#7FB2EC` in light, then restore.

## 2. Theme switch

- [x] 2.1 Add `src/ui/theme.ts` (`readTheme`, `writeTheme`, `applyTheme`, `mountThemeControl`) as in design D3. Storage errors fall back to `system`. Verify with `tests/theme.test.ts`: round trip, invalid stored value, a throwing `localStorage`, and the `colorScheme` value per option.
- [x] 2.2 Add the inline head script to `index.html` and `hardware.html`, and mount the three-way control in both mastheads. Verify that a test extracts the inline script and agrees with `applyTheme` for all three values. In headless Chrome, check that a stored `dark` renders dark on the first screenshot of both pages.
- [x] 2.3 Check the theme control with the keyboard in headless Chrome: Tab to the control, use the arrow keys to cycle through all three options, and confirm the page switches with no reload. Also confirm that "system" follows an emulated `prefers-color-scheme` change.

## 3. Instrument components

- [x] 3.1 Add `src/ui/panel.ts` with template helpers for the display panel, lamp (bezel + word) and key, as in design D1/D5. Verify with a unit test that a lamp always renders its status word and that the display renders "no device" when it gets no data.
- [x] 3.2 Move the blink readout, MCU, signature and build date in `wizard-view.ts` into the display panel. The panel is shown empty before connecting. Verify in the dev fake mode (`?fake=attiny1616&model=0631&date=2025-01-01`) that the panel shows 0631 with dots, attiny1616, the signature and the build date. With no device it shows "no device".
- [x] 3.3 Replace the ✓ stepper with a plain list of number and name, with the current step set in reverse and a failed step in a fault frame (after review: no lamps next to step names). Keep `<ol>`, `aria-current` and the hidden state text. Verify that the existing workflow and UI tests still pass, and that the screenshot shows the reversed active step and nothing glowing.
- [x] 3.4 Restyle the keys so that only the primary key uses the accent fill, destructive keys get a fault outline and the rest an ink outline. Restyle the notices as framed blocks with a lamp and a word instead of a coloured left border. Verify by grepping `styles.css` for `border-left` and `box-shadow` on indicators (none expected) and by checking the screenshots.
- [x] 3.5 Replace the pill progress bar with a square, 10-tick scale bar with an amber fill and the value printed with its unit ("47 %"). Verify in fake mode during a flash, and that `prefers-reduced-motion` turns off the fill transition.
- [x] 3.6 Remove the `→` from the update-offer copy in `wizard-view.ts`, using words instead. Make labels lowercase sentence case with no all-caps. Verify with a grep for `→` in `src/` (none expected).
- [x] 3.7 Restyle the catalog as a parameter table: a header row, the status as a word with fault statuses in the fault colour (after review: no lamps), square frame. Verify that `tests/catalog-ui.test.ts` passes and that the screenshot shows the status words.
- [x] 3.8 Apply housing, frames and typography to `hardware.html` (prose, pinout table, code blocks). Verify the screenshots of the help page in light and dark.

## 4. Integration check

- [x] 4.1 Run the headless-Chrome screenshot script over every wizard state in light and in dark: disconnected, connecting, no-device, locked, connected, backing-up, ready with other-model confirmation, flashing, verified, failed, and mobile width. Fix any illegible or clashing state. Verify by reviewing the screenshot set saved to the scratchpad, plus `npm test` and `npm run build` passing.
- [x] 4.2 Update the README screenshots and the description of the look and the theme switch. Verify that the README renders and that the images it links exist in the repo.

## Workflow follow-up

- Archive the change after review. Its `appearance` spec becomes `openspec/specs/appearance/spec.md`.
