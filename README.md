# anduril-webflasher

Browser-based backup, identification and update tool for flashlights running
[Anduril](https://github.com/ToyKeeper/anduril), built on the UPDI core of
[WebUPDI](https://github.com/manuelkasper/webupdi).

Site: <https://zeroflow.github.io/anduril-webflasher/>

## What it does

1. **Connect** to the light through a serial UPDI adapter, right in the browser.
2. **Back up** the whole memory (flash, EEPROM, fuses, user row). The backup is kept in the
   browser and can be saved as one ZIP.
3. **Identify** the installed firmware from the backup: the Anduril version string
   (`MMMM.YYYY-MM-DD`, e.g. `0453.2026-10-26`) gives model number and build date, cross-checked
   against the chip's signature.
4. **Offer** the matching hex from the official release, and say whether it is newer.
5. **Flash** it (chip erase + write) and **verify** it by reading the flash back.

Flashing a different model needs an explicit confirmation, a hex for another MCU is refused,
and fuses are never written. A saved flash backup can be restored with the same page.

The whole update happens in the **Update a light** frame. A status line under the readout
shows the link ("UPDI connected"), whether this backup is kept in the browser and whether it
was saved as a ZIP, with two keys: **save ZIP** (any time until you start over; optional)
and **start over** (back to step 1 for the next light; stored backups stay, and it asks
first only if the backup would otherwise be lost). Refusals and errors are framed in red
with a lamp and are scrolled into view; after each step the page brings the next one into
view. The full checksums of the backup are folded away under "checksums of this backup".

### Backups

Each light is recognised by its chip's factory serial number (read from the signature row;
the readout shows it). Every backup of an identified chip is kept in this browser
(IndexedDB) under that chip, and the same content is stored only once: reconnecting an
unchanged light only updates "last seen", while changed settings give a new state. When a
known light connects, its entry in **Backups in this browser** opens with its stored states,
newest first; each can be downloaded or its flash restored onto the connected light (the
progress shows in the frame above). You can name each light there; states and lights are
deleted only when you delete them. A reconnect during recovery keeps the session's backup only for
the same chip; another light gets its own fresh backup first.

ISP lights (attiny85, attiny1634 over a USBasp) have no serial number, so their backups are
kept by model instead: one entry per MCU and model number found in the flash, named after
the model as in the readout (e.g. "hank noctigon-dm11-boost"), which can hold backups of
several lights and has no name of its own. A backup
without a model number is only offered as ZIP. Restoring a stored state or a file onto an ISP
light always asks first, since the page cannot tell which light it came from; every reconnect
of an ISP light starts a new session with a new backup.

**Backups in this browser**, below the wizard, lists every stored light with its name (or
MCU) as heading and MCU, serial number, number of states and last seen in aligned columns,
also without a connected light and in browsers without Web Serial. Open a light to see its
states in a table (date, model, version, content: flash and EEPROM each as a small
fingerprint mark plus the first checksum digits, full SHA-256 values folded away). There
you can download a state as backup ZIP, rename the light, and delete a state or the whole
light (each after a confirmation); restoring is offered for the connected light only. The
wizard and the overview show the same data: a change in one shows in the other at once.

A backup ZIP (`<name or model>_<mcu>_<date-time>.zip`) holds `flash.hex`, `eeprom.hex`,
`fuses.hex` and `userrow.hex` as Intel HEX from offset 0 (as `avrdude -U <mem>:r:<file>:i`
writes them) plus `backup.json` with MCU, signature, serial number, chip name, model,
version and the SHA-256 of each section. Restore accepts this ZIP and checks the flash
checksum before writing anything; flash `.hex` files from older backups
(`…_<mcu>_<date-time>_flash.hex`) are still accepted.

**Export all** and **import** are in the overview. Export all downloads the whole library
as one ZIP (`library.json` plus one folder per state); import takes such an export or a
single backup ZIP, verifies every checksum and merges without duplicates. The page asks the
browser for persistent storage and the overview shows whether it was granted; without it
the browser may clear the backups, so export a copy.

Privacy: serial numbers, chip names and backup data stay in your browser. The page never
sends them anywhere; they only leave the browser in files you download.

The catalog lists every hex of each ingested release with model number, MCU and name from the
release's `MODELS` file. Lights with ISP MCUs (attiny85, attiny1634) are flashed over a USBasp
(experimental, WebUSB) with the same backup, flash, verify and restore steps as UPDI lights;
avrdude remains an alternative.

| MCU        | Interface | In-browser flashing                          |
|------------|-----------|----------------------------------------------|
| attiny1616 | UPDI      | yes                                          |
| avr32dd20  | UPDI      | yes                                          |
| attiny1634 | ISP       | yes, over a USBasp (experimental)            |
| attiny85   | ISP       | yes, over a USBasp (experimental)            |

### Look

The page is laid out like an instrument front panel. The device readout sits on one dark
display: the model number and, smaller, the build date as Version Check blinks them (dots in
rows of five, 0 as a short bar); next to them the model name, the MCU, the signature, the serial, the flash size and
whether the build is the latest release. The flash key names the release it writes. The current step is set in reverse, and results are announced with a lamp. Each colour
has one meaning: blue marks the primary key and keyboard focus, green means verified, amber
means working or an update waiting to be flashed, red means fault. The theme switch at the top right offers **system**, **light**
and **dark**. The choice is stored in the browser and applied before the page first renders.

| Light | Dark |
|-------|------|
| ![Wizard after backup and identification, light theme](docs/screenshots/wizard-light.png) | ![Wizard after a verified flash, dark theme](docs/screenshots/wizard-dark.png) |

## Requirements

- A browser with the
  [Web Serial API](https://developer.mozilla.org/docs/Web/API/Web_Serial_API) for
  flashing (e.g. Chrome, Edge, recent Firefox). Other browsers, such as Safari, can
  browse the catalog and download hex files.
- For UPDI lights, a serial UPDI adapter: a USB-serial adapter with a 1k–4.7k resistor
  between TX and RX, or a ready-made one such as the thefreeman UPDI pogo adapter.
- For ISP lights (attiny85, attiny1634), a USBasp such as the classic Hank/Emisar kit, and a
  browser with WebUSB (Chrome, Edge). It backs up, flashes and verifies ISP lights
  (experimental); avrdude remains an alternative. A USBasp cannot flash UPDI lights. Browser access:
  WinUSB driver via Zadig on Windows (avrdude 7+ keeps working, avrdude 6 does not), the udev rule
  `SUBSYSTEM=="usb", ATTR{idVendor}=="16c0", ATTR{idProduct}=="05dc", MODE="0660", TAG+="uaccess"`
  on Linux, nothing on macOS.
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
`failwrite` for an interrupted flash, `empty` for erased flash, `serial=<hex>` for the chip
serial number, `serial2=<hex>` to alternate with a second chip on every connect,
`eeprom=<hex>` for the EEPROM content). This is not included in production builds.

Layout:

- `src/lib/` – shared parsing: `MODELS`, hex name matching, version strings, Intel HEX, backup
  ZIPs, the backup library (`library.ts`, IndexedDB in `library-idb.ts`, export/import in
  `library-transfer.ts`, the page-wide store with change notification in `library-store.ts`)
- `src/workflow/` – workflow state machine, WebUPDI adapter, fake programmer
- `src/ui/` – catalog, wizard and backup overview views (`overview-model.ts`, `overview-view.ts`; shared state table in `library-view.ts`), front-panel parts (`panel.ts`), theme switch (`theme.ts`),
  styles with all colours as tokens (`styles.css`; `tests/contrast.test.ts` checks contrast)
- `scripts/` – release ingest (also used by CI)
- `public/releases/<tag>/` – ingested release data (manifest, hex, readmes, upstream LICENSE)
- `vendor/webupdi/` – vendored WebUPDI UPDI stack, see `UPSTREAM.md`

GitHub Actions: `deploy.yml` builds and deploys Pages on push to `main`; `ingest.yml` checks
daily for a new Anduril release (or ingests a given tag on manual dispatch), commits the data to
`main` and starts a deploy.

Planning documents: [`openspec/changes/archive/2026-12-07-add-anduril-web-flasher/`](openspec/changes/archive/2026-12-07-add-anduril-web-flasher/),
[`openspec/specs/backup-library/`](openspec/specs/backup-library/) (backups in the browser; archived changes: [`2026-12-07-add-backup-library`](openspec/changes/archive/2026-12-07-add-backup-library/), [`2026-12-07-add-backup-overview`](openspec/changes/archive/2026-12-07-add-backup-overview/)),
[`openspec/specs/appearance/`](openspec/specs/appearance/) (archived change: [`2026-12-07-adopt-instrument-design-language`](openspec/changes/archive/2026-12-07-adopt-instrument-design-language/)).

## License

The code in this repository is MIT, see [LICENSE](LICENSE). The vendored WebUPDI code is MIT
(© Microchip Technology Inc. and Manuel Kasper), see `vendor/webupdi/LICENSE`.

The Anduril hex files the site distributes (`public/releases/`) are copied unchanged from the
official releases and remain under **GPL-3.0**. Each release directory contains the upstream
LICENSE, and the manifest links the upstream release and source tree for that tag.
