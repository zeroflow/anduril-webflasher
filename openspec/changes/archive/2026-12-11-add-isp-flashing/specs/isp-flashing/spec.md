# isp-flashing delta

## REMOVED Requirements

### Requirement: ISP lights are only read
**Reason**: Stage 2 writes ISP lights; replaced by "ISP lights are flashed and restored like UPDI lights".
**Migration**: The flash and restore actions of the guided workflow now apply to ISP lights.

## ADDED Requirements

### Requirement: ISP lights are flashed and restored like UPDI lights
The system SHALL flash an ISP light through the USBasp with the guided workflow of UPDI lights:
backup first, chip erase, flash write, read-back verify of the whole image, and a check that the
fuses still match the backup. It SHALL write only flash, never fuses, lock bits or EEPROM. Restore
SHALL offer the session backup, a stored state of the light's model group, and a backup ZIP or
flash hex file.

#### Scenario: Update an identified ISP light
- **WHEN** an attiny1634 light with firmware `0273.2024-04-20` is backed up and the user flashes the matching hex of the selected release
- **THEN** the page erases, writes and verifies the flash, reports success, and states whether the fuses are unchanged

#### Scenario: Verify fails
- **WHEN** the read-back after writing an ISP light differs from the image
- **THEN** the page reports the first differing offset and offers to restore the session backup

#### Scenario: Restore a stored or file backup on an ISP light
- **WHEN** the user restores a stored state of the model group or a backup file onto a connected ISP light
- **THEN** the page asks for confirmation first, because it cannot tell whether the backup was taken from this light, and writes only after the user confirms

#### Scenario: Restore the session backup
- **WHEN** the user restores the backup read from the connected ISP light in this session
- **THEN** the page writes it without asking whether it belongs to this light

#### Scenario: Recover after a failed write and a reconnect
- **WHEN** a write to an ISP light fails because the pogo adapter slipped and the user reconnects the light
- **THEN** a new session starts with a new backup, and the backup taken before the failed write is still listed in the light's model group and can be restored

## MODIFIED Requirements

### Requirement: Locked ISP lights are reported
The system SHALL read the lock bits of an ISP light at connect. When they prevent reading memory, it
SHALL report the light as locked and SHALL NOT read a backup. After the user confirms that flash and
EEPROM will be lost without a backup, it SHALL unlock the light with a chip erase. It SHALL then
continue as with an erased light, with no backup.

#### Scenario: Read-protected ISP light
- **WHEN** an attiny85 whose lock bits prevent reading is connected through a USBasp
- **THEN** the page states that the light is locked, that no backup can be made, and offers to erase it after confirmation

#### Scenario: User confirms the erase
- **WHEN** the user confirms erasing a locked ISP light
- **THEN** the page erases it, reads the lock bits as unlocked, and offers flashing without a backup

#### Scenario: User declines
- **WHEN** the user declines erasing a locked ISP light
- **THEN** nothing is written and the light is unchanged

### Requirement: ISP support is marked experimental
The system SHALL mark the USBasp choice, ISP lights and their catalog entries as experimental until
reading and flashing have been confirmed on real hardware for that MCU.

#### Scenario: Unconfirmed MCU
- **WHEN** an attiny1634 light is connected and reading attiny1634 over a USBasp has not been confirmed on hardware
- **THEN** the device readout marks it as experimental

#### Scenario: Catalog entry of an experimental ISP MCU
- **WHEN** the catalog lists an attiny85 entry while attiny85 is experimental
- **THEN** the entry reads "Flash in browser (experimental)"
