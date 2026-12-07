# Spec Delta

## ADDED Requirements

### Requirement: Backup metadata identifies the chip
The system SHALL record in the backup metadata the chip serial number and, if set, the
chip name from `backup-library`, besides MCU, signature, model, version and the checksum
of each section.

#### Scenario: Backup of an identified chip
- **WHEN** a backup of a chip with a readable serial number completes
- **THEN** its metadata contains the serial number as hex and, if the chip is named, the name

#### Scenario: Chip not identified
- **WHEN** the serial number could not be read
- **THEN** the metadata records the serial number as unknown and the backup is otherwise complete

## MODIFIED Requirements

### Requirement: Backup is offered as downloadable files
The system SHALL offer the backup as one ZIP file the user saves locally, containing flash
as Intel HEX, EEPROM, fuses and user row in a form that can be written back with this page
or with avrdude, and the backup metadata.

#### Scenario: Backup download
- **WHEN** a backup completes
- **THEN** the user can download it as one ZIP, and its file name contains the chip name if set, otherwise the detected model number (if known), followed by the MCU and the date and time of the backup

#### Scenario: Backup of an empty device
- **WHEN** the flash backup is empty (every byte `0xFF`) and the chip has no name
- **THEN** the file name contains `empty` in place of the model number

#### Scenario: Backup integrity information
- **WHEN** a backup completes
- **THEN** the page shows a checksum of each memory section so the user can compare it with a later read

#### Scenario: Contents usable without this page
- **WHEN** the user unpacks a backup ZIP
- **THEN** it contains one Intel HEX file each for flash, EEPROM, fuses and user row and a metadata file, readable with standard tools

### Requirement: Restore from a backup
The system SHALL let the user write a previously saved flash backup back to a device of
the same MCU type, from a backup ZIP saved by this page or from a flash Intel HEX named
as this page names flash backups.

#### Scenario: Restore to the same MCU type
- **WHEN** the user selects a backup file whose MCU matches the connected device's signature
- **THEN** the flash content is written and verified as defined in `updi-flashing`

#### Scenario: Restore to a different MCU type
- **WHEN** the backup file's MCU does not match the connected device
- **THEN** the restore is refused and both MCU types are shown

#### Scenario: Restore from a backup ZIP
- **WHEN** the user selects a backup ZIP
- **THEN** the MCU is taken from its metadata, the flash file is checked against its recorded checksum before anything is written, and only the flash is written

#### Scenario: Backup ZIP with a wrong checksum
- **WHEN** the flash file in a selected backup ZIP does not match its recorded checksum
- **THEN** the restore is refused and nothing is written

#### Scenario: Restore from a flash hex
- **WHEN** the user selects a flash `.hex` whose name ends in `_<mcu>_<YYYYMMDD-HHMMSS>_flash.hex`
- **THEN** the MCU is taken from the file name as before, and a file without that pattern is refused

#### Scenario: Backup of another chip of the same type
- **WHEN** the selected backup ZIP records a serial number different from the connected chip's
- **THEN** the page names both chips (by name or serial number) and restores only after the user confirms
