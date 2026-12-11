# Spec Delta

## MODIFIED Requirements

### Requirement: Settings are shown by name
For a matched build the system SHALL show every field of the build's layout with a readable label,
in groups, and with its value by meaning (for example "smooth", "off", "level 130 of 150", "45 °C")
next to the field's Anduril name. Array fields SHALL show one value per element. Values SHALL be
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
- **THEN** that field is shown with its Anduril name and its raw number, editable within its type range as in phase 1

### Requirement: Values are checked by type
The system SHALL accept an edited value only if it lies within its field's range. The range comes
from the field's meaning, possibly from a fact of the matched build such as the ramp size. A field
without meaning SHALL be checked against its type: 0–255 for `uint8_t`, −128–127 for `int8_t`,
0–65535 for `uint16_t`.

#### Scenario: Level out of range
- **WHEN** the user enters level 160 for `ramp_ceils[0]` on a build with ramp size 150
- **THEN** the field is marked invalid, states the allowed range, and writing is not possible until it is corrected

#### Scenario: Value in range
- **WHEN** the user enters level 120 for `ramp_ceils[0]`
- **THEN** the field is accepted and listed as a change

#### Scenario: Value out of type range
- **WHEN** the user enters 300 for a `uint8_t` field the page has no meaning for
- **THEN** the field is marked invalid and writing is not possible until it is corrected

### Requirement: Changes are confirmed before writing
Before writing, the system SHALL list every changed field with its label and its old and new value
by meaning, and SHALL write only after the user confirms that list. Without changes there SHALL be
nothing to write.

#### Scenario: Confirm a change
- **WHEN** the user changed `ramp_ceils[0]` from level 130 to level 120 and chooses to write
- **THEN** the page lists the ceiling change as "level 130 → level 120" together with the name `ramp_ceils[0]`, and writes only after the user confirms

#### Scenario: Confirm a packed change
- **WHEN** the user changed the aux LEDs in off mode from low red to off
- **THEN** the list shows "low, red → off" for `auxrgb_off_mode`, not the raw numbers

#### Scenario: Cancel
- **WHEN** the user cancels the confirmation
- **THEN** nothing is written and the edits stay in the editor

## ADDED Requirements

### Requirement: Choices are named by the matched build
For fields whose values name a mode of the build, the system SHALL offer a choice labelled with
the build's own mode names: strobe modes, channel modes and aux patterns and colours. Their order
and numbers SHALL come from the matched build, never from a fixed list, because they differ
between builds.

#### Scenario: Strobe order differs between builds
- **WHEN** `strobe_type` is 2 on a `fireflies-e01` light and 3 on a `hank-emisar-2ch-fet` light
- **THEN** both show "lightning storm"

#### Scenario: Mode only some builds have
- **WHEN** the matched build has a police colour strobe
- **THEN** it is offered in the strobe choice, and it is not offered on a build without it

### Requirement: Values a build does not name are kept
When a stored value has no name in the matched build, the system SHALL show it as an unnamed value
with its number, SHALL keep it unchanged unless the user picks another value, and SHALL NOT replace
it silently with a named one.

#### Scenario: Unnamed colour in a packed field
- **WHEN** `auxrgb_off_mode` holds pattern "off" with colour 15, which the build does not name
- **THEN** the pattern shows "off", the colour shows "15 (not named by this build)", and writing other changes leaves the byte as it was

### Requirement: Packed aux fields are edited as pattern and colour
Fields that pack an aux LED pattern and colour into one byte SHALL be shown and edited as two
choices, pattern and colour, and SHALL be written back as one byte.

#### Scenario: Aux off
- **WHEN** `auxrgb_off_mode` is 16
- **THEN** it shows pattern "low" and colour "red", and choosing pattern "off" writes the byte with pattern 0 and the colour kept

#### Scenario: Aux blinking voltage
- **WHEN** `auxrgb_lockout_mode` is 57
- **THEN** it shows a blinking pattern and colour "voltage"

### Requirement: Enabled channel modes are edited per mode
`channel_modes_enabled` SHALL be shown as one switch per channel mode of the matched build, named
by that mode, and SHALL be written back as the bit mask with bit *m* for mode *m*.

#### Scenario: Channel modes of a two-channel light
- **WHEN** a `hank-emisar-2ch-fet` light has `channel_modes_enabled` with bits 0 and 3 set
- **THEN** the switches for channel 1 and blend are on and the others are off

### Requirement: Levels are shown against the ramp size
Fields that hold a brightness level SHALL show it as "level N of R", R being the matched build's
ramp size. A tactical slot holding a value above the ramp size SHALL show the strobe mode it
selects, named by the build.

#### Scenario: Ceiling
- **WHEN** `ramp_ceils[0]` is 130 on a build with ramp size 150
- **THEN** it shows "level 130 of 150"

#### Scenario: Tactical slot with a strobe
- **WHEN** `tactical_levels[2]` is 152 on a build with ramp size 150
- **THEN** it shows the build's strobe mode with index 1, not a level

### Requirement: Editing works on UPDI and ISP lights
The system SHALL offer editing on the UPDI MCUs, attiny1616 and avr32dd20, and on the ISP MCUs,
attiny85 and attiny1634 over a USBasp. On ISP MCUs the settings section SHALL be marked
experimental and advise keeping the backup.

#### Scenario: UPDI light
- **WHEN** an avr32dd20 light whose flash matches a catalog hex with a layout is connected over UPDI
- **THEN** its settings can be edited and written

#### Scenario: ISP light
- **WHEN** an attiny1634 light whose flash matches a catalog hex with a layout is connected through a USBasp
- **THEN** its settings can be edited and written, and the section is marked experimental

## REMOVED Requirements

### Requirement: Editing works on UPDI lights; ISP lights are read-only
**Reason**: The USBasp EEPROM write passed its hardware check on 2026-12-11 (Emisar D4v2,
attiny1634), and this change makes the editor readable, the condition set in phase 1.
**Migration**: Replaced by "Editing works on UPDI and ISP lights".
