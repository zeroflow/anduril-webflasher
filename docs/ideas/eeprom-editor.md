# Idea: edit a light's Anduril settings in the browser

Status: explored 2026-12-11 (`/gsd-explore`), spike done the same day (see below). Phase 1 was
the OpenSpec change [`add-eeprom-editor`](../../openspec/changes/archive/2026-12-11-add-eeprom-editor/)
(archived 2026-12-11). Phases 2 and 3 explored and DWARF spike done the same day (see
"Phases 2 and 3" at the end). Layouts for vendor firmware and older releases (a second evidence
level, "defaults match"): see [vendor-firmware-layouts](vendor-firmware-layouts.md) (2026-12-12).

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

## Phases 2 and 3 (explored 2026-12-11, `/openspec explore`)

### Direction
- **Phase 2, settings semantics:** a readable editor. Values are shown and edited by meaning:
  groups, labels, dropdowns, ranges, units, packed fields (pattern + colour) as separate
  choices. Turning on ISP writes belongs here or right after it (see the hardware spot check
  above).
- **Phase 3, presets and explanation:** favourite settings saved by the user, and an interactive
  editor that explains (for example ramp style, floors and ceilings in context).
- **Later:** undo, and carrying settings across a firmware update.

### Decision: presets are portable (2026-12-11)
A favourite is stored by **meaning**, not as bytes. It then applies to any build with a layout,
not only the exact build it was taken from. Fields the target build lacks are listed as ignored.
A byte snapshot would be useless after a firmware update or on a second light.

This makes presets, migration and undo variants of one pipeline:

```
apply preset:  preset (semantic)                          --encode(build B)--> EEPROM B
migration:     EEPROM A --decode(build A)--> semantic     --encode(build B)--> EEPROM B
undo:          EEPROM from backup                         -------------------> EEPROM A
```

**Constraint (maintainer, 2026-12-11): from-version / to-version (migration between builds or
releases) is not built in phases 2 and 3, but nothing in them may rule it out.** Concretely:
- The semantic model is independent of a build. Decode and encode take the build's layout and
  build facts as parameters and never read a global "current build".
- Preset values are keyed by semantic names and portable value encodings (enum *names*, levels
  relative to the ramp size; see below), never by offsets or raw build-specific numbers.
- Per-field semantics may later need a release range (`since` / `until`) when Anduril changes the
  meaning of a field. The data format leaves room for that, but phases 2 and 3 do not need it.
- A stored preset carries a format version and where it came from (release, entry), so a later
  migration knows what it is converting from.

### Three sources of meaning
1. **Layout** (generated per build, phase 1): where a field is: offset, type, count, defaults.
2. **Semantics** (hand-written, keyed by field name): kind (level, bool, enum, packed, bitmask,
   minutes, degrees, ...), label, group, help, ranges as numbers or as references to a build fact.
   Across all ingested layouts there are only about 40 distinct field names (19 in nearly all
   builds, about 20 depending on hardware, 4 rare `aw2016_level_*`). A CI test should fail
   when a layout contains a field name that has no semantics entry. The page falls back to the
   raw number as in phase 1.
3. **Build facts** (generated per build at ingest, new): ramp size, channel mode names, strobe
   mode order, aux patterns and colours. These are what differ between builds, more than the
   meaning of the fields.

### Spike: build facts from DWARF (2026-12-11)
Question: can ingest get the build-specific facts from the ELF it already builds for the layout,
trivially? (Maintainer: if not trivial, then not portable; most lights have ramp size 150
anyway.)

Method: all 89 targets of `r2026-10-26` built with the existing layout container
(`anduril-layout`, `scripts/layout/build-in-container.sh`, 89 of 89 built). A throwaway
pyelftools probe then read, from every ELF, the DWARF array count of every `*_levels` variable and
every enumeration type whose name or enumerators mention channel modes, strobes or aux. The probe
was not committed. Results were compared with the published layouts of that release.

Results:
- **Ramp size: trivial.** Every build has `pwm1_levels` (and further `pwmN_levels`) as a DWARF
  array with a count. The count is the ramp size, regardless of element width (`u8` tables have
  150 bytes, `u16` tables 300). All 89 builds: 150, all tables of a build agree. The symbol size
  alone is not enough, because of the mixed element widths; use the DWARF count.
- **Channel modes: trivial.** `enum channel_modes_e` is named in DWARF, with names such as
  `CM_MAIN`, `CM_HSV`, `CM_CH1`, `CM_CH2`, `CM_BOTH`, `CM_BLEND`, `CM_AUTO`, `CM_AUXRED` ...
  `CM_AUXWHT`. It is present in exactly the 62 builds whose layout has `channel_mode` and absent
  in the other 27 (no mismatch). There are 6 distinct sets, the most common being
  `CM_MAIN` + 7 aux colours (28 builds). The enumerator value is the value of
  `channel_mode` and the bit in `channel_modes_enabled` (`channel_mode_enabled(m)` tests
  `(cfg.channel_modes_enabled >> m) & 1`, `ui/anduril/channel-modes.c`, `ramp-mode.c`).
- **Strobe modes: trivial, and necessary.** The strobe enum (anonymous: `party_strobe_e`,
  `tactical_strobe_e`, ..., `strobe_mode_END`) is in all 89 builds. **Its order differs per build:**
  `fireflies-e01` has party, tactical, lightning, candle, bike; `hank-emisar-2ch-fet` has
  party, tactical, **police_color**, lightning, candle, bike. So `strobe_type = 2` is lightning
  on one light and police strobe on another. Portable presets must store the enumerator name,
  and that name can only come from the build.
  Example: a preset stores `strobe_type = "lightning_storm"` (the Anduril enumerator without the
  `_e` suffix, so no name list of our own). Encoding gives 2 on `fireflies-e01` and 3 on
  `hank-emisar-2ch-fet`. If the target build has no such enumerator (`police_color_strobe` on
  the e01), the field is listed as not applicable and never mapped to another value. The same
  holds for channel modes (`CM_BLEND`) and aux patterns and colours.
- **Aux patterns and colours: trivial.** The anonymous enums `aux_off_e` ... `aux_num_modes_e`
  (pattern) and `aux_rgb_red_e` ... `aux_rgb_num_colors_e` (colour) are present in exactly the 78
  builds whose layout has `auxrgb_off_mode` or `aux1_mode`, absent in the other 11.
- **Not trivial: brightness per level.** Turning a level into a fraction of the light's output
  would need the ramp tables per channel, FET or linear stages, DSM and channel modes combined.
  That is not done. Levels are portable as `level / ramp size`. With every current build at 150,
  that is exact in practice.

Consequences for phase 2:
- The layout step at ingest also extracts the build facts (ramp size, channel mode names, strobe
  order, aux pattern and colour names) into the layout file. Anonymous enums are recognised by
  their enumerator names (`*_END`, `*_num_*_e` sentinels are dropped). An extended layout schema
  needs a re-ingest, like phase 1.
- Not checked: `r2026-09-12` and older releases. The extraction is the same, but the enum names
  may differ in older source. The CI coverage test would catch unknown ones.
- Open: ranges that come from macros (for example a maximum thermal ceiling) are not in DWARF.
  They stay hand-written constants in the semantics table, or are clamped to the type range.

### Hardware check: settings write over USBasp (2026-12-11)
First settings write on an ISP light, with `ISP_SETTINGS_WRITE_ENABLED` set to `true` locally (dev
instance, USBasp):

- **Before the update:** a Hank Emisar D4v2 (attiny1634, signature `1E 94 12`) with an older
  firmware. It was not a known build, so the editor stayed read-only as intended. Its EEPROM holds
  the marker `A5` at **0x80**, not at 0. That is `EEPROM_SIZE/2` on the attiny1634 (256 bytes), where
  Anduril puts the config when wear-levelling (`START_AT_MEMORIZED_LEVEL`) is compiled in. Older
  vendor or release builds can therefore use wear-levelling, which phase 1 deliberately gives no
  layout. No current release target does.
- **Update:** flashed `hank-emisar-d4v2` (0113) from r2026-10-26 with the page over the USBasp. This
  is also the first flash of an attiny1634 with this page on real hardware.
- **Change:** `auxrgb_off_mode` → 15 (aux off in Off). The page wrote it, read the EEPROM back and
  reported "Settings written and verified (1 change)". The maintainer reports the result on the light
  as successful.

So `USBASP_FUNC_WRITEEEPROM` works as implemented, at least with this USBasp and attiny1634.
Not yet checked: attiny85 over the USBasp, a write to a light whose marker was missing (whole
block, marker last), and other USBasp clones.


### How meaning is derived (phase 2, `add-settings-semantics`)
Three sources, each kept where it cannot drift:

- **Build facts, from the build.** The ingest container reads them from the ELF it already
  builds (`scripts/layout/extract.py`): the ramp size (DWARF count of `pwm1_levels`), `enum
  channel_modes_e`, and the anonymous strobe, aux pattern and aux colour enums, found by their
  sentinels `strobe_mode_END`, `aux_num_modes_e` and `aux_rgb_num_colors_e`. They are stored as
  `facts` in `layouts/<name>.json` (schema 2), names spelled as the build spells them. A layout
  whose fields need a missing fact is refused at ingest.
- **Meaning per field name, from a table in the repository** (`src/lib/semantics.ts`): label,
  group, help, kind (level, tactical slot, fixed choice, build choice, packed aux, channel
  mask, number with unit, raw) and range, each entry citing the Anduril source it was read
  from at r2026-10-26. A coverage test fails when an ingested layout has a field name the
  table lacks; the ingest lists such fields, and the page shows them as raw numbers.
- **Names for the page, derived from the facts:** `lightning_storm_e` → key `lightning_storm`
  → label "lightning storm", `CM_BLEND` → `cm_blend` → "blend", with a small override map. A
  new mode in a future release gets a sensible label without a code change.

`src/lib/settings-model.ts` combines them. It takes the layout as a parameter and carries named
values by key, so a value read from one build can later be encoded for another (phase 3).
Values a build does not name stay numbers, so decoding and encoding one build is byte-exact
(round-trip tested over every ingested layout). The editor keeps raw numbers as its edit
state, and the write path of phase 1 is unchanged.

### Hardware check: settings by meaning (2026-12-11, `add-settings-semantics` 6.1)
Emisar D4v2 (attiny1634, USBasp, `hank-emisar-d4v2` from r2026-10-26), through the new controls:
`ramp_style` (ramp mode), `ramp_ceils[0]` (smooth ramp ceiling), `strobe_type` (strobe mode) and
the aux settings. The maintainer reports everything as working: written, verified, and as expected
on the light.

The same check on a matched UPDI light passed too (maintainer, same settings: ramp mode, smooth
ramp ceiling, strobe mode, aux settings).

Follow-up for later (maintainer, 2026-12-11): the UI/UX when the programmer loses contact, for
example when the clip is lifted off the light, needs refinement.

## Phase 3 (explored 2026-12-11, `/openspec explore`)

Split into two changes, in this order:

1. [`add-settings-views`](../../openspec/changes/add-settings-views/): matrices for settings that
   share an axis (ramps × floor/ceiling/steps, channel modes, strobe modes, aux off/lockout) and a
   ramp axis with stops and level markers, floor and ceiling draggable.
2. [`add-favourite-settings`](../../openspec/changes/add-favourite-settings/): one set of favourite
   settings in the browser, by meaning.

Decisions (maintainer, 2026-12-11):
- Favourites can be set at any time from all settings, **without a light**. The page needs a layout
  for that, so ingest derives a **combined layout** per release from all its layouts (union of
  fields and fact names with build counts, majority defaults). It is never written to a light.
  (Alternative rejected: pick a model and edit favourites against its layout.)
- Instead of a global "memory mode" switch: a section "Favourite settings" below the update frame
  with an "edit" key (page hierarchy: nothing there writes to a light). On a matched light, settings
  can be marked as favourites, and "apply favourites" fills the editor; the existing review,
  confirm, backup, write and read-back stay the only write path.
- **One set** for now; the stored record allows more later.
- Favourites go into the **library export ZIP** (`favourites.json`); importing replaces the set.

Found while capturing:
- Calibration and driver tuning (`therm_cal_offset`, `voltage_correction`, `jump_start_level`,
  `aw2016_level_*`) belong to one light and are not favourites.
- Aux colours stay names, not swatches: the appearance spec allows no further hues.
- Favourites get their own IndexedDB database: upgrading the library database would make an older
  deploy fail to open it (`VersionError`).
- Ramp stops (`ui/anduril/ramp-mode.c` `nearest_level`, read at r2026-09-12): the ramp in use is
  `simple_ui_active ? 2 : ramp_style`; with `n` steps, stop `i` is
  `floor + i * (ceil - floor) / (n - 1)` (integer), and `n == 1` gives `(floor + ceil) >> 1`. The axis
  shows levels, not brightness.

### Hardware check: matrices and ramp axis (2026-12-11, `add-settings-views` 5.2)
FireFlies Lume X1 (attiny1616, UPDI, `fireflies-lume-x1-attiny1616` from r2026-10-26), edited
through the ramp axis (dragging) and the matrices: 5 changes, "Settings written and verified". The
maintainer checked on the light by eye: ramp ceilings as set, aux settings as set, the ramp levels
look as the axis showed. Levels were not read out level by level.

Found while implementing (r2026-10-26 `nearest_level`): steps apply only with `ramp_style` set, so
the Simple UI ramp is smooth while the ramp style is smooth; the axis draws it that way.

### Hardware check: favourite settings (2026-12-11, `add-favourite-settings` 7.2)
UPDI light: favourites made without a light were applied with "apply favourites", reviewed,
written and verified; the maintainer approved the result. The USBasp part (Emisar D4v2) is out of
scope for now and will be tested later (decided 2026-12-11). Dev fake beforehand (5.3): one set
applied to `hank-emisar-2ch-fet` and `fireflies-e01`, lightning storm landing on strobe value 3 and 2.

Found while implementing: the combined layout of a release cannot carry `channel_modes_enabled`
(27 channel modes in r2026-10-26, 22 in r2026-09-12, more than 16 bits); the rotation is marked as
a favourite on a connected light only.

### Hardware check: settings after a flash (2026-12-11, `add-settings-after-flash` 4.2)
Fireflies Stellar X4 (attiny1616, UPDI): flash, then settings changed below the flash result
without a reconnect; tested and approved by the maintainer ("good workflow"). Dev fake
beforehand: `?fake=avr32dd20&hex=hank-lume-x1&release=r2026-09-12&settings=saved` flashed to
r2026-10-26, favourites applied and reviewed from the bottom keys (confirmation scrolled into view
and focused), written, flash result kept.
