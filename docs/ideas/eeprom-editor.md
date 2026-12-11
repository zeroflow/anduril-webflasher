# Idea: edit a light's Anduril settings in the browser

Status: explored 2026-12-11 (`/gsd-explore`), spike done the same day (see below). Taken up
by the OpenSpec change [`add-eeprom-editor`](../../openspec/changes/add-eeprom-editor/) (phase 1).

## Question
Can the page read a light's EEPROM, show its Anduril settings by name, let the user
change them and write them back, safely, without a reflash?

## Phase 1 scope (decided 2026-12-11)
- **Read, modify, write** the settings of the firmware that is on the light. Same build
  before and after; no migration between builds or releases.
- **Named settings**, not a hex grid. The layout (offsets, sizes, types) comes from the
  firmware build, per catalog entry. Labelled values (`off`, `blink`, …) only where they
  come cheap; ranges and labels are a later UI/UX phase.
- Validation in phase 1 is by type only (`uint8_t` 0–255, `int8_t`, `uint16_t`).
- **Unknown builds are read-only.** If the version string in flash does not lead to a
  catalog entry with a layout, the page does not offer to write. It offers to open a
  GitHub issue with model number, version string, MCU and the raw EEPROM prefilled.
- **Write safety net:** a backup right before the write (stored in the library like any
  other state), a confirm step that shows the diff ("ramp ceiling 150 → 120"), and a
  read-back compare after the write.
- This is the first EEPROM write the page does. `device-backup` says EEPROM is never
  restored during an update; that rule stays, a deliberate same-firmware edit is a
  separate path.

## Later phases (not phase 1)
- Undo: restore the EEPROM from the backup taken before the edit.
- Migration: carry settings across a firmware update (fields move, appear, disappear).
- Favourite settings / presets applied to several lights.
- Ranges, labels, grouping and help text per field (hand-written metadata keyed by field
  name; offsets stay generated).

## Findings: Anduril source (2026-12-11, ToyKeeper/anduril main 5fd2055 and tag r2026-10-26)
- User config is one struct, `Config cfg`, with fields switched by build `#define`s.
  `EEPROM_BYTES = sizeof(Config)`; save and load copy the struct byte by byte.
  (`ui/anduril/load-save-config-fsm.h`, `ui/anduril/load-save-config.c`, `fsm/eeprom.c`)
- EEPROM layout: `[EEP_START] = 0xA5` marker, then the struct. No checksum, no version or
  size byte. Wrong marker: the firmware ignores EEPROM and runs on compiled-in defaults.
  (`fsm/eeprom.h:56`, `fsm/eeprom.c`)
- Wear-levelling covers only `memorized_level` and only with `START_AT_MEMORIZED_LEVEL`;
  then the config moves to `EEPROM_SIZE/2`. At r2026-10-26 no `hw/` target defines it, so
  `EEP_START = 0` for every release build. Still read `EEP_START` per build, not assume it.
- Flash identifies a build only by the version string `MODEL.DATE`; no option flags.
  (Only partly checked: the research grepped `PROGMEM` symbols, not the whole flash.)
- Defaults are macros spread over `config-default.h` and per-model `hw/**/anduril.h`;
  no min/max table found. Range checks are scattered through the UI code (not
  exhaustively searched).

Consequences:
1. The catalog is the only source of a layout. A blob read under the wrong layout looks
   just as valid, which is why unknown builds stay read-only.
2. A light whose settings were never saved has no valid marker. The editor then shows
   the build's defaults, and its first write is the whole struct plus the marker.

## Spike: layout from the build (2026-12-11)
Built at tag `r2026-10-26` in Docker `ubuntu:26.04` with the upstream CI toolchain
(`gcc-avr` 14.3.0, `./make dfp`, `bin/build.sh`, which already passes `-g`):
`hw/hank/lume-x1/anduril.h` (0281, avr32dd20) and
`hw/fireflies/lume-x1/attiny1616/anduril.h` (0461, attiny1616).

- **Reproducible.** Each hex equals the release hex except 7 bytes: the version date
  (`1969070` from the unreleased `version.h` vs `2026106`). So a layout taken from our
  build applies to the published hex.
- **DWARF gives the layout.** `struct Config` (65 bytes in both builds) with every
  member's offset, size and type via pyelftools. No padding (offsets are contiguous),
  one `uint16_t` (`channel_modes_enabled` at 17), one `int8_t` (`therm_cal_offset` at 54),
  arrays such as `ramp_floors[3]` and `channel_mode_args[9]`. The two builds share
  the same field list here, but the defaults differ (`ramp_style` and `ramp_floors[0]`
  at offset 0 and 2, `aux_while_on` at 60).
- **Defaults are in flash.** `cfg` lives in `.data`; its 65-byte initializer appears
  exactly once in each release hex (lume-x1 at `0x35b8`, lume-x1 attiny1616 at `0x35ce`).
  It can be located from the ELF (`.data` load address + `cfg` symbol offset), or read from
  the ELF's `.data` directly at ingest time.
- **Hardware cross-check.** The Stellar X4 EEPROM read on 2026-12-07
  (`A5 00 01 01 0A 0A 82 82 6E …`, see [backup-storage](backup-storage.md)) matches
  marker at 0, struct from 1, with values in the same pattern as the attiny1616 defaults
  (`01 01 01 0A 0A 82 82 6E`).

So ingest can produce a per-entry `layout.json`: `eepStart`, `size`, fields
`{name, offset, type, count}`, and `defaults` (hex). The cost is a full Anduril build per
release in CI (DFP download + ~90 builds), not just unzipping the release.

Open points:
- Field names are C identifiers (`ramp_stepss`, `auxrgb_off_mode`); readable labels are
  the UI/UX phase.
- Builds before a given release may use a different struct; each release is built at its
  own tag, so this is handled per release, but older releases need their own ingest run.
- Build time and DFP download in the ingest workflow (cache `arch/dfp` as upstream does).

## Hardware spot check (2026-12-11)

First settings write on real hardware, with the editor of change add-eeprom-editor (dev
instance, UPDI adapter):

- **Light:** Lume X1 (avr32dd20). Its flash matched the release hex of `hank-lume-x1` in
  r2026-10-26 byte for byte, so the editor offered the settings.
- **Change:** `auxrgb_off_mode` 16 → 15. The page wrote it, read the EEPROM back and reported
  the write as verified.
- **On the light:** after disconnecting, the aux LEDs in Off changed from low red to off. That
  is what 15 means: the byte is `(pattern << 4) + colour` (`ui/anduril/aux-leds.h`,
  `auxrgb_cfg_byte`), so `0x10` is low (1) red (0) and `0x0F` is off (0) with colour 15.
  The firmware read the new value at boot; the write landed on the right byte.
- **Lesson for the UI phase:** a raw number hides this encoding (16 → 15 reads like "one
  colour on", but it is "off"). Packed fields such as `auxrgb_off_mode` and
  `auxrgb_lockout_mode` need pattern and colour as two choices.

The maintainer accepted this spot check in place of the full check of task 6.1 (DA1K,
`ramp_ceils[0]`, power cycle, second read with the page).
