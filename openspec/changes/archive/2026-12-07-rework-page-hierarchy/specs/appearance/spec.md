# Spec Delta

## ADDED Requirements

### Requirement: Faults are shown as faults
A refusal or an error SHALL be shown in a fault frame with a fault lamp and a status word ("refused" or "error"), in the fault colour. Informational notices SHALL NOT use the fault frame, lamp or colour. This applies in the wizard and in the overview.

#### Scenario: Restore of a backup for another MCU
- **WHEN** the user restores an attiny1616 backup ZIP while an avr32dd20 light is connected
- **THEN** the refusal naming both MCUs is shown in a fault frame with a fault lamp and the word "refused"

#### Scenario: Informational notice
- **WHEN** a different light is connected and the previous session is discarded
- **THEN** the notice about it is shown without the fault frame, lamp or colour

#### Scenario: Import refused in the overview
- **WHEN** an imported file cannot be read
- **THEN** the overview shows the refusal in a fault frame with a fault lamp and the word "refused"

### Requirement: New faults are brought into view
When a refusal or error appears, the page SHALL scroll it into view if it is not fully visible, no matter where on the page the action was started. Assistive technology SHALL announce it. The scroll SHALL respect a reduced-motion preference.

#### Scenario: Refusal while scrolled down
- **WHEN** the user picks a restore file and the refusal appears above the visible part of the page
- **THEN** the page scrolls so that the refusal is visible

#### Scenario: Fault already visible
- **WHEN** a refusal appears that is already fully visible
- **THEN** the page does not scroll

### Requirement: The view follows the active step
When the workflow moves to another phase, the page SHALL bring the content of the active step into view if it is out of view. The page SHALL NOT scroll on the first render or when the content is already visible. When an action started outside the "Update a light" frame begins writing to the light, the page SHALL bring the frame's progress into view.

#### Scenario: Backup finishes
- **WHEN** the backup completes and the page shows the firmware choice
- **THEN** the firmware choice is in view, also if the user had scrolled away during the backup

#### Scenario: Restore started in the overview
- **WHEN** the user starts "restore flash" for a state in the overview
- **THEN** the page brings the flashing progress in the "Update a light" frame into view

### Requirement: Marker tags have their own look
Tags that mark the current item ("connected" for the connected light, "this backup" for the session's stored state) SHALL be set in reverse (housing colour on ink), like the active step, and SHALL NOT use the accent, ok, amber or fault colour. Other tags (for example "empty", "experimental") SHALL keep the outlined look.

#### Scenario: Connected light in the overview
- **WHEN** the connected light is listed in the overview
- **THEN** its row carries a reverse-set "connected" tag that is distinct from the outlined tags

### Requirement: Checksums are collapsed and short ones carry a fingerprint
Full SHA-256 values SHALL be hidden until the user opens a "checksums" disclosure. Where a short checksum is shown to tell stored states apart, a monochrome fingerprint mark derived from the same hash SHALL accompany it. The mark SHALL use no colour beyond ink and housing.

#### Scenario: Comparing two states
- **WHEN** two stored states of a light differ only in EEPROM
- **THEN** their EEPROM fingerprint marks look different and their flash fingerprint marks look the same

#### Scenario: Full checksum on request
- **WHEN** the user opens "checksums" for a backup
- **THEN** the full SHA-256 of flash, EEPROM, fuses and user row are shown

### Requirement: The display states model and build once
The display SHALL show the model number (large) and the build date (small) as Version Check readouts, and its readout grid SHALL NOT repeat the model number. Its build row SHALL show how the installed build compares with the release. Before flashing, the identified model and build SHALL NOT be restated outside the display, and the flash key SHALL name the release, adding the model only when it was chosen by hand.

#### Scenario: Up-to-date light
- **WHEN** an identified light runs the release's build
- **THEN** the build row shows an ok lamp with "latest" and the flash key reads "flash <release> again"

#### Scenario: Different model chosen
- **WHEN** the user chooses a model other than the identified one
- **THEN** the flash key names that model and says "(different model)"

### Requirement: Version Check dots are countable
Each digit's flashes SHALL be drawn as dots in rows of at most five, in a cell of the same width for every digit, and 0 SHALL be drawn as a short bar.

#### Scenario: Digit with more than five flashes
- **WHEN** a digit is 8
- **THEN** its dots form a row of five above a row of three, in the same cell width as every other digit

## MODIFIED Requirements

### Requirement: Each colour has exactly one meaning
The interface SHALL use a fixed set of colour roles, each with a single meaning in both themes. The accent ("instrument blue") marks only the primary action and keyboard focus. Ok green marks only success or verified state. Fault red marks only errors and destructive actions. Amber marks only "active / working", an update that is waiting to be flashed, and the blink-count dots. No other hues SHALL be used for meaning or decoration.

#### Scenario: Primary action
- **WHEN** a wizard step offers its main action (for example "Read backup" or "Flash")
- **THEN** that key uses the accent colour, and no non-primary element on the page uses the accent

#### Scenario: Verified result
- **WHEN** flashing completes and verification passes
- **THEN** the result is signalled with the ok colour, and the accent is not used for the success signal

#### Scenario: Work in progress
- **WHEN** a backup or flash operation is running
- **THEN** the active indicator and progress use amber, and amber appears nowhere else except the blink-count dots and an update waiting to be flashed

#### Scenario: Update available
- **WHEN** the identified light runs a build older than the release
- **THEN** the display's build row shows an amber up arrow (not a round lamp, which would read as a blink dot) with "<release> available", and a build that is not in the release shows an unlit lamp
