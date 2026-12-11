/**
 * Choosing the adapter (change add-isp-usbasp, design D1): the device the user picks decides
 * the protocol. A serial port speaks UPDI, a USBasp speaks ISP. A single adapter granted on an
 * earlier visit and plugged in is reused without a chooser; nothing else is opened unasked.
 */
import { AdapterError, type Programmer } from './programmer';
import { UpdiProgrammer } from './updi-programmer';
import {
  USBASP_FILTER, UsbaspProgrammer, grantedUsbasps, usbaspDriverNote, type UsbDeviceLike, type UsbLike,
} from './usbasp-programmer';

/** `auto`: reuse the one granted, plugged-in adapter. */
export type AdapterChoice = 'updi' | 'usbasp' | 'auto';

export interface SerialLike {
  getPorts(): Promise<SerialPort[]>;
  requestPort(): Promise<SerialPort>;
}

export interface AdapterEnv {
  serial: SerialLike | null;
  usb: UsbLike | null;
  platform?: string;
  /** Overridable for tests. */
  makeUpdi?: (port: SerialPort) => Programmer;
  makeUsbasp?: (device: UsbDeviceLike) => Programmer;
}

export interface Granted {
  ports: SerialPort[];
  usbasps: UsbDeviceLike[];
}

export async function grantedAdapters(env: AdapterEnv): Promise<Granted> {
  const [ports, usbasps] = await Promise.all([
    env.serial ? env.serial.getPorts().catch(() => []) : Promise.resolve([]),
    grantedUsbasps(env.usb).catch(() => []),
  ]);
  return { ports, usbasps };
}

/** The adapter to reuse without a chooser: exactly one granted and plugged in. */
export function singleGranted(g: Granted): { kind: 'updi'; port: SerialPort } | { kind: 'usbasp'; device: UsbDeviceLike } | null {
  if (g.ports.length + g.usbasps.length !== 1) return null;
  return g.ports.length ? { kind: 'updi', port: g.ports[0] } : { kind: 'usbasp', device: g.usbasps[0] };
}

export const CHOOSE_ADAPTER = 'Choose the adapter: "UPDI adapter (serial)" or "USBasp (ISP)".';
export const NO_WEBUSB = 'ISP lights need a browser with WebUSB (for example Chrome or Edge) to use a USBasp.';
export const NO_WEB_SERIAL = 'UPDI lights need a browser with Web Serial (for example Chrome, Edge or a recent Firefox).';

/** Opens the chosen adapter (the browser chooser where needed) and returns its programmer. */
export async function openAdapter(choice: AdapterChoice, env: AdapterEnv): Promise<Programmer> {
  const updi = env.makeUpdi ?? ((port: SerialPort) => new UpdiProgrammer(port));
  const usbasp = env.makeUsbasp ?? ((device: UsbDeviceLike) => new UsbaspProgrammer(device, { platform: env.platform }));
  if (choice === 'auto') {
    const one = singleGranted(await grantedAdapters(env));
    if (!one) throw new AdapterError(CHOOSE_ADAPTER, 'info');
    return one.kind === 'updi' ? updi(one.port) : usbasp(one.device);
  }
  if (choice === 'updi') {
    if (!env.serial) throw new AdapterError(NO_WEB_SERIAL);
    // A closed chooser rejects with NotFoundError: the workflow returns to the start silently.
    return updi(await env.serial.requestPort());
  }
  if (!env.usb) throw new AdapterError(NO_WEBUSB);
  try {
    return usbasp(await env.usb.requestDevice({ filters: [USBASP_FILTER] }));
  } catch (e) {
    // Closed chooser: on Windows an empty chooser usually means the WinUSB driver is missing.
    if ((e as Error).name === 'NotFoundError') throw new AdapterError(`No USBasp was chosen. ${usbaspDriverNote(env.platform)}`, 'info');
    throw e;
  }
}
