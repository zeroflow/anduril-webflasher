# Tasks

## 1. Shared guard

- [x] 1.1 Replace `startOverLosesBackup` / `confirmStartOver` with `backupAtRisk(s)` and one pending-risk confirmation that takes the action and its go-ahead label (design D1); verify the existing start-over tests pass unchanged

## 2. Writes

- [x] 2.1 Guard `flash` behind the question when the backup is at risk; "save ZIP" closes it without flashing (D2); verify with wizard tests on `?fake=attiny85` without a model number: question shown, nothing written, "flash without saving" writes, "cancel" writes nothing, after "save ZIP" the next "flash" writes directly
- [x] 2.2 Guard restores of a stored state, ZIP or hex file, but not `restore-session` (D3); verify with tests for both
- [x] 2.3 Add the "not saved" line and a "save ZIP" key to the settings write confirmation when the backup is at risk, without a second question (D3); verify with a test that confirming still writes
- [x] 2.4 Verify that a light whose backup is kept in the browser flashes without the question (test on a UPDI fake with storage)

## 3. Reconnect and retry

- [x] 3.1 Guard "reconnect" on the interrupted-flash and settings-failed results, and "retry write" after a lost connection, regardless of protocol (D4); verify with tests: question shown and no connect until "reconnect without saving"; no question after "save ZIP"; no question for a kept attiny1634 backup
- [x] 3.2 Make "save ZIP" the primary key and "reconnect" plain on both failure results while the backup is at risk (D5); verify with a markup test before and after "save ZIP"

## 4. Integration

- [x] 4.1 Run `npm test` and the type check; verify both pass
- [x] 4.2 Walk the D4S case in the browser with `?fake=attiny85&failwrite` (no model number, write fails part-way): verify that neither flash nor reconnect can lose the backup without the question
