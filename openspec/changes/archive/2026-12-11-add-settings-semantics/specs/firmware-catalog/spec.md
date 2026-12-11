# Spec Delta

## ADDED Requirements

### Requirement: Layouts carry the facts of their build
An entry's EEPROM layout SHALL also state the facts of its build that give settings their
meaning: the ramp size, the channel modes, the strobe modes and the aux patterns and colours, each
with its name and number in that build. A fact the build does not have SHALL be absent, not empty
or guessed.

#### Scenario: Two-channel build
- **WHEN** `hank-emisar-2ch-fet` from `r2026-10-26` is ingested
- **THEN** its layout states ramp size 150, channel modes from channel 1 (0) to aux white (11), strobe modes with police colour strobe as 2 and lightning storm as 3, and the aux patterns and colours

#### Scenario: Single-channel build without aux LEDs
- **WHEN** a build without channel modes or aux LEDs is ingested
- **THEN** its layout states the ramp size and strobe modes and has no channel modes and no aux patterns or colours

#### Scenario: Facts cannot be read
- **WHEN** the ramp size or a fact for a field present in the layout cannot be read from the build
- **THEN** the entry gets no layout, and the ingest output names it with the reason

### Requirement: Ingest reports fields without meaning
The ingest SHALL list every layout field name for which the page has no meaning, with the entries
that contain it. Such fields SHALL NOT keep an entry from getting a layout.

#### Scenario: New field in a release
- **WHEN** a newly ingested release adds a config field the page has no meaning for
- **THEN** the ingest output names the field and its entries, and the entries still get layouts

#### Scenario: Every field has a meaning
- **WHEN** every field name in the ingested layouts has a meaning
- **THEN** the ingest output reports no fields without meaning

### Requirement: Build facts cover already ingested releases
Releases ingested before build facts existed SHALL be processed again, so that every layout in the
catalog carries its build's facts.

#### Scenario: Re-ingest after this change
- **WHEN** `r2026-10-26` and `r2026-09-12` are processed again for layouts
- **THEN** their layouts gain build facts, and their hex files, default values and field offsets are unchanged
