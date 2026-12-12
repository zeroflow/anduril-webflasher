# firmware-catalog delta

## MODIFIED Requirements

### Requirement: Entries carry the EEPROM layout of their build
The catalog SHALL give an entry an EEPROM layout when building the upstream source at the release
tag reproduces the entry's hex byte for byte (evidence "identical build"), or else when the build's
default bytes occur exactly once in the entry's published hex (evidence "defaults match"). The
layout SHALL state its evidence level, where the settings start in EEPROM, their size, each field's
name, offset, type and element count, and the build's default values.

#### Scenario: Reproducible build
- **WHEN** the release `r2026-10-26` is ingested and building `hank-lume-x1` at that tag yields a hex identical to the published one
- **THEN** the entry gets a layout with evidence "identical build", start 0, size 65, fields such as `ramp_ceils` (`uint8_t`, 3 elements, offset 5) and the build's 65 default bytes

#### Scenario: Build differs, defaults found once
- **WHEN** the build of `hank-lume-x1` at tag `r2026-09-12` differs from the published hex (built from the unpublished commit `r2026-09-12-1-g66a469d`) and the build's 65 default bytes occur exactly once in the published hex
- **THEN** the entry gets the build's layout with evidence "defaults match", and the ingest output lists it under that evidence

#### Scenario: Build differs from the published hex
- **WHEN** the build of an entry differs from its published hex and its default bytes do not occur in the published hex
- **THEN** the entry gets no layout, stays flashable as before, and the ingest output lists it as "no layout: build differs, defaults not found"

#### Scenario: Defaults found more than once
- **WHEN** the build's default bytes occur more than once in the published hex
- **THEN** the entry gets no layout and the ingest output lists it as "no layout: defaults ambiguous"

#### Scenario: Build fails
- **WHEN** an entry cannot be built at the release tag
- **THEN** the entry gets no layout, the ingest output names it with the build error, and the rest of the release is ingested as usual

### Requirement: Layouts carry the facts of their build
An entry's EEPROM layout SHALL also state the facts of its build that give settings their
meaning: the ramp size, the channel modes, the strobe modes and the aux patterns and colours, each
with its name and number in that build. A fact the build does not have SHALL be absent, not empty
or guessed. Facts SHALL be read from older Anduril sources too, where the channel modes are not
declared as `enum channel_modes_e`.

#### Scenario: Two-channel build
- **WHEN** `hank-emisar-2ch-fet` from `r2026-10-26` is ingested
- **THEN** its layout states ramp size 150, channel modes from channel 1 (0) to aux white (11), strobe modes with police colour strobe as 2 and lightning storm as 3, and the aux patterns and colours

#### Scenario: Single-channel build without aux LEDs
- **WHEN** a build without channel modes or aux LEDs is ingested
- **THEN** its layout states the ramp size and strobe modes and has no channel modes and no aux patterns or colours

#### Scenario: Older source
- **WHEN** `hank-emisar-d4v2` from `r2025-07-07` is ingested, whose source has a `channel_mode` field but no `enum channel_modes_e`
- **THEN** its layout states the channel modes of that build with their names and numbers

#### Scenario: Facts cannot be read
- **WHEN** the ramp size or a fact for a field present in the layout cannot be read from the build
- **THEN** the entry gets no layout, and the ingest output names it with the reason

## ADDED Requirements

### Requirement: Layout-only releases
The catalog SHALL hold older releases for their layouts only, ingested one release at a time when
there is a reason, not all at once. A layout-only release SHALL keep, per entry, the name, model
number, MCU, version string and layout, and SHALL NOT keep hex files or readmes. Its layouts SHALL
have evidence "defaults match" or "identical build" under the same rule as any release.

#### Scenario: Older release ingested for layouts
- **WHEN** `r2025-07-07` is ingested as a layout-only release
- **THEN** its entries get layouts where the build's defaults occur exactly once in the published hex, and no hex file of the release is stored in the catalog

#### Scenario: Not a flash target
- **WHEN** the user opens the release selection or the catalog
- **THEN** layout-only releases are not listed and none of their entries is offered for flashing or download

#### Scenario: Layout-only release is ingested as a full release later
- **WHEN** a release that is layout-only is later ingested as a full release
- **THEN** it is no longer layout-only, and its layouts are kept unchanged

### Requirement: Fingerprints of all upstream releases
The catalog SHALL hold a fingerprint for every hex of every upstream release: release tag, entry
name, model number, MCU, embedded version string, the length of the image the hex defines and the
SHA-256 of that image (gaps filled with `0xFF`). Fingerprints SHALL need no build. New upstream
releases SHALL be added on ingest.

#### Scenario: All releases fingerprinted
- **WHEN** the fingerprint index is generated
- **THEN** it holds one fingerprint per hex of each of the 43 upstream releases, including releases that are neither full nor layout-only releases of the catalog

#### Scenario: New release
- **WHEN** a new upstream release is ingested
- **THEN** its hex files are added to the fingerprint index
