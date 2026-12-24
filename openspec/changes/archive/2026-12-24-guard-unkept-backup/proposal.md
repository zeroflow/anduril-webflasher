# Proposal

## Why

On 2026-12-19 a user flashed an Emisar D4S (attiny85, USBasp) that ran a custom Anduril 1 build. ISP
chips have no serial number, and the flash had no model number, so the backup could not be kept in
the browser (`backup-library`). The status line said "not kept in this browser", but flashing went
ahead without asking for the ZIP. The flash broke off. The failure screen offered "save ZIP" and
"reconnect" side by side, both as primary keys, and reconnecting read a new backup of the half-written
flash in place of the only copy. The custom firmware is lost.

The page already guards one path to this loss: "start over" asks first when the session backup is
neither kept nor saved (`updi-flashing`). Writing and reconnecting do not.

## What Changes

- Before a write that replaces the light's flash or EEPROM (flash, restore of another backup or file,
  settings write), the page asks first when the session backup is neither kept in this browser nor
  saved as a ZIP. It offers "save ZIP", going ahead without the backup, and cancel. Restoring the
  session backup itself is not asked about.
- After a failed or interrupted write, "reconnect", and "retry write" after a lost connection, ask the
  same question when reconnecting would replace the unkept, unsaved session backup.
- The failure screen no longer shows "reconnect" as the primary key while the backup is unsaved:
  "save ZIP" is the primary key.
- Lights whose backup is kept in the browser, and sessions where the ZIP was saved, see no new
  question.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `device-backup`: adds that an unkept, unsaved session backup is not given up by a write or a
  reconnect without the user's answer.

## Impact

- `src/ui/wizard-view.ts`: confirmation state and rendering for flash / restore / reconnect / retry,
  modelled on the existing start-over confirmation; key emphasis on the failure screen; a line and a
  "save ZIP" key in the settings confirmation.
- No change to the workflow machine, the library, storage or what is written.
- The embeddable widget is not changed (its hosts own storage through `keepBackup`).
