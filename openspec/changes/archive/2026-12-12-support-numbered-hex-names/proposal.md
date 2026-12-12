# Proposal

## Why

Starting with r2026-12-11, upstream puts the model number in each hex file name:
`anduril.m0441.r2026-12-11.fireflies-e01.hex` instead of
`anduril.r2026-10-26.fireflies-e01.hex`. Our ingest only knows the old name form, so it
matched none of the 97 hex files to their `MODELS` lines. It still published the release
with an empty catalog (`entries: []`, every hex shown as "unknown model", no EEPROM layouts)
and reported success. The Pages deploy that followed failed in `npm test`, so the live site
still shows r2026-10-26, and every deploy from `main` will fail until the data is fixed.

## What Changes

- The ingest reads both hex name forms: the old `anduril.<release>.<name>.hex` and the new
  `anduril.m<model number>.<release>.<name>.hex`, including a `git describe` release such as
  `r2026-12-11-1-g66a469d`. Matching stays by model name.
- A hex whose name gives a model number that differs from its `MODELS` line counts as a hex
  without a model, not as a match.
- The ingest fails, and publishes nothing, when a release has hex files but none of them
  matches a `MODELS` line. This stops a future naming change from publishing an empty
  catalog silently.
- The catalog's "unknown model" rows get their display name from the same name parser, so
  they show `fireflies-e01`, not `m0441.r2026-12-11.fireflies-e01`.
- The favourites tests stop assuming the newest release has a combined layout. They use the
  newest release that does have one, which is the page's own rule. A release whose layouts
  failed (allowed by design) then no longer blocks every deploy.
- Operations, after merge: re-ingest r2026-12-11 with `force` (layouts included). That
  replaces the empty data on `main` and triggers the deploy.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `firmware-catalog`: hex-to-model matching accepts the numbered file name form, and
  cross-checks a model number in the file name against `MODELS`. A release in which no hex
  matches a `MODELS` line is rejected rather than published.

## Impact

- `src/lib/catalog.ts`: `parseHexFileName` and `matchHexFiles`. These are also used by
  `scripts/layout-lib.ts` (`buildCommit`, `describeFallback`), which only read the release part.
- `scripts/ingest-lib.ts`: the zero-match check in `buildManifest`.
- `src/ui/catalog-model.ts`: display name of unknown-model rows.
- Tests: `tests/catalog.test.ts`, `tests/ingest.test.ts`, `tests/layout-lib.test.ts`,
  `tests/favourites-view.test.ts`.
- Data: `public/releases/r2026-12-11/` and `public/releases.json` on `main` are regenerated
  by the ingest workflow. Older releases are unchanged.
- No change to the manifest schema or the page's runtime data format.
