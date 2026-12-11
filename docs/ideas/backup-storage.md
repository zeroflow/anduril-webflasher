# Idea: keep backups in the browser, tied to the light's chip

Status: taken up by the OpenSpec change
[`add-backup-library`](../../openspec/changes/archive/2026-12-07-add-backup-library/) (implemented
2026-12-07; hardware check of task 5.2 passed the same day, see below). The notes below are the findings it
builds on. Differences from the rough scope: no retention rule (nothing is deleted
automatically, states are deduplicated by content instead), and empty-flash backups are
stored like any other state, marked "empty".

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

  Confirmed on hardware on 2026-12-07, see "Hardware reads" below.
- The serial number identifies the **MCU, i.e. the driver**, not the flashlight. After
  a driver swap the backups follow the driver. That is the right binding for flash
  backups.
- A locked chip does not let us read SIGROW, so there is no serial number, but then no
  backup is possible either.
- Before `add-backup-library` the page read neither the serial number nor stored it in
  `_backup.json`.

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

**Fireflies Stellar X4 (attiny1616), read `0x1100`, 32 bytes:**

```
0x1100: 1E 94 21 30 4F 31 4D 32 43 E1 43 0B 22 FF 41 0E
0x1110: 05 FF FF FF 12 07 19 06 59 06 98 06 D7 06 EF F8
```

| Offset | Bytes | Meaning (tinyAVR 1-series SIGROW) |
|---|---|---|
| 0x00–0x02 | `1E 94 21` | DEVICEID: attiny1616 |
| 0x03–0x0C | `30 4F 31 4D 32 43 E1 43 0B 22` | **SERNUM0–9: serial number** (first six bytes are ASCII `0O1M2C`) |
| 0x0D–0x1F | `FF 41 0E 05 FF …` | not part of the documented SIGROW table up to 0x1F; not used |

The serial number is present, not all `FF`, and differs from the DA1K's (different MCU
type anyway). A first read of the X4 went to `0x1400` by mistake: that is the EEPROM
(`A5 00 01 01 0A 0A 82 82 6E …`, Anduril settings written after the E2E flash).

**Conclusion:** both MCUs expose a readable serial number at the expected offsets
(avr32dd20: 16 bytes at `0x1110`; attiny1616: 10 bytes at `0x1103`). Still open: stability
over repeated reads and uniqueness across two chips of the same type.

## Hardware check of `add-backup-library` (2026-12-07, dev server via port forward)

Emisar DA1K (avr32dd20) and Fireflies Stellar X4 (attiny1616): each connected twice;
reported successful for both. The second connect of the DA1K showed "already kept in this
browser" with one stored state (model 0281, `0281.2026-10-26`, first seen 12:32, last seen
12:34, flash `d1d84310…`, EEPROM `3d6876a0…`), the chip named "Hank DA1K Green XHP70.3
5000K". So the serial read is stable over reconnects and deduplication works on hardware.
Uniqueness between two chips of the same type was still unverified then; see the next section.

## Second avr32dd20 (2026-12-11)

Emisar D3AA ("D3AA Black 519A", model `emisar-d3aa`), serial as shown in the page's readout:

| Light | SERNUM0–15 |
|---|---|
| Emisar DA1K | `42 22 53 61 61 00 76 14 01 57 01 58 00 00 00 00` |
| Emisar D3AA | `42 22 53 61 61 00 19 14 01 08 01 51 00 00 00 00` |

The serials differ (bytes 6, 9 and 11). The first six bytes are equal, which fits a shared
production lot; the following bytes then tell the dies apart. This confirms the uniqueness
assumption of `add-backup-library` for avr32dd20. A second attiny1616 has not been checked.

## Hardware check of `add-backup-overview` (2026-12-07)

DA1K (avr32dd20) connected with the overview open: the overview listed it at once, marked
"connected", next to the Stellar X4 (attiny1616) stored earlier. A ZIP downloaded from the
overview restored successfully. Restoring the Stellar X4's ZIP (attiny1616) onto the DA1K was
refused ("the backup is for attiny1616, but the connected light has avr32dd20"), but the refusal
was easy to miss: the page did not scroll to it and the notice looks like any other grey notice.
Noted for the styling change.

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
