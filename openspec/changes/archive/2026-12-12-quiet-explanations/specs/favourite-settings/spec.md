# Spec Delta

## MODIFIED Requirements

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
