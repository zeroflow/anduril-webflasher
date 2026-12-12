// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import '../src/widget/index';
import { AndurilLightElement, defaultCatalogBase, testHooks } from '../src/widget/element';
import type { AndurilLightError } from '../src/core/session';
import type { FakeProgrammer } from '../src/workflow/fake-programmer';
import { layoutOf, lightOf } from './session-helpers';
import { FakeProgrammer as Fake } from '../src/workflow/fake-programmer';

const PUBLIC = join(__dirname, '..', 'public');
const BASE = 'https://catalog.test/awf/';
const LUME = layoutOf('r2026-10-26', 'hank-lume-x1');
const CEIL = 1 + LUME.fields.find((f) => f.name === 'ramp_ceils')!.offset;
const madeFor = { model: '0281', build: '2026-10-26' };

let fetched: string[] = [];
let requestPort: ReturnType<typeof vi.fn>;
let granted: object[] = [];
let lights: FakeProgrammer[] = [];
let active = false;

function setNavigator(nav: { serial?: unknown; usb?: unknown }) {
  for (const k of ['serial', 'usb'] as const) {
    Object.defineProperty(navigator, k, { value: nav[k], configurable: true });
  }
}

beforeEach(() => {
  fetched = [];
  granted = [];
  lights = [];
  active = false;
  vi.stubGlobal('fetch', async (url: string) => {
    fetched.push(url);
    if (!url.startsWith(BASE)) return new Response('', { status: 404 });
    try {
      return new Response(readFileSync(join(PUBLIC, decodeURIComponent(url.slice(BASE.length)))));
    } catch {
      return new Response('', { status: 404 });
    }
  });
  requestPort = vi.fn(async () => {
    if (!lights.length) throw Object.assign(new Error('No port selected by the user.'), { name: 'NotFoundError' });
    return { port: true };
  });
  setNavigator({ serial: { getPorts: async () => granted, requestPort }, usb: undefined });
  Object.defineProperty(navigator, 'userActivation', { get: () => ({ isActive: active }), configurable: true });
  testHooks!.makeUpdi = () => lights.shift()!;
  testHooks!.trusted = undefined;
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

function element(): AndurilLightElement {
  const el = document.createElement('anduril-light') as AndurilLightElement;
  el.setAttribute('catalog', BASE);
  document.body.append(el);
  return el;
}

const text = (el: AndurilLightElement) => el.shadowRoot!.textContent!.replace(/\s+/g, ' ');
const button = (el: AndurilLightElement, action: string) => el.shadowRoot!.querySelector<HTMLButtonElement>(`button[data-action="${action}"]`);
const until = async (cond: () => unknown) => {
  for (let i = 0; i < 500 && !cond(); i++) await new Promise((r) => setTimeout(r, 2));
  if (!cond()) throw new Error('timed out');
};
const rejection = async (p: Promise<unknown>) => {
  try { await p; } catch (e) { return e as AndurilLightError; }
  throw new Error('expected a rejection');
};

/** A host's click: user activation is on while the call is made. */
function withGesture<T>(fn: () => T): T {
  active = true;
  try { return fn(); } finally { active = false; }
}

function imageWith(fake: FakeProgrammer, ceil: number): Uint8Array {
  const e = fake.region('eeprom');
  e[CEIL] = ceil;
  return e;
}

describe('<anduril-light> element (add-embeddable-widget 3.1)', () => {
  it('is defined with a shadow root', () => {
    const el = element();
    expect(customElements.get('anduril-light')).toBe(AndurilLightElement);
    expect(el.shadowRoot).not.toBeNull();
  });

  it('defaults the catalog to the site the module came from', () => {
    expect(defaultCatalogBase('https://zeroflow.github.io/anduril-webflasher/widget/v1/anduril-light.js'))
      .toBe('https://zeroflow.github.io/anduril-webflasher/');
  });

  it('reads through a fake programmer, fetching the catalog from the catalog attribute', async () => {
    lights.push(lightOf('r2026-10-26', 'hank-lume-x1'));
    const el = element();
    const r = await withGesture(() => el.read());
    expect(r).toMatchObject({ model: '0281', build: '2026-10-26', name: 'hank-lume-x1', mcu: 'avr32dd20' });
    expect(fetched.length).toBeGreaterThan(0);
    expect(fetched.every((u) => u.startsWith(BASE))).toBe(true);
  });

  it('dispatches backup and state events, and awaits keepBackup', async () => {
    lights.push(lightOf('r2026-10-26', 'hank-lume-x1'));
    const el = element();
    const backups: CustomEvent[] = [];
    const states: { phase: string; done?: number; total?: number }[] = [];
    el.addEventListener('backup', (e) => backups.push(e as CustomEvent));
    el.addEventListener('state', (e) => states.push((e as CustomEvent).detail));
    el.keepBackup = async (h) => `kept ${h.zipName}`;
    await withGesture(() => el.read());
    expect(backups).toHaveLength(1);
    expect(backups[0].detail.zipName).toMatch(/^0281_avr32dd20_\d{8}-\d{6}\.zip$/);
    expect(backups[0].detail.zip()).toBeInstanceOf(Uint8Array);
    expect(states.map((s) => s.phase)).toEqual(expect.arrayContaining(['connecting', 'reading', 'ready']));
    expect(states.find((s) => s.phase === 'reading' && s.total)).toMatchObject({ done: expect.any(Number), total: expect.any(Number) });
    expect(text(el)).toContain(`kept ${backups[0].detail.zipName}`);
  });
});

describe('view (3.2)', () => {
  it('shows "no device" and a connect key before anything happened', () => {
    const el = element();
    expect(text(el)).toContain('no device');
    expect(button(el, 'connect-updi')).not.toBeNull();
  });

  it('shows the reading step with progress', async () => {
    const fake = lightOf('r2026-10-26', 'hank-lume-x1');
    lights.push(fake);
    const el = element();
    let seen = '';
    el.addEventListener('state', (e) => {
      if ((e as CustomEvent).detail.phase === 'reading' && (e as CustomEvent).detail.done > 0 && !seen) seen = text(el);
    });
    await withGesture(() => el.read());
    expect(seen).toContain('Reading the light');
    expect(seen).toMatch(/reading flash: \d+/);
    // the bar width is set through the CSSOM, not an inline style attribute
    expect(el.shadowRoot!.innerHTML).not.toMatch(/style="/);
  });

  it('after a verified write: model and build on the display, the result and the keys', async () => {
    const fake = lightOf('r2026-10-26', 'hank-lume-x1');
    lights.push(fake);
    const el = element();
    testHooks!.trusted = () => true;
    const w = withGesture(() => el.write({ eeprom: imageWith(fake, 120), madeFor }));
    await until(() => button(el, 'confirm-write'));
    button(el, 'confirm-write')!.click();
    await w;
    const t = text(el);
    expect(t).toContain('settings written and verified');
    expect(t).toContain('1 change.');
    expect(t).toMatch(/model.*lume-x1/);
    expect(t).toContain('2026-10-26');
    expect(button(el, 'download-backup')).not.toBeNull();
    expect(button(el, 'start-over')).not.toBeNull();
  });

  it('start over disconnects, drops the backup and shows "no device"', async () => {
    const fake = lightOf('r2026-10-26', 'hank-lume-x1');
    lights.push(fake);
    const el = element();
    await withGesture(() => el.read());
    expect(text(el)).toContain('ZIP not saved');
    button(el, 'start-over')!.click();
    await until(() => text(el).includes('no device'));
    expect(fake.connected).toBe(false);
    expect(el.state.backup).toBeNull();
    expect(button(el, 'download-backup')).toBeNull();
  });

  it('shows the error message the call rejects with', async () => {
    lights.push(lightOf('r2026-10-26', 'hank-lume-x1'));
    const el = element();
    const e = await rejection(withGesture(() => el.read({ require: { model: '0461' } })));
    expect(e.code).toBe('mismatch');
    expect(text(el)).toContain(e.message.replace(/^Refused:\s*/, ''));
  });

  it('shows the page advice when no light answers', async () => {
    lights.push(lightOf('r2026-10-26', 'hank-lume-x1', { absent: true }));
    const el = element();
    expect((await rejection(withGesture(() => el.read()))).code).toBe('no-light');
    expect(text(el)).toContain('UPDI, GND or the series resistor is not connected');
  });
});

describe('confirmation (3.3)', () => {
  async function confirming() {
    const fake = lightOf('r2026-10-26', 'hank-lume-x1');
    lights.push(fake);
    const el = element();
    const w = withGesture(() => el.write({ eeprom: imageWith(fake, 120), madeFor }));
    await until(() => button(el, 'confirm-write'));
    return { el, w, fake };
  }

  it('lists the changes by meaning', async () => {
    const { el, w } = await confirming();
    expect(text(el)).toMatch(/Write 1 setting to the light\?/);
    expect(el.shadowRoot!.querySelector('.changes li')!.textContent).toMatch(/130.*→.*120/);
    button(el, 'confirm-cancel')!.click();
    await rejection(w);
  });

  it('writes nothing on a click dispatched by a script', async () => {
    const { el, w, fake } = await confirming();
    button(el, 'confirm-write')!.click();
    button(el, 'confirm-write')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 20));
    expect(fake.eepromWrites).toEqual([]);
    expect(el.state.phase.name).toBe('confirming');
    button(el, 'confirm-cancel')!.click();
    await rejection(w);
  });

  it('writes on a trusted click', async () => {
    const { el, w, fake } = await confirming();
    testHooks!.trusted = (e) => e.type === 'click';
    button(el, 'confirm-write')!.click();
    await expect(w).resolves.toMatchObject({ changes: [{ field: 'ramp_ceils[0]', old: 130, new: 120 }] });
    expect(fake.eepromWrites).toHaveLength(1);
  });

  it('cancel rejects with cancelled and writes nothing', async () => {
    const { el, w, fake } = await confirming();
    button(el, 'confirm-cancel')!.click();
    expect((await rejection(w)).code).toBe('cancelled');
    expect(fake.eepromWrites).toEqual([]);
  });
});

describe('connecting on a gesture (3.5)', () => {
  it('opens the chooser directly from the host\'s click handler', async () => {
    lights.push(lightOf('r2026-10-26', 'hank-lume-x1'));
    const el = element();
    await withGesture(() => el.read());
    expect(requestPort).toHaveBeenCalledTimes(1);
  });

  it('without a gesture, shows the connect key and completes after it is pressed', async () => {
    lights.push(lightOf('r2026-10-26', 'hank-lume-x1'));
    const el = element();
    const r = el.read();
    await until(() => text(el).includes('Connect the light'));
    expect(requestPort).not.toHaveBeenCalled();
    button(el, 'connect-updi')!.click();
    await expect(r).resolves.toMatchObject({ model: '0281' });
    expect(requestPort).toHaveBeenCalledTimes(1);
  });

  it('uses an adapter granted earlier without a chooser', async () => {
    lights.push(lightOf('r2026-10-26', 'hank-lume-x1'));
    granted = [{ port: 'granted' }];
    const el = element();
    await expect(el.read()).resolves.toMatchObject({ model: '0281' });
    expect(requestPort).not.toHaveBeenCalled();
  });

  it('rejects with no-adapter when the chooser is closed', async () => {
    const el = element();
    expect((await rejection(withGesture(() => el.read()))).code).toBe('no-adapter');
  });

  it('rejects with no-adapter when the connect prompt is cancelled', async () => {
    const el = element();
    const r = el.read();
    await until(() => button(el, 'connect-cancel'));
    button(el, 'connect-cancel')!.click();
    expect((await rejection(r)).code).toBe('no-adapter');
  });

  it('rejects with unsupported-browser without Web Serial and WebUSB, and says which browsers', async () => {
    setNavigator({});
    const el = element();
    expect(text(el)).toMatch(/Chrome or Edge/);
    const e = await rejection(withGesture(() => el.read()));
    expect(e.code).toBe('unsupported-browser');
    expect((await rejection(el.write({ eeprom: new Uint8Array(), madeFor }))).code).toBe('unsupported-browser');
  });

  it('offers the USBasp key only with WebUSB', () => {
    expect(button(element(), 'connect-usbasp')).toBeNull();
    setNavigator({ serial: { getPorts: async () => [], requestPort }, usb: { getDevices: async () => [], requestDevice: async () => ({}) } });
    expect(button(element(), 'connect-usbasp')).not.toBeNull();
  });
});

describe('review follow-up: choosing the adapter (6.1)', () => {
  let requestDevice: ReturnType<typeof vi.fn>;
  let ispLights: FakeProgrammer[];
  const both = () => setNavigator({ serial: { getPorts: async () => granted, requestPort }, usb: { getDevices: async () => [], requestDevice } });

  beforeEach(() => {
    ispLights = [];
    requestDevice = vi.fn(async () => {
      if (!ispLights.length) throw Object.assign(new Error('No device selected.'), { name: 'NotFoundError' });
      return { usb: true };
    });
    testHooks!.makeUsbasp = () => ispLights.shift()!;
  });
  afterEach(() => { testHooks!.makeUsbasp = undefined; });

  it('with both APIs and no adapter named, shows the connect keys instead of guessing', async () => {
    both();
    lights.push(lightOf('r2026-10-26', 'hank-lume-x1'));
    const el = element();
    const r = withGesture(() => el.read());
    await until(() => text(el).includes('Connect the light'));
    expect(requestPort).not.toHaveBeenCalled();
    expect(requestDevice).not.toHaveBeenCalled();
    expect(button(el, 'connect-usbasp')).not.toBeNull();
    button(el, 'connect-updi')!.click();
    await expect(r).resolves.toMatchObject({ model: '0281' });
  });

  it('opens the USB chooser directly for adapter: usbasp', async () => {
    both();
    ispLights.push(lightOf('r2026-10-26', 'hank-emisar-d4v2'));
    const el = element();
    await expect(withGesture(() => el.read({ adapter: 'usbasp' }))).resolves.toMatchObject({ mcu: 'attiny1634', serial: null });
    expect(requestDevice).toHaveBeenCalledTimes(1);
    expect(requestPort).not.toHaveBeenCalled();
  });

  it('opens the serial chooser directly for adapter: updi', async () => {
    both();
    lights.push(lightOf('r2026-10-26', 'hank-lume-x1'));
    const el = element();
    await withGesture(() => el.read({ adapter: 'updi' }));
    expect(requestPort).toHaveBeenCalledTimes(1);
    expect(requestDevice).not.toHaveBeenCalled();
  });

  it('opens the only chooser the browser has without a name', async () => {
    setNavigator({ usb: { getDevices: async () => [], requestDevice } });
    ispLights.push(lightOf('r2026-10-26', 'hank-emisar-d4v2'));
    const el = element();
    await withGesture(() => el.read());
    expect(requestDevice).toHaveBeenCalledTimes(1);
  });

  it('rejects adapter: usbasp without WebUSB with unsupported-browser', async () => {
    const el = element(); // Web Serial only, as Firefox
    const e = await rejection(withGesture(() => el.read({ adapter: 'usbasp' })));
    expect(e.code).toBe('unsupported-browser');
    expect(e.message).toMatch(/WebUSB/);
    expect(requestPort).not.toHaveBeenCalled();
  });
});

describe('review follow-up: element and view (6.6)', () => {
  it('closes the connection when removed, and a new element can open the adapter', async () => {
    const fake = lightOf('r2026-10-26', 'hank-lume-x1');
    lights.push(fake);
    const el = element();
    await withGesture(() => el.read());
    el.remove();
    await until(() => !fake.connected);
    expect(el.state.backup).toBeNull();
    lights.push(lightOf('r2026-10-26', 'hank-lume-x1'));
    await expect(withGesture(() => element().read())).resolves.toMatchObject({ model: '0281' });
  });

  it('keeps the session when moved within the page', async () => {
    const fake = lightOf('r2026-10-26', 'hank-lume-x1');
    lights.push(fake);
    const el = element();
    await withGesture(() => el.read());
    const box = document.createElement('div');
    document.body.append(box);
    box.append(el);
    await new Promise((r) => setTimeout(r, 10));
    expect(fake.connected).toBe(true);
    expect(el.state.backup).not.toBeNull();
  });

  it('rejects a call waiting for the connect key with no-adapter when removed', async () => {
    const el = element();
    const r = el.read();
    await until(() => button(el, 'connect-cancel'));
    el.remove();
    expect((await rejection(r)).code).toBe('no-adapter');
  });

  it('rejects a waiting confirmation with cancelled when removed', async () => {
    const fake = lightOf('r2026-10-26', 'hank-lume-x1');
    lights.push(fake);
    const el = element();
    const w = withGesture(() => el.write({ eeprom: imageWith(fake, 120), madeFor }));
    await until(() => button(el, 'confirm-write'));
    el.remove();
    expect((await rejection(w)).code).toBe('cancelled');
    expect(fake.eepromWrites).toEqual([]);
    await until(() => !fake.connected);
  });

  it('shows the adapter lamp after no light answered and after a locked light', async () => {
    lights.push(new Fake({ mcu: 'avr32dd20', absent: true }));
    const el = element();
    expect((await rejection(withGesture(() => el.read()))).code).toBe('no-light');
    expect(text(el)).toContain('no light found');
    lights.push(new Fake({ mcu: 'avr32dd20', locked: true }));
    expect((await rejection(withGesture(() => el.read()))).code).toBe('locked');
    expect(el.shadowRoot!.querySelector('.status-line')?.textContent).toMatch(/light locked/);
  });

  it('shows a progress bar while verifying', async () => {
    const fake = lightOf('r2026-10-26', 'hank-lume-x1');
    lights.push(fake);
    const el = element();
    const seen: string[] = [];
    el.addEventListener('state', () => {
      if (el.state.phase.name === 'verifying') seen.push(el.shadowRoot!.querySelector('[role="progressbar"]')?.getAttribute('aria-label') ?? '');
    });
    const w = withGesture(() => el.write({ eeprom: imageWith(fake, 120), madeFor }));
    await until(() => button(el, 'confirm-write'));
    testHooks!.trusted = () => true;
    button(el, 'confirm-write')!.click();
    await w;
    expect(seen.length).toBeGreaterThan(0);
    expect(seen[0]).toMatch(/reading the EEPROM back/);
  });
});

describe('review follow-up: lamps and state events (6.7)', () => {
  it('turns the ZIP lamp to "ZIP saved" after save ZIP', async () => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }));
    lights.push(lightOf('r2026-10-26', 'hank-lume-x1'));
    const el = element();
    await withGesture(() => el.read());
    expect(text(el)).toContain('ZIP not saved');
    button(el, 'download-backup')!.click();
    expect(text(el)).toContain('ZIP saved');
    expect(text(el)).not.toContain('ZIP not saved');
  });

  it('shows a failing keepBackup as a fault with its message', async () => {
    lights.push(lightOf('r2026-10-26', 'hank-lume-x1'));
    const el = element();
    el.keepBackup = async () => { throw new Error('server down'); };
    await withGesture(() => el.read());
    expect(text(el)).toContain('not kept by the page: server down');
  });

  it('dispatches state events for writing and verifying, and failed with code and message', async () => {
    const fake = lightOf('r2026-10-26', 'hank-lume-x1');
    fake.corruptEepromWrites = true;
    lights.push(fake);
    const el = element();
    const states: { phase: string; code?: string; message?: string; done?: number; total?: number }[] = [];
    el.addEventListener('state', (e) => states.push((e as CustomEvent).detail));
    const w = withGesture(() => el.write({ eeprom: imageWith(fake, 120), madeFor }));
    await until(() => button(el, 'confirm-write'));
    testHooks!.trusted = () => true;
    button(el, 'confirm-write')!.click();
    const e = await rejection(w);
    const phases = states.map((s) => s.phase);
    expect(phases).toContain('writing');
    expect(phases).toContain('verifying');
    expect(states.find((s) => s.phase === 'writing')).toMatchObject({ done: expect.any(Number), total: expect.any(Number) });
    expect(states.at(-1)).toMatchObject({ phase: 'failed', code: 'verify', message: e.message });
    expect(text(el)).toContain(e.message);
  });
});
