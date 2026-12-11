## MODIFIED Requirements

### Requirement: Editing needs an exact build match
The system SHALL offer editing only when the flash in the session backup equals a catalog hex that
has an EEPROM layout, compared over every byte the hex defines. Bytes outside the hex are ignored. A
matching version string without matching flash SHALL NOT count as a match. After a verified flash
write, the written image SHALL be matched instead of the backup's flash.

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

#### Scenario: Just flashed
- **WHEN** a light that ran r2026-09-12 was flashed with the r2026-10-26 hex of its model and the write was verified
- **THEN** the editor names the r2026-10-26 entry and uses its layout, not the build of the backup

### Requirement: A backup precedes every write
The system SHALL write settings only after a backup of the connected light was read in the current
session and the settings shown were decoded from that backup or, after a verified flash write in
this session, from the EEPROM read after that write. The backup SHALL be kept like any other session
backup (backup library, ZIP).

#### Scenario: Write with session backup
- **WHEN** the user writes settings of a light that was backed up in this session
- **THEN** the write proceeds and the backup from before the write remains in the library or can be saved as ZIP

#### Scenario: Write after a flash
- **WHEN** the user writes settings right after flashing a light that was backed up before the flash
- **THEN** the write proceeds without a new backup, and the backup from before the flash holds the settings the light had before both writes

#### Scenario: Light reconnected
- **WHEN** the light was disconnected and reconnected since the settings were read
- **THEN** pending edits are discarded and the editor shows the settings of the new backup

## ADDED Requirements

### Requirement: Settings can be edited after a verified flash
After a verified flash write, the system SHALL read the light's EEPROM and, when the written image is
a matched build, offer the settings editor with the flash result, without a reconnect. Review,
confirmation, write and read-back SHALL follow the existing settings write.

#### Scenario: Flash, then apply favourites
- **WHEN** the user flashes a new release onto a light, the flash is verified, and the user applies favourites, reviews and confirms the changes
- **THEN** the favourites are written to the light and read back, without reconnecting the light

#### Scenario: Erased settings after a flash
- **WHEN** the EEPROM read after the flash does not hold the Anduril marker
- **THEN** the editor shows the defaults of the new firmware and states that no settings are saved yet

#### Scenario: Written image not matched
- **WHEN** the verified write was a restore whose image matches no catalog hex with a layout
- **THEN** no editor is shown with the result, and the result states that the settings are reset and can be seen after reconnecting

#### Scenario: EEPROM read fails after the flash
- **WHEN** the connection is lost while the EEPROM is read after a verified flash
- **THEN** the flash is still reported as verified and the page states that the settings could not be read and are shown after reconnecting

### Requirement: The flash result stays after a settings write
A settings write after a verified flash SHALL keep the flash result shown, with the light's
firmware as flashed, and SHALL report the settings write with it.

#### Scenario: Settings written after a flash
- **WHEN** the settings written after a verified flash are read back and match
- **THEN** the page still shows the flash as done and verified, and also reports the settings as written and verified

### Requirement: Editor actions are offered above and below the settings
The editor of a matched light SHALL offer its actions — review changes, apply favourites and undo
edits — both above and below the settings table, with the same state in both places. The apply
report and the confirmation SHALL be shown above the table, and the confirmation SHALL be brought
into view when opened.

#### Scenario: Apply from the top
- **WHEN** the user chooses "apply favourites" above the settings table
- **THEN** the apply report and the review key are shown above the table, without scrolling to its end

#### Scenario: Review from the bottom
- **WHEN** the user chooses "review changes" below the settings table
- **THEN** the confirmation is shown above the table and scrolled into view, and neither action bar is shown while it is open

#### Scenario: Disabled in both places
- **WHEN** an edited value is invalid
- **THEN** the review key is disabled above and below the table, each with the reason
