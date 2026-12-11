# Proposal

## Why

Someone who owns several Anduril lights sets the same preferences on each: ramp ceiling, aux LEDs
off, a strobe, auto lock. Today that means editing every light by hand, and the editor exists
only while a light is connected. Since `add-settings-semantics` the page carries settings by
meaning, which makes a value portable between builds (decided 2026-12-11, `docs/ideas/eeprom-editor.md`,
"Phases 2 and 3"). This change uses that for favourite settings: chosen once, kept in the browser,
and applied to any matched light. It is phase 3 of the settings editor, after `add-settings-views`
(exploration of 2026-12-11, `docs/ideas/eeprom-editor.md`, "Phase 3").

## What Changes

- **Combined settings layout per release.** Ingest also writes one layout that combines every
  build of a release: all field names, all names of channel modes, strobe modes and aux patterns and
  colours, with how many builds have each, and the most common default per setting. It is never
  used to write a light. It lets the page show every setting without a light.
- **Favourite settings, one set, in this browser.** The user picks favourite settings with a value
  each. A favourite is stored by meaning, never as bytes: a mode by its name, a level relative to
  the ramp size, a mode-specific setting (tint, strobe channel) by the mode's name. The set carries a
  format version and the release it was made against. One set for now; the stored format allows
  more.
- **Edit favourites without a light.** A section "Favourite settings" below the update frame shows
  the stored set and opens an editor over the combined layout: every setting, with the matrices and
  ramp axis of `add-settings-views`, a mark per setting to include it, and a note where an option
  exists on only some builds. It works with no light connected and without Web Serial.
- **Mark favourites on a connected light.** In the settings editor of a matched light, each setting
  can be marked as a favourite, which stores its current (or edited) value by meaning.
- **Apply favourites to a connected light.** In the settings editor of a matched light, "apply
  favourites" fills in the favourite values that fit this build. Favourites that do not fit (the
  build lacks the setting or the named mode, or a level is out of range) are listed and left out;
  a value is never mapped to a different one. The result is ordinary edits: the existing review,
  confirmation, backup, write and read-back apply unchanged.
- **Calibration is not a favourite.** Settings that belong to one light's hardware (temperature
  calibration, voltage correction, jump start level, aux driver current rows) cannot be favourites.
- **Export and import.** The library export ZIP also contains the favourites; importing such a file
  replaces the stored favourites with the imported ones.
- **Not in this change:** several named sets, sharing a set as its own file, migration of a whole
  EEPROM between builds or releases, undo.

## Capabilities

### New Capabilities
- `favourite-settings`: a portable set of favourite settings kept in the browser, edited with or
  without a light, marked from a light's editor, and applied to a matched light through the
  existing write path.

### Modified Capabilities
- `firmware-catalog`: each release with layouts also gets a combined settings layout over all its
  builds.
- `backup-library`: the export ZIP includes the favourite settings and the import restores them.

## Impact

- **Ingest** (`scripts/layout-build.ts`, `scripts/ingest.ts`, `src/lib/manifest.ts`): build the
  combined layout from the release's layouts and reference it from the release manifest; re-run for
  `r2026-10-26` and `r2026-09-12` (no rebuild needed: it is derived from existing layout files).
- **Settings model** (`src/lib/settings-model.ts`, `src/lib/semantics.ts`): conversion from a
  build's value to a portable favourite value and back for another build; a non-portable mark in the
  semantics table.
- **Storage**: a separate IndexedDB database for favourites, next to the library's
  (`src/lib/library-idb.ts` stays unchanged).
- **Transfer** (`src/lib/library-transfer.ts`): `favourites.json` in the export ZIP and on import.
- **Workflow and UI** (`src/workflow/machine.ts`, `src/ui/settings-view.ts`, a new favourites
  section and editor, `overview-view.ts` neighbourhood): favourite marks, apply action with its
  report, section below the frame.
- **Docs**: guide section on favourite settings.
