# Spec Delta

## ADDED Requirements

### Requirement: Chip identity from the factory serial number
The system SHALL read the factory serial number from the signature row of an unlocked
device at connect (avr32dd20: 16 bytes at `0x1110`; attiny1616: 10 bytes at `0x1103`)
and SHALL identify the chip by MCU type plus serial number.

#### Scenario: Unlocked device connects
- **WHEN** an unlocked attiny1616 or avr32dd20 connects
- **THEN** its serial number is read before the backup starts and is shown in the device readout

#### Scenario: Locked device
- **WHEN** a locked device connects
- **THEN** no serial number is read and the device readout shows none

#### Scenario: Serial number unreadable
- **WHEN** the serial number read fails or returns only `0xFF` bytes
- **THEN** the page reports that the chip cannot be identified, the backup is still read and offered for download, and it is not stored in the library

#### Scenario: Same chip after a driver swap
- **WHEN** the driver of a light is moved into another flashlight body and connected
- **THEN** it is identified as the same chip, because the serial number belongs to the MCU
