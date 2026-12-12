# favourite-settings Specification

## Purpose

Lets the user keep one set of favourite Anduril settings in the browser, stored by meaning so it
fits any matched build, edit it with or without a light, and apply it to a connected light through
the same reviewed and verified write as any other settings edit.

## Requirements

### Requirement: Favourites are stored by meaning
The system SHALL store each favourite as the setting's name, the element by its meaning and the
value by meaning: a named mode, pattern or colour by its name, a level relative to the ramp size, a
mode-specific element by the mode's name, other numbers as numbers. It SHALL NOT store offsets or
raw bytes. The set SHALL record a format version and the release it was made against.

#### Scenario: Strobe favourite
- **WHEN** the user makes "lightning storm" the favourite strobe mode on a `fireflies-e01` light, where `strobe_type` is 2
- **THEN** the favourite holds the strobe mode by name "lightning storm", not the number 2

#### Scenario: Tint favourite
- **WHEN** the user makes the tint of the blend channel mode a favourite on a `hank-emisar-2ch-fet` light
- **THEN** the favourite names the channel mode "blend", not the element index of `channel_mode_args`

#### Scenario: Level favourite
- **WHEN** the user makes ceiling level 130 of 150 of the smooth ramp a favourite
- **THEN** the favourite holds level 130 relative to ramp size 150

### Requirement: One set of favourites is kept in this browser
The system SHALL keep one set of favourite settings in browser storage, available after a reload,
without a light and without Web Serial. It SHALL request persistent storage when favourites are
first saved. Favourites SHALL NOT be sent to any server and SHALL leave the browser only in files
the user downloads.

#### Scenario: Reload
- **WHEN** the user saved favourites and reloads the page
- **THEN** the same favourites are shown

#### Scenario: Browser without Web Serial
- **WHEN** the page is opened in a browser without Web Serial
- **THEN** the favourites can be viewed and edited

### Requirement: Favourites are edited from all settings without a light
The system SHALL offer a section for favourite settings below the update frame that lists the
stored favourites by meaning and opens an editor over the settings of all builds of the newest
release with layouts. The editor SHALL show each setting with a mark to include it, SHALL offer
options that only some builds have without counting those builds, and SHALL offer no write to a
light.

#### Scenario: Edit without a light
- **WHEN** no light is connected and the user opens the favourites editor
- **THEN** every setting with a meaning is shown, including channel modes and strobe modes that only some builds have, and no label states on how many builds it exists

#### Scenario: Channel mode rotation without a light
- **WHEN** the user opens the favourites editor
- **THEN** the channel modes in rotation are not offered, because a rotation over the channel modes of all builds does not fit one setting; it can be marked as a favourite on a connected light

#### Scenario: Include a setting
- **WHEN** the user marks the auto lock setting, sets it to 10 minutes and saves
- **THEN** the favourites list shows auto lock with "10 min"

#### Scenario: Unmarked setting
- **WHEN** a setting is not marked
- **THEN** it is not part of the favourites, its control shows the most common default and cannot be changed until it is marked

#### Scenario: Cancel editing
- **WHEN** the user leaves the favourites editor without saving
- **THEN** the stored favourites are unchanged

### Requirement: Calibration settings are not favourites
Settings that belong to one light's hardware SHALL NOT be offered as favourites: temperature
calibration, voltage correction, jump start level and the aux driver current rows. Settings
without a meaning SHALL NOT be offered either.

#### Scenario: Voltage correction
- **WHEN** the user edits favourites or marks favourites on a light
- **THEN** voltage correction has no favourite mark

### Requirement: Favourites can be marked on a connected light
In the settings editor of a matched light, the system SHALL let the user mark a setting as a
favourite, which stores its edited value, or its value on the light when unedited, by meaning, and
unmark it again. A value the build does not name SHALL NOT become a favourite.

#### Scenario: Mark an edited value
- **WHEN** the user edits the smooth ramp ceiling of a matched light to level 120 and marks it as a favourite
- **THEN** the favourites hold the smooth ramp ceiling at level 120 of 150, and nothing is written to the light

#### Scenario: Unnamed value
- **WHEN** `auxrgb_off_mode` holds a colour the build does not name
- **THEN** its favourite mark is not offered and the reason is stated

### Requirement: Favourites are applied as edits
In the settings editor of a matched light with stored favourites, the system SHALL offer to apply
them. Applying SHALL set each favourite that fits the build as an edit in the editor and SHALL NOT
write. Review, confirmation, backup, write and read-back SHALL follow the existing settings write.

#### Scenario: Apply and write
- **WHEN** the user applies favourites with the smooth ceiling at level 120 to a light whose ceiling is 150
- **THEN** the ceiling shows 120 as a change, and nothing is written until the user reviews and confirms the changes

#### Scenario: Strobe order differs
- **WHEN** a favourite strobe mode "lightning storm" is applied to a `hank-emisar-2ch-fet` light
- **THEN** `strobe_type` is set to 3, the number of lightning storm in that build

#### Scenario: Favourite equals the light
- **WHEN** a favourite's value equals the value on the light
- **THEN** it causes no change and is reported as already set

### Requirement: Favourites that do not fit are reported
When a favourite does not fit the matched build, because the build lacks the setting, the named
mode, pattern or colour, or the level lies outside the setting's range there, the system SHALL
leave it out, SHALL list it with the reason after applying, and SHALL NOT map it to another value.

#### Scenario: Mode the build lacks
- **WHEN** a favourite strobe mode "police colour strobe" is applied to a `fireflies-e01` light
- **THEN** `strobe_type` is left as it is and the report lists the strobe mode as not available on this build

#### Scenario: Setting the build lacks
- **WHEN** favourites with an aux LED setting are applied to a light without aux LEDs
- **THEN** the aux favourite is listed as not available on this build and the other favourites are applied
