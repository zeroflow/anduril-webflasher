# Design

## Context

See `proposal.md` for motivation and `specs/` for the required behavior.

Facts the design relies on:

- **Release layout** (checked on `r2026-10-26`): one asset `anduril.rYYYY-MM-DD.zip`
  containing `MODELS`, `hex/anduril.rYYYY-MM-DD.<vendor>-<model>.hex` (89 files) and
  `readme.<vendor>-<model>.md`. The hex name suffix equals the name column of `MODELS`.
  `MODELS` can list models without a hex (e.g. `noctigon-k9.3-tintramp-*`) and model
  numbers are not always 4 digits (`1632dd20`).
- **Version string in flash**: Anduril stores `MODEL_NUMBER "." VERSION_NUMBER` as a
  plain ASCII `PROGMEM` string (`ui/anduril/version-check-mode.h`). Extracting it from
  the release hex of `fireflies-lume10` yields `0453.2026-10-26`. Dev builds append
  `+<revs>#<dirty>`.
- **MCU split** in `MODELS`: 20 attiny1616 + 10 avr32dd20 use UPDI; 35 attiny1634 +
  27 attiny85 use ISP (USBasp). Upstream's own `bin/flash-generic.sh` makes the same split
  (`serialupdi` vs. `usbasp`) and writes flash only, no fuses.
- **WebUPDI** (`manuelkasper/webupdi`, MIT): TypeScript + Vite, deploys to GitHub Pages
  via Actions. `serialupdi/` (link, physical, readwrite, `nvmp0`…`nvmp5`) is separate from
  the UI; `devices.ts` includes `attiny1616` and `avr32dd20`. Tested upstream only on
  NVM P:0 parts (tiny416/3217/3226). It reads memory only into its log; there is no
  read-to-file.
- **Hardware at hand**: thefreeman UPDI pogo adapter (USB), a Fireflies Stellar X4 and an
  Emisar DA1K. D4S, D4v2 and D3AA lights follow the week after. Classic Hank/Emisar
  programming kits are passive adapters onto a USBasp (2x3 header on D4S-era boards,
  2+4 header on D4v2-era boards), so they only matter for the ISP follow-up.

## Goals / Non-Goals

**Goals:**
- A static site with no backend: everything (catalog, hex files, flashing) is served
  from GitHub Pages and runs in the browser.
- Reuse WebUPDI's protocol stack instead of writing UPDI from scratch, and give useful
  changes (read-to-file, AVR DD test results) back upstream.
- Catalog generation is reproducible from a release tag alone.

**Non-Goals:**
- ISP flashing (attiny85/attiny1634 via USBasp/WebUSB). Planned as a separate change;
  the catalog already classifies these models so that change only adds a flasher.
- Building firmware from source or custom hex uploads beyond restoring one's own backup.
- Migrating Anduril EEPROM settings between versions.
- Safari support for flashing (no Web Serial). Firefox is supported where it ships Web
  Serial, with no Firefox-specific code.

## Decisions

### D1: Separate repo with its own UI, WebUPDI vendored as a library
The UPDI core (`serialupdi/`, `devices.ts`, `intel-hex-parser.ts`) is copied into
`vendor/webupdi/` pinned to an upstream commit, with the MIT notice and the commit hash
recorded in `vendor/webupdi/UPSTREAM.md`. The Anduril workflow UI is written fresh.

- *Alternative: fork WebUPDI and modify its UI.* Rejected: its UI is a general memory
  tool (unlock, read ranges, program file); our workflow is a step-by-step wizard.
  A fork would diverge in the UI immediately and make upstream syncs noisy.
- *Alternative: git submodule.* Rejected for now: WebUPDI is not packaged as a library,
  so we would import from a submodule's source tree anyway and likely need small
  patches (e.g. read progress callbacks). A vendored copy with a recorded upstream commit
  is simpler for the Pages build. Patches are kept minimal and offered upstream.

### D2: Same stack as WebUPDI: TypeScript, Vite, Vitest
Matching upstream keeps the vendored code compiling unchanged. Vitest covers everything
that does not need hardware (MODELS parsing, hex name matching, version-string
extraction, Intel HEX round-trips, workflow state machine).

### D3: Catalog built in CI, hex files hosted on our Pages origin
A GitHub Action runs on a daily schedule and on manual dispatch:

```
 ToyKeeper/anduril releases --gh api--> new tag?  --no--> stop
                                            | yes
                                            v
               download zip --> parse MODELS + hex/ --> extract version strings
                                            |
                                            v
     public/releases/<tag>/manifest.json + hex/*.hex + readme/*.md
                                            |
                                            v
               commit to main (data only) --> Pages deploy workflow
```

- Hex files are copied into the site because GitHub release asset downloads cannot be
  fetched cross-origin from the browser (no CORS), and same-origin hosting keeps the
  page working if upstream assets move.
- Each ingested release gets its own directory and manifest. A top-level
  `releases.json` lists them newest first. This gives the release selection from the
  `firmware-catalog` spec without re-downloading old zips.
- The ingest script is a Node/TypeScript script sharing the parsing code with the
  browser (same module for MODELS parsing and version-string extraction), so the
  cross-check in CI and the identification in the browser cannot drift apart.
- Initial ingest covers the current release (`r2026-10-26`) only. Older releases can be
  ingested by running the workflow with a tag input.

### D4: Manifest shape
Per entry: `file`, `name`, `vendor`, `modelNumber`, `mcu`, `flashable` (`updi` |
`download-only`), `embeddedVersion`, `verified` (embedded model number equals MODELS
model number), `sha256`, `readme` (optional). Separate lists for `modelsWithoutHex` and
`hexWithoutModel`. The browser trusts only `verified && flashable === "updi"` entries for
flashing.

### D5: Version-string extraction
Scan the raw flash image for the regex
`([0-9][0-9a-z]{3,7})\.(\d{4}-\d{2}-\d{2})(\+\d+#\d)?`
and keep distinct matches. Zero matches means "unknown", more than one distinct match
means "ambiguous"; both fall back to manual selection, per spec. The same function runs
on release hex files (CI) and on backups (browser).

Before the search, a flash image in which every byte is `0xFF` is classified as "empty"
(no firmware). An Anduril image is never all `0xFF`, so the check cannot misfire. It
also falls back to manual selection, but the page says the flash is empty instead of
"could not be identified", and backup file names use `empty` instead of `unknown`
(seen on hardware: a chip erase followed by a failed write left an all-`0xFF` flash).

### D6: Workflow as an explicit state machine
States: `disconnected -> connected(signature) -> backedUp -> identified | manual ->
offered -> flashing -> verified | failed`, plus `locked -> eraseConfirmed -> manual`.
The UI renders from the state; buttons are enabled only by the state. Because the
backup only reads and is the only possible next step, `connected` moves on to the backup
by itself (option `autoBackup`, on in the page, off in most tests). This makes the
spec's ordering and gating rules (backup before write, MCU check, confirmation for other
models) testable in Vitest without hardware by driving the machine with a fake
programmer.

### D7: Backup format
- Flash: Intel HEX (directly re-flashable with this page and with avrdude).
- EEPROM, fuses, user row: Intel HEX each, at offset 0, matching avrdude's
  `-U eeprom:r:file:i` style so they can be written back with avrdude if needed.
- File names: `<model|empty|unknown>_<mcu>_<YYYYMMDD-HHMMSS>_<section>.hex`, plus a small
  `..._backup.json` with signature, sizes and SHA-256 per section. Offered as individual
  downloads (no zip dependency).

### D8: Chip erase and EEPROM
Updates use a chip erase before writing (as avrdude does by default, and as the
locked-device path needs anyway), so every write starts from the same state. A chip
erase also clears EEPROM unless the EESAVE fuse is set. We do not change fuses (spec), so
an update resets the light's settings to firmware defaults. The page says so before
flashing. Settings migration is a non-goal.

- *Alternative: page-erase only the flash and keep EEPROM.* Rejected for now: old
  settings under a new firmware version can be misread when the layout changed, which is
  the same reason EEPROM is not restored. This can be revisited once layouts are known
  to be compatible across releases.

## Risks / Trade-offs

- [NVM P:2 (avr32dd20) path untested upstream] -> First hardware spike reads and flashes
  an avr32dd20 light (D3AA, next week). Until it passes, avr32dd20 entries are labeled
  "experimental" in the UI. Results are reported upstream.
- [Upstream release layout changes] -> The ingest fails loudly (spec), keeps the old
  catalog online, and the CI run shows which assumption broke.
- [Version string format changes in future Anduril] -> Identification degrades to
  manual selection limited to the detected MCU; nothing is flashed on a guess.
- [Different models sharing an MCU are easy to confuse] -> Default offer is the
  identified model only; any other model requires a confirmation naming both numbers.
- [Bricking through interrupted writes] -> UPDI parts stay recoverable via UPDI after a
  failed write; the backup and selected hex stay in memory for retry or restore.
- [Repo grows with hex files per release, ~3 MB each] -> Acceptable for years of
  releases. If it becomes a problem, older releases can be dropped from the site.
- [Hosting hex files ourselves] -> Anduril is GPL-3.0. The site links to the upstream
  source and release for each tag and includes the upstream LICENSE with the copied files.

## Migration Plan

New repository; nothing to migrate. Deployment is the Pages workflow on `main`.
Rollback is reverting the commit (data or code) and letting Pages redeploy.

## Open Questions

- Which MCUs are in the Stellar X4 and the DA1K? The first hardware spike reads their
  signatures. If they turn out to be ISP lights, UPDI testing waits for the D3AA and
  thefreeman-based lights; the plan does not change.
- Exact UPDI wiring and pinout of the thefreeman pogo adapter. This is needed for the
  hardware help text but does not affect the software design.
