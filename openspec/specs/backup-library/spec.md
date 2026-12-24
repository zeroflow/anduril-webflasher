# backup-library Specification

## Purpose

Keeps the backups of each chip in the browser, so the user finds every earlier state of
a light again when it reconnects, without collecting backup files in the download folder.

## Requirements

### Requirement: Completed backups are stored per chip
The system SHALL store every completed backup of an identified chip in browser storage,
attached to that chip (MCU and serial number), without a user action. A backup of an ISP light
(attiny85, attiny1634), whose MCU has no serial number, SHALL be stored in a model group keyed by
MCU and the model number found in its flash; without a model number it SHALL be stored in the
unidentified group of its MCU, which holds every backup of that MCU that has neither a serial
number nor a model number.

#### Scenario: First backup of a chip
- **WHEN** a backup of a chip that has no stored states completes
- **THEN** the chip and the backup are stored, and the page shows that the backup is kept in this browser

#### Scenario: Locked device
- **WHEN** a locked device is connected
- **THEN** nothing is stored, because neither a serial number nor a backup can be read

#### Scenario: Storage unavailable
- **WHEN** browser storage cannot be opened or a write to it fails
- **THEN** the page states that the backup was not kept in the browser, the backup stays available for download, and flashing is not blocked by the storage failure

#### Scenario: ISP light with a model number
- **WHEN** the backup of an attiny1634 light whose flash carries `202112130113` completes
- **THEN** it is stored in the group "attiny1634, model 0113", together with earlier backups of attiny1634 lights of that model, and the status line reads "kept in this browser by model"

#### Scenario: ISP light without a model number
- **WHEN** the backup of an attiny85 light whose flash has no version string completes
- **THEN** it is stored in the group "attiny85, no serial or model number", together with earlier such backups of attiny85 lights, and the status line reads "kept in this browser" and says that the backups are grouped because there is no serial or model number

#### Scenario: Same unidentified content again
- **WHEN** an attiny85 light without a model number is backed up again and its content equals a state of the unidentified attiny85 group
- **THEN** no new state is added and that state's "last seen" time is updated

#### Scenario: UPDI chip with an unreadable serial number
- **WHEN** the serial number of a UPDI chip cannot be read
- **THEN** nothing is stored, as before; the unidentified group holds only ISP backups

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

### Requirement: Chips can be named
The system SHALL let the user give each stored chip a free name, SHALL suggest the
identified model name when no name is set, and SHALL show the name wherever the chip is shown.
A model group of ISP backups and an unidentified group SHALL NOT be named, because each can hold
backups of several lights.

#### Scenario: Naming a chip
- **WHEN** the user sets the name "DA1K living room" for the connected chip
- **THEN** the device readout and the backup list show that name, and it is shown again when the chip reconnects in a later visit

#### Scenario: No name set
- **WHEN** a chip without a name has an identified model
- **THEN** the model name is offered as the name, and nothing is saved until the user confirms or edits it

#### Scenario: Model group
- **WHEN** the user opens the model group "hank emisar-d4v2" (model 0113) in the overview
- **THEN** no name field is offered, and the page says the backups are grouped by model because the MCU has no serial number

#### Scenario: Unidentified group
- **WHEN** the user opens the group "attiny85, no serial or model number" in the overview
- **THEN** no name field is offered, and the page says that these backups have neither a serial number nor a model number, may come from several lights, and are told apart by date and checksums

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
SHALL show in the overview, as a status line with a lamp and a word, whether storage is
persistent or may be cleared by the browser.

#### Scenario: Persistence granted
- **WHEN** the browser grants persistent storage
- **THEN** the overview shows a lit ok lamp with the words that the backups are kept until the user deletes them

#### Scenario: Persistence denied
- **WHEN** the browser does not grant persistent storage
- **THEN** the overview shows an unlit lamp with the words that the browser may clear the backups, and recommends "Export all"

### Requirement: Export and import of the library
The system SHALL export all stored chips, names and states, and the favourite settings, as one ZIP
file, and SHALL import such a file or a single backup ZIP into the library, verifying the checksums
first. Favourite settings in an imported file SHALL replace the stored favourite settings. Both
SHALL be offered in the overview, with or without a connected light.

#### Scenario: Export all
- **WHEN** the user chooses "Export all"
- **THEN** one ZIP is downloaded that contains every stored state with its section files and metadata, including chip serial numbers and names, and the favourite settings when any are stored

#### Scenario: Import into an empty browser
- **WHEN** the user imports an export ZIP in a browser without stored backups
- **THEN** all chips, names and states from the file are stored, listed in the overview at once, and listed in the wizard when the matching chip connects

#### Scenario: Import of states already stored
- **WHEN** an imported state equals a stored state of the same chip
- **THEN** it is not duplicated, and the earlier first-seen and later last-seen time are kept

#### Scenario: Corrupt import
- **WHEN** a section in the imported file does not match its recorded checksum
- **THEN** that state is not imported and the page names it

#### Scenario: Import with favourites
- **WHEN** the user imports an export ZIP that contains favourite settings
- **THEN** the stored favourite settings are replaced by the imported ones, and the import report says so

#### Scenario: Import without favourites
- **WHEN** the user imports an export ZIP without favourite settings, such as one made before favourites existed, or a single backup ZIP
- **THEN** the stored favourite settings are unchanged

#### Scenario: Favourites of a newer format
- **WHEN** the imported favourite settings have a format version the page does not know
- **THEN** the stored favourite settings are unchanged, the backups are imported, and the report names the favourites as not imported

### Requirement: Serial numbers stay in the browser
The system SHALL NOT send serial numbers, chip names or backup content to any server.
They SHALL leave the browser only in files the user downloads.

#### Scenario: Library in use
- **WHEN** backups are stored, listed, restored or exported
- **THEN** no network request contains a serial number, chip name or backup data

### Requirement: Overview of all stored lights
The system SHALL show an overview of every chip stored in this browser, whether or not a
light is connected and also in browsers without Web Serial. Each chip SHALL be shown with
its name (without a name: its MCU; for a model group its catalog name; for an unidentified group
its MCU and "no serial or model number") as the row heading.
Below it, MCU, serial number,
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

#### Scenario: Model group in the overview
- **WHEN** a model group of attiny1634 backups with model 0273 is stored
- **THEN** the overview lists it with the catalog name as in the device readout, "hank noctigon-dm11-boost", as heading, MCU attiny1634 and serial "none, grouped by model", and offers download and delete but no restore

#### Scenario: Model group not in the catalog
- **WHEN** a model group's model number is not listed in the selected release
- **THEN** its heading is "model" and the model number, for example "model 0113"

#### Scenario: Unidentified group in the overview
- **WHEN** two backups of attiny85 lights without a model number are stored
- **THEN** the overview lists one entry with the heading "attiny85, no serial or model number", MCU attiny85, serial "none, no model number" and 2 states, each state with its date, "unknown" as model and its checksums

### Requirement: Library actions without a connection
The system SHALL let the user download a state as backup ZIP, rename a light, delete a
state or a light (after a confirmation), export all and import from the overview without
a connected light. Restoring SHALL only be offered for the connected light, and, while an ISP
light is connected, for the unidentified group of its MCU. The overview SHALL offer it there when
the workflow allows writing.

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

#### Scenario: Unidentified group while another ISP light of its MCU is connected
- **WHEN** an attiny85 light whose flash carries model 0111 is connected and backed up, and the group "attiny85, no serial or model number" is stored
- **THEN** the overview offers "restore flash" on that group's states as well, and restoring asks first because the page cannot tell which light a backup came from

#### Scenario: Unidentified group of another MCU
- **WHEN** an attiny1634 light is connected and the group "attiny85, no serial or model number" is stored
- **THEN** no restore action is offered on that group's states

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
