import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zipSync, strToU8 } from 'fflate';
import { ingestZip } from '../scripts/ingest-lib';
import { addLayouts, sameImage, type BuildResult, type ExtractOutput, type LayoutBuilder } from '../scripts/layout-build';
import type { EepromLayout, ReleaseManifest } from '../src/lib/manifest';
import { fixture } from './helpers';

const TAG = 'r2026-10-26';
const ROOT = `anduril.${TAG}/`;
const HEX = ['fireflies-lume10', 'thefreeman-avr32dd20-devkit', 'sofirn-sp10-pro'];
const hexOf = (n: string) => fixture(TAG, `anduril.${TAG}.${n}.hex`);

function releaseZip() {
  const files: Record<string, Uint8Array> = {
    [`${ROOT}MODELS`]: strToU8(fixture(TAG, 'MODELS')),
    [`${ROOT}LICENSE`]: strToU8('GPL\n'),
  };
  for (const n of HEX) files[`${ROOT}hex/anduril.${TAG}.${n}.hex`] = strToU8(hexOf(n));
  return zipSync(files);
}

const LAYOUT: ExtractOutput = {
  layout: {
    eepStart: 0, marker: 0xa5, size: 3,
    fields: [{ name: 'ramp_style', offset: 0, type: 'u8', count: 1 }, { name: 'channel_modes_enabled', offset: 1, type: 'u16', count: 1 }],
    defaults: '000100',
    facts: {
      rampSize: 150,
      channelModes: [{ name: 'CM_CH1', value: 0 }, { name: 'CM_CH2', value: 1 }],
      strobeModes: [{ name: 'party_strobe_e', value: 0 }, { name: 'lightning_storm_e', value: 1 }],
    },
  },
};

/** A different image: flip the first data byte of the first record. */
function altered(hex: string): string {
  const lines = hex.split(/\r?\n/);
  const i = lines.findIndex((l) => l.startsWith(':') && l.slice(7, 9) === '00' && l.length > 13);
  const b = lines[i];
  const byte = (parseInt(b.slice(9, 11), 16) ^ 0xff).toString(16).toUpperCase().padStart(2, '0');
  const body = b.slice(1, 9) + byte + b.slice(11, -2);
  let sum = 0;
  for (let k = 0; k < body.length; k += 2) sum += parseInt(body.slice(k, k + 2), 16);
  lines[i] = `:${body}${((-sum) & 0xff).toString(16).toUpperCase().padStart(2, '0')}`;
  return lines.join('\n');
}

class StubBuilder implements LayoutBuilder {
  calls: { commit: string; names: string[] }[] = [];
  constructor(private readonly results: Record<string, BuildResult>, private readonly error?: Error) {}
  async build(commit: string, names: string[]) {
    this.calls.push({ commit, names });
    if (this.error) throw this.error;
    return new Map(Object.entries(this.results));
  }
}

let out: string;
let rel: string;
beforeEach(async () => {
  out = mkdtempSync(join(tmpdir(), 'layouts-'));
  await ingestZip(releaseZip(), { tag: TAG, zipName: `anduril.${TAG}.zip`, outDir: out });
  rel = join(out, 'releases', TAG);
});
afterEach(() => rmSync(out, { recursive: true, force: true }));
const manifest = () => JSON.parse(readFileSync(join(rel, 'manifest.json'), 'utf8')) as ReleaseManifest;
const entry = (name: string) => manifest().entries.find((e) => e.name === name)!;

describe('sameImage', () => {
  it('compares parsed images', () => {
    expect(sameImage(hexOf('fireflies-lume10'), hexOf('fireflies-lume10'))).toBe(true);
    expect(sameImage(hexOf('fireflies-lume10'), altered(hexOf('fireflies-lume10')))).toBe(false);
  });
});

describe('addLayouts', () => {
  it('gives identical builds a layout and reports the others', async () => {
    const before = manifest();
    const builder = new StubBuilder({
      'fireflies-lume10': { status: 'ok', hex: hexOf('fireflies-lume10'), extract: LAYOUT },
      'thefreeman-avr32dd20-devkit': { status: 'ok', hex: altered(hexOf('thefreeman-avr32dd20-devkit')), extract: LAYOUT },
      'sofirn-sp10-pro': { status: 'fail', error: 'avr-gcc: error: x' },
    });
    const s = await addLayouts(rel, builder);

    expect(builder.calls).toEqual([{ commit: TAG, names: HEX.slice().sort((a, b) => before.entries.findIndex((e) => e.name === a) - before.entries.findIndex((e) => e.name === b)) }]);
    expect(s.withLayout).toEqual(['fireflies-lume10']);
    expect(entry('fireflies-lume10').layout).toBe('layouts/fireflies-lume10.json');
    const l = JSON.parse(readFileSync(join(rel, 'layouts', 'fireflies-lume10.json'), 'utf8')) as EepromLayout;
    expect(l).toMatchObject({ schema: 2, eepStart: 0, marker: 0xa5, size: 3, defaults: '000100', build: { commit: TAG } });
    expect(l.facts).toEqual('layout' in LAYOUT && LAYOUT.layout.facts);
    expect(entry('thefreeman-avr32dd20-devkit').layoutNote).toBe('no layout: build differs from the published hex');
    expect(entry('sofirn-sp10-pro').layoutNote).toMatch(/^no layout: build failed \(avr-gcc: error: x\)$/);
    expect(existsSync(join(rel, 'layouts', 'sofirn-sp10-pro.json'))).toBe(false);

    // nothing else changes
    const after = manifest();
    for (const e of after.entries) {
      const { layout: _l, layoutNote: _n, ...rest } = e;
      expect(rest).toEqual(before.entries.find((b) => b.name === e.name));
    }
    for (const n of HEX) expect(readFileSync(join(rel, 'hex', `anduril.${TAG}.${n}.hex`), 'utf8')).toBe(hexOf(n));
  });

  it('passes on the extractor reason and refuses layouts larger than the EEPROM', async () => {
    const big: ExtractOutput = { layout: { ...('layout' in LAYOUT ? LAYOUT.layout : ({} as never)), size: 300 } };
    await addLayouts(rel, new StubBuilder({
      'fireflies-lume10': { status: 'ok', hex: hexOf('fireflies-lume10'), extract: { noLayout: 'wear-levelling build (eeprom_wl present)' } },
      'sofirn-sp10-pro': { status: 'ok', hex: hexOf('sofirn-sp10-pro'), extract: big },
    }));
    expect(entry('fireflies-lume10').layoutNote).toBe('no layout: wear-levelling build (eeprom_wl present)');
    expect(entry('sofirn-sp10-pro').layoutNote).toMatch(/larger than the attiny1616 EEPROM \(256 bytes\)/);
    expect(entry('thefreeman-avr32dd20-devkit').layoutNote).toMatch(/not built/);
  });

  it('turns missing build facts into a layout note', async () => {
    const s = await addLayouts(rel, new StubBuilder({
      'fireflies-lume10': { status: 'ok', hex: hexOf('fireflies-lume10'), extract: { noLayout: 'build fact strobeModes not found, needed by field strobe_type' } },
    }));
    expect(s.withLayout).toEqual([]);
    expect(entry('fireflies-lume10').layoutNote).toBe('no layout: build fact strobeModes not found, needed by field strobe_type');
    expect(existsSync(join(rel, 'layouts', 'fireflies-lume10.json'))).toBe(false);
  });

  it('does not fail when the builder fails', async () => {
    const s = await addLayouts(rel, new StubBuilder({}, new Error('docker: command not found')));
    expect(s.withLayout).toEqual([]);
    expect(entry('fireflies-lume10').layoutNote).toBe('no layout: build failed (layout step failed: docker: command not found)');
  });

  it('replaces layouts on a rerun', async () => {
    await addLayouts(rel, new StubBuilder({ 'fireflies-lume10': { status: 'ok', hex: hexOf('fireflies-lume10'), extract: LAYOUT } }));
    await addLayouts(rel, new StubBuilder({}));
    expect(entry('fireflies-lume10').layout).toBeUndefined();
    expect(existsSync(join(rel, 'layouts'))).toBe(false);
  });
});
