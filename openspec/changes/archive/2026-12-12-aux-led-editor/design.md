# Design

## Context

The aux LEDs are declared in `src/lib/semantics.ts` as two matrices, `aux-rgb` and `aux1`
(`MATRICES`). Their cells are `packed` cells, one nibble of `auxrgb_off_mode`,
`auxrgb_lockout_mode` or `aux1_mode`, and `settings-view.ts` renders each as a `<select>`
(`packedSelect`) with `data-control="hi"|"lo"`. `wizard-view.ts` `settingEdit` turns such a control
into a `{ hi }` / `{ lo }` edit, and `settings-model.ts` packs it back into the byte. The favourites
editor renders the same `settingsTable`, so whatever replaces the matrix appears there too. In a
matrix, the favourite mark of a packed byte sits in the row header (`rowMark`).

Pattern and colour names come from the build facts `auxPatterns` / `auxColours`. In the current
releases, the patterns come in four orders and lengths (4, 6 or 9 entries, AW2016 breathing before
or after blinking), and the colours with or without a leading `aux_rgb_black_e`.

The firmware fixes the timings:
- RGB aux: `aux_animations[]` in `ui/anduril/aux-leds.h`, one row per blinking pattern in enum
  order: `aux_blinking_e` 19 frames `2 1 0 0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 1`, `aux_blinking_2_e`
  16 frames `1 0 0 1 0…`, `aux_blinking_3_e` 16 frames `1 0…`.
- Single-colour aux: `indicator_led_update` in `aux-leds.c` treats every mode ≥ 3 the same and
  plays `seq[] = 0 1 2 1 0 0 0 0 0 0 1 0 0 0 0 0` (16 ticks), unless a build sets
  `USE_OLD_BLINKING_INDICATOR`.
- `aux_rgb_voltage_again_e` is commented as an extra copy of voltage, and `rgb_led_update` handles
  it in the same `else` branch.

## Goals / Non-Goals

**Goals:**
- One aux block renderer used by the light editor and the favourites editor.
- No change to how values are modelled, validated, packed or written: only the controls change.
- Pattern sketches and colour lamps that follow the matched build's names, never fixed indices.

**Non-Goals:**
- No animated preview lamp (motion, reduced-motion handling, no glow allowed).
- No sketches for AW2016 breathing: its timing lives in the AW2016 chip, not in a table.
- No change for older builds whose aux fields are raw numbers (r2025-07-07 names).
- No colour lamps for channel modes such as "aux red" in the channel matrix.

## Decisions

### D1 A matrix kind of its own, not a new setting kind

`MatrixDecl` gets a `display: 'aux'` marker (default: table). `resolveMatrices` stays as it is, so
rows, columns, cells, favourites filtering and change detection are reused. `settings-view.ts`
branches on the marker and renders `auxBlocks(m)` instead of `matrix(m)`: a heading with the
matrix's label and `[?]`, then one block per row ("while off", "in lockout"), each holding the
row's pattern cell and, if present, its colour cell.

*Alternative:* a new `FieldMeaning` kind or taking the aux fields out of `MATRICES` and rendering
them as setting rows. Rejected: the off/lockout pairing, the per-row Anduril name (`rowName`) and
the packed-cell change marks already live in the matrix path; leaving it would duplicate them.

### D2 Radios with the existing edit protocol

Each segment and each lamp is an `<input type="radio">` with the same `data-field`,
`data-element` and `data-control="hi"|"lo"` the select had, and `value` = the nibble. So
`settingEdit` and both editors' change handlers need no change. A radio group's `name` is
`${helpPrefix}-aux-${fi}-${index}-${part}`, unique per editor, so the light and favourites editors
can be on the page at once. The visible part is the `<label>` around the input. The input itself is
visually hidden but focusable, and the label shows focus with `:focus-visible` on
`:has(input:focus-visible)`. Arrow keys move through the group natively.

*Alternative:* `role="radiogroup"` on buttons with roving tabindex. Rejected: it needs its own
keyboard code, and the change handlers listen for `change` on inputs.

For `aux1_mode`, both blocks edit the same byte (`lo` = off, `hi` = lockout, see the `aux1`
declaration). Its radios use the same protocol, so only the nibble each block's cell names is
written.

### D3 Look: segments in the step style, lamps in the lamp style

- Pattern segment: a key-sized box in housing and ink. The chosen one is set in reverse (housing on
  ink), like the active step. It wraps with `flex-wrap`. Name above, sketch below.
- Sketch: an inline SVG, one rect per frame, heights 0 / 1/3 / full for brightness 0 / 1 / 2, drawn
  in `currentColor`, so it inverts with the chosen segment. off/low/high are a single line at their
  height across the width. Empty frames are a hairline, so the frame count stays readable.
- Colour lamp: the existing `.lamp` geometry (bezel ring) at a larger size, filled with the LED
  colour. The chosen lamp gets a second ring in ink outside the bezel and a bold name. Disco is a
  conic gradient of the six hues, rainbow a linear one, and voltage red → yellow → green (the order
  of `voltage_colors[]`). Black is `#000` inside the bezel.
- Pattern "off" (`offKey`): the colour row gets `opacity: .45`. The inputs stay enabled.

LED colours are CSS custom properties `--led-red` … defined once, the same in both themes. They
are LED colours, not themed roles.

### D4 One table from names to pictures

A module `src/lib/aux-look.ts` maps build fact names to what is drawn:
- `AUX_COLOURS: Record<string, { fill: string }>` for `aux_rgb_*_e`. The voltage-again name maps
  to `hidden`.
- `RGB_FRAMES: Record<string, number[]>` for off/low/high (one value) and the three blinking
  patterns.
- `AUX1_FRAMES`: off/low/high and one `blink` sequence, used for `aux_blinking*` on the
  single-colour LED.

A name that is not in the table gets no lamp or sketch: it is shown as a text segment. The table is
keyed by name, so a build with `black` first or AW2016 patterns in between still draws the right
picture for the number that build writes.

*Alternative:* carry the frames in the build facts (`auxPatterns[i].frames`). Rejected for now:
the facts come from the layout extractor, and the animations have not changed across the
releases in the catalog. A test (D6) catches drift.

### D5 Hidden "voltage again" and unnamed values

The colour row omits options whose look is `hidden`. When the stored colour is the hidden one, the
voltage lamp renders `checked`. Rendering fires no `change`, and the edit model only changes on an
edit, so the byte stays untouched. Since the voltage radio is already checked, clicking it changes
nothing either. The byte changes only when the user picks another colour, which matches the
light's behaviour, where both values look the same.
An unnamed stored nibble gets an extra checked text segment "N (not named by this build)", like
today's extra `<option>`.

### D6 Favourite marks

RGB: the mark of each byte moves from the row header to its block label, the same element as
today. `aux1_mode` is one element for both blocks, so its mark sits once, at the "Single-colour aux
LED" heading, not twice.

## Risks / Trade-offs

- [Firmware changes an animation or adds a pattern] → A test reads `aux_animations[]` and the
  aux1 `seq[]` from the vendored Anduril source, when present, and compares them with
  `aux-look.ts`. Unknown names fall back to text, so nothing breaks.
- [`USE_OLD_BLINKING_INDICATOR` builds show the fancy sketch] → No catalog build sets it today.
  Accepted; the sketch is a hint, the name is authoritative.
- [Nine segments plus eleven lamps are tall on a phone] → Both rows wrap; the block's label goes
  above them under 40rem instead of beside them.
- [Red and green lamps next to the fault and ok roles] → Only inside the aux blocks, always in a
  bezel with their names (appearance delta). The fault and ok roles never appear in these blocks.
- [Hidden radio inputs lose focus visibility] → `:has(:focus-visible)` on the label, with the page's
  focus ring. A test checks every segment and lamp is reachable by keyboard.

## Migration Plan

UI only; stored data and written bytes do not change. Rollback is a revert.
