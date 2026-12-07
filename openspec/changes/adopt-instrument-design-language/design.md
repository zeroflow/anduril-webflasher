# Design

## Context

- **Styles:** all styling is in one file, `src/ui/styles.css` (about 200 lines). It has six colour tokens in `:root` and 7 hard-coded colours outside it. The markup is built from tagged templates in `src/ui/wizard-view.ts` and `src/ui/catalog-view.ts`. `index.html` and `hardware.html` are static, and both import `styles.css` through their entry modules.
- **Amber is overloaded:** today it marks the active step, the progress fill, the focus ring and the blink dots.
- **Swatch:** the accent sets were compared on a published swatch canvas ("Anduril Web Flasher – accent colour sets"). Set C was chosen. The other values below (housing, display, lamps) come from the same canvas, where their contrast was computed.
- **Constraints carried over from `add-anduril-web-flasher`:** static GitHub Pages hosting, no runtime requests to third-party origins, Vite build.

## Goals / Non-Goals

**Goals:**
- One token layer that both themes and both pages read from. After this change, no colour literal appears outside the token block.
- A theme control that costs one small module and one inline script, with no framework.
- Visual checks of every wizard state in both themes, using the existing headless-Chrome setup.

**Non-Goals:**
- No behaviour change in the workflow, catalog or data. The `Workflow` state machine and its tests stay as they are.
- No high-contrast theme and no user-chosen accent colour. Only the three-way switch.
- No component library or CSS framework.

## Decisions

### D1: Instrument model: housing, display, lamps, keys

The page is organised as a front panel:

```
+--------------------------------------------------------------+
| housing (light / graphite)                     [sys|lt|dk]   |
|  Anduril Web Flasher                                         |
|   1 connect      +---------------------------------------+   |
|   2 back up      | display (darkest surface)             |   |
|  [3 identify ]   |  0  6  3  1        mcu    attiny1616  |   |
|   4 firmware     |  .  ...... ... .   sig    1E 94 21    |   |
|   5 flash        |                    build  2025-01-01  |   |
|   6 verify       +---------------------------------------+   |
|  [ ] = reversed  (read backup)  (( flash 0631 ))  (( )) = accent
|--------------------------------------------------------------|
|  catalog: parameter table, header row, status as words       |
+--------------------------------------------------------------+
```

- **Housing:** the flat page surface. Square panels, hairline frames. Its radius is 0.
- **Display:** one inset panel, and the only place where data is shown large. It holds the blink readout, which moves out of the "Firmware" block, plus the MCU, signature and build date. It is never hidden. Without device data it shows a neutral reading for the phase ("no device", "connecting", "locked tinyAVR", "unsupported …"), so the layout does not jump. After a verified flash, it shows the model and release date that were written, not the ones read from the backup.
- **Lamps:** small circles in a dark bezel ring. They appear only where a result is announced: next to the heading of a verified or failed flash. The first version also put a lamp on every step and catalog row, but in review, lamps next to names read as confusing, so they were removed there.
- **Steps:** they replace the ✓ stepper as a plain list of number and name. The current step is set in reverse, like the selected position of the theme switch. Done steps are in ink and pending steps are muted. A failed step gets a fault frame and fault text.
- **Catalog status:** text only. Fault statuses ("Not verified", "Unknown model") are set in the fault-text colour.
- **Keys:** buttons with a small radius (4 px). This differs from the panels on purpose: the radius marks what you can press. Only the primary key is filled with the accent. The others are outlined in ink, and destructive keys are outlined in fault red.
- **Progress:** a square-ended bar segmented like a scale (10 ticks), with an amber fill. It sits in a trough in the display colour, because amber reaches 3:1 there but not on the light housing. The percentage is printed next to it with its unit ("47 %").
- **Notices:** a full hairline frame plus a lamp and a word. The coloured left border goes.

*Alternatives:*
- Keep the stepper and only recolour it. Rejected: the ✓-in-circle stepper is one of the generated-page tells the brief names.
- Make the whole page dark. Rejected: then the display has no reason to exist, and "dark page + one bright accent" is itself a tell.

### D2: Colour roles and values

Tokens are named by role, not by hue. Each token is defined once using `light-dark(<light>, <dark>)`, and `color-scheme` on `:root` picks the side.

| token | light | dark | used for |
|---|---|---|---|
| `--housing` | `#E3E4E0` | `#26292B` | page surface |
| `--housing-ink` | `#1E2226` | `#E6E7E3` | text on housing |
| `--housing-muted` | `#4F565B` | `#A3A9AC` | secondary text |
| `--frame` | `#A9ADA6` | `#555B5E` | hairlines, panel edges |
| `--panel` | `#ECEDEA` | `#2D3133` | wizard and table surface |
| `--key-hover` | `#D4D6D1` | `#353A3D` | hover fill of plain keys |
| `--display-bg` | `#15181A` | `#0B0D0E` | display panel, progress trough, code blocks |
| `--display-ink` | `#E9ECE8` | `#E9ECE8` | display text |
| `--display-muted` | `#9AA2A6` | `#8F989C` | display labels |
| `--display-line` | `#2F3539` | `#262B2E` | inner display frame, scale ticks |
| `--accent` | `#1D5A9E` | `#7FB2EC` | primary key fill, focus ring |
| `--accent-ink` | `#FFFFFF` | `#0A1626` | label on accent |
| `--bezel` | `#16191B` | `#000000` | ring around lamps |
| `--lamp-off` | `#454B4F` | `#2E3336` | unlit lamp |
| `--lamp-ok` | `#3A9A4F` | `#4CC468` | verified / done |
| `--lamp-active` | `#E09A0B` | `#F2B230` | working, blink dots |
| `--lamp-fault` | `#E0442F` | `#F05A4B` | error, destructive outline |
| `--ok-ink` | `#22693A` | `#6FD18A` | ok text |
| `--fault-ink` | `#A8261A` | `#FF8577` | fault text |

The light lamp values and the bezel are a little lighter or darker than on the swatch canvas, so that every lamp reaches 3:1 against its bezel. The contrast test (D6) holds all pairs to the spec floors. In the dark theme a black bezel cannot reach 3:1 against the graphite housing. That is fine: the spec measures the lamp against its immediate surround, which is the bezel.

- **Black is black.** On the display and the bezel, black is a real near-zero value with a purpose, not a tinted `#111` standing in for black on the housing.
- **Lamps sit on the bezel, not on the housing.** That is how amber reaches 3:1 on the light housing.
- **Blink dots are lamp-active on the display.** That keeps them amber in both themes.
- **Text in lamp colours:** when the ok or fault colour is used as text on the housing (for example "Verified"), a darker per-theme text variant is used wherever the lamp value misses 4.5:1. These are `--ok-ink` and `--fault-ink` in the table above, checked by the contrast test (D6).

*Alternatives:*
- Accent set A, signal green. Rejected because it collides with the ok lamp.
- Set B, signal orange. Rejected because it sits next to the amber "active" lamp.
- Also considered: only `prefers-color-scheme` media queries with duplicated blocks. Rejected: `light-dark()` keeps each pair on one line and lets the manual override work by setting only `color-scheme`. All target browsers (Chromium with Web Serial) support it.

### D3: Theme switch mechanics

- **State:** `'system' | 'light' | 'dark'`, stored in `localStorage` under `awf-theme`. A new module, `src/ui/theme.ts`:
  - `readTheme()` and `writeTheme()` are wrapped in try/catch and fall back to `system`;
  - `applyTheme(t)` sets `document.documentElement.style.colorScheme` to `light dark`, `light` or `dark`. No rule needed a `data-theme` attribute, so none is set;
  - `mountThemeControl(el)` builds the control.
- **No flash:** an inline `<script>` of about 6 lines in the `<head>` of `index.html` and `hardware.html` runs before the stylesheet paints. It reads the key and sets `colorScheme`. It duplicates `applyTheme`'s logic, so it is kept tiny, and a unit test checks that the two agree for all three values.
- **Control:** a segmented radio group (`<fieldset>` with three `<input type="radio">` and visible labels "system", "light", "dark"), styled as a three-position rotary/slide selector. Native radios give keyboard use and announcement for free. It sits in the masthead, at the top right of the housing.
- **Live system changes:** CSS handles them by itself when `color-scheme: light dark` is set, so no `matchMedia` listener is needed for rendering.

*Alternatives:*
- A single toggle button that cycles through the three states. Rejected: the current state is invisible until you press it, and the user asked for a three-way switch.
- Storing the choice in a cookie. Rejected: there is no server.

### D4: Typeface

- **Typeface:** Archivo (variable, with a width axis), self-hosted via `@fontsource-variable/archivo`. It replaces Atkinson Hyperlegible on both pages.
  - It is a grotesk in the Akzidenz lineage that Braun and R&S panels use.
  - The width axis gives a condensed cut for the display digits without a second family.
- **Readout figures:** the display uses tabular figures at a larger width for the blink digits.
- **0/O and 1/l:** everything shown in the display (model numbers, signatures, build dates) is hex digits or decimal digits. There is no letter O, l or I to confuse a 0 or 1 with, so a slashed zero is not needed. Atkinson's slashed zero, which looked odd in dates and file names, goes away.
- **Labels:** lowercase sentence case. No all-caps anywhere. Units are set with a thin space before them.

*Alternatives:*
- Inter or Inter Tight. Rejected: it is the default face of most generated UIs.
- IBM Plex Sans. A credible choice, but it carries IBM's own identity.
- Keep Atkinson. Rejected: its humanist forms work against the instrument look, and the slashed zero is the visible problem.

### D5: Markup changes stay inside the views

The display panel, lamp and key are small template helpers in a new `src/ui/panel.ts`, used by `wizard-view.ts` and `catalog-view.ts`. View logic and `Workflow` stay untouched. The `→` in the update-offer line (`wizard-view.ts`) becomes words. The steps list keeps its `<ol>` semantics and `aria-current`. Only the visual changes, from ✓ circles to lamps.

### D6: Verification in both themes

- **Contrast test:** a Vitest file parses the token block of `styles.css`. It computes WCAG ratios for the declared pairs (text on housing, label on accent, lamp on bezel, muted on housing, display ink on display) in both themes, and fails below the spec floors. The contrast floors then stay enforced, not just checked once.
- **Agreement test:** checks that the inline head script and `theme.ts` agree.
- **Screenshot run:** the existing headless-Chrome script (puppeteer-core, dev fake mode) runs every wizard state twice, with `colorScheme` forced to light and then to dark. It saves the screenshots for review.
- **Literal check:** a grep step in the test confirms there are no colour literals outside the token block.

## Risks / Trade-offs

- **`light-dark()` needs a 2024+ browser.** The page already requires Chromium with Web Serial for flashing. Other browsers only get the catalog. Browsers without `light-dark()` get the light values from an `@supports not (color: light-dark(#000, #fff))` block. A plain declaration placed before the `light-dark()` one would not work as a fallback, because custom properties are not validated when parsed.
- **The build lowers `light-dark()` by default.** Vite 8 minifies CSS with Lightning CSS, and for its default browser target it rewrites `light-dark()` as a `prefers-color-scheme` switch. That ignores the root `color-scheme` and breaks the manual light and dark choices. `build.cssTarget` is therefore set to browsers with native `light-dark()`, and `tests/build-css.test.ts` builds the CSS and fails if the rewrite comes back.
- **Inline head script needs care with a Content Security Policy.** Pages has no CSP today. If one is added later, the script needs a hash.
- **Restyle conflicts with open hardware tasks of `add-anduril-web-flasher`.** Those tasks touch `updi-programmer.ts` and docs, not the views or CSS. Keep this change's commits limited to UI files.
- **Archivo's character set.** It covers Latin only, which is all the page uses.
- **Lamp colours vs. the light's own LEDs.** Real lights use their own LED colours. The page lamps are an interface convention, and the page never claims they mirror the hardware.

## Migration Plan

- Ship in a single deploy. There is no data or storage migration: a missing `awf-theme` key means "system".
- Roll back by reverting the commit. A stale `awf-theme` key is harmless to the old version.
