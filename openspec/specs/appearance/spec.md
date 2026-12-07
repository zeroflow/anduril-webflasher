# appearance Specification

## Purpose

Defines how the web flasher presents itself: theme selection and persistence, what each colour means, contrast floors in both themes, and how device state and status are shown, so that the interface reads like a measuring instrument and every signal stays unambiguous.

## Requirements

### Requirement: Three-way theme selection
The page SHALL offer a theme control with exactly three options: system, light and dark. "System" SHALL follow the operating system's colour-scheme preference. The control SHALL be reachable by keyboard and SHALL show which option is active. It SHALL be present on every page of the site.

#### Scenario: Default follows the system
- **WHEN** a visitor opens the page for the first time and the operating system prefers dark
- **THEN** the page renders in the dark theme and the control shows "system" as the active option

#### Scenario: Manual choice overrides the system
- **WHEN** the operating system prefers dark and the visitor selects "light"
- **THEN** the page renders in the light theme immediately, without a reload

#### Scenario: System preference changes while the page is open
- **WHEN** "system" is selected and the operating system switches from light to dark
- **THEN** the page switches to the dark theme without a reload

#### Scenario: Keyboard operation
- **WHEN** the visitor moves focus to the theme control with the keyboard
- **THEN** they can select each of the three options without a pointer, and the active option is announced to assistive technology

### Requirement: Theme choice persists without a wrong-theme flash
The chosen theme SHALL be stored in the browser and restored on later visits and on the other pages of the site. The stored theme SHALL be applied before the first paint, so that a page never briefly renders in the other theme. If storage is unavailable, the page SHALL fall back to "system" and stay usable.

#### Scenario: Choice survives a reload
- **WHEN** the visitor selects "dark" and reloads the page
- **THEN** the page renders dark from the first paint and the control shows "dark"

#### Scenario: Choice carries to the help page
- **WHEN** the visitor selects "light" on the flasher page and opens the hardware help page
- **THEN** the help page renders light and its control shows "light"

#### Scenario: Storage blocked
- **WHEN** browser storage throws on read or write
- **THEN** the page renders according to the system preference, the control still switches the theme for the current page view, and no error is shown

### Requirement: Each colour has exactly one meaning
The interface SHALL use a fixed set of colour roles, each with a single meaning in both themes. The accent ("instrument blue") marks only the primary action and keyboard focus. Ok green marks only success or verified state. Fault red marks only errors and destructive actions. Amber marks only "active / working" and the blink-count dots. No other hues SHALL be used for meaning or decoration.

#### Scenario: Primary action
- **WHEN** a wizard step offers its main action (for example "Read backup" or "Flash")
- **THEN** that key uses the accent colour, and no non-primary element on the page uses the accent

#### Scenario: Verified result
- **WHEN** flashing completes and verification passes
- **THEN** the result is signalled with the ok colour, and the accent is not used for the success signal

#### Scenario: Work in progress
- **WHEN** a backup or flash operation is running
- **THEN** the active indicator and progress use amber, and amber appears nowhere else except the blink-count dots

### Requirement: Contrast floors in both themes
In both the light and the dark theme, body text and labels SHALL meet a contrast ratio of at least 4.5:1 against their background. Status lamps, key borders, focus indicators and other meaningful non-text marks SHALL meet at least 3:1 against what surrounds them. Each colour role SHALL have its own value per theme where a shared value would miss these floors.

#### Scenario: Lamp on dark housing
- **WHEN** the dark theme is active and the ok, active and fault lamps are shown
- **THEN** each lamp reaches at least 3:1 against its immediate surround

#### Scenario: Accent key text
- **WHEN** the primary key is rendered in either theme
- **THEN** its label reaches at least 4.5:1 against the key's fill

### Requirement: Status is never signalled by colour alone
Every status that is signalled by a lamp or colour SHALL also be stated in text (for example "verified", "fault", "working"), so that it can be read without colour vision and by screen readers.

#### Scenario: Catalog row status
- **WHEN** a catalog row is shown
- **THEN** its status is written as a word, and a fault status (such as "Not verified") is additionally set in the fault colour

#### Scenario: Wizard step state
- **WHEN** a step in the workflow is done, active, failed or pending
- **THEN** its state is available as text to assistive technology, not only through its visual treatment

### Requirement: Device readout is shown on a display panel
The identified device data SHALL be presented together on one display panel that is the darkest surface on the page in both themes. The data is the model number with its blink-count dots, the MCU, the signature and the build date. Values that carry a unit SHALL show it. Characters that can be confused (0/O, 1/l/I) SHALL be unambiguous in the panel.

#### Scenario: Identified light
- **WHEN** a light has been backed up and identified
- **THEN** the display panel shows its model number as blink digits with dots, plus the MCU, signature and build date

#### Scenario: Display in dark theme
- **WHEN** the dark theme is active
- **THEN** the display panel is still visibly distinct from, and darker than, the housing around it

#### Scenario: Nothing connected
- **WHEN** no light is connected
- **THEN** the display panel is shown empty or with a neutral "no device" reading, not hidden

### Requirement: Generated-page tells are absent
The interface SHALL NOT use the following decorative patterns:
- callouts with a coloured left border;
- glow or blur shadows on indicators;
- a pill-shaped progress bar;
- arrow glyphs (`→`) inside text or button labels;
- all-caps eyebrow labels above headings;
- motion that the visitor did not trigger.
Motion that answers a visitor's action SHALL respect a reduced-motion preference.

#### Scenario: Update offer wording
- **WHEN** an update is available
- **THEN** the old and new versions are written as words (for example "build 2025-01-01, release r2026-10-26 available"), without an arrow glyph

#### Scenario: Reduced motion
- **WHEN** the operating system requests reduced motion
- **THEN** no transitions or animations run on the page
