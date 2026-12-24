# device-backup Specification

## Purpose

Captures the complete memory of a connected UPDI flashlight before anything is
written, so the user can always restore the exact previous state of the light.

## Requirements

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

### Requirement: A write asks first while the only backup is unsaved
When the session backup is neither kept in this browser nor saved as a ZIP, the page SHALL ask before a flash write, a restore of anything but the session backup, or a settings write. The question SHALL say that the backup exists only in this page and will be lost if the write fails, and SHALL offer "save ZIP", going ahead without saving, and cancel. Nothing SHALL be written before the user goes ahead.

#### Scenario: Flash a light whose backup could not be stored
- **WHEN** an attiny85 light has been backed up, storing the backup in this browser failed, the ZIP was not saved, and the user presses "flash"
- **THEN** the page asks first, writes nothing, and offers "save ZIP", "flash without saving" and "cancel"

#### Scenario: User saves the ZIP
- **WHEN** the question is open and the user presses "save ZIP"
- **THEN** the ZIP is downloaded, the question closes, nothing is written, and the next "flash" writes without asking

#### Scenario: User goes ahead
- **WHEN** the question is open and the user presses "flash without saving"
- **THEN** the flash write starts as before

#### Scenario: User cancels
- **WHEN** the question is open and the user presses "cancel"
- **THEN** the question closes and nothing is written

#### Scenario: Backup kept in the browser
- **WHEN** the session backup is kept in this browser and the user presses "flash"
- **THEN** the flash starts without the question

#### Scenario: Restore of the session backup
- **WHEN** the session backup is unkept and unsaved and the user restores that same backup
- **THEN** the restore starts without the question

#### Scenario: Settings write
- **WHEN** the session backup is unkept and unsaved and the user opens the settings write confirmation
- **THEN** the confirmation states that the backup is not saved and offers "save ZIP" besides confirming, without adding a second question

### Requirement: A reconnect asks first while the only backup is unsaved
After a failed or interrupted write, while the session backup is neither kept in this browser nor saved as a ZIP, "reconnect" and "retry write" SHALL ask first, because the reconnect can read a new backup in its place. The offers SHALL match those before a write. While the backup is unsaved, "save ZIP" SHALL be the primary key of the failure result.

#### Scenario: ISP flash interrupted, backup unsaved
- **WHEN** flashing an ISP light whose backup could not be stored in this browser was interrupted, the ZIP was not saved, and the user presses "reconnect"
- **THEN** the page asks first, does not connect, and offers "save ZIP", "reconnect without saving" and "cancel"

#### Scenario: Failure result emphasis
- **WHEN** the "Flashing was interrupted" result is shown for an unkept, unsaved backup
- **THEN** "save ZIP" is the primary key and "reconnect" is not

#### Scenario: Retry write after a lost connection
- **WHEN** a settings write to an ISP light without a kept backup lost the connection, the ZIP was not saved, and the user presses "retry write"
- **THEN** the page asks first and does not reconnect until the user goes ahead

#### Scenario: ZIP saved before reconnecting
- **WHEN** the user saved the ZIP on the failure result and presses "reconnect"
- **THEN** the page reconnects without the question

#### Scenario: Backup kept by model
- **WHEN** flashing an attiny1634 light whose backup is kept in its model group was interrupted and the user presses "reconnect"
- **THEN** the page reconnects without the question, and the backup stays listed for restore as before
