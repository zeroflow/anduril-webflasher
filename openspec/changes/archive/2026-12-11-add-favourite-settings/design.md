# Design

## Context

See proposal.md for the why and `docs/ideas/eeprom-editor.md` ("Phases 2 and 3", "Phase 3") for
the exploration and the decision that presets are portable. Current state:

- `src/lib/settings-model.ts` is pure and takes the layout as a parameter. `describe(layout, values)`
  gives a `Value` per field element: `level {level, of}`, `choice {key}`, `strobe {key}`,
  `lastStrobe`, `packed {hi, lo}` with named or unnamed parts, `modes {on[], otherBits}`,
  `number`, `special`, `unnamed`, `raw`. `toRaw(layout, setting)` encodes a `Value` for a layout by
  resolving keys against that layout's facts. Phase 2 tested only same-build round trips.
- Fields with `elementsFrom` (`channel_mode_args`, `manual_memory_channel_args`, `strobe_channels`)
  have one element per entry of a build fact, indexed by the entry's `value`; their count differs
  per build (5, 12, 15 channel modes in r2026-09-12).
- Layouts live in `public/releases/<tag>/layouts/<name>.json` (59 in r2026-09-12, 89 in
  r2026-10-26), referenced per entry from `manifest.json`. Ingest builds them in a container; the
  facts are part of them since schema 2.
- The backup library uses IndexedDB `anduril-webflasher` version 1 with stores `chips`, `states`,
  `blobs` (`src/lib/library-idb.ts`). Export writes `library.json` and per-state folders into one
  ZIP (`src/lib/library-transfer.ts`).
- `add-settings-views` (to be done first) adds matrices and the ramp axis; the favourites editor
  reuses them.

## Goals / Non-Goals

**Goals:**
- One conversion pair, build value → portable value → build value, pure and tested across builds,
  so the later migration of a whole EEPROM can reuse it.
- The favourites editor reuses the settings view and model unchanged, by giving them a layout
  object that stands for all builds.
- Applying favourites produces ordinary edits; no new write path.

**Non-Goals:**
- Several named sets in the UI (the stored format is a list, the UI shows one set).
- Migration of a whole EEPROM, undo, `since` / `until` per semantics entry.
- Brightness-equivalent levels across different ramp sizes (levels scale by ramp size only).

## Decisions

### D1 Combined layout, derived at ingest
A pure function `combineLayouts(layouts)` in `scripts/layout-lib.ts` produces a layout object of
the same `EepromLayout` shape with `combined: true`, so `describe`, `rangeOf`, `validate` and the
views work on it unchanged:

- **Facts:** per list (`channelModes`, `strobeModes`, `auxPatterns`, `auxColours`) the union of
  names, ordered by first appearance in the most common order, renumbered `0..n-1`, each with
  `builds: <count>`. The numbers are local to the combined layout and never leave it (D2 converts
  by name). `rampSize` is the largest (150 everywhere today).
- **Fields:** the union of field names in semantics table order; `count` is the largest count, or
  the length of the combined fact list for `elementsFrom` fields. `channel_modes_enabled` is left
  out: one bit per channel mode does not fit `uint16_t` once the builds are combined (27 channel
  modes in r2026-10-26, 22 in r2026-09-12; decided 2026-12-11 during apply). The rotation can still
  be marked as a favourite in a connected light's editor, where the mask is the build's own; the
  favourite holds mode names either way. Offsets are contiguous synthetic offsets; `eepStart` 0,
  `marker` 0.
- **Defaults:** per element, the most common default across builds by meaning (via `describe` on
  each build, then `toRaw` into the combined layout), so the editor starts from sensible values.
- **`builds` per field:** how many layouts have the field, for the "only on some builds" note.

It is written as `releases/<tag>/settings-combined.json` and referenced from the release manifest
(`settingsCombined`), not from an entry, so the build match (which walks entries) cannot reach it.
The page loads it from the newest release that has one. `combined: true` is also checked by the
workflow: a combined layout passed to the write path is refused.

*Alternative:* combine in the browser by fetching all layouts. Rejected: 89 requests before the
editor opens, and the combination logic would not be covered by the ingest tests.

### D2 Portable values and the conversion pair
A favourite is `{ field, element, value }`:
- `element`: `null` for scalars, a number for arrays with fixed element meaning (`ramp_ceils` 0 =
  smooth ramp), `{ key }` for `elementsFrom` fields (`{ key: 'cm_blend' }`).
- `value`: `{ level, of }` | `{ key }` (choice, build choice, strobe) | `{ lastStrobe: true }` |
  `{ hi, lo }` with keys | `{ modes: [keys] }` | `{ n }` (numbers and specials).

`settings-model.ts` gains:
- `toFavourite(layout, setting)` → favourite, or `{ reason }` when the value is unnamed, raw, or the
  field is not portable (D3).
- `fromFavourite(layout, favourite)` → `{ field index, element index, raw }`, or `{ reason }`:
  field missing, key missing in the build's facts, level out of range after scaling, number out of
  range. Levels scale as `round(level * R / of)`; with R = of = 150 this is exact. A `modes` mask
  sets exactly the named bits; if a named mode is missing the whole favourite is not applicable
  (a partial rotation would surprise more than a skipped one).

Both work against any layout, combined or a build's, so marking on a light (build → favourite) and
editing without a light (combined → favourite) share them. Tests convert between `fireflies-e01`,
`hank-emisar-2ch-fet`, `hank-emisar-d4v2` and the combined layout.

*Alternative:* store the combined layout's raw numbers. Rejected: they change whenever a release
adds a mode, which breaks the "never by number" decision.

### D3 Non-portable settings are marked in the semantics table
`portable: false` on `therm_cal_offset`, `voltage_correction`, `jump_start_level` and the
`aw2016_level_*` rows: they correct or tune one light's hardware. `raw` kinds are never portable.
The favourites editor hides non-portable settings, and the light editor shows no mark for them.

### D4 Storage
A separate IndexedDB database `anduril-webflasher-favourites` (version 1, store `sets`) holds one
record `{ id: 'default', format: 1, name: null, release, savedAt, items: Favourite[] }`. The record
shape allows further sets later (different `id`, a `name`).

*Alternative:* a new store in the library database (version 1 → 2). Rejected: a page of an older
deploy opening the upgraded database with version 1 fails with `VersionError` and loses access to
the backups. A separate database leaves the library untouched.

Saving the first time calls the existing
persistence request. A `FavouritesStore` interface with an in-memory implementation keeps tests
and the dev fake independent of IndexedDB, as the library does.

### D5 Favourites section and editor
A section "Favourite settings" below the update frame, beside the backup overview (page hierarchy:
nothing here writes to a light). It lists the favourites by label and value text, with "edit" and
"remove all" keys. "edit" opens the editor in place: the grouped view of `settings-view.ts` with
the matrices and ramp axis, over the combined layout, each row or cell with a favourite checkbox.
Unmarked elements show the combined default, disabled. Options with `builds` below the total are
suffixed "(on N of M builds)". "save" and "cancel"; no write key, no confirmation list.

The settings view gets a mode parameter (`light` | `favourites`) rather than a second view, so the
two cannot drift.

### D6 Marks and apply in the light editor
- Each row or matrix cell of a matched light gets a favourite toggle (star) when the setting is
  portable and its edited value converts (`toFavourite`). Toggling saves immediately; it touches
  only the browser.
- With stored favourites, the editor shows "apply favourites" next to "review changes". The
  workflow runs `fromFavourite` for each item against the matched layout and sets each result as the
  input text of that element, exactly as a user edit. It then shows a report: applied (n), already
  set (n), not available on this build (list with reasons). Pending user edits to other elements
  stay; edits to the same element are overwritten, which the report makes visible.

### D7 Export and import
`exportAll` adds `favourites.json` (the D4 record, without `id`) when a set is stored.
`importZip` reads it when present: a known `format` replaces the stored set, an unknown one is
reported as not imported. Old exports and single backup ZIPs carry no `favourites.json` and leave
the set unchanged. `library.json` `format` stays 2: the file is optional and older pages ignore it.

## Risks / Trade-offs

- [Combined fact order changes between releases] → the combined numbers are never stored; favourites
  use keys. A test asserts that no stored favourite contains a combined index.
- [A key renamed upstream (e.g. a strobe enumerator)] → the favourite becomes "not available on
  this build" instead of mapping wrongly. A `since` / `until` alias table can come with migration.
- [Ramp sizes other than 150] → scaling rounds; a level near the ends can shift by one. Acceptable
  until a build with another ramp size exists; the report shows the applied level.
- [Favourites edited against an old combined layout] → the record keeps `release`; nothing depends
  on it yet, it is there for migration.
- [Overwriting pending edits on apply] → listed in the report; "undo edits" still resets to the
  light's values.

## Migration Plan

Run the combined-layout step for `r2026-10-26` and `r2026-09-12` (no firmware build). The backup
library database is not changed. Rollback: an older page ignores the favourites database and the
`settingsCombined` manifest field.
