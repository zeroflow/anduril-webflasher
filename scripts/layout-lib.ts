/**
 * Pure helpers of the ingest layout step (add-eeprom-editor, design D1–D3). The build itself
 * runs in the container of `scripts/layout/`; see `layout-build.ts`.
 */
import { parseHexFileName } from '../src/lib/catalog';
import type { BuildFactItem, BuildFacts, EepromLayout, FieldType, LayoutField } from '../src/lib/manifest';
import { factOptions, meaningOf, SEMANTICS, type FactList } from '../src/lib/semantics';
import { defaultsOf, encode, valuesOf } from '../src/lib/settings';
import { describe, toRaw } from '../src/lib/settings-model';

/**
 * The upstream commit a release's hex files were built from: the abbreviated hash of a
 * `git describe` name in the hex file names (`anduril.r2026-09-12-1-g66a469d.x.hex` → `66a469d`),
 * else the tag itself. Throws when the hex names disagree.
 */
export function buildCommit(tag: string, hexFiles: string[]): string {
  const commits = new Set<string>();
  for (const f of hexFiles) {
    const p = parseHexFileName(f);
    if (!p) continue;
    const m = /-g([0-9a-f]{7,40})$/.exec(p.release);
    commits.add(m ? m[1] : p.release === tag ? tag : p.release);
  }
  if (commits.size > 1) throw new Error(`hex files name different builds: ${[...commits].join(', ')}`);
  return commits.size ? [...commits][0] : tag;
}

/**
 * Fallback for a build commit that is not published upstream: the tag plus the C version
 * string upstream's `bin/version-string.sh c` would derive from the describe name
 * (`r2026-09-12-1-g66a469d` → `2026-09-12+1`). Null when the hex names carry no describe suffix.
 */
export function describeFallback(hexFiles: string[]): { tag: string; version: string } | null {
  for (const f of hexFiles) {
    const p = parseHexFileName(f);
    const m = p && /^(r(\d{4}-\d{2}-\d{2}))-(\d+)-g[0-9a-f]{7,40}$/.exec(p.release);
    if (m) return { tag: m[1], version: `${m[2]}+${m[3]}` };
  }
  return null;
}

// ---- combined settings layout (add-favourite-settings, design D1) ----

const FACT_LISTS: FactList[] = ['channelModes', 'strobeModes', 'auxPatterns', 'auxColours'];

/**
 * Left out of the combined layout: one bit per channel mode does not fit 16 bits once the builds
 * are combined (27 channel modes in r2026-10-26). The rotation is marked on a light instead.
 */
const NOT_COMBINED = new Set(['channel_modes_enabled']);

/** Union of one fact list: the most common order first, then other names by first appearance. */
function combineFact(layouts: EepromLayout[], fact: FactList): BuildFactItem[] | undefined {
  const lists = layouts.map((l) => l.facts?.[fact]).filter((x): x is BuildFactItem[] => !!x?.length);
  if (!lists.length) return undefined;
  const orders = new Map<string, { names: string[]; n: number }>();
  for (const list of lists) {
    const names = [...list].sort((a, b) => a.value - b.value).map((i) => i.name);
    const k = names.join('\n');
    const o = orders.get(k) ?? { names, n: 0 };
    o.n++;
    orders.set(k, o);
  }
  let best = { names: [] as string[], n: 0 };
  for (const o of orders.values()) if (o.n > best.n) best = o;
  const names = [...best.names];
  for (const o of orders.values()) for (const n of o.names) if (!names.includes(n)) names.push(n);
  return names.map((name, value) => ({ name, value, builds: lists.filter((l) => l.some((i) => i.name === name)).length }));
}

/** Element index in `to` of element `index` of an `elementsFrom` field in `from`, by the fact's key. */
function mapFactElement(from: EepromLayout, to: EepromLayout, fact: FactList, index: number): number | null {
  const key = factOptions(from.facts, fact)?.find((o) => o.value === index)?.key;
  const o = key === undefined ? undefined : factOptions(to.facts, fact)?.find((x) => x.key === key);
  return o ? o.value : null;
}

/**
 * One layout that stands for all `layouts` of a release (design D1), of the same shape so the
 * settings model and views work on it unchanged. Facts and offsets are synthetic and local to it;
 * it is marked `combined` and never written to a light.
 */
export function combineLayouts(layouts: EepromLayout[]): EepromLayout {
  if (!layouts.length) throw new Error('no layouts to combine');
  const facts: BuildFacts = { rampSize: Math.max(...layouts.map((l) => l.facts?.rampSize ?? 0)) };
  for (const f of FACT_LISTS) {
    const list = combineFact(layouts, f);
    if (list) facts[f] = list;
  }

  const seen = new Map<string, { type: FieldType; count: number; builds: number }>();
  const firstSeen: string[] = [];
  for (const l of layouts) {
    for (const f of l.fields) {
      if (NOT_COMBINED.has(f.name)) continue;
      const s = seen.get(f.name);
      if (s) {
        if (s.type !== f.type) throw new Error(`${f.name}: type ${f.type} differs from ${s.type}`);
        s.count = Math.max(s.count, f.count);
        s.builds++;
      } else {
        seen.set(f.name, { type: f.type, count: f.count, builds: 1 });
        firstSeen.push(f.name);
      }
    }
  }
  const order = [...Object.keys(SEMANTICS).filter((n) => seen.has(n)), ...firstSeen.filter((n) => !meaningOf(n))];
  const fields: LayoutField[] = [];
  let offset = 0;
  for (const name of order) {
    const s = seen.get(name)!;
    const from = meaningOf(name)?.elementsFrom;
    const count = from && facts[from]?.length ? facts[from]!.length : s.count;
    fields.push({ name, offset, type: s.type, count, builds: s.builds });
    offset += count * (s.type === 'u16' ? 2 : 1);
  }

  const first = layouts[0];
  const combined: EepromLayout = {
    schema: 2, eepStart: 0, marker: 0, size: offset, fields, defaults: '',
    build: { ...first.build }, facts, combined: true, builds: layouts.length,
  };

  // most common default per element, by meaning: each build's default described in its own
  // build, encoded into the combined layout's numbers; ties go to the first build
  const votes: Map<number, number>[][] = fields.map((f) => Array.from({ length: f.count }, () => new Map()));
  for (const l of layouts) {
    for (const s of describe(l, valuesOf(l, defaultsOf(l)))) {
      const fi = fields.findIndex((f) => f.name === s.field.name);
      if (fi < 0) continue;
      const from = meaningOf(s.field.name)?.elementsFrom;
      const index = from ? mapFactElement(l, combined, from, s.index) : s.index;
      if (index === null) continue;
      let raw: number;
      try {
        raw = toRaw(combined, { field: s.field, index, value: s.value });
      } catch {
        continue;
      }
      const v = votes[fi][index];
      v.set(raw, (v.get(raw) ?? 0) + 1);
    }
  }
  const values = votes.map((els) => els.map((v) => {
    let best = 0;
    let n = 0;
    for (const [raw, c] of v) if (c > n) { best = raw; n = c; }
    return best;
  }));
  combined.defaults = [...encode(combined, values)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return combined;
}
