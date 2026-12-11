# Proposal

## Why

Phase 1 (`add-eeprom-editor`) shows a light's settings as C identifiers with raw numbers. That
already misled a real edit: `auxrgb_off_mode` 16 → 15 looked like "next colour" but meant "aux off",
because the byte packs pattern and colour. The editor needs to show what a value *means*. The same
meaning layer is also the base for portable favourite settings (phase 3) and, later, for carrying
settings across a firmware update. The exploration and DWARF spike of 2026-12-11
(`docs/ideas/eeprom-editor.md`, "Phases 2 and 3") showed that the build-specific part of that
meaning can be read from the build at ingest, so this change is phase 2: settings by meaning.

## What Changes

- **Build facts per catalog entry.** The ingest layout step also extracts, from the ELF it already
  builds, the facts that differ between builds: the ramp size (DWARF count of `pwm1_levels`), the
  channel mode names (`enum channel_modes_e`), the strobe modes in their build order, and the aux
  pattern and colour names. They are stored in the entry's layout file. Existing releases are
  re-ingested. The spike found strobe order differs between builds (`strobe_type = 2` is lightning
  on `fireflies-e01`, police strobe on `hank-emisar-2ch-fet`), so these names cannot be hard-coded.
- **Semantics per field name.** A hand-written table in the repository gives each Anduril config
  field (about 40 names across all layouts) a kind (level, boolean, choice, packed pattern + colour,
  bitmask, duration, temperature, …), a readable label, a group, a short help text and its range.
  A range is either a number or a reference to a build fact (for example "1 to ramp size"). A
  test fails when any ingested layout has a field name without an entry. A field without an entry
  still shows on the page as a raw number, as in phase 1.
- **Build-independent settings model.** Decoding turns the EEPROM of a build into values by meaning
  (choice values by their Anduril enumerator name, such as `lightning_storm`, levels together with
  the ramp size). Encoding turns them back into bytes for a given build. Both take the build's
  layout and facts as parameters. This change uses them only for the same build, but nothing in
  them assumes source and target are the same build, so presets and migration can build on them.
- **Readable editor.** The settings section shows fields in groups (ramp, thermal, aux LEDs,
  channels, strobes, …) with labels and help. Choices are dropdowns labelled from the build facts.
  Packed aux fields are two dropdowns (pattern, colour). `channel_modes_enabled` is a set of
  checkboxes named after the build's channel modes. Levels show as "level N of 150". Durations and
  temperatures show their unit. Values outside their range are refused.
- **Change list by meaning.** The confirmation before a write lists changes by label and meaning
  ("Aux in off: low red → off"), not as raw bytes.
- **Not in this change:** saving or applying favourite settings, the interactive ramp view and
  longer explanations (phase 3), undo, migration between builds or releases, brightness per level
  (needs ramp tables per channel; not attempted).
- **Settings writes on ISP lights.** Writing settings is offered on attiny85 and attiny1634 over a
  USBasp as on UPDI lights, still marked experimental. Phase 1 kept it off until the editor is
  readable and the USBasp write was checked on hardware. The check passed on 2026-12-11 (Emisar
  D4v2, attiny1634, `auxrgb_off_mode` written and verified; `docs/ideas/eeprom-editor.md`).

## Capabilities

### New Capabilities
<!-- none: favourite settings (phase 3) will be the first new capability on top of this model -->

### Modified Capabilities
- `eeprom-editing`: "Settings are shown by name" becomes settings shown by meaning (groups, labels,
  choices named by the build, packed fields split, raw fallback for fields without semantics).
  "Values are checked by type" becomes checking against each field's range. "Changes are confirmed
  before writing" lists changes by meaning. "Editing works on UPDI lights; ISP lights are
  read-only" becomes editing on UPDI and ISP lights, ISP still marked experimental.
- `firmware-catalog`: an entry's layout also holds its build facts (ramp size, channel modes,
  strobe modes, aux patterns and colours); entries whose facts cannot be extracted are reported.

## Impact

- **Ingest** (`scripts/layout/extract.py`, `scripts/layout-build.ts`, `scripts/ingest-lib.ts`):
  extraction of build facts, extended layout files, re-ingest of `r2026-10-26` and `r2026-09-12`.
- **Catalog types** (`src/lib/manifest.ts` or the layout type next to it): build facts in the
  layout.
- **Settings logic** (`src/lib/settings.ts` and a new semantics table plus model module): decode and
  encode by meaning, range checks, diff by meaning. Existing write planning and verify stay.
- **UI** (`src/ui/settings-view.ts`, `styles.css`): grouped editor with dropdowns, checkboxes and
  units, within the existing panel and notice styles.
- **Workflow** (`src/workflow/machine.ts`): `ISP_SETTINGS_WRITE_ENABLED` on (set locally for the
  hardware check, not yet committed); `tests/settings-workflow.test.ts` expects ISP read-only and
  needs to change.
- **Tests**: semantics coverage over all ingested layouts; decode/encode round trips per build.
- **Docs**: guide section on editing settings updated.
