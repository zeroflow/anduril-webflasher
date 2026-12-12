# Design

## Context

- `src/lib/catalog.ts` parses hex names with `/^anduril\.(r[^.]+)\.(.+)\.hex$/` and matches
  by the name part. On `anduril.m0441.r2026-12-11.fireflies-e01.hex` the regex fails, because
  `m0441` is not a release, so every file lands in `hexWithoutModel`.
- `scripts/layout-lib.ts` (`buildCommit`, `describeFallback`) uses the same parser, but only
  its `release` part. The layout step builds by model name (`/out/<name>.hex`) and does not
  depend on the file name form.
- `src/ui/catalog-model.ts` derives the display name of unknown-model rows with its own regex
  (`/^anduril\.r[^.]+\./`).
- `buildManifest` accepts any match result, including zero matches.
- The r2026-12-11 data on `main` was checked against the new form: all 97 hex files parse,
  each file-name model number equals its `MODELS` number, and each embedded version agrees.
- `tests/favourites-view.test.ts` reads the real `public/` data and asserts that
  `releases[0]` has a combined layout.

## Goals / Non-Goals

**Goals:**
- One parser for both name forms, used everywhere a hex name is read.
- A release that matches nothing fails loudly instead of being published empty.

**Non-Goals:**
- Storing the file-name model number in the manifest. The `MODELS` number and the embedded
  number are already there. The manifest schema stays at 1.
- Making layout-step failures fail the ingest. They stay fail-soft, as the spec says.
- Guessing further upstream naming changes beyond the optional `m<number>.` segment.

## Decisions

**D1: One regex with an optional model-number segment.**
`/^anduril\.(?:m([^.]+)\.)?(r[^.]+)\.(.+)\.hex$/`. `ParsedHexName` gains
`modelNumber: string | null`. The release segment must start with `r`, so the optional `m…`
group cannot be confused with a release, and the name can still contain dots
(`hank-noctigon-k9.3`). `[^.]+` for the number keeps suffixes such as `1632dd20`.
*Alternative:* a second regex tried after the first. Rejected: two places to keep in sync.

**D2: Match by name, then require a file-name model number to agree.**
If the file name carries a number and it differs from the `MODELS` line, the hex goes to
`hexWithoutModel` and the model stays in `modelsWithoutHex`. Such a mismatch means the file
and the line describe different builds, and a hex that might be for another light must not
be flashable.
*Alternative:* match it and mark it unverified. Rejected: "verified" means the embedded
version, and the existing "unknown model" path already makes a hex download-only.

**D3: Zero-match guard in `buildManifest`.**
Throw an `IngestError` when there is at least one hex file and `matched` is empty. The error
names the hex count and the first file name, so the next naming change is obvious from the
CI log. `buildManifest` runs before anything is written, so nothing is published and the
workflow run fails, which shows up in the Actions list.
*Alternative:* a ratio threshold, such as failing when under 50% match. Rejected for now: a
partial mismatch is already reported per file, and a threshold is a guess.

**D4: Unknown-model rows use `parseHexFileName`.**
Fall back to the full file name without `.hex` when the name does not parse at all.

**D5: Favourites tests follow the page's rule.**
The expected release is the first in `releases.json` whose manifest has `settingsCombined`.
That is what `newestCombined` does. The tests then pass for any real data state the ingest
can legitimately produce.

## Risks / Trade-offs

- [The r2026-12-11 build may not reproduce in our Docker layout builder, so the release gets
  no layouts] → Layouts are fail-soft. The catalog and flashing still work, and with D5 the
  deploy no longer depends on it. The ingest output lists each entry's reason, so it is seen
  at re-ingest.
- [Upstream changes the name form again] → D3 turns that into a failed workflow run, not an
  empty published release.
- [Re-ingest with `force` replaces `public/releases/r2026-12-11/`] → Intended. The ingest
  stages the directory and swaps it in only on success, and the commit step stages
  deletions too.

## Migration Plan

1. Merge the code change to `main` through the usual `claude/main` PR.
2. Ask the maintainer to approve, then dispatch `ingest.yml` with `tag=r2026-12-11` and
   `force=true`. It commits the regenerated data to `main` and starts `deploy.yml`.
3. Check the run: `hex entries: 97 (97 verified)` and a layouts report. Check that the
   deploy is green and the site shows r2026-12-11.

Rollback: revert the data commit on `main`. The site keeps serving its last good deploy
until then, because a failed deploy does not replace it.
