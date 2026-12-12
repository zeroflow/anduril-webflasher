# Tasks

Apply after `add-embeddable-widget` is archived (design, Risks).

## 1. Ingest: evidence levels

- [x] 1.1 Add `evidence?: 'identical' | 'defaults'` to `EepromLayout` in `src/lib/manifest.ts`, with a helper that reads a missing value as `'identical'` (design D1); verify a unit test for the helper and `npx tsc --noEmit` clean
- [x] 1.2 In `scripts/layout-build.ts` `decideLayout`, search the build's defaults in the published image when `sameImage` fails: one hit → layout with `evidence: 'defaults'`, none → "no layout: build differs, defaults not found", several → "no layout: defaults ambiguous"; write `evidence: 'identical'` otherwise; skip the defaults search for `size` under 16 (design D2, Risks); verify `tests/layout-build.test.ts` with a stubbed builder covers all four outcomes and that facts/MCU/size checks still apply to defaults layouts
- [x] 1.3 `layoutReport` lists identical and defaults layouts separately, with the defaults address; verify `tests/layout-build.test.ts` checks the report lines
- [x] 1.4 Re-run the layout step for r2026-12-11, r2026-10-26 and r2026-09-12 (`npm run ingest -- --tag <tag> --layouts-only`, then `--combined-only`); verify with a script over the git diff that hex files and manifests other than `layout`/`layoutNote` are unchanged, existing layouts change only by `evidence`, and r2026-09-12 has 85 layouts (59 identical, 26 defaults)

## 2. Extractor: older sources

- [x] 2.1 `scripts/layout/extract.py` finds the channel mode enum by tag `channel_modes_e` or `CHANNEL_MODES`, else by enumerators starting with `CM_` (design D9); verify in the container on `hank-emisar-d4v2`, `hank-emisar-2ch-fet` and `fireflies-e01` of r2025-07-07 (channel modes present where the source has them, none on e01) and that r2026-10-26 `hank-emisar-2ch-fet` facts are unchanged
- [x] 2.2 Build all 77 targets of r2025-07-07 in the container and list remaining `noLayout` reasons; fix further older-source fact lookups the same way if any remain, and record the result in `design.md` D9; verify the count of r2025-07-07 builds with a layout and the reasons left

## 3. Ingest: layout-only releases

- [x] 3.1 Add `layoutOnly?: true` to `ReleaseManifest`, make `file`/`sha256` optional only for such manifests, and add `public/layout-releases.json` read/write in `scripts/ingest-lib.ts` (design D3); verify `tests/ingest.test.ts`: a layout-only ingest of a fixture zip writes manifest, layouts and LICENSE, no `hex/` or `readme/`, lists the tag in `layout-releases.json` and leaves `releases.json` unchanged
- [x] 3.2 Add `--for-matching` to `scripts/ingest.ts` (download, build, defaults check against the downloaded hex, drop hex); a later full ingest of the same tag moves it from `layout-releases.json` to `releases.json` and keeps the layouts; document both in the header comment of `scripts/ingest.ts` and in the README section on ingest; verify `tests/ingest.test.ts` for the promotion case
- [x] 3.3 Ingest r2025-07-07 with `--for-matching`; verify the release is in `layout-releases.json` only, has no hex files, and its layouts have evidence `defaults`; the semantics coverage test passes or the ingest lists fields without meaning (then extend `src/lib/semantics.ts` with cited sources)
- [x] 3.4 Page and widget never list layout-only releases: the release selection and catalog read only `releases.json`; verify `tests/catalog-ui.test.ts` with a fixture `layout-releases.json` whose release does not appear

## 4. Matcher

- [x] 4.1 `CatalogSource` gains `layoutIndex()` (reads `layout-releases.json`, empty when missing) in `src/lib/catalog-source.ts` (design D4); verify `tests/catalog-source.test.ts` including a 404 for the file
- [x] 4.2 `matchBuild` returns `evidence` and tries the defaults match after the identical match: model number from the version string (both forms), candidates by model number and MCU over full and layout-only releases, exactly one occurrence, agreement of start/size/fields, nearest release date (ties: newer); new unknown reason `ambiguous` (design D4, D5); verify `tests/build-match.test.ts`: vendor-like flash with a layout's defaults matched; other model or MCU not used; defaults twice not used; two agreeing candidates pick the nearest date; disagreeing → `ambiguous`; release hex with a `defaults` layout → evidence `defaults`; no version string → no defaults search
- [x] 4.3 Pass the MCU into the matcher from `src/workflow/machine.ts` and `src/core/session.ts`, and the evidence through to the views; verify `tests/session.test.ts` and `tests/settings-workflow.test.ts` with a defaults-matched fixture reach the settings section with evidence `defaults`

## 5. Write conditions and notices

- [x] 5.1 Add the write check for evidence `defaults` (design D6): marker at `eepStart` or all `0xFF`; with the marker, every element in range per the editor's range check, fields without meaning by type range only; result names the reason and fields; verify unit tests: marker present and in range → writable; all `0xFF` → writable with defaults; marker at `0x80` with data → blocked "not where the layout puts them"; `ramp_style` 7 → blocked naming `ramp_style`; evidence `identical` → never checked
- [x] 5.2 Settings section: blocked → settings shown by name, read-only, with the reason and the issue link; writable → experimental notice naming entry, release and "matched by default values", alongside the MCU notice when both apply (design D7); same in `src/widget/view.ts`; verify `tests/settings-workflow.test.ts` and `tests/dom.test.ts` for both states and that an identical UPDI match shows no notice
- [x] 5.3 Update the user guide (`docs/guide.md`) on which lights can be edited and what the two notices mean; verify the guide names both evidence levels and the read-only reasons

## 6. Fingerprints

- [ ] 6.1 Add `scripts/fingerprints.ts` (`npm run fingerprints`): for every upstream release download the zip, parse its hex files (entry name, model number, MCU from `MODELS` where the zip has it, else from the file name), and write `public/fingerprints.json` per design D8; list releases that cannot be parsed; verify `tests/fingerprints.test.ts` on a fixture zip (length and SHA-256 over the image from 0 with gaps `0xFF`) and a run over all 43 releases with the count of fingerprints and failures recorded in `design.md`
- [ ] 6.2 Ingest of a new full release appends its fingerprints; verify `tests/ingest.test.ts`
- [ ] 6.3 Page: for an unknown build load `fingerprints.json`, filter by version string, hash `flash[0:length]`, name release and entry in the read-only section; verify `tests/build-match.test.ts` or a new `tests/fingerprint-match.test.ts` with a fixture (match, no match, missing file)
- [ ] 6.4 Issue link carries the fingerprint result (or "none") and asks to attach the backup file (`src/lib/issue-link.ts`); verify `tests/issue-link.test.ts`

## 7. Integration

- [ ] 7.1 `npm test`, `npx tsc --noEmit` and `npm run build` green; dev fake (`src/dev-fake.ts`) gains a light whose flash is not a catalog hex but contains the defaults of a r2025-07-07 layout, and the page in the dev instance shows it editable with the experimental notice
- [ ] 7.2 Hardware check by the maintainer: a light with factory firmware, or one flashed with an r2025-07-07 hex by another tool; the page matches it by defaults (or reports why not), a setting is written and verified, and the effect is seen on the light; record the result in `docs/ideas/vendor-firmware-layouts.md` with only what the maintainer reported

## Workflow follow-up

- Archive the change after review and the hardware check.
- Update `docs/ideas/vendor-firmware-layouts.md` status to point at the archived change.
