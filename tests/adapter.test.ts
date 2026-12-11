import { describe, expect, it } from 'vitest';
import { CHOOSE_ADAPTER, NO_WEBUSB, openAdapter, type AdapterEnv } from '../src/workflow/adapter';
import { AdapterError, type Programmer } from '../src/workflow/programmer';
import type { UsbDeviceLike } from '../src/workflow/usbasp-programmer';

const port = { id: 'port' } as unknown as SerialPort;
const usbasp = { vendorId: 0x16c0, productId: 0x05dc } as unknown as UsbDeviceLike;
const notFound = () => Object.assign(new Error('No device selected.'), { name: 'NotFoundError' });

function env(ports: SerialPort[], usbasps: UsbDeviceLike[], over: Partial<AdapterEnv> = {}) {
  const opened: string[] = [];
  const e: AdapterEnv = {
    serial: { getPorts: async () => ports, requestPort: async () => { opened.push('port chooser'); return port; } },
    usb: { getDevices: async () => usbasps, requestDevice: async () => { opened.push('usb chooser'); return usbasp; } },
    platform: 'Windows',
    makeUpdi: (p) => ({ protocol: 'updi', p }) as unknown as Programmer,
    makeUsbasp: (d) => ({ protocol: 'isp', d }) as unknown as Programmer,
    ...over,
  };
  return { e, opened };
}

describe('adapter choice (task 5.1, design D1)', () => {
  it('asks which adapter when none is granted', async () => {
    const { e, opened } = env([], []);
    const err = await openAdapter('auto', e).catch((x) => x);
    expect(err).toBeInstanceOf(AdapterError);
    expect(err).toMatchObject({ message: CHOOSE_ADAPTER, level: 'info' });
    expect(opened).toEqual([]);
  });

  it('reuses the one granted serial port over UPDI without a chooser', async () => {
    const { e, opened } = env([port], []);
    expect((await openAdapter('auto', e)).protocol).toBe('updi');
    expect(opened).toEqual([]);
  });

  it('reuses the one granted USBasp over ISP without a chooser', async () => {
    const { e, opened } = env([], [usbasp]);
    expect((await openAdapter('auto', e)).protocol).toBe('isp');
    expect(opened).toEqual([]);
  });

  it('asks which adapter when both kinds are granted', async () => {
    const { e } = env([port], [usbasp]);
    await expect(openAdapter('auto', e)).rejects.toThrow(CHOOSE_ADAPTER);
  });

  it('ignores granted USB devices that are not a USBasp', async () => {
    const { e } = env([], [{ vendorId: 0x1234, productId: 1 } as unknown as UsbDeviceLike]);
    await expect(openAdapter('auto', e)).rejects.toThrow(CHOOSE_ADAPTER);
  });

  it('opens the matching chooser for an explicit choice', async () => {
    const { e, opened } = env([], []);
    expect((await openAdapter('updi', e)).protocol).toBe('updi');
    expect((await openAdapter('usbasp', e)).protocol).toBe('isp');
    expect(opened).toEqual(['port chooser', 'usb chooser']);
  });

  it('shows the driver note when the USBasp chooser is closed without a device', async () => {
    const { e } = env([], [], { usb: { getDevices: async () => [], requestDevice: async () => { throw notFound(); } } });
    const err = await openAdapter('usbasp', e).catch((x) => x);
    expect(err).toMatchObject({ name: 'AdapterError', level: 'info' });
    expect(err.message).toMatch(/No USBasp was chosen.*WinUSB.*Zadig/);
  });

  it('keeps a closed serial chooser silent (NotFoundError)', async () => {
    const { e } = env([], [], { serial: { getPorts: async () => [], requestPort: async () => { throw notFound(); } } });
    await expect(openAdapter('updi', e)).rejects.toMatchObject({ name: 'NotFoundError' });
  });

  it('says that ISP needs WebUSB when the browser has none', async () => {
    const { e } = env([], [], { usb: null });
    await expect(openAdapter('usbasp', e)).rejects.toThrow(NO_WEBUSB);
  });
});
