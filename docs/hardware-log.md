# Hardware log

Results of tests on real lights (tasks 1.1–1.3, 6.2, 7.x, 8.x, 9.2 of
`openspec/changes/add-anduril-web-flasher`). One entry per light and test.

## Template

```
### <date> – <light> (<what was tested>)
- Adapter:            thefreeman UPDI pogo adapter / USB-serial + <n> Ω
- Tool:               hosted WebUPDI <commit> / anduril-webflasher <commit or URL>
- Connect:            ok / failed (<error>)
- SIB family / NVM:   e.g. tinyAVR / P:0
- Signature:          e.g. 1E 94 21 -> attiny1616
- Version string:     e.g. 0631.2025-01-01 (found at 0x....)
- Flash SHA-256:      backup <sha> / re-read <sha>
- Flash + verify:     ok / failed
- Fuses after flash:  equal to backup / differ
- Notes:
```
