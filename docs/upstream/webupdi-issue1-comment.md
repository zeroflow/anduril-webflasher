<!--
DRAFT comment for https://github.com/manuelkasper/webupdi/issues/1 — not posted yet.
-->

Follow-up: I have now also tested the patch on an **ATtiny1616 (NVM P:0)**, a Fireflies
Stellar X4 with a Lume X1 driver, same adapter. With the patched `unlock()`, chip erase
followed by `enterProgmode()`, writing the flash and reading it back all work there too.
So `KEY_STATUS.CHIPERASE` clears when the erase is done on P:0 as well, and the extra wait
does no harm there.

On the AVR32DD20 I have since also written back a saved flash dump. The read-back
matched, and the fuses (16 bytes at `0x1050`) were unchanged.

If you're interested, I'm happy to open a PR with the patch.
