# Spec Delta

## MODIFIED Requirements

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
