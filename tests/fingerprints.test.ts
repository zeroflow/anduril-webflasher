import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import {
  hexEntryName, modelTable, parseAnyModels, readFingerprints, releaseFingerprints, writeFingerprints,
} from '../scripts/fingerprints-lib';
import { parseIntelHex, toIntelHex } from '../src/lib/ihex';
import type { FingerprintIndex } from '../src/lib/fingerprints';
import { fixture } from './helpers';

const TAG = 'r2026-10-26';
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

/** Two records with a gap: 0x00..0x03 and 0x10..0x11; the image is 0x12 long with 0xFF between. */
const GAPPED = [':0400000001020304F2', ':02001000AABB89', ':00000001FF'].join('\n');
const GAPPED_IMAGE = Uint8Array.from([1, 2, 3, 4, ...Array(12).fill(0xff), 0xaa, 0xbb]);

describe('releaseFingerprints (6.1)', () => {
  it('fingerprints each hex as the image from 0 with gaps 0xFF', async () => {
    const zip = zipSync({
      [`anduril.${TAG}/MODELS`]: strToU8(fixture(TAG, 'MODELS')),
      [`anduril.${TAG}/hex/anduril.${TAG}.fireflies-lume10.hex`]: strToU8(fixture(TAG, `anduril.${TAG}.fireflies-lume10.hex`)),
      [`anduril.${TAG}/hex/anduril.${TAG}.sofirn-sp10-pro.hex`]: strToU8(GAPPED),
    });
    const { release, problems } = await releaseFingerprints(zip, TAG);
    expect(problems).toEqual([]);
    expect(release.tag).toBe(TAG);
    expect(release.releaseDate).toBe('2026-10-26');

    const lumeImage = parseIntelHex(fixture(TAG, `anduril.${TAG}.fireflies-lume10.hex`)).data;
    expect(release.hex.find((h) => h.name === 'fireflies-lume10')).toEqual({
      name: 'fireflies-lume10', modelNumber: '0453', mcu: 'avr32dd20', version: '0453.2026-10-26',
      length: lumeImage.length, sha256: sha(lumeImage),
    });
    expect(release.hex.find((h) => h.name === 'sofirn-sp10-pro')).toEqual({
      name: 'sofirn-sp10-pro', modelNumber: '0631', mcu: 'attiny1616', version: null,
      length: 0x12, sha256: sha(GAPPED_IMAGE),
    });
  });

  it('pads an image that starts above 0 with 0xFF from address 0', async () => {
    const zip = zipSync({ [`x/hex/anduril.${TAG}.a.hex`]: strToU8(toIntelHex(Uint8Array.from([7, 8]), 4)) });
    const { release } = await releaseFingerprints(zip, TAG);
    expect(release.hex[0]).toMatchObject({ length: 6, sha256: sha(Uint8Array.from([0xff, 0xff, 0xff, 0xff, 7, 8])) });
  });

  it('reads legacy version strings of models in the release MODELS, and fills older releases from other MODELS', async () => {
    // r2021 form: `model<TAB>name` without MCU; legacy `<YYYYMMDD><model>` version string
    const legacy = new Uint8Array(64).fill(0);
    legacy.set(strToU8('202112130113'), 8);
    const zip = zipSync({
      'anduril.2021-12-13/MODELS': strToU8('Model numbers:\n0113\temisar-d4v2\n'),
      'anduril.2021-12-13/hex/anduril.2021-12-13.emisar-d4v2.hex': strToU8(toIntelHex(legacy)),
      'anduril.2021-12-13/hex/anduril.2021-12-13.fw3a.hex': strToU8(toIntelHex(Uint8Array.from([1]))),
    });
    const others = modelTable(parseAnyModels('0113 attiny1634 hank-emisar-d4v2\n0311 attiny85 fw3a\n'));
    const { release } = await releaseFingerprints(zip, 'r2021-12-13', others);
    expect(release.hex.map(({ name, modelNumber, mcu, version }) => ({ name, modelNumber, mcu, version }))).toEqual([
      { name: 'emisar-d4v2', modelNumber: '0113', mcu: 'attiny1634', version: '202112130113' },
      { name: 'fw3a', modelNumber: '0311', mcu: 'attiny85', version: null },
    ]);
  });

  it('lists hex files it cannot read and refuses a zip without hex files', async () => {
    const zip = zipSync({ 'x/hex/anduril.r2026-10-26.a.hex': strToU8(':zz\n'), 'x/hex/other.hex': strToU8(GAPPED) });
    const { release, problems } = await releaseFingerprints(zip, TAG);
    expect(release.hex).toEqual([]);
    expect(problems).toEqual([expect.stringMatching(/^anduril\.r2026-10-26\.a\.hex: /), 'other.hex: unknown file name form']);
    await expect(releaseFingerprints(zipSync({ 'x/README': strToU8('') }), TAG)).rejects.toThrow(/no hex/);
  });
});

describe('upstream name forms', () => {
  it.each([
    ['anduril.emisar-d4.2018-05-01.hex', 'emisar-d4'],
    ['anduril.2018-11-11.FF_ROT66_219.hex', 'FF_ROT66_219'],
    ['anduril.2021-11-03b.noctigon-kr4-tintramp.hex', 'noctigon-kr4-tintramp'],
    ['anduril.2021-12-13.noctigon-k9.3-tintramp-219.hex', 'noctigon-k9.3-tintramp-219'],
    ['anduril.r2026-09-12-1-g66a469d.fireflies-e01.hex', 'fireflies-e01'],
    ['anduril.m1632dd20.r2026-12-11.thefreeman-avr32dd20-devkit.hex', 'thefreeman-avr32dd20-devkit'],
    ['anduril.mateminco-mf01.2019-06-02.hex', 'mateminco-mf01'],
    ['readme.hex', null],
  ])('%s -> %s', (file, name) => expect(hexEntryName(file)).toBe(name));

  it('parses the three MODELS column orders', () => {
    expect(parseAnyModels('Model numbers:\n0111\temisar-d4\n')).toEqual([{ modelNumber: '0111', name: 'emisar-d4', mcu: null }]);
    expect(parseAnyModels('Model\tName\tMCU\n-----\t----\t---\n0113\temisar-d4v2   \tattiny1634\n')).toEqual([{ modelNumber: '0113', name: 'emisar-d4v2', mcu: 'attiny1634' }]);
    expect(parseAnyModels('0453      avr32dd20   fireflies-lume10  (may ship with 0715)\n1969-07-20  (any)  error\n')).toEqual([{ modelNumber: '0453', name: 'fireflies-lume10', mcu: 'avr32dd20' }]);
  });

  it('gives no value where releases disagree', () => {
    const t = modelTable(parseAnyModels('0441 attiny1616 a\n0441 avr32dd20 b\n0111 attiny85 c\n0112 attiny85 c\n'));
    expect(t.mcuOf('0441')).toBeNull();
    expect(t.modelOf('c')).toBeNull();
    expect(t.modelOf('a')).toBe('0441');
  });
});

describe('fingerprints.json', () => {
  let out: string;
  beforeEach(() => { out = mkdtempSync(join(tmpdir(), 'fp-')); });
  afterEach(() => rmSync(out, { recursive: true, force: true }));

  const rel = (tag: string, n = 1) => ({ tag, releaseDate: tag.slice(1), hex: Array.from({ length: n }, (_, i) => ({ name: `e${i}`, modelNumber: null, mcu: null, version: null, length: 1, sha256: 'ab' })) });

  it('adds or replaces releases by tag, newest first, and stays valid JSON', () => {
    expect(readFingerprints(out)).toEqual({ schema: 1, releases: [] });
    writeFingerprints(out, [rel('r2026-10-26'), rel('r2018-05-01', 0)]);
    writeFingerprints(out, [rel('r2026-12-11'), rel('r2026-10-26', 2)]);
    const idx = JSON.parse(readFileSync(join(out, 'fingerprints.json'), 'utf8')) as FingerprintIndex;
    expect(idx.releases.map((r) => [r.tag, r.hex.length])).toEqual([['r2026-12-11', 1], ['r2026-10-26', 2], ['r2018-05-01', 0]]);
  });
});
