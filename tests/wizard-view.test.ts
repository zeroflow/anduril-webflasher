import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Workflow, type WorkflowDeps } from '../src/workflow/machine';
import { WizardView, type WizardOptions } from '../src/ui/wizard-view';
import { AdapterError } from '../src/workflow/programmer';
import { MemoryLibrary } from '../src/lib/library';
import { FakeProgrammer, type FakeOptions } from '../src/workflow/fake-programmer';
import { parseIntelHex } from '../src/lib/ihex';
import type { ManifestEntry, ReleaseManifest } from '../src/lib/manifest';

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
