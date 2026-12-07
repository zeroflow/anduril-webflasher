# Spec Delta

## MODIFIED Requirements

### Requirement: Stored states of a connected chip are listed
When a chip with stored states is connected, the system SHALL list its states, newest
first, each with first and last seen time, model number and version if found, and an
"empty" marker for an erased flash. The list SHALL be shown in the overview, where the
connected light is opened when it connects. The workflow frame SHALL NOT repeat it.

#### Scenario: Known chip reconnects
- **WHEN** a chip with three stored states is connected
- **THEN** the overview opens that light and lists the three states with their dates, model and version, newest first

#### Scenario: Unknown chip
- **WHEN** a chip without stored states is connected
- **THEN** no list is shown until its first backup is stored

#### Scenario: Workflow frame stays on the expected path
- **WHEN** a light with stored states is connected and backed up
- **THEN** the workflow frame shows only whether this backup is kept and a link to the light's entry in the overview, not the stored-states table

### Requirement: Overview of all stored lights
The system SHALL show an overview of every chip stored in this browser, whether or not a
light is connected and also in browsers without Web Serial. Each chip SHALL be shown with
its name (or, without a name, its MCU) as the row heading. Below it, MCU, serial number,
number of stored states and last seen time SHALL sit in fixed columns that align across
rows whatever the name's length. Each chip SHALL expand to the list of its states.

#### Scenario: Overview without a connected light
- **WHEN** the page is opened with two stored lights and no light connected
- **THEN** the overview lists both lights with name, MCU, serial number, number of states and last seen time, most recently seen first

#### Scenario: Long name with connected tag
- **WHEN** one light has a long name and is marked connected and another has a short name
- **THEN** the MCU, serial, states and last-seen values of both rows start at the same horizontal positions

#### Scenario: Expanding a light
- **WHEN** the user expands a light in the overview
- **THEN** its states are listed as in the connected light's list, newest first

#### Scenario: Empty library
- **WHEN** no backups are stored in this browser
- **THEN** the overview states that no backups are stored and still offers "Import"

#### Scenario: Storage unavailable
- **WHEN** browser storage cannot be opened
- **THEN** the overview states that backups cannot be kept or shown in this browser, and the rest of the page works

#### Scenario: Browser without Web Serial
- **WHEN** the page is opened in a browser without Web Serial that has stored backups
- **THEN** the overview lists them and offers download, rename, delete, export and import

#### Scenario: Narrow screen
- **WHEN** the overview is narrower than the fact columns need
- **THEN** each light's facts stack as label and value lines, and the page does not scroll sideways

### Requirement: Library actions without a connection
The system SHALL let the user download a state as backup ZIP, rename a light, delete a
state or a light (after a confirmation), export all and import from the overview without
a connected light. Restoring SHALL only be offered for the connected light. The overview
SHALL offer it there when the workflow allows writing.

#### Scenario: Download from the overview
- **WHEN** the user downloads a state of a light that is not connected
- **THEN** a backup ZIP as defined in `device-backup` is saved, with the times, chip name and checksums of that state

#### Scenario: Delete from the overview
- **WHEN** the user deletes a light in the overview and confirms
- **THEN** the light, its name and all its states are removed, and nothing is removed before the confirmation

#### Scenario: No restore without a light
- **WHEN** a light is shown in the overview but not connected
- **THEN** no restore action is offered for its states

#### Scenario: Restore the connected light from the overview
- **WHEN** the connected light's backup has been read and the user chooses "restore flash" for one of its states in the overview
- **THEN** the flash of that state is written and verified as defined in `updi-flashing`, with progress and result shown in the workflow frame

#### Scenario: Restore not possible yet
- **WHEN** the connected light's backup has not been read in this session
- **THEN** "restore flash" is shown disabled for its states

### Requirement: Overview and connected light stay consistent
Changes made in the wizard (a stored backup, a new name, a deletion) SHALL show in the
overview, and changes made in the overview to the connected light SHALL show in the
wizard, without a page reload.

#### Scenario: Backup stored while the overview is shown
- **WHEN** a light connects and its backup is stored
- **THEN** the overview shows the light with the updated number of states and last seen time

#### Scenario: Connected light deleted in the overview
- **WHEN** the user deletes the connected light in the overview
- **THEN** the workflow frame no longer states that the backup is kept in this browser, and the session backup stays available for "save ZIP" and flashing

#### Scenario: Connected light renamed in the overview
- **WHEN** the user renames the connected light in the overview
- **THEN** the device readout shows the new name without a reload

### Requirement: Persistent storage is requested
The system SHALL request persistent browser storage when it stores the first backup, and
SHALL show in the overview, as a status line with a lamp and a word, whether storage is
persistent or may be cleared by the browser.

#### Scenario: Persistence granted
- **WHEN** the browser grants persistent storage
- **THEN** the overview shows a lit ok lamp with the words that the backups are kept until the user deletes them

#### Scenario: Persistence denied
- **WHEN** the browser does not grant persistent storage
- **THEN** the overview shows an unlit lamp with the words that the browser may clear the backups, and recommends "Export all"

### Requirement: Stored states are shown in one table layout
Stored states SHALL be shown in one table layout with the columns date (last seen, and
first seen if different), model, version, content and actions. The content column has an
"empty" marker for an erased flash and, for flash and EEPROM, a short checksum with a
fingerprint mark to tell states apart. The full checksums of a state SHALL be available
on request. The layout SHALL remain readable on narrow screens.

#### Scenario: Comparing states
- **WHEN** a light has states that differ only in settings
- **THEN** they appear in aligned rows whose EEPROM checksum and fingerprint mark differ and whose flash checksum and mark are the same

#### Scenario: Full checksums of a state
- **WHEN** the user opens the checksums of a stored state
- **THEN** the full SHA-256 of its flash, EEPROM, fuses and user row are shown

#### Scenario: Narrow screen
- **WHEN** the page is narrower than the table
- **THEN** every column of a state can still be read without horizontal scrolling of the whole page
