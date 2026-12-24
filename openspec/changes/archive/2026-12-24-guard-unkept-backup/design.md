# Design

## Context

See proposal.md (Why). Current state in `src/ui/wizard-view.ts`:

- `keptInBrowser(s)` and `startOverLosesBackup(s)` (`!!s.backup && !s.zipSaved && !keptInBrowser(s)`)
  already define "the only copy is at risk".
- "start over" sets `confirmStartOver` and renders `startOverConfirm()` ("save ZIP" / "start over
  without the backup" / "cancel"). The confirmation drops itself on the next render once the risk is
  gone (`markup()`), for example after "save ZIP".
- The keys `flash`, `connect` (reconnect), `retry-settings` and the restore keys go straight to the
  workflow (`wf.flash()`, `this.connect('last')`, ...).
- `failedAdvice()` (interrupted ISP write) already says "not kept ... save it as a ZIP now" and
  shows "save ZIP", but the result's action row puts `reconnect` first as `primary`.
- `settingsFailed()` already computes `safe = s.zipSaved || keptInBrowser(s)` and adjusts its text.

Cases that hit this: ISP lights without a model number (unknown or custom firmware, Anduril 1), and
any light when browser storage failed. UPDI lights with working storage never do.

## Goals / Non-Goals

**Goals:**

- No path from a read backup to its loss without an answer from the user: write, reconnect and
  retry join start over.
- Same look and keys as the start-over confirmation.

**Non-Goals:**

- No change to whether backups without a model number are stored (`backup-library` keeps refusing
  them). Storing them under a session key or by flash hash is a separate idea.
- No automatic ZIP download.
- The widget is unchanged. Hosts receive every backup through `keepBackup` and own its storage.
- The machine is unchanged. The guard is a UI decision, like start over.

## Decisions

### D1. One "at risk" predicate, one confirmation component

Rename `startOverLosesBackup` to a neutral `backupAtRisk(s)` and generalise `startOverConfirm()` into
one confirmation that takes the pending action (`start-over | flash | restore | reconnect | retry`)
and its go-ahead label ("start over without the backup", "flash without saving", "restore without
saving", "reconnect without saving", "retry without saving"). The view keeps one
`pendingRisk: Action | null` in place of `confirmStartOver`.
- *Why:* one place decides the risk, one renders the question. The behaviour after "save ZIP"
  (question closes, nothing runs) is already proven by start over.
- *Alternative:* separate flags per action. That would mean more state and drifting texts.

### D2. "save ZIP" closes the question and does not run the action

As in start over: saving marks the ZIP saved, the risk is gone, the question disappears, and the
user presses the action again.
- *Why:* the browser cannot confirm that the file really landed (the save dialog can be cancelled).
  Running the flash right after the click would rest on that guess. One more press is cheap.
- *Alternative:* "save ZIP and flash" in one key. Rejected for the reason above.

### D3. Which writes ask

- `flash` (update, other model, hex file): asks.
- Restore of a stored state, a ZIP or a hex file: asks (it replaces the flash).
- Restore of the session backup (`restore-session`): does not ask. It writes the at-risk backup
  itself, which stays in memory.
- Settings write: no second question. The existing confirmation gets a visible line ("the backup of
  this light is not saved; if the write fails, reconnecting replaces it") and a "save ZIP" key.
  Settings writes already confirm, and EEPROM-only writes leave the flash intact.

### D4. Reconnect and retry ask regardless of protocol

The guard does not try to predict whether a reconnect keeps the backup (UPDI same serial) or replaces
it (ISP, or UPDI with another chip). Unkept and unsaved means ask.
- *Why:* the page cannot know which light the user will put on the adapter. The case is rare outside
  ISP lights without a model number.

### D5. Emphasis on the failure result

In the "Flashing was interrupted" result and the settings-failed result, "save ZIP" is `primary` and
"reconnect" is `plain` while `backupAtRisk(s)`. Once the ZIP is saved, "reconnect" becomes primary
again.

## Risks / Trade-offs

- [One extra press for users who never save ZIPs on unkept lights] → Only for unkept, unsaved
  backups, a small and deliberate group, and it is the group that loses data otherwise.
- [Question fatigue: "flash without saving" clicked through] → The question states the consequence
  in one line (page-text: consequences are never folded away), and "save ZIP" is the primary key.
- [Start-over texts and tests change with the rename] → Covered by keeping the start-over scenario of
  `updi-flashing` passing unchanged.
