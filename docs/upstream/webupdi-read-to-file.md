<!--
DRAFT for https://github.com/manuelkasper/webupdi/issues — not posted yet.
Follow-up item "Offer the read-to-file backup feature upstream to WebUPDI" in
openspec/changes/archive/2026-12-07-add-anduril-web-flasher/tasks.md. Post after (or link from) the AVR DD report.
-->

# Title

Feature idea: read a whole memory (flash/EEPROM/fuses/user row) to a file

# Body

When checking an AVR32DD20, I tried to read the whole flash (`0x800000`, 32768 bytes)
in the "Read" panel and got:

```
Invalid address or size values
```

That's the 256-byte limit in `readData()` in `webupdi-ui.ts` (`size > 256`), which makes
sense for one UPDI REPEAT transfer, but means a full flash dump takes 128 manual reads
and copying hex from the log.

**Suggestion:** a "Read to file" action per memory type, using the device data you already
have (`flash_address`/`flash_size` etc. in `devices.ts`):

- read in 256-byte chunks with a progress indicator
- save as Intel HEX (offset 0 for EEPROM/user row, like avrdude's `-U eeprom:r:file:i`),
  so the dump can be written back with WebUPDI or avrdude
- optionally show a SHA-256 of the data to compare later reads

I've implemented this (chunked reads, Intel HEX writer, SHA-256) in my project, which
uses only the public `UpdiApplication` API:
<link to anduril-webflasher repo / files>. Glad to turn it into a PR if you're
interested. It would also make backups before "Unlock" (chip erase) easy.
