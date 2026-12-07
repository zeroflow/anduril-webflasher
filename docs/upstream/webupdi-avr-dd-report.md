<!--
DRAFT for https://github.com/manuelkasper/webupdi/issues — not posted yet.
Tracks task 1.3 of openspec/changes/archive/2026-12-07-add-anduril-web-flasher. After posting, put the
issue link into docs/hardware-log.md and tasks.md (1.3).
-->

# Title

AVR DD (NVM P:2) tested on AVR32DD20: read/write work; unlock() returns before the chip erase has finished

# Body

Thanks for WebUPDI! I'm building a browser flasher for Anduril flashlight firmware on top
of the `serialupdi/` stack (vendored from 29b2be6, MIT notice kept). The README says only
NVM P:0 has been tested so far, so here is a report from an **AVR32DD20 (NVM P:2)**,
plus one bug that shows up there.

## Setup

- Target: AVR32DD20 on a flashlight driver (Emisar DA1K, Hank "Lume X1" driver), battery removed, powered from the adapter's VCC
- Adapter: serial UPDI pogo adapter with CH340 (USB 1A86:7523)
- Hosted WebUPDI (commit 29b2be6) in Chrome, 230400 baud; plus my app, which uses
  `UpdiApplication` from the same commit (115200 baud)

## What works on P:2

| Step | Result |
|---|---|
| Connect, SIB | `{"family":"AVR","NVM":"2","OCD":"1","OSC":"3M2","extra":"(A2.KV00R.0)"}` |
| Enter programming mode | ok |
| Device ID | `0x1E953A`, auto-selected `avr32dd20` |
| Read `0x800000`, 256 bytes (hosted UI) | ok, valid data (24-bit addressing works) |
| Full flash read, 32 KiB in 256-byte `readData()` chunks | ok; a second read after re-flashing the same image gave the same SHA-256 |
| EEPROM (`0x1400`, 256 B), fuses (`0x1050`, 16 B), user row (`0x1080`, 32 B) | read ok |
| Chip erase via `unlock()` | erases flash and EEPROM (read back as all `0xFF`); fuses and user row unchanged |
| `writeFlash()` (512-byte pages), then read back | ok, read-back equals the image |

So you may want to add AVR32DD20 to the compatibility list, at least for read, chip
erase by key, flash write and read-back.

## Bug: `unlock()` returns while the chip erase is still running

On a device that is **not locked**, chip erase by key followed by `enterProgmode()` (the
sequence the UI's "Unlock" uses in `chipErase()` in `webupdi-ui.ts`) failed with:

```
Failed to enter NVM programming mode
```

The flash and EEPROM were erased anyway.

**Cause:** `unlock()` waits only for `ASI_SYS_STATUS.LOCKSTATUS` to clear. On an unlocked
part that bit is already 0 before the erase starts, so `waitUnlocked()` returns at once,
while `ASI_KEY_STATUS.CHIPERASE` is still set. `enterProgmode()` then runs during the
erase and NVMPROG does not come up.

Register log from the AVR32DD20, polling `ASI_SYS_STATUS` / `ASI_KEY_STATUS` right after
`unlock()` returned:

```
+7ms   before unlock:  SYS_STATUS=0x08 KEY_STATUS=0x00
+27ms  after unlock:   SYS_STATUS=0x00 KEY_STATUS=0x08   <- unlock() has returned
+33…84ms polls:        SYS_STATUS=0x00 KEY_STATUS=0x08   <- erase still running
+90ms  poll:           SYS_STATUS=0x00 KEY_STATUS=0x00   <- erase done
+96…151ms polls:       SYS_STATUS=0x82 KEY_STATUS=0x00
+180ms enterProgmode:  ok, SYS_STATUS=0x08
```

With the polling delaying `enterProgmode()` past the erase, it succeeded. With the
patch below and no extra delay it also works (flash, verify ok).

I did not press the hosted UI's "Unlock" button on this part, but it calls the same
`unlock()` + `enterProgmode()` sequence, so I expect the same failure there.

**Proposed fix:** after the reset toggle in `unlock()`, also wait until
`KEY_STATUS.CHIPERASE` clears:

```diff
--- a/serialupdi/application.ts
+++ b/serialupdi/application.ts
@@ async unlock(): Promise<void> {
     if (!await this.waitUnlocked(500)) {
       throw new Error("Failed to chip erase using key");
     }
+
+    // On a part that was not locked, LOCKSTATUS is already clear, so waitUnlocked()
+    // returns before the erase has finished. Wait for KEY_STATUS.CHIPERASE to clear.
+    if (!await this.waitChipEraseDone(1000)) {
+      throw new Error("Chip erase did not complete");
+    }
+  }
+
+  /**
+   * Waits until the chip erase started by the key has finished.
+   * @param timeoutMs number of milliseconds to wait
+   * @returns True if done, False on timeout
+   */
+  async waitChipEraseDone(timeoutMs: number): Promise<boolean> {
+    const timeout = new Timeout(timeoutMs);
+    while (!timeout.expired()) {
+      if (!(await this.readwrite!.readCs(constants.UPDI_ASI_KEY_STATUS) &
+            (1 << constants.UPDI_ASI_KEY_STATUS_CHIPERASE))) {
+        return true;
+      }
+    }
+    return false;
   }
```

Caveat: I have only verified this on the AVR32DD20. I have not yet tested it on a P:0
part (ATtiny1616 coming up); it relies on `KEY_STATUS.CHIPERASE` being cleared when the
erase is done there too. Happy to open a PR once that is checked, if you like the
approach.

## Question

Between the end of the erase and NVMPROG, `ASI_SYS_STATUS` read `0x82` (bits 7 and 1),
which `constants.ts` does not name. Do you know what they mean on AVR DD? It did not
seem to cause problems.
