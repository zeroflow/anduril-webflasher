# Spec Delta

## ADDED Requirements

### Requirement: Related settings are shown as a matrix
Settings whose elements share rows SHALL be shown as one table with a row per element and a column
per setting: ramps by floor, ceiling and steps; channel modes by current mode, manual memory mode,
rotation, tint and manual memory tint; strobe modes by start mode, channel and speed; aux LEDs in
off and lockout by pattern and colour. Rows and columns SHALL come from the matched build.

#### Scenario: Ramp matrix
- **WHEN** a matched build has `ramp_floors`, `ramp_ceils` and `ramp_stepss` with three elements each
- **THEN** the ramp group shows one table with the rows smooth ramp, stepped ramp and Simple UI ramp and the columns floor, ceiling and steps, instead of nine rows

#### Scenario: Channel matrix of a two-channel light
- **WHEN** a `hank-emisar-2ch-fet` light is matched
- **THEN** the channel group shows a row per channel mode of that build, named by the build, with the current mode and the manual memory mode as one choice per column, rotation as a switch, and tint and manual memory tint as values

#### Scenario: Matrix column the build lacks
- **WHEN** a matched build has `channel_mode_args` but no `manual_memory_channel_args`
- **THEN** the channel matrix has no manual memory tint column and shows the other columns

#### Scenario: Strobe speed only for some rows
- **WHEN** `strobe_delays` has elements for the party and the tactical strobe only
- **THEN** the speed cells of the other strobe rows are empty and not editable

### Requirement: Matrix cells edit like rows
Each matrix cell SHALL offer the same control, range check, unnamed-value handling and change
marking as the setting element it replaces. The setting's Anduril name SHALL be given by its column
header (with the row as the index of an array field, e.g. `ramp_ceils[…]`) or, where the field
differs per row, by its row header, and in full on the cell (as its tooltip). Settings not covered
by a matrix SHALL stay rows in their group.

#### Scenario: Invalid level in a cell
- **WHEN** the user enters level 160 in the ceiling cell of the smooth ramp on a build with ramp size 150
- **THEN** the cell is marked invalid with the allowed range and writing is not possible until it is corrected

#### Scenario: Changed cell in the confirmation
- **WHEN** the user changes the stepped ramp's steps cell from 7 to 5 and reviews the changes
- **THEN** the confirmation lists it with its label, the name `ramp_stepss[1]` and "7 → 5"

### Requirement: Ramps are drawn on a level axis
The ramp group SHALL draw an axis from level 1 to the build's ramp size with a span per ramp from
its floor to its ceiling, the levels a stepped ramp or the Simple UI ramp stops at, and the ramp
the light uses now marked. It SHALL follow the edited values and mark invalid values as not drawn.

#### Scenario: Stepped ramp levels
- **WHEN** the stepped ramp has floor 20, ceiling 120 and 5 steps
- **THEN** the axis marks its stops at levels 20, 45, 70, 95 and 120

#### Scenario: Ramp with one step
- **WHEN** the stepped ramp has floor 20, ceiling 120 and 1 step
- **THEN** the axis marks one stop at level 70

#### Scenario: Smooth ramp
- **WHEN** the smooth ramp has floor 1 and ceiling 150
- **THEN** the axis shows it as one continuous span from 1 to 150 without stops

#### Scenario: Active ramp
- **WHEN** `simple_ui_active` is on
- **THEN** the Simple UI ramp is marked as the one in use, whatever `ramp_style` says

#### Scenario: Levels, not brightness
- **WHEN** the axis is shown
- **THEN** it is labelled in levels and states that it does not show brightness

### Requirement: Level settings are markers on the ramp axis
Settings that hold a level SHALL be shown as labelled markers on the ramp axis: manual memory, jump
start level, aux low and aux high thresholds, tactical slots that hold a level, and the bike
flasher level. A setting whose value is not a level (off, never, a strobe) SHALL have no marker.

#### Scenario: Manual memory
- **WHEN** `manual_memory` is 65
- **THEN** a manual memory marker is drawn at level 65

#### Scenario: Manual memory off
- **WHEN** `manual_memory` is 0
- **THEN** no manual memory marker is drawn

#### Scenario: Tactical slot with a strobe
- **WHEN** `tactical_levels[2]` selects a strobe mode
- **THEN** that slot has no marker on the axis, and slots that hold a level have one

### Requirement: Floor and ceiling can be dragged on the axis
The system SHALL let the user drag a ramp's floor and ceiling on the axis to a whole level within
the field's range. A drag SHALL change the same value as the matching number input, and the number
inputs SHALL remain the way to edit those values by keyboard.

#### Scenario: Drag a ceiling
- **WHEN** the user drags the smooth ramp's ceiling handle from level 150 to level 130
- **THEN** the ceiling cell shows 130, the row is marked changed, and the change is listed like a typed one

#### Scenario: Drag beyond the range
- **WHEN** the user drags a floor handle below level 1
- **THEN** the floor stops at level 1
