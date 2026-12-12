# Design

## Context

See proposal.md (Why) and [vendor-firmware-layouts](../../../docs/ideas/vendor-firmware-layouts.md)
for the spike. Current state:

- `scripts/layout-build.ts` `decideLayout` gives a layout only when `sameImage(build, published)`;
  otherwise the note "no layout: build differs from the published hex".
- `src/lib/build-match.ts` `matchBuild` walks every release in `releases.json`, takes entries with
  the light's exact version string, and needs `flashEquals(flash, hexImage)`. Both the page
  (`src/workflow/machine.ts`) and the widget core (`src/core/session.ts`) call it.
- `scripts/layout/extract.py` finds channel modes by the enum tag `channel_modes_e`. r2025-07-07
  declares `enum CHANNEL_MODES { CM_MAIN = 0, RGB_AUX_ENUMS }` (`hw/hank/emisar-d4v2/hwdef.h`), so 38
  of its 77 builds fail with "build fact channelModes not found".
- The experimental notice in `src/ui/settings-view.ts` depends only on the MCU
  (`isExperimentalMcu`).
- The issue link (`src/lib/issue-link.ts`) carries the SHA-256 of the whole flash, which cannot be
  compared with a release hex (different length).
- `add-embeddable-widget` (26 of 27 tasks) introduced `CatalogSource`; this change builds on it.

## Goals / Non-Goals

**Goals:**
- One matcher for page and widget that returns the match and its evidence level.
- Existing consumers of `releases.json` see no layout-only release.
- No vendor firmware is stored in the repository; only layouts of upstream builds.

**Non-Goals:**
- Choosing an upstream commit from a vendor build date and building it (per-issue layouts).
- Detecting wear-levelling from the flash; the EEPROM check in D6 covers the case we know.
- Hand-written per-vendor overrides.

## Decisions

### D1. Evidence is a field of the layout
`EepromLayout` gains `evidence: 'identical' | 'defaults'`. Ingest always writes it; a missing field
reads as `'identical'`, so layouts written before this change keep their meaning until the layout
step is re-run. The schema stays 2.
*Alternative:* evidence on the manifest entry. Rejected: the page matches layouts without entries
in D4, and a layout must carry its own evidence.

### D2. Ingest: defaults search after a failed identical check
In `decideLayout`, when the build differs from the published hex, search the build's `defaults`
bytes in the published image (from address 0, gaps `0xFF`). One hit: layout with evidence
`defaults` and note "defaults match at 0x…". No hit: "no layout: build differs, defaults not
found". Several: "no layout: defaults ambiguous". All other checks (facts, MCU, size) apply
unchanged. `layoutReport` lists the two evidence levels separately.

### D3. Layout-only releases live next to full releases, with their own index
A layout-only release is written to `public/releases/<tag>/` like a full release, with
`manifest.json` (`layoutOnly: true`, entries without `file`/`sha256`/`readme`), `layouts/`, and the
upstream `LICENSE`, but without `hex/` and `readme/`. It is listed in a new
`public/layout-releases.json` (same shape as `releases.json`), not in `releases.json`.
Ingest: `npm run ingest -- --tag r2025-07-07 --for-matching`. The release zip is still downloaded
to build and check, and the hex files are dropped afterwards. Promoting it to a full release
(a normal ingest of the same tag) removes it from `layout-releases.json` and keeps the layouts.
*Alternative:* a `layoutOnly` flag in `releases.json`. Rejected: older page and widget builds read
`releases.json` and would offer the release for flashing.

### D4. Matcher: identical first, then defaults
`matchBuild` returns `{ kind: 'matched', evidence, entry, release, layout }`.
1. Identical: as today over `releases.json`. If the entry's layout has evidence `defaults`, the
   match has evidence `defaults` (spec: "Release hex whose layout is a defaults match").
2. Defaults: model number from the version string (both forms the identification parses). The
   candidates are all non-combined layouts of entries with that model number and the light's MCU
   in `releases.json` and `layout-releases.json`. A candidate counts if its `defaults` occur exactly
   once in the flash. Several counting candidates must agree in `eepStart`, `size` and fields
   (name, offset, type, count); then the one whose release date is nearest to the light's build
   date wins (ties: newer release). Otherwise it is `unknown` with reason `ambiguous`.

The flash is searched once per distinct defaults string; candidates per model number are few (one
per release and variant), so this needs no index. `CatalogSource` gains `layoutIndex()`.
*Alternative:* match vendor firmware only at ingest, keyed by flash hash. Rejected by the
maintainer (2026-12-12): the page covers vendor firmware without an issue round trip whenever the
struct is known.

### D5. The MCU is part of the candidate filter
Candidates must have the light's MCU (from the signature). The same model number can exist on
several MCUs (for example attiny1616 and avr32dd20 variants), and their structs differ.

### D6. Write conditions for evidence `defaults`
In the settings model, before offering a write:
- EEPROM byte at `eepStart` is the marker, or every EEPROM byte is `0xFF`. A missing marker with
  other data (the D4v2 had its marker at `0x80`) blocks writing: "settings are not where this layout
  puts them".
- With the marker present, every element is checked with the same range check the editor uses for
  input (`Values are checked by type`), including specials. Fields without meaning only get the
  type range, so they never block. Any failure blocks writing and names the fields.
Blocked: the settings are still decoded and shown by name, read-only, with the reason and the issue
link. Evidence `identical` keeps today's behaviour without these checks.

### D7. Experimental notice by evidence or MCU
The section is marked experimental when the MCU is experimental or the evidence is `defaults`. The
text names the reason: "matched by default values, not by an identical build: entry, release".
Both reasons can show together.

### D8. Fingerprint index
`public/fingerprints.json`: `{ schema: 1, releases: [{ tag, releaseDate, hex: [{ name, modelNumber,
mcu, version, length, sha256 }] }] }`. `length` and `sha256` are of the image the hex defines from
address 0, gaps `0xFF`. Generated by `npm run fingerprints` (downloads each upstream release zip and
parses its hex files; parsing reuses `buildManifest` where the zip layout allows, and falls back to
the file names for releases whose zip has no `MODELS` file). Ingest of a new release appends it.
The page loads it only for an unknown build, filters by the exact version string, and hashes
`flash[0:length]` for each candidate. The result names release and entry in the read-only section
and goes into the issue body. The issue body also asks for the backup file to be attached, because
analysing vendor firmware needs the flash.
*Alternative:* store old hex files and match them exactly. Rejected: those releases are not flash
targets, and the fingerprint is enough to name them.

*Result (2026-12-12, task 6.1):* all 43 upstream releases parse; 1646 fingerprints, no release or
hex left out; `fingerprints.json` is 313 KB (one fingerprint per line). The zips use four hex name
forms (`anduril.<name>.<date>`, `anduril.<date>.<name>`, `anduril.r<date>.<name>`,
`anduril.m<model>.r<date>.<name>`) and three MODELS column orders, and have no MODELS before
r2020-09-27, so the generator has its own tolerant parser instead of `buildManifest`. Version
strings: dotted from r2023-05-30 (partly), legacy `<YYYYMMDD><model>` from r2020-09-27, none before;
the 305 hex of r2018-05-01 to r2020-04-27 (and 4 of r2020-09-27) have no version string and so can
never be a candidate on the page. Model number and MCU of older releases are filled from other
releases' MODELS by entry name and model number where all releases agree; left without them: 88
hex, mostly the 2018 build-config names such as `FF_ROT66_219`.

### D9. Extractor: channel modes by enumerators, not only by tag
`extract.py` finds the channel mode enum by tag `channel_modes_e` or `CHANNEL_MODES`, and as a last
resort as the enumeration whose enumerators start with `CM_`. Names and values are stored as
before. The other facts keep their lookup; r2025-07-07 shows whether they need the same treatment.

*Result (2026-12-12, task 2.2):* r2025-07-07 declares `enum CHANNEL_MODES` in 27 hwdef files and
`enum channel_modes_e` in 8. With the tag lookup extended, all 77 targets build and the extractor
gives a layout with facts for all 77 (39 before); no `noLayout` reason is left, so no other fact
lookup needed changing. r2026-10-26 `hank-emisar-2ch-fet` facts are unchanged.

## Risks / Trade-offs

- [Same struct and defaults, different build facts, for example another strobe order] → Bytes are
  written correctly but labels can be wrong. The experimental notice names the matched entry, and
  values a build does not name stay numbers. The spike found no struct collision; facts were not
  compared.
- [Wear-levelling build whose struct equals a release] → D6 blocks the write unless the EEPROM is
  completely erased. On an erased wear-levelling light a write lands at 0 and has no effect on the
  light; the read-back passes. Accepted: no harm, and the spec states the case.
- [Defaults that are all one value or very short] → A short or uniform initializer could occur by
  chance. Ingest and page require exactly one occurrence; smallest current struct is 31 bytes.
  Layouts with `size` under 16 are never matched by defaults.
- [Page load] → `layout-releases.json` and candidate layouts are fetched only when the identical
  match fails; `fingerprints.json` (estimated a few hundred KB) only for unknown builds.
- [Overlap with add-embeddable-widget] → Apply after it is archived; the matcher change then
  touches one place for page and widget.

## Migration Plan

1. Ship code (matcher, page, ingest) with layouts lacking `evidence` read as identical.
2. Re-run the layout step for r2026-09-12, r2026-10-26 and r2026-12-11
   (`--layouts-only`); r2026-09-12 gains the 26 defaults layouts. Hex files unchanged.
3. Ingest r2025-07-07 with `--for-matching`.
4. Generate `fingerprints.json`.
Rollback: remove `layout-releases.json` and the `evidence` fields; the page falls back to identical
matches only.

## Open Questions

- Which older releases after r2025-07-07 are worth ingesting for matching; decided per issue.
- Whether r2018–r2023 zips (uploaded 2023-12-02) all parse for fingerprints; releases that do not
  are listed by the generator and left out.
