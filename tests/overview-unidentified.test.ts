// @vitest-environment jsdom
/** The unidentified group of an ISP MCU in the overview (keep-unidentified-backups 3.2, 3.3). */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MemoryLibrary, type StoredState } from '../src/lib/library';
import { LibraryStore } from '../src/lib/library-store';
import { OverviewModel, type OverviewState } from '../src/ui/overview-model';
import { OverviewView, overviewSection } from '../src/ui/overview-view';
import { WizardView } from '../src/ui/wizard-view';
import { Workflow, chipIdOf } from '../src/workflow/machine';
import { FakeProgrammer } from '../src/workflow/fake-programmer';
import { parseIntelHex } from '../src/lib/ihex';
import type { ManifestEntry, ReleaseManifest } from '../src/lib/manifest';

const ROOT = join(__dirname, '..', 'public');
const manifest = JSON.parse(readFileSync(join(ROOT, 'releases/r2026-10-26/manifest.json'), 'utf8')) as ReleaseManifest;
const hexOf = (e: ManifestEntry) => parseIntelHex(readFileSync(join(ROOT, 'releases', manifest.tag, 'hex', e.file), 'utf8')).data;

const day = (d: number) => new Date(2026, 11, d, 12, 0, 0);
const U85 = 'attiny85:unidentified';
const M0111 = 'attiny85:model-0111';
const CUSTOM = () => new Uint8Array(0x2000).fill(0x11);

function firmware(version: string, size = 0x2000): Uint8Array {
  const img = new Uint8Array(size).fill(0x5a);
  img.set(new TextEncoder().encode(`${version}\0`), 0x80);
  return img;
}

const sections = (n: string) => ({
  flash: { address: 0, size: 0x2000, sha256: n.repeat(64) }, eeprom: { address: 0, size: 512, sha256: 'b'.repeat(64) }, fuses: { address: 0, size: 3, sha256: 'c'.repeat(64) },
});
const st = (contentId: string, d: number, n: string): StoredState => ({
  chipId: U85, contentId, firstSeen: day(d), lastSeen: day(d), signature: '1E 93 0B', modelNumber: null, versionString: null, flashEmpty: false, sections: sections(n),
});
const states = [st('c2', 6, 'd'), st('c1', 4, 'a')];
const group = { chipId: U85, mcu: 'attiny85', serial: null, modelNumber: null, name: null, firstSeen: day(4), lastSeen: day(6), stateCount: 2 };
const model0111 = { chipId: M0111, mcu: 'attiny85', serial: null, modelNumber: '0111', name: null, firstSeen: day(7), lastSeen: day(7), stateCount: 1 };

const base = (over: Partial<OverviewState> = {}): OverviewState => ({
  status: 'ready', error: null, connected: null, connectedInfo: null, pendingDelete: null, persistence: 'persistent', message: null,
  models: new Map([['0111', { name: 'hank-emisar-d4', vendor: 'hank' }]]),
  chips: [group], expanded: new Map([[U85, states]]), ...over,
});
const doc = (html: string) => new DOMParser().parseFromString(html, 'text/html');

describe('overview: unidentified group (3.2)', () => {
  it('lists one entry with MCU heading, serial "none, no model number" and its states with date, "unknown" model and checksums', () => {
    const out = overviewSection(base()).html;
    expect(out).toContain('<h3 class="chip-name">attiny85, no serial or model number</h3>');
    expect(out).toContain('<span class="fact-value">attiny85</span>');
    expect(out).toContain('none, no model number');
    expect(out).not.toContain('grouped by model');
    expect(out).toContain('2 states');
    const rows = [...doc(out).querySelectorAll('table.states tbody tr')];
    expect(rows).toHaveLength(2);
    for (const r of rows) {
      expect(r.querySelector('[data-label="date"]')!.textContent).toMatch(/2026-12-0[46]/);
      expect(r.querySelector('[data-label="model"]')!.textContent!.trim()).toBe('unknown');
      expect(r.querySelector('[data-label="content"]')!.textContent).toMatch(/[0-9a-f]{4}/);
    }
  });

  it('offers no name field, and says the backups have neither serial nor model number and are told apart by date and checksums', () => {
    const out = overviewSection(base()).html;
    expect(out).not.toContain('name="chip-name"');
    const d = doc(out);
    const help = [...d.querySelectorAll('p')].find((p) => p.textContent!.includes('neither a serial number nor a model number'))!;
    expect(help.textContent).toMatch(/may come from several lights/);
    expect(help.textContent).toMatch(/told apart by date and checksums/);
    expect(help.closest('.explain')).not.toBeNull();
    expect(out).toContain('delete these backups');
    expect(out).toContain('data-action="state-download"');
  });

  it('the delete confirmation names the group without a model number', () => {
    const out = overviewSection(base({ pendingDelete: { kind: 'chip', chipId: U85 } })).html;
    expect(out).toContain('Delete all 2 stored backups of attiny85, no serial or model number from this browser?');
    expect(out).not.toContain('model ?');
  });
});

describe('overview: restore from the unidentified group (3.3)', () => {
  const info = { suggestedName: '0111 hank-emisar-d4', canRestore: true, current: 'x', alsoRestore: U85 };

  it('is enabled under the same condition as the connected entry, and asks', () => {
    const on = overviewSection(base({ chips: [model0111, group], connected: M0111, connectedInfo: info })).html;
    expect(on.match(/data-action="state-restore" data-content="c\d" data-chip="attiny85:unidentified"\s*>/g)).toHaveLength(2);
    expect(on).toContain('An attiny85 light is connected.');
    expect(on).toContain('cannot tell which light a backup was taken from');
    expect(on).not.toContain('this backup</span>'); // the session backup is not in this group
    const off = overviewSection(base({ chips: [model0111, group], connected: M0111, connectedInfo: { ...info, canRestore: false } })).html;
    expect(off.match(/data-action="state-restore" data-content="c\d" data-chip="attiny85:unidentified" disabled/g)).toHaveLength(2);
    expect(off).toContain('available once the backup of this session has been read');
  });

  it('is absent while a light of another MCU is connected', () => {
    const out = overviewSection(base({ connected: 'attiny1634:model-0273', connectedInfo: { ...info, alsoRestore: 'attiny1634:unidentified' } })).html;
    expect(out).not.toContain('state-restore');
    expect(out).not.toContain('is connected.');
  });

  it('a click reaches the workflow with the group\'s key: it asks, then writes the custom state', async () => {
    const lib = new MemoryLibrary();
    const store = new LibraryStore(lib);
    // the custom build, kept earlier in the unidentified group
    const first = new Workflow({ programmer: async () => new FakeProgrammer({ mcu: 'attiny85', flash: CUSTOM() }), loadHex: async (e) => hexOf(e), autoBackup: true, library: Promise.resolve(store) });
    first.setManifest(manifest);
    await first.connect();
    const [custom] = await lib.states(U85);

    // the light now carries a catalog hex (model 0111)
    const fake = new FakeProgrammer({ mcu: 'attiny85', flash: firmware('0111.2025-01-01') });
    const wf = new Workflow({ programmer: async () => fake, loadHex: async (e) => hexOf(e), autoBackup: true, library: Promise.resolve(store) });
    wf.setManifest(manifest);
    const wizard = new WizardView(document.createElement('div'), wf, { serialSupported: true, usbSupported: true, onError: (m) => { throw new Error(m); } });
    const calls: [string, string][] = [];
    const overview = new OverviewModel(store);
    const root = document.createElement('div');
    document.body.append(root);
    new OverviewView(root, overview, { onRestore: (contentId, chipId) => { calls.push([contentId, chipId]); return wizard.restoreState(contentId, chipId); } });
    wf.subscribe((s) => {
      if (!s.device) return overview.setConnected(null);
      const connected = s.recovery?.chipId ?? chipIdOf(s.device, s.backup);
      overview.setConnected(connected, {
        alsoRestore: wf.restorableChipIds().find((k) => k !== connected) ?? null,
        suggestedName: null, canRestore: !wf.busy() && ['ready', 'failed', 'verified'].includes(s.phase.name), current: s.library?.current ?? null,
      });
    });
    await wf.connect();
    await overview.load();
    await overview.expand(U85);
    expect(overview.state.connected).toBe(M0111);
    expect(overview.state.connectedInfo?.alsoRestore).toBe(U85);

    const btn = root.querySelector<HTMLButtonElement>(`button[data-action="state-restore"][data-chip="${U85}"][data-content="${custom.contentId}"]`)!;
    expect(btn).not.toBeNull();
    expect(btn.disabled).toBe(false);
    btn.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(calls).toEqual([[custom.contentId, U85]]);
    expect(wf.state.restorePending).toMatchObject({ unknownOrigin: true });
    await wf.confirmRestore();
    expect(wf.state.phase).toMatchObject({ name: 'verified', target: { kind: 'restore' } });
    expect(fake.flashImage()).toEqual(CUSTOM());
    root.remove();
  });
});
