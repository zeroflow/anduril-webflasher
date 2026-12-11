# Tasks

Stage 1: the read path (connect, backup, identify) for ISP lights over a USBasp. Nothing is
written to an ISP light. Stage 2 (erase, flash, verify, catalog `'isp'`) gets its own tasks
after spike part 2.

## 1. Section-based `Programmer` (UPDI unchanged on the wire)

- [x] 1.1 Add `lock` to `Section`, an `Mcu` type (`UpdiMcu | IspMcu`) and `ISP_MCUS` in `src/lib/mcu.ts`, and make `userrow` and `serial` optional in `MemoryMap`; verify `npm run typecheck` passes and `tests/memory-map.test.ts` still passes
- [x] 1.2 Change `Programmer` to `connect()` with `protocol`, `readSection(section, mcu, offset, size)` and `readSerial(mcu)` (design D2), and adapt `UpdiProgrammer` by mapping sections to data-space addresses; verify a test that the UPDI programmer issues the same reads as before for each section
- [x] 1.3 Switch `machine.ts` (serial read, backup loop, fuse read after flashing, verify read-back) to `readSection`/`readSerial`, looping over the sections the MCU's memory map lists; verify `tests/workflow.test.ts` and `tests/updi-unlock.test.ts` pass with only interface-related edits
- [x] 1.4 Adapt `FakeProgrammer` to the new interface; verify `npm test` passes in full

## 2. ISP MCUs and memory maps

- [x] 2.1 Add attiny85 and attiny1634 to the MCU table with signatures `1E 93 0B` / `1E 94 12`, and memory maps (flash, page size, EEPROM, 3 fuse bytes, lock, no user row, no serial) per design D3; add both to `EXPERIMENTAL_MCUS`; verify `mcuForSignature` tests for both signatures and the memory-map tests
- [x] 2.2 Teach `extractVersion` the legacy format `<YYYYMMDD><model>` (design D7, spec "Model number and build date from the backup"): valid calendar date and a model listed in the selected release; copy the spike's flash dump `.ovis/avr-flash-20261211-063443-06674530.bin` to `tests/fixtures/isp/attiny1634-0113-2021-12-13.bin`; verify `tests/version.test.ts` finds `0113` / `2021-12-13` in the fixture, rejects an invalid date and an unknown model, and the dotted cases still pass
- [x] 2.3 Keep ISP catalog entries download-only (`isBrowserFlashable` unchanged) and check that `identify()` returns `not-flashable` for an identified attiny85 model such as `0111`; verify with a unit test in `tests/workflow.test.ts` or an identify test

## 3. USBasp programmer over WebUSB

- [x] 3.1 Implement a USBasp transport in `src/workflow/usbasp-programmer.ts`: vendor control transfers for CONNECT, DISCONNECT, TRANSMIT, READFLASH, READEEPROM, ENABLEPROG, and tolerant SETISPSCK / GETCAPABILITIES (an empty `ok` answer or an error means "not supported"), per design D4; verify unit tests against a mock `USBDevice` that check request numbers, wValue/wIndex packing and 200-byte read blocks
- [x] 3.2 Implement `UsbaspProgrammer` on top: `connect()` (CONNECT, 50 ms pause, ENABLEPROG with retries after 100 ms and 300 ms as in design D4, signature, lock byte → `locked`), `readSection` for flash, EEPROM, fuses (low, high, extended) and lock, `readSerial` → null, `disconnect()` that always sends DISCONNECT and releases the device; `chipErase` and `writeFlashPage` throw "not supported yet"; verify unit tests with the mock device, including ENABLEPROG = 1 on the first try and 0 on a retry → connected, ENABLEPROG = 1 on every try → `NoDeviceError`, and a transfer error mid-read → thrown error
- [x] 3.3 Map WebUSB errors to page messages: no device picked, access denied (Linux udev / Windows driver), device busy (another program or tab); verify unit tests for each error name

## 4. Fake ISP light and dev path

- [x] 4.1 Give `FakeProgrammer` an ISP mode for attiny85 and attiny1634 (sections, signature, fuses, lock byte, no serial) and support `?fake=attiny85` / `?fake=attiny1634` in `src/dev-fake.ts` with the existing flags; verify `npm run dev` with `?fake=attiny85&model=0111&date=2025-01-01` walks through connect, backup and identify
- [x] 4.2 Add machine tests on the fake ISP light: backup contains flash, EEPROM, fuses and lock but no user row; no serial and the "no serial number" notice (not "unreadable"); backup not stored in the library (superseded by 5.5); locked lock byte → locked phase without erase offer; absent target → no-device with the pogo hint; no flash or restore action offered; verify `npm test`

## 5. Choosing the adapter and the UI

- [x] 5.1 Replace `requestUpdiProgrammer` in `main.ts` with an adapter factory: reuse exactly one granted and plugged-in device (`navigator.usb.getDevices()` filtered to `16c0:05dc`, `navigator.serial.getPorts()`), otherwise let the wizard ask which adapter; verify unit tests for none / one serial / one USBasp / both granted
- [x] 5.2 Wizard connect step: two keys "UPDI adapter (serial)" and "USBasp (ISP)" when needed, WebUSB feature detection, the USBasp key marked experimental with the per-platform driver note (Windows: WinUSB via Zadig, Linux: udev rule, macOS: nothing); an empty or cancelled USBasp chooser shows the driver note again; verify `tests/wizard-view.test.ts` cases for both keys, missing WebUSB and the cancelled chooser
- [x] 5.3 Status line reads "USBasp connected" for ISP and shows the backup as not kept in this browser; the identified ISP light shows model, build date and hex download without a flash or restore action; verify `tests/wizard-view.test.ts` and `tests/panel.test.ts`
- [x] 5.4 Backup ZIP of an ISP light holds flash, EEPROM, fuses and lock hex files and metadata without serial; verify `tests/backup.test.ts` with an ISP fixture
- [x] 5.5 Keep ISP backups in the library grouped by model (design D8, spec backup-library): key `<mcu>:model-<model>`, stored chip with `serial: null` and `modelNumber`, no name, nothing stored without a model number (notice); status line "kept in this browser by model"; overview heading with the catalog name as in the readout ("hank noctigon-dm11-boost", fallback "model 0273"), serial "none, grouped by model", no name field and no restore for the connected ISP light; export and import of model groups; hardware page and README; verify the shared library suite (memory and IndexedDB), transfer, overview, ISP workflow and wizard tests

## 6. Documentation

- [x] 6.1 Rewrite the USBasp section of `hardware.html` and the README adapter section: which adapter each light needs, USBasp read support (experimental) with driver setup per platform (Zadig/WinUSB, udev rule `SUBSYSTEM=="usb", ATTR{idVendor}=="16c0", ATTR{idProduct}=="05dc", MODE="0660", TAG+="uaccess"`), avrdude 6 vs 7+ with WinUSB, and that flashing ISP lights still needs avrdude for now; verify the hardware page renders and `npm run build` passes

## 7. Hardware check (spike part 2)

- [x] 7.2 Same on the attiny1634 light with `-p t1634`, now through the page; verify the same. (The console probe in spike part 2 already matched avrdude byte for byte, see design "Spike results"; this checks the implemented driver.)

Skipped by user decision (2026-12-11), see design "Risks": the attiny85 hardware check (formerly 7.1)
and recording its results / removing the experimental mark (formerly 7.3). attiny85 and attiny1634 stay
experimental; leaving experimental is its own later change.

## Workflow follow-up

- Stage 2 (erase, flash, verify, restore for ISP, catalog `'isp'`) as its own change.
- Leaving experimental for attiny85 / attiny1634 as its own change.
