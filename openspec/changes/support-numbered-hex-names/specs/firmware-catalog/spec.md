# Spec Delta

## MODIFIED Requirements

### Requirement: Catalog is generated from the official release
The system SHALL build its catalog from the release zip published on the
ToyKeeper/anduril GitHub releases page, using the release's `MODELS` file and `hex/`
directory as the only source of model and file data.

#### Scenario: New upstream release is ingested
- **WHEN** a new release tag `rYYYY-MM-DD` with an `anduril.rYYYY-MM-DD.zip` asset is published upstream
- **THEN** the catalog for that release is generated and published without manual editing of model data

#### Scenario: Release layout is not as expected
- **WHEN** the release zip lacks a `MODELS` file or a `hex/` directory
- **THEN** catalog generation fails with an error naming the missing part and the previously published catalog stays online

#### Scenario: No hex file matches a model
- **WHEN** the release has hex files but none of them matches a `MODELS` line
- **THEN** catalog generation fails with an error naming the hex file count and an example file name, nothing of the release is published, and the previously published catalog stays online

### Requirement: Every hex entry shows model number, MCU and name
The catalog SHALL list every hex file of a release together with the model number, MCU
type and model name taken from the matching `MODELS` line.

#### Scenario: Hex file matched to its model
- **WHEN** the release contains `anduril.r2026-10-26.fireflies-lume10.hex` and `MODELS` has the line `0453  avr32dd20  fireflies-lume10`
- **THEN** the catalog entry shows model number `0453`, MCU `avr32dd20` and name `fireflies-lume10`

#### Scenario: Hex file name carries the model number
- **WHEN** the release contains `anduril.m0441.r2026-12-11.fireflies-e01.hex` and `MODELS` has the line `0441  attiny1616  fireflies-e01`
- **THEN** the catalog entry shows model number `0441`, MCU `attiny1616` and name `fireflies-e01`, and the download keeps the original file name

#### Scenario: Model name with a dot in a numbered file name
- **WHEN** the release contains `anduril.m0261.r2026-12-11.hank-noctigon-k9.3.hex` and `MODELS` lists `hank-noctigon-k9.3` as `0261`
- **THEN** the hex is matched to `hank-noctigon-k9.3`

#### Scenario: Non-numeric model number suffix
- **WHEN** `MODELS` lists a model number such as `1632dd20`
- **THEN** the catalog keeps the model number exactly as written

### Requirement: Unmatched files and models are reported
The system SHALL report hex files without a `MODELS` entry and `MODELS` entries without
a hex file instead of silently dropping them.

#### Scenario: Model listed without hex
- **WHEN** `MODELS` lists `noctigon-k9.3-tintramp-fet` but the release has no hex for it
- **THEN** the catalog shows the model as "no hex in this release"

#### Scenario: Hex without model entry
- **WHEN** a hex file name matches no `MODELS` name
- **THEN** the hex is listed as "unknown model", downloadable, and not offered for in-browser flashing

#### Scenario: Model number in the file name disagrees with MODELS
- **WHEN** the release contains `anduril.m0999.r2026-12-11.fireflies-e01.hex` and `MODELS` lists `fireflies-e01` as `0441`
- **THEN** the hex is listed as "unknown model" and `fireflies-e01` is shown as "no hex in this release"

#### Scenario: Unknown-model row shows the model name from the file name
- **WHEN** a numbered hex such as `anduril.m0999.r2026-12-11.acme-x1.hex` has no `MODELS` entry
- **THEN** its "unknown model" row shows the name `acme-x1`
