# anduril-webflasher

Browser-based backup, identification and update tool for flashlights running
[Anduril](https://github.com/ToyKeeper/anduril), built on the UPDI core of
[WebUPDI](https://github.com/manuelkasper/webupdi).

Site: <https://zeroflow.github.io/anduril-webflasher/>

## What it does

1. **Connect** to the light through a serial UPDI adapter, right in the browser.
2. **Back up** the whole memory (flash, EEPROM, fuses, user row) as files you save locally.
3. **Identify** the installed firmware from the backup: the Anduril version string
   (`MMMM.YYYY-MM-DD`, e.g. `0453.2026-10-26`) gives model number and build date, cross-checked
   against the chip's signature.
4. **Offer** the matching hex from the official release, and say whether it is newer.
5. **Flash** it (chip erase + write) and **verify** it by reading the flash back.

Flashing a different model needs an explicit confirmation, a hex for another MCU is refused,
and fuses are never written. A saved flash backup can be restored with the same page.

The catalog lists every hex of each ingested release with model number, MCU and name from the
release's `MODELS` file. Lights with ISP-only MCUs (attiny85, attiny1634) are download-only;
flash those with a USBasp and avrdude.

| MCU        | Interface | In-browser flashing                          |
|------------|-----------|----------------------------------------------|
| attiny1616 | UPDI      | yes                                          |
| avr32dd20  | UPDI      | yes                                          |
| attiny1634 | ISP       | download only                                |
| attiny85   | ISP       | download only                                |

### Look

The page is laid out like an instrument front panel. The device readout sits on one dark
display: the model number as Version Check blinks it, the MCU, the signature, the flash size
and the build date. The current step is set in reverse, and results are announced with a lamp. Each colour
has one meaning: blue marks the primary key and keyboard focus, green means verified, amber
means working, red means fault. The theme switch at the top right offers **system**, **light**
and **dark**. The choice is stored in the browser and applied before the page first renders.

| Light | Dark |
|-------|------|
| ![Wizard after backup and identification, light theme](docs/screenshots/wizard-light.png) | ![Wizard after a verified flash, dark theme](docs/screenshots/wizard-dark.png) |

## Requirements

- A browser with the
  [Web Serial API](https://developer.mozilla.org/docs/Web/API/Web_Serial_API) for
  flashing (e.g. Chrome, Edge, recent Firefox). Other browsers, such as Safari, can
  browse the catalog and download hex files.
- A serial UPDI adapter: a USB-serial adapter with a 1k–4.7k resistor between TX and RX,
  or a ready-made one such as the thefreeman UPDI pogo adapter. The classic Hank/Emisar
  programming kits are USBasp (ISP) adapters and do not work for UPDI lights.
  See the [hardware help](https://zeroflow.github.io/anduril-webflasher/hardware.html).

## Development

```bash
npm install
npm run dev          # dev server
npm test             # Vitest
npm run build        # type-check + production build into dist/
npm run ingest -- --tag r2026-10-26   # ingest an Anduril release into public/
```

During `npm run dev`, `?fake=attiny1616&model=0631&date=2025-01-01` replaces the serial port
with an in-memory light (flags: `locked`, `absent`, `slow` to watch the progress bars,
`failwrite` for an interrupted flash). This is not included in production builds.

Layout:

- `src/lib/` – shared parsing: `MODELS`, hex name matching, version strings, Intel HEX, backups
- `src/workflow/` – workflow state machine, WebUPDI adapter, fake programmer
- `src/ui/` – catalog and wizard views, front-panel parts (`panel.ts`), theme switch (`theme.ts`),
  styles with all colours as tokens (`styles.css`; `tests/contrast.test.ts` checks contrast)
- `scripts/` – release ingest (also used by CI)
- `public/releases/<tag>/` – ingested release data (manifest, hex, readmes, upstream LICENSE)
- `vendor/webupdi/` – vendored WebUPDI UPDI stack, see `UPSTREAM.md`

GitHub Actions: `deploy.yml` builds and deploys Pages on push to `main`; `ingest.yml` checks
daily for a new Anduril release (or ingests a given tag on manual dispatch), commits the data to
`main` and starts a deploy.

Planning documents: [`openspec/changes/archive/2026-12-07-add-anduril-web-flasher/`](openspec/changes/archive/2026-12-07-add-anduril-web-flasher/),
[`openspec/specs/appearance/`](openspec/specs/appearance/) (archived change: [`2026-12-07-adopt-instrument-design-language`](openspec/changes/archive/2026-12-07-adopt-instrument-design-language/)).

## License

The code in this repository is MIT, see [LICENSE](LICENSE). The vendored WebUPDI code is MIT
(© Microchip Technology Inc. and Manuel Kasper), see `vendor/webupdi/LICENSE`.

The Anduril hex files the site distributes (`public/releases/`) are copied unchanged from the
official releases and remain under **GPL-3.0**. Each release directory contains the upstream
LICENSE, and the manifest links the upstream release and source tree for that tag.
