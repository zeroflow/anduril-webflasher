# Vendored WebUPDI

Source: https://github.com/manuelkasper/webupdi
Commit: `29b2be65826f8ef46ccd4c140dc7373242792cc0` (2026-05-03)
License: MIT, see `LICENSE` in this directory.

Copied files (unchanged except for the local patches below):

- `serialupdi/` (UPDI physical, link, read/write, application and NVM P:0–P:5 drivers)
- `devices.ts`
- `intel-hex-parser.ts`

## Local patches

1. `serialupdi/application.ts`, `unlock()`: after the reset toggle, also wait until
   `ASI_KEY_STATUS.CHIPERASE` clears (new `waitChipEraseDone()`, 1 s timeout, error
   "Chip erase did not complete").
   *Why:* `unlock()` only waits for LOCKSTATUS to clear. On a part that was not locked
   that bit is already 0, so `unlock()` returned while the erase was still running and the
   following `enterProgmode()` failed with "Failed to enter NVM programming mode".
   Seen on an avr32dd20 (Emisar DA1K, Lume X1) on 2026-12-07: CHIPERASE stayed set for
   ~60 ms after `unlock()` returned; see `docs/hardware-log.md`. Covered by
   `tests/updi-unlock.test.ts`. WebUPDI's own Unlock button has the same issue.
   *Status:* to be offered upstream.

Otherwise the web flasher uses only public methods of `UpdiApplication`:

- chip erase goes through `unlock()` (UPDI chip-erase key), the same path WebUPDI's
  "Unlock" button uses, so no access to the private NVM driver is needed;
- reads larger than 256 bytes are split by the adapter in `src/workflow/updi-programmer.ts`;
- fuse addresses, which `devices.ts` does not contain, are kept in
  `src/workflow/memory-map.ts`.

If another patch becomes necessary, list it here with the reason and offer it upstream.

## Updating

1. Copy the files above from the new upstream commit and re-apply the local patches
   (or drop those that were merged upstream).
2. Update the commit hash here.
3. Run `npm run typecheck && npm test`.
