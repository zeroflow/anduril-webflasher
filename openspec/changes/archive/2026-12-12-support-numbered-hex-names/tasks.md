# Tasks

## 1. Hex name parsing and matching

- [x] 1.1 Add a `tests/fixtures/r2026-12-11/` fixture (`MODELS` and `hex-files.txt`, taken from the upstream release zip) next to the existing r2026-10-26 one. Verify: 97 hex names and 101 parsed model lines (4 without hex upstream), with names in the `anduril.m<number>.<release>.<name>.hex` form.
- [x] 1.2 Extend `parseHexFileName` in `src/lib/catalog.ts` to the optional `m<number>.` segment (design D1), and add `modelNumber: string | null` to `ParsedHexName`. Verify with `tests/catalog.test.ts` cases: old form (modelNumber null), numbered form, numbered + dotted name (`hank-noctigon-k9.3`), numbered + describe release (`r2026-12-11-1-g66a469d`), and a non-numeric suffix (`m1632dd20`).
- [x] 1.3 In `matchHexFiles`, send a hex whose file-name model number differs from its `MODELS` line to `hexWithoutModel`, and leave the model in `modelsWithoutHex` (design D2). Verify with `tests/catalog.test.ts`: all 97 r2026-12-11 files match with no leftovers, and a forged `m0999…fireflies-e01.hex` is unmatched while `fireflies-e01` is listed without hex. The existing r2026-10-26 tests still pass.
- [x] 1.4 Confirm that `buildCommit` and `describeFallback` in `scripts/layout-lib.ts` read the release from numbered names. Verify with new `tests/layout-lib.test.ts` cases for `anduril.m0441.r2026-12-11-1-g66a469d.fireflies-e01.hex` (→ `66a469d`, fallback `r2026-12-11` / `2026-12-11+1`).

## 2. Ingest guard

- [x] 2.1 In `buildManifest` (`scripts/ingest-lib.ts`), throw an `IngestError` when hex files exist but none matched. The error names the count and the first file name (design D3). Verify with a `tests/ingest.test.ts` "broken release zips" case: a zip whose hex names match no model fails, and `public/releases/<tag>` and `releases.json` are left untouched.
- [x] 2.2 Add an ingest test for a numbered-name zip (a small synthetic zip in the style of the existing ingest tests). Verify: the entries are matched and verified, the manifest keeps the original file names, and `hex/` holds the files under those names.

## 3. Catalog display

- [x] 3.1 Derive the name of unknown-model rows in `src/ui/catalog-model.ts` through `parseHexFileName`, falling back to the file name without `.hex` (design D4). Verify with a `tests/catalog-ui.test.ts` case: `anduril.m0999.r2026-12-11.acme-x1.hex` shows as `acme-x1` with vendor `acme`, and an old-form unknown hex still shows its name.

## 4. Deploy-test robustness

- [x] 4.1 In `tests/favourites-view.test.ts`, replace `INDEX.releases[0].tag` with the newest release whose manifest has `settingsCombined` (design D5). Verify: `npm test` passes both on the current `claude/main` data and on `origin/main`'s data with the empty r2026-12-11 release (check out `public/` from `origin/main` into a scratch worktree and run the tests there).

## 5. Integration

- [x] 5.1 Run the full ingest locally on the real release, offline with no layouts: `npm run ingest -- --tag r2026-12-11 --zip <downloaded zip> --no-layouts` into a scratch copy of `public/`. Verify the output reads `hex entries: 97 (97 verified)`, no hex without model, and only the 4 models upstream ships no hex for (3× tintramp, `1632dd20` devkit) without hex.
- [x] 5.2 Run `npm test`, `npm run build` and the type check, and verify they all pass.

## Workflow follow-up

- Open the PR `claude/main` → `main`.
- After merge, with maintainer approval: dispatch `ingest.yml` with `tag=r2026-12-11`, `force=true`. Check the log for `hex entries: 97 (97 verified)` and the layouts report, a green `deploy.yml`, and r2026-12-11 as the default release on the live page.
- Archive the change once the release is live.
