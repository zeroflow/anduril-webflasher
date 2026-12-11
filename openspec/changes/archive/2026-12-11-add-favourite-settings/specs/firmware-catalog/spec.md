# Spec Delta

## ADDED Requirements

### Requirement: Releases carry a combined settings layout
Ingest SHALL write, for each release with at least one layout, a combined settings layout derived
from all of the release's layouts: every field name with its largest element count, every name of
the channel modes, strobe modes and aux patterns and colours with the number of builds that have
it, the largest ramp size, and the most common default per setting element by meaning.

#### Scenario: Combined layout of a release
- **WHEN** `r2026-10-26` is ingested with 89 layouts
- **THEN** the release has a combined layout that contains `tint_ramp_style`, which only some builds have, the strobe mode police colour strobe with the number of builds that have it, and ramp size 150

#### Scenario: Release without layouts
- **WHEN** a release has no entry with a layout
- **THEN** it has no combined layout

#### Scenario: Derived from existing layouts
- **WHEN** an already ingested release is processed again for its combined layout
- **THEN** the combined layout is derived from its layout files without building the firmware, and its hex files and layouts are unchanged

### Requirement: The combined layout is never written to a light
The combined settings layout SHALL NOT be used to match a light, to encode a write or to show the
settings of a connected light. It SHALL be marked so that it cannot be mistaken for a build's
layout.

#### Scenario: Matching ignores it
- **WHEN** a connected light's flash is matched against the catalog
- **THEN** only entry layouts are considered, never the combined layout
