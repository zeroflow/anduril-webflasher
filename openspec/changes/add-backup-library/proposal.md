# Proposal

## Why

Every connect produces a full backup, and today the only way to keep it is to download
five files (four Intel HEX plus `_backup.json`). With several lights and repeated
sessions the download folder fills with hundreds of near-identical files, and finding
"the backup of this light" means reading file names. Both UPDI MCUs carry a factory
serial number in the signature row (confirmed on hardware on 2026-12-07), so the page
can recognise a specific chip and keep its backups for it in the browser.

The same serial number closes a gap in the reconnect rule: today a reconnect keeps the
session backup when MCU and signature match. The signature only names the chip type,
so a different light with the same MCU inherits the backup of the previous one.

## What Changes

- Read the serial number from the signature row at connect (avr32dd20: 16 bytes at
  `0x1110`; attiny1616: 10 bytes at `0x1103`). The chip is identified by MCU plus serial
  number. It is shown in the device readout and written to the backup metadata.
- New backup library in browser storage (IndexedDB), organised by chip:
  - every completed backup is stored automatically, deduplicated by content: a backup
    whose four sections equal a stored state of the same chip only updates "last seen";
  - section data is stored once per SHA-256, shared across states and chips;
  - each chip can be given a free name (suggested: the identified model name);
  - when a known chip connects, its stored states are listed with date, model,
    version and "empty" marker; each can be downloaded or restored (flash only);
  - states and chips can be deleted by the user; nothing is deleted automatically;
  - the page asks for persistent storage and shows whether it was granted.
- Backup download becomes one ZIP per backup (four Intel HEX files plus
  `backup.json`) instead of five separate files. The file name uses the chip name if
  set, otherwise the model number as today.
- "Export all" downloads the whole library as one ZIP; importing that ZIP, or a single
  backup ZIP, adds its states to the library.
- Restore from a file accepts the backup ZIP (MCU and checksums from `backup.json`,
  checked before writing) in addition to the flash `.hex` named as today.
- **BREAKING (behaviour):** a reconnect keeps the session backup and selected hex only
  if the serial number is the same. A different chip starts a new session with its own
  backup.
- Unchanged: a fresh, complete backup is still read before any write; the library
  never replaces it. EEPROM and fuses are still never written.

## Capabilities

### New Capabilities
- `backup-library`: keeping backups in browser storage per chip, deduplicated, with
  chip names, listing for a reconnected chip, restore and download from the library,
  deletion, export and import, and persistent-storage handling.

### Modified Capabilities
- `firmware-identification`: identifies the individual chip by its factory serial
  number in addition to the MCU type, and shows it in the device readout.
- `device-backup`: backup metadata records the chip serial number; the backup is
  downloaded as one ZIP; restore accepts the backup ZIP besides the flash hex.
- `updi-flashing`: recovery after an interrupted write keeps the session only for the
  same chip (serial number), not for any chip of the same type.

## Impact

- Code: `src/workflow/programmer.ts`, `updi-programmer.ts`, `fake-programmer.ts` and
  `src/dev-fake.ts` (serial number read), `src/workflow/machine.ts` (chip identity,
  reconnect check, library hooks, ZIP restore), `src/lib/backup.ts` (ZIP and metadata),
  new library module over IndexedDB, `src/ui/wizard-view.ts` (library list, name,
  export/import).
- Dependency: `fflate` moves from `devDependencies` to `dependencies` for ZIP in the
  browser.
- Browser storage: data stays local to the browser profile and can be evicted unless
  persistent storage is granted; export is the way to keep or move it. Serial numbers
  never leave the browser except in files the user downloads.
- Assumption, not yet verified on hardware: serial numbers are stable across reads and
  unique between two chips of the same type.
- Backups downloaded before this change (separate `.hex` files) stay restorable as
  flash hex; they are not imported into the library.
