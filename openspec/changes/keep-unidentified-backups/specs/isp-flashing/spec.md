# Spec Delta

## MODIFIED Requirements

### Requirement: ISP lights are flashed and restored like UPDI lights
The system SHALL flash an ISP light through the USBasp with the guided workflow of UPDI lights:
backup first, chip erase, flash write, read-back verify of the whole image, and a check that the
fuses still match the backup. Flashing and restoring SHALL write only flash, never fuses, lock
bits or EEPROM; EEPROM is written only by a confirmed settings write (`eeprom-editing`). Restore
SHALL offer the session backup, a stored state of the light's model group, a stored state of the
unidentified group of the light's MCU, and a backup ZIP or flash hex file.

#### Scenario: Update an identified ISP light
- **WHEN** an attiny1634 light with firmware `0273.2024-04-20` is backed up and the user flashes the matching hex of the selected release
- **THEN** the page erases, writes and verifies the flash, reports success, and states whether the fuses are unchanged

#### Scenario: Verify fails
- **WHEN** the read-back after writing an ISP light differs from the image
- **THEN** the page reports the first differing offset and offers to restore the session backup

#### Scenario: Restore a stored or file backup on an ISP light
- **WHEN** the user restores a stored state of the model group, of the unidentified group, or a backup file onto a connected ISP light
- **THEN** the page asks for confirmation first, because it cannot tell whether the backup was taken from this light, and writes only after the user confirms

#### Scenario: Restore the session backup
- **WHEN** the user restores the backup read from the connected ISP light in this session
- **THEN** the page writes it without asking whether it belongs to this light

#### Scenario: Recover after a failed write and a reconnect
- **WHEN** a write to an ISP light fails because the pogo adapter slipped and the user reconnects the light
- **THEN** a new session starts with a new backup, and the backup taken before the failed write is still listed in the light's model group and can be restored

#### Scenario: Recover a light without a model number
- **WHEN** a write to an attiny85 light whose flash had no version string fails part-way and the user reconnects the light
- **THEN** a new session starts with a new backup, the page says that the last write did not finish, and the backup taken before the failed write is listed first in the group "attiny85, no serial or model number", where "restore flash" writes it back; if that write fails too, the failure result offers "restore backup from before the write"

#### Scenario: Custom firmware back after a catalog flash
- **WHEN** an attiny85 light with custom firmware was backed up, flashed with a catalog hex and verified, and the user later connects it again
- **THEN** the stored custom backup is listed in the unidentified attiny85 group and can be restored onto the light after confirmation
