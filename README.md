# anduril-webflasher

Back up, identify and update flashlights running [Anduril](https://github.com/ToyKeeper/anduril)
from the browser, over UPDI or a USBasp. Nothing to install.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/wizard-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/wizard-light.png">
  <img alt="The flasher's wizard: steps on the left, a dark readout showing model 0631 (sofirn sp10-pro) on an attiny1616 with its build date, and the next step below" src="docs/screenshots/wizard-light.png" width="1080">
</picture>

**[Open the flasher](https://zeroflow.github.io/anduril-webflasher/)** ·
[Hardware help](https://zeroflow.github.io/anduril-webflasher/hardware.html) ·
[Guide](docs/guide.md)

## Quick start

You need:

- **A browser with [Web Serial](https://developer.mozilla.org/docs/Web/API/Web_Serial_API)** (Chrome, Edge, recent Firefox) for UPDI lights, or with
  WebUSB (Chrome, Edge) for ISP lights. Other browsers, such as Safari, can still browse the
  catalog and download hex files.
- **An adapter:** for UPDI lights a serial UPDI adapter (a ready-made one such as the
  thefreeman UPDI pogo adapter, or a USB-serial adapter with a 1k–4.7k resistor between TX
  and RX); for ISP lights a USBasp such as the classic Hank/Emisar kit (Windows and Linux
  need a driver or udev rule, see the [guide](docs/guide.md#isp-lights-and-the-usbasp)).
  Some Emisar D3AA drivers need a small fix on a 3.3 V adapter, see the
  [hardware help](https://zeroflow.github.io/anduril-webflasher/hardware.html#d3aa).

Then, on the [site](https://zeroflow.github.io/anduril-webflasher/):

1. **Connect** the adapter and pick it in the page.
2. **Back up:** the page reads flash, EEPROM, fuses and user row and keeps the backup in the
   browser before anything is written.
3. **Check the readout:** model, MCU and build date of the installed firmware, and whether a
   newer release exists.
4. **Flash** the offered release; the page reads it back to **verify**.

Fuses are never written, a hex for another MCU is refused, and flashing a different model
needs an explicit confirmation. Any backup can be restored with the same page.

## Supported lights

| MCU        | Interface | In-browser flashing                          |
|------------|-----------|----------------------------------------------|
| attiny1616 | UPDI      | yes                                          |
| avr32dd20  | UPDI      | yes                                          |
| attiny1634 | ISP       | yes, over a USBasp (experimental)            |
| attiny85   | ISP       | yes, over a USBasp (experimental)            |

The firmware catalog follows the official Anduril releases: every hex of each release with
model number, MCU and name.

## Features

- **Firmware identification:** the Anduril version string in the flash gives model number
  and build date, cross-checked against the chip's signature
  ([details](docs/guide.md#identifying-the-firmware)).
- **Backups kept in the browser,** per chip by its factory serial number, without
  duplicates; name, download, restore or delete them in **Backups in this browser**
  ([details](docs/guide.md#backups-in-this-browser)).
- **Portable backup ZIPs** with Intel HEX files as avrdude writes them, plus checksums
  ([format](docs/guide.md#backup-zip-format)); **export all** and **import** for the whole
  library ([details](docs/guide.md#export-and-import)).
- **Verified flashing:** chip erase, write, read back and compare
  ([the wizard](docs/guide.md#the-update-wizard)).
- **Private:** serial numbers and backups never leave the browser except in files you
  download ([privacy](docs/guide.md#privacy)).
- **Instrument-style interface** with system, light and dark themes, and explanations behind
  **?** keys that one switch opens all at once
  ([the look](docs/guide.md#the-look)).

Built on the UPDI core of [WebUPDI](https://github.com/manuelkasper/webupdi).

## Use it from your own page

`<anduril-light>` is a web component that reads a light and writes its settings from any web
page, with the flasher's safety rules (backup first, build and layout check, confirmation in
the component, read-back compare). One script tag and one element:

```html
<script type="module" src="https://zeroflow.github.io/anduril-webflasher/widget/v1/anduril-light.js"></script>
<anduril-light></anduril-light>
```

See the [integration guide](docs/widget.md) and the
[example page](https://zeroflow.github.io/anduril-webflasher/examples/widget.html).

## Development

```bash
npm install
npm run dev          # dev server
npm test             # Vitest
npm run build        # type-check + production build into dist/
npm run ingest -- --tag r2026-10-26   # ingest an Anduril release into public/
npm run ingest -- --tag r2025-07-07 --for-matching   # older release, for its settings layouts only
npm run fingerprints # regenerate public/fingerprints.json from all upstream releases
```

A release ingested `--for-matching` keeps only its manifest, settings layouts and LICENSE (no hex
files) and is listed in `public/layout-releases.json`, not in `releases.json`: it is never offered
for flashing, but the page uses its layouts to recognise lights by their default settings. A later
plain ingest of the same tag turns it into a full release and keeps its layouts. Options and
details are in the header of `scripts/ingest.ts`.

`public/fingerprints.json` holds the length and SHA-256 of every hex of every upstream release
(no build). The page uses it to name the release an unknown light runs. A full ingest adds its
release; `npm run fingerprints` rebuilds the whole file (zips cached in `.cache/fingerprints`).

During `npm run dev`, `?fake=attiny1616&model=0631&date=2025-01-01` replaces the serial port
with an in-memory light (flags: `locked`, `absent`, `slow` to watch the progress bars,
`failwrite` for an interrupted flash, `empty` for erased flash, `serial=<hex>` for the chip
serial number, `serial2=<hex>` to alternate with a second chip on every connect,
`eeprom=<hex>` for the EEPROM content). This is not included in production builds.

Layout:

- `src/lib/` – shared parsing: `MODELS`, hex name matching, version strings, Intel HEX, backup
  ZIPs, the backup library (`library.ts`, IndexedDB in `library-idb.ts`, export/import in
  `library-transfer.ts`, the page-wide store with change notification in `library-store.ts`)
- `src/workflow/` – workflow state machine, WebUPDI adapter, fake programmer
- `src/core/` – headless light session for `<anduril-light>` (no DOM, no storage) and the
  settings write shared with the page
- `src/widget/` – the `<anduril-light>` element, built to `dist/widget/v1/anduril-light.js`
  (`vite.widget.config.ts`); example host page in `examples/`
- `src/ui/` – catalog, wizard and backup overview views (`overview-model.ts`, `overview-view.ts`; shared state table in `library-view.ts`), front-panel parts (`panel.ts`), theme switch (`theme.ts`), explanations switch and **?** keys (`explain.ts`),
  styles with all colours as tokens (`styles.css`; `tests/contrast.test.ts` checks contrast)
- `scripts/` – release ingest (also used by CI)
- `public/releases/<tag>/` – ingested release data (manifest, hex, readmes, upstream LICENSE);
  layout-only releases have no hex or readmes (`public/layout-releases.json`)
- `vendor/webupdi/` – vendored WebUPDI UPDI stack, see `UPSTREAM.md`

GitHub Actions: `deploy.yml` builds and deploys Pages on push to `main`; `ingest.yml` checks
daily for a new Anduril release (or ingests a given tag on manual dispatch), commits the data to
`main` and starts a deploy.

Planning documents: the current specs are in [`openspec/specs/`](openspec/specs/), the
completed changes in [`openspec/changes/archive/`](openspec/changes/archive/).

## License

The code in this repository is MIT, see [LICENSE](LICENSE). The vendored WebUPDI code is MIT
(© Microchip Technology Inc. and Manuel Kasper), see `vendor/webupdi/LICENSE`.

The Anduril hex files the site distributes (`public/releases/`) are copied unchanged from the
official releases and remain under **GPL-3.0**. Each release directory contains the upstream
LICENSE, and the manifest links the upstream release and source tree for that tag.
