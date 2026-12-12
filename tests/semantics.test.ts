import { describe, expect, it } from 'vitest';
import { ingestedLayouts } from './helpers';
import { factKey, factLabel, factOptions, fieldsWithoutMeaning, isPortable, meaningOf, SEMANTICS } from '../src/lib/semantics';

describe('fact keys and labels', () => {
  it('drops the _e suffix and lower-cases', () => {
    expect(factKey('lightning_storm_e')).toBe('lightning_storm');
    expect(factKey('CM_BLEND')).toBe('cm_blend');
    expect(factKey('aux_rgb_red_e')).toBe('aux_rgb_red');
  });
  it('derives labels, with overrides', () => {
    expect(factLabel('lightning_storm')).toBe('lightning storm');
    expect(factLabel('cm_blend')).toBe('blend');
    expect(factLabel('aux_rgb_red')).toBe('red');
    expect(factLabel('aux_off')).toBe('off');
    expect(factLabel('aux_blinking_2')).toBe('blinking 2');
    expect(factLabel('cm_ch1')).toBe('channel 1');
    expect(factLabel('police_color_strobe')).toBe('police colour strobe');
  });
  it('labels an unknown future name sensibly', () => {
    expect(factLabel(factKey('sunset_dimmer_mode_e'))).toBe('sunset dimmer mode');
    expect(factLabel(factKey('CM_UV'))).toBe('uv');
    expect(factLabel(factKey('CM_AUXORG'))).toBe('aux org');
    expect(factLabel(factKey('aux_rgb_orange_e'))).toBe('orange');
  });
  it('turns a fact list into options and is undefined without it', () => {
    const facts = { rampSize: 150, strobeModes: [{ name: 'party_strobe_e', value: 0 }, { name: 'lightning_storm_e', value: 1 }] };
    expect(factOptions(facts, 'strobeModes')).toEqual([
      { value: 0, key: 'party_strobe', label: 'party strobe' },
      { value: 1, key: 'lightning_storm', label: 'lightning storm' },
    ]);
    expect(factOptions(facts, 'channelModes')).toBeUndefined();
    expect(factOptions(undefined, 'strobeModes')).toBeUndefined();
  });
});

describe('semantics coverage (design D6)', () => {
  const layouts = ingestedLayouts();
  const missing = (extra: { entry: string; fields: { name: string }[] }[] = []) =>
    fieldsWithoutMeaning([...layouts.map((l) => ({ entry: l.entry, fields: l.layout.fields })), ...extra]);
  const report = (m: Map<string, string[]>) => [...m].map(([f, e]) => `${f} (e.g. ${e[0]})`).join(', ');

  it('reads the ingested layouts', () => {
    expect(layouts.length).toBeGreaterThan(100);
  });
  it('has a meaning for every field name of every ingested layout', () => {
    const m = missing();
    expect(m.size, `fields without meaning in src/lib/semantics.ts: ${report(m)}`).toBe(0);
  });
  it('fails on a field without meaning, naming the field and an entry', () => {
    const m = missing([{ entry: 'r2099-01-01/fake-light', fields: [{ name: 'ramp_style' }, { name: 'fancy_new_setting' }] }]);
    expect([...m.keys()]).toEqual(['fancy_new_setting']);
    expect(report(m)).toBe('fancy_new_setting (e.g. r2099-01-01/fake-light)');
  });
  it('does not treat object prototype names as meanings', () => {
    expect(meaningOf('constructor')).toBeUndefined();
    expect(meaningOf('toString')).toBeUndefined();
  });
});

describe('portable settings (add-favourite-settings 2.1)', () => {
  it('lists exactly the calibration settings and raw kinds as non-portable', () => {
    const elements = Object.entries(SEMANTICS).flatMap(([name, m]) => Array.from({ length: Math.max(1, m.elements?.length ?? 0) }, (_, i) => ({ name, i })));
    const non = elements.filter((e) => !isPortable(e.name, e.i)).map((e) => e.name);
    expect(new Set(non)).toEqual(new Set([
      'therm_cal_offset', 'voltage_correction', 'jump_start_level',
      'aw2016_level_lo', 'aw2016_level_hi', 'aw2016_level_on', 'aw2016_level_povd',
      'rgb_led_off_mode', 'rgb_led_lockout_mode', 'indicator_led_mode',
    ]));
    const raw = Object.entries(SEMANTICS).filter(([, m]) => m.kind.kind === 'raw').map(([n]) => n);
    expect(raw.every((n) => !isPortable(n))).toBe(true);
  });

  it('treats fields without a meaning as non-portable', () => {
    expect(isPortable('fancy_new_setting')).toBe(false);
    expect(isPortable('autolock_time')).toBe(true);
  });
});

describe('segments and dependencies (setting-segments 4.1, 5.1)', () => {
  const elementKinds = Object.entries(SEMANTICS).flatMap(([name, m]) => [
    { name, kind: m.kind },
    ...(m.elements ?? []).flatMap((e, i) => (e.kind ? [{ name: `${name}[${i}]`, kind: e.kind }] : [])),
  ]);

  it('lets only the smooth ramp speed opt out of special segments', () => {
    const out = elementKinds.filter((e) => (e.kind.kind === 'number' || e.kind.kind === 'level') && e.kind.segments === false).map((e) => e.name);
    expect(out).toEqual(['ramp_stepss[0]']);
  });

  it('names a field of SEMANTICS in every inactiveWhen, with values that field can hold', () => {
    const deps = Object.entries(SEMANTICS).filter(([, m]) => m.inactiveWhen);
    expect(deps.map(([n]) => n).sort()).toEqual([
      'aux_high_ramp_level', 'aux_low_ramp_level', 'button_led_high_ramp_level', 'button_led_low_ramp_level', 'manual_memory_timer',
    ]);
    for (const [name, m] of deps) {
      const other = SEMANTICS[m.inactiveWhen!.field];
      expect(other, name).toBeDefined();
      const k = other.kind;
      const holds = (v: number) => (k.kind === 'choice' ? k.options.some((o) => o.value === v) : (k.kind === 'level' || k.kind === 'number') && k.specials?.[v] !== undefined);
      for (const v of m.inactiveWhen!.values) expect(holds(v), `${name}: ${v}`).toBe(true);
    }
  });
});
