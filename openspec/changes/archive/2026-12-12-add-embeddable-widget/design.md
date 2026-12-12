# Design

## Context

See proposal.md for the motivation.

The page's light access lives in `Workflow` (`src/workflow/machine.ts`, about 1170 lines). It
drives the `Programmer` interface (`updi-programmer.ts` over Web Serial, `usbasp-programmer.ts`
over WebUSB), reads the backup, identifies the build with `matchBuild()`
(`src/lib/build-match.ts`: version string picks candidates, the flash must equal the catalog
hex over every byte), and writes settings with `planWrite()` and `verify()`
(`src/lib/settings.ts`). It is also tied to the backup library, favourites, restore, the
locked-chip path and firmware flashing, none of which a host page needs.

`CatalogSource` (`src/ui/data.ts`) fetches `releases.json`, manifests, hex files and layouts by
relative URL, which only works on this site's origin. `src/ui/panel.ts` renders the display,
lamps and keys as HTML strings with `html```; the page's styles are global (`styles.css`).

The EEPROM carries no identity (marker `0xA5`, then `struct Config`; no version, no checksum),
so bytes written under the wrong layout are accepted by the firmware without complaint. The
catalog's layouts and build facts are the only way to know what an image means.

## Goals / Non-Goals

**Goals:**
- A host page needs one script tag, one element and two calls to read a light and write its
  settings, on UPDI and ISP lights.
- The safety rules of the page's settings write hold for every host, whatever the host does:
  backup before write, build match, layout check, user confirmation, changed bytes only,
  read-back compare.
- The core has no DOM and no storage, so the page can later move onto it (the stated
  direction) without another rewrite.

**Non-Goals:**
- Moving the page's `Workflow` onto the core in this change. Only the settings write and
  read-back sequence is shared now (D1).
- Firmware flashing, restore, the locked-chip erase path and the backup library in the widget.
- Protecting users from a malicious host. A host already has the serial port the user granted
  it; the widget's rules guard against wrong data and honest mistakes, not against the host's
  own code (see Risks).

## Decisions

### D1. A new headless session in `src/core/`, not a wrapper around `Workflow`

`src/core/session.ts` is a small state machine: `idle -> connecting -> reading -> ready ->
confirming -> writing -> verifying -> ready | failed`. It owns one `Programmer`, the session
backup and the build match, and emits state changes to a listener. It imports from
`src/lib/` and `src/workflow/` (`programmer`, `memory-map`, `identify`, `adapter`) but nothing
from `src/ui/` and nothing that stores.

The settings write loop and read-back compare of `Workflow.writeSettings()` move into one
function, `writeSettingsBlock(prog, mcu, layout, eeprom, edited)`, which returns the read-back
or the first differing field. `Workflow` and the session both call it. That is the first piece
of the page moving onto the core.

*Alternative:* expose `Workflow` with the library and favourites switched off. Rejected: every
action would carry flags for features the widget does not have, and the coupling the page
should lose would become a public contract.

### D2. A custom element in an ES module under `widget/v1/`

A second Vite build in library mode (`src/widget/index.ts`) produces
`dist/widget/v1/anduril-light.js`, one ES module that defines `<anduril-light>`. The catalog
base URL defaults to the site the module was loaded from (`new URL('../../', import.meta.url)`),
so a host passes nothing. A `catalog` attribute overrides it, for a mirror or a local test.
`CatalogSource` takes that base URL; the page passes its own (`./`).

*Alternatives:* an iframe of this site. Rejected: it needs `allow="serial; usb"` from the host,
its storage is partitioned per top-level site anyway, and every call becomes a `postMessage`
protocol. A hand-off to this page in a new tab. Rejected: the user asked for the light in the
host's page. An npm package. Possible later from the same entry; the script tag comes first
because it needs no build on the host's side.

### D3. Shadow DOM, styles from the page's tokens

The element renders into a shadow root with its own stylesheet: the panel, lamp and key rules
from `styles.css`, with the page's colour tokens. It follows the host's `color-scheme` and
exposes a few custom properties (accent, background, font) for hosts that want to match their
theme. `@font-face` does not apply from inside a shadow root, so the widget names Archivo
first and falls back to the system UI font; it does not inject fonts into the host document.
The view reuses `display()`, `statusLine()` and `key()` from `src/ui/panel.ts`.

### D4. Connecting needs a user gesture; one operation at a time

`navigator.serial.requestPort()` and `navigator.usb.requestDevice()` need user activation.
An adapter already granted to this origin is used without asking (the page's rules in
`adapter.ts`). Otherwise `read()` and `write()` take an optional `adapter: 'updi' | 'usbasp'`:
called with it from the host's click handler, the widget uses that activation and opens that
chooser. Without it, a browser with only one of Web Serial and WebUSB opens that chooser; a
browser with both (Chrome, Edge) shows the connect keys and the call waits, since guessing
UPDI would leave a USBasp user no way to connect from the host's button. A call without user
activation always shows the connect keys and waits.

Only one operation runs at a time. A second call while one runs rejects with `busy`; the
first is not affected.

### D5. The session keeps the connection and the backup

After `read()` the connection stays open and the session keeps the backup. A `write()` on that
connection reuses it when MCU, signature and serial number are unchanged (ISP: the same open
connection, since ISP MCUs have no serial). A write on a new connection, or after "start
over", reads a new backup first. This is the page's "different light" rule.

ISP MCUs have no serial number, so the signature cannot tell two attiny85 apart on the same
USBasp, and the user may take any time over the confirmation. So after the user presses
"write" and before any byte is written, the widget reads the EEPROM again and compares it with
the session copy the plan was made from. When they differ, nothing is written, the session
backup is dropped and the call rejects with `light-changed`; the next call reads a new backup.
The cost is one EEPROM read (at most 512 bytes) per write.

### D6. A write is accepted when the image's build and the light's build agree in meaning

The host names the build the image was made for: `madeFor: { model, build }`. The widget
resolves it in the catalog and loads that entry's layout (A). It matches the light's flash with
`matchBuild()` and gets the light's layout (B). The write is accepted only when:

- the light's build is matched and has a layout (unknown builds are refused, as in the page);
- A and B have the same EEPROM start, the same struct size and the same field list (name,
  offset, size, type per field);
- A and B have the same build facts (ramp size, channel modes, strobe modes, aux patterns and
  colours), because a value such as a channel mode index only means the same thing when the
  build's modes are the same.

Defaults are not compared: the image supplies every value. A layout without build facts on
either side is refused (`mismatch`): its values' meaning cannot be compared.

When `madeFor` names exactly the light's build, the check is trivially true. When the host
gives no `madeFor`, the write is refused: a host cannot opt out of knowing what its bytes mean.

*Alternative:* require the exact same model and build. Rejected: most releases keep the
layout, and kotaraka's editor already reasons in "fits / doesn't fit" across releases. It is
still available to a host as a check (D7).

### D7. Host checks only narrow

`write()` and `read()` take an optional `require: { model?, mcu?, build?, serial? }`. Each
given field must equal the light's; otherwise the call rejects with `mismatch` and names the
field, the expected and the found value. A `require` can add conditions to D6 but never
replace it. A `read()` with `require` refuses before reading the EEPROM, so a host that only
wants its own model does not receive another light's backup.

### D8. The image: whole EEPROM from address 0, checked before anything is shown

`eeprom` is Intel HEX text or a `Uint8Array`, starting at EEPROM address 0, at least
`EEP_START + 1 + struct size` long. The byte at `EEP_START` must be `0xA5`. Every field value
must lie in its field's range (the page's `validate()` over layout B and its facts). Bytes
outside the settings block are ignored and never written. A failure rejects with
`invalid-image` and lists what is wrong, before the user is asked anything.

The plan is `planWrite()` against the light's current EEPROM: only changed bytes, or the whole
block with the marker when the light never saved settings.

### D9. The user confirms inside the widget, and a host cannot skip it

Before writing, the widget lists every changed setting by name with old and new value by
meaning (`describeChange()`, as the page's confirm step), with "write" and "cancel" keys. The
write starts only from a trusted click (`event.isTrusted`) on "write", so a host script cannot
press it. "Cancel" rejects the call with `cancelled`. When nothing changes, the call resolves
with `{ changes: [] }` without writing.

### D10. The backup goes to the host, and the host decides what "kept" means

The widget dispatches a `backup` event as soon as a backup is complete (before any write),
with the backup, its ZIP name, and `zip()` returning the ZIP bytes (`buildBackupZip()`). A
host that wants to keep it before a write sets the `keepBackup` property to an async function;
the widget awaits it before it shows the confirmation. Its result is a short word for the lamp
(for example "kept on server"); a throw turns the lamp to a fault with the message. Neither
blocks the write: as on the page, the backup has been read and offered, and saving it is the
user's or the host's choice. The "save ZIP" key and its lamp are always there.

`read()` also returns the backup. The widget stores nothing: no IndexedDB, no localStorage.

### D11. Results and errors

`read()` resolves with `{ model, build, mcu, name, serial, eeprom, layout, backup }`; `layout`
is null for an unknown build, `serial` is null on ISP MCUs. `write()` resolves with
`{ changes, eeprom }` (the read-back). Rejections are `AndurilLightError` with a `code`:
`cancelled`, `busy`, `unsupported-browser`, `no-adapter`, `no-light`, `locked`,
`unknown-build`, `mismatch`, `invalid-image`, `connection`, `verify`, `light-changed`,
`catalog`, and a message the widget also shows. Progress is a `state` event with the phase and
progress counts.

`catalog` means the catalog could not be read (offline, mirror down, a host CSP), as opposed
to `unknown-build`, where it was read and has no such build. `write()` rejects with it; `read()`
still resolves, since the backup is valid, with a null layout and `catalogError` holding the
reason (null otherwise). The `detail` of a layout `mismatch` (field, expected, found) is
display text, not a format hosts can parse.

### D12. `v1` is a promise

Within `widget/v1/` changes are additive only: new optional parameters, new result fields, new
error codes. The catalog paths the widget reads (`releases.json`, manifests, `hex/`,
`layouts/`) and the layout format are part of the promise, since every host fetches them. A
breaking change gets `widget/v2/`, and `v1` stays published.

## Risks / Trade-offs

- [The host receives the serial number and the full flash and EEPROM] → The documentation
  says so plainly. The browser's port chooser names the host's origin, so the user grants
  access to the host, not to this site. The widget itself sends nothing anywhere.
- [A malicious host can bypass the widget and write the port itself] → Accepted. The widget
  protects users from wrong images and buggy hosts (D6–D9), not from a hostile page; no
  embeddable component can.
- [Build matching downloads hex files from this site for every host visit] → The version
  string limits candidates to usually one hex per release; the manifest cache in
  `CatalogSource` is per session.
- [The site moves or GitHub Pages stops sending CORS headers] → The `catalog` attribute lets
  hosts point at a mirror; `v1` paths are kept (D12).
- [Host Content-Security-Policy blocks the module or the catalog fetches] → The integration
  guide lists the `script-src` and `connect-src` entries needed.
- [ISP lights have no serial, so backup reuse cannot tell two chips apart; a light can be
  swapped during the confirmation] → The EEPROM is read again after "write" is pressed and
  compared with the session copy (D5).
- [Two copies of the settings write logic drift] → Avoided by D1: one function for both.
- [Firefox: Web Serial only, no WebUSB] → ISP lights need Chrome or Edge, as on the page; the
  widget says so with `unsupported-browser`.

## Migration Plan

Nothing to migrate: the change adds files to the published site and changes no page
behaviour. Rollback before any host depends on it is removing `widget/`. Once a host uses
`v1`, `v1` stays published (D12).

## Open Questions

- Which custom properties to expose for theming beyond accent, background and font. Can grow
  additively within `v1`.
- Whether to also publish the module to npm. Same entry, a later decision.
