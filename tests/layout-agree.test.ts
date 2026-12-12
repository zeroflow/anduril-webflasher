import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { layoutsAgree } from '../src/lib/layout-agree';
import type { EepromLayout } from '../src/lib/manifest';

const layout = (rel: string, name: string) =>
  JSON.parse(readFileSync(join(__dirname, '..', 'public', 'releases', rel, 'layouts', `${name}.json`), 'utf8')) as EepromLayout;

// The cross-release case uses the Emisar D4v2 (0113), whose layout is an identical build in both
// releases (0461 of r2026-09-12 is a defaults match only, add-defaults-match).
const D4V2_OLD = layout('r2026-09-12', 'hank-emisar-d4v2');
const D4V2_NEW = layout('r2026-10-26', 'hank-emisar-d4v2');
const LUME_0461 = layout('r2026-10-26', 'fireflies-lume-x1-attiny1616');
const LUME_0281 = layout('r2026-10-26', 'hank-lume-x1');
const D4S_0131 = layout('r2026-10-26', 'hank-emisar-d4s');

describe('layoutsAgree (add-embeddable-widget 1.3)', () => {
  it('agrees for the same build in two releases, whatever the defaults', () => {
    expect(layoutsAgree(D4V2_OLD, D4V2_NEW)).toBeNull();
    expect(layoutsAgree(D4V2_NEW, { ...D4V2_NEW, defaults: '00'.repeat(D4V2_NEW.size), build: { commit: 'x', toolchain: 'y' } })).toBeNull();
  });

  it('agrees for two models whose layouts and facts are equal (0461 and 0281)', () => {
    expect(layoutsAgree(LUME_0461, LUME_0281)).toBeNull();
  });

  it('names the size when the struct differs (0461 against 0131)', () => {
    expect(layoutsAgree(LUME_0461, D4S_0131)).toEqual({ what: 'settings size', image: '65', light: '27' });
  });

  it('names the first differing field', () => {
    const fields = LUME_0461.fields.map((f, i) => (i === 3 ? { ...f, offset: f.offset + 1 } : f));
    const d = layoutsAgree(LUME_0461, { ...LUME_0461, fields });
    expect(d?.what).toBe(`field ${LUME_0461.fields[3].name}`);
    const renamed = LUME_0461.fields.map((f, i) => (i === 0 ? { ...f, name: 'other' } : f));
    expect(layoutsAgree(LUME_0461, { ...LUME_0461, fields: renamed })?.what).toBe(`field ${LUME_0461.fields[0].name}`);
    expect(layoutsAgree(LUME_0461, { ...LUME_0461, fields: LUME_0461.fields.slice(0, -1) })?.what)
      .toBe(`field ${LUME_0461.fields.at(-1)!.name}`);
    expect(layoutsAgree(LUME_0461, { ...LUME_0461, eepStart: 1 })?.what).toBe('EEPROM start');
  });

  it('refuses a layout without build facts on either side (review 6.5)', () => {
    const bare = { ...LUME_0461, facts: undefined };
    expect(layoutsAgree(bare, LUME_0461)).toMatchObject({ what: 'build facts', image: '(not listed)', light: 'listed' });
    expect(layoutsAgree(LUME_0461, bare)).toMatchObject({ what: 'build facts', light: '(not listed)' });
    expect(layoutsAgree(bare, bare)?.what).toBe('build facts');
  });

  it('names the channel modes when only the facts differ', () => {
    const facts = { ...LUME_0461.facts!, channelModes: LUME_0461.facts!.channelModes!.slice(0, -1) };
    const d = layoutsAgree(LUME_0461, { ...LUME_0461, facts });
    expect(d).toMatchObject({ what: 'channel modes' });
    expect(d!.image).toContain('CM_AUXWHT=8');
    expect(d!.light).not.toContain('CM_AUXWHT');
    expect(layoutsAgree(LUME_0461, { ...LUME_0461, facts: { ...LUME_0461.facts!, rampSize: 100 } })?.what).toBe('ramp size');
  });

  it('ignores the combined-layout build counts', () => {
    const facts = { ...LUME_0461.facts!, channelModes: LUME_0461.facts!.channelModes!.map((c) => ({ ...c, builds: 3 })) };
    expect(layoutsAgree(LUME_0461, { ...LUME_0461, facts })).toBeNull();
  });
});
