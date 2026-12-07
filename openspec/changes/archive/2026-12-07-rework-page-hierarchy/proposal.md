# Proposal

## Why

The display panel reads well, but everything below it is one grey text after another. A refusal
(for example restoring an attiny1616 ZIP onto an avr32dd20) looks like any other notice and is
not scrolled into view, "connected over UPDI" gets lost between notices, and after a step change
the page sometimes stays scrolled to the wrong place. The hardware check of `add-backup-overview`
noted these, plus the "connected" tag that has no look of its own and overview rows that wrap
differently depending on the length of the name.

The wizard also mixes the expected path (back up, choose firmware, flash) with reference
material (full checksums, a table of stored states, naming, deleting), so someone who only
updates a light has to read past library management. The display panel stays the one focal
point. The rest of the page gets weight by importance, and the expected path stays inside the
"Update a light" frame.

## What Changes

- **Faults read as faults.** Refusals and errors are shown in a fault frame with a lamp and the word
  "refused" or "error", and are brought into view when they appear, wherever the action was started.
  Informational notices stay quiet. Applies to the wizard and the overview.
- **The view follows the step.** When the phase changes, the frame's current content is brought into view
  if it is off screen. An action started below the frame (restore from the overview) brings the frame
  into view when it starts writing.
- **Status line on the frame.** A fixed line directly under the display shows the link state
  ("UPDI connected" with a lamp), the backup state ("kept in this browser", "saved as ZIP") and two
  standing keys:
  - **save ZIP**: available from the moment the backup is read until the session ends, never required;
  - **start over**: replaces the "disconnect" link and keys. It ends the session and returns to step 1;
    stored backups stay. It asks for confirmation only when the session backup would be lost (not kept
    in this browser and not saved as a ZIP).
- **The expected path stays in the frame, library management moves below.** The wizard keeps today's
  layout (step list and content column). It no longer contains the "Backups of this light in this
  browser" block (name field, stored-states table, delete). The overview "Backups in this browser"
  opens the connected light, offers its name field and stored states there, and offers "restore flash"
  for the connected light's states.
- **Collapsed checksums, fingerprint marks.** Full SHA-256 values are collapsed behind "checksums".
  Where short checksums tell states apart, a monochrome fingerprint mark accompanies the first hex digits.
- **The overview gets an order of importance.** Each light's name is set as the row heading. MCU, serial, states and
  last seen sit on a second line in fixed columns that align across rows. A "connected" tag and a
  "this backup" tag use their own reverse-set look. The persistence state is a status-lamp line.
- **BREAKING (UI only):** the per-light library block leaves the wizard. Its functions stay available in the overview.

## Capabilities

### New Capabilities
- none

### Modified Capabilities
- `appearance`: fault notices get their own look and are brought into view; the view follows the active step; tags for "connected" and "this backup" get their own look; full checksums are collapsed and short ones carry a fingerprint mark.
- `updi-flashing`: guided workflow order gains the status line with link state and the "start over" key, which ends the session from any step.
- `device-backup`: the backup ZIP can be saved at any time during the session, and per-section checksums are available on request instead of always shown.
- `backup-library`: the stored states of the connected light are listed in the overview (opened) instead of the wizard; restore of the connected light's states is offered there; overview rows use the name as heading and a fixed fact layout; the persistence state is a lamp line.

## Impact

- `src/ui/wizard-view.ts`: status line, start over, notice severity, scroll behaviour, backup block reduced, library block removed.
- `src/ui/library-view.ts`: the state table gains fingerprint marks and collapsed checksums. `librarySection` moves into the overview's connected-light body.
- `src/ui/overview-view.ts`, `src/ui/overview-model.ts`: name-as-heading rows with a fixed fact grid; the connected light opens automatically; name suggestion and restore for the connected light; fault styling for import refusals; persistence lamp line.
- `src/workflow/machine.ts`: the notice carries a severity (fault or info); session flag "ZIP saved"; `startOver()` (today's `disconnect()` plus a guard during writes).
- `src/ui/panel.ts`: helpers for the fingerprint mark and the status line.
- `src/ui/styles.css`: fault notice, status line, tags, overview grid, fingerprint. No new colour tokens.
- Tests: `tests/workflow.test.ts`, `tests/library-view.test.ts`, `tests/overview.test.ts`, `tests/panel.test.ts`, `tests/contrast.test.ts` (unchanged floors), screenshots in light and dark.
- `add-backup-overview` follow-up ("styling change") is carried by this change.
