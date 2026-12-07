# Spec Delta

## ADDED Requirements

### Requirement: Link state is shown on the workflow frame
While a light is connected, the workflow frame SHALL show a status line directly under the device readout. It states the link ("UPDI connected") with a lamp and the backup state of this session. The line SHALL stay in the same place across all steps.

#### Scenario: Connected light, backup kept
- **WHEN** a light is connected and its backup has been read and kept in this browser
- **THEN** the status line shows "UPDI connected" and "kept in this browser" with lamps and words, directly under the readout

#### Scenario: Step change
- **WHEN** the workflow moves from the firmware choice to flashing
- **THEN** the status line stays in the same position and keeps its content

### Requirement: Start over ends the session from any step
The workflow frame SHALL offer a "start over" key whenever the workflow is past the first step. Start over SHALL end the connection and discard the session's backup, identification, firmware choice, pending confirmations and notices. The page then returns to the connect step. Backups kept in this browser SHALL stay. Start over SHALL be disabled while erasing, backing up or flashing.

#### Scenario: Start over after an update
- **WHEN** a light was flashed and verified and the user chooses "start over"
- **THEN** the connection is closed, the readout shows "no device", the connect step is active, and the light's stored backups are still listed in the overview

#### Scenario: Start over while writing
- **WHEN** the light is being flashed
- **THEN** "start over" is shown disabled

#### Scenario: Start over would lose the only backup
- **WHEN** the session backup is neither kept in this browser nor saved as a ZIP and the user chooses "start over"
- **THEN** the page asks for confirmation, says that the backup will be lost, and offers to save it as a ZIP first

#### Scenario: Start over after no light was found
- **WHEN** no light was found on the port and the user chooses "start over"
- **THEN** the page returns to the connect step without an error notice
