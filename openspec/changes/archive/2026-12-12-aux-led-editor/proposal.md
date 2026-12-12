# Proposal

## Why

The aux LEDs are the most visual setting a light has, yet the editor shows them as two dropdowns
per row in a matrix ("pattern", "colour"). Their state can only be read by opening a list, and
nothing shows what a pattern looks like. Kotarak's aux menu shows that a picture of the choice
reads much faster: every pattern visible at once with a small sketch of its timing, every colour
as a coloured dot. Our page already draws LEDs, the lamps in their bezel, so the aux editor can be
drawn in the page's own language instead of being copied.

## What Changes

- Take the aux LED settings out of the matrix: "RGB aux LEDs" and "Single-colour aux LED" get a
  block per state ("while off", "in lockout") instead of a table.
- Show the pattern as a row of segments, one per pattern of the matched build, built from native
  radio buttons. The chosen segment is set in reverse (housing on ink), like the active step. The
  row wraps when a build has many patterns (up to nine).
- Draw a small timing sketch in each pattern segment: a flat line at its height for off, low and
  high, and the firmware's animation frames for the blinking patterns. Patterns without a known
  animation (AW2016 breathing, names the page does not know) show their name only.
- Show the RGB colour as a row of lamps, each in its bezel and filled with the LED's colour, its
  name below. The chosen lamp is marked by a ring and a bold name, not by colour. Disco, rainbow
  and voltage are drawn as gradients. A colour name the page does not know is shown as text only.
- When the pattern is "off", dim the colour lamps; they stay selectable.
- Do not offer the colour "voltage (again)", the firmware's second copy of "voltage". A stored
  "voltage again" is shown as "voltage" and kept as it is until the user picks a colour.
- The single-colour aux LED gets the same pattern segments, without colour lamps.
- Allow colours that depict the light's own LED colours in the aux editor, as an explicit
  exception to the fixed colour roles. They carry no status meaning.
- Order, values and names stay those of the matched build; unnamed stored values keep their
  "N (not named by this build)" choice.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `appearance`: the fixed colour roles gain an exception for LED colours depicted in the aux
  editor.
- `eeprom-editing`: packed aux fields are edited with pattern segments (with timing sketches) and
  colour lamps in a block per state instead of a matrix; "voltage again" is not offered; the aux
  LEDs leave the matrix requirement.

## Impact

- `src/ui/settings-view.ts`: a new aux block renderer instead of the matrix path for the aux
  matrices; packed-field change handling must accept radio inputs.
- `src/lib/semantics.ts`: the `aux-rgb` and `aux1` matrices become aux blocks; a table of LED
  colours and pattern animations keyed by build fact names.
- `src/ui/styles.css`: segment row, pattern sketch and colour lamp styles in both themes.
- Tests: `tests/settings*.test.ts`, `tests/matrices.test.ts`, `tests/semantics.test.ts`.
- The embeddable widget does not render the settings editor and is not affected.
- Older builds whose aux fields are raw numbers (r2025-07-07 names) are unchanged.
