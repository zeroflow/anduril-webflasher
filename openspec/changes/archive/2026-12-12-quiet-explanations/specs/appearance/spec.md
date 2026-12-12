# Spec Delta

## MODIFIED Requirements

### Requirement: Each colour has exactly one meaning
The interface SHALL use a fixed set of colour roles, each with a single meaning in both themes. The accent ("instrument blue") marks only the primary action and keyboard focus. Ok green marks only success or verified state. Fault red marks only errors and destructive actions. Amber marks only "active / working", an update that is waiting to be flashed, the blink-count dots, and cautions (the caution frame and its lamp). No other hues SHALL be used for meaning or decoration.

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

### Requirement: The caution frame meets the contrast floors
The caution frame's line SHALL reach at least 3:1 against the housing around it, and its text at least 4.5:1, in both themes. Where the shared amber value misses this floor, the caution frame SHALL use a darker or lighter amber of its own for that theme.

#### Scenario: Caution frame in the light theme
- **WHEN** the light theme is active and a caution frame is shown
- **THEN** its frame line reaches at least 3:1 against the housing

### Requirement: Explanation keys are quiet
A `[?]` key SHALL be drawn in ink and housing only, smaller than the page's action keys, and SHALL NOT use the accent, ok, amber or fault colour. It SHALL have the same keyboard focus indicator as other keys.

#### Scenario: Key next to a setting
- **WHEN** a settings row shows its `[?]`
- **THEN** the key is outlined in ink, smaller than "review changes", and uses no colour role
