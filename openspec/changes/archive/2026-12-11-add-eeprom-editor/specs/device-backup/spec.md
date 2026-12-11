# device-backup delta

## MODIFIED Requirements

### Requirement: EEPROM is not restored automatically
The system SHALL NOT write the EEPROM from a backup as part of an update, because the
Anduril configuration layout can differ between versions. The only EEPROM write the system
makes is a settings write the user starts and confirms in the settings editor
(`eeprom-editing`), on the firmware the light already runs.

#### Scenario: Update completed
- **WHEN** an update has been flashed
- **THEN** the EEPROM backup is not written back and the page states that the light's settings are reset to defaults

#### Scenario: Settings written by the user
- **WHEN** the user confirms a settings write in the editor
- **THEN** EEPROM is written as specified in `eeprom-editing`, and no flash, fuse, lock or user row byte is written
