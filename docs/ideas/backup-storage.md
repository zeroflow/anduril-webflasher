# Idea: keep backups in the browser, tied to the light's chip

Status: notes for a later `openspec-explore`, not planned yet. Start it as its own
OpenSpec change after `add-anduril-web-flasher` is archived (its `device-backup`
capability is the base this would modify).

## Question
Can a backup be tied to one specific light, so the page can keep backups in browser
storage and offer them again when the same light reconnects?

## Findings (2026-12-07)
- Both UPDI MCUs have a factory-programmed unique serial number in the signature row
  (SIGROW at `0x1100`), readable over UPDI in programming mode:

  | MCU        | Serial number | Address            |
  |------------|---------------|--------------------|
  | avr32dd20  | 16 bytes      | `0x1110`–`0x111F`  |
  | attiny1616 | 10 bytes      | `0x1103`–`0x110C`  |

  These addresses are from the datasheets as remembered, **not yet checked on hardware**.
  Quick check with hosted WebUPDI on the DA1K: read `0x1100`, size 32. Expect `1E 95 3A`
  first, and 16 bytes that are not all `FF` from offset `0x10`.
- The serial number identifies the **MCU, i.e. the driver**, not the flashlight. After
  a driver swap the backups follow the driver. That is the right binding for flash
  backups.
- A locked chip does not let us read SIGROW, so there is no serial number, but then no
  backup is possible either.
- Today the page reads neither the serial number nor stores it in `_backup.json`.

## Hardware reads (2026-12-07, hosted WebUPDI 29b2be6, thefreeman pogo adapter)

**Emisar DA1K (avr32dd20), read `0x1100`, 32 bytes:**

```
0x1100: 1E 95 3A FF 22 04 10 0D FF FF FF FF FF FF FF FF
0x1110: 42 22 53 61 61 00 76 14 01 57 01 58 00 00 00 00
```

| Offset | Bytes | Meaning (AVR DD SIGROW) |
|---|---|---|
| 0x00–0x02 | `1E 95 3A` | DEVICEID: avr32dd20 |
| 0x04–0x05 | `22 04` | TEMPSENSE0 (factory calibration) |
| 0x06–0x07 | `10 0D` | TEMPSENSE1 (factory calibration) |
| 0x10–0x1F | `42 22 53 61 61 00 76 14 01 57 01 58 00 00 00 00` | **SERNUM0–15: serial number** |

The layout matches what was expected; the serial number is present and not all `FF`.
Still to check: a second read gives the same bytes; another avr32dd20 gives different ones.

**Fireflies Stellar X4 (attiny1616):** the read went to `0x1400` by mistake, which is the
**EEPROM**, not the signature row:
`A5 00 01 01 0A 0A 82 82 6E 01 07 05 01 00 00 …`. These are Anduril settings that the light
wrote after the E2E flash (the backups then had an all-`FF` EEPROM). Still to do: read
`0x1100`, 32 bytes; expect `1E 94 21`, then the 10 serial bytes at offsets `0x03`–`0x0C`.

## Rough scope to explore
1. Read the serial number at connect; show it in the device readout; write it to
   `_backup.json`.
2. Store backups in IndexedDB keyed by serial number (+ MCU), with the SHA-256 per section.
3. On reconnect of a known chip, offer "backups of this light" (restore, download again).
4. Retention rule, e.g. the last N backups per chip, never drop the oldest one taken
   before the first flash by this page.
5. Open questions: storage quota and eviction (`navigator.storage.persist()`), clearing
   and exporting, privacy note (serial numbers stay local), what to do with backups of
   empty flashes (`empty_…`, see task 7.4).
