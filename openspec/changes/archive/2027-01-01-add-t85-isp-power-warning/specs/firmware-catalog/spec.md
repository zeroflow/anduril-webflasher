# Spec Delta

## ADDED Requirements

### Requirement: attiny85 entries carry a power note
Each catalog entry whose MCU is attiny85 SHALL state, next to its in-browser flashing offer, that the light needs a current-limited supply while flashing, because its LEDs pulse with the ISP data, and SHALL link to the attiny85 power section of the hardware help.

#### Scenario: attiny85 entry
- **WHEN** the catalog lists `hank-emisar-d4s` (attiny85)
- **THEN** the entry offers in-browser flashing and download, states that the light needs a USBasp, and shows the power note with its link

#### Scenario: attiny1634 entry
- **WHEN** the catalog lists `hank-emisar-d4sv2` (attiny1634)
- **THEN** the entry states that the light needs a USBasp and shows no power note
