# Design

## Context

See proposal.md for the motivation. Stage 1 (`2026-12-11-add-isp-usbasp`) left the write path ready
on the workflow side and closed only at the edges:

- `Workflow.write()` (`src/workflow/machine.ts`) works per protocol already. It does chip erase, writes
  the non-empty pages with `writeFlashPage(address, page)`, reads the whole image back with
  `readSection('flash', …)` and compares the fuses with the backup. ISP flash starts at address 0 in
  `MEMORY_MAPS`, so the addresses fit.
- `flashBlocker()`, `requireCanWrite()` and `confirmEraseLocked()` refuse ISP with `ISP_READ_ONLY`.
  The wizard and the overview hide flash and restore for ISP (`readOnly`).
- `UsbaspProgrammer.chipErase()` and `writeFlashPage()` throw "not supported yet". `UsbDeviceLike`
  only has `controlTransferIn`.
- The manifest stores `flashable: 'updi' | 'download-only'`, set by `flashableFor()` at ingest. The
  r2026-10-26 manifest has 59 ISP entries as `download-only`. `isBrowserFlashable` needs `'updi'`.
- A connect with a session backup keeps the session only if the serial numbers match. ISP lights
  have none, so today every ISP reconnect starts a new session. After a failed write that would read
  a new backup of a half-written light.
- Backups of ISP lights with a model number are stored in their model group (stage 1, D8).
- Hardware: Hank-kit USBasp with old firmware (no SCK setting, empty `ok` for GETCAPABILITIES),
  Windows with WinUSB. Reading is checked on attiny1634 and matches avrdude byte for byte.

## Goals / Non-Goals

**Goals:**
- Writing goes through the existing `Workflow.write()` unchanged, so flash, verify, fuse check,
  failure handling and restore behave the same for both protocols.
- The writes on the wire are the ones avrdude sends to a USBasp, so the old Hank firmware takes them.

**Non-Goals:**
- EEPROM restore after flashing. Chip erase clears the EEPROM on these lights (EESAVE not
  programmed on the Hank fuses, high fuse `de`), the same as on the UPDI path. Anduril starts with
  its defaults.
- Writing faster with larger USB blocks than one page per transfer.

## Decisions

### D1: Chip erase as avrdude does it on a USBasp

`chipErase()` sends TRANSMIT `AC 80 00 00`, waits for the erase time and then enters programming
mode again (CONNECT, pause, ENABLEPROG with the stage-1 retries). This is the same order as
avrdude's `usbasp_spi_chip_erase` followed by `initialize`. The pause is 10 ms for attiny85
(datasheet tWD_ERASE 4.5 ms) and 20 ms for attiny1634 (9 ms), both with margin.
- *Alternative:* no new programming mode after the erase. Rejected: avrdude does it, and some
  parts leave programming mode after the erase.

### D2: Flash pages with WRITEFLASH, one page per transfer

`writeFlashPage(address, page)` sends a control OUT transfer, request `WRITEFLASH` (6), with the
page as data. The setup fields follow avrdude's `usbasp_spi_paged_write`:
- `wValue` = address.
- `wIndex` low byte = page size & 0xFF.
- `wIndex` high byte = block flags `FIRST | LAST` (1 | 2) + ((page size & 0xF00) >> 4).

With `LAST` the firmware writes the page and waits for it. The page sizes are 64 bytes (attiny85)
and 32 bytes (attiny1634), so each page fits in one transfer, below the 200-byte block of the
firmware. `UsbDeviceLike` gets `controlTransferOut`, and a status other than `ok` or a short write
is an error.
- *Alternative:* 200-byte blocks across page boundaries like avrdude. Rejected for now: fewer
  transfers, but the block-flag handling across pages is more to get wrong, and the time is
  dominated by the read-back verify anyway (16 KiB in about 8 s).

### D3: Unlocking a locked ISP light

`confirmEraseLocked()` accepts ISP. After the chip erase (D1) it reads the signature and the lock
byte again. If the lock byte still prevents reading, it reports the erase as failed. Otherwise it
continues as on UPDI: `lockedPath`, no backup, phase `ready`. The ISP texts of the locked state
offer the erase key with the existing confirmation.

### D4: No reconnect question for ISP lights

An ISP reconnect still starts a new session with a new backup, as in stage 1. The backup taken
before a write is stored in the light's model group (stage 1, D8). After a failed write and a
reconnect it is still listed there and can be restored with "restore flash" (with the confirmation of
D5). The half-written light's backup only adds another state, which the user can delete.
- **Recovery group** (added during apply, 2026-12-11; tightened after review): the model group only
  links to the light if the half-written flash still yields the same model number. It does not when
  the write fails before the page with the version string (offset 112 on 0273, page 3 of about 350),
  and when another model was being flashed. So a failed ISP write remembers the stored pre-write
  backup (`State.recovery`: chip id, content id, MCU, model number), if that backup is in the library;
  otherwise the page offers "save ZIP". A reconnect of the same MCU keeps it, including one that reads
  as locked or unsupported (bad contact). While it is set:
  - the wizard's library view and the overview's "restore flash" show the pre-write group, with a notice;
  - the backup read after the reconnect (of the half-written flash) is not stored, so it cannot be
    mistaken for a good state; it stays downloadable as a ZIP;
  - after the reconnect, "restore backup" restores the stored pre-write backup (asking first, D5),
    not the session backup.
  It ends with a verified write (also when only the fuse read after the verify fails), "start over",
  or a light with another MCU. A second failure keeps the first group. Asking before restoring also
  covers a different light of the same MCU.
- *Alternative:* ask "same light?" on reconnect and keep the session backup. Dropped after review:
  the library already keeps the earlier backup, so the question adds UI without adding safety.
- Gap: a backup that is not stored is lost on reconnect. That happens without a model number in
  the flash or with browser storage unavailable. The status line already shows "not kept", and
  "save ZIP" is offered as on UPDI lights whose serial cannot be read.

### D5: Restore sources and confirmation

The ISP gates in `requireCanWrite()`, `flashBlocker()` and the overview's `readOnly` go away.
`restoreImage()` already asks when the backup's serial is null or differs. That covers stored
model-group states and files for ISP. The text names the source ("stored backup of model 0273",
"file …") instead of "a chip with unknown serial number". `restoreSessionBackup()` writes without
asking, as today.

### D6: Catalog classification `isp`

`Flashable` becomes `'updi' | 'isp' | 'download-only'`. `flashableFor()` returns `'isp'` for ISP MCUs.
`isBrowserFlashable()` accepts `'updi'` and `'isp'` for verified entries. `entryStatus()` returns
`experimental` or `flashable` by `EXPERIMENTAL_MCUS` for both protocols. The status `isp`
("Download only") stays for other MCUs needing a programmer, if any appear. The detail text of a
flashable ISP entry says the light needs a USBasp.

The committed manifest is regenerated with `npm run ingest -- --tag r2026-10-26 --force`. The diff
must change only `flashable` of the 59 ISP entries. If the release zip cannot be fetched, a one-off
script sets the field from `flashableFor(mcu)` instead.
- *Alternative:* classify at runtime from the MCU and ignore the stored field. Rejected: the
  manifest is the catalog's single source, and older pages read the same file.

### D7: Fake and tests

`FakeProgrammer` in ISP mode erases (flash and EEPROM to `FF`, lock to `FF`) and writes pages, like
the UPDI mode. The tests:
- The USBasp mock checks the WRITEFLASH setup packing and the erase-then-reinit order.
- The machine tests cover flash and verify on ISP, a verify failure, a restore that asks, recovery from
  the model group after a reconnect, and unlocking a locked ISP light.

## Risks / Trade-offs

- [Old Hank firmware handles WRITEFLASH block flags differently] → the hardware check flashes the
  attiny1634 light and compares with avrdude. Fallback: 200-byte blocks exactly like avrdude.
- [A failed write leaves a light without working firmware] → the backup is mandatory before
  flashing. Restore of the session backup is offered after a failure, and after a reconnect the
  backup stays in the model group (D4).
- [Chip erase clears the EEPROM (Anduril settings)] → the same as the UPDI path and avrdude `-e`.
  The flash step already says that settings are reset to the firmware defaults.
- [attiny85 is not checked on hardware] → it stays experimental, by the user's decision on
  2026-12-11.

## Hardware check (task 5.1, 2026-12-11)

The attiny1634 light (Hank D4v2, model 0113, factory firmware `202112130113`) on the Hank-kit USBasp
with old firmware, Windows with WinUSB, through the page:

1. Back up, then flash `anduril.r2026-10-26.hank-emisar-d4v2.hex` (0113) and verify: the page verified.
   The avrdude dump afterwards (`avrdude -c usbasp -p t1634 -U flash:r:after.hex:i`, 11464 bytes) is
   identical to the release hex.
2. Restore the session backup: the page verified. The avrdude dump afterwards (9162 bytes) is identical
   to the avrdude dump taken in the stage-1 spike, before anything was written. It also matches the
   page's backup ZIP of 09:12 (all bytes beyond the dump are `FF`).

So WRITEFLASH with one page per transfer and `FIRST | LAST` works on the old Hank firmware, and so do the
chip erase and re-entering programming mode (D1, D2). The 200-byte fallback is not needed.
Timings: not measured; by feel, flashing and verifying take about as long as avrdude.

## Migration Plan

Ship with both ISP MCUs experimental. Rollback is reverting the change. The manifest field change
is backwards compatible for this page's own reader. An older cached page treats `isp` as not
browser-flashable, which is the old behaviour.
