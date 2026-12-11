# Design

## Context

See proposal.md for the why. Background, research findings with sources and the spike are in
`docs/ideas/eeprom-editor.md`. What matters here:

- Anduril saves `Config cfg` byte for byte at `EEP_START`, preceded by the marker `0xA5`. There is
  no checksum and no version or size byte (`fsm/eeprom.c`, `fsm/eeprom.h`). `EEP_START` is 0 unless
  wear-levelling (`START_AT_MEMORIZED_LEVEL`) is on, which no release target enables at r2026-10-26.
- Spike (2026-12-11): building `hank-lume-x1` (avr32dd20) and `fireflies-lume-x1-attiny1616` at tag
  `r2026-10-26` in `ubuntu:26.04` with `gcc-avr` 14.3 and the upstream DFPs reproduced the release
  hexes except for the 7-byte version date (the spike used `bin/build.sh` with the placeholder
  `version.h`). DWARF gave every `Config` member with offset, size and type (65 bytes, no
  padding). The `cfg` initializer in `.data` holds the build defaults and appears once in each hex.
- The page already reads flash and EEPROM in full into the session backup (`src/lib/backup.ts`)
  and finds the version string in flash (`src/lib/version.ts`). Identification works only against
  the selected release (`src/workflow/identify.ts`).
- `Programmer` has no EEPROM write. WebUPDI's application layer has `writeEeprom` for both NVM
  variants (P0 for attiny1616 with 32-byte EEPROM pages, P2 for avr32dd20). The USBasp code knows
  `READEEPROM` (7) but not `WRITEEEPROM`.
- Page hierarchy (rework-page-hierarchy): writes to the light belong in the "Update a light" frame,
  library management below it.

## Goals / Non-Goals

**Goals:**
- Layouts that are correct by construction: only from a build proven identical to the published hex.
- A write path that can only leave the light in one of three states: unchanged, as intended, or
  recoverable from the backup taken in the same session.
- Pure, unit-testable modules for matching, decoding, diffing and write planning; the machine and
  view stay thin.

**Non-Goals:**
- Readable names, ranges, labels, grouping (UI/UX phase). Field names are the C identifiers.
- Builds with wear-levelling (they get no layout in this phase).
- Any EEPROM write outside the editor (restore, migration, undo).

## Decisions

### D1 Layouts come from a reproducible build at ingest
Ingest gains a layout step after `ingestZip`. It checks out ToyKeeper/anduril with full history and
tags at the commit the release hexes name. That is the tag itself, or the `git describe` suffix in
the hex names (`r2026-09-12-1-g66a469d` → `66a469d`). It then builds every matched entry with
upstream's own build path, so `version.h` is generated as in a release. Afterwards it compares each
built hex with the published one byte for byte. Only identical builds get a layout.

The toolchain runs in Docker `ubuntu:26.04`, the image upstream CI uses, with `gcc-avr`, `avr-libc`,
`binutils-avr`, `python3-pyelftools` and the DFPs from `./make dfp`. The DFPs are cached in the
ingest workflow, as upstream caches `arch/dfp`.

*Alternatives:* (a) a hand-written layout table per release: error-prone, and it drifts from the
build options. (b) Parsing `load-save-config-fsm.h` and resolving the `#if`s ourselves means
reimplementing the preprocessor. (c) Building on the Actions runner with its own `gcc-avr`: Ubuntu
24.04 ships 7.3, which does not reproduce the hexes. (d) Comparing the build while ignoring the
version bytes: weaker, and unnecessary once `version.h` is generated as upstream does it.

### D2 Extraction in Python inside the build container
A small script, `scripts/layout/extract.py`, run in the same container, reads the ELF with
pyelftools. It takes the `Config` struct members (name, offset, base type, element count) from
DWARF, and the `cfg` symbol plus its bytes in `.data` for the defaults. The defaults are
cross-checked against the hex at the `.data` load address plus the `cfg` offset, so they are
the bytes the light actually has in flash. It also checks that
`EEP_MARKER` is still `0xA5`, by reading `fsm/eeprom.h` in the checkout. It prints JSON, and the
TypeScript ingest writes the files.

The base types are mapped to `u8`, `i8` and `u16` (little-endian). An entry gets no layout, with a
reason in the ingest output, in any of these cases: a field of any other type or size, a
`eeprom_wl` symbol (wear-levelling, so `EEP_START` would be `EEPROM_SIZE/2`), a different marker, or
`sizeof(Config) + 1` larger than the MCU's EEPROM.

*Alternative:* a DWARF parser in TypeScript (npm). It would add a dependency to the Node toolchain
for code that only runs at ingest, next to a container that already has Python. Rejected.

### D3 Layout file and manifest field
One file per entry: `public/releases/<tag>/layouts/<name>.json`:

```json
{ "schema": 1, "eepStart": 0, "marker": 165, "size": 65,
  "fields": [ { "name": "ramp_ceils", "offset": 5, "type": "u8", "count": 3 }, … ],
  "defaults": "0001040a0a82826e…",
  "build": { "commit": "71fe301", "toolchain": "gcc-avr 14.3.0 / ubuntu:26.04" } }
```

Field `offset` is relative to the start of the struct, so the field's EEPROM address is
`eepStart + 1 + offset`. `ManifestEntry` gains an optional `layout?: string` (a path relative to the
release directory). Manifest `schema` stays 1, because the field is optional and older pages
ignore it. Entries without a layout get `layoutNote?: string` with the reason. The ingest summary
lists them like the existing "hex without model" output.

### D4 Build match by flash content, across all ingested releases
Once the session backup is read, the matcher finds candidates in every ingested release. A
candidate is an entry whose `embeddedVersion` equals the version string found in flash. The
matcher fetches each candidate's hex, parses it with `ihex.ts` and compares every byte the hex
defines with the backup's flash. The first equal entry that has a layout is the match. No version
string, or no equal entry, means an unknown build.

This loads `releases.json` and the candidate manifests, not only the selected release. Releases
are few (2 today) and manifests are small.

*Alternative:* match by version string only. Rejected in exploration: vendor builds share model
number and date with a release but differ in options, and then a field could land on the wrong byte.

### D5 Pure settings module
`src/lib/settings.ts` (no DOM, no programmer):
- `decode(layout, eeprom) → { saved: boolean, values }`: `saved` is whether `eeprom[eepStart]` is
  the marker. Without the marker the values are decoded from `defaults`.
- `validate(field, input)`: whole number within the type range.
- `diff(layout, before, edited) → Change[]`: field, element, old and new value.
- `planWrite(layout, eeprom, edited) → { image, writes: {offset, bytes}[] }`: `image` is the intended
  settings block, marker included. `writes` are runs of changed bytes, split at the MCU's EEPROM
  page boundary. When the marker is missing, the plan writes the whole struct from defaults plus
  edits, and the **marker last, as its own write**. An interrupted first write then leaves no
  marker, and the light falls back to its defaults instead of a half-written config.
- `verify(image, readBack) → first differing field | null`.

### D6 Programmer gets `writeEeprom`
`writeEeprom(mcu, offset, data)` takes an offset into the EEPROM section. UPDI maps it to the
EEPROM data-space address and calls WebUPDI's `writeEeprom`, one call per run within an EEPROM page.
USBasp uses `USBASP_FUNC_WRITEEEPROM` (8): address in wValue, data as the transfer, like avrdude's
`usbasp` paged write. That request has not been tried yet and is the first hardware check (tasks).
The fake programmer records writes into its EEPROM image, so tests can read them back.

### D7 Workflow: the editor works on the session backup in the `ready` phase
The editor is available only in phase `ready`, with a session backup and a build match, and only
while no flash write happened in this session. After any flash write the backup's flash no longer
describes the light, so the editor hides until a reconnect brings a new backup. New phases:
`settings-writing` (stage `write` | `verify`, with progress), then `ready` again with the written
values as current, or `settings-failed` (`verify` | `connection`, with the first differing field).
A reconnect discards pending edits (spec). After a verified write, the machine keeps the written
block as the "current" EEPROM for the editor. The session backup itself stays unchanged: it is the
copy from before the write.

### D8 Placement in the page
The editor sits inside the "Update a light" frame, below the update step, as a collapsed section
"Settings of this light". It is not a numbered step, so the update path stays unchanged. The
section shows the field table, the edit inputs, and a "write settings" key that opens the change
list for confirmation. For an unknown build, the same section shows the raw EEPROM read-only with
the reason and the issue link. It uses the existing panel and notice styles: no new hues
(appearance spec), and refusals are shown as faults.

### D9 Issue link
`https://github.com/zeroflow/anduril-webflasher/issues/new?title=…&body=…`, built in the page. Body:
MCU, model number and version string (or "none"), flash SHA-256 from the backup, EEPROM as a hex
dump (≤ 512 bytes, about 1.5 KB of text, well within URL limits), and the page version. Nothing is
sent: the link opens GitHub's issue form, and the user submits it.

### Layout results (task 1.6, 2026-12-11)
Layouts were built with `npm run ingest -- --tag <tag> --layouts-only`, about 70 s per release
once the DFPs were cached.

| Release | Entries | With layout | Without |
|---|---|---|---|
| r2026-10-26 | 89 | 89 | 0 |
| r2026-09-12 | 85 | 59 | 26, "build differs from the published hex" |

The r2026-09-12 hexes name the commit `r2026-09-12-1-g66a469d`, which is not published upstream:
it is on no branch and in no pull request ref. The container therefore falls back to the tag and the
version string upstream would derive from the describe name (`2026-09-12+1`; `FALLBACK_TAG` /
`FALLBACK_VERSION`). For 59 entries the result is identical to the published hex. The 26 that differ
(attiny1616 targets such as wurkkos-ts10, sofirn-sp10-pro and the thefreeman boards) differ in 2
bytes (`0x2924`, `0x2926` for wurkkos-ts10). The unpublished commit evidently changed them, so
they stay read-only, as D1 intends.

## Risks / Trade-offs

- [Older releases were built with an older toolchain or from an unpublished commit and do not reproduce (seen for 26 entries of r2026-09-12)] → those entries get no
  layout, and the ingest output says so. Lights stay read-only rather than wrong. If it hits many
  entries, pinning an older container image per release is a follow-up.
- [Most stock lights run vendor builds and will be read-only] → this is what we want for safety. The issue link
  collects the builds people actually have.
- [Interrupted write leaves a mixed config] → the session backup holds the previous EEPROM. For a
  first write the marker goes last (D5). Undo is the next phase.
- [Ingest gets slower and needs Docker and network for the DFPs] → about 90 builds per release, a
  few minutes in all, with the DFPs cached. Ingest of hex and manifest stays independent: a failed
  layout step leaves entries without layouts and does not fail the ingest.
- [`USBASP_FUNC_WRITEEEPROM` behaves differently on clone firmware] → hardware check on the
  attiny1634 before ISP editing is enabled. Until it passes, editing is not offered on ISP MCUs.
  The check was not run in this change (closed 2026-12-11), so ISP settings stay read-only
  (`ISP_SETTINGS_WRITE_ENABLED = false`).
- [The firmware reads EEPROM only at boot] → leaving programming mode resets the MCU on UPDI and ISP,
  so the light starts with the new settings. Confirmed by the hardware check in tasks.

## Migration Plan

1. Ship the ingest layout step, then re-ingest `r2026-10-26` and `r2026-09-12` with `--force`. Hex
   files and existing entry fields must come out unchanged; only `layout` / `layoutNote` and
   `layouts/` are added.
2. Ship the page. Older cached manifests without `layout` simply mean "unknown build".
3. Rollback: revert the page. The extra manifest fields and layout files are inert.
