# Design

## Context

See `proposal.md` for motivation and `specs/` for the required behavior.

Current state the design builds on:

- `machine.ts` reads all four sections at connect (`autoBackup`), hashes each section
  (SHA-256, `lib/hash.ts`) and keeps the result only in `state.backup`. A reconnect
  keeps the session when `mcu` and `signature` match (`machine.ts:221`).
- `lib/backup.ts` builds five files (four Intel HEX at offset 0 plus `_backup.json`);
  the UI offers them as separate links. `restoreFile` takes the MCU from the file name.
- `Programmer.read(address, size)` can read any data-space address, including the
  signature row; no programmer change is needed to get the serial number.
- `fflate` is already a dev dependency (used by `scripts/ingest.ts`).
- The SIGROW layout was read on hardware (see `docs/ideas/backup-storage.md`):
  avr32dd20 SERNUM 16 bytes at `0x1110`, attiny1616 SERNUM 10 bytes at `0x1103`.

## Goals / Non-Goals

**Goals:**
- The workflow (`machine.ts`) stays testable without a browser: storage is behind an
  interface with an in-memory fake, like `Programmer` / `fake-programmer.ts`.
- One file format for "a backup" everywhere: the single-backup ZIP is what a download
  produces, what restore accepts and what an export contains per state.
- No new runtime dependency besides `fflate`.

**Non-Goals:**
- Syncing the library between browsers or devices (export/import is the only path).
- Importing old separate `.hex` backups into the library.
- Restoring EEPROM, fuses or user row from the library.
- Flashing arbitrary hex files not named as backups of this page.

## Decisions

### D1: Serial number via the existing `read()`, region in the memory map
Add a `serial: Region` per MCU to `MEMORY_MAPS` (attiny1616 `0x1103`/10, avr32dd20
`0x1110`/16). `connect()` reads it right after the signature is accepted. The device in
state becomes `{ mcu, signature, serial: string | null }` (serial as uppercase hex without
spaces); `chipId = "<mcu>:<serial>"`. A read error or an all-`0xFF` / all-`0x00` result
gives `serial: null` ("not identified").
On the locked path the serial is read after the chip erase, once the device is unlocked.
- *Alternative:* a dedicated `Programmer.readSerial()`. Rejected: the offsets are device
  data, not protocol, and belong next to the other regions; the fake programmer then
  needs only a SIGROW image.

### D2: Reconnect check compares the chip, not the type
`machine.ts:221` compares `serial` in addition to `mcu`; `null` never matches. A
mismatch resets the session (as a first connect does) and sets a notice "a different
light is connected". The auto-backup then runs as usual.

### D3: Library behind an interface, IndexedDB implementation
`BackupLibrary` (in `src/lib/`) with: `chip(chipId)`, `states(chipId)`, `put(backup)`
returning `{ added | updated, state }`, `rename(chipId, name)`, `deleteState`,
`deleteChip`, `exportAll()`, `importZip(bytes)`, `persistence()`. The workflow gets it as
an optional dependency (`deps.library`); without one (tests, broken storage) nothing is
stored. A failing call sets a notice and never changes the backup or flash gating.
- *Alternative:* a wrapper library such as `idb`. Rejected: three stores and a handful
  of transactions are small enough for the raw API, and it keeps the bundle small.
- *Alternative:* Origin Private File System. Rejected: IndexedDB has wider support, and
  the data is small structured records plus byte arrays.

### D4: Three object stores, content-addressed sections
Database `anduril-webflasher`, version 1:

```
chips   key chipId          { chipId, mcu, serial, name|null, firstSeen, lastSeen }
states  key [chipId,contentId], index chipId
                            { chipId, contentId, firstSeen, lastSeen, signature,
                              modelNumber, versionString, flashEmpty,
                              sections: { flash|eeprom|fuses|userrow: { address, size, sha256 } } }
blobs   key sha256          { sha256, data: Uint8Array }
```

`contentId` = SHA-256 of the text `flash:<sha>\neeprom:<sha>\nfuses:<sha>\nuserrow:<sha>\n`,
so it depends only on the four section contents and not on time or chip. `put` runs in
one read-write transaction over all three stores: blobs are added only if missing, the
state is added or its `lastSeen` raised, the chip's `lastSeen` raised. Deleting a state
or chip removes blobs no longer referenced by any state (a scan of `states`, which is
small).
- *Alternative:* one record per backup with the bytes inline. Rejected: the same flash
  image (same firmware on many lights, or many settings states of one light) would be
  stored over and over.

### D5: ZIP layout
Single backup, file name `<name|model|empty|unknown>_<mcu>_<YYYYMMDD-HHMMSS>.zip`:

```
flash.hex  eeprom.hex  fuses.hex  userrow.hex   (Intel HEX, offset 0, as today)
backup.json   { tool, format: 2, createdAt, firstSeen, lastSeen, mcu, signature,
                serial|null, chipName|null, modelNumber, versionString, flashEmpty,
                sections: { <name>: { file, deviceAddress, size, sha256 } } }
```

`format: 2` marks the new layout; the old `_backup.json` had no `format`. The time in
the name is the state's `lastSeen` for library downloads and the read time for a fresh
backup. Export all, `anduril-webflasher-backups_<YYYYMMDD-HHMMSS>.zip`:

```
library.json   { tool, format: 2, exportedAt, chips: [{ chipId, mcu, serial, name, firstSeen, lastSeen }] }
<chip folder>/<single-backup file name without .zip>/flash.hex ... backup.json
```

The chip folder is `<safe name or mcu>_<serial>`. Import detects `library.json` (export)
or a root `backup.json` (single backup), verifies every section SHA-256 and the
`contentId` before writing anything for that state, and merges with `put` semantics
(earliest `firstSeen`, latest `lastSeen`, a stored name wins over an imported one only
if the imported name is empty). Built with `fflate` `zipSync`/`unzipSync`; `fflate` moves
to `dependencies`.

### D6: Restore paths share one entry point
`restoreFile` dispatches by content: ZIP magic `PK\x03\x04` → read `backup.json`, check
the MCU, check the flash SHA-256, and if `serial` differs from the connected chip ask
for confirmation (same pattern as `otherModelConfirmed`); otherwise the hex path as
today. Library restore reads the flash blob and calls the same `write({ kind: 'restore' })`.
Restoring an imported ZIP also puts it into the library.

### D7: Persistence
After the first successful `put` in a page load, call `navigator.storage.persist()`
once; show `navigator.storage.persisted()` in the library section. Where the API is
missing, show "may be cleared by the browser".

### D8: UI placement
The library is a section of the backup step: the connected chip's name (editable, with
the model name as placeholder), its states, per state "download" and "restore", delete
actions with confirmation, and "Export all" / "Import" with the persistence status. The
download block of a fresh backup shows one "save backup (ZIP)" action plus the
checksums instead of five links.

## Risks / Trade-offs

- [Serial uniqueness between two chips of the same type is not verified] → If two
  chips collided, their states would share one chip entry; content stays intact and
  distinguishable by date and model. Verify when a second chip of a type is at hand.
- [Browser clears storage without persistence] → Request persistence, show the status,
  recommend "Export all" when it is not granted.
- [Library becomes the only copy, file format must stay readable] → ZIP of plain Intel
  HEX and JSON with a `format` field; import rejects unknown formats with a message.
- [Storage failures must not block flashing] → Library calls are wrapped; flash gating
  depends only on the in-session backup (spec `device-backup`).
- [Two tabs write at the same time] → All writes are single IndexedDB transactions;
  the list refreshes on the next connect.
- [Reconnect behaviour change could strand a user mid-recovery] → Only when the serial
  differs or is unreadable; the same chip keeps today's recovery path.

## Migration Plan

No stored data exists before this change. Old separate-file backups stay restorable
through the hex path. Rollback is a revert; data left in IndexedDB is ignored by older
versions.
