# firmware-catalog delta

## ADDED Requirements

### Requirement: Entries carry the EEPROM layout of their build
The catalog SHALL give an entry an EEPROM layout only when building the upstream source at the
release tag reproduces the entry's hex byte for byte. The layout SHALL state where the settings
start in EEPROM, their size, each field's name, offset, type and element count, and the build's
default values.

#### Scenario: Reproducible build
- **WHEN** the release `r2026-10-26` is ingested and building `hank-lume-x1` at that tag yields a hex identical to the published one
- **THEN** the entry gets a layout with start 0, size 65, fields such as `ramp_ceils` (`uint8_t`, 3 elements, offset 5) and the build's 65 default bytes

#### Scenario: Build differs from the published hex
- **WHEN** the build of an entry differs from its published hex
- **THEN** the entry gets no layout, stays flashable as before, and the ingest output lists it as "no layout: build differs"

#### Scenario: Build fails
- **WHEN** an entry cannot be built at the release tag
- **THEN** the entry gets no layout, the ingest output names it with the build error, and the rest of the release is ingested as usual

### Requirement: Layouts cover already ingested releases
Every release in the catalog SHALL be processed for layouts, including releases ingested before
layouts existed, so a light running an older ingested release can be matched.

#### Scenario: Re-ingest of an older release
- **WHEN** release `r2026-09-12` is re-ingested after this change
- **THEN** its entries gain layouts under the same rule, and its hex files and other entry data are unchanged
