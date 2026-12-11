# eeprom-editing Specification

## Purpose

Lets the user see the Anduril settings stored in a light's EEPROM by name, change them and write
them back to the same firmware, with a backup before and a read-back check after every write.

## Requirements

### Requirement: Editing needs an exact build match
The system SHALL offer editing only when the flash in the session backup equals a catalog hex that
has an EEPROM layout, compared over every byte the hex defines. Bytes outside the hex are ignored. A
matching version string without matching flash SHALL NOT count as a match.

#### Scenario: Light runs a release hex
- **WHEN** the session backup's flash equals `anduril.r2026-10-26.hank-lume-x1.hex` over its defined bytes and that entry has a layout
- **THEN** the page offers editing the light's settings and names the matched entry and release

#### Scenario: Same version string, other build
- **WHEN** the light's version string is `0281.2026-10-26` but its flash differs from the r2026-10-26 hex of model 0281
- **THEN** the build counts as unknown and editing is not offered

#### Scenario: Match in a release that is not selected
- **WHEN** the flash matches a hex of an ingested release other than the release selected for updates
- **THEN** that hex's layout is used and editing is offered

#### Scenario: Matching entry has no layout
- **WHEN** the flash matches a catalog hex whose entry has no layout
- **THEN** the build counts as unknown and editing is not offered

### Requirement: Unknown builds are shown read-only
For an unknown build the system SHALL show the EEPROM read-only as raw bytes, state that the
settings cannot be edited because the firmware build is not known to the page, and offer a link
that opens a new issue in this project's GitHub repository with the build details filled in.

#### Scenario: Unknown build
- **WHEN** a light with an unknown build has been backed up
- **THEN** the page shows the EEPROM bytes read-only, offers no write, and explains why

#### Scenario: Prefilled issue
- **WHEN** the user follows the issue link of an unknown build
- **THEN** a new GitHub issue opens with the MCU, model number and version string (or "none"), the SHA-256 of the flash, and the EEPROM bytes as hex filled in, and nothing is sent before the user submits it on GitHub

#### Scenario: Locked or empty light
- **WHEN** the light is locked or its flash is empty
- **THEN** no settings and no issue link are shown

### Requirement: Settings are shown by name
For a matched build the system SHALL show every field of the build's layout with its name and the
value read from the EEPROM. Array fields SHALL show one value per element. Values SHALL be decoded
as the field's type (`uint8_t`, `int8_t` or `uint16_t` little-endian).

#### Scenario: Saved settings
- **WHEN** the EEPROM of a matched light holds the Anduril marker byte at the layout's start
- **THEN** each field shows the value stored after the marker, e.g. `ramp_ceils[0]` as 130 for byte `0x82`

#### Scenario: Settings never saved
- **WHEN** the byte at the layout's start is not the Anduril marker
- **THEN** each field shows the build's default value and the page states that the light runs on its default settings

### Requirement: Values are checked by type
The system SHALL accept an edited value only if it is a whole number within its field's type:
0–255 for `uint8_t`, −128–127 for `int8_t`, 0–65535 for `uint16_t`. It SHALL NOT check any other
range in this phase.

#### Scenario: Value out of type range
- **WHEN** the user enters 300 for a `uint8_t` field
- **THEN** the field is marked invalid and writing is not possible until it is corrected

#### Scenario: Value in range
- **WHEN** the user enters 120 for `ramp_ceils[0]`
- **THEN** the field is accepted and listed as a change

### Requirement: A backup precedes every write
The system SHALL write settings only after a backup of the connected light was read in the current
session and the settings shown were decoded from that backup. The backup SHALL be kept like any
other session backup (backup library, ZIP).

#### Scenario: Write with session backup
- **WHEN** the user writes settings of a light that was backed up in this session
- **THEN** the write proceeds and the backup from before the write remains in the library or can be saved as ZIP

#### Scenario: Light reconnected
- **WHEN** the light was disconnected and reconnected since the settings were read
- **THEN** pending edits are discarded and the editor shows the settings of the new backup

### Requirement: Changes are confirmed before writing
Before writing, the system SHALL list every changed field with its old and new value and SHALL
write only after the user confirms that list. Without changes there SHALL be nothing to write.

#### Scenario: Confirm a change
- **WHEN** the user changed `ramp_ceils[0]` from 130 to 120 and chooses to write
- **THEN** the page lists `ramp_ceils[0]: 130 → 120` and writes only after the user confirms

#### Scenario: Cancel
- **WHEN** the user cancels the confirmation
- **THEN** nothing is written and the edits stay in the editor

### Requirement: Only changed bytes are written
The system SHALL write only the EEPROM bytes of changed fields. When the marker byte was missing it
SHALL write the whole settings block with the build's defaults for unchanged fields, followed by
the marker. It SHALL NOT write flash, fuses, lock bits or the user row.

#### Scenario: Saved settings changed
- **WHEN** one `uint8_t` field changes on a light whose EEPROM holds the marker
- **THEN** only that field's byte is written

#### Scenario: First write on default settings
- **WHEN** the user writes a change on a light without the marker
- **THEN** the whole settings block is written with defaults for unchanged fields, and the marker is written

### Requirement: Writes are verified by read-back
After writing, the system SHALL read the EEPROM back and compare the whole settings block, marker
included, with the intended content. On success it SHALL show the written values as the current
settings. On a difference or a lost connection it SHALL report the failure and that the backup from
before the write holds the previous settings.

#### Scenario: Verify passes
- **WHEN** the read-back equals the intended settings block
- **THEN** the page reports the settings as written and shows them as current

#### Scenario: Verify fails
- **WHEN** the read-back differs from the intended content
- **THEN** the page names the first differing field and states that the previous settings are in the backup taken before the write

### Requirement: Editing works on UPDI lights; ISP lights are read-only
The system SHALL offer editing on the UPDI MCUs, attiny1616 and avr32dd20. On the ISP MCUs,
attiny85 and attiny1634 over a USBasp, it SHALL show the settings of a matched build read-only,
marked experimental, and state that writing settings through a USBasp has not been tested on
hardware. The USBasp EEPROM write is not confirmed on hardware, so it SHALL NOT be offered in this
phase.

#### Scenario: UPDI light
- **WHEN** an avr32dd20 light whose flash matches a catalog hex with a layout is connected over UPDI
- **THEN** its settings can be edited and written

#### Scenario: ISP light
- **WHEN** an attiny1634 light whose flash matches a catalog hex with a layout is connected through a USBasp
- **THEN** its settings are shown by name, marked experimental, with no inputs that can be written and the reason stated
