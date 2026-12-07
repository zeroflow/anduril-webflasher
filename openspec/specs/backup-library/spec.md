# backup-library Specification

## Purpose

Keeps the backups of each chip in the browser, so the user finds every earlier state of
a light again when it reconnects, without collecting backup files in the download folder.

## Requirements

### Requirement: Completed backups are stored per chip
The system SHALL store every completed backup of an identified chip in browser storage,
attached to that chip (MCU and serial number), without a user action.

#### Scenario: First backup of a chip
- **WHEN** a backup of a chip that has no stored states completes
- **THEN** the chip and the backup are stored, and the page shows that the backup is kept in this browser

#### Scenario: Locked device
- **WHEN** a locked device is connected
- **THEN** nothing is stored, because neither a serial number nor a backup can be read

#### Scenario: Storage unavailable
- **WHEN** browser storage cannot be opened or a write to it fails
- **THEN** the page states that the backup was not kept in the browser, the backup stays available for download, and flashing is not blocked by the storage failure

### Requirement: Stored states are deduplicated by content
The system SHALL treat a backup whose flash, EEPROM, fuses and user row are identical to
a stored state of the same chip as that state, and SHALL only update its "last seen" time.

#### Scenario: Unchanged light reconnects
- **WHEN** a chip is backed up again and all four sections equal its latest stored state
- **THEN** no new state is added and that state's "last seen" time is updated

#### Scenario: Only settings changed
- **WHEN** a chip is backed up again and only its EEPROM differs from every stored state
- **THEN** a new state is added for that chip

#### Scenario: Two lights with identical content
- **WHEN** two chips with different serial numbers have identical memory content
- **THEN** each chip has its own state; neither chip's list shows the other's state

### Requirement: Stored states of a connected chip are listed
When a chip with stored states is connected, the system SHALL list its states, newest
first, each with first and last seen time, model number and version if found, and an
"empty" marker for an erased flash.

#### Scenario: Known chip reconnects
- **WHEN** a chip with three stored states is connected
- **THEN** the page lists the three states with their dates, model and version, newest first

#### Scenario: Unknown chip
- **WHEN** a chip without stored states is connected
- **THEN** no list is shown until its first backup is stored

### Requirement: Chips can be named
The system SHALL let the user give each stored chip a free name, SHALL suggest the
identified model name when no name is set, and SHALL show the name wherever the chip is shown.

#### Scenario: Naming a chip
- **WHEN** the user sets the name "DA1K living room" for the connected chip
- **THEN** the device readout and the backup list show that name, and it is shown again when the chip reconnects in a later visit

#### Scenario: No name set
- **WHEN** a chip without a name has an identified model
- **THEN** the model name is offered as the name, and nothing is saved until the user confirms or edits it

### Requirement: Restore and download from the library
The system SHALL let the user download any stored state of the connected chip as a backup
ZIP, and restore its flash to the connected chip through the restore path of `device-backup`.

#### Scenario: Restore an earlier state
- **WHEN** the user restores a stored state of the connected chip
- **THEN** the flash of that state is written and verified as defined in `updi-flashing`, and EEPROM and fuses are not written

#### Scenario: Download a stored state
- **WHEN** the user downloads a stored state
- **THEN** a backup ZIP as defined in `device-backup` is saved, with the times and checksums of that state

### Requirement: Stored data is deleted only by the user
The system SHALL NOT delete stored states or chips automatically. The user SHALL be able
to delete a single state or a chip with all its states, after a confirmation.

#### Scenario: Delete one state
- **WHEN** the user deletes a state and confirms
- **THEN** that state is removed and the chip's other states stay

#### Scenario: Delete a chip
- **WHEN** the user deletes a chip and confirms
- **THEN** the chip, its name and all its states are removed

#### Scenario: Many backups over time
- **WHEN** a chip has been backed up in many sessions
- **THEN** all its distinct states are still stored, including the oldest

### Requirement: Persistent storage is requested
The system SHALL request persistent browser storage when it stores the first backup, and
SHALL show whether storage is persistent or may be cleared by the browser.

#### Scenario: Persistence granted
- **WHEN** the browser grants persistent storage
- **THEN** the page shows that the backups are kept until the user deletes them

#### Scenario: Persistence denied
- **WHEN** the browser does not grant persistent storage
- **THEN** the page states that the browser may clear the backups and recommends "Export all"

### Requirement: Export and import of the library
The system SHALL export all stored chips, names and states as one ZIP file, and SHALL
import such a file or a single backup ZIP into the library, verifying the checksums first.

#### Scenario: Export all
- **WHEN** the user chooses "Export all"
- **THEN** one ZIP is downloaded that contains every stored state with its section files and metadata, including chip serial numbers and names

#### Scenario: Import into an empty browser
- **WHEN** the user imports an export ZIP in a browser without stored backups
- **THEN** all chips, names and states from the file are stored and listed when the matching chip connects

#### Scenario: Import of states already stored
- **WHEN** an imported state equals a stored state of the same chip
- **THEN** it is not duplicated, and the earlier first-seen and later last-seen time are kept

#### Scenario: Corrupt import
- **WHEN** a section in the imported file does not match its recorded checksum
- **THEN** that state is not imported and the page names it

### Requirement: Serial numbers stay in the browser
The system SHALL NOT send serial numbers, chip names or backup content to any server.
They SHALL leave the browser only in files the user downloads.

#### Scenario: Library in use
- **WHEN** backups are stored, listed, restored or exported
- **THEN** no network request contains a serial number, chip name or backup data
