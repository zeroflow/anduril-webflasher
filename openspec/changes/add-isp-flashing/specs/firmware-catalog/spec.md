# firmware-catalog delta

## MODIFIED Requirements

### Requirement: Entries state whether they can be flashed in the browser
Each catalog entry SHALL be classified by MCU as browser-flashable over a serial UPDI adapter (UPDI
MCUs: attiny1616, avr32dd20), browser-flashable over a USBasp (ISP MCUs: attiny85, attiny1634) or
download-only (all other MCUs).

#### Scenario: UPDI model
- **WHEN** an entry's MCU is `attiny1616` or `avr32dd20`
- **THEN** the entry offers in-browser flashing in addition to download

#### Scenario: ISP model
- **WHEN** an entry's MCU is `attiny85` or `attiny1634`
- **THEN** the entry offers in-browser flashing in addition to download and states that the light needs a USBasp

#### Scenario: Other MCU
- **WHEN** an entry's MCU is neither a UPDI nor an ISP MCU of this page
- **THEN** the entry offers download only
