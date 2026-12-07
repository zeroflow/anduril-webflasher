# Vendored WebUPDI

Source: https://github.com/manuelkasper/webupdi
Commit: `29b2be65826f8ef46ccd4c140dc7373242792cc0` (2026-05-03)
License: MIT, see `LICENSE` in this directory.

Copied files (unchanged):

- `serialupdi/` (UPDI physical, link, read/write, application and NVM P:0–P:5 drivers)
- `devices.ts`
- `intel-hex-parser.ts`

## Local patches

None. The web flasher uses only public methods of `UpdiApplication`:

- chip erase goes through `unlock()` (UPDI chip-erase key), the same path WebUPDI's
  "Unlock" button uses, so no access to the private NVM driver is needed;
- reads larger than 256 bytes are split by the adapter in `src/workflow/updi-programmer.ts`;
- fuse addresses, which `devices.ts` does not contain, are kept in
  `src/workflow/memory-map.ts`.

If a patch becomes necessary, list it here with the reason and offer it upstream.

## Updating

1. Copy the files above from the new upstream commit.
2. Update the commit hash here.
3. Run `npm run typecheck && npm test`.
