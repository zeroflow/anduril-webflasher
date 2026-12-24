# Proposal

## Why

ISP lights (attiny85, attiny1634) have no serial number. Their backups are kept in a model group
keyed by the model number in the flash. A light whose flash has no model number (custom firmware,
Anduril 1, other firmware) gets no library key, so `backup-library` refuses its backup. On
2026-12-19 this lost the only copy of a custom Emisar D4S build when a flash broke off.
`guard-unkept-backup` now asks for the ZIP before such a backup can be lost. But the backup should
be kept in the browser, like every other light's, and not depend on the user saving a file.

## What Changes

- A backup of an ISP light without a model number is stored in the browser, in one group per MCU
  ("attiny85, no serial or model number"). Its states are told apart by date and checksums, as in
  every state table. Identical content is deduplicated as before.
- The connected ISP light without a model number links to that group: the status line reads "kept
  in this browser" and the overview opens the group.
- Restoring a state of that group onto an ISP light of the same MCU is offered even when the
  connected light now keys to a model group (for example, after a custom build was replaced by a
  catalog hex). It always asks first, as restores of model groups already do, because the page
  cannot tell which light a backup came from.
- A failed write on such a light keeps the pre-write backup listed for restore after the
  reconnect, as model groups already do.
- The group cannot be named, like model groups. Export, import, download and delete work as for
  other entries.
- With the backup kept, `guard-unkept-backup` no longer asks for these lights. Its question remains
  for failed storage.

Out of scope: UPDI chips whose serial number cannot be read stay unstored (a read failure, not a
missing serial). No automatic pruning (`backup-library` keeps deleting only by the user).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `backup-library`: ISP backups without a model number are stored in a per-MCU group instead of
  being refused; the group is listed in the overview and its states can be restored onto a
  connected ISP light of the same MCU.
- `isp-flashing`: restore offers the states of the MCU's unidentified group, and recovery after a
  failed write covers lights without a model number.
- `updi-flashing`: the ISP status line no longer says "not kept" for a light without a model
  number.

## Impact

- `src/lib/library.ts`: `libraryKey` returns `<mcu>:unidentified` for an ISP backup without a model
  number; refusal text for that case goes; `isModelGroup` covers the group.
- `src/workflow/machine.ts`: `ISP_NO_MODEL_NOTICE` changes; `recoveryAfterFailure` and
  `recoveryNotice` handle a missing model number; restore from the unidentified group of the
  connected MCU.
- `src/ui/overview-view.ts`, `src/ui/overview-model.ts`, `src/main.ts`: group heading and serial
  column; restore offered on the unidentified group of the connected ISP MCU.
- `src/ui/wizard-view.ts`, `src/ui/panel.ts`: status-line wording.
- `src/lib/library-transfer.ts`: imported single ZIPs of such lights land in the group (follows
  from `libraryKey`).
- No storage schema change: the group is an ordinary chip entry with `serial: null` and
  `modelNumber: null`.
