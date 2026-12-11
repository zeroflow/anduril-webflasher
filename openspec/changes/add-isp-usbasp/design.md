# Design

## Context

See proposal.md for motivation, the spike results so far and the two stages. This design covers
stage 1 (connect, backup, identify over a USBasp) in detail and stage 2 (erase, flash, verify) only
where stage 1 has to prepare for it.

The workflow is built around UPDI today:

- `Programmer` (`src/workflow/programmer.ts`) reads by data-space address. `connect()` returns
  UPDI's SIB family and NVM version.
- `machine.ts` reads the serial number, backup sections and fuses through `prog.read(address, size)`
  with addresses from `MEMORY_MAPS`, which only has `UpdiMcu` keys and requires a user row and a serial.
- `mcuForSignature` knows only the UPDI MCUs, and `main.ts` creates the programmer with
  `requestUpdiProgrammer()` (Web Serial).
- `identify()` works on the backup's flash (`extractVersion`) and the detected MCU. It is
  independent of the transport. An entry that is not browser-flashable comes out as `not-flashable`,
  which shows the model and offers the download.

ISP has no data space. Flash, EEPROM, fuses, lock bits and signature are separate commands, so the
workflow must ask the programmer for a memory section instead of an address.

## Spike results

Part 1 (2026-12-10) is in proposal.md. Part 2 (2026-12-11, Windows 11, Chrome, Hank kit USBasp with
old firmware, Emisar D4v2 with attiny1634, battery out), browser read through WebUSB console probes
compared with `avrdude 8.3 -c usbasp -p t1634`:

| item              | browser            | avrdude              |
|-------------------|--------------------|----------------------|
| signature         | 1E 94 12           | 1E 94 12             |
| fuses low/high/ext| e2 de ff           | e2 de ff             |
| lock              | ff (not locked)    | ff                   |
| flash             | 16384 B in 8.3 s   | 9162 B in 9.6 s (raw output drops trailing FF) |
| EEPROM            | 256 B in 0.12 s    | 256 B in 0.41 s      |

The first 9162 flash bytes are identical and the remaining browser bytes are all `FF`; the EEPROM is
identical. GETCAPABILITIES and SETISPSCK answered `ok` with 0 bytes. ENABLEPROG answered 1 right after
CONNECT and 0 after a 20 ms pause. A device granted earlier was returned by `getDevices()` on the same
origin without a chooser. attiny85 is still open (task 7.1).

Through the implemented page (task 7.2, 2026-12-11, same setup): the backup ZIP of the 0113 light
(`202112130113`) has flash and EEPROM byte-identical to the avrdude dumps above, fuses `e2 de ff` and
lock `ff`. A second attiny1634 light, an Emisar D4v2 with boost driver, identifies as `0273`
noctigon-dm11-boost (`0273.2024-04-20`), which is the firmware it is meant to run.

## Goals / Non-Goals

**Goals:**
- A USBasp light goes through connect, backup and identify like a UPDI light, on Windows (WinUSB),
  Linux (udev rule) and macOS.
- The `Programmer` interface fits both protocols, and the UPDI path behaves exactly as before.
- Stage 1 tests run against a fake ISP programmer, without hardware.

**Non-Goals:**
- Writing anything to an ISP light in stage 1: no chip erase, no flash, no fuse or lock bit writes.
  A locked ISP light is reported as locked, with no erase offered yet.
- Auto-detection by probing: the page never opens a device the user did not pick or grant.
- Firmware updates for the USBasp itself, or slow-SCK jumper handling.
- Other ISP programmers (USBtinyISP, STK500 over serial). The transport split keeps them possible later.

## Decisions

### D1: The chosen device decides the protocol

```
"Connect" click
   |
   +-- usb.getDevices() (16c0:05dc)  +  serial.getPorts()     already granted and plugged in
         |
         +-- exactly one  --> USBDevice -> UsbaspProgrammer,  SerialPort -> UpdiProgrammer
         +-- none / both  --> two keys: "UPDI adapter (serial)" | "USBasp (ISP)"
                              each opens its own chooser
```

`deps.programmer` in the machine stays one factory function. `main.ts` passes a factory that either
reuses a granted device or receives the user's key choice. The machine only sees a `Programmer`.
- *Alternative:* one key that tries both APIs. Rejected: one user gesture opens one chooser, and on
  Windows the two APIs never see the same device, so there is nothing to try.
- *Alternative:* derive the protocol from the light model. Rejected: the model is only known after
  reading the flash.

### D2: `Programmer` reads by section

```ts
interface ConnectResult {
  protocol: 'updi' | 'isp';
  locked: boolean;
  signature: Uint8Array | null;
  /** UPDI only (SIB), shown for locked and unsupported UPDI devices. */
  family?: string; nvm?: string;
}
interface Programmer {
  connect(): Promise<ConnectResult>;
  readSection(section: Section, mcu: Mcu, offset: number, size: number): Promise<Uint8Array>;
  readSerial(mcu: Mcu): Promise<Uint8Array | null>;   // ISP: always null
  readSignature(): Promise<Uint8Array>;
  chipErase(): Promise<void>;                          // ISP: stage 2
  writeFlashPage(address: number, page: Uint8Array): Promise<void>;  // ISP: stage 2
  disconnect(): Promise<void>;
}
```

`Section` gains `lock`. The UPDI user row stays a UPDI-only section. `UpdiProgrammer.readSection`
maps the section to a data-space address through `MEMORY_MAPS`, so the reads on the wire stay the
same. The machine no longer calculates addresses. It loops over the sections that the MCU's memory
map lists, so the backup of an ISP light leaves out the user row by itself.
- *Alternative:* emulate a data space for ISP (fake addresses per section). Rejected: it hides
  real differences, such as the missing user row and the ISP fuse layout, behind invented numbers.

### D3: MCU table and memory maps for ISP

`src/lib/mcu.ts` gains `ISP_MCUS = ['attiny85', 'attiny1634']` and an `Mcu` union. `Flashable` gains
`'isp'`. `memory-map.ts` keeps maps per MCU with optional `userrow` and `serial`.

| MCU        | signature | flash               | EEPROM | fuses          | lock |
|------------|-----------|---------------------|--------|----------------|------|
| attiny85   | 1E 93 0B  | 8 KiB, 64 B pages   | 512 B  | low, high, ext | 1 B  |
| attiny1634 | 1E 94 12  | 16 KiB, 32 B pages  | 256 B  | low, high, ext | 1 B  |

Values come from avrdude's part database and the datasheets. attiny1634 was confirmed in spike part 2
(see "Spike results"); attiny85 is still an assumption.
A fuse section is 3 bytes (low, high, extended) in this order.

In stage 1 the catalog keeps ISP entries download-only (`isBrowserFlashable` unchanged), so
`identify()` returns `not-flashable` for an identified ISP light: the page names the model and its
version, and offers the hex as a download. Stage 2 classifies them as `'isp'`.

### D4: USBasp driver over WebUSB

Vendor control transfers to the device, from the protocol (request numbers as the USBasp firmware
defines them):

| request | name           | use                                                      |
|---------|----------------|----------------------------------------------------------|
| 1       | CONNECT        | drive the ISP lines, before ENABLEPROG                   |
| 2       | DISCONNECT     | release the ISP lines; always on disconnect              |
| 3       | TRANSMIT       | one 4-byte ISP instruction: wValue = b0 + b1<<8, wIndex = b2 + b3<<8; answer in byte 3 |
| 4       | READFLASH      | wValue = address, wLength = count                        |
| 5       | ENABLEPROG     | 1 byte answer: 0 = in programming mode, 1 = no answer    |
| 7       | READEEPROM     | as READFLASH                                             |
| 10      | SETISPSCK      | optional; old firmware answers `ok` with 0 bytes         |
| 127     | GETCAPABILITIES| optional; fewer than 4 bytes or an error means "no extras" (old firmware answers `ok` with 0 bytes) |

Signature, fuses and lock bits are read with TRANSMIT: signature `30 00 0i 00`, low fuse
`50 00 00 00`, high fuse `58 08 00 00`, extended fuse `50 08 00 00`, lock `58 00 00 00`. Flash and
EEPROM are read in blocks of at most 200 bytes, as avrdude does. 16 KiB needs no SETLONGADDRESS.

After CONNECT the target needs time to come out of reset: in spike part 2, ENABLEPROG right after
CONNECT answered 1 and after a 20 ms pause answered 0. The driver waits 50 ms after CONNECT and, when
ENABLEPROG answers 1, sends DISCONNECT and tries again with pauses of 100 ms and 300 ms. Only when
the last attempt also answers 1, `connect()` throws.

ENABLEPROG ≠ 0 after all attempts throws `NoDeviceError` with the pogo hint ("press the adapter on and try again"),
the same error path as a UPDI device that does not answer. A transfer failure during a read is a lost
connection, as for UPDI.

Reading takes time: in the spike, 16 KiB of flash took 8.3 s and 256 B of EEPROM 0.12 s (avrdude:
9.6 s and 0.41 s). The backup reports progress per block, so the progress bar moves during the read.

Locked: if the lock byte shows read protection, `connect()` reports `locked: true`. Read
protection is lock mode 3 (LB1 = LB2 = 0); lock mode 2 (LB2 = 0, LB1 = 1) only disables
programming and the memory can still be read, so it is not reported as locked in stage 1. In stage 1 the page then names the light as locked and stops there.

The driver is written from the protocol, not from avrdude's or the USBasp firmware's code.
- *Alternative:* avrdude in WebAssembly. Rejected in the proposal (licence, cross-origin isolation).

### D5: Fake and dev path

`FakeProgrammer` gets an ISP mode chosen by MCU: `?fake=attiny85` and `?fake=attiny1634` give a
sectioned in-memory light with signature, fuses, lock byte and no serial. The existing flags
(`locked`, `absent`, `slow`, `model`, `date`, `eeprom`) apply as well. Machine tests run the read path
for both protocols on the fake.

### D6: Driver guidance before the chooser

The "USBasp (ISP)" key carries a short note per platform: Windows needs WinUSB (Zadig), because
without it the chooser stays empty (spike part 1); Linux needs the udev rule for `16c0:05dc`. When the
user closes an empty chooser, the page shows the same note again, instead of staying silent as it does
for a cancelled serial chooser.

### D7: Legacy Anduril version format

The attiny1634 light in the spike carries `202112130113\0` at flash offset `0x70`: build date
`20211213` followed by model number `0113`, without a dot. Anduril builds of that time store the
version this way, on ISP and on UPDI lights. `extractVersion` learns this format in addition to
`<model>.<YYYY-MM-DD>`. Because twelve digits match more easily by accident than the dotted form, a
legacy match counts only if the date is a valid calendar date and the model number is listed in the
selected release (with or without hex). A legacy candidate is shown with its build date as
`YYYY-MM-DD`, like a dotted one.
- *Alternative:* fall back to manual selection for old firmware. Rejected: the model number is in
  the flash, and manual selection would make the user blink it out with Version Check.

### D8: ISP backups grouped by model

Decided after the page check: ISP backups are kept in the library, grouped by model. The library
key (`libraryKey` in `src/lib/library.ts`) is `<mcu>:<serial>` as before, and for an ISP MCU without a
serial `<mcu>:model-<model number>`, with the model number of the backup's version string. A stored
chip of this kind has `serial: null` and `modelNumber` set. Nothing changes for UPDI chips; a UPDI
chip whose serial could not be read is still not stored.

- One entry per MCU and model collects the backups of every light of that model; states stay
  deduplicated by content, so lights with different EEPROM content show as separate states.
- A model group has no free name: it is not one light. Its name is the catalog name of its model,
  shown as in the device readout ("hank noctigon-dm11-boost", vendor set apart), looked up in the
  selected release (`OverviewModel.setModels`); a model not in that release shows as "model 0273".
  `rename` refuses a model group; the overview shows "none, grouped by model" as serial and no name field.
- The key needs the backup's model number, so the connected ISP light has a library entry only
  after its backup is read. Without a model number (no version string, empty flash) the backup is
  not stored; the page says so and the ZIP remains.
- Export writes the group with `serial: null` and `modelNumber`, in a folder `<mcu>_model-<model>`;
  import of an export or a single ISP backup ZIP lands in the same group.
- No restore from the overview for a connected ISP light in stage 1 (read only).
- *Alternative:* keep ISP backups ZIP only (the stage-1 plan). Rejected by the user: the backups
  should be found in the browser again. *Alternative:* let the user match lights by hand. Rejected
  as too much UI for lights that cannot be told apart anyway.
- Reflashing an ISP light with another model's firmware moves its later backups to that model's group.

## Risks / Trade-offs

- [Assumed attiny85 values are wrong on the real chip] → the attiny85 check (task 7.1) compares the
  page's read byte for byte with avrdude before attiny85 leaves `EXPERIMENTAL_MCUS`.
- [The 20 ms reset pause differs between lights or USBasp clones] → the driver retries with longer
  pauses (D4) before it reports a contact problem.
- [The old firmware's fixed SCK is too fast for a target clocked at 1 MHz] → not seen on the
  attiny1634 light; if attiny85 lights show it, the page explains the slow-SCK jumper.
- [attiny85 is not checked on hardware] → the hardware check was skipped by user decision
  (2026-12-11): the USBasp path is assumed good enough for the family after the attiny1634 checks.
  attiny85 (and attiny1634) stay marked experimental; removing the mark is a later change.
- [A legacy version match is a false positive] → valid date and catalog model required (D7).
- [Changing `Programmer` breaks the UPDI path] → the UPDI programmer keeps its wire behaviour; the
  existing UPDI machine tests must pass unchanged apart from the interface calls.
- [Switching to WinUSB breaks avrdude 6 for the user] → the guidance says so; avrdude 7 and newer
  work with WinUSB (confirmed with 8.3 in the spike).
- [Chrome keeps the USBasp claimed while the page is open, so avrdude cannot use it] → disconnect
  releases the interface and closes the device; the page says to close the tab if avrdude reports busy.

## Migration Plan

No data migration. Stage 1 ships with the USBasp key marked experimental; ISP entries stay
download-only, so nothing can be written to an ISP light. Rollback is removing the key.
