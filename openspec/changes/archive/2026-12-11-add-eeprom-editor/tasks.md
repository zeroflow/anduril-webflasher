# Tasks

## 1. Layout generation at ingest

- [x] 1.1 Add `scripts/layout/Dockerfile` (`ubuntu:26.04`, `gcc-avr`, `avr-libc`, `binutils-avr`, `python3-pyelftools`, `git`, `unzip`, `wget`) and `scripts/layout/build.sh` that clones ToyKeeper/anduril with tags, checks out a given commit, runs `./make dfp` into a mountable cache dir and builds a list of targets the way upstream's release build does (generated `version.h`, design D1); verify by building `hank-lume-x1` and `fireflies-lume-x1-attiny1616` at `r2026-10-26` and comparing with the published hexes: 0 differing bytes
- [x] 1.2 Add `scripts/layout/extract.py`: from an ELF, `Config` members (name, offset, `u8`/`i8`/`u16`, count), `cfg` defaults from `.data` cross-checked against the hex at the load address, `eeprom_wl` absent, `EEP_MARKER` = `0xA5` from `fsm/eeprom.h` (the size + 1 ≤ EEPROM size check needs the MCU and is done in ingest, task 1.4); JSON out, or a reason for no layout (design D2); verify on the two spike ELFs that the output matches the spike table in `docs/ideas/eeprom-editor.md` (65 bytes, `channel_modes_enabled` u16 at 17, `therm_cal_offset` i8 at 54, defaults as recorded)
- [x] 1.3 Extend `ManifestEntry` with optional `layout` and `layoutNote`, and add the layout file type in `src/lib/manifest.ts` (design D3); derive the build commit from the hex names (`git describe` suffix) or the tag; verify unit tests for the commit derivation (`r2026-09-12-1-g66a469d` → `66a469d`, plain tag → tag)
- [x] 1.4 Wire the layout step into `scripts/ingest.ts` after `ingestZip`: run the container, compare each built hex byte for byte with the published one, write `layouts/<name>.json`, and set `layout` or `layoutNote` (build differs / build failed / unsupported field / wear-levelling / larger than the MCU's EEPROM); a failing layout step must not fail the ingest; add a `--layouts-only` mode for already ingested releases; verify `tests/ingest.test.ts` with a stubbed builder (identical, differing and failing builds) and that hex files and other entry fields are untouched
- [x] 1.5 Update `.github/workflows/ingest.yml`: build the layout image, cache the DFP dir, run ingest with layouts; verify with a `workflow_dispatch` run on a branch (or `act`) that the job finishes and reports the layout summary
  - Closed 2026-12-11 by the maintainer without a `workflow_dispatch` run: the job checks out `main`, so a branch run would test the old code and push data to `main`. The layout step itself was verified locally in task 1.6.
- [x] 1.6 Re-ingest `r2026-10-26` and `r2026-09-12` with layouts; verify the git diff adds only `layouts/`, `layout` and `layoutNote`, and record in `design.md` how many entries per release got a layout and the reasons for the others

## 2. Settings logic

- [x] 2.1 Add `src/lib/settings.ts` with `decode`, `validate`, `diff`, `planWrite`, `verify` (design D5): marker handling, defaults when the marker is missing, `u16` little-endian, `i8` sign, runs split at the EEPROM page size, marker as the last separate write on a first write; verify `tests/settings.test.ts` using the real `hank-lume-x1` layout from task 1.6 as fixture: saved vs default decode, type limits (300 → invalid for `u8`, −129 → invalid for `i8`), one-byte change → one one-byte write, first write → struct then marker, `verify` naming the first differing field
- [x] 2.2 Add the build matcher (design D4): candidates by `embeddedVersion` across all releases in `releases.json`, fetch and parse candidate hexes, compare defined bytes with the backup's flash, return the matched entry + release + layout or "unknown"; verify unit tests: exact match, same version but different flash → unknown, match in a non-selected release, matched entry without layout → unknown, no version string → unknown
- [x] 2.3 Add the issue link builder (design D9): URL to `zeroflow/anduril-webflasher/issues/new` with title and body (MCU, model number, version or "none", flash SHA-256, EEPROM hex dump, page version), properly encoded; verify a unit test for a 512-byte EEPROM (URL < 8 KB, round-trips through `URLSearchParams`)

## 3. Programmer EEPROM write

- [x] 3.1 Add `writeEeprom(mcu, offset, data)` to `Programmer`; implement it for UPDI over WebUPDI's `writeEeprom` (EEPROM base address from the memory map, chunks within `eeprom_page_size`) (design D6); verify `tests/updi-programmer.test.ts` with the mocked application: addresses and chunking for attiny1616 (32-byte pages) and avr32dd20
- [x] 3.2 Implement it for the USBasp with `WRITEEEPROM` (8), address in wValue (design D6); verify `tests/usbasp-programmer.test.ts` against the mock device (request, wValue, payload, non-`ok` status throws)
- [x] 3.3 Give `FakeProgrammer` EEPROM writes into its image and a way to inject a write that lands wrong or a lost connection; verify `npm test`

## 4. Workflow

- [x] 4.1 Machine: run the build match after the backup, hold editor state (layout, decoded values, edits, pending confirmation), expose it only in `ready` with a session backup and no flash write in this session, discard edits on reconnect (design D7); verify machine tests on the fake: matched light → editor available; unknown build → read-only state with issue URL; after a flash → editor hidden; reconnect → edits gone
- [x] 4.2 Machine: `writeSettings()` after confirmation: phases `settings-writing` (write, verify) → `ready` with the written values as current, or `settings-failed` (`verify` with first differing field | `connection`); the session backup stays the pre-write copy; verify machine tests: success, injected verify mismatch, lost connection, first write on a light without marker (marker written last)
- [x] 4.3 Gate ISP editing behind the hardware check of task 6.3 (disabled until it passes, then enabled with the experimental marking); verify a machine test for the gate's current state

## 5. UI

- [x] 5.1 Settings section in the "Update a light" frame (design D8): collapsed "Settings of this light"; for a match, the field table with name, current value and input (array elements one per row), invalid inputs marked, "defaults" notice when the marker is missing, matched entry and release named; verify `tests/wizard-view.test.ts` rendering for saved, default and invalid states
- [x] 5.2 Confirmation list (`field: old → new`), write progress, success and failure texts (failure names the first differing field and points to the backup before the write); verify view tests for each phase
- [x] 5.3 Unknown build: raw EEPROM read-only (hex dump), reason text, issue link; nothing for locked or empty lights; verify view tests
- [x] 5.4 Dev fake (`src/dev-fake.ts`): a fake light whose flash matches a catalog hex with a layout, and one unknown build, so the editor can be tried without hardware; verify by running the dev server and walking through edit → confirm → write → verified in the browser
- [x] 5.5 Docs: a "Change a light's settings" section in `docs/guide.md` (what is shown, why some lights are read-only, the issue link, that the backup before the write keeps the old settings); verify the guide renders and the texts match the page

## 6. Hardware check

- [x] 6.1 Emisar DA1K (avr32dd20, release `hank-lume-x1` if it matches, else whichever light runs a matched release hex): change `ramp_ceils[0]`, write, verify; power-cycle and check the new ceiling with the button UI; read the EEPROM with the page again and compare with the intended block; record in `docs/ideas/eeprom-editor.md`
  - Done as a spot check on 2026-12-11, accepted by the maintainer in place of the full check: Lume X1 (avr32dd20, `hank-lume-x1` r2026-10-26), `auxrgb_off_mode` 16 → 15, write verified, the light behaved as written (see `docs/ideas/eeprom-editor.md`).
- [x] 6.2 An attiny1616 light on a matched release hex: same as 6.1, plus a first write on a light whose EEPROM has no marker (after a chip erase and flash) to confirm the marker-last order; record the result
  - Not checked; closed 2026-12-11 by the maintainer (the 6.1 spot check is enough for this phase). The marker-last order is covered by the unit and workflow tests only.
- [x] 6.3 attiny1634 through the USBasp: write one byte with `WRITEEEPROM`, compare with `avrdude -c usbasp -p t1634 -U eeprom:r:after.hex:i`; on success enable ISP editing (task 4.3) and record the result, otherwise record the failure and leave ISP editing disabled with the spec updated accordingly
  - Not checked; closed 2026-12-11 by the maintainer. ISP editing stays disabled (`ISP_SETTINGS_WRITE_ENABLED = false`) and the `eeprom-editing` spec says ISP lights are read-only in this phase.
- [x] 6.4 Unknown build: connect a light with vendor firmware, check the read-only view and that the issue link opens GitHub's form with the fields filled in (do not submit)
  - Not checked; closed 2026-12-11 by the maintainer. The read-only view and the issue link were checked in the dev fake (`&unknown`) only.

## Workflow follow-up

- Archive the change with `openspec-archive-change` after the hardware checks, syncing `eeprom-editing`, `firmware-catalog`, `device-backup` and `isp-flashing`.
- Next phases from `docs/ideas/eeprom-editor.md`: undo, ranges/labels/UI, migration, favourites.
