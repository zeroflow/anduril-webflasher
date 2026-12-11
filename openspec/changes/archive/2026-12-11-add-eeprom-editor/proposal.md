# Proposal

## Why

Anduril keeps a light's settings (ramp floors and ceilings, thermal limit, aux LED modes, channel
modes, …) in EEPROM, and the only way to change them is the button UI, one click sequence per value.
The page already reads the whole EEPROM in every backup but never writes it. An exploration and a
spike (2026-12-11, `docs/ideas/eeprom-editor.md`) showed that the byte layout of these settings can
be generated per firmware build, so the page can show them by name and write them back safely.
This change is phase 1: read, modify, write, on the firmware that is on the light.

## What Changes

- **Layout per catalog entry.** At ingest, each release is built from the upstream source at its tag
  with debug info. For every entry whose build is byte-identical to the published hex, the catalog
  stores a layout: where the config starts in EEPROM, the name, offset, type and length of each field
  of Anduril's `Config` struct, and the build's default values. Entries whose build does not match
  get no layout and are reported, as unmatched files are today.
- **Exact build match.** The editor offers writing only when the flash read in the session backup
  matches a catalog hex that has a layout, byte for byte over the bytes the hex defines. A matching
  version string alone is not enough, because vendor builds can share model number and date with a
  release but use other build options.
- **Settings shown by name.** For a matched light the page shows every config field by its name with
  its current value. If the EEPROM does not start with Anduril's marker byte (settings never saved),
  the page shows the build's defaults and says so.
- **Editing, phase 1.** Values are edited as numbers, checked only against their type (`uint8_t`
  0–255, `int8_t` −128–127, `uint16_t` 0–65535). No ranges, labels or grouping yet.
- **Safe write.** Writing needs a backup of the light from this session, kept in the backup
  library or saved as ZIP like any other backup. Before writing, the page lists every changed field
  with old and new value and writes only after the user confirms. It writes only the changed bytes
  (plus the marker when it was missing), reads the EEPROM back and compares the result with what was
  intended.
- **Unknown builds are read-only.** Without an exact match the page shows the raw EEPROM read-only,
  says why it cannot edit it, and offers a link that opens a GitHub issue with model number, version
  string, MCU, flash checksum and the EEPROM bytes filled in.
- **EEPROM write on both protocols.** UPDI (attiny1616, avr32dd20) through WebUPDI's existing NVM
  EEPROM write, ISP (attiny85, attiny1634) through the USBasp EEPROM write request. The USBasp
  write is implemented but not confirmed on hardware, so ISP lights show their settings
  read-only in this phase.
- **Not in this change:** undo (restore the EEPROM from the backup before the edit), carrying
  settings across a firmware update, favourite settings, value ranges, readable labels, grouping and
  help texts. The rule that an update never restores EEPROM stays.

## Capabilities

### New Capabilities
- `eeprom-editing`: reading Anduril settings from a light's EEPROM by name, editing them and writing
  them back to the same firmware, including when editing is refused and how a write is guarded and
  verified.

### Modified Capabilities
- `firmware-catalog`: entries gain an EEPROM layout generated from a reproducible build of the
  release; entries without one are reported.
- `device-backup`: the requirement "EEPROM is not restored automatically" gains an explicit
  carve-out: a deliberate same-firmware settings write by the user is allowed after a backup, while
  updates still never write EEPROM.
- `isp-flashing`: "ISP lights are flashed and restored like UPDI lights" says flashing never writes
  EEPROM; it is reworded so that this holds for flashing and restoring, and the settings write is
  the one EEPROM write.

## Impact

- **Ingest** (`scripts/ingest.ts`, `scripts/ingest-lib.ts`, `.github/workflows/ingest.yml`): new
  build step with the upstream AVR toolchain and Atmel DFPs in a Docker container (DFPs cached),
  ELF/DWARF reading with pyelftools inside that container, a `layouts/` directory per release,
  longer ingest runs. Already ingested releases are re-ingested with `--force`.
- **Catalog types** (`src/lib/manifest.ts`, `src/lib/catalog.ts`): optional layout reference per entry.
- **Programmers** (`src/workflow/programmer.ts`, `updi-programmer.ts`, `usbasp-programmer.ts`,
  `fake-programmer.ts`): new `writeEeprom`.
- **Workflow and UI** (`src/workflow/machine.ts`, `src/ui/wizard-view.ts`, new editor model and
  view): build match, editor state, diff confirm, write and verify phases.
- **Docs**: guide section on editing settings; `docs/ideas/eeprom-editor.md` stays the background.
