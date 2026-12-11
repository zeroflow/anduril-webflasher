# Tasks

## 1. Check inputs

- [x] 1.1 Run `npm run dev`, open `?fake=attiny1616&model=0631&date=2026-10-26` in both themes and compare with `docs/screenshots/wizard-light.png` / `wizard-dark.png`; retake any screenshot that no longer matches the current UI (same 1080 px width), and note the result in the commit message

## 2. Guide

- [x] 2.1 Create `docs/guide.md` with the sections from design decision 3, moving the detailed text out of the current README (wizard status line, backups library, ISP-by-model storage, ZIP format, export/import, privacy, look and colour meanings, USBasp driver/udev notes); verify every relative link in it resolves to an existing file

## 3. README

- [x] 3.1 Rewrite the top of `README.md` per design decisions 1–2: title, one-sentence pitch, `<picture>` screenshot with light/dark sources and alt text, link line to the site and hardware help; verify on GitHub's renderer (or `gh api markdown` / a Markdown preview) that the image sits within the first ~15 rendered lines
- [x] 3.2 Add Quick start (needs, steps, backup-first and fuses-never-written note), Supported lights table and Features bullets linking into `docs/guide.md`; verify each guide anchor link resolves
- [x] 3.3 Keep Development, Layout, CI and License; replace the hand-picked planning-documents list with links to `openspec/specs/` and `openspec/changes/archive/`; verify all relative links in `README.md` point to existing paths (e.g. a short grep + `test -e` loop)

## 4. Hardware help

- [x] 4.1 Crop and compress the four pad photos to `public/img/pads-*.webp` (800×800 WebP) and verify they load on the page and land in `dist/img/` after `npm run build`
- [x] 4.2 Rewrite `hardware.html` per design decision 5 with layout rules in `src/ui/styles.css`; verify in light, dark and at 390 px width that no image or in-page anchor is broken and nothing overflows horizontally, and that `npm test` passes

## 5. Integration check

- [ ] 5.1 Go through the old README (git show HEAD:README.md) fact by fact and confirm each is in the new README or `docs/guide.md` (or deliberately dropped, listed in the commit message); then view the pushed README on GitHub in light and dark theme and confirm the matching screenshot shows above the first scroll

## Workflow follow-up

- Archive the change after review; it has no spec deltas (`skip_specs: true`).
