# Spec Delta

## MODIFIED Requirements

### Requirement: Full memory read-out
The system SHALL read the complete flash, EEPROM, fuses and user row of a connected
UPDI device whose type was detected from its signature. For an ISP device (attiny85,
attiny1634) it SHALL read flash, EEPROM, fuses (low, high, extended) and lock bits; ISP
devices have no user row.

#### Scenario: Backup of an unlocked device
- **WHEN** an unlocked attiny1616 or avr32dd20 has been connected and no backup of it exists in this session
- **THEN** the backup starts without a further click (it only reads), flash, EEPROM, fuses and user row are read in full and a progress indicator shows the read progress

#### Scenario: Backup of an ISP device
- **WHEN** an unlocked attiny85 or attiny1634 has been connected through a USBasp and no backup of it exists in this session
- **THEN** the backup starts without a further click, flash, EEPROM, fuses and lock bits are read in full and a progress indicator shows the read progress

#### Scenario: Connection lost during read
- **WHEN** the serial connection drops while the backup is being read
- **THEN** the backup is reported as failed, no partial backup is offered as complete, and the user can retry

#### Scenario: USBasp unplugged during read
- **WHEN** the USBasp is unplugged or the light loses contact while the backup is being read
- **THEN** the backup is reported as failed, no partial backup is offered as complete, and the user can retry

### Requirement: Backup is offered as downloadable files
The system SHALL offer the backup as one ZIP file the user saves locally, containing flash
as Intel HEX, EEPROM, fuses and user row (UPDI) or lock bits (ISP) in a form that can be
written back with this page or with avrdude, and the backup metadata.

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

#### Scenario: Contents of an ISP backup
- **WHEN** the user unpacks the backup ZIP of an ISP light
- **THEN** it contains one Intel HEX file each for flash, EEPROM, fuses and lock bits and a metadata file, and the flash and EEPROM files are byte-identical to what `avrdude -c usbasp` reads from the same light
