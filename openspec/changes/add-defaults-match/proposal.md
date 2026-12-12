# Proposal

## Why

The settings editor only works on a light whose flash equals a catalog hex that our container
rebuilds byte for byte. That covers recent releases only: 26 entries of r2026-09-12 and every entry
of r2025-07-07 do not rebuild identically, and lights with vendor (factory) firmware never match a
release hex at all. The spike of 2026-12-12 ([vendor-firmware-layouts](../../../docs/ideas/vendor-firmware-layouts.md))
showed a second check that does not need an identical build: the build's default bytes (`cfg`
initializer, `sizeof(Config)` long) found exactly once in the light's flash. Across 245 layouts and
17,144 cross-model pairs it produced no false positive, and it rejected all 12 builds whose struct
had changed.

## What Changes

- **Two evidence levels for a layout.** "Identical build" (today's rule) and "defaults match" (the
  build's default bytes occur exactly once in the firmware's flash). Every layout states its level.
- **Ingest gives layouts by defaults match** where the build differs from the published hex, instead
  of no layout. This fills the 26 entries of r2026-09-12 and older releases.
- **Layout-only releases.** Older releases (starting with r2025-07-07) are ingested for their
  layouts only: no hex files, not in the release selection, never offered for flashing. Only
  releases with a reason are added; there is no bulk ingest of all 43.
- **The extractor reads older sources** whose channel modes are not `enum channel_modes_e`, so
  r2025-07-07 builds get their build facts.
- **The page matches by defaults.** When no identical catalog hex is found, the page looks for the
  default bytes of every layout with the light's model number and MCU (from every ingested and
  layout-only release) in the light's flash. This covers vendor firmware whose settings struct
  equals a known build.
- **Writing on "defaults match" carries an experimental notice,** and needs the Anduril marker at
  the layout's start and saved values inside the ranges the page knows for each field; otherwise
  the settings are shown read-only by name.
- **Fingerprint index of all upstream releases** (version string, length and SHA-256 per hex, no
  build). The page uses it to name the release an unknown light runs, and the prefilled issue
  carries that result for triage.

Not in this change: wear-levelling builds (marker at `EEPROM_SIZE/2`), migration of settings between
builds, flashing old releases, per-issue layouts for vendor structs that match no ingested build.

## Capabilities

### New Capabilities
<!-- none: matching and catalog behaviour live in existing capabilities -->

### Modified Capabilities
- `firmware-catalog`: layouts by identical build or by defaults match with their evidence level;
  layout-only releases; facts from older sources; fingerprint index of all upstream releases.
- `eeprom-editing`: build match also by defaults match (model number and MCU, defaults exactly
  once); write conditions and experimental notice for that level; read-only by name when the
  conditions fail; the issue names a fingerprint match.

## Impact

- Ingest: `scripts/ingest.ts`, `scripts/ingest-lib.ts`, `scripts/layout-build.ts`,
  `scripts/layout/extract.py`; new layout-only output and fingerprint index under `public/`.
- Page and widget: `src/lib/build-match.ts`, `src/lib/catalog-source.ts`, `src/lib/manifest.ts`,
  `src/core/session.ts`, `src/workflow/machine.ts`, `src/ui/settings-view.ts`,
  `src/widget/view.ts`, `src/lib/issue-link.ts`.
- Catalog data: layouts of r2026-09-12, r2026-10-26 and r2026-12-11 gain an evidence field
  (re-run of the layout step, hex files unchanged); r2025-07-07 added as layout-only.
- Overlaps `add-embeddable-widget` (26 of 27 tasks done) in `build-match.ts` and
  `catalog-source.ts`; apply after it is archived.
