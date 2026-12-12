# Spec Delta

## MODIFIED Requirements

### Requirement: Packed aux fields are edited as pattern and colour
Fields that pack an aux LED pattern and colour into one byte SHALL be shown and edited as two
choices, pattern and colour, and SHALL be written back as one byte. The pattern SHALL be a row of
segments, one per pattern of the matched build, and the colour a row of lamps, one per colour of
the matched build, each a single choice that can be operated by keyboard.

#### Scenario: Aux off
- **WHEN** `auxrgb_off_mode` is 16
- **THEN** it shows pattern "low" and colour "red", and choosing pattern "off" writes the byte with pattern 0 and the colour kept

#### Scenario: Aux blinking voltage
- **WHEN** `auxrgb_lockout_mode` is 57
- **THEN** it shows a blinking pattern and colour "voltage"

#### Scenario: Pattern by keyboard
- **WHEN** the pattern segment "low" has focus and the user presses the right arrow key
- **THEN** the next pattern of the build is chosen and marked as a change, as a click on it would

#### Scenario: Pattern order of an AW2016 build
- **WHEN** the matched build lists the breathing patterns before the blinking ones
- **THEN** the segments follow the build's order, and each segment writes that build's number for its pattern

### Requirement: Related settings are shown as a matrix
Settings whose elements share rows SHALL be shown as one table with a row per element and a column
per setting: ramps by floor, ceiling and steps; channel modes by current mode, manual memory mode,
rotation, tint and manual memory tint; strobe modes by start mode, channel and speed. Rows and
columns SHALL come from the matched build. The aux LEDs SHALL NOT be shown as a matrix.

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
marking as the setting element it replaces. The setting's Anduril name SHALL be the tooltip of its
column header's label (with the row as the index of an array field, e.g. `ramp_ceils[…]`) or, where
the field differs per row, of its row header, and in full the tooltip of the cell. A matrix heading
SHALL NOT repeat the name of its group (e.g. "Per ramp" in "Ramps").
Settings not covered by a matrix SHALL stay rows in their group.

#### Scenario: Invalid level in a cell
- **WHEN** the user enters level 160 in the ceiling cell of the smooth ramp on a build with ramp size 150
- **THEN** the cell is marked invalid with the allowed range and writing is not possible until it is corrected

#### Scenario: Changed cell in the confirmation
- **WHEN** the user changes the stepped ramp's steps cell from 7 to 5 and reviews the changes
- **THEN** the confirmation lists it with its label, the name `ramp_stepss[1]` and "7 → 5"

#### Scenario: Column explanation
- **WHEN** the user opens the `[?]` of the ramp matrix's "steps" column
- **THEN** it explains that steps is the speed of the smooth ramp and the number of steps of the stepped ramps, and the pointer resting on "steps" shows `ramp_stepss[…]`

#### Scenario: Two kinds of aux LEDs
- **WHEN** a build has both RGB aux LEDs and a single-colour aux LED
- **THEN** the aux group shows "RGB aux LEDs" and "Single-colour aux LED" under their own headings, and their `[?]` explains that some lights have a single-colour aux LED (for example in the button) besides the RGB ones and that it has patterns only

#### Scenario: Channel modes explained
- **WHEN** the user opens the `[?]` of the channel modes table
- **THEN** it explains what a channel mode is, that 3C while on goes to the next mode in rotation and 9H while on chooses the rotation, and what its columns mean

## ADDED Requirements

### Requirement: Aux LEDs are edited in a block per state
The aux group SHALL show the RGB aux LEDs and the single-colour aux LED each under its own heading,
with one block per state, "while off" and "in lockout", holding that state's pattern segments and,
for RGB aux LEDs, its colour lamps. Each state's label SHALL carry the Anduril name of its field as
tooltip. The blocks SHALL mark changes and keep unnamed values like any other setting.

#### Scenario: RGB aux LEDs in two blocks
- **WHEN** a build has RGB aux LEDs
- **THEN** "RGB aux LEDs" shows a "while off" and an "in lockout" block, each with its pattern segments and colour lamps, and the pointer resting on "while off" shows `auxrgb_off_mode`

#### Scenario: Single-colour aux LED
- **WHEN** a build has a single-colour aux LED
- **THEN** its blocks show pattern segments and no colour lamps, and choosing a lockout pattern changes only the lockout half of `aux1_mode`

#### Scenario: Changed aux colour in the confirmation
- **WHEN** the user changes the lockout colour from "voltage" to "blue" and reviews the changes
- **THEN** the confirmation lists it with its label and the name `auxrgb_lockout_mode`

#### Scenario: Unnamed colour as a segment
- **WHEN** `auxrgb_off_mode` holds colour 15, which the build does not name
- **THEN** the colour row shows a chosen text choice "15 (not named by this build)" next to the build's lamps

### Requirement: Aux patterns show their timing
Each pattern segment SHALL show the pattern's name and, where the firmware's timing is known, a
small sketch of it: a flat line at no, low or high brightness for off, low and high, and the
firmware's animation frames for the blinking patterns, one bar per frame at its brightness.
Patterns with no known timing SHALL show their name only.

#### Scenario: Blinking pattern
- **WHEN** the matched build has the pattern "blinking"
- **THEN** its segment shows 19 bars, one high, then low bars on frames 2, 10 and 19, and the rest empty

#### Scenario: Blinking on the single-colour aux LED
- **WHEN** the single-colour aux LED's patterns are shown
- **THEN** "blinking" and every pattern after it show the single-colour LED's own 16-frame sequence (low, high, low, then a low bar on frame 11), not the RGB animations

#### Scenario: Breathing pattern
- **WHEN** the matched build has the AW2016 pattern "breathing"
- **THEN** its segment shows the name "breathing" and no sketch

### Requirement: Colour lamps show the LED colour
Each colour of the matched build that the page knows SHALL be shown as a lamp filled with that LED
colour, disco, rainbow and voltage as gradients, with the build's name below it. A colour name the
page does not know SHALL be shown as a text choice. While the state's pattern is "off" the lamps
SHALL be dimmed and stay selectable.

#### Scenario: Colours of a build with black
- **WHEN** the matched build lists "black" before "red"
- **THEN** the lamps start with a black lamp, and choosing the red lamp writes that build's number for red

#### Scenario: Pattern off
- **WHEN** the pattern of the aux LEDs while off is "off"
- **THEN** the colour lamps of that block are dimmed, and choosing one still changes the stored colour

### Requirement: "Voltage again" is not offered
The colour "voltage again", the firmware's second copy of "voltage", SHALL NOT be offered. When it
is stored, the voltage lamp SHALL be shown as chosen and the stored value SHALL be kept until the
user chooses a colour.

#### Scenario: Stored voltage again
- **WHEN** `auxrgb_lockout_mode` holds pattern "blinking" with colour "voltage again"
- **THEN** the voltage lamp is shown as chosen, no "voltage again" choice is offered, and writing other changes leaves the byte as it was
