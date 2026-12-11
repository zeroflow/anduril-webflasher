# `<anduril-light>`: read and write a light from your own page

`<anduril-light>` is a web component that lets another web page read an Anduril light and
write its settings, with the same safety rules as the
[flasher](https://zeroflow.github.io/anduril-webflasher/)'s own settings editor: a full
backup before every write, a build match over every flash byte, a layout check, the user's
confirmation inside the component, only changed bytes written, and a read-back compare.

A working example is published with the site:
[examples/widget.html](https://zeroflow.github.io/anduril-webflasher/examples/widget.html)
([source](../examples/widget.html)).

- [Loading it](#loading-it)
- [read()](#read)
- [write()](#write)
- [Host requirements](#host-requirements)
- [The backup](#the-backup)
- [Events](#events)
- [Errors](#errors)
- [What the user sees](#what-the-user-sees)
- [Theming](#theming)
- [What your page receives](#what-your-page-receives)
- [Content Security Policy](#content-security-policy)
- [The v1 promise](#the-v1-promise)

## Loading it

One module script and one element:

```html
<script type="module" src="https://zeroflow.github.io/anduril-webflasher/widget/v1/anduril-light.js"></script>

<anduril-light id="light"></anduril-light>
```

The element shows the light's display ("no device"), status lamps and a connect key. Nothing
else needs to be set up.

Subresource Integrity (`integrity="sha384-..."`) does not fit this URL: v1 is updated in place
with additive changes, so its hash changes with every release. A page that wants a fixed file
can copy `anduril-light.js` to its own server and pass the `catalog` attribute (below).

**Attributes**

| Attribute | Meaning |
|-----------|---------|
| `catalog` | Base URL of the firmware catalog (`releases.json`, manifests, hex files, layouts). Default: the site the module was loaded from. Set it to use a mirror or a local copy. |

**Browsers:** UPDI lights need Web Serial (Chrome, Edge, recent Firefox), ISP lights over a
USBasp need WebUSB (Chrome, Edge). In a browser with neither, the element says so and every
call rejects with `unsupported-browser`.

**Connecting** needs a user gesture, because the browser's device chooser does. Call `read()`
or `write()` from your own click handler and the chooser opens directly. Called at any other
time, the element shows its connect keys ("UPDI adapter (serial)", "USBasp (ISP)") and the call waits until
the user presses one. An adapter already granted to your origin is used without asking. The
element itself also reads a light when the user presses its connect key without a pending
call.

Only one operation runs at a time: a call made while another runs rejects with `busy` and
does not affect the running one.

## read()

```js
const light = document.getElementById('light');

document.getElementById('read').addEventListener('click', async () => {
  const r = await light.read();
  console.log(r.model, r.build, r.mcu, r.serial, r.layout?.fields.length);
});
```

`read(options?)` connects if needed, identifies the MCU, reads the full backup (flash, EEPROM,
fuses, user row or lock byte), matches the flash against the catalog, and resolves with:

| Field | Type | Meaning |
|-------|------|---------|
| `model` | `string \| null` | Model number, e.g. `"0461"`; from the version string when the build is not in the catalog; null without one. |
| `build` | `string \| null` | Build date `YYYY-MM-DD` from the version string. |
| `mcu` | `string` | `attiny1616`, `avr32dd20`, `attiny1634` or `attiny85`. |
| `name` | `string \| null` | Catalog name of the build, e.g. `hank-lume-x1`; null for an unknown build. |
| `serial` | `string \| null` | Factory serial number as uppercase hex; null on ISP MCUs, which have none. |
| `eeprom` | `Uint8Array` | The whole EEPROM. |
| `layout` | `object \| null` | The build's settings layout (format below); null when the light's flash equals no catalog hex with a layout. |
| `backup` | `object` | The full backup (see [The backup](#the-backup)). |

The connection and the backup stay open after `read()`. A later `write()` reuses the backup as
long as the same light (same MCU, signature and serial number) answers on the same connection.

**The settings layout** is the JSON file the catalog publishes per build
(`releases/<tag>/layouts/...`): `eepStart` (EEPROM address of the marker byte), `marker`
(`0xA5`), `size` (bytes of the settings struct after the marker), `fields` (each with `name`,
`offset`, `type` and `count`), `defaults` (hex), `build`, and `facts` (ramp size, channel
modes, strobe modes, aux patterns and colours). A field's EEPROM address is
`eepStart + 1 + offset`.

## write()

```js
document.getElementById('write').addEventListener('click', async () => {
  const file = document.getElementById('file').files[0];
  const bytes = new Uint8Array(await file.arrayBuffer());
  const eeprom = bytes[0] === 0x3a ? new TextDecoder().decode(bytes) : bytes; // ':' starts Intel HEX
  const r = await light.write({ eeprom, madeFor: { model: '0461', build: '2026-10-26' } });
  for (const c of r.changes) console.log(`${c.label}: ${c.from} → ${c.to}`);
});
```

`write(options)` takes:

| Option | Required | Meaning |
|--------|----------|---------|
| `eeprom` | yes | The image: Intel HEX text, or a `Uint8Array` starting at EEPROM address 0. |
| `madeFor` | yes | `{ model, build }`: the model number and build date (`YYYY-MM-DD`) the image was made for. |
| `require` | no | See [Host requirements](#host-requirements). |

In this order, the component:

1. refuses a call without `madeFor` (`invalid-image`), before any device chooser opens;
2. reads a backup of the connected light, unless the one from `read()` still applies, and hands
   it to your page (`backup` event, `keepBackup`);
3. refuses a light whose build is not in the catalog with a layout (`unknown-build`) and a
   `madeFor` with no catalog entry with a layout (`unknown-build`);
4. compares the layout of `madeFor` with the light's: EEPROM start, settings size, every
   field's name, offset, size and type, and the build facts (ramp size, channel modes, strobe
   modes, aux patterns and colours). Defaults are not compared. Any difference refuses the
   write (`mismatch`, naming the first difference). An image made for another release with
   the same layout and facts is accepted;
5. checks the image: long enough to cover the settings block, the marker `0xA5` at the start
   of the block, every value in its field's range (`invalid-image`, listing the problems).
   Bytes outside the settings block are ignored and never written;
6. when nothing changes, resolves with `{ changes: [] }` without asking;
7. otherwise lists every changed setting by name with its old and new value and waits for the
   user to press **write** in the component. Only the user's own press counts: a click
   dispatched by a script does nothing. **cancel** rejects with `cancelled`;
8. writes only the bytes of the changed fields, or the whole settings block with the marker
   when the light never saved settings, then reads the EEPROM back and compares the whole
   block (`verify` on a difference).

It resolves with:

| Field | Meaning |
|-------|---------|
| `changes` | One entry per changed setting: `label` (as shown, e.g. "ramp ceiling"), `name`, `from` and `to` (by meaning), `field` (layout field name), `old` and `new` (raw values). |
| `eeprom` | The EEPROM read back after the write. |

The light starts with the new settings after it is disconnected from the adapter.

## Host requirements

`read()` and `write()` take an optional `require` to accept only certain lights:

```js
await light.read({ require: { model: '0461' } });
await light.write({ eeprom, madeFor: { model: '0461', build: '2026-10-26' }, require: { build: '2026-10-26' } });
```

| Field | Compared with |
|-------|---------------|
| `model` | model number from the light's version string |
| `mcu` | the MCU |
| `build` | build date `YYYY-MM-DD` |
| `serial` | factory serial number (case and spaces ignored) |

A value that differs rejects with `mismatch`, and the error's `detail` names `field`,
`expected` and `found`. `read()` checks before the EEPROM is handed over, so a page that only
wants its own model never receives another light's backup. Requirements only narrow: they
cannot relax the layout check of `write()`.

## The backup

Every backup the component reads is handed to your page before anything is written, as a
`backup` event:

```js
light.addEventListener('backup', (e) => {
  const { backup, zipName, zip } = e.detail;
  const url = URL.createObjectURL(new Blob([zip()], { type: 'application/zip' }));
  // offer `url` as a download named `zipName`, or upload zip() to your server
});
```

`zip()` returns the same ZIP the flasher saves (Intel HEX per section and `backup.json` with
the checksums; see the [backup ZIP format](guide.md#backup-zip-format)). `backup` holds `mcu`,
`signature`, `serial`, `createdAt`, `modelNumber`, `versionString`, `flashEmpty` and
`sections` (`flash`, `eeprom`, `fuses`, and `userrow` or `lock`, each with `address`, `data`
and `sha256`).

**keepBackup.** To keep the backup before the user is asked to confirm a write, set an async
function. The component awaits it and shows its result as the word of its keep lamp; a throw
shows a fault with the message:

```js
light.keepBackup = async ({ zip, zipName }) => {
  await fetch('/backups/' + zipName, { method: 'PUT', body: zip() });
  return 'kept on server';
};
```

Neither the result nor a failure blocks the write: the backup has been read and offered, and
the user can always save it with the component's own **save ZIP** key. The ZIP lamp shows
"ZIP not saved" until they do.

The component stores nothing itself: no IndexedDB, no localStorage, no cookies. It makes no
request except fetching the catalog.

## Events

| Event | `detail` |
|-------|----------|
| `backup` | `{ backup, zipName, zip() }`, once per backup read, before any write. |
| `state` | `{ phase, section?, done?, total?, code?, message? }` on every change of step or progress. |

`phase` is one of `idle`, `connecting`, `reading`, `ready`, `confirming`, `writing`,
`verifying`, `failed`. While `reading`, `section` is the memory being read (`flash`, `eeprom`,
`fuses`, `userrow`, `lock`) or `catalog` while the build is matched, with `done` and `total`
in bytes. While `writing` and `verifying`, `done` and `total` count bytes. `failed` (after a
lost connection or a failed verify) carries the error's `code` and `message`.

```js
light.addEventListener('state', (e) => {
  const { phase, done, total } = e.detail;
  progress.textContent = total ? `${phase} ${Math.round((done / total) * 100)} %` : phase;
});
```

The `state` property gives the current state at any time.

## Errors

Every rejection is an `AndurilLightError` with a `code` and the `message` the component
shows. The class and the list of codes can be imported from the module:

```js
import { AndurilLightError, ERROR_CODES } from 'https://zeroflow.github.io/anduril-webflasher/widget/v1/anduril-light.js';
```

| Code | When |
|------|------|
| `cancelled` | The user pressed cancel in the confirmation, or "start over" during it. |
| `busy` | Another operation is running. |
| `unsupported-browser` | Neither Web Serial nor WebUSB. |
| `no-adapter` | The user closed the device chooser or the connect keys, or the adapter could not be opened. |
| `no-light` | The adapter opened, but no light answered, or the chip is not an MCU of any catalog light. The component shows the same advice as the flasher. |
| `locked` | The light's lock bits prevent reading. Nothing is erased; unlocking needs the flasher. |
| `unknown-build` | `write()`: the light's build or the `madeFor` build is not in the catalog with a layout. |
| `mismatch` | A [host requirement](#host-requirements) differs, or the layouts of image and light differ (`detail.field`, `detail.expected`, `detail.found`). |
| `invalid-image` | `write()`: no `madeFor`, no image, or the image is too short, lacks the marker or holds a value out of range (`detail.problems`). |
| `connection` | The connection was lost while reading or writing. No partial backup is handed over; after a lost write the backup from before it holds the previous settings. |
| `verify` | The settings read back differ from those written (`detail.field`: the first difference). |

New codes may be added within v1; treat an unknown code like `connection`.

## What the user sees

The component shows the flasher's display (model and name, MCU, signature, serial number,
flash size, build), a status line with lamps for the adapter, your page's keeping of the
backup and the ZIP, the current step with a progress bar, the confirmation with every change,
and the result ("settings written and verified" with the number of changes). Its keys are the
connect keys, **save ZIP** and **start over**. Start over disconnects and discards the session
backup.

## Theming

The component draws into its own shadow root and changes nothing in your page. It follows
your page's `color-scheme` (light values when none is set). Three custom properties can be
set on the element:

```css
anduril-light {
  --anduril-accent: #8a2be2;     /* focus ring and primary key */
  --anduril-background: #fff;    /* panel background */
  --anduril-font: Inter, sans-serif;
}
```

Without `--anduril-font` it uses Archivo when your page loads that font, else the system UI
font; it loads no fonts itself.

## What your page receives

Be clear with your users about this: a page that uses the component receives the light's
**factory serial number**, its **whole flash** (the installed firmware) and its **whole
EEPROM** (the settings), with every `read()` result and every `backup` event. The browser's
device chooser names your page's origin, so the user grants the adapter to your page, not to
this site. What your page does with the data is up to your page; the component sends nothing
anywhere.

The component guards against wrong images and honest mistakes. It cannot guard a user against
a hostile page, which already holds the port the user granted it.

## Content Security Policy

A page with a Content-Security-Policy needs the site in two directives:

```
script-src  https://zeroflow.github.io;
connect-src https://zeroflow.github.io;
```

`connect-src` covers the catalog fetches (use the mirror's origin with a `catalog`
attribute). The stylesheet is a constructed stylesheet and the component sets no inline
style attributes, so `style-src` needs no entry in current browsers. Browsers without
constructable stylesheets fall back to a `<style>` element in the shadow root, which needs
`style-src 'unsafe-inline'`. The ZIP download of **save ZIP** uses a `blob:` URL.

## The v1 promise

Within `widget/v1/` the component changes only additively: new optional parameters, new result
fields, new events and new error codes. The catalog paths it reads (`releases.json`, the
release manifests, `hex/` and `layouts/` below each release) and the layout format stay
compatible as long as v1 is published. A breaking change gets `widget/v2/`, and v1 stays
published.
