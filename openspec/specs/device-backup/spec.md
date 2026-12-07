# device-backup Specification

## Purpose

Captures the complete memory of a connected UPDI flashlight before anything is
written, so the user can always restore the exact previous state of the light.

## Requirements

### Requirement: Full memory read-out
The system SHALL read the complete flash, EEPROM, fuses and user row of a connected
UPDI device whose type was detected from its signature.

#### Scenario: Backup of an unlocked device
- **WHEN** an unlocked attiny1616 or avr32dd20 has been connected and no backup of it exists in this session
- **THEN** the backup starts without a further click (it only reads), flash, EEPROM, fuses and user row are read in full and a progress indicator shows the read progress

#### Scenario: Connection lost during read
- **WHEN** the serial connection drops while the backup is being read
- **THEN** the backup is reported as failed, no partial backup is offered as complete, and the user can retry

### Requirement: Backup is offered as downloadable files
The system SHALL offer the backup as files the user saves locally: flash as Intel HEX
and EEPROM, fuses and user row in a form that can be written back with this page or
with avrdude.

#### Scenario: Backup download
- **WHEN** a backup completes
- **THEN** the user can download it, and the file names contain the detected model number (if known), the MCU and the date and time of the backup

#### Scenario: Backup of an empty device
- **WHEN** the flash backup is empty (every byte `0xFF`)
- **THEN** the file names contain `empty` in place of the model number

#### Scenario: Backup integrity information
- **WHEN** a backup completes
- **THEN** the page shows a checksum of each memory section so the user can compare it with a later read

### Requirement: Backup is required before writing
The system SHALL NOT enable flashing for a device until a complete backup of that
device has been read in the current session and offered for download, except through
the explicit locked-device path defined in `updi-flashing`.

#### Scenario: Flash attempted without backup
- **WHEN** a device is connected and no complete backup exists for it in this session
- **THEN** the flash action is disabled and the page explains that a backup comes first

### Requirement: Locked devices are detected
The system SHALL detect when a device is locked (memory not readable) and SHALL report
that a backup is not possible instead of producing an empty or garbage backup.

#### Scenario: Locked device
- **WHEN** the user starts a backup on a device whose lock bits prevent reading memory
- **THEN** the page states that the device is locked, that no backup can be made, and that unlocking erases flash and EEPROM

### Requirement: Restore from a backup
The system SHALL let the user write a previously saved flash backup back to a device of
the same MCU type.

#### Scenario: Restore to the same MCU type
- **WHEN** the user selects a backup file whose MCU matches the connected device's signature
- **THEN** the flash content is written and verified as defined in `updi-flashing`

#### Scenario: Restore to a different MCU type
- **WHEN** the backup file's MCU does not match the connected device
- **THEN** the restore is refused and both MCU types are shown

### Requirement: EEPROM is not restored automatically
The system SHALL NOT write the EEPROM from a backup as part of an update, because the
Anduril configuration layout can differ between versions.

#### Scenario: Update completed
- **WHEN** an update has been flashed
- **THEN** the EEPROM backup is not written back and the page states that the light's settings are reset to defaults
