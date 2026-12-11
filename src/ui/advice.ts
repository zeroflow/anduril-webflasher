/**
 * Advice when no light answers, shared by the page and the widget (add-embeddable-widget,
 * spec "No light on the adapter": the same advice as this page).
 */
export const NO_DEVICE_CAUSES = [
  'The adapter is not a serial UPDI adapter. A USBasp is for ISP lights (attiny85, attiny1634): use "USBasp (ISP)".',
  'UPDI, GND or the series resistor is not connected; check the wiring.',
  'The driver has no power: with the battery out, the adapter supplies it through the VCC pin. Check that VCC touches its pad.',
  'The pogo pins do not touch the pads. Hold the adapter flat and steady.',
  'Another program (Arduino IDE, avrdude, a serial monitor) still has the port open.',
];

export const ISP_NO_DEVICE_CAUSES = [
  'The pogo pins do not touch the pads. Press the adapter on flat and steady, then try again.',
  'The battery is still in, or the light is switched on. Remove the battery: the USBasp powers the driver.',
  'The cable does not sit firmly in the USBasp or in the pogo adapter.',
  'The light is a UPDI light (attiny1616, avr32dd20): use a serial UPDI adapter instead.',
];
