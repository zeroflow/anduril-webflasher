# Proposal

## Why

Since `add-settings-semantics` the settings editor shows every field element by meaning, but still
as one row each. Settings that belong together are spread over many rows: the three ramps are nine
rows (`ramp_floors[3]`, `ramp_ceils[3]`, `ramp_stepss[3]`), a two-channel light has a row per
channel mode in three separate fields, and the strobe settings are split the same way. How floor,
ceiling and steps of a ramp relate, and where manual memory or the aux thresholds sit in it, is
not visible at all. This is phase 3 of the settings editor (exploration of 2026-12-11,
`docs/ideas/eeprom-editor.md`, "Phase 3"). It comes before favourite settings
(`add-favourite-settings`), so that change puts its favourite marks on the final layout.

## What Changes

- **Matrices for settings that share an axis.** Fields whose elements belong to the same rows are
  shown as one table: ramps × (floor, ceiling, steps), channel modes × (now, manual memory, in
  rotation, tint, manual memory tint), strobe modes × (start mode, channel, speed), aux LEDs
  (off, lockout) × (pattern, colour). Each cell has the same control, check and change marking as
  the row it replaces. Settings outside a matrix stay rows.
- **Ramp axis.** A drawing of the levels 1 to the ramp size shows each ramp from floor to ceiling,
  the levels a stepped ramp and the Simple UI ramp stop at (computed as Anduril computes them), the
  active ramp, and markers for the other settings that are a level: manual memory, jump start, aux
  low and high thresholds, tactical slots that are levels, bike flasher. It follows the edited
  values at once. Floor and ceiling can be dragged on it, and the number inputs stay the way to
  type a value and the way a keyboard user edits.
- The axis shows **levels, not brightness**. Brightness per level needs the ramp tables per
  channel and is still not attempted.
- **Not in this change:** favourite settings (`add-favourite-settings`), brightness or lumens per
  level, undo, migration. The write path (diff, confirm, backup, write, read-back) is unchanged.

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `eeprom-editing`: adds that related settings are shown as a matrix and that the ramps are drawn
  on a level axis with the other level settings as markers and floor and ceiling draggable.

## Impact

- **Semantics** (`src/lib/semantics.ts`): a declaration of the matrices (rows from field elements
  or a build fact, columns as fields), next to the field table.
- **New pure module** for the ramp axis (ramp spans, step levels, markers) with unit tests against
  the formula in `ui/anduril/ramp-mode.c` (`nearest_level`).
- **UI** (`src/ui/settings-view.ts`, `src/ui/wizard-view.ts`, `styles.css`): matrix tables, an
  inline SVG for the axis, pointer drag that sends the same edit as the inputs. Existing control
  ids stay, so focus restore keeps working. No new hues (appearance spec).
- **Workflow** (`src/workflow/machine.ts`): no new state; drags use the existing edit action.
- **Docs**: `docs/guide.md` section on editing settings.
