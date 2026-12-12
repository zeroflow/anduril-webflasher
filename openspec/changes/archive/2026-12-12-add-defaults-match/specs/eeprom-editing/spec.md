# eeprom-editing delta

## RENAMED Requirements

- FROM: `### Requirement: Editing needs an exact build match`
- TO: `### Requirement: Editing needs a matched build`

## MODIFIED Requirements

### Requirement: Editing needs a matched build
The system SHALL offer editing only for a matched build: either the flash in the session backup
equals a catalog hex that has an EEPROM layout, compared over every byte the hex defines (bytes
outside the hex are ignored), or the build is matched by its default values. A matching version
string alone SHALL NOT count as a match. After a verified flash write, the written image SHALL be
matched instead of the backup's flash.

#### Scenario: Light runs a release hex
- **WHEN** the session backup's flash equals `anduril.r2026-10-26.hank-lume-x1.hex` over its defined bytes and that entry has a layout
- **THEN** the page offers editing the light's settings and names the matched entry and release

#### Scenario: Same version string, other build
- **WHEN** the light's version string is `0281.2026-10-26`, its flash differs from the r2026-10-26 hex of model 0281, and no layout's default values are found in its flash
- **THEN** the build counts as unknown and editing is not offered

#### Scenario: Match in a release that is not selected
- **WHEN** the flash matches a hex of an ingested release other than the release selected for updates
- **THEN** that hex's layout is used and editing is offered

#### Scenario: Matching entry has no layout
- **WHEN** the flash matches a catalog hex whose entry has no layout, and no layout's default values are found in the flash
- **THEN** the build counts as unknown and editing is not offered

#### Scenario: Just flashed
- **WHEN** a light that ran r2026-09-12 was flashed with the r2026-10-26 hex of its model and the write was verified
- **THEN** the editor names the r2026-10-26 entry and uses its layout, not the build of the backup

### Requirement: Unknown builds are shown read-only
For an unknown build the system SHALL show the EEPROM read-only as raw bytes, state that the
settings cannot be edited because the firmware build is not known to the page, and offer a link
that opens a new issue in this project's GitHub repository with the build details filled in. When
the flash equals a fingerprinted upstream hex, the page SHALL name that release and entry.

#### Scenario: Unknown build
- **WHEN** a light with an unknown build has been backed up
- **THEN** the page shows the EEPROM bytes read-only, offers no write, and explains why

#### Scenario: Prefilled issue
- **WHEN** the user follows the issue link of an unknown build
- **THEN** a new GitHub issue opens with the MCU, model number and version string (or "none"), the SHA-256 of the flash, the fingerprint match (release and entry, or "none"), and the EEPROM bytes as hex filled in, asks the user to attach the backup file, and nothing is sent before the user submits it on GitHub

#### Scenario: Old release recognised
- **WHEN** the flash of an unknown build equals the fingerprinted hex `hank-emisar-d4v2` of `r2023-10-01`, a release the catalog has no layouts for
- **THEN** the page states that the light runs that release entry and that its settings layout is not in the catalog

#### Scenario: Locked or empty light
- **WHEN** the light is locked or its flash is empty
- **THEN** no settings and no issue link are shown

## ADDED Requirements

### Requirement: Builds are matched by their default values
When no identical catalog hex with a layout matches, the system SHALL look for the default values
of every layout with the light's model number and MCU, from all full and layout-only releases, in
the light's flash. A layout counts when its default bytes occur exactly once in the flash. The
model number SHALL come from the version string; without one, no match by defaults is tried.

#### Scenario: Vendor firmware with a known struct
- **WHEN** a light reports version string `0113.2025-11-02`, its flash equals no catalog hex, and the default bytes of the `hank-emisar-d4v2` layout of `r2025-07-07` occur once in its flash
- **THEN** the build is matched by defaults with that layout, and the page names the layout's entry and release and states that the match is by default values

#### Scenario: Release hex whose layout is a defaults match
- **WHEN** the flash equals the hex of an entry whose layout has evidence "defaults match"
- **THEN** the build is matched with that layout as a match by defaults

#### Scenario: Other model number
- **WHEN** the default bytes of a layout occur in the flash but the layout's entry has another model number or MCU than the light
- **THEN** that layout is not used

#### Scenario: Defaults found twice
- **WHEN** a layout's default bytes occur more than once in the flash
- **THEN** that layout is not used

#### Scenario: Several layouts agree
- **WHEN** the defaults of several layouts occur once each and they have the same start, size and fields
- **THEN** the layout from the release whose date is nearest to the light's build date is used

#### Scenario: Several layouts disagree
- **WHEN** the defaults of several layouts occur once each and they differ in start, size or fields
- **THEN** the build counts as unknown

### Requirement: Writing on a match by defaults
For a build matched by defaults the system SHALL offer writing only when the EEPROM holds the
Anduril marker at the layout's start, or every EEPROM byte is `0xFF`, and every saved value lies in
the range its field's meaning allows. The settings section SHALL be marked experimental and advise
keeping the backup. Otherwise the settings SHALL be shown by name, read-only, with the reason.

#### Scenario: Saved settings in range
- **WHEN** a light matched by defaults has the marker at the layout's start and every saved value is in range
- **THEN** its settings can be edited and written, and the section is marked experimental

#### Scenario: Never saved
- **WHEN** every EEPROM byte of a light matched by defaults is `0xFF`
- **THEN** the build's defaults are shown, they can be edited and written, and the section is marked experimental

#### Scenario: Marker elsewhere
- **WHEN** a light matched by defaults has no marker at the layout's start but other EEPROM bytes are not `0xFF` (for example the marker at `0x80`, as in builds that wear-level their memorized level)
- **THEN** the settings are not offered for writing and the page states that the settings are not where the layout puts them

#### Scenario: Value out of range
- **WHEN** a light matched by defaults has the marker at the layout's start and `ramp_style` holds 7, outside the choices its meaning allows
- **THEN** the settings are shown by name, the page names `ramp_style` as out of range, offers no write, and offers the prefilled issue link
