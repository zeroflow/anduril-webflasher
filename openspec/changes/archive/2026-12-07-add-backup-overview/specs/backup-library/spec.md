# Spec Delta

## ADDED Requirements

### Requirement: Overview of all stored lights
The system SHALL show an overview of every chip stored in this browser, whether or not a
light is connected and also in browsers without Web Serial. Each chip SHALL be shown with
its name (or, without a name, its MCU), MCU, serial number, number of stored states and
last seen time, and SHALL expand to the list of its states.

#### Scenario: Overview without a connected light
- **WHEN** the page is opened with two stored lights and no light connected
- **THEN** the overview lists both lights with name, MCU, serial number, number of states and last seen time, most recently seen first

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

### Requirement: Library actions without a connection
The system SHALL let the user download a state as backup ZIP, rename a light, delete a
state or a light (after a confirmation), export all and import from the overview without
a connected light. Restoring SHALL only be offered for the connected light.

#### Scenario: Download from the overview
- **WHEN** the user downloads a state of a light that is not connected
- **THEN** a backup ZIP as defined in `device-backup` is saved, with the times, chip name and checksums of that state

#### Scenario: Delete from the overview
- **WHEN** the user deletes a light in the overview and confirms
- **THEN** the light, its name and all its states are removed, and nothing is removed before the confirmation

#### Scenario: No restore without a light
- **WHEN** a light is shown in the overview but not connected
- **THEN** no restore action is offered for its states

### Requirement: Overview and connected light stay consistent
Changes made in the wizard (a stored backup, a new name, a deletion) SHALL show in the
overview, and changes made in the overview to the connected light SHALL show in the
wizard, without a page reload.

#### Scenario: Backup stored while the overview is shown
- **WHEN** a light connects and its backup is stored
- **THEN** the overview shows the light with the updated number of states and last seen time

#### Scenario: Connected light deleted in the overview
- **WHEN** the user deletes the connected light in the overview
- **THEN** the wizard no longer lists stored states for it, and the session backup stays available for download and flashing

### Requirement: Stored states are shown in one table layout
Stored states SHALL be shown in the same table layout in the overview and for the
connected light, with the columns date (last seen, and first seen if different), model,
version, content (with an "empty" marker for an erased flash and a short checksum to tell
states apart) and actions. The layout SHALL remain readable on narrow screens.

#### Scenario: Comparing states
- **WHEN** a light has states that differ only in settings
- **THEN** they appear in aligned rows whose content column shows different checksums

#### Scenario: Narrow screen
- **WHEN** the page is narrower than the table
- **THEN** every column of a state can still be read without horizontal scrolling of the whole page

## MODIFIED Requirements

### Requirement: Export and import of the library
The system SHALL export all stored chips, names and states as one ZIP file, and SHALL
import such a file or a single backup ZIP into the library, verifying the checksums first.
Both SHALL be offered in the overview, with or without a connected light.

#### Scenario: Export all
- **WHEN** the user chooses "Export all"
- **THEN** one ZIP is downloaded that contains every stored state with its section files and metadata, including chip serial numbers and names

#### Scenario: Import into an empty browser
- **WHEN** the user imports an export ZIP in a browser without stored backups
- **THEN** all chips, names and states from the file are stored, listed in the overview at once, and listed in the wizard when the matching chip connects

#### Scenario: Import of states already stored
- **WHEN** an imported state equals a stored state of the same chip
- **THEN** it is not duplicated, and the earlier first-seen and later last-seen time are kept

#### Scenario: Corrupt import
- **WHEN** a section in the imported file does not match its recorded checksum
- **THEN** that state is not imported and the page names it

### Requirement: Persistent storage is requested
The system SHALL request persistent browser storage when it stores the first backup, and
SHALL show in the overview whether storage is persistent or may be cleared by the browser.

#### Scenario: Persistence granted
- **WHEN** the browser grants persistent storage
- **THEN** the overview shows that the backups are kept until the user deletes them

#### Scenario: Persistence denied
- **WHEN** the browser does not grant persistent storage
- **THEN** the overview states that the browser may clear the backups and recommends "Export all"
