# Spec Delta

## MODIFIED Requirements

### Requirement: Link state is shown on the workflow frame
While a light is connected, the workflow frame SHALL show a status line directly under the device readout. It states the link ("UPDI connected" or "USBasp connected") with a lamp and the backup state of this session. The line SHALL stay in the same place across all steps.

#### Scenario: Connected light, backup kept
- **WHEN** a light is connected and its backup has been read and kept in this browser
- **THEN** the status line shows "UPDI connected" and "kept in this browser" with lamps and words, directly under the readout

#### Scenario: ISP light connected
- **WHEN** an ISP light is connected through a USBasp and its backup has been read
- **THEN** the status line shows "USBasp connected" and that the backup is kept in this browser by model, or, without a model number, kept in this browser with the backups that have no serial or model number, with the ZIP save state

#### Scenario: Step change
- **WHEN** the workflow moves from the firmware choice to flashing
- **THEN** the status line stays in the same position and keeps its content
