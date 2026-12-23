# Tasks

## 1. Library key

- [x] 1.1 Return `<mcu>:unidentified` from `libraryKey` for an ISP backup without a model number, add `isUnidentifiedGroup`, drop the refusal for this case in `preparePut` and keep the UPDI unreadable-serial refusal (D1); verify with library tests (memory and IndexedDB suites): an attiny85 backup without version string is stored in that group, a second identical one only updates "last seen", renaming the group is refused, a UPDI chip without serial is still refused
- [x] 1.2 Verify that importing a single backup ZIP of such a light and an export containing the group put the states into `<mcu>:unidentified` (library-transfer tests)

## 2. Workflow

- [x] 2.1 Store and link the connected ISP light without a model number to its group; replace `ISP_NO_MODEL_NOTICE` (D1, D5); verify with ISP workflow tests on an attiny85 fake without version string: `library.current` set, kept in this browser
- [x] 2.2 Recovery without a model number: `Recovery.modelNumber` nullable, `recoveryAfterFailure` and `recoveryNotice` (D4); verify with a test: failed write on that fake, reconnect, "restore backup from before the write" writes the pre-write state
- [x] 2.3 `restoreState(contentId, chipId?)` accepts the MCU's unidentified group for a connected ISP light and refuses other entries (D3); verify with tests: restore from the group onto an attiny85 light with model 0111 asks (unknown origin) and writes after confirmation; an attiny1634 light is refused

## 3. Page

- [x] 3.1 Status line and wizard texts for the group (D5); verify with panel and wizard tests: "kept in this browser" with the link word for backups without serial or model number, no "not kept" and no `guard-unkept-backup` question on flash for that light
- [x] 3.2 Overview heading, serial column and help text of the group (D5); verify with overview tests for the spec's "Unidentified group in the overview" and naming scenarios
- [x] 3.3 Offer "restore flash" on the MCU's unidentified group while an ISP light is connected, through `ConnectedInfo`, `main.ts` and `WizardView.restoreState` (D3); verify with overview tests: enabled under the same condition as the connected entry, absent for another MCU, and the call reaches the workflow with the group's key
- [x] 3.4 Update `failedAdvice` for a recovery without a model number (D4); verify with a wizard test of the interrupted-flash result on that fake

## 4. Integration

- [x] 4.1 Run `npm test` and the type check; verify both pass
- [x] 4.2 Walk the D4S case on the dev server with `?fake=attiny85&failwrite`: backup kept in the group, flash breaks off, reconnect lists it for "restore flash" and a second failure offers "restore backup from before the write"; then flash a catalog hex on `?fake=attiny85` and restore the custom state from the group in the overview
