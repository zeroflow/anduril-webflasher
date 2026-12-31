# Design

## Context

See proposal.md (Why) for the D4S failure.

Facts the design relies on:

- **Scan of Anduril (`3efecb5`), all ISP models, hwdef resolved through `anduril.h` / `HWDEF_H`:**
  - **attiny85** (27 catalog entries: Hank D4/D4S/D1/D1S/D18, Lumintop FW3A/BLF GT/GT mini, Fireflies
    PL47/ROT66/E01, Mateminco MF01S/MF01 mini/MT35 mini, Sofirn BLF Q8/SP36/BLF LT1): every one puts
    LED channels on PB0 (MOSI) and/or PB1 (MISO). Several also put an aux LED or the voltage/vision
    pin on PB2 (SCK). The attiny85 cannot avoid it: PB0/PB1 are its only 8-bit PWM outputs (OC0A/OC0B).
  - **attiny1634** (D4v2 generation, KR4, K1, DM11, K9.3, 2ch, M44, FW3X): no LED channel on
    PB1/PB2/PC1. The KR4 family has the e-switch on PB2 (MISO). That is harmless while nobody presses
    the button.
- **Physical access (user):** the Emisar D4S is the only attiny85 light with programming pads (2×3).
  All other attiny85 lights need a SOIC-8 clip on the chip. The clip reaches the same VCC and ISP pins,
  so the pins overlap the same way. Whether the LEDs draw current then depends on each driver's power
  path, which is not known per driver.
- **Measured on the D4S:** the LEDs pulse very bright. The backup read (8 KiB flash) completed. The
  write failed at different points (page 24, then 0 %) with the USBasp dropping off USB, both in the
  page and in avrdude 8.3. With the old Hank-kit USBasp firmware, `-B` has no effect, so a lower SCK
  could not be tried. The write sends code bytes on MOSI while MISO echoes, so both channels are on
  more often than during a read.
- **Setup confirmed on hardware:** DPS3005 at 4 V / 200 mA current limit, + on the battery spring, −
  on the driver's ground ring. USBasp power jumper pulled. The pogo adapter carries only the signals.
  First try succeeded.
- **Timing in the page:** the MCU is known from the signature at connect. The backup read starts right
  after without a click (`device-backup`), so a caution shown after connect always comes after the
  first pulses. Only the catalog is seen before the USBasp is plugged in.

## Goals / Non-Goals

**Goals:**

- Every place where a user flashing an attiny85 decides or fails says why the LEDs pulse and what to
  do: catalog (before), flash step and settings confirmation (during), error (after).
- One explanation in the hardware help that all of them link to.

**Non-Goals:**

- No change to what is written, to the programmer, or to the workflow order. No new gate.
- No per-model list of affected lights, and no per-driver claim about power paths.
- The embeddable widget is not changed here. Its confirmation and error texts can take the same
  caution in a follow-up, once the page wording has settled.
- No guidance that is not confirmed on hardware as the recommended setup. A series resistor or a
  capacitor on the adapter can be named as untested ideas at most.
- The loss of an unkept backup after the failure is handled by `guard-unkept-backup`, not here.

## Decisions

### D1. The trigger is the MCU, not the model

The caution and the error text depend only on the connected signature being attiny85. In the catalog,
they depend on the entry's MCU.
- *Why:* the overlap holds for every attiny85 driver in Anduril. The signature is known for lights
  with unknown or custom firmware too, which is exactly the case that hit the user.
- *Alternative:* a per-model flag in the manifest. It would need upkeep and would miss
  unknown-firmware lights.

### D2. The caution informs; it does not confirm

The caution is a caution frame (`page-text`), always visible, not in a `[?]`, not scrolled into view.
No confirmation, and the flash key stays as it is.
- *Why:* with a current-limited supply flashing is reliable, and a per-flash confirmation would be
  clicked away by exactly the users who set it up right. The dangerous part of the D4S incident was
  losing the only backup, which `guard-unkept-backup` guards.
- *Alternative:* a confirmation before every attiny85 flash. Rejected for the reason above. This was
  proposed in the exploration and not objected to. Revisit if the user prefers a gate.

### D3. Where the caution shows

- **Flash step**, next to the existing "settings are reset" caution: the decision point for a flash.
- **Settings write confirmation:** EEPROM writes send data on MOSI as well.
- **Not** in the backup step: by then the read is running, and reads survived. The catalog note and
  the error text cover that window.

### D4. The error text adds the cause; it does not replace the advice

For an attiny85, the "Flashing was interrupted" result, the "Writing settings was interrupted"
result and a failed backup read each get one more line: the likely cause and the link. Reconnect,
save ZIP and retry stay as they are.
- *Why:* a lost connection can still be a slipped pogo adapter. The power cause is "likely", not
  certain.
- The texts are chosen by `device.mcu === 'attiny85'` and the failure kind `connection` (flash,
  settings) or the `backup-failed` phase (read). A lock refusal is not a connection loss and gets no
  power line.

### D5. Catalog note

The ISP detail text of attiny85 rows (`statusText` in `src/ui/catalog-model.ts`) gets the power note.
The detail is a plain string today. The link needs a `Raw` detail or a separate link field on the row
text. That choice is an implementation detail, as long as the link works and attiny1634 rows are
unchanged.

### D6. Hardware help

New section `#isp-power` under `#usbasp` in `hardware.html`:
- why: ISP lines = LED channels on attiny85 (short table: MOSI→channel 1, MISO→channel 2/FET), USBasp
  drops off USB when powering the pulses;
- the confirmed setup as numbered steps (supply 4 V, 200 mA limit; + battery contact, − ground ring;
  USBasp power jumper pulled; pogo or clip for the signals only);
- access: pads on the D4S only, SOIC-8 clip on the others;
- what it looks like: bright LED pulses during reads and writes are expected with this setup too,
  only dimmer.

In `#usbasp`, "a 2×3 header on D4S-era boards" becomes the D4S only, and the kit sentence says it
came with the D4v2 (4+2 pads).

## Risks / Trade-offs

- [Only one light confirmed: the D4S] → The section states it was confirmed on a D4S. Other attiny85
  lights are covered by the pin overlap, not by a test. The wording says "can break the connection",
  not "will".
- [Advice to feed the battery contact from a bench supply could be misread as "battery in"] → The
  steps name the supply explicitly. The battery stays out, as on every light (`flashing-power`).
- [Users without a bench supply] → Named as the limitation. Untested ideas (another USB port, a
  powered hub) may be listed as "may help", clearly separated from the confirmed setup.
- [Caution fatigue: the flash step already has a caution] → One short sentence plus the link. The
  details live in the hardware help.
