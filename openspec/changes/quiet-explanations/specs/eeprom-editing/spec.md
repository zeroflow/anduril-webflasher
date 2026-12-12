# Spec Delta

## MODIFIED Requirements

### Requirement: Settings are shown by name
For a matched build the system SHALL show every field of the build's layout with a readable label,
in groups, and with its value by meaning (for example "smooth", "off", "level 130 of 150", "45 °C").
The field's Anduril name SHALL be given in the setting's `[?]` explanation, not next to its value.
Array fields SHALL show one value per element. Values SHALL be
decoded as the field's type (`uint8_t`, `int8_t` or `uint16_t` little-endian) before their meaning
is applied.

#### Scenario: Saved settings
- **WHEN** the EEPROM of a matched light holds the Anduril marker byte at the layout's start
- **THEN** each field shows the value stored after the marker, e.g. `ramp_ceils[0]` with byte `0x82` as "level 130 of 150" in the ramp group

#### Scenario: Settings never saved
- **WHEN** the byte at the layout's start is not the Anduril marker
- **THEN** each field shows the build's default value and the page states that the light runs on its default settings

#### Scenario: Field without semantics
- **WHEN** the layout of a matched build contains a field for which the page has no meaning
- **THEN** that field is shown with its Anduril name as its visible label and its raw number, editable within its type range as in phase 1

#### Scenario: Anduril name on request
- **WHEN** the user opens the `[?]` of "Ramp style"
- **THEN** the explanation states what the setting does and gives its Anduril name `ramp_style`, and with the `[?]` closed the row shows only the label, the `[?]`, the favourite mark and the values

### Requirement: Matrix cells edit like rows
Each matrix cell SHALL offer the same control, range check, unnamed-value handling and change
marking as the setting element it replaces. The setting's Anduril name SHALL be given in the `[?]`
of its column header (with the row as the index of an array field, e.g. `ramp_ceils[…]`) or, where
the field differs per row, in the `[?]` of its row header, and in full on the cell (as its tooltip).
Settings not covered by a matrix SHALL stay rows in their group.

#### Scenario: Invalid level in a cell
- **WHEN** the user enters level 160 in the ceiling cell of the smooth ramp on a build with ramp size 150
- **THEN** the cell is marked invalid with the allowed range and writing is not possible until it is corrected

#### Scenario: Changed cell in the confirmation
- **WHEN** the user changes the stepped ramp's steps cell from 7 to 5 and reviews the changes
- **THEN** the confirmation lists it with its label, the name `ramp_stepss[1]` and "7 → 5"

#### Scenario: Column explanation
- **WHEN** the user opens the `[?]` of the ramp matrix's "steps" column
- **THEN** it explains that steps is the speed of the smooth ramp and the number of steps of the stepped ramps, and names `ramp_stepss[…]`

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
- **THEN** it is labelled in levels, and its `[?]` states that it does not show brightness and that floor and ceiling can be dragged

#### Scenario: Ramps as text for assistive technology
- **WHEN** the axis is shown
- **THEN** each ramp's range and stops are available as text to assistive technology, and that text is not shown visually next to the axis

## ADDED Requirements

### Requirement: Setting help is behind its `[?]`
Each setting row, matrix and matrix column that has a description SHALL show it only in its `[?]` explanation. The editor's own introduction (how settings are shown and checked) SHALL be in a `[?]` next to "Settings of this light". Status lines of the editor ("Change a value to write it.", the previous value of a changed cell, kept bits) SHALL stay visible.

#### Scenario: Compact settings table
- **WHEN** the settings editor is open, the explanations switch is off and no `[?]` has been opened
- **THEN** no setting description, Anduril name or column definition list is shown, and each single-value row is one line tall

#### Scenario: Explanations switch on
- **WHEN** the explanations switch is on and the settings editor is open
- **THEN** every setting's description and Anduril name is shown below its label
