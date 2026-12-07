# Spec Delta

## MODIFIED Requirements

### Requirement: Backup is offered as downloadable files
The system SHALL offer the backup as one ZIP file the user saves locally, containing flash
as Intel HEX, EEPROM, fuses and user row in a form that can be written back with this page
or with avrdude, and the backup metadata.

#### Scenario: Backup download
- **WHEN** a backup completes
- **THEN** the user can download it as one ZIP, and its file name contains the chip name if set, otherwise the detected model number (if known), followed by the MCU and the date and time of the backup

#### Scenario: Download later in the session
- **WHEN** the backup was read earlier in this session and the user has since chosen firmware, flashed, or had a flash fail
- **THEN** the "save ZIP" key still saves the session backup, and the page shows whether it has been saved as a ZIP in this session

#### Scenario: Saving is optional
- **WHEN** a backup completes and the user does not save the ZIP
- **THEN** flashing is still enabled, as defined in "Backup is required before writing"

#### Scenario: Backup of an empty device
- **WHEN** the flash backup is empty (every byte `0xFF`) and the chip has no name
- **THEN** the file name contains `empty` in place of the model number

#### Scenario: Backup integrity information
- **WHEN** a backup completes and the user opens its "checksums"
- **THEN** the page shows the SHA-256 of each memory section so the user can compare it with a later read

#### Scenario: Contents usable without this page
- **WHEN** the user unpacks a backup ZIP
- **THEN** it contains one Intel HEX file each for flash, EEPROM, fuses and user row and a metadata file, readable with standard tools
