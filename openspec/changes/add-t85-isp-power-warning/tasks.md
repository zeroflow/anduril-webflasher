# Tasks

## 1. Hardware help

- [x] 1.1 Add the `#isp-power` section to `hardware.html` as in design D6 (why, confirmed setup as steps, pads vs SOIC-8 clip, what the pulses look like); verify the anchor opens at the section and both themes render the table
- [x] 1.2 Correct `#usbasp`: 2×3 pads on the Emisar D4S only, 4+2 kit from the D4v2 on, SOIC-8 clip for other attiny85 lights; verify by reading the section against the `isp-flashing` scenario "Pads and clips"

## 2. Catalog note

- [x] 2.1 Give attiny85 rows the power note with a link to `hardware.html#isp-power` (design D5); verify with a catalog test that `hank-emisar-d4s` shows the note and link and `hank-emisar-d4sv2` does not

## 3. Caution while connected

- [x] 3.1 Show the power caution in the flash step for a connected attiny85 (caution frame, link, flash key unchanged); verify with a wizard test on `?fake=attiny85` and that `?fake=attiny1634` shows none
- [x] 3.2 Show the same caution in the settings write confirmation for an attiny85; verify with a test that confirming still writes and attiny1634 shows no caution
- [x] 3.3 Cover the unknown-firmware case (attiny85, no version string); verify with a test that the caution still shows

## 4. Errors after a lost attiny85 connection

- [x] 4.1 Add the power cause line and link to "Flashing was interrupted" for attiny85 connection failures, keeping reconnect / save ZIP; verify with tests for attiny85 (line shown) and attiny1634 (line absent)
- [x] 4.2 Add it to "Writing settings was interrupted" (connection kind) for attiny85; verify with a test
- [x] 4.3 Add it to a failed attiny85 backup read, but not to a lock refusal; verify with tests for both

## 5. Integration

- [x] 5.1 Run `npm test` and the type check; verify both pass
- [ ] 5.2 On hardware (D4S, bench supply as in 1.1): connect, back up, flash in the page; verify the caution shows, the flash verifies, and record the run in `docs/hardware-log.md`
