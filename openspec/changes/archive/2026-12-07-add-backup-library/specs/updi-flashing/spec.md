# Spec Delta

## MODIFIED Requirements

### Requirement: Interrupted flashing is recoverable
The system SHALL keep the backup and the selected hex available after a failed or
interrupted write so the user can reconnect and retry, but only while the reconnected
device is the same chip (same MCU and serial number).

#### Scenario: Connection lost during write
- **WHEN** the connection drops while flashing
- **THEN** the page reports the interruption and, after reconnecting, offers to flash the selected hex again or restore the backup

#### Scenario: Another chip of the same type after reconnect
- **WHEN** after an interruption the user reconnects to a device with the same MCU but a different serial number
- **THEN** the session backup and selection are discarded, the page states that a different light is connected, and a new backup of that light is read before flashing is enabled

#### Scenario: Chip identity unknown after reconnect
- **WHEN** the serial number of the reconnected device cannot be read
- **THEN** the session is treated as belonging to a different chip and a new backup is required
