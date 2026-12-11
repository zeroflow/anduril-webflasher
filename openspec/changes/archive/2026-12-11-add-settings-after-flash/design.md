# Design

## Context

`Workflow.write()` (`src/workflow/machine.ts`) sets `settings: null` before a flash write, because
the session backup no longer describes the light; after the verify and the fuse check it enters
`{ name: 'verified' }`. `checkSettings()` builds the editor only from the session backup (flash for
the build match, EEPROM for the values). `reviewSettings()` and `writeSettings()` require phase
`ready`, and a successful settings write always returns to `ready`. `settingsBlock()`
(`src/ui/settings-view.ts`) renders only in phase `ready`; the `verified` view shows the result
with "Settings are reset to defaults". The editor's action bar and the confirmation come after
`settingsTable()`.

Both programmers erase the EEPROM with the chip erase (EESAVE is not programmed on the lights this
page has seen), so after a flash the light normally runs its new firmware's defaults.

## Goals / Non-Goals

**Goals:**
- Flash, then edit or apply favourites, in one session without reconnecting.
- Reuse the existing match, decode, review, write and read-back code unchanged.
- Action keys reachable without scrolling to the end of the settings table.

**Non-Goals:**
- A second backup after the flash. The EEPROM read after the flash is not stored in the library.
- Carrying the previous settings over to the new firmware (migration via `toFavourite` /
  `fromFavourite`); remains a later idea.
- Action keys on top of the favourites editor (`favourites-view.ts`).

## Decisions

### D1. Read the EEPROM as the last stage of the flash write

After the fuse check, `write()` reads the EEPROM in a new flashing stage `'settings'` ("reading
settings") before it enters `verified`. Reading inside the flashing phase keeps the programmer
single-user: the `verified` view's keys ("flash something else", restore) cannot race the read.
A failure here happens after `verified = true`, so it does not set recovery state; it enters
`verified` with `settings: { kind: 'error', message }` saying the settings could not be read and
are shown after reconnecting.

*Alternative:* enter `verified` first and read in the background with `settings: checking`. Rejected:
needs guards on every action that uses the programmer during the read.

### D2. Match the written image, reusing `matchBuild`

`checkSettings()` gets its inputs as parameters: `{ flash, versionString, eeprom }`. From the
backup path it passes the backup's sections as today; from `write()` it passes the padded image
that was just verified, `extractVersion(image)` for the version string, and the EEPROM just read.
For an update the match finds `target.entry`; for a restore it finds whatever the image is, or
reports unknown. The "session moved on" guard compares a per-call token instead of
`this.s.backup === backup`, since the backup does not change across a flash.

An unknown result after a flash is not shown as the read-only dump with the issue link (that view
is for the build the light came with); the `verified` view shows no editor then and keeps the
"settings are reset" text with "shown after reconnecting". Rule: after a flash, only `editable`
and `error` are rendered.

*Alternative:* use `target.entry` and its layout directly for updates. Rejected: restores would
need a second path, and `matchBuild` already loads and caches the layout.

### D3. Settings write returns to the phase it started from

`reviewSettings()` and `writeSettings()` accept phase `ready` or `verified`. `writeSettings()`
keeps the phase it started from and restores it on success, so a write after a flash returns to
`verified` (with its target and fuse result) and the readout still shows the flashed firmware.
The success notice is the same as today. `settings-failed` is unchanged: its text already points to
the backup taken before the write, which after a flash is the pre-flash backup.

`chooseAgain()` (verified → ready) keeps `settings`: they describe the light as it is now.

### D4. Settings block in the `verified` view, open

`settingsBlock()` renders in `ready` and `verified`. In `verified` it is placed after the result
and open by default, because editing settings is the likely next step. The result's last line
becomes "Settings are reset to the new firmware's defaults; you can change them below." when the
editor is shown, and "Settings are reset to defaults; reconnect to see them." otherwise. The
scroll rule "after a settings write, reveal `#settings-details`" applies to a return to
`verified` as well as `ready`.

### D5. One action bar function, rendered twice; confirmation on top

`settingsActions(s, st, wf)` returns the key row and the blocker line; `editable()` renders it
above and below `settingsTable()`. Keys use `data-action` only (no ids), so duplicates are
harmless for routing and for the focus-restore code, which only restores inputs and selects. The
apply report and the confirmation move above the table; while confirming, both bars are hidden.
The wizard view reveals `.confirm` when `settings.confirming` changes from null to a list, the
same way it reveals a new fault.

## Risks / Trade-offs

- [EESAVE set on some light: the EEPROM survives the flash with the old firmware's layout] → the
  editor decodes it with the new layout, which is what the new firmware will read too, so the page
  shows the truth; the values may look odd. The pre-flash backup holds the old bytes.
- [Extra EEPROM read lengthens every flash] → at most 512 bytes; under a second on UPDI and USBasp.
- [Two identical key rows read twice by screen readers] → the top row gets an `aria-label`
  ("settings actions") and the bottom one "settings actions, end of list".

## Migration Plan

Client-only change; no stored data format changes. Rollback is a revert.
