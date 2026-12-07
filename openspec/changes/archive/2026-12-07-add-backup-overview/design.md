# Design

## Context

See `proposal.md` for the motivation. Current state after `add-backup-library`:

- `main.ts` opens the IndexedDB library once (`IdbLibrary.open()`, a promise) and passes
  it to `Workflow` as `deps.library`; the workflow is the only reader and writer.
- The workflow exposes the connected chip's data as `state.library` (`LibraryView`) and
  has actions for rename, delete, state ZIP, restore, export and import, all scoped to
  the connected chip (`chipId()`), except export and import.
- `ui/library-view.ts` renders the connected chip's section as a list (`.states-list`);
  export, import and the persistence line live there.
- `index.html` has two sections in `<main>`: the wizard (`#wizard`) and the catalog.

## Goals / Non-Goals

**Goals:**
- One source of truth for library contents per page, so the wizard and the overview
  never disagree.
- The overview works with no programmer and no Web Serial: it must not depend on a
  `Workflow` connection.
- Keep the workflow tests as they are, apart from moving export and import.

**Non-Goals:**
- Visual refinement (separate change, see proposal).
- Live sync between two open tabs (still refreshed on the next action or reload).
- A separate page; search or filtering in the overview.

## Decisions

### D1: A small library store shared by wizard and overview
New `LibraryStore` (`src/lib/library-store.ts`) wraps the `BackupLibrary` promise and
adds change notification: every write method (`put`, `rename`, `deleteState`,
`deleteChip`, `importZip`) runs on the library, then notifies subscribers with the chip
ids it touched (`'*'` for an import). The workflow gets the store instead of the raw
library (it still implements `BackupLibrary`, so `deps.library` keeps its type) and
calls `refreshLibrary()` when the connected chip is touched from outside. The overview
subscribes and reloads.
- *Alternative:* route everything through the workflow (overview calls workflow
  actions). Rejected: workflow actions are scoped to the connected chip and require a
  connection; widening them would mix "session" and "library browsing" in one class.
- *Alternative:* `BroadcastChannel` events. Rejected for now: same-page notification is
  enough; cross-tab sync is a non-goal (it could reuse the same notification later).

### D2: Overview as its own view and section
New `src/ui/overview-view.ts` (`OverviewView`) mounted in a new section between the
wizard and the catalog (`#backups` in `index.html`), heading "Backups in this browser".
It renders a list of lights (most recently seen first) as `<details>` elements: summary
line with name or MCU, MCU, serial (grouped like the readout), state count and last seen;
the body holds the state table, rename field, "delete this light". Export, import and the
persistence line sit at the top of the section. The connected light, if any, is marked.
- *Alternative:* a separate `backups.html` page. Rejected: the wizard and overview could
  then be open in two tabs, which is the unsynchronised case D1 avoids; one page also
  keeps "connect and see your backups" in one place.

### D3: One state table component
`stateTable(states, opts)` in `src/ui/library-view.ts` renders a `<table>` with the
columns date, model, version, content, actions, used by the wizard section and the
overview. `opts` decides the actions (restore only when the wizard passes
`canRestore`) and the current-state marker. On narrow screens the rows stack (each cell
on its own line with its column name as a label via `data-label`), so the page never
scrolls sideways. The existing `formatSeen` and short checksums are reused.
- *Alternative:* keep the list markup and only align it with CSS grid. Rejected: a real
  table gives column headers to screen readers and matches "fixed columns" in the spec.

### D4: Delete confirmations stay in the view
As in the wizard, a pending delete is view state (`PendingDelete`), extended with a
`chipId` so the overview can confirm a delete of any light. Downloads in the overview
use `loadBackup` + `buildBackupZip` with the stored chip name, as the workflow's
`stateZip` does (moved to a shared helper `stateZip(lib, chipId, contentId)` in
`library.ts`, used by both).

### D5: What moves out of the wizard section
Export, import and the persistence line move to the overview; the wizard section keeps
the name field, the state table (with restore) and "delete this light", plus a link
"all backups in this browser" to `#backups`. `Workflow.exportLibrary` and
`importLibrary` are removed; their tests move to the store/overview tests. The
persistence status is read by the overview from the `Persistence` object passed in by
`main.ts`; the workflow still requests persistence after a store.

## Risks / Trade-offs

- [Two writers on one page] → Both go through `LibraryStore`, which serialises nothing
  but notifies; IndexedDB transactions keep each write atomic, and every view reloads
  after a notification, so the last read wins.
- [Deleting the connected light from the overview] → Only the stored data goes; the
  session backup in the workflow is untouched (spec scenario), the wizard section then
  shows "no backups stored" until the next store.
- [Long lists] → The overview loads states only when a light is expanded; the summary
  needs chip records plus a state count, which the store computes from `states(chipId)`
  per chip (small: tens of chips at most).
- [Moving export/import changes where users find them] → The wizard section links to
  the overview.
