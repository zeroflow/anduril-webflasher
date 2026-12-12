# Spec Delta

## MODIFIED Requirements

### Requirement: Each colour has exactly one meaning
The interface SHALL use a fixed set of colour roles, each with a single meaning in both themes. The accent ("instrument blue") marks only the primary action and keyboard focus. Ok green marks only success or verified state. Fault red marks only errors and destructive actions. Amber marks only "active / working", an update that is waiting to be flashed, the blink-count dots, and cautions (the caution frame and its lamp). No other hues SHALL be used for meaning or decoration except LED colours.

#### Scenario: Primary action
- **WHEN** a wizard step offers its main action (for example "Read backup" or "Flash")
- **THEN** that key uses the accent colour, and no non-primary element on the page uses the accent

#### Scenario: Verified result
- **WHEN** flashing completes and verification passes
- **THEN** the result is signalled with the ok colour, and the accent is not used for the success signal

#### Scenario: Work in progress
- **WHEN** a backup or flash operation is running
- **THEN** the active indicator and progress use amber, and amber appears nowhere else except the blink-count dots, an update waiting to be flashed and caution frames

#### Scenario: Update available
- **WHEN** the identified light runs a build older than the release
- **THEN** the display's build row shows an amber up arrow (not a round lamp, which would read as a blink dot) with "<release> available", and a build that is not in the release shows an unlit lamp

#### Scenario: Caution
- **WHEN** the flash step warns that settings are reset to the firmware's defaults
- **THEN** the warning has an amber frame and an amber lamp and states "caution" in text, and its words are set in the housing ink, not in amber

## ADDED Requirements

### Requirement: LED colours are content, not roles
Colours that depict the colour of the light's own LEDs SHALL appear only in the aux LED editor. Each SHALL be drawn inside a lamp bezel with its name beside it, and SHALL NOT signal any status of the page. Which colour is chosen SHALL be marked without relying on colour (a ring and a bold name).

#### Scenario: Red aux colour is not a fault
- **WHEN** the aux LED editor shows the colour "red"
- **THEN** it is a lamp in its bezel named "red", and nothing outside the aux LED editor uses that red

#### Scenario: Chosen colour without colour vision
- **WHEN** the colour "green" is chosen for the aux LEDs while off
- **THEN** its lamp has a ring and its name is bold, so the choice reads the same in greyscale

#### Scenario: Black lamp stays visible
- **WHEN** a build names the colour "black" and the dark theme is active
- **THEN** its lamp's bezel reaches at least 3:1 against the housing, so the lamp can be seen and chosen
