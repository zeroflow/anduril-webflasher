import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CatalogSource } from '../src/lib/build-match';
import { FavouritesHub, MemoryFavouritesStore } from '../src/lib/favourites';
import type { EepromLayout, ReleaseIndex, ReleaseManifest } from '../src/lib/manifest';
import { FavouritesModel, newestCombined } from '../src/ui/favourites-model';
import { favouritesSection } from '../src/ui/favourites-view';
import { settingsTable } from '../src/ui/settings-view';
import { defaultsOf, valuesOf } from '../src/lib/settings';
import { JSDOM } from 'jsdom';

const PUBLIC = join(import.meta.dirname, '..', 'public');
const json = <T>(p: string) => JSON.parse(readFileSync(join(PUBLIC, p), 'utf8')) as T;
const INDEX = json<ReleaseIndex>('releases.json');
/**
 * The release the page takes the combined layout from: the newest one that has it. Not simply
 * releases[0], since a release may be ingested without layouts (the layout step is fail-soft).
 */
const COMBINED_TAG = INDEX.releases.find((r) => json<ReleaseManifest>(r.manifest).settingsCombined)!.tag;

/** The ingested catalog, optionally without `settingsCombined` in every manifest. */
function catalog(opts: { withoutCombined?: boolean } = {}): CatalogSource & { loaded: string[] } {
  const loaded: string[] = [];
  return {
    loaded,
    index: async () => INDEX,
    layoutIndex: async () => ({ schema: 1, releases: [] }),
    manifest: async (path) => {
      const m = json<ReleaseManifest>(path);
      if (opts.withoutCombined) delete m.settingsCombined;
      return m;
    },
    hexImage: async () => new Uint8Array(),
    layout: async (m, path) => { loaded.push(`${m.tag}/${path}`); return json<EepromLayout>(`releases/${m.tag}/${path}`); },
  };
}

const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

async function setup(opts: { withoutCombined?: boolean } = {}) {
  const store = new MemoryFavouritesStore();
  const hub = new FavouritesHub(store);
  await hub.ready();
  const m = new FavouritesModel(hub);
  await m.loadCombined(catalog(opts));
  const html = () => favouritesSection(m.state, m).html;
  /** Field index and element of a setting in the combined layout. */
  const at = (name: string) => {
    const l = (m.state.combined as { layout: EepromLayout }).layout;
    return l.fields.findIndex((f) => f.name === name);
  };
  return { store, hub, m, html, at };
}

describe('favourites section (4.1)', () => {
  it('shows an empty state with "edit" and no "remove all"', async () => {
    const { html } = await setup();
    expect(html()).not.toContain('Settings you want on every light');
    expect(html()).toMatch(/<p class="muted" id="favourites-empty">No favourite settings yet/);
    expect(html()).toContain('id="favourites-empty"');
    expect(html()).toMatch(/data-action="fav-edit"(?![^>]*disabled)/);
    expect(html()).not.toContain('fav-remove-all');
    expect(html()).not.toMatch(/write-settings|review-settings/);
  });

  it('lists stored favourites by label and value text', async () => {
    const { hub, html } = await setup();
    await hub.save([
      { field: 'autolock_time', element: null, value: { n: 10 } },
      { field: 'strobe_type', element: null, value: { key: 'lightning_storm' } },
      { field: 'ramp_ceils', element: 0, value: { level: 120, of: 150 } },
    ], 'r2026-10-26');
    const t = text(html());
    expect(t).toContain('Auto lock 10 min');
    expect(t).toContain('Strobe mode lightning storm');
    expect(t).toContain('Ceiling, smooth ramp level 120 of 150');
  });

  it('removes all only after confirmation', async () => {
    const { hub, m, html } = await setup();
    await hub.save([{ field: 'autolock_time', element: null, value: { n: 10 } }], null);
    m.askRemoveAll();
    expect(html()).toContain('fav-remove-confirm');
    m.cancelRemoveAll();
    expect(hub.items).toHaveLength(1);
    m.askRemoveAll();
    await m.removeAll();
    expect(hub.items).toEqual([]);
    expect(html()).toContain('id="favourites-empty"');
  });

  it('reports storage that cannot be read', async () => {
    const hub = new FavouritesHub(Promise.reject(new Error('IndexedDB blocked')));
    await hub.ready();
    const m = new FavouritesModel(hub);
    expect(text(favouritesSection(m.state, m).html)).toContain('could not be read (IndexedDB blocked)');
  });
});

describe('favourites editor (4.2)', () => {
  it('uses the newest release’s combined layout', async () => {
    const { m } = await setup();
    expect(m.state.combined).toMatchObject({ kind: 'ready', release: COMBINED_TAG, layout: { combined: true } });
  });

  it('marks auto lock at 10 min, saves, and lists "Auto lock 10 min"', async () => {
    const { m, store, html, at } = await setup();
    m.edit();
    const fi = at('autolock_time');
    // unmarked: disabled with the combined default, "off" (setting-segments: segments, not a typed 0)
    expect(html()).toMatch(new RegExp(`id="setting-${fi}-0-seg-0"[^>]*checked disabled`));
    expect(html()).toMatch(new RegExp(`id="setting-${fi}-0-seg-number"[^>]*disabled`));
    m.mark(fi, 0, true);
    expect(html()).not.toMatch(new RegExp(`id="setting-${fi}-0-seg-[^"]*"[^>]*disabled`));
    // choosing the number segment sets the lowest number, then the field is typed into
    m.editControl(fi, 0, { set: 1 });
    expect(html()).toMatch(new RegExp(`id="setting-${fi}-0" [^>]*value="1"`));
    m.editText(fi, 0, '10');
    await m.save();
    expect(m.state.editing).toBeNull();
    expect(text(html())).toContain('Auto lock 10 min');
    expect(await store.load()).toMatchObject({ release: COMBINED_TAG, items: [{ field: 'autolock_time', element: null, value: { n: 10 } }] });
  });

  it('dims from the editor’s own values, and keeps unmarked segments off (setting-segments 5.2)', async () => {
    const { m, html, at } = await setup();
    m.edit();
    const row = (name: string) => {
      const d = new JSDOM(`<table>${html().slice(html().indexOf('<table'))}`).window.document;
      return d.querySelector(`.setting-label[title="${name}"]`)!.closest('tr')!;
    };
    const mm = at('manual_memory');
    // the combined default: manual memory off, so the timer is dimmed
    expect(m.editor()!.current[mm][0]).toBe(0);
    expect(row('manual_memory_timer').classList.contains('inert-setting')).toBe(true);
    // unmarked segments are disabled like the select was
    expect([...row('manual_memory').querySelectorAll('input[type="radio"]')].every((r) => (r as HTMLInputElement).disabled)).toBe(true);
    m.mark(mm, 0, true);
    m.editControl(mm, 0, { set: 50 });
    expect(row('manual_memory_timer').classList.contains('inert-setting')).toBe(false);
    expect(row('manual_memory').classList.contains('unmarked')).toBe(false);
  });

  it('ignores typing into an unmarked setting, and unmarking resets it', async () => {
    const { m, at } = await setup();
    m.edit();
    const fi = at('autolock_time');
    m.editText(fi, 0, '42');
    expect(m.editor()!.inputs[fi][0]).not.toBe('42');
    m.mark(fi, 0, true);
    m.editText(fi, 0, '42');
    m.mark(fi, 0, false);
    expect(m.editor()!.inputs[fi][0]).toBe(String(m.editor()!.current[fi][0]));
  });

  it('cancel leaves the store unchanged', async () => {
    const { m, hub, store, at } = await setup();
    await hub.save([{ field: 'autolock_time', element: null, value: { n: 5 } }], null);
    const before = await store.load();
    m.edit();
    m.editText(at('autolock_time'), 0, '30');
    m.mark(at('ramp_style'), 0, true);
    m.cancel();
    expect(await store.load()).toEqual(before);
    expect(m.state.editing).toBeNull();
  });

  it('opens with stored favourites marked, by meaning', async () => {
    const { m, hub, at } = await setup();
    await hub.save([{ field: 'strobe_type', element: null, value: { key: 'lightning_storm' } }], null);
    m.edit();
    const ed = m.editor()!;
    const fi = at('strobe_type');
    expect(ed.mode).toMatchObject({ kind: 'favourites' });
    expect((ed.mode as { marked: ReadonlySet<string> }).marked.has(`${fi}:0`)).toBe(true);
    const lightning = ed.layout.facts!.strobeModes!.find((s) => s.name === 'lightning_storm_e')!.value;
    expect(ed.inputs[fi][0]).toBe(String(lightning));
  });

  it('hides calibration, offers options of some builds without a build count, and offers no write', async () => {
    const { m, html } = await setup();
    m.edit();
    const h = html();
    expect(h).not.toContain('voltage_correction');
    expect(h).not.toContain('therm_cal_offset');
    expect(h).not.toContain('jump_start_level');
    expect(h).not.toContain('aw2016_level');
    expect(h).not.toContain('channel_modes_enabled');
    // options of only some builds are offered, without "(on N of M builds)" (quiet-explanations 8.3)
    expect(h).toContain('>police colour strobe</');
    expect(h).toMatch(/<span class="setting-label"[^>]*>Tint ramp<\/span>/);
    expect(h).not.toMatch(/ of \d+ builds/);
    expect(h).toContain('data-action="fav-save"');
    expect(h).not.toMatch(/write-settings|review-settings/);
  });

  it('keeps favourites the editor cannot show (a rotation marked on a light)', async () => {
    const { m, hub, at } = await setup();
    const rotation = { field: 'channel_modes_enabled', element: null, value: { modes: ['cm_ch1', 'cm_blend'] } };
    await hub.save([rotation], null);
    m.edit();
    expect(m.state.editing!.hidden).toEqual([rotation]);
    m.mark(at('autolock_time'), 0, true);
    await m.save();
    expect(hub.items).toEqual([rotation, expect.objectContaining({ field: 'autolock_time' })]);
  });
});

describe('favourite marks of the aux LEDs (aux-led-editor 2.6)', () => {
  const AUX = ['auxrgb_off_mode', 'auxrgb_lockout_mode', 'aux1_mode'];
  /** Elements of the aux blocks that carry a mark, by Anduril name, as often as they do. */
  const marksIn = (html: string, layout: EepromLayout, attr: 'data-mark' | 'data-fav') => {
    const d = new JSDOM(html).window.document;
    return [...d.querySelectorAll(`.aux [${attr}]`)].map((x) => layout.fields[Number(x.getAttribute(attr)!.split(':')[0])].name).sort();
  };

  it('has one mark per aux element in the favourites editor, and unmarked radios are off', async () => {
    const { m, html, at } = await setup();
    m.edit();
    const layout = m.editor()!.layout;
    expect(marksIn(html(), layout, 'data-mark')).toEqual([...AUX].sort());
    const d = new JSDOM(html()).window.document;
    // aux1_mode is one byte for both blocks: its mark sits at the heading
    expect(d.querySelector('#aux-aux1 .aux-head [data-mark]')).not.toBeNull();
    expect(d.querySelector('#aux-aux-rgb .aux-label [data-mark]')).not.toBeNull();
    const radios = [...d.querySelectorAll<HTMLInputElement>('.aux input[type="radio"]')];
    expect(radios.length).toBeGreaterThan(0);
    expect(radios.every((x) => x.disabled)).toBe(true);
    m.mark(at('auxrgb_off_mode'), 0, true);
    const after = [...new JSDOM(html()).window.document.querySelectorAll<HTMLInputElement>('.aux input[type="radio"]')];
    const fi = at('auxrgb_off_mode');
    expect(after.filter((x) => !x.disabled).every((x) => x.dataset.field === String(fi))).toBe(true);
    expect(after.some((x) => !x.disabled)).toBe(true);
  });

  it('has one mark per aux element in the light editor', () => {
    const layout = json<EepromLayout>(`releases/${COMBINED_TAG}/settings-combined.json`);
    const current = valuesOf(layout, defaultsOf(layout));
    const out = settingsTable({ layout, current, inputs: current.map((f) => f.map(String)), mode: { kind: 'light', favourites: [] } }).html;
    expect(marksIn(out, layout, 'data-fav')).toEqual([...AUX].sort());
  });
});

describe('without a combined layout (4.3)', () => {
  it('says favourites cannot be edited yet', async () => {
    const { m, html } = await setup({ withoutCombined: true });
    expect(m.state.combined).toEqual({ kind: 'none' });
    // quiet-explanations 6.2: the intro is the heading's [?] in index.html; this line stays visible
    expect(html()).not.toContain('Settings you want on every light');
    expect(html()).toContain('id="favourites-cannot-edit"');
    expect(html()).toMatch(/data-action="fav-edit"[^>]*disabled/);
    expect(() => m.edit()).toThrow(/cannot be edited yet/);
  });

  it('loads only the combined layout of the newest release that has one', async () => {
    const src = catalog();
    const c = await newestCombined(src);
    expect(c?.release).toBe(COMBINED_TAG);
    expect(src.loaded).toEqual([`${COMBINED_TAG}/settings-combined.json`]);
  });
});
