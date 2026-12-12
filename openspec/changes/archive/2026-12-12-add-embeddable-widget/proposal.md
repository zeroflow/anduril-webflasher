# Proposal

## Why

Reading and writing a light's EEPROM in the browser exists only inside this page. Other tools
that work on Anduril settings, such as kotaraka's
[anduril-eeprom-editor](https://github.com/kotaraka/anduril-eeprom-editor), still tell their
users to dump and write the EEPROM with avrdude, and cannot tell which light or build a dump
came from. ESPHome solved the same problem for its projects with a script tag and one web
component ([esphome-project-template](https://github.com/esphome/esphome-project-template)).
This change offers the page's light access the same way, so another page can read a light and
write its settings with a few lines of code, and so this page becomes one host of that
facility rather than the only one.

## What Changes

- **A web component, `<anduril-light>`,** loaded with one `<script type="module">` from this
  site's GitHub Pages under a versioned path (`widget/v1/`). It shows the panel display, status
  lamps and key row the page shows after a flash (model, MCU, signature, serial, flash size,
  build; adapter, backup and ZIP lamps; "save ZIP", "start over").
- **`read()`** connects (UPDI or USBasp), identifies the MCU and the build, reads the full
  backup and resolves with model number, build, MCU, serial, the EEPROM bytes, the build's
  settings layout when the catalog has one, and the backup.
- **`write()`** takes an EEPROM image and the model and build it was made for. The widget
  reads the backup first (or reuses the one from `read()` for the same light), refuses a light
  whose build layout differs from the one the image was made for, shows the changed settings
  by name, and writes only after the user confirms in the widget, checking the light again right
  before writing. It writes only the changed
  bytes of the settings block (the whole block when the light never saved settings) and
  compares the read-back.
- **Host checks** can narrow which lights are accepted (model, MCU, build, serial); they
  cannot widen the layout check.
- **Backups belong to the host.** The widget always reads a full backup before a write and
  hands it to the host as an event; the host may keep it, upload it or ignore it. The widget's
  own "save ZIP" key stays available. The widget stores nothing itself.
- **A shared, headless core** for connect, identify, backup, check, write and verify, with no
  DOM and no storage. The widget is its first user. The page keeps its own workflow for now;
  moving the page onto the core is the stated direction, not part of this change.
- **An example page** (`examples/`) with the smallest working integration, published with the
  site.
- **Not in this change:** flashing firmware through the widget, settings given by meaning
  (profile JSON) instead of an image, moving the main page onto the core, an iframe or
  hand-off variant.

## Capabilities

### New Capabilities

- `embeddable-widget`: the `<anduril-light>` component and its contract with a host page —
  loading, the `read()` and `write()` operations, the layout and host checks, the confirmation
  inside the widget, the backup handed to the host, what the widget shows, errors, and the
  versioned path and its stability.

### Modified Capabilities

None. The page's own behaviour does not change. The rules the widget shares with the page
(backup before write, build match over every hex byte, changed bytes only, read-back compare)
are stated for the widget in its own spec.

## Impact

- **Code:** new `src/core/` (headless session over `Programmer`, `matchBuild`, `planWrite`,
  `verify`, backup read), new `src/widget/` (custom element, shadow DOM styles, view built from
  `src/ui/panel.ts`). The settings write and read-back of `Workflow.writeSettings()`
  (`src/workflow/machine.ts`) moves into a function both use. `CatalogSource` gets a base URL,
  since the widget runs on another origin.
- **Build:** a second Vite build in library mode producing one ES module under
  `dist/widget/v1/`; the example page as an extra entry.
- **Catalog:** `releases.json`, manifests, hex files and layouts are fetched cross-origin by
  host pages; their paths and the layout format become part of the v1 contract.
- **Tests:** core session against `fake-programmer.ts`; widget view tests; layout comparison.
- **Docs:** an integration guide (script tag, API, events, errors, what the host receives,
  including the serial number), README link.
