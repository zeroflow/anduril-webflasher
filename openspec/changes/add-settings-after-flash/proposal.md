# Proposal

## Why

Flashing a light resets its settings: the chip erase clears the EEPROM, so the light runs on the
defaults of its new firmware. Today the page drops the settings editor after a flash ("Settings are
reset to defaults") and offers it again only after the user reconnects and reads a new backup. The
common case — flash the newest release, then put the favourite settings back — therefore needs a
reconnect between the two steps. Favourite settings (`add-favourite-settings`) made that case
worth one step.

The editor's actions (review changes, apply favourites, undo edits) sit only below the settings
table, which is long; after "apply favourites" the user has to scroll to the end to review.

## What Changes

- **Settings after a verified flash.** When a flash write (update or restore) is verified, the page
  reads the light's EEPROM again, matches the written image against the catalog, and offers the
  settings editor in the result, folded open, with the same build match rules as before. Typically
  the light shows "no settings saved yet" with its new firmware's defaults; "apply favourites",
  review, confirm, write and read-back work as for any matched light.
- **The pre-flash backup covers the settings write.** The backup read before the flash in this
  session holds the settings from before both writes; no new backup is read after the flash.
- **The result stays.** After a settings write that follows a flash, the page keeps showing the
  flash result ("flashed and verified"), now with the settings written.
- **Actions on top of the editor too.** The editor's actions — review changes, apply favourites,
  undo edits — are also shown above the settings table, together with the apply report. The
  confirmation is shown above the table and brought into view, whichever key opened it.
- **Not in this change:** carrying the light's previous settings over to new firmware
  automatically (migration between builds), action keys on top of the favourites editor.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `eeprom-editing`: settings can be edited after a verified flash without a reconnect; the build
  match also covers the image just written; the backup rule names the pre-flash backup; the editor's
  actions are offered above and below the settings table.

## Impact

- **Workflow** (`src/workflow/machine.ts`): after a verified write, read the EEPROM, match the
  written image, set up `settings`; allow review and write of settings in the `verified` phase and
  return to it after the settings write; the settings-failed text after a flash.
- **UI** (`src/ui/wizard-view.ts`, `src/ui/settings-view.ts`): settings block in the `verified`
  view, result text, action bar above the table, confirmation and apply report position.
- **Tests**: `tests/settings-workflow.test.ts`, `tests/wizard-view.test.ts`, settings view tests.
- **Docs**: `docs/guide.md` (flash step and "Change a light's settings").
