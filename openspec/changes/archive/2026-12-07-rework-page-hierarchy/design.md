# Design

## Context

See proposal.md, "Why". This design covers the current state that shapes the approach:

- `WizardView.render()` rebuilds the whole frame with `innerHTML` on every state change. It scrolls only on a phase change, and then only to `.panel .progress` or the first `.panel h3` (`revealIfHidden`, centred). In `ready` that first `h3` is "Backup", above the firmware choice, so the view lands on reference material.
- `State.notice` is a plain string that carries both refusals ("Refused: …", `machine.ts` 493–668, plus every action error through `onError` → `wf.notify`) and information ("A different light is connected…"). It is rendered as `p.notice.warn`: a 2 px ink frame, the same as any notice.
- "Disconnect" already ends the session completely (`disconnect()` → `resetSession()`), so "start over" is mostly a matter of naming, placement and a guard.
- The overview's `OverviewModel` knows the connected chip (`setConnected`) but does not open it and has no restore. The wizard's `librarySection` (name form, state table, delete) duplicates what the overview shows when expanded.
- Colour roles are fixed by `appearance` ("Each colour has exactly one meaning"). `tests/contrast.test.ts` forbids colour literals outside the token block.

## Goals / Non-Goals

**Goals:**
- One order of importance on the page: display panel, then fault, then the current step's action, then the status line, then reference material, then prose.
- Every write to the light, wherever it is started, shows its progress and result in the workflow frame.
- No new colour tokens and no new hues.

**Non-Goals:**
- Changing the step list layout (decided in exploration: keep step list plus content column).
- Changing the display panel.
- Restyling the catalog beyond what the shared fault and tag styles change.
- Changing the stored data or the export format.

## Decisions

### D1: What stays in the frame, what moves below

The rule: **actions that write to the connected light, and the expected path, stay in the frame. Library management moves to the overview.**

| Item | Place |
|---|---|
| Read backup, firmware choice, flash, verify, result | frame, as today |
| Backup state ("kept in this browser" / "already kept, unchanged" / "not kept: …") | frame status line |
| save ZIP, start over | frame status line, standing keys |
| Session checksums | frame, collapsed "checksums" under the backup step content |
| Restore a saved file (ZIP/hex) | frame, collapsed "Restore a saved backup" as today (writes; must work without a library entry, e.g. storage unavailable or no serial) |
| Restore-other-chip confirmation, other-model confirmation | frame (decisions before writing) |
| Name field, stored-states table, download/delete state, delete light | overview, in the connected light's opened row |
| "restore flash" of a stored state | overview row of the connected light; writes go to the frame (D4) |

*Alternative:* move restore-from-file to the overview as well. Rejected because the overview has no row for a light that is not stored (storage unavailable, serial unreadable). Restore from a file is exactly the recovery path for those cases.

The wizard's backup step keeps a link "backups of this light" to `#backups`, which opens the connected light's row.

### D2: Status line

This is a fixed row directly under `.display`, inside `.panel`, rendered while `s.device` is set (and while a session backup exists after a connection loss):

```
● UPDI connected   ● kept in this browser   ○ ZIP not saved      [save ZIP] [start over]
```

- The link lamp is ok when connected and off with "connection lost" after a connection failure.
- The backup lamp is ok for "kept in this browser", off for "not kept" with a short reason. Before the backup is read, the item is absent.
- ZIP: off "ZIP not saved", ok "ZIP saved". `zipSaved` is a session flag in the workflow state. It is reset by `resetSession()` and set by the wizard after `download()` through a new `wf.markZipSaved()`, so tests can assert it.
- save ZIP is a plain key (not primary: the primary key stays the step's main action).
- start over is a plain key, disabled in `erasing`, `backing-up` and `flashing`.

The line uses lamps plus words (spec "Status is never signalled by colour alone"). It is laid out as a flex row with wrap; on narrow screens the keys wrap below the lamps.

### D3: Notice severity

`State.notice` becomes `{ level: 'fault' | 'info'; text: string } | null`. `notify(message)` (used by `onError`) sets `fault`. The "Refused:" sites set `fault`. The different-light message sets `info`. The rendering is:

- `fault`: the `.notice.fault` frame (2 px `--lamp-fault` border, like `.confirm`), a fault lamp, and the status word "refused" (when the text starts with "Refused:", that prefix is lifted into the word) or "error". Text in `--housing-ink`, status word in `--fault-ink`. `role="alert"`.
- `info`: 1 px frame, `role="status"`.

The overview's `message` (import result) and `error` get the same split. An import refusal is `fault`; an import summary is `info`. The overview's `.caution` uses for storage problems become `fault` notices too.

*Alternative:* derive the severity from the "Refused:" prefix in the view. Rejected because errors from `onError` have no prefix, and string matching for meaning is brittle.

### D4: Scroll rules

There is one helper, `revealIfHidden(el, block)`, with `block: 'start'` for step content and `'nearest'` for faults. It is a no-op when `el` is fully visible and honours reduced motion (as today).

1. **Fault appeared.** After render, if `s.notice?.level === 'fault'` and it differs from the last rendered notice, reveal `.notice.fault`. This also covers the overview: `OverviewView` does the same for its fault notice.
2. **Phase changed.** Reveal the active step's anchor. Each phase body marks its main element with `data-focus` (the progress bar while working, the firmware section in `ready`, the result in `verified`/`failed`, the connect heading in `disconnected`). This replaces "first `h3`".
3. **Write started elsewhere.** This is rule 2: a restore started in the overview moves the phase to `flashing`, and the frame's progress bar is the `data-focus` anchor. No separate path is needed.
4. No scroll on the first render (as today) or when the phase did not change.

Rule 1 wins over rule 2 when both apply in one render.

### D5: Start over

`Workflow.startOver()` is today's `disconnect()` with `require(!writing)`. The view asks for confirmation only when `s.backup && !s.zipSaved && !keptInBrowser`, where kept means `library.current` is among `library.states`. The confirmation is a `.confirm` block in the frame offering "save ZIP" and "start over without the backup". The phase-specific "disconnect" keys (unsupported, locked, verified) and the "disconnect" link are removed; start over on the status line replaces them. In `unsupported` and `no-device` (where there is no `device`), the status line shows only the link lamp ("no light" / "not supported") and start over.

### D6: Overview rows: name as heading, fixed facts grid

```
▸ Hank DA1K Green XHP70.3 5000K  ▮connected▮
  mcu avr32dd20   serial 4222 5361 6100 …   1 state   last seen 2026-12-07 13:15
```

- Line 1 is the name (or MCU), set at h3 size and weight, and the reverse-set tag.
- Line 2 is `.chip-facts` as a CSS grid with fixed tracks (`mcu 7rem | serial minmax(0,1fr) | states 6rem | seen 11rem`) and visible short labels. It is identical for every row, independent of the name's length. MCU is always shown (today it is hidden when there is no name).
- Below about 40 rem (container query on `.overview`), the facts stack as label/value lines, as `.states` already does.
- The connected light's row is opened by the model when it connects (`setConnected` → `expand`), once per connection, so a user who closes it keeps it closed.

### D7: Connected light's body in the overview

`chipBody` gets the name suggestion (the identified model, passed in through `setConnected(chipId, { suggestedName, canRestore })`) and `restore` options for `stateTable`. It also gets `current` (the session's content id) for the "this backup" tag. The overview forwards `state-restore` to the workflow through a callback given in `main.ts`, so `OverviewView` gets no dependency on `Workflow`. `librarySection` is removed from the wizard, and its storage-error line moves into the status line's backup item (D2).

### D8: Fingerprint mark

The mark is a 16-cell strip (2 rows × 8) drawn from the first 16 bits of the SHA-256. A set bit is ink, a clear bit is empty with a hairline frame. It is rendered as inline SVG (`role="img"`, `aria-label="fingerprint"`) or as spans with a background in `currentColor`, about 2.4 × 0.6 rem, next to the 8 hex digits. It is monochrome by spec, so it adds no hue and works in both themes through `currentColor`. Bits beyond the shown hex digits are not needed. Purpose: tell two adjacent rows apart at a glance; the hex stays for reading out.

*Alternative:* coloured identicons. Rejected by `appearance` ("No other hues SHALL be used for meaning or decoration").

### D9: Collapsed checksums

There is one helper, `checksumDetails(sections)`: `<details class="sums"><summary>checksums</summary>` holding the four full SHA-256 lines in small type. It is used in the frame (session backup) and per stored state (in the content cell, below the marks). When open, a state's sums span the row (stacked layout, see `.states` container query).

### D10: Weight of the remaining prose

Explanatory paragraphs in the frame ("One ZIP with flash…", the chip-erase notice before flashing) become `.hint` (muted, 0.9375 rem). The chip-erase text stays visible before flashing because it states a consequence (settings reset), but it loses its frame: frames are reserved for faults, confirmations and results.

### D11: The display carries model and build once

Added after the hardware check. The model and build appeared up to six times (digits, `model` row, Firmware line, dropdown, flash key). Now each place says something new:
- The display's left side holds only numbers and dots: the model digits and, below them, the build date as a second, smaller Version Check readout. Text sits in the grid on the right: its `model` row shows the catalog name (vendor muted), "not in catalog" for an unknown model, and is left out before identification; the model number is not repeated there. Its `build` row shows only the comparison with the release as a lamp word: ok lamp "latest", amber up arrow "r… available" (a round amber lamp next to the blink readout read as one more dot; an update waiting to be flashed: the one state that asks for action, paired with the primary key), unlit lamp "not in r…". Red stays for faults; the `appearance` colour rule is widened for amber accordingly.
- Blink dots wrap in rows of five, in fixed-width cells; 0 is a short bar (the quick flash). Date groups (year, month, day) stay whole with their dash when the row wraps.
- The Firmware section no longer restates model and build for an identified light; "flash a different model" is folded (open when a different model is selected).
- The flash key names the release (`flash r2026-10-26`, `… again` when up to date); the model only when it was chosen by hand, with "(different model)" when it differs from the identified one.

## Risks / Trade-offs

- [Users who used the wizard's stored-states table find it moved] → The frame links to the connected light's opened row, and that row opens automatically.
- [Auto-scroll fights a user who scrolls during a long backup] → Scrolling happens only on a phase change or a new fault, never during progress updates, and only when the anchor is out of view.
- [Fault styling overuse: action errors that are harmless (e.g. a cancelled port dialog) now look alarming] → A cancelled port chooser must not produce a notice at all. Check `connect()` for `NotFoundError` and keep it silent (task 2.2).
- [Fingerprint strip too similar for states that differ in later bits] → The 8 hex digits stay next to the mark. The mark is an aid, not the identifier.
- [Larger state shape (`notice` object, `zipSaved`)] → This is covered by workflow tests. There are no persisted formats, so no migration is needed.

## Migration Plan

UI-only. Ship as one release; rollback is reverting the change. Stored libraries and exports are untouched.
