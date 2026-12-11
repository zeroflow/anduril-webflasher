# Tasks

## 1. Shared pieces the page and the core both use

- [x] 1.1 Give `CatalogSource` a base URL (`catalogSource(base)`, page passes `./`) and move it with `getJson`, `loadHexImage` and `loadLayout` out of `src/ui/` into `src/lib/` (design D2); verify `tests/build-match.test.ts` and `tests/catalog-ui.test.ts` pass and a new test fetches from a stub base URL
- [x] 1.2 Extract `writeSettingsBlock(prog, mcu, layout, eeprom, edited)` from `Workflow.writeSettings()`: page-size write steps, read-back, `verify()`, returning the read-back or the first differing field, with progress callback (design D1); `Workflow` calls it; verify `tests/settings-workflow.test.ts` and `tests/isp-workflow.test.ts` pass unchanged
- [x] 1.3 Add `layoutsAgree(a, b)` in `src/lib/`: EEPROM start, struct size, field name/offset/size/type and build facts compared, defaults ignored, first difference returned (design D6); verify unit tests with the r2026-09-12 and r2026-10-26 0461 layouts (agree), 0461 vs 0281 (field differs), and a facts-only difference (channel modes)
- [x] 1.4 Add `checkImage(layout, bytes)` in `src/lib/`: Intel HEX or bytes from address 0, covers the settings block, marker at `EEP_START`, every value within its range via `validate()` (design D8); verify unit tests for a valid image, a short image, a missing marker, an out-of-range value, and trailing bytes being ignored

## 2. Headless core session

- [x] 2.1 Create `src/core/session.ts` with the states of design D1, one `Programmer`, a listener for state changes, `AndurilLightError` with the codes of design D11, and the `busy` rule (D4); verify a test that a second call while reading rejects with `busy` and the first completes, and `npm run typecheck` shows `src/core/` imports nothing from `src/ui/` or the library stores
- [x] 2.2 `connect()` and `read()`: adapter choice via `adapter.ts`, MCU from signature, serial, full backup (reuse the page's read sequence), `matchBuild()`, result fields of design D11, `locked`, `no-light` and `connection` errors, no partial backup on loss; verify session tests with `fake-programmer.ts` for a matched UPDI light, an unknown build, an attiny1634 (null serial), a locked chip and a mid-read disconnect
- [x] 2.3 Required values on `read()` and `write()` (design D7): checked after identification and before the EEPROM is returned, `mismatch` naming field, expected and found; verify tests for a wrong model on read (no EEPROM in the error) and a required build on a layout-equal light
- [x] 2.4 Backup reuse and handover (design D5, D10): reuse while the connection is open and MCU, signature, serial are equal; emit the backup before any write; await an optional keep hook, record its word or fault, never block; verify tests for write-after-read (one backup read), write-without-read, reconnect to another fake chip, hook success, hook throw
- [x] 2.5 `write()`: require `madeFor`, resolve it in the catalog (`unknown-build`), `layoutsAgree()` against the light's match (`mismatch`), `checkImage()` (`invalid-image`), `planWrite()`, a `confirming` state that waits for `confirm()` or `cancel()`, then `writeSettingsBlock()` (`verify`, `connection`); no changes resolves without confirming; verify session tests for each scenario of the spec's write requirements, including a never-saved fake EEPROM written as a whole block

## 3. The `<anduril-light>` element

- [x] 3.1 Create `src/widget/index.ts` defining `<anduril-light>` with a shadow root, the `catalog` attribute (default from `import.meta.url`), `read()`, `write()`, `keepBackup`, and `backup` and `state` events forwarding the session (design D2, D10, D11); verify element tests in jsdom with a fake programmer injected through a test hook
- [x] 3.2 Build the view from `display()`, `statusLine()` and `key()` of `src/ui/panel.ts`: display, adapter/keep/ZIP lamps, "connect", "save ZIP", "start over", step and progress, notice, result (spec "What the component shows"); verify view tests for no device, reading, verified write and start over
- [x] 3.3 Confirmation view with `describeChange()` rows and "write" / "cancel" keys; "write" acts only on `event.isTrusted` (design D9); verify tests that a synthetic click writes nothing and a trusted click (simulated through the test hook) writes, and that cancel rejects with `cancelled`
- [x] 3.4 Shadow stylesheet from the panel, lamp and key rules and colour tokens of `styles.css`, following `color-scheme`, with custom properties for accent, background and font and a system font fallback (design D3); verify a CSS test that the widget sheet has no global selectors and `tests/contrast.test.ts` passes for the widget tokens in light and dark
- [x] 3.5 Connect on gesture: open the chooser directly when called with user activation, otherwise show "connect" and wait; `unsupported-browser` without Web Serial and WebUSB; `no-adapter` when the chooser is closed (design D4); verify element tests for each case with stubbed `navigator.serial`/`navigator.usb`

## 4. Build, example and documentation

- [x] 4.1 Add a Vite library build producing `dist/widget/v1/anduril-light.js` as one ES module, run from `npm run build`; verify the built file exists, imports nothing external, and a test loads it in jsdom and finds the custom element defined
- [x] 4.2 Add `examples/widget.html` as a build entry: read button showing model, build and layout; file input plus model and build fields for `write()`; a `backup` listener offering the ZIP (spec "Example integration"); verify it builds into `dist/examples/` and works in the dev server with the fake light (`src/dev-fake.ts`)
- [x] 4.3 Write `docs/widget.md`: script tag, attributes, `read()`/`write()` parameters and results, `keepBackup`, events, error codes, the v1 promise (design D12), what the host receives (serial number, full flash and EEPROM), and the CSP entries a host needs; link it from `README.md`; verify every example in it runs against the example page
- [x] 4.4 Check cross-origin use: serve `dist/` on one port and a plain host page on another, load the module from the first, read and write with the fake light, and confirm catalog fetches succeed and the browser storage of both origins is untouched (spec "The backup is handed to the host")

## 5. Integration check on hardware

- [ ] 5.1 From the published site's example page, read and write settings on a UPDI light (0461 or similar) and an ISP light over a USBasp, including a refused write for a layout mismatch and a cancelled confirmation; record the result in `docs/hardware-log.md`

## Workflow follow-up

- Tell kotaraka about the widget and the layout format once v1 is published (maintainer's call).
- Archive with `openspec-archive-change` after the hardware check, creating `embeddable-widget`.
- Later: move the page's `Workflow` onto `src/core/` piece by piece (option 1 of the exploration).
