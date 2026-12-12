# Proposal

## Why

The README opens with two sentences of text, then a long numbered list, the backup rules, the
ISP notes, a support table and a "Look" section; the screenshots come only after all of that.
On GitHub the repository page shows the file list first, so a visitor reaches the README
already part-way down the screen and then has to scroll through about 80 lines before seeing
what the tool looks like. Most people who land on the repository want to know three things
quickly: what it is, whether it works with their light, and where to click. Today the answers
are spread across the page, and the link to the live site is a bare line under the intro.

The common advice for project READMEs (community guides; GitHub's own docs only say a README
should cover what is needed to start using the project and leave longer documentation
elsewhere) agrees on a few points:

- **Do:** say what it is and who it is for in one or two sentences; show one screenshot or
  GIF on the first screen; put the call to action (live site / quick start) right after it;
  give the requirements before the details; use relative image paths with alt text; keep
  screenshots current.
- **Don't:** open with a wall of badges or text; bury the use case under implementation
  detail; let the README become the full manual; let screenshots go stale.

## What Changes

- Reorder the README so it starts with: title, one-sentence pitch, a single screenshot that
  follows the viewer's GitHub theme (light or dark), and a prominent link to the live site.
- Add a short "Quick start" right after it: what you need (browser, adapter)
  and the three or four steps, linking the hardware help.
- Add a compact "Supported lights" section (the existing MCU table) near the top.
- Condense "What it does" into a short feature list; move the detailed behaviour (backup
  library rules, ISP-by-model storage, ZIP format, export/import, the status line, the
  instrument look and colour meanings) into a new `docs/guide.md` linked from the README.
- Keep Development, Layout, CI and License sections at the end, unchanged in content apart
  from fixing the out-of-date list of planning documents (it lists 3 of the 7 specs).
- Rewrite the hardware help (`hardware.html`), which reads as a wall of text: a jump
  list, a chip → adapter table, the recommended UPDI adapter next to its photo with short
  use steps, photo galleries of the pad layouts (three-pad UPDI: Emisar D3AA, Fireflies
  Stellar X4; 4+2 ISP: Emisar D4v2 boost and FET+1), the DIY adapter and avrdude folded
  away, OS setup as a table, and troubleshooting split by adapter. Battery removal is no
  longer presented as a step; the one safety warning stays with the DIY wiring.
- No change to the flasher's behaviour or its specs; the hardware help still meets
  `updi-flashing` "Adapter and wiring guidance".

## Capabilities

### New Capabilities

None. This change edits documentation only; no behaviour changes, so the change sets
`skip_specs: true`.

### Modified Capabilities

None.

## Impact

- `README.md`: restructured and shortened.
- `docs/guide.md`: new; receives the detailed usage text that leaves the README.
- `docs/screenshots/`: existing light and dark screenshots reused; no new images needed
  unless they are found stale against the current UI.
- `hardware.html`: rewritten; `src/ui/styles.css`: help-page layout rules (split, gallery,
  jump list, folded sections); `public/img/pads-*.webp`: four new photos (800×800 WebP).
- No code, build or CI changes. `deploy.yml` does not publish the README or `docs/`.
