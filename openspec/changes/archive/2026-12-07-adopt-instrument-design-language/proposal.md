# Proposal

## Why

The first version of the web flasher (change `add-anduril-web-flasher`) works, but it looks like a generic generated web page: notice boxes with coloured left borders, a glowing amber stepper with ✓ marks, a pill-shaped progress bar, arrows in running text. Amber marks the active step, the progress bar, the focus ring and the blink dots all at once. The page should look and behave like a measuring instrument instead: a Braun / Dieter Rams housing, with R&S / LeCroy-style readouts and lamps. Each colour should have exactly one meaning. Users have also asked for dark mode. Adding it now, while there are few colours to move to tokens, costs much less than adding it after more UI exists.

## What Changes

- New visual language. The page is a light **housing** with one dark **display** panel. The panel holds the device readout: the model number as blink digits, MCU, signature and build date. Results are announced with **lamps** in dark bezels, the current step is set in reverse, and actions are **keys**. Square panels, rounded keys, units on every value, lowercase labels, a grotesk typeface.
- Fixed colour roles, all defined as design tokens:
  - **Accent set C, "instrument blue":** `#1D5A9E` on light, `#7FB2EC` on dark. It is used only for the primary action key and the focus ring.
  - Lamp colours: ok (green), active (amber) and fault (red), each with its own light and dark value.
  - Amber stops being the accent. It marks only "active / working" and the blink dots.
- Three-way theme switch: **system / light / dark**. The choice is stored in the browser and applied before the first paint, so the page never flashes the wrong theme. Dark mode is the "black edition": graphite housing and the same layout, with the display staying the darkest surface.
- The new language applies to both pages: `index.html` (wizard, catalog) and `hardware.html`.
- Visual patterns that are removed (the "don'ts"):
  - coloured left-border callouts;
  - glow shadows;
  - the ✓ stepper;
  - the pill progress bar;
  - `→` in text;
  - a single radius for everything;
  - tinted near-black;
  - all-caps eyebrow labels;
  - decorative motion.
- The typeface changes from Atkinson Hyperlegible to a neutral grotesk. 0/O and 1/l stay unambiguous where it matters: in the display readout and the model numbers.
- No change to workflow behaviour, firmware handling or data. The restyle changes only markup and CSS (copy that names a removed pattern, such as `→`, is edited to match).

## Capabilities

### New Capabilities
- `appearance`: how the interface presents itself. Theme selection (system/light/dark) and persistence, colour roles and their single meanings, contrast floors in both themes, and the presentation of status as lamps and of the device readout as a display.

### Modified Capabilities
- None. The behavioural capabilities (`device-backup`, `firmware-catalog`, `firmware-identification`, `updi-flashing`) keep their requirements. They are still defined by the open change `add-anduril-web-flasher` and are not yet in `openspec/specs/`.

## Impact

- **Code:**
  - `src/ui/styles.css` is rewritten around role tokens with `light-dark()`.
  - The markup in `src/ui/wizard-view.ts` and `src/ui/catalog-view.ts` changes: display panel, lamps, keys, stepper, progress.
  - `index.html` and `hardware.html` get the theme switch and an inline theme script in `<head>`.
  - `src/main.ts` and `src/hardware.ts` change their font imports.
  - There is a new small theme module.
- **Dependencies:** `@fontsource/atkinson-hyperlegible` is replaced by one self-hosted Fontsource grotesk. Nothing is loaded from third-party origins at runtime.
- **Tests:** unit tests cover theme resolution and storage. The screenshot check of every wizard state is run in both themes.
- **Ordering:** this change builds on the UI from `add-anduril-web-flasher` and can be applied while that change's hardware tasks are still open. It touches no file that those tasks change.
