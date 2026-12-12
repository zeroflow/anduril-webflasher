# page-text Specification

## Purpose

Defines how the flasher page's text is sorted by purpose (instruction, caution, explanation,
status) and shown: what is always visible, what is folded behind a `[?]` disclosure, and how one
remembered switch opens every explanation.

## Requirements

### Requirement: Text is sorted into four tiers
Every piece of the page's prose SHALL belong to one tier: instruction (what to do now), caution (a consequence or risk to know before acting), explanation (why something happens or how it works) or status (what the page is doing or holds). Instructions, cautions and status SHALL always be visible. Explanations SHALL be shown in a `[?]` disclosure. Text that only repeats what its label or the visible page already says SHALL be left out rather than folded away.

#### Scenario: Flash step
- **WHEN** the flash step is shown for an identified light
- **THEN** "settings are reset to the firmware's defaults" is visible as a caution, and the chip erase, the reason settings are not restored and "fuses are not changed" are in the step's `[?]`

#### Scenario: Connect step
- **WHEN** the connect step is shown
- **THEN** placing the adapter on the pads, the adapter choice and the link to the hardware help are visible, and which adapter suits which MCU and the Linux udev rule are in a `[?]`

#### Scenario: Section intro
- **WHEN** the page shows "Favourite settings", "Backups in this browser" or "All firmware in this release"
- **THEN** the section's descriptive paragraph is in a `[?]` next to its heading, and the section's empty-state or count line stays visible

### Requirement: Consequences are never folded away
A consequence that cannot be undone, an "experimental" notice, a step the user must take before acting, and every refusal or error SHALL NOT be placed in a `[?]`, whatever the state of the explanations switch.

#### Scenario: Experimental write
- **WHEN** the settings editor is shown for an MCU on which settings writes are experimental
- **THEN** the experimental notice and "keep your backup" are visible with every explanation closed

#### Scenario: Refusal
- **WHEN** a restore is refused
- **THEN** the fault frame and its message are visible and not inside a `[?]`

### Requirement: Cautions are shown in a caution frame
A caution SHALL be shown in a caution frame with an amber lamp and the status word "caution", in both themes. Cautions SHALL NOT use the fault frame, lamp or colour, and SHALL NOT be scrolled into view or announced as an alert.

#### Scenario: Settings never saved
- **WHEN** the settings editor shows a light whose EEPROM holds no saved settings
- **THEN** the statement that the light runs on its defaults and that writing saves all of them is shown in a caution frame with the word "caution"

#### Scenario: Empty flash
- **WHEN** the backup finds an empty flash
- **THEN** the page states that no firmware is installed in a caution frame, not in a fault frame

#### Scenario: Caution while scrolled away
- **WHEN** a caution appears outside the visible part of the page
- **THEN** the page does not scroll to it

### Requirement: Explanations open in place
A `[?]` SHALL be a keyboard-operable key placed after the label, heading or line it explains. Activating it SHALL show or hide its explanation directly below that line, without covering other content, and SHALL state to assistive technology what it is about and whether it is open. Nothing SHALL open in place on hover. A short explanation (at most 160 characters as plain text) SHALL also be the key's native tooltip; a longer one SHALL have none.

#### Scenario: Opening one explanation
- **WHEN** the user activates the `[?]` next to "Ramp style"
- **THEN** its explanation appears below the label and the key is announced as "about Ramp style", expanded

#### Scenario: Short explanation on hover
- **WHEN** the pointer rests on the `[?]` of "Ramp style"
- **THEN** the browser's tooltip shows what the setting does, and the explanation below the label stays as it was

#### Scenario: Long explanation
- **WHEN** the pointer rests on the `[?]` of a section intro
- **THEN** no tooltip appears; activating the key opens the intro below the heading

#### Scenario: Keyboard
- **WHEN** focus is on a `[?]` and the user presses Enter or Space
- **THEN** the explanation toggles

### Requirement: Open explanations survive page updates
An explanation the user opened or closed SHALL stay that way while the page updates its content during the same page view, for example while a backup runs or after a value is edited.

#### Scenario: Editing a setting
- **WHEN** the user opens the `[?]` of "Manual memory" and then changes another setting's value
- **THEN** the "Manual memory" explanation is still open

### Requirement: One switch opens every explanation
The page SHALL offer an "explanations" switch with the positions off and on, next to the theme control. "On" SHALL show every explanation on the page and "off" SHALL hide them all. Changing the switch SHALL override what the user opened or closed one by one. The default SHALL be off.

#### Scenario: First visit
- **WHEN** a visitor opens the page for the first time
- **THEN** the switch is off and every `[?]` is closed

#### Scenario: Switch on
- **WHEN** the user turns the switch on
- **THEN** every explanation on the page is shown, including the settings editor's and the section intros

#### Scenario: Closing one with the switch on
- **WHEN** the switch is on and the user activates the `[?]` of one setting
- **THEN** only that explanation closes, and turning the switch off and on again shows it again

### Requirement: The explanations switch is remembered without a flash
The switch position SHALL be stored in the browser and restored on later visits, and applied before the first paint, so that explanations never briefly show or hide in the wrong state. If storage is unavailable, the switch SHALL fall back to off and still work for the current page view.

#### Scenario: Reload with switch on
- **WHEN** the user turns the switch on and reloads the page
- **THEN** the section intros are shown from the first paint and the switch shows "on"

#### Scenario: Storage blocked
- **WHEN** browser storage throws on read or write
- **THEN** the switch starts off, still opens and closes every explanation for the current page view, and no error is shown
