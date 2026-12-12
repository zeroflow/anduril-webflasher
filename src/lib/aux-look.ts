/**
 * What the aux LED editor draws for a build fact name (change aux-led-editor, design D4): the LED
 * colour of an `aux_rgb_*_e` colour and the timing of an aux pattern. Keyed by name, never by
 * number, so a build with `black` first or AW2016 patterns in between draws the right picture for
 * the number that build writes. A name that is not here gets no lamp or sketch, only its name.
 */

/** How a colour is drawn: a CSS fill (colour or gradient), or not offered at all. */
export type AuxColourLook = { fill: string } | { hidden: true };

const led = (c: string) => `var(--led-${c})`;
const HUES = ['red', 'yellow', 'green', 'cyan', 'blue', 'purple'].map(led);

/** ui/anduril/aux-leds.h `aux_rgb_colors_t`, `rgb_led_colors[]`, `voltage_colors[]`. */
export const AUX_COLOURS: Record<string, AuxColourLook> = {
  aux_rgb_black_e: { fill: led('black') },
  aux_rgb_red_e: { fill: led('red') },
  aux_rgb_yellow_e: { fill: led('yellow') },
  aux_rgb_green_e: { fill: led('green') },
  aux_rgb_cyan_e: { fill: led('cyan') },
  aux_rgb_blue_e: { fill: led('blue') },
  aux_rgb_purple_e: { fill: led('purple') },
  aux_rgb_white_e: { fill: led('white') },
  aux_rgb_disco_e: { fill: `conic-gradient(${[...HUES, HUES[0]].join(', ')})` },
  aux_rgb_rainbow_e: { fill: `linear-gradient(90deg, ${HUES.join(', ')})` },
  aux_rgb_voltage_e: { fill: `linear-gradient(90deg, ${['red', 'yellow', 'green'].map(led).join(', ')})` },
  // "extra copy, to make voltage easier to reach": shown as voltage, not offered (design D5)
  aux_rgb_voltage_again_e: { hidden: true },
};

/** Brightness per frame (0 none, 1 low, 2 high); one value is a steady level. */
export type Frames = readonly number[];

/** RGB aux: off/low/high and the rows of `aux_animations[]` in ui/anduril/aux-leds.h, in enum order. */
export const RGB_FRAMES: Record<string, Frames> = {
  aux_off_e: [0],
  aux_low_e: [1],
  aux_high_e: [2],
  aux_blinking_e: [2, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1],
  aux_blinking_2_e: [1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  aux_blinking_3_e: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
};

/** Single-colour aux: `indicator_led_update` in ui/anduril/aux-leds.c plays `seq[]` for every mode ≥ 3. */
export const AUX1_BLINK: Frames = [0, 1, 2, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0];

export const AUX1_FRAMES: Record<string, Frames> = {
  aux_off_e: [0],
  aux_low_e: [1],
  aux_high_e: [2],
  aux_blinking_e: AUX1_BLINK,
  aux_blinking_2_e: AUX1_BLINK,
  aux_blinking_3_e: AUX1_BLINK,
};

const own = <T>(table: Record<string, T>, name: string): T | undefined =>
  Object.prototype.hasOwnProperty.call(table, name) ? table[name] : undefined;

/** The look of a colour name, or undefined when the page does not know it. */
export const auxColour = (name: string) => own(AUX_COLOURS, name);

/** The frames of a pattern name for the RGB (`rgb`) or single-colour (`aux1`) aux LED, or undefined. */
export const auxFrames = (name: string, format: 'rgb' | 'aux1') => own(format === 'rgb' ? RGB_FRAMES : AUX1_FRAMES, name);

/** AW2016 breathing patterns: their timing lives in the AW2016 chip, so they are drawn as names only. */
export const isBreathing = (name: string) => /^aux_aw2016_breathing\w*_e$/.test(name);
