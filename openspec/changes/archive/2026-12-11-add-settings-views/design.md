# Design

## Context

See proposal.md for the why and `docs/ideas/eeprom-editor.md` ("Phase 3") for the exploration.
Current state:

- `src/ui/settings-view.ts` renders a `<tbody>` per group with one row per field element
  (`describe(layout, current)` from `src/lib/settings-model.ts`). Each row has the label, the
  Anduril name, the value on the light by meaning and one control from `control(st, row)`. Control
  ids are `setting-<field>-<element>` and `wizard-view.ts` uses them to restore focus and caret
  after a render.
- The workflow keeps raw numbers as text inputs per field element (`SettingsState.inputs`) and
  validates them with `validate` / `rangeOf`. Every control sends the same edit action with
  `data-field` and `data-element`.
- Array elements are labelled from the semantics table: `ramp_*[0..2]` smooth, stepped, Simple UI;
  `strobe_delays` party, tactical; `channel_mode_args`, `manual_memory_channel_args` and
  `strobe_channels` take their elements from a build fact (`elementsFrom`).
- In the r2026-09-12 layouts, `ramp_floors`, `ramp_ceils`, `ramp_stepss` have 3 elements in all 59
  builds; `channel_mode_args` 5, 12 or 15; `strobe_channels` 5 or 6; `strobe_delays` 2.
- Anduril (`ui/anduril/ramp-mode.c`, `nearest_level`, `ramp_update_config`, checked at r2026-09-12):
  the ramp in use is `simple_ui_active ? 2 : ramp_style`. For stepped and Simple UI ramps with
  `n = ramp_stepss[1 + simple_ui_active]` steps, step `i` is
  `floor + i * (ceil - floor) / (n - 1)` in integer arithmetic for `i = 0 .. n-1`; with `n == 1`
  the single step is `(floor + ceil) >> 1`. `ramp_stepss[0]` is the smooth ramp's speed, not a
  step count.
- Re-read at r2026-10-26 (task 2.1): `nearest_level` and `ramp_update_config` are unchanged since
  r2026-09-12 and the formula and active-ramp rule hold, with one refinement: the step rounding (and
  the one-step midpoint) only applies when `cfg.ramp_style` is set (`if (! cfg.ramp_style) return
  target;` after clamping). So the Simple UI ramp has stops only when `ramp_style` is stepped; with
  a smooth ramp style it is a continuous span from its floor to its ceiling. The stepped ramp
  (index 1) always has its stops. `rampAxis` follows this.

## Goals / Non-Goals

**Goals:**
- Fewer, denser views for settings that belong together, without a second edit state: matrix cells
  and the axis read and write the same raw inputs as today's rows.
- The ramp axis computes stops exactly as the firmware does, tested against the formula above.
- Declarative: which fields form a matrix lives next to the semantics table, not in view code per
  group.

**Non-Goals:**
- Brightness, lumens or a curve per level (needs ramp tables per channel).
- Colour swatches for aux colours: the appearance spec allows no further hues. Colours stay names.
- Dragging anything other than floor and ceiling (steps, markers). Markers are read-only on the
  axis; their values are edited in their rows.
- Changing the confirm, write or verify path.

## Decisions

### D1 Matrices are declared in the semantics module
A `MATRICES` list next to `SEMANTICS`, each entry `{ group, label, rows, columns }`:

- `rows`: either `{ elementsOf: '<field>' }` (the element labels of an array field, e.g.
  `ramp_floors`) or `{ fact: 'channelModes' | 'strobeModes' }` (one row per fact entry), or a fixed
  list for aux (`off`, `lockout`).
- `columns`: `{ field, cell }`, where `cell` is `element` (the row's element of an array field),
  `choice` (a scalar field whose value names a row: a radio per row, e.g. `channel_mode`,
  `manual_memory_channel_mode`, `strobe_type`), `bit` (one bit of a mask per row:
  `channel_modes_enabled`), or `packed-hi` / `packed-lo` for the aux rows, each mapping to one
  existing scalar field (`auxrgb_off_mode`, `auxrgb_lockout_mode`).

A matrix is shown when the build has at least one of its columns; a column whose field the build
lacks is left out; a cell whose element does not exist (e.g. `strobe_delays` for a lightning row)
is empty. Every field element is covered by at most one cell; elements not covered stay rows. A
unit test walks all ingested layouts and asserts that each field element appears exactly once,
either as a row or as a matrix cell.

The channel matrix maps a row to the element index by the fact's `value` (as `elementsFrom` does
today); the strobe matrix likewise. `aux1_mode` (single-colour aux, off and lockout packed) gets the
aux matrix shape with one column.

*Alternative:* hand-written view code per group. Rejected: four groups now, and the favourites
editor (`add-favourite-settings`) needs the same layout on a different layout object.

### D2 Cells reuse the row controls
`control(st, row)` stays the single place that turns a setting element into a control. A matrix cell
calls it with the same `Row` it would have had, so ids, validation, unnamed options and change
marking are identical. For `choice` and `bit` columns the cell is a radio input or checkbox carrying
`data-field`, `data-element` and the row's value, sent through the existing `set` / `bit` controls.
The Anduril name is shown once per column, not per cell (revised 2026-12-11 after a look at the
page: per-cell names made the channel matrix about 1000 px wide, so it scrolled inside the 780 px
frame). The header shows the scalar field (`channel_mode`) or the array field with the row as its
index (`channel_mode_args[…]`), and may wrap after its underscores. Where the field differs per row
(the packed aux cells), the row header names it (`auxrgb_off_mode`). Each cell carries its full
name (`channel_mode_args[3]`) as a `title`, and the confirmation lists full names as before, so the
row and the column header still give the name the confirmation shows.
*Alternative:* widen the page (`.wrap` from 70rem to about 85rem). Rejected: it changes every
section of the page for one table and still scrolls on laptop widths.

### D3 Ramp axis as a pure model plus an SVG
A new module `src/lib/ramp-view.ts` with `rampAxis(layout, values)` returning:
`{ rampSize, active: 0 | 1 | 2, ramps: [{ index, label, floor, ceil, stops: number[] | null }],
markers: [{ field, index, label, level }] }`. `stops` is null for the smooth ramp. An element whose
edited value is invalid is passed as null and its ramp or marker is omitted.

The view renders it as an inline SVG inside the ramp group, above the ramp matrix: one horizontal
lane per ramp, the active lane emphasised with the existing text/border roles, stops as ticks,
markers as labelled ticks on a shared lane. The SVG has a text alternative listing the same facts.

*Alternative:* a `<canvas>`. Rejected: SVG is in the DOM, testable in the view tests, inherits the
theme's colour roles through CSS, and needs no redraw loop.

### D4 Drag edits through the existing edit action
Floor and ceiling handles carry `data-field` / `data-element` like the inputs. Pointer events on
the SVG convert x to the nearest whole level, clamp it to the field's range (`rangeOf`) and to the
other handle of the same ramp (floor ≤ ceiling), and send the same edit as typing that number. The
workflow and its state do not change. Handles are not focusable; keyboard and screen reader users
edit the matrix cells, which are next to the axis.

### D5 Markers
| Marker | Field | Drawn when |
|---|---|---|
| manual memory | `manual_memory` | value ≠ 0 |
| jump start | `jump_start_level` | value ≠ 0 |
| aux low / aux high | `aux_low_ramp_level`, `aux_high_ramp_level` | value ≠ 255 ("never"); drawn as "above N" |
| tactical 1–3 | `tactical_levels[i]` | value is a level (1 .. ramp size) |
| bike flasher | `bike_flasher_brightness` | always |

The rule is the field's semantics: a marker is drawn when `valueOf` gives `kind: 'level'`, so
specials and strobes are excluded without a list of exceptions.

## Risks / Trade-offs

- [Formula drift in a later Anduril release] → the stop formula is checked at r2026-09-12 only;
  task 2.1 re-reads `nearest_level` at r2026-10-26 and cites it in the code.
- [Matrix hides the per-element help text] → the matrix has a caption with one sentence of help;
  the help of each column and per-element help where it differs (today only `ramp_stepss[0]`, the
  speed) are notes under the matrix, which keeps the column headers narrow.
- [Narrow screens] → the channel matrix has up to 15 rows and 5 columns; with the compact headers
  it fits the frame at desktop width, below that the table scrolls horizontally inside its block,
  and the axis scales to the block width.
- [Drag on touch devices] → pointer events cover touch; the cells stay the precise way to edit.

## Open Questions

- Whether the floor and ceiling of the Simple UI ramp should be draggable while Simple UI is off.
  The default is yes (all three ramps editable, as in the matrix); revisit after a hands-on look.
