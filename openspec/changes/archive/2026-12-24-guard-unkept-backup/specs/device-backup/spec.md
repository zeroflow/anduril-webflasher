# Spec Delta

## ADDED Requirements

### Requirement: A write asks first while the only backup is unsaved
When the session backup is neither kept in this browser nor saved as a ZIP, the page SHALL ask before a flash write, a restore of anything but the session backup, or a settings write. The question SHALL say that the backup exists only in this page and will be lost if the write fails, and SHALL offer "save ZIP", going ahead without saving, and cancel. Nothing SHALL be written before the user goes ahead.

#### Scenario: Flash an ISP light without a model number
- **WHEN** an attiny85 light whose flash has no version string has been backed up, the ZIP was not saved, and the user presses "flash"
- **THEN** the page asks first, writes nothing, and offers "save ZIP", "flash without saving" and "cancel"

#### Scenario: User saves the ZIP
- **WHEN** the question is open and the user presses "save ZIP"
- **THEN** the ZIP is downloaded, the question closes, nothing is written, and the next "flash" writes without asking

#### Scenario: User goes ahead
- **WHEN** the question is open and the user presses "flash without saving"
- **THEN** the flash write starts as before

#### Scenario: User cancels
- **WHEN** the question is open and the user presses "cancel"
- **THEN** the question closes and nothing is written

#### Scenario: Backup kept in the browser
- **WHEN** the session backup is kept in this browser and the user presses "flash"
- **THEN** the flash starts without the question

#### Scenario: Restore of the session backup
- **WHEN** the session backup is unkept and unsaved and the user restores that same backup
- **THEN** the restore starts without the question

#### Scenario: Settings write
- **WHEN** the session backup is unkept and unsaved and the user opens the settings write confirmation
- **THEN** the confirmation states that the backup is not saved and offers "save ZIP" besides confirming, without adding a second question

### Requirement: A reconnect asks first while the only backup is unsaved
After a failed or interrupted write, while the session backup is neither kept in this browser nor saved as a ZIP, "reconnect" and "retry write" SHALL ask first, because the reconnect can read a new backup in its place. The offers SHALL match those before a write. While the backup is unsaved, "save ZIP" SHALL be the primary key of the failure result.

#### Scenario: ISP flash interrupted, backup unsaved
- **WHEN** flashing an ISP light without a model number was interrupted, the ZIP was not saved, and the user presses "reconnect"
- **THEN** the page asks first, does not connect, and offers "save ZIP", "reconnect without saving" and "cancel"

#### Scenario: Failure result emphasis
- **WHEN** the "Flashing was interrupted" result is shown for an unkept, unsaved backup
- **THEN** "save ZIP" is the primary key and "reconnect" is not

#### Scenario: Retry write after a lost connection
- **WHEN** a settings write to an ISP light without a kept backup lost the connection, the ZIP was not saved, and the user presses "retry write"
- **THEN** the page asks first and does not reconnect until the user goes ahead

#### Scenario: ZIP saved before reconnecting
- **WHEN** the user saved the ZIP on the failure result and presses "reconnect"
- **THEN** the page reconnects without the question

#### Scenario: Backup kept by model
- **WHEN** flashing an attiny1634 light whose backup is kept in its model group was interrupted and the user presses "reconnect"
- **THEN** the page reconnects without the question, and the backup stays listed for restore as before
