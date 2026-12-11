# Design

## Context

See proposal.md for the motivation. Constraints:

- GitHub renders the README below the repository header, file list and (on narrow screens)
  the About box. "First screen" therefore means roughly the first 10–15 rendered lines of
  the README, not the first screen of the page.
- GitHub sanitises README HTML but allows `<picture>` with `<source media="(prefers-color-scheme: …)">`,
  `<img>` with `alt`/`width`, `<details>`/`<summary>` and `<p align="center">`.
- The repository already has two current screenshots, `docs/screenshots/wizard-light.png`
  (after backup and identification) and `wizard-dark.png` (after a verified flash), both
  1080 px wide.
- The readers are flashlight owners (not developers) first, developers second.

## Goals / Non-Goals

**Goals:**
- The screenshot and the link to the live site appear without scrolling inside the README.
- A light owner can tell from the top section whether their light is supported and what
  hardware to get.
- All detail that exists today is still reachable (README or `docs/guide.md`); nothing is
  silently dropped.

**Non-Goals:**
- No badges, logo, animated GIF or new screenshots in this change.
- No changes to the flasher's behaviour or the specs.
- No translation or rewrite of the development documentation beyond fixing stale links.

## Decisions

**1. Target order of the README.**

1. `# anduril-webflasher` + one sentence: "Back up, identify and update Anduril flashlights
   from the browser, over UPDI or a USBasp. Nothing to install."
2. Screenshot (decision 2).
3. Link line: **Open the flasher** → site, **Hardware help** → hardware.html.
4. `## Quick start`: needs (Chromium browser or recent Firefox with Web Serial; UPDI adapter
   or USBasp; D3AA hint) and steps (connect → back up →
   flash the offered release → verify). Point out that a backup is always taken first and
   fuses are never written, since that is the main worry of a first-time user.
5. `## Supported lights`: the MCU / interface table.
6. `## Features`: 5–7 bullets (backup library keyed by chip serial, firmware identification
   from the version string, latest-release catalog, verify by read-back, restore, export/
   import, privacy: nothing leaves the browser). Link to `docs/guide.md` for details.
7. `## Requirements` folds into Quick start; the USBasp driver/udev specifics move to the guide
   (they are already in hardware.html too) with a link.
8. `## Development`, layout, CI, planning documents, `## License` – unchanged order, at the end.

Alternative considered: keep everything in the README and collapse long parts in
`<details>`. Rejected: collapsed sections hide content from search on the page and still
make the raw file long; a separate guide is easier to keep accurate.

**2. One theme-aware screenshot instead of the side-by-side table.** Use
`<picture>` with `wizard-dark.png` for `prefers-color-scheme: dark` and `wizard-light.png`
otherwise, `alt` describing what is shown. A two-column table halves each image's width
(~400 px), which makes the readout unreadable; one full-width image shows the instrument
panel clearly. The theme switch is then described in the guide.

Alternative considered: always show the dark "flashed and verified" image. Rejected: it
clashes with GitHub's light theme, and the `<picture>` form costs nothing.

**3. Detailed behaviour moves to `docs/guide.md`.** Sections: The update wizard (status line,
save ZIP / start over, refusals), Backups in this browser (per-chip storage, ISP by model,
overview, restore), Backup ZIP format, Export and import, Privacy, The look (readout, colour
meanings, theme switch). Text is moved, then tightened only where it repeats the README.

**4. Planning-documents list points at `openspec/specs/`** as a whole plus the archive folder,
instead of hand-listing a subset that goes stale.

**5. Hardware help: scannable, photo-led.** Short sentences and lists instead of
paragraphs; the expected path (find chip → recommended adapter → use) stays open, while
the DIY build and avrdude are in `<details>`. Pad photos are cropped to the board, 800×800
WebP, two per row also on phones. All blocks (text, tables, notes, photos, folded sections) share one measure (46rem) so the right edge does not jump. No pin assignments for the 4+2 pads: the page points to
ready-made kits. Existing anchors (`#usbasp`, `#d3aa`) are kept because the README, the
guide and the flasher link to them. Callouts use the neutral frame, not a signal colour,
since each colour has one meaning on this site.

## Risks / Trade-offs

- [Readers who knew the README as the manual lose detail at the top level] → the Features
  section and Quick start link the guide by section.
- [`<picture>` may not render on non-GitHub viewers (e.g. Gitea mirror, npm)] → the `<img>`
  fallback inside `<picture>` is the light screenshot, so every viewer shows an image.
- [Screenshots drift from the UI] → a task checks them against the current build before
  the change is done; out-of-date images are retaken with the dev `?fake=` mode.
- [Moved text gets lost] → a task compares the old README's facts against the new README
  plus guide before finishing.
