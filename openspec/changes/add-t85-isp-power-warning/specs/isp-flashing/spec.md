# Spec Delta

## ADDED Requirements

### Requirement: attiny85 power caution while connected
While a light whose signature reads attiny85 is connected through a USBasp, the page SHALL show a caution in the flash step and in the settings write confirmation. It states that the light's LEDs pulse while the page talks to it, that USB power from the USBasp alone can break the connection, and links to the attiny85 power section of the hardware help. The caution SHALL NOT block flashing or writing and SHALL NOT ask for confirmation.

#### Scenario: Flash step of an attiny85 light
- **WHEN** an attiny85 light is connected, its backup has been read and the flash step is shown
- **THEN** the power caution is visible in a caution frame with its link, and the flash key is enabled as before

#### Scenario: Light with unknown firmware
- **WHEN** an attiny85 light whose flash has no version string is connected and backed up
- **THEN** the power caution is shown as for an identified attiny85 light

#### Scenario: Settings write confirmation
- **WHEN** the user asks to write settings to a connected attiny85 light and the confirmation opens
- **THEN** the power caution is visible in the confirmation, and confirming writes as before

#### Scenario: attiny1634 light
- **WHEN** an attiny1634 light is connected through a USBasp
- **THEN** no power caution is shown

### Requirement: Lost attiny85 connection names the power cause
When the connection to an attiny85 light is lost while the page reads a backup, flashes or writes settings, the error SHALL name USB power collapsing under the LED pulses as the likely cause and SHALL link to the attiny85 power section of the hardware help, in addition to the advice the page already gives for the failure.

#### Scenario: Flash write interrupted
- **WHEN** the USBasp stops answering while an attiny85 light is being flashed
- **THEN** the "Flashing was interrupted" result names the power cause with the link, and still offers reconnecting and saving the backup as before

#### Scenario: Backup read interrupted
- **WHEN** the USBasp stops answering while the backup of an attiny85 light is being read
- **THEN** the backup is reported as failed, the error names the power cause with the link, and the user can retry

#### Scenario: Settings write interrupted
- **WHEN** the USBasp stops answering while settings are being written to an attiny85 light
- **THEN** the "Writing settings was interrupted" result names the power cause with the link, besides its retry and reconnect keys

#### Scenario: attiny1634 write interrupted
- **WHEN** the USBasp stops answering while an attiny1634 light is being flashed
- **THEN** the result does not name the power cause

### Requirement: Hardware help covers powering attiny85 lights
The hardware help SHALL have a section on powering attiny85 lights while flashing. It states that the ISP lines are the LED channels on these lights, describes a current-limited supply on the battery contacts with the USBasp's power jumper pulled as a setup confirmed on hardware, and states that the Emisar D4S is the only attiny85 light with programming pads, while the others are reached with a SOIC-8 clip.

#### Scenario: User follows the link from a caution
- **WHEN** the user follows the link of the attiny85 power caution or error
- **THEN** the hardware help opens at the attiny85 power section

#### Scenario: Pads and clips
- **WHEN** the user reads the ISP section of the hardware help
- **THEN** it states that the 2×3 pads are found on the Emisar D4S, the 4+2 pads on D4v2-generation attiny1634 boards, and that other attiny85 lights need a SOIC-8 clip
