# Design

## Context

See proposal.md for the why and `docs/ideas/eeprom-editor.md` ("Phases 2 and 3") for the
exploration, the DWARF spike and the USBasp hardware check. Current state that shapes the approach:

- Phase 1 (archived `2026-12-11-add-eeprom-editor`) builds every release target in the
  `anduril-layout` container and runs `scripts/layout/extract.py` on the ELF. Each matched entry
  gets `public/releases/<tag>/layouts/<name>.json` (`EepromLayout`, `src/lib/manifest.ts`) with
  fields, offsets, types and defaults. The page never checks the layout's `schema` value.
- `src/lib/settings.ts` is pure and works on raw values (`Values = number[][]`): decode, validate
  by type, diff, write plan (changed runs, marker last on a first write), verify.
- The workflow (`src/workflow/machine.ts`) keeps the edits as text inputs per field element. The
  view (`src/ui/settings-view.ts`) renders one table row per element with a number input.
- Spike result (r2026-10-26, 89 of 89 builds): the ramp size is the DWARF element count of
  `pwm1_levels` (150 everywhere). `enum channel_modes_e` is named. The strobe, aux pattern and aux
  colour enums are anonymous but carry unique sentinel enumerators (`strobe_mode_END`,
  `aux_num_modes_e`, `aux_rgb_num_colors_e`). Each enum is present exactly in the builds whose
  layout has the matching fields. The strobe order differs between builds.
- About 40 field names occur across all layouts. Some meanings need build facts: a tactical slot
  above the ramp size selects strobe `(value − rampSize − 1) mod strobe count`
  (`ui/anduril/tactical-mode.c`). Packed aux bytes are `(pattern << 4) + colour`
  (`ui/anduril/aux-leds.h`). Channel mode *m* is enabled when bit *m* of `channel_modes_enabled`
  is set (`ramp-mode.c`, `channel-modes.c`).

## Goals / Non-Goals

**Goals:**
- One build-independent settings model that decodes and encodes by meaning for a build passed in
  as a parameter. Phase 2 uses it only with source build = target build, but it must not assume
  that (maintainer constraint, 2026-12-11).
- Meaning that cannot drift from the firmware: build-specific names come from the build, never
  from a list in the page.
- Byte-exact round trips: decoding and encoding the same build without edits reproduces the
  EEPROM exactly, including values the build does not name.
- The write path of phase 1 (plan, marker last, verify) stays unchanged.

**Non-Goals:**
- Presets, storing settings outside a session, migration between builds. Undo.
- Brightness per level (ramp tables per channel; see the spike).
- Per-release meaning (`since` / `until`). The table is keyed by field name, so a release range
  can be added to an entry later without changing the model.
- Ranges that come from per-hardware macros not visible in DWARF (see Open Questions).

## Decisions

### D1 Build facts are extracted with the layout, in the same container
`extract.py` gains a facts step after the struct is read:

- `rampSize`: the DWARF array count of the variable `pwm1_levels`. The symbol size is not used,
  because tables have 1- or 2-byte elements.
- `channelModes`: the enumerators of `enum channel_modes_e`, without `NUM_CHANNEL_MODES`.
- `strobeModes`: the enumeration that contains `strobe_mode_END`, without it.
- `auxPatterns`: the enumeration that contains `aux_num_modes_e`, without it.
- `auxColours`: the enumeration that contains `aux_rgb_num_colors_e`, without it.

Each list is `[{ "name": "<enumerator>", "value": <n> }]` with the names as the build spells them
(`CM_CH1`, `lightning_storm_e`). Turning them into portable keys and labels is the page's job
(D3), so the data stays a faithful copy of the build.

Requirement check inside `extract.py`: `rampSize` must exist. A list must exist when a field that
needs it is in the layout:
- `strobe_type`, `tactical_levels` need `strobeModes`;
- `channel_mode`, `channel_modes_enabled`, `manual_memory_channel_mode`, `blink_channel` and
  `strobe_channels` need `channelModes`;
- `auxrgb_*` and `aux1_mode` need `auxPatterns`;
- `auxrgb_*` also needs `auxColours`.

If one is missing, the entry gets `noLayout` with the reason. A layout without its facts would
label values wrongly, which is worse than no layout.

*Alternatives:* (a) parse the enums from the Anduril source with regexes. They depend on `#if`s,
the same reason phase 1 rejected source parsing. (b) Hard-code the strobe and aux lists in the
page. The spike showed the strobe order differs between builds.

### D2 Layout file schema 2 with `facts`
`EepromLayout` gets `schema: 1 | 2` and `facts?: BuildFacts`. Ingest writes schema 2 with
`facts`. The page uses meaning only when `facts` is present. A schema 1 layout, for example from a
stale cache, falls back to raw fields as in phase 1. Older pages ignore the new key, because
nothing checks `schema`. Fields, offsets and defaults are unchanged by construction, and the
re-ingest checks that (spec: "Build facts cover already ingested releases").

### D3 Semantics table keyed by field name, in `src/lib/semantics.ts`
A plain TypeScript table: `Record<string, FieldMeaning>`. It is in the page bundle and also
imported by the ingest (D6). Each entry has:

- `label`, `group` (ramp, simple UI, thermal, voltage, aux LEDs, channels, strobes and blinkies,
  lockout, tactical), `help` (one sentence).
- `kind`, one of:
  - `level`: range 1 to `rampSize`, or 0 to `rampSize` where 0 has a meaning such as "off" or
    "automatic", stated per field.
  - `tacticalSlot`: 1 to `rampSize` is a level, above that a strobe via `strobeModes`, 0 is the
    last used strobe mode (`tactical-mode.c`: the `else` branch keeps `current_strobe_type`).
  - `choice`: fixed labels from Anduril's own UI, for example `ramp_style` 0 smooth, 1 stepped.
  - `buildChoice`: values from a fact list (`strobeModes`, `channelModes`).
  - `auxPacked`: pattern from `auxPatterns`, colour from `auxColours`.
  - `channelMask`: one bit per entry of `channelModes`.
  - `number`: a range and a unit (minutes, seconds, °C, ms, …).
  - `raw`: explicitly no meaning.
- Portable keys for fact names: drop the `_e` suffix and lower-case. `lightning_storm_e` becomes
  `lightning_storm`, `CM_BLEND` becomes `cm_blend`. Labels are derived from the key by default
  ("lightning storm", "blend") with a small override map for nicer wording. Unknown names still
  get a derived label, so a new mode in a future release shows sensibly without a code change.

Every entry cites the Anduril source line its meaning comes from, in a comment. The meanings of
fields like `voltage_correction`, `ramp_2c_style` or `smooth_steps_style` are checked against the
source at r2026-10-26 while writing the table, not from memory. The D4v2 read shows
`voltage_correction = 20`, which already contradicts a common assumption.

*Alternatives:* (a) JSON data file: loses type checking and comments with source references for no
gain. (b) Generate meaning from the source: there is no machine-readable source of labels or
ranges (phase 1 finding).

### D4 Settings model: decode and encode by meaning, build as parameter
New module `src/lib/settings-model.ts`, pure:

- `describe(layout, values) → Setting[]`, where `Setting` = `{ field, index, meaning, raw, value }`.
  `value` is a tagged union by kind: `{ level: n, of: rampSize }`, `{ choice: key }`,
  `{ aux: { pattern: key, colour: key } }`, `{ modes: key[] }`, `{ number: n, unit }`. A raw
  number with no name in the build becomes `{ unnamed: n }` in the slot where it occurs. For
  example pattern `off` with colour `{ unnamed: 15 }`.
- `toRaw(layout, setting) → number`: encodes one value for the build given. An `unnamed`
  part encodes to its number, so round trips stay byte-exact.
- `rangeOf(layout, field) → [lo, hi] | choices`: drives validation and the controls.
- `describeChange(layout, change) → { label, from, to }` for the confirmation list.

The machine keeps raw numbers as the edit state, as in phase 1. Controls convert their choice to
the raw number when they change. `planWrite` and `verify` in `settings.ts` are untouched, and
the write is still byte-planned from raw values. Validation moves from `validate(field, text)` to
`rangeOf`, with the type range as the fallback for `raw` fields and fields not in the table.

Why build as a parameter everywhere: presets (phase 3) call `toRaw` with a target build that
differs from the one the value was read from. That works only if no function reads a "current
build" from state. Phase 2 tests cover `describe` → `toRaw` round trips per build. They do not
test cross-build conversion, which is phase 3.

*Alternative:* make semantic values the edit state in the machine. That couples the machine to the
semantics, and the write plan would need a second encoding path. Raw numbers as the single edit
state keep one path to the bytes.

### D5 Editor view: grouped table, one control per kind
`settings-view.ts` renders a `<tbody>` per group, with a group heading row, in table order of the
semantics (not layout order). Each row has: label, value on the light by meaning, control, and the
Anduril name in small `code` under the label (spec: shown next to the name). Controls:

- `level`: number input with "of 150";
- `choice` and `buildChoice`: `<select>`;
- `auxPacked`: two `<select>`s in one cell;
- `channelMask`: a row of checkboxes;
- `tacticalSlot`: a select (level / last used strobe / one entry per strobe) plus a level input when "level" is
  chosen;
- `number`: number input with its unit;
- `raw`: today's input.

An unnamed value appears as an extra option "15 (not named by this build)", selected, so it stays
until the user picks something else. Help text is a `hint` line under the label. No new hues
(appearance spec): invalid uses the existing `field-error`, changed rows the existing `changed`
class. Array fields whose elements mean different things get per-element labels from the table:
`ramp_floors[0..2]` are the floors of the smooth ramp, the stepped ramp and Simple UI.

### D6 Fields without meaning: ingest report and test
The ingest summary lists field names that are missing from `semantics.ts`, with their entries.
This does not block a layout (spec). A vitest suite reads every `public/releases/*/layouts/*.json`
and fails when a field name is missing from the table. Phase 2 lands with full coverage, and a new
release that adds a field turns CI red until the table is extended. The page's raw fallback stays
the safety net for pages that are older than a release.

### D7 ISP writes on
`ISP_SETTINGS_WRITE_ENABLED` is removed and ISP MCUs take the same path as UPDI. The experimental
notice for ISP MCUs stays. `tests/settings-workflow.test.ts` changes from "ISP read-only" to "ISP
editable, marked experimental".

## Risks / Trade-offs

- [A meaning in the table is wrong, so a value is labelled wrongly] → The bytes are still exact,
  because encoding is the inverse of decoding for the same build and is round-trip tested. The
  Anduril name is shown next to every label. Each table entry cites its source line. Hardware
  spot checks cover at least one level, one build choice and one packed field.
- [r2026-09-12 or older releases name their enums differently] → D1 refuses the layout with a
  reason rather than guessing. The re-ingest output shows whether anything was lost. If so, the
  recognition is extended to the older names before shipping.
- [The ingest report and the test disagree about coverage] → both use the same table and the same
  lookup function.
- [Tactical slots and other mixed fields confuse users] → a dedicated control kind instead of a raw
  number with help text.
- [Changing the edit state to controls breaks focus and caret handling in `wizard-view.ts`] → keep
  the stable input ids per field element. Selects and checkboxes do not need caret restore.

## Migration Plan

1. Ship the extract and ingest change, then re-ingest `r2026-10-26` and `r2026-09-12` with
   `--layouts-only`. Check that hex files, fields, offsets and defaults are unchanged, and only
   `schema` and `facts` are new.
2. Ship the page with the semantics table, model, view and ISP writes.
3. Rollback: revert the page. Schema 2 layouts are read by the phase 1 page as before.

## Re-ingest result (task 1.3, 2026-12-11)

`--layouts-only` on `r2026-10-26` and `r2026-09-12` with the facts step: 89 and 59 entries with a
layout, as before; the 26 entries of `r2026-09-12` without one keep their phase 1 note (build
differs from the published hex). A script over the git diff confirmed that both manifests are
byte-identical and every `layouts/*.json` differs only in `schema` (now 2) and the new `facts`;
fields, offsets and defaults are unchanged, no hex file changed. Every layout has `rampSize` 150.
The recognition of D1 needed no change for `r2026-09-12`. Variants seen across the 148 layouts:
5 or 6 strobe modes (police colour strobe only in some builds), 0, 2, 5, 6, 8, 9, 12 or 15 channel
modes, 4, 6 or 9 aux patterns (9 with the AW2016 breathing patterns), 0 or 11 aux colours.

## Open Questions

- Ranges from per-hardware macros (`MAX_THERM_CEIL`, default 70 in `fsm/adc.h`, can be overridden
  per target). Options: a global default with the type range as the hard limit, or extracting
  them later. Decided while writing the table. Neither changes the model or the specs.

  **Decided (task 2.2):** fixed ranges in the table, from the source at r2026-10-26. No target
  overrides `MAX_THERM_CEIL` there (`git grep` over `hw/`), so `therm_ceil` is 30 to 70 °C, the
  range `thermal_config_save` allows. `MAX_BIKING_LEVEL` (120) is a plain `#define` in
  `strobe-modes.h`, so `bike_flasher_brightness` is level 2 to 120. Should a target override one
  of them later, the value is read from the build like the ramp size (a new fact), not guessed. A
  value already on the light outside its range is shown and kept, because only changed values are
  checked: a light whose settings are outside the table's range stays editable.
