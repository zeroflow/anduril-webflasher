# Proposal

## Why

The backup library only shows the stored states of the light that is connected right now.
There is no way to see which lights and backups the browser holds, or to download,
delete, export or import them without plugging in a light first. The hardware check of
`add-backup-library` (2026-12-07) raised exactly this question.

## What Changes

- New overview "Backups in this browser" on the flasher page, visible without a
  connection (also in browsers without Web Serial): every stored light with its name,
  MCU, serial number, number of stored states and last seen time; each light expands to
  its states.
- From the overview, without a connected light: download a state as backup ZIP, rename a
  light, delete a state or a light (with confirmation), "Export all" and "Import".
- Restoring stays in the wizard, for the connected light only (writing needs a light).
- Stored states are shown in one table layout with fixed columns (date, model, version,
  content, actions), used by the overview and by the wizard's section of the connected
  light, so both read the same way.
- "Export all" and "Import" move from the wizard's library section to the overview; the
  wizard section links to it. The persistence status is shown in the overview.
- The overview updates when the wizard stores, renames or deletes, and the wizard's
  section updates when the overview changes the connected light's data.
- Not in this change: visual refinement of the library (fingerprint marks instead of
  hash text, chip name as heading, persistence as a status lamp line, collapsed
  checksums). That follows in a separate change once this structure is in place.

## Capabilities

### New Capabilities
- (none)

### Modified Capabilities
- `backup-library`: adds the overview of all stored lights and its actions without a
  connection; the listing of a connected light's states uses the shared table layout;
  export and import are offered in the overview.

## Impact

- Code: new overview view in `src/ui/` (rendered from `src/main.ts`), the state table
  extracted from `src/ui/library-view.ts` and shared, library access for the overview
  without a `Workflow` connection (`BackupLibrary` from `src/lib/library.ts` / `library-idb.ts`),
  a change notification between workflow and overview, `index.html` (overview mount
  point), styles for the table.
- No new dependency; no change to the storage format, ZIP format or IndexedDB schema.
- `appearance` spec: no requirement change; the new section must meet it as it stands.
