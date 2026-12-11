/**
 * Settings by meaning (change add-settings-semantics, design D4). Pure, no module state: every
 * function takes the build's layout (with its facts) as a parameter, so a value read from one
 * build can be encoded for another (phase 3), although this change uses one build only.
 *
 * Named values are carried by their portable key (`lightning_storm`, `cm_blend`) and resolved
 * against the target build when encoding; a value the build does not name stays a number
 * (`unnamed`), so decoding and encoding the same build is byte-exact.
 */
import type { EepromLayout, LayoutField } from './manifest';
import {
  factOptions, MATRICES, meaningOf, type ChoiceOption, type ElementMeaning, type FactList, type GroupId, type Kind,
  type MatrixColumn, type MatrixDecl, type Specials,
} from './semantics';
import { elementLabel, typeRange, type Change, type Values } from './settings';

export interface Named {
  key: string;
  label: string;
}

/** One nibble of a packed byte. */
export type Part = Named | { unnamed: number };

export type Value =
  | { kind: 'level'; level: number; of: number; above?: boolean }
  | { kind: 'special'; n: number; label: string }
  | { kind: 'choice'; key: string; label: string }
  | { kind: 'strobe'; key: string; label: string }
  | { kind: 'lastStrobe' }
  | { kind: 'packed'; hi: Part; lo: Part; offKey?: string; format: 'rgb' | 'aux1'; hiLabel: string; loLabel: string }
  | { kind: 'modes'; on: Named[]; otherBits: number }
  | { kind: 'number'; n: number; text: string }
  | { kind: 'unnamed'; n: number }
  | { kind: 'raw'; n: number };

/** Meaning of one field element in a given build, with `raw` as the fallback kind. */
export interface ElementInfo {
  /** `ramp_ceils[0]`. */
  name: string;
  /** "Ceiling" or "Ceiling, smooth ramp"; the name when the field has no meaning. */
  label: string;
  group: GroupId;
  help?: string;
  kind: Kind;
  /** True when the page has a meaning for the field in this build (not the raw fallback). */
  known: boolean;
}

export interface Setting {
  field: LayoutField;
  index: number;
  info: ElementInfo;
  raw: number;
  value: Value;
}

export type Range =
  | { kind: 'numeric'; lo: number; hi: number; specials: ChoiceOption[] }
  | { kind: 'choices'; options: ChoiceOption[] }
  | { kind: 'packed'; hi: ChoiceOption[]; lo: ChoiceOption[] }
  | { kind: 'mask'; options: ChoiceOption[]; width: number }
  | { kind: 'tactical'; rampSize: number; strobes: ChoiceOption[] };

const UNNAMED = 'not named by this build';

function neededFacts(kind: Kind): FactList[] {
  switch (kind.kind) {
    case 'buildChoice': return [kind.fact];
    case 'auxPacked': return [kind.hi.fact, kind.lo.fact];
    case 'channelMask': return ['channelModes'];
    case 'tacticalSlot': return ['strobeModes'];
    default: return [];
  }
}

function specialsOf(s: Specials | undefined): ChoiceOption[] {
  return Object.entries(s ?? {}).map(([v, label]) => ({ value: Number(v), key: label, label }));
}

/** What a field element means in `layout`'s build; `raw` when the page cannot say. */
export function elementInfo(layout: EepromLayout, field: LayoutField, index: number): ElementInfo {
  const name = elementLabel(field, index);
  const m = meaningOf(field.name);
  const raw: ElementInfo = { name, label: name, group: 'other', kind: { kind: 'raw' }, known: false };
  if (!m || !layout.facts) return raw;
  const el: ElementMeaning | undefined = m.elements?.[index];
  const kind = el?.kind ?? m.kind;
  if (neededFacts(kind).some((f) => !layout.facts![f]?.length)) return raw;
  let part: string | undefined = el?.label;
  if (!part && m.elementsFrom) {
    part = factOptions(layout.facts, m.elementsFrom)?.find((o) => o.value === index)?.label ?? `#${index}`;
  }
  const label = field.count > 1 && part ? `${m.label}, ${part}` : m.label;
  return { name, label, group: m.group, help: el?.help ?? m.help, kind, known: true };
}

function options(layout: EepromLayout, kind: Kind): ChoiceOption[] {
  if (kind.kind === 'choice') return kind.options;
  if (kind.kind === 'buildChoice') return factOptions(layout.facts, kind.fact) ?? [];
  return [];
}

function part(opts: ChoiceOption[], n: number): Part {
  const o = opts.find((x) => x.value === n);
  return o ? { key: o.key, label: o.label } : { unnamed: n };
}

function numberText(kind: Extract<Kind, { kind: 'number' }>, n: number): string {
  if (kind.display) {
    const v = (n - kind.display.offset) * kind.display.step;
    const s = v.toFixed(kind.display.digits);
    return `${kind.display.signed && v >= 0 ? '+' : ''}${s}${kind.unit ? ` ${kind.unit}` : ''}`;
  }
  return kind.unit ? `${n} ${kind.unit}` : String(n);
}

function rampSize(layout: EepromLayout): number {
  return layout.facts?.rampSize ?? 0;
}

/** The value of one raw number by meaning, for `info` in `layout`'s build. */
export function valueOf(layout: EepromLayout, info: ElementInfo, n: number): Value {
  const k = info.kind;
  const R = rampSize(layout);
  switch (k.kind) {
    case 'level': {
      const special = k.specials?.[n];
      if (special !== undefined) return { kind: 'special', n, label: special };
      const lo = k.min ?? 1;
      const hi = k.max ?? R;
      return n >= lo && n <= hi ? { kind: 'level', level: n, of: R, ...(k.above ? { above: true } : {}) } : { kind: 'unnamed', n };
    }
    case 'tacticalSlot': {
      if (n === 0) return { kind: 'lastStrobe' };
      if (n >= 1 && n <= R) return { kind: 'level', level: n, of: R };
      const strobes = factOptions(layout.facts, 'strobeModes') ?? [];
      const o = n > R && n - R - 1 < strobes.length ? strobes.find((s) => s.value === n - R - 1) : undefined;
      return o ? { kind: 'strobe', key: o.key, label: o.label } : { kind: 'unnamed', n };
    }
    case 'choice':
    case 'buildChoice': {
      const o = options(layout, k).find((x) => x.value === n);
      return o ? { kind: 'choice', key: o.key, label: o.label } : { kind: 'unnamed', n };
    }
    case 'auxPacked': {
      const hi = factOptions(layout.facts, k.hi.fact) ?? [];
      const lo = factOptions(layout.facts, k.lo.fact) ?? [];
      return {
        kind: 'packed', hi: part(hi, n >> 4), lo: part(lo, n & 0x0f), format: k.format,
        hiLabel: k.hi.label, loLabel: k.lo.label, ...(k.offKey ? { offKey: k.offKey } : {}),
      };
    }
    case 'channelMask': {
      const modes = factOptions(layout.facts, 'channelModes') ?? [];
      const on = modes.filter((m) => (n >> m.value) & 1).map((m) => ({ key: m.key, label: m.label }));
      const named = modes.reduce((acc, m) => acc | (1 << m.value), 0);
      return { kind: 'modes', on, otherBits: n & ~named };
    }
    case 'number': {
      const special = k.specials?.[n];
      if (special !== undefined) return { kind: 'special', n, label: special };
      return { kind: 'number', n, text: numberText(k, n) };
    }
    case 'raw':
      return { kind: 'raw', n };
  }
}

/** Every field element of `values` by meaning, in layout order. */
export function describe(layout: EepromLayout, values: Values): Setting[] {
  return layout.fields.flatMap((field, fi) => Array.from({ length: field.count }, (_, index) => {
    const info = elementInfo(layout, field, index);
    const raw = values[fi][index];
    return { field, index, info, raw, value: valueOf(layout, info, raw) };
  }));
}

function partText(p: Part): string {
  return 'key' in p ? p.label : `${p.unnamed} (${UNNAMED})`;
}

/** Text of a value; `long` adds the ramp size to levels ("level 130 of 150"). */
export function valueText(v: Value, long = true): string {
  switch (v.kind) {
    case 'level': return `${v.above ? 'above ' : ''}level ${v.level}${long ? ` of ${v.of}` : ''}`;
    case 'special': return v.label;
    case 'choice':
    case 'strobe': return v.label;
    case 'lastStrobe': return 'last used strobe';
    case 'packed':
      if (v.format === 'aux1') return `off: ${partText(v.lo)}, lockout: ${partText(v.hi)}`;
      return 'key' in v.hi && v.hi.key === v.offKey ? partText(v.hi) : `${partText(v.hi)}, ${partText(v.lo)}`;
    case 'modes': {
      const names = v.on.map((m) => m.label);
      if (v.otherBits) names.push(`other bits 0x${v.otherBits.toString(16)}`);
      return names.length ? names.join(', ') : 'none';
    }
    case 'number': return v.text;
    case 'unnamed': return `${v.n} (${UNNAMED})`;
    case 'raw': return String(v.n);
  }
}

function keyValue(opts: ChoiceOption[], key: string, what: string): number {
  const o = opts.find((x) => x.key === key);
  if (!o) throw new Error(`${what}: this build has no ${key}`);
  return o.value;
}

function partValue(opts: ChoiceOption[], p: Part, what: string): number {
  return 'key' in p ? keyValue(opts, p.key, what) : p.unnamed;
}

/**
 * The raw number of a setting in `layout`'s build (found by field name). Named values are looked
 * up by key in that build; throws when it does not have them.
 */
export function toRaw(layout: EepromLayout, setting: { field: { name: string }; index: number; value: Value }): number {
  const field = layout.fields.find((f) => f.name === setting.field.name);
  if (!field) throw new Error(`${setting.field.name}: not in this build`);
  const info = elementInfo(layout, field, setting.index);
  const v = setting.value;
  const what = info.name;
  switch (v.kind) {
    case 'level': return v.level;
    case 'special':
    case 'unnamed':
    case 'raw':
    case 'number': return v.n;
    case 'lastStrobe': return 0;
    case 'strobe': return rampSize(layout) + 1 + keyValue(factOptions(layout.facts, 'strobeModes') ?? [], v.key, what);
    case 'choice': return keyValue(options(layout, info.kind), v.key, what);
    case 'packed': {
      if (info.kind.kind !== 'auxPacked') throw new Error(`${what}: not a packed field in this build`);
      const hi = partValue(factOptions(layout.facts, info.kind.hi.fact) ?? [], v.hi, what);
      const lo = partValue(factOptions(layout.facts, info.kind.lo.fact) ?? [], v.lo, what);
      return (hi << 4) | lo;
    }
    case 'modes': {
      const modes = factOptions(layout.facts, 'channelModes') ?? [];
      return v.on.reduce((acc, m) => acc | (1 << keyValue(modes, m.key, what)), v.otherBits);
    }
  }
}

/** What a field element may hold in `layout`'s build; drives validation and the controls. */
export function rangeOf(layout: EepromLayout, field: LayoutField, index: number): Range {
  const info = elementInfo(layout, field, index);
  const k = info.kind;
  const R = rampSize(layout);
  switch (k.kind) {
    case 'level': return { kind: 'numeric', lo: k.min ?? 1, hi: k.max ?? R, specials: specialsOf(k.specials) };
    case 'number': return { kind: 'numeric', lo: k.min, hi: k.max === 'ramp' ? R : k.max, specials: specialsOf(k.specials) };
    case 'choice':
    case 'buildChoice': return { kind: 'choices', options: options(layout, k) };
    case 'auxPacked':
      return { kind: 'packed', hi: factOptions(layout.facts, k.hi.fact) ?? [], lo: factOptions(layout.facts, k.lo.fact) ?? [] };
    case 'channelMask': return { kind: 'mask', options: factOptions(layout.facts, 'channelModes') ?? [], width: field.type === 'u16' ? 16 : 8 };
    case 'tacticalSlot': return { kind: 'tactical', rampSize: R, strobes: factOptions(layout.facts, 'strobeModes') ?? [] };
    case 'raw': {
      const [lo, hi] = typeRange(field.type);
      return { kind: 'numeric', lo, hi, specials: [] };
    }
  }
}

/** The allowed values in words, for an error message. */
export function rangeText(r: Range): string {
  switch (r.kind) {
    case 'numeric': {
      const sp = r.specials.filter((s) => s.value < r.lo || s.value > r.hi).map((s) => `${s.value} = ${s.label}`);
      return `${r.lo} to ${r.hi}${sp.length ? `, or ${sp.join(', ')}` : ''}`;
    }
    case 'choices': return `one of ${r.options.map((o) => o.value).join(', ')}`;
    case 'packed': return 'a pattern and colour this build names';
    case 'mask': return 'channel modes this build has';
    case 'tactical': return `0 to ${r.rampSize + r.strobes.length}`;
  }
}

function allowed(r: Range, n: number, current: number | undefined): boolean {
  switch (r.kind) {
    case 'numeric': return (n >= r.lo && n <= r.hi) || r.specials.some((s) => s.value === n);
    case 'choices': return r.options.some((o) => o.value === n);
    case 'packed': {
      if (n < 0 || n > 255) return false;
      const ok = (opts: ChoiceOption[], v: number, cur: number | undefined) => opts.some((o) => o.value === v) || v === cur;
      return ok(r.hi, n >> 4, current === undefined ? undefined : current >> 4)
        && ok(r.lo, n & 0x0f, current === undefined ? undefined : current & 0x0f);
    }
    case 'mask': {
      const named = r.options.reduce((acc, o) => acc | (1 << o.value), 0);
      return n >= 0 && n < 2 ** r.width && (n & ~(named | (current ?? 0))) === 0;
    }
    case 'tactical': return n >= 0 && n <= r.rampSize + r.strobes.length;
  }
}

/**
 * Check an edited value against the element's range in `layout`'s build. The value already on
 * the light (`current`) is always accepted, so a light outside the table's ranges stays editable;
 * a packed part or mask bit the build does not name is accepted while it keeps its current value.
 */
export function validate(
  layout: EepromLayout, field: LayoutField, index: number, input: string, current?: number,
): { value: number } | { error: string } {
  const t = input.trim();
  const r = rangeOf(layout, field, index);
  if (!/^-?\d+$/.test(t)) return { error: rangeText(r) };
  const n = Number(t);
  const [lo, hi] = typeRange(field.type);
  if (n === current && n >= lo && n <= hi) return { value: n };
  if (n < lo || n > hi || !allowed(r, n, current)) return { error: rangeText(r) };
  return { value: n };
}

// ---- matrices (add-settings-views D1) ----

export interface MatrixRow {
  key: string;
  label: string;
  /** Element index of element cells, value of choice cells, bit of bit cells. */
  index: number;
}

/** One cell: the field element it shows (`fi` = field index in the layout) and how. */
export type CellRef =
  | { cell: 'element'; fi: number; index: number }
  | { cell: 'choice' | 'bit'; fi: number; index: number; value: number }
  | { cell: 'packed'; fi: number; index: number; part: 'hi' | 'lo' };

export interface ResolvedColumn {
  label: string;
  /**
   * Anduril name for the header: a scalar field (`channel_mode`), or an array field whose element
   * is the row (`channel_mode_args[…]`). Absent when the field differs per row (packed aux cells).
   */
  name?: string;
  help?: string;
  /** By row; null where the row has no such element. */
  cells: (CellRef | null)[];
}

export interface ResolvedMatrix {
  id: string;
  group: GroupId;
  label: string;
  help: string;
  rows: MatrixRow[];
  columns: ResolvedColumn[];
}

/** Index of a field the build has and the page knows (with its facts), else -1. */
function knownField(layout: EepromLayout, name: string, index = 0): number {
  const fi = layout.fields.findIndex((f) => f.name === name);
  return fi >= 0 && index < layout.fields[fi].count && elementInfo(layout, layout.fields[fi], index).known ? fi : -1;
}

function matrixRows(layout: EepromLayout, rows: MatrixDecl['rows']): MatrixRow[] {
  if ('fixed' in rows) return rows.fixed.map((r, index) => ({ ...r, index }));
  if ('fact' in rows) return (factOptions(layout.facts, rows.fact) ?? []).map((o) => ({ key: o.key, label: o.label, index: o.value }));
  const fi = knownField(layout, rows.elementsOf);
  if (fi < 0) return [];
  const els = meaningOf(rows.elementsOf)?.elements;
  return Array.from({ length: layout.fields[fi].count }, (_, i) => ({ key: String(i), label: els?.[i]?.label ?? `#${i}`, index: i }));
}

function matrixColumn(layout: EepromLayout, col: MatrixColumn, rows: MatrixRow[]): ResolvedColumn | null {
  let cells: (CellRef | null)[];
  let name: string | undefined;
  let help: string | undefined;
  if (col.cell === 'packed') {
    cells = rows.map((r) => {
      const p = col.byRow[r.key];
      const fi = p ? knownField(layout, p.field) : -1;
      return fi >= 0 && layout.fields[fi].count === 1 ? { cell: 'packed', fi, index: 0, part: p.part } : null;
    });
  } else {
    const field = layout.fields.find((f) => f.name === col.field);
    help = meaningOf(col.field)?.help;
    if (col.cell === 'element') {
      name = `${col.field}[…]`;
      cells = rows.map((r) => {
        const fi = knownField(layout, col.field, r.index);
        return fi >= 0 ? { cell: 'element', fi, index: r.index } : null;
      });
    } else {
      const fi = knownField(layout, col.field);
      name = col.field;
      cells = rows.map((r) => (fi >= 0 && field!.count === 1 ? { cell: col.cell, fi, index: 0, value: r.index } : null));
    }
  }
  return cells.some((c) => c) ? { label: col.label, ...(name ? { name } : {}), ...(help ? { help } : {}), cells } : null;
}

/** The matrices of `layout`'s build: rows and columns from the build, cells by field element (design D1). */
export function resolveMatrices(layout: EepromLayout): ResolvedMatrix[] {
  if (!layout.facts) return [];
  return MATRICES.flatMap((m) => {
    const rows = matrixRows(layout, m.rows);
    const columns = rows.length ? m.columns.map((c) => matrixColumn(layout, c, rows)).filter((c): c is ResolvedColumn => !!c) : [];
    return columns.length ? [{ id: m.id, group: m.group, label: m.label, help: m.help, rows, columns }] : [];
  });
}

/** Key of a field element, `<field index>:<element>`. */
export const elementKey = (fi: number, index: number) => `${fi}:${index}`;

/** The field elements a matrix shows. */
export function matrixElements(m: ResolvedMatrix): Set<string> {
  return new Set(m.columns.flatMap((c) => c.cells.flatMap((x) => (x ? [elementKey(x.fi, x.index)] : []))));
}

/** The field elements shown as rows: every element no matrix shows, in layout order. */
export function rowElements(layout: EepromLayout, matrices: ResolvedMatrix[]): { fi: number; index: number }[] {
  const covered = new Set(matrices.flatMap((m) => [...matrixElements(m)]));
  return layout.fields.flatMap((f, fi) => Array.from({ length: f.count }, (_, index) => ({ fi, index })))
    .filter((e) => !covered.has(elementKey(e.fi, e.index)));
}

export interface ChangeText {
  /** Readable label, e.g. "Ceiling, smooth ramp". */
  label: string;
  /** Anduril name, e.g. `ramp_ceils[0]`. */
  name: string;
  from: string;
  to: string;
}

/** A change by meaning, for the confirmation list. */
export function describeChange(layout: EepromLayout, change: Change): ChangeText {
  const info = elementInfo(layout, change.field, change.index);
  return {
    label: info.label,
    name: info.name,
    from: valueText(valueOf(layout, info, change.old), false),
    to: valueText(valueOf(layout, info, change.new), false),
  };
}
