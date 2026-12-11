# isp-flashing Specification

## Purpose

Connects to ISP flashlights (attiny85, attiny1634) through a USBasp in the browser and runs the
read part of the guided workflow (connect, backup, identify) for them, with guidance for the
USBasp driver setup on each platform.

## Requirements

### Requirement: USBasp connection in the browser
The system SHALL connect to an ISP light through a USBasp (USB ID `16c0:05dc`) selected by the user
in the browser, without any locally installed programming software. Support SHALL be determined by
detecting the WebUSB API, not by browser name.

#### Scenario: Supported browser
- **WHEN** the page is opened in a browser that supports WebUSB
- **THEN** the user can choose "USBasp (ISP)", pick the USBasp in the browser's device chooser and connect

#### Scenario: Browser without WebUSB
- **WHEN** the page is opened in a browser without WebUSB but with Web Serial
- **THEN** the UPDI adapter can still be used, and the USBasp choice states that ISP lights need a browser with WebUSB

### Requirement: The chosen adapter decides the protocol
The system SHALL speak UPDI to a device picked as a serial port and ISP to a device picked as a
USBasp, and SHALL NOT probe or open a device the user has not picked or granted before.

#### Scenario: Two adapter choices
- **WHEN** no previously granted adapter is plugged in and the user starts connecting
- **THEN** the page offers "UPDI adapter (serial)" and "USBasp (ISP)", each opening its own device chooser

#### Scenario: Previously granted adapter plugged in
- **WHEN** exactly one adapter that the user granted on an earlier visit is plugged in and the user starts connecting
- **THEN** the page connects to it without a device chooser, using the protocol of that adapter

#### Scenario: Several granted adapters plugged in
- **WHEN** more than one previously granted adapter is plugged in
- **THEN** the page offers both adapter choices instead of picking one

### Requirement: USBasp driver guidance
The page SHALL explain, before the USBasp device chooser opens, what each platform needs for the
browser to reach a USBasp: the WinUSB driver (installed for example with Zadig) on Windows, a udev
rule for `16c0:05dc` on Linux, nothing on macOS.

#### Scenario: Windows without WinUSB
- **WHEN** a user on Windows opens the USBasp chooser, it lists no device, and the user closes it
- **THEN** the page explains that the USBasp needs the WinUSB driver, how to install it with Zadig, and that avrdude 7 or newer keeps working with WinUSB while avrdude 6 does not

#### Scenario: Linux without udev rule
- **WHEN** a user on Linux picks the USBasp and the browser is denied access to it
- **THEN** the page shows the udev rule for `16c0:05dc` and says to replug the USBasp after adding it

#### Scenario: Device in use by another program
- **WHEN** the USBasp cannot be opened because another program holds it
- **THEN** the page says to close avrdude or other programs using the USBasp, or another tab of this page, and try again

### Requirement: Target not answering is reported as a contact problem
When the USBasp is connected but the light does not enter programming mode, the system SHALL report
that the light does not answer and SHALL name pogo contact, battery and adapter seating as likely
causes, with "press the adapter on and try again".

#### Scenario: Pogo adapter not pressed on
- **WHEN** the user connects through a USBasp while the pogo adapter does not touch the driver's pads
- **THEN** the page reports that the light does not answer, suggests pressing the adapter on and retrying, and no backup is started

### Requirement: ISP lights are only read
The system SHALL NOT write to an ISP light: no chip erase, flash, EEPROM, fuse or lock bit writes,
and no restore. Identification, backup and the backup ZIP SHALL work as for UPDI lights.

#### Scenario: Identified ISP light
- **WHEN** an ISP light with firmware `0111.2026-10-26` (Emisar D4, attiny85) is backed up and identified
- **THEN** the page names the model and its build date and offers the matching hex as a download, without a flash action

#### Scenario: Restore offered on an ISP light
- **WHEN** an ISP light is connected and the user looks for restore
- **THEN** restore is not offered for it

### Requirement: Locked ISP lights are reported
The system SHALL read the lock bits of an ISP light at connect and, when they prevent reading
memory, SHALL report the light as locked and SHALL NOT read a backup or offer a chip erase.

#### Scenario: Read-protected ISP light
- **WHEN** an attiny85 whose lock bits prevent reading is connected through a USBasp
- **THEN** the page states that the light is locked, that no backup can be made, and that unlocking it is not yet possible on this page

### Requirement: ISP support is marked experimental
The system SHALL mark the USBasp choice and ISP lights as experimental until reading has been
confirmed on real hardware for that MCU.

#### Scenario: Unconfirmed MCU
- **WHEN** an attiny1634 light is connected and reading attiny1634 over a USBasp has not been confirmed on hardware
- **THEN** the device readout marks it as experimental
