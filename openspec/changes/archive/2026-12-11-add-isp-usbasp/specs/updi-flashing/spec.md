# Spec Delta

## MODIFIED Requirements

### Requirement: Serial UPDI connection in the browser
The system SHALL connect to the light through a serial UPDI adapter selected by the
user in the browser, without any locally installed software. Support SHALL be
determined by detecting the Web Serial API, not by browser name. A serial port the user
granted on an earlier visit and that is plugged in SHALL be reused without the port chooser,
as defined in `isp-flashing` ("The chosen adapter decides the protocol").

#### Scenario: Supported browser
- **WHEN** the page is opened in a browser that supports Web Serial
- **THEN** the user can choose "UPDI adapter (serial)", pick a serial port and connect

#### Scenario: Unsupported browser
- **WHEN** the page is opened in a browser without Web Serial support
- **THEN** the page states that in-browser flashing needs a browser with Web Serial (for example Chrome, Edge or a recent Firefox), and the catalog and downloads stay usable

#### Scenario: Granted port plugged in
- **WHEN** the only previously granted adapter that is plugged in is a serial port and the user starts connecting
- **THEN** the page connects to it over UPDI without opening the port chooser

### Requirement: Adapter and wiring guidance
The page SHALL describe which adapter each light needs: UPDI lights a serial UPDI adapter
(including a plain USB-serial adapter with a series resistor and the thefreeman UPDI pogo
adapter), ISP lights (attiny85, attiny1634) a USBasp such as the classic Hank/Emisar kit.
It SHALL state that a USBasp cannot flash UPDI lights and a serial UPDI adapter cannot flash ISP lights.

#### Scenario: User checks hardware requirements
- **WHEN** the user opens the hardware help
- **THEN** the supported adapter types are shown per light type, the USBasp is listed for ISP lights with a link to its driver guidance, and it is marked as not usable for UPDI lights

### Requirement: Link state is shown on the workflow frame
While a light is connected, the workflow frame SHALL show a status line directly under the device readout. It states the link ("UPDI connected" or "USBasp connected") with a lamp and the backup state of this session. The line SHALL stay in the same place across all steps.

#### Scenario: Connected light, backup kept
- **WHEN** a light is connected and its backup has been read and kept in this browser
- **THEN** the status line shows "UPDI connected" and "kept in this browser" with lamps and words, directly under the readout

#### Scenario: ISP light connected
- **WHEN** an ISP light is connected through a USBasp and its backup has been read
- **THEN** the status line shows "USBasp connected" and that the backup is kept in this browser by model (or, without a model number, that it is not kept), with the ZIP save state

#### Scenario: Step change
- **WHEN** the workflow moves from the firmware choice to flashing
- **THEN** the status line stays in the same position and keeps its content
