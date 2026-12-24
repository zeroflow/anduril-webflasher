# Design

## Context

See proposal.md (Why). Current state:

- `libraryKey(b)` (`src/lib/library.ts`) is the single place that decides where a backup goes:
  `<mcu>:<serial>` for a chip with a serial number, `<mcu>:model-<nnnn>` for an ISP backup with a
  model number, otherwise `null`. `null` makes `preparePut` throw, the workflow's `store` skip,
  and `chipIdOf` return no key for the connected light. Import (`library-transfer.ts`) uses the
  same function.
- A model group is a chip entry with `serial: null` and `modelNumber` set; `isModelGroup` is
  `serial === null`. It cannot be named; the overview heads it by catalog name.
- Recovery after a failed ISP write (`recoveryAfterFailure`) requires `b.modelNumber`; the
  reconnect keeps the pre-write group as `recovery.chipId` and its notice names the model.
- Restore of a stored state goes through `Workflow.restoreState(contentId)`, which looks the state
  up only in `this.chipId()`, the connected light's own entry. The overview offers restore only on
  the entry equal to `setConnected(chipId)`. ISP restores from stored states already ask
  (`restorePending.unknownOrigin`), because the chip entry has no serial number.
- The status line (`panel.ts`) knows `kept` / `byModel`; the wizard picks the "no serial or model
  number" wording for the unkept case.

## Goals / Non-Goals

**Goals:**

- One key rule change, so storing, linking, import and recovery follow from `libraryKey`.
- The custom build of a light stays restorable after the light got a catalog hex.

**Non-Goals:**

- No new storage schema or migration.
- No grouping across MCUs: a backup is only ever restored onto its own MCU.
- No limit or pruning of the group (see Risks).
- The embeddable widget is unchanged: hosts receive every backup through `keepBackup` and own its
  storage.

## Decisions

### D1. Key `<mcu>:unidentified`, entry with `serial: null` and `modelNumber: null`

`libraryKey` returns `<mcu>:unidentified` for an ISP backup without a model number (empty flash
included). The entry is an ordinary chip: `serial: null`, `modelNumber: null`. A helper
`isUnidentifiedGroup(c)` (`serial === null && !modelNumber`) separates it from model groups;
`isModelGroup` stays "no serial number" so naming stays refused for both.
- *Why:* everything that already keys by `libraryKey` (store, refresh, overview link, import,
  dedup by content) works unchanged. Existing data is untouched: no entry with that key exists yet.
- *Alternative:* a key per flash hash or per session. Rejected: it creates one entry per backup,
  which is the date list the user asked for, but spread over many overview rows instead of one.

### D2. One group per MCU

attiny85 and attiny1634 get separate groups.
- *Why:* restore only makes sense on the same MCU, and the overview row already has an MCU column.
  "Just the date" is met by the state table inside the group (date, model "unknown", checksums).
- *Alternative:* one group for all ISP MCUs. Rejected: it would need per-state MCU filtering for
  restore and break the "one MCU per entry" shape of the overview.

### D3. Restore from the MCU's unidentified group, besides the connected light's own entry

`Workflow.restoreState(contentId, chipId?)` accepts the connected light's own key or, for a
connected ISP light, `<mcu>:unidentified` of its MCU. Anything else is refused. The overview gets
the unidentified group's key next to the connected key (`setConnected(chipId, info)` with an extra
`alsoRestore: string | null` in `ConnectedInfo`) and enables "restore flash" on that entry under
the same `canRestore` condition; `onRestore(contentId, chipId)` passes the entry through `main.ts`
to `WizardView.restoreState`, which keeps the `guard-unkept-backup` question in front. The
existing unknown-origin confirmation then asks, because the entry has no serial number.
- *Why:* after a successful catalog flash, the light keys to its new model group; without this the
  custom build would only come back through download and file restore.
- *Alternative:* offer restore of any ISP entry of the MCU (model groups too). Rejected for now:
  wider than asked; model groups already restore onto their own lights.

### D4. Recovery covers the unidentified group

`recoveryAfterFailure` drops the `b.modelNumber` requirement; `Recovery.modelNumber` becomes
`string | null`. `recoveryNotice` names "the backups without a serial or model number" when it is
null, and `failedAdvice` likewise. Since the reconnect reads a light whose half-written flash may
or may not carry a model number, the recovery link (`recovery.chipId`) keeps pointing at the
pre-write group either way, as for model groups today.

### D5. Texts

- Status line: `kept in this browser` with the link word "backups without serial or model number"
  (a `byModel`-like flag `unidentified` in `StatusLineInput`).
- `ISP_NO_MODEL_NOTICE` becomes: the light has no serial number and no model number was found, so
  its backup is kept with the other such backups of this MCU, told apart by date.
- Overview: heading "<mcu>, no serial or model number", serial column "none, no model number", the
  group help text as in the spec; the model-group restore hint ("asks before restoring") applies.
- `preparePut`'s refusal for this case is removed; the UPDI unreadable-serial refusal stays.

## Risks / Trade-offs

- [Group grows with every distinct custom state, including empty flashes and half-written
  flashes read after a failed write] → Dedup by content limits repeats; states are small (≤16 KiB
  flash on these MCUs); the user deletes as for any entry. Pruning is a later idea.
- [Restoring a state of another light] → Every restore from the group asks first (unknown origin),
  as model groups do; the state table shows date and checksums to choose by.
- [The half-written read after a failed write is stored in the same group as the pre-write
  backup] → The recovery marks the pre-write state as "restore backup from before the write"; the
  other state is visibly newer.
- [`guard-unkept-backup` question disappears for these lights] → Intended; the backup is now kept.
  The question remains for failed storage.

## Migration Plan

None: no stored entry uses the new key before this change. Rollback leaves the group's entries in
storage; the older page then lists them as a model group with model "?" (heading "model ?"), still
downloadable and deletable.
