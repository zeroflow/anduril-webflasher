import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Workflow, type WorkflowDeps } from '../src/workflow/machine';
import { WizardView, settingEdit, type WizardOptions } from '../src/ui/wizard-view';
import { AdapterError } from '../src/workflow/programmer';
import { MemoryLibrary } from '../src/lib/library';
import { FakeProgrammer, type FakeOptions } from '../src/workflow/fake-programmer';
import { parseIntelHex } from '../src/lib/ihex';
import type { EepromLayout, ManifestEntry, ReleaseIndex, ReleaseManifest } from '../src/lib/manifest';
import type { CatalogSource } from '../src/lib/build-match';
import { defaultsOf } from '../src/lib/settings';

const ROOT = join(__dirname, '..', 'public');
const manifest = JSON.parse(readFileSync(join(ROOT, 'releases/r2026-10-26/manifest.json'), 'utf8')) as ReleaseManifest;
const hexOf = (e: ManifestEntry) => parseIntelHex(readFileSync(join(ROOT, 'releases', manifest.tag, 'hex', e.file), 'utf8')).data;

function firmware(model: string, date: string): Uint8Array {
  const img = new Uint8Array(0x1000).fill(0x5a);
  img.set(new TextEncoder().encode(`${model}.${date}\0`), 0x80);
  return img;
}

/** A wizard on a stub root: only `markup()` is used, no DOM needed. */
function setup(opts: FakeOptions = {}, extra: Partial<WorkflowDeps> = {}) {
  const wf = new Workflow({
    programmer: async () => new FakeProgrammer({ flash: firmware('0631', '2025-01-01'), ...opts }),
    loadHex: async (e) => hexOf(e),
    ...extra,
  });
  wf.setManifest(manifest);
  const root = { addEventListener() {}, innerHTML: '', querySelector: () => null } as unknown as HTMLElement;
  const view = new WizardView(root, wf, { serialSupported: true, onError: () => {} });
  return { wf, view, out: () => view.markup(wf.state) };
}

describe('wizard frame: status line', () => {
  it('is absent before connecting; then shows the link, and after the backup the kept state, the ZIP state and both keys', async () => {
    const t = setup({}, { library: new MemoryLibrary() });
    expect(t.out()).not.toContain('status-line');
    await t.wf.connect();
    expect(t.out()).toContain('UPDI connected');
    expect(t.out()).not.toContain('data-action="download-backup"');
    await t.wf.backup();
    const out = t.out();
    expect(out).toContain('kept in this browser');
    expect(out).toContain('ZIP not saved');
    expect(out).toContain('data-action="download-backup"');
    expect(out).toMatch(/data-action="start-over"\s*>/);
    t.wf.markZipSaved();
    expect(t.out()).toContain('ZIP saved');
  });

  it('says the backup is not kept without a library, and has no disconnect link', async () => {
    const t = setup();
    await t.wf.connect();
    await t.wf.backup();
    expect(t.out()).toContain('not kept in this browser');
    expect(t.out()).not.toContain('disconnect');
  });

  it('shows only the link and start over when no light was found', async () => {
    const t = setup({ absent: true });
    await t.wf.connect();
    expect(t.wf.state.phase.name).toBe('no-device');
    expect(t.out()).toContain('no light found');
    expect(t.out()).toContain('data-action="start-over"');
  });
});

describe('wizard frame: notices', () => {
  it('renders a refusal as a fault with lamp and word, and information quietly', async () => {
    const t = setup({ mcu: 'avr32dd20', flash: firmware('0281', '2025-01-01') });
    await t.wf.connect();
    await t.wf.backup();
    await t.wf.restoreFile('x_attiny1616_20261206-210509_flash.hex', new TextEncoder().encode(':00000001FF\n'));
    const out = t.out();
    expect(out).toContain('class="notice fault" role="alert"');
    expect(out).toContain('<strong class="notice-word">refused</strong> the backup is for attiny1616, but the connected light has avr32dd20.');
    expect(out).toContain('class="lamp fault"');
    t.wf.notify('connect first', 'info');
    expect(t.out()).toContain('<p class="notice info" role="status">connect first</p>');
  });

  it('an error without "Refused:" is labelled "error"', () => {
    const t = setup();
    t.wf.notify('The serial port could not be opened.');
    expect(t.out()).toContain('<strong class="notice-word">error</strong> The serial port could not be opened.');
  });
});

describe('wizard frame: expected path only (task 3.1)', () => {
  it('in "ready" has no library block, the checksums are collapsed and the firmware choice is the focus anchor', async () => {
    const t = setup({}, { library: new MemoryLibrary() });
    await t.wf.connect();
    await t.wf.backup();
    const out = t.out();
    expect(out).not.toContain('library-title');
    expect(out).not.toContain('<table class="states">');
    expect(out).not.toContain('chip-name');
    const sums = out.slice(out.indexOf('<details class="sums">'));
    expect(sums).toContain('checksums of this backup');
    for (const sec of ['flash', 'eeprom', 'fuses', 'userrow']) expect(sums).toContain(t.wf.state.backup!.sections[sec as 'flash'].sha256);
    expect(out.slice(0, out.indexOf('<details class="sums">'))).not.toContain('SHA-256');
    expect(out).toMatch(/<section class="block" data-focus><h3>Firmware<\/h3>/);
  });
});

describe('wizard frame: start over', () => {
  it('asks for confirmation only when the backup would be lost', async () => {
    const t = setup(); // no library: the backup is not kept
    await t.wf.connect();
    await t.wf.backup();
    await (t.view as any).act('start-over');
    expect(t.wf.state.phase.name).toBe('ready');
    expect(t.out()).toContain('Starting over loses it');
    expect(t.out()).toContain('data-action="confirm-start-over"');
    t.wf.markZipSaved();
    expect(t.out()).not.toContain('Starting over loses it');
    await (t.view as any).act('start-over');
    expect(t.wf.state.phase.name).toBe('disconnected');
  });

  it('starts over at once when the backup is kept in this browser', async () => {
    const t = setup({}, { library: new MemoryLibrary() });
    await t.wf.connect();
    await t.wf.backup();
    await (t.view as any).act('start-over');
    expect(t.wf.state.phase.name).toBe('disconnected');
  });
});

describe('wizard frame: the display carries model and build (display-dedupe)', () => {
  it('shows the release status on the display and names only the release on the flash key', async () => {
    const t = setup();
    await t.wf.connect();
    await t.wf.backup();
    const out = t.out();
    expect(out).toMatch(/<span class="up-arrow" aria-hidden="true"><\/span><span>r2026-10-26 available/);
    expect(out).toContain('build date 2025-01-01');
    expect(out).not.toMatch(/<dt>model<\/dt><dd>0631/);
    expect(out).not.toContain('installed build');
    expect(out).toMatch(/data-action="flash"[^>]*>flash r2026-10-26</);
    expect(out).toMatch(/id="other-model-details"\s*>/);
  });

  it('says "latest" and "again" when the light is up to date', async () => {
    const t = setup({ flash: firmware('0631', '2026-10-26') });
    await t.wf.connect();
    await t.wf.backup();
    expect(t.out()).toContain('latest');
    expect(t.out()).toMatch(/>flash r2026-10-26 again</);
  });

  it('names the model on the key and opens the choice for a different model', async () => {
    const t = setup();
    await t.wf.connect();
    await t.wf.backup();
    const other = t.wf.choices().find((e) => e.modelNumber !== '0631')!;
    t.wf.select(other);
    expect(t.out()).toContain(`flash ${other.modelNumber} ${other.name} (different model)`);
    expect(t.out()).toMatch(/id="other-model-details" open/);
  });
});

describe('wizard: adapter choice and ISP lights (add-isp-usbasp, tasks 5.2/5.3)', () => {
  function ispSetup(opts: FakeOptions, wizard: Partial<WizardOptions> = {}) {
    const wf = new Workflow({ programmer: async () => new FakeProgrammer(opts), loadHex: async (e) => hexOf(e), autoBackup: true });
    wf.setManifest(manifest);
    const root = { addEventListener() {}, innerHTML: '', querySelector: () => null } as unknown as HTMLElement;
    const view = new WizardView(root, wf, { serialSupported: true, usbSupported: true, platform: 'Windows', onError: () => {}, ...wizard });
    return { wf, view, out: () => view.markup(wf.state) };
  }

  it('offers both adapter keys, the USBasp one experimental with the Windows driver note', () => {
    const out = ispSetup({ mcu: 'attiny85' }).out();
    expect(out).toContain('data-action="connect-updi"');
    expect(out).toContain('data-action="connect-usbasp"');
    expect(out).toContain('UPDI adapter (serial)');
    expect(out).toContain('USBasp (ISP)');
    expect(out).toContain('experimental');
    expect(out).toMatch(/WinUSB driver.*Zadig/);
    expect(out).toContain('USBasp: backs up, flashes and verifies ISP lights');
  });

  it('gives the Linux udev rule on Linux', () => {
    expect(ispSetup({ mcu: 'attiny85' }, { platform: 'Linux' }).out()).toContain('udev rule');
  });

  it('says that ISP lights need WebUSB in a browser without it, and keeps the UPDI key', () => {
    const out = ispSetup({ mcu: 'attiny85' }, { usbSupported: false }).out();
    expect(out).toContain('data-action="connect-updi"');
    expect(out).not.toContain('data-action="connect-usbasp"');
    expect(out).toContain('ISP lights need a browser with WebUSB');
  });

  it('offers one key for a single granted adapter, and the others below', async () => {
    const t = ispSetup({ mcu: 'attiny85' }, { grantedAdapter: async () => 'usbasp' });
    await t.view.refreshGranted();
    const out = t.out();
    expect(out).toContain('data-action="connect-auto"');
    expect(out).toContain('connect the USBasp');
    expect(out).toContain('data-action="connect-updi"');
  });

  it('shows the driver note again after the USBasp chooser was closed', async () => {
    const wf = new Workflow({
      programmer: async () => { throw new AdapterError('No USBasp was chosen. On Windows the USBasp needs the WinUSB driver', 'info'); },
      loadHex: async () => new Uint8Array(0),
    });
    await wf.connect('usbasp');
    expect(wf.state.phase.name).toBe('disconnected');
    expect(wf.state.notice).toEqual({ level: 'info', text: 'No USBasp was chosen. On Windows the USBasp needs the WinUSB driver' });
  });

  it('reads "USBasp connected", backup not kept (no serial or model number) when the flash has no model', async () => {
    const t = ispSetup({ mcu: 'attiny85', flash: new Uint8Array(0x2000).fill(0x11) });
    await t.wf.connect();
    expect(t.out()).toContain('not kept in this browser (no serial or model number)');
  });

  it('reads "kept in this browser by model" with a library', async () => {
    const wf = new Workflow({ programmer: async () => new FakeProgrammer({ mcu: 'attiny1634', flash: firmware('0113', '2021-12-13') }), loadHex: async (e) => hexOf(e), autoBackup: true, library: new MemoryLibrary() });
    wf.setManifest(manifest);
    const root = { addEventListener() {}, innerHTML: '', querySelector: () => null } as unknown as HTMLElement;
    const view = new WizardView(root, wf, { serialSupported: true, usbSupported: true, platform: 'Windows', onError: () => {} });
    await wf.connect();
    const out = view.markup(wf.state);
    expect(out).toContain('kept in this browser by model');
    expect(out).toContain('backups of this model');
  });

  it('reads "USBasp connected" and offers flash and restore for an identified ISP light, without the avrdude offer', async () => {
    const t = ispSetup({ mcu: 'attiny85', flash: firmware('0111', '2025-01-01') });
    await t.wf.connect();
    const out = t.out();
    expect(out).toContain('USBasp connected');
    expect(out).toContain('0111 hank-emisar-d4');
    expect(out).toMatch(/data-action="flash"(?![^>]*disabled)/);
    expect(out).toContain('restore-details');
    expect(out).toContain('Flashing attiny85 with this page has not yet been confirmed on real hardware');
    expect(out).not.toContain('avrdude -c usbasp');
    expect(out).not.toContain('not possible yet');
  });

  it('asks before restoring a file on an ISP light, naming the file instead of an unknown serial', async () => {
    const t = ispSetup({ mcu: 'attiny85', flash: firmware('0111', '2025-01-01') });
    await t.wf.connect();
    const hexName = '0111_attiny85_20261211-070000_flash.hex';
    await t.wf.restoreFile(hexName, new TextEncoder().encode(':00000001FF\n'));
    const out = t.out();
    expect(out).toContain(`Restore the file ${hexName}?`);
    expect(out).toContain('cannot tell whether the backup was taken from it');
    expect(out).toContain('data-action="confirm-restore"');
    expect(out).not.toContain('unknown serial number');
  });

  it('after an interrupted ISP write: reconnect advice, and the model group keeps the earlier backup', async () => {
    const fake = new FakeProgrammer({ mcu: 'attiny1634', flash: firmware('0273', '2024-04-20') });
    const wf = new Workflow({ programmer: async () => fake, loadHex: async (e) => hexOf(e), autoBackup: true, library: new MemoryLibrary() });
    wf.setManifest(manifest);
    const root = { addEventListener() {}, innerHTML: '', querySelector: () => null } as unknown as HTMLElement;
    const view = new WizardView(root, wf, { serialSupported: true, usbSupported: true, platform: 'Windows', onError: () => {} });
    await wf.connect();
    fake.failWriteAfter = 3;
    await wf.flash();
    const out = view.markup(wf.state);
    expect(out).toContain('Flashing was interrupted');
    expect(out).toContain('the page reads a new backup of it');
    expect(out).toContain('stays in this browser with the backups of model 0273; after reconnecting, the page lists them');
    expect(out).not.toContain('over UPDI');
  });

  it('after a reconnect and a second failed ISP write: "restore backup from before the write"', async () => {
    const fake = new FakeProgrammer({ mcu: 'attiny1634', flash: firmware('0273', '2024-04-20') });
    const wf = new Workflow({ programmer: async () => fake, loadHex: async (e) => hexOf(e), autoBackup: true, library: new MemoryLibrary() });
    wf.setManifest(manifest);
    const view = new WizardView({ addEventListener() {}, innerHTML: '', querySelector: () => null } as unknown as HTMLElement, wf, { serialSupported: true, usbSupported: true, onError: () => {} });
    await wf.connect();
    fake.failWriteAfter = 100;
    await wf.flash();
    expect(view.markup(wf.state)).toMatch(/>restore backup</);
    await wf.connect();
    fake.corruptWrites = true;
    await wf.flash();
    const out = view.markup(wf.state);
    expect(out).toContain('restore backup from before the write');
  });

  it('after an interrupted ISP write without a kept backup: offers the ZIP', async () => {
    const fake = new FakeProgrammer({ mcu: 'attiny85', flash: firmware('0111', '2025-01-01') });
    const wf = new Workflow({ programmer: async () => fake, loadHex: async (e) => hexOf(e), autoBackup: true });
    wf.setManifest(manifest);
    const view = new WizardView({ addEventListener() {}, innerHTML: '', querySelector: () => null } as unknown as HTMLElement, wf, { serialSupported: true, usbSupported: true, onError: () => {} });
    await wf.connect();
    fake.failWriteAfter = 0;
    await wf.flash();
    const out = view.markup(wf.state);
    expect(out).toContain('is not kept in this browser');
    expect(out).toContain('data-action="download-backup"');
  });

  it('lists ISP causes when the target does not answer', async () => {
    const t = ispSetup({ mcu: 'attiny1634', absent: true });
    await t.wf.connect();
    const out = t.out();
    expect(out).toContain('press the adapter on and try again');
    expect(out).toContain('The battery is still in');
    expect(out).not.toContain('series resistor');
  });

  it('reports a locked ISP light with the erase key and the decline key', async () => {
    const t = ispSetup({ mcu: 'attiny85', locked: true });
    await t.wf.connect();
    const out = t.out();
    expect(out).toContain('no backup can be made');
    expect(out).toContain('data-action="erase-locked"');
    expect(out).toContain('data-action="decline-erase"');
    expect(out).not.toContain('NVM P:');
    expect(out).not.toContain('cannot unlock');
  });
});

describe('wizard frame: settings of this light (add-eeprom-editor 5.1-5.3)', () => {
  const json = <T>(p: string) => JSON.parse(readFileSync(join(ROOT, p), 'utf8')) as T;
  const catalog: CatalogSource = {
    index: async () => json<ReleaseIndex>('releases.json'),
    manifest: async (p) => json<ReleaseManifest>(p),
    hexImage: async (e, m) => parseIntelHex(readFileSync(join(ROOT, 'releases', m.tag, 'hex', e.file), 'utf8')).data,
    layout: async (m, p) => json<EepromLayout>(`releases/${m.tag}/${p}`),
  };
  const LUME = manifest.entries.find((e) => e.name === 'hank-lume-x1')!;
  const layout = json<EepromLayout>(`releases/${manifest.tag}/${LUME.layout}`);
  const ceil = layout.fields.findIndex((f) => f.name === 'ramp_ceils');
  const saved = () => {
    const e = new Uint8Array(256).fill(0xff);
    e[0] = 0xa5;
    e.set(defaultsOf(layout), 1);
    return e;
  };
  async function light(opts: FakeOptions, extra: Partial<WorkflowDeps> = {}) {
    const t = setup({ mcu: 'avr32dd20', ...opts }, { catalog, ...extra });
    await t.wf.connect();
    await t.wf.backup();
    return t;
  }

  it('shows the fields of a matched light with their saved values, collapsed, naming entry and release', async () => {
    const t = await light({ flash: hexOf(LUME), eeprom: saved() });
    const out = t.out();
    expect(out).toMatch(/<details class="block" id="settings-details"\s*>\s*<summary>Settings of this light<\/summary>/);
    expect(out).toContain(`Firmware <strong>${LUME.modelNumber} hank-lume-x1</strong> from release r2026-10-26`);
    expect(out).toMatch(/<span class="setting-label">Ceiling, smooth ramp<\/span>\s*<code>ramp_ceils\[0\]<\/code>.*?<\/th>\s*<td>level 130 of 150<\/td>/s);
    expect(out).toContain(`id="setting-${ceil}-2"`);
    expect(out).not.toContain('No settings have been saved');
    expect(out).toMatch(/data-action="review-settings"[^>]*disabled/);
    // the settings come after the update step
    expect(out.indexOf('<h3>Flash</h3>')).toBeLessThan(out.indexOf('settings-details'));
  });

  it('says the light runs on its defaults when the marker is missing', async () => {
    const t = await light({ flash: hexOf(LUME) });
    expect(t.out()).toContain('No settings have been saved on this light yet: it runs on the defaults of its firmware');
  });

  it('marks an out-of-range value invalid and blocks the review', async () => {
    const t = await light({ flash: hexOf(LUME), eeprom: saved() });
    t.wf.editSetting(ceil, 0, '160');
    const out = t.out();
    expect(out).toContain(`aria-invalid="true" aria-describedby="setting-${ceil}-0-err"`);
    expect(out).toContain(`<span class="field-error" id="setting-${ceil}-0-err">1 to 150</span>`);
    expect(out).toContain('Correct the marked values first.');
    expect(out).toMatch(/data-action="review-settings"[^>]*disabled/);
  });

  it('lists the changes for confirmation, then shows progress and the verified result', async () => {
    let release!: () => void;
    const t = await light({ flash: hexOf(LUME), eeprom: saved() });
    t.wf.editSetting(ceil, 0, '120');
    expect(t.out()).toMatch(/<tr class="changed">/);
    expect(t.out()).toContain('review 1 change');
    t.wf.reviewSettings();
    const confirm = t.out();
    expect(confirm).toMatch(/<details class="block" id="settings-details"\s*open/);
    expect(confirm).toContain('Write 1 change to the light?');
    expect(confirm).toContain('<li>Ceiling, smooth ramp <code>ramp_ceils[0]</code>: level 130 → level 120</li>');
    expect(confirm).toContain('data-action="write-settings"');
    expect(confirm).toContain('data-action="cancel-settings"');
    // hold the read-back to see the writing phase
    const prog = (t.wf as unknown as { prog: FakeProgrammer }).prog;
    const readSection = prog.readSection.bind(prog);
    prog.readSection = async (...a) => { await new Promise<void>((r) => { release = r; }); return readSection(...a); };
    const done = t.wf.writeSettings();
    await new Promise((r) => setTimeout(r, 0));
    expect(t.out()).toContain('Writing settings…');
    expect(t.out()).toContain('Reading the EEPROM back to compare');
    release();
    await done;
    const out = t.out();
    expect(out).toContain('Settings written and verified (1 change)');
    expect(out).toMatch(/<code>ramp_ceils\[0\]<\/code>.*?<\/th>\s*<td>level 120 of 150<\/td>/s);
  });

  it('names the first differing field after a failed verify and points to the backup', async () => {
    const t = await light({ flash: hexOf(LUME), eeprom: saved() });
    (t.wf as unknown as { prog: FakeProgrammer }).prog.corruptEepromWrites = true;
    t.wf.editSetting(ceil, 0, '120');
    t.wf.reviewSettings();
    await t.wf.writeSettings();
    const out = t.out();
    expect(out).toContain('Settings write failed');
    expect(out).toContain('first at ramp_ceils[0]');
    expect(out).toContain('backup taken before');
    expect(out).toContain('<strong>The backup from before the write is not kept in this browser.</strong>');
    expect(out).toContain('data-action="download-backup"');
    expect(out).toContain('data-action="connect"');
    expect(out).not.toContain('settings-details');
  });

  it('reports an interrupted write as a lost link, and the kept backup when it is in the library', async () => {
    const t = await light({ flash: hexOf(LUME), eeprom: saved() }, { library: new MemoryLibrary() });
    (t.wf as unknown as { prog: FakeProgrammer }).prog.failEepromWriteAfter = 0;
    t.wf.editSetting(ceil, 0, '120');
    t.wf.reviewSettings();
    await t.wf.writeSettings();
    const out = t.out();
    expect(out).toContain('Writing settings was interrupted');
    expect(out).toContain('connection lost');
    expect(out).toContain('The backup from before the write stays in this browser.');
  });

  it('shows an unknown build read-only with the reason, the issue link and the EEPROM dump', async () => {
    const flash = hexOf(LUME).slice();
    flash[0x2000] ^= 1;
    const t = await light({ flash, eeprom: saved() });
    const out = t.out();
    expect(out).toContain('cannot be edited here: the page does not know its firmware build');
    expect(out).toContain('not byte for byte one of the release hex files');
    expect(out).toMatch(/<a href="https:\/\/github\.com\/zeroflow\/anduril-webflasher\/issues\/new\?[^"]+" target="_blank" rel="noopener">Report this build on GitHub<\/a>/);
    expect(out).toContain('<pre class="eeprom-dump num">0000: A5 ');
    expect(out).not.toContain('<input type="text" inputmode="numeric"');
  });

  it('shows no settings for an empty or a locked light', async () => {
    const empty = await light({ flash: new Uint8Array(0x1000).fill(0xff) });
    expect(empty.out()).not.toContain('Settings of this light');
    const locked = setup({ mcu: 'avr32dd20', locked: true }, { catalog });
    await locked.wf.connect();
    expect(locked.out()).not.toContain('Settings of this light');
    expect(locked.out()).not.toContain('issues/new');
  });

  // ---- settings by meaning (add-settings-semantics 5.1-5.3) ----
  const off = (name: string) => layout.fields.find((f) => f.name === name)!.offset;
  const fieldIx = (name: string) => layout.fields.findIndex((f) => f.name === name);
  const savedWith = (tweak: (struct: Uint8Array) => void) => {
    const e = saved();
    const s = e.subarray(1, 1 + layout.size);
    tweak(s);
    return e;
  };
  const rowOf = (out: string, name: string) => {
    const at = out.indexOf(`<code>${name}</code>`);
    expect(at, name).toBeGreaterThan(0);
    return out.slice(out.lastIndexOf('<tr', at), out.indexOf('</tr>', at));
  };

  it('shows groups in table order, each a tbody with a heading row', async () => {
    const t = await light({ flash: hexOf(LUME), eeprom: saved() });
    const out = t.out();
    const heads = [...out.matchAll(/<tbody><tr class="group"><th scope="colgroup" colspan="3">([^<]+)<\/th><\/tr>/g)].map((m) => m[1]);
    expect(heads).toEqual(['Ramp', 'Simple UI', 'Thermal', 'Voltage', 'Aux LEDs', 'Channels', 'Strobes and blinkies', 'Lockout', 'Tactical mode']);
    const at = (n: string) => out.indexOf(`<code>${n}</code>`);
    expect(at('ramp_style')).toBeLessThan(at('ramp_floors[0]'));
    expect(at('ramp_floors[2]')).toBeLessThan(at('ramp_ceils[0]'));
    expect(at('ramp_ceils[0]')).toBeLessThan(at('simple_ui_active'));
    expect(rowOf(out, 'ramp_ceils[0]')).toContain('<span class="hint setting-help">The highest level of each ramp.</span>');
    expect(rowOf(out, 'ramp_ceils[1]')).not.toContain('setting-help');
    expect(out).toContain('Each setting is shown by what it means in this build');
    expect(out).not.toContain('only checked against their type');
  });

  it('shows a field without meaning with its raw value and a type-range input', async () => {
    const renamed: EepromLayout = { ...layout, fields: layout.fields.map((f) => (f.name === 'beacon_seconds' ? { ...f, name: 'fancy_new_setting' } : f)) };
    const t = await light({ flash: hexOf(LUME), eeprom: savedWith((s) => { s[off('beacon_seconds')] = 7; }) },
      { catalog: { ...catalog, layout: async () => renamed } });
    const out = t.out();
    expect(out).toContain('<tbody><tr class="group"><th scope="colgroup" colspan="3">Other</th></tr>');
    const row = rowOf(out, 'fancy_new_setting');
    expect(row).toMatch(/<span class="setting-label">fancy_new_setting<\/span>/);
    expect(row).toContain('<td>7</td>');
    expect(row).toMatch(/<input type="text"[^>]*value="7"/);
    t.wf.editSetting(fieldIx('beacon_seconds'), 0, '300');
    expect(rowOf(t.out(), 'fancy_new_setting')).toContain('>0 to 255</span>');
  });

  it('renders one control per kind', async () => {
    const t = await light({ flash: hexOf(LUME), eeprom: saved() });
    const out = t.out();
    const id = (n: string, i = 0) => `setting-${fieldIx(n)}-${i}`;
    // level: number input with "of N"
    expect(rowOf(out, 'ramp_ceils[0]')).toMatch(new RegExp(`<input type="text" inputmode="numeric" id="${id('ramp_ceils')}"[^>]*value="130"[^>]*>\\s*<span class="hint">of 150</span>`));
    // fixed choice
    expect(rowOf(out, 'ramp_style')).toMatch(new RegExp(`<select id="${id('ramp_style')}"[^>]*data-control="set"`));
    expect(rowOf(out, 'ramp_style')).toContain('>stepped</option>');
    // build choice: the build's strobe modes, including police colour strobe
    const strobe = rowOf(out, 'strobe_type');
    expect(strobe).toMatch(/<option value="2" (selected)?>police colour strobe<\/option>/);
    expect(strobe).toContain('lightning storm</option>');
    // packed aux: two selects
    const aux = rowOf(out, 'auxrgb_off_mode');
    expect(aux).toContain(`id="${id('auxrgb_off_mode')}-hi"`);
    expect(aux).toContain(`id="${id('auxrgb_off_mode')}-lo"`);
    expect(aux).toMatch(/data-control="lo">.*voltage<\/option>/s);
    // channel modes: checkboxes named by the build
    const modes = rowOf(out, 'channel_modes_enabled');
    expect(modes).toMatch(new RegExp(`<input type="checkbox" id="${id('channel_modes_enabled')}-bit-0"[^>]*data-control="bit" data-bit="0"`));
    expect(modes).toContain('> HSV</label>');
    // tactical: kind select plus level input for a level, no input for a strobe
    const tac = (i: number) => rowOf(out, `tactical_levels[${i}]`);
    expect(tac(0)).toMatch(/data-control="tactical"[^>]*>\s*<option value="level" selected>level<\/option>/);
    expect(tac(0)).toContain(`id="${id('tactical_levels', 0)}"`);
    expect(tac(2)).not.toContain(`id="${id('tactical_levels', 2)}"`);
    expect(tac(2)).toMatch(/<option value="152" selected>tactical strobe<\/option>/);
    expect(tac(2)).toMatch(/<option value="153" >police colour strobe<\/option>/);
    // number with unit, number with converted display
    expect(rowOf(out, 'therm_ceil')).toMatch(/<td>50 °C<\/td>/);
    expect(rowOf(out, 'therm_ceil')).toContain('<span class="hint">°C</span>');
    expect(rowOf(out, 'voltage_correction')).toContain('<span class="hint">= +0.00 V</span>');
  });

  it('shows an unnamed value as a selected extra option and keeps it', async () => {
    const t = await light({ flash: hexOf(LUME), eeprom: savedWith((s) => { s[off('auxrgb_off_mode')] = 15; }) });
    const aux = rowOf(t.out(), 'auxrgb_off_mode');
    expect(aux).toContain('<td>off</td>');
    expect(aux).toMatch(/data-control="lo"><option value="15" selected>15 \(not named by this build\)<\/option>/);
    t.wf.editSettingControl(fieldIx('auxrgb_off_mode'), 0, { hi: 1 });
    const after = rowOf(t.out(), 'auxrgb_off_mode');
    expect(after).toMatch(/<tr class="changed">/);
    expect(after).toMatch(/data-control="lo"><option value="15" selected>/);
    t.wf.reviewSettings();
    expect(t.out()).toContain('<li>Aux LEDs while off <code>auxrgb_off_mode</code>: off → low, 15 (not named by this build)</li>');
  });

  it('maps selects and checkboxes to edits', () => {
    const el = (props: Record<string, unknown>, dataset: Record<string, string>) => ({ ...props, dataset }) as unknown as HTMLSelectElement;
    expect(settingEdit(el({ value: '3' }, { control: 'set' }))).toEqual({ set: 3 });
    expect(settingEdit(el({ value: '0' }, { control: 'hi' }))).toEqual({ hi: 0 });
    expect(settingEdit(el({ value: '9' }, { control: 'lo' }))).toEqual({ lo: 9 });
    expect(settingEdit(el({ value: 'level' }, { control: 'tactical', level: '120' }))).toEqual({ set: 120 });
    expect(settingEdit(el({ value: '152' }, { control: 'tactical', level: '120' }))).toEqual({ set: 152 });
  });

  it('keeps the focus and caret in a level input while typing', async () => {
    // a minimal DOM: the view checks `instanceof HTMLInputElement` and asks `document` for the focus
    class FakeInput { type = 'text'; id = ''; value = ''; selectionStart: number | null = 2; selectionEnd: number | null = 2; disabled = false; dataset: Record<string, string> = {}; focused = false; range: [number | null, number | null] | null = null;
      focus() { this.focused = true; } setSelectionRange(a: number | null, b: number | null) { this.range = [a, b]; } }
    class FakeSelect {}
    const g = globalThis as Record<string, unknown>;
    const saved_ = { input: g.HTMLInputElement, select: g.HTMLSelectElement, document: g.document };
    const listeners: Record<string, (ev: { target: unknown }) => void> = {};
    let html = '';
    const typed = new FakeInput();
    const fresh = new FakeInput();
    g.HTMLInputElement = FakeInput;
    g.HTMLSelectElement = FakeSelect;
    try {
      const wf = new Workflow({ programmer: async () => new FakeProgrammer({ mcu: 'avr32dd20', flash: hexOf(LUME), eeprom: saved() }), loadHex: async (e) => hexOf(e), catalog });
      wf.setManifest(manifest);
      const root = {
        addEventListener: (type: string, fn: (ev: { target: unknown }) => void) => { listeners[type] = fn; },
        get innerHTML() { return html; }, set innerHTML(v: string) { html = v; },
        querySelector: () => null, contains: () => true,
      } as unknown as HTMLElement;
      new WizardView(root, wf, { serialSupported: true, onError: () => {} });
      await wf.connect();
      await wf.backup();
      typed.id = fresh.id = `setting-${ceil}-0`;
      typed.dataset = { field: String(ceil), element: '0' };
      typed.value = '12';
      g.document = { activeElement: typed, getElementById: (x: string) => (x === typed.id ? fresh : null) };
      listeners.input({ target: typed });
      await new Promise((r) => setTimeout(r, 0));
      expect((wf.state.settings as { inputs: string[][] }).inputs[ceil][0]).toBe('12');
      expect(html).toContain(`id="setting-${ceil}-0"`);
      expect(fresh.focused).toBe(true);
      expect(fresh.range).toEqual([2, 2]);
    } finally {
      g.HTMLInputElement = saved_.input;
      g.HTMLSelectElement = saved_.select;
      g.document = saved_.document;
    }
  });
});
