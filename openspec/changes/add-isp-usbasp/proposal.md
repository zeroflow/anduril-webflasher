# Proposal

## Why

59 of the 89 hex files in r2026-10-26 are for attiny1634 (32) and attiny85 (27): ISP lights such
as Emisar and Noctigon models with the classic Hank flashing kit (USBasp plus pogo adapter). The
page lists them as download-only, so for two thirds of the catalog the user still needs avrdude.
WebUSB can drive a USBasp from the browser, which would bring the same guided path (backup,
identify, flash, verify) to those lights. A USBasp is on its way, and an attiny1634 and an attiny85
light are available for testing.

## What Changes

- **Hardware spike first.** Desk research (2026-12-07) settled the questions that documents can
  answer: other projects already drive a USBasp over WebUSB
  ([avrdude-webassembly](https://github.com/gaetanlhf/avrdude-webassembly),
  [DigiISP](https://github.com/marcocarnut/DigiISP)), and avrdude's part database lists no serial
  number for attiny85 or attiny1634. Before any implementation, a spike on both lights answers
  what only the hardware can:
  - Can WebUSB open the kit's USBasp: on Linux with a udev rule for `16c0:05dc`, and on Windows with
    the WinUSB driver? Chrome on Windows reaches only WinUSB-bound devices, while many USBasp guides
    install libusb-win32 through Zadig.
  - Do reading and writing work on both lights at the kit's fixed SCK? (Battery out, the USBasp
    powers the driver, as for every light.) The Hank kit's firmware is old: avrdude reports "cannot set sck period" and flashes anyway.
  - How does the old firmware answer SETISPSCK and GETCAPABILITIES (error, stall or silence)?
  - What does a pogo contact failure look like ("target doesn't answer" in avrdude), so the page can
    name it and suggest pressing the adapter on and retrying?

  Implementation starts only if the spike passes. If WebUSB cannot reach the USBasp on a platform,
  the page says so for that platform instead of offering a path that fails.

  **Spike, part 1 (2026-12-10, Windows 11, Chrome, Hank kit USBasp, no light attached):**
  - Without a driver (Device Manager code 28) Chrome's device chooser does not list the USBasp at
    all ("no compatible devices found"), and avrdude 8.3 cannot find it either.
  - After binding WinUSB with Zadig, avrdude 8.3 talks to the USBasp, and Chrome opens it, selects
    configuration 1 and claims interface 0. WebUSB on Windows works, but WinUSB is mandatory.
  - avrdude reports "cannot set sck period; please check for usbasp firmware update" (old firmware)
    and, without a target, "program enable: target does not answer (0x01)".

  Still open (part 2, with the lights attached): the firmware's answers to GETCAPABILITIES and
  SETISPSCK, the signatures and fuses read over WebUSB compared with avrdude, and the same on
  attiny1634. Until then the design works with the expected values as assumptions.
- **Two stages.** Stage 1 is the read path: connect over USBasp, read the signature, back up
  (flash, EEPROM, fuses, lock bits) and identify the firmware, the same way as for UPDI lights.
  Nothing is written to the light in stage 1. Stage 2 adds erase, flash and verify, after spike
  part 2 has passed.
- **The device the user picks decides the protocol.** A serial port speaks UPDI, a USBasp speaks
  ISP. The page does not probe or guess: Web Serial and WebUSB have separate choosers, and on
  Windows each sees only its own devices. A device the user already granted and that is plugged
  in is reconnected without a chooser.
- **Own USBasp driver, not avrdude in WebAssembly.** The USBasp protocol is about ten vendor control
  requests (connect, 4-byte ISP transmit, read and write flash and EEPROM, set long address, set SCK,
  capabilities). A small TypeScript driver fits the page's programmer interface and keeps progress
  and errors in the page's hands. avrdude compiled to WebAssembly was considered and left out: it is
  GPL-2.0 while this project is MIT, it needs `SharedArrayBuffer` and so cross-origin isolation
  headers that GitHub Pages does not set, and the page would have to drive a command line and parse
  its output. The driver is written from the protocol's documented behaviour, not from avrdude's code.
- **Flash ISP lights over a USBasp.** A second connect key, "USBasp (ISP)", next to the serial
  UPDI adapter. The guided workflow stays the same: connect, backup, identify, offer the update,
  flash, verify. Only flash is written. Fuses and lock bits are read and saved, never written. A
  device whose lock bits prevent reading is reported as locked, like a locked UPDI device.
- **Backups of ISP lights are kept by model.** attiny85 and attiny1634 have no factory serial number
  (avrdude knows only flash, EEPROM, low/high/extended fuse, lock and SRAM for them), so a light
  cannot be recognised. Their backups are kept in the browser library under MCU plus the model number
  of the firmware read (for example "model 0113"), one entry per model. Such an entry can hold backups
  of several lights of that model and cannot be named. A backup without a model number (no version
  string, empty flash) is ZIP only. Matching lights without a serial by hand is left out on purpose.
- **Catalog.** attiny85 and attiny1634 entries become flashable in the browser over a USBasp
  instead of download-only. They are marked experimental until the spike has passed on that MCU.
- **Adapter and driver guidance.** The page no longer says that USBasp kits do not work. It says which
  adapter each light needs: UPDI lights a serial UPDI adapter, ISP lights a USBasp. For the USBasp it
  explains browser access per platform: a udev rule on Linux, and the WinUSB driver on Windows (Zadig;
  without it the chooser stays empty, so the page explains this before the chooser opens),
  with the note that avrdude 7 or newer works with WinUSB while avrdude 6 needs libusb-win32. A
  connection that fails because the target does not answer is reported as a likely pogo contact
  problem, with "press the adapter on and try again".

## Capabilities

### New Capabilities
- `isp-flashing`: connecting to an ISP light through a USBasp over WebUSB, reading its signature,
  flash, EEPROM, fuses and lock bits, chip erase, writing and verifying flash, and the adapter and
  driver guidance for USBasp.

### Modified Capabilities
- `updi-flashing`: the guided workflow, status line and start over apply to both adapters (the link
  reads "USBasp connected" for ISP), and the adapter guidance no longer says that USBasp kits do not work.
- `firmware-catalog`: attiny85 and attiny1634 entries are classified as browser-flashable over a
  USBasp instead of download-only.
- `firmware-identification`: the MCU of an ISP light is identified from its ISP signature, and no
  serial number is read for ISP lights.
- `device-backup`: the backup of an ISP light contains flash, EEPROM, fuses and lock bits (there is no
  user row), and its metadata has no serial number.
- `backup-library`: ISP backups are stored in a model group (MCU plus model number) instead of per
  chip; a model group has no name, and the overview shows it by its model.

## Impact

- `src/workflow/programmer.ts`: the `Programmer` interface reads by memory section instead of by
  data-space address, because ISP has separate commands per memory. The UPDI programmer is adapted to it.
- New USBasp programmer over WebUSB, with a fake for tests and a `?fake=attiny1634` dev path.
- `src/workflow/memory-map.ts` and `src/lib/mcu.ts`: memory maps and signatures for attiny85
  (1E 93 0B, 8 KiB flash in 64-byte pages, 512 B EEPROM) and attiny1634 (1E 94 12, 16 KiB flash in
  32-byte pages, 256 B EEPROM), from avrdude's part database and the datasheets, checked in the spike.
  Neither has a user row; fuses are low, high and extended fuse plus lock bits.
- Wizard: the second connect key, link wording, adapter and driver hints, and the locked state for ISP.
- Catalog classification, README support table and adapter section.
- Backup library: a second key form `<mcu>:model-<model>` for ISP lights, stored chips with a null
  serial, export and import of such entries, and the overview row for a model group (D8).
- No new dependencies. WebUSB is in Chromium-based browsers, the same browsers as Web Serial, and like
  Web Serial it needs a secure context (HTTPS or localhost).
