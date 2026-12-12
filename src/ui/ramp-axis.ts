/**
 * The ramp axis (change add-settings-views, design D3, D4): an inline SVG of `rampAxis`, one lane
 * per ramp, markers for the other level settings, and floor and ceiling handles that can be
 * dragged. Markup and geometry only; the wizard view turns pointer events into the same edit a
 * number input sends. Colours come from the theme's roles through CSS classes.
 */
import type { RampAxis } from '../lib/ramp-view';
import { html, type Raw } from './dom';

/** Width of the drawing in viewBox units; the SVG scales to the block's width. */
export const AXIS_WIDTH = 640;
const LABEL_W = 128;
const PAD_R = 14;
const SCALE_H = 22;
const LANE_H = 28;
const MARKER_ROW_H = 15;

/** x of a level in viewBox units: level 1 at the left of the plot, the ramp size at its right. */
export function levelX(level: number, rampSize: number): number {
  const w = AXIS_WIDTH - LABEL_W - PAD_R;
  const x = LABEL_W + (rampSize > 1 ? ((level - 1) / (rampSize - 1)) * w : 0);
  return Math.round(x * 10) / 10;
}

/** The whole level nearest to an x in viewBox units (not clamped). */
export function xLevel(x: number, rampSize: number): number {
  const w = AXIS_WIDTH - LABEL_W - PAD_R;
  return Math.round(1 + ((x - LABEL_W) / w) * (rampSize - 1));
}

export interface DragHandle {
  /** Field index and element of the floor or ceiling. */
  fi: number;
  index: number;
  handle: 'floor' | 'ceil';
  /** The field's range. */
  lo: number;
  hi: number;
  /** The other end of the same ramp, or null while it is invalid. */
  other: number | null;
}

/**
 * The level a drag at `clientX` sets (design D4): x to the nearest whole level, clamped to the
 * field's range and to the other handle (floor ≤ ceiling).
 */
export function dragLevel(clientX: number, rect: { left: number; width: number }, rampSize: number, h: DragHandle): number {
  const x = rect.width > 0 ? ((clientX - rect.left) * AXIS_WIDTH) / rect.width : LABEL_W;
  let level = Math.min(h.hi, Math.max(h.lo, xLevel(x, rampSize)));
  if (h.other !== null) level = h.handle === 'floor' ? Math.min(level, h.other) : Math.max(level, h.other);
  return level;
}

/** Where a handle's value lives: field index of floors and ceilings. */
export interface AxisFields {
  floors: number;
  ceils: number;
}

const markerLabel = (m: RampAxis['markers'][number]) => `${m.label}${m.above ? ' (above)' : ''}`;

/** Marker labels in rows, so that labels at close levels do not overlap. */
function markerRows(axis: RampAxis): number[] {
  const ends: number[] = [];
  const order = axis.markers.map((m, i) => ({ i, x: levelX(m.level, axis.rampSize) })).sort((a, b) => a.x - b.x);
  const rows: number[] = [];
  for (const { i, x } of order) {
    // labels are centred on their marker: they reach half their width to each side
    const half = (markerLabel(axis.markers[i]).length * 6.2) / 2;
    let r = ends.findIndex((end) => end < x - half - 6);
    if (r < 0) { r = ends.length; ends.push(0); }
    ends[r] = x + half;
    rows[i] = r;
  }
  return rows;
}

function stopsText(stops: number[] | null): string {
  if (!stops) return 'smooth';
  if (stops.length === 1) return `one step at level ${stops[0]}`;
  return `stops at levels ${stops.join(', ')}`;
}

/** What the axis's [?] says (quiet-explanations 5.3); the "levels" labelling stays visible. */
export const RAMP_AXIS_HELP = 'Levels are steps of the firmware\'s ramp, not brightness: the output rises slowly at the bottom and steeply at the top, so level 75 of 150 gives far less than half the light.';

/** The axis labelled in levels, with a text alternative that is not shown visually. */
export function rampAxisView(axis: RampAxis, fields: AxisFields, rampCount: number, notDrawn: string[]): Raw {
  const R = axis.rampSize;
  const x = (l: number) => levelX(l, R);
  const lanes = Array.from({ length: rampCount }, (_, i) => i);
  const rows = markerRows(axis);
  const markerRowCount = axis.markers.length ? Math.max(...rows) + 1 : 0;
  const markersTop = SCALE_H + lanes.length * LANE_H + 8;
  const height = markersTop + (markerRowCount ? 16 + markerRowCount * MARKER_ROW_H : 0) + 4;
  const ticks = [1, ...Array.from({ length: Math.floor(R / 50) }, (_, i) => (i + 1) * 50).filter((t) => t < R), R];
  const RAMP_NAMES = ['smooth ramp', 'stepped ramp', 'Simple UI ramp'];

  const lane = (i: number) => {
    const y = SCALE_H + i * LANE_H + LANE_H / 2;
    const r = axis.ramps.find((p) => p.index === i);
    const active = axis.active === i;
    const name = r?.label ?? RAMP_NAMES[i] ?? `ramp ${i}`;
    const label = html`<text class="lane-label${active ? ' active' : ''}" x="0" y="${y + 4}">${name}${active ? ' (in use)' : ''}</text>`;
    const track = html`<line class="track" x1="${x(1)}" y1="${y}" x2="${x(R)}" y2="${y}"/>`;
    if (!r) return html`<g class="lane" data-ramp="${i}">${label}${track}<text class="not-drawn" x="${x(1)}" y="${y - 6}">not drawn: a value is invalid</text></g>`;
    const lo = Math.min(r.floor, r.ceil);
    const hi = Math.max(r.floor, r.ceil);
    const handle = (end: 'floor' | 'ceil', level: number) =>
      html`<rect class="handle" data-handle="${end}" data-field="${end === 'floor' ? fields.floors : fields.ceils}" data-element="${i}" x="${x(level) - 5}" y="${y - 9}" width="10" height="18" rx="2"><title>${end === 'floor' ? 'floor' : 'ceiling'}, ${name}: level ${level}</title></rect>`;
    return html`<g class="lane${active ? ' active' : ''}" data-ramp="${i}">${label}${track}
      <line class="span" x1="${x(lo)}" y1="${y}" x2="${x(hi)}" y2="${y}"/>
      ${(r.stops ?? []).map((s) => html`<line class="stop" data-level="${s}" x1="${x(s)}" y1="${y - 6}" x2="${x(s)}" y2="${y + 6}"/>`)}
      ${handle('floor', r.floor)}${handle('ceil', r.ceil)}</g>`;
  };

  const markers = axis.markers.map((m, i) => {
    const mx = x(m.level);
    const ty = markersTop + 16 + rows[i] * MARKER_ROW_H;
    return html`<g class="marker" data-field-name="${m.field}" data-level="${m.level}"><line x1="${mx}" y1="${SCALE_H}" x2="${mx}" y2="${ty - 10}"/>
      <text x="${mx}" y="${ty}">${markerLabel(m)}</text></g>`;
  });

  const desc = [
    ...lanes.map((i) => {
      const r = axis.ramps.find((p) => p.index === i);
      const name = r?.label ?? RAMP_NAMES[i] ?? `ramp ${i}`;
      const use = axis.active === i ? ' (in use)' : '';
      return r ? `${name}${use}: level ${r.floor} to ${r.ceil}, ${stopsText(r.stops)}.` : `${name}${use}: not drawn, a value is invalid.`;
    }),
    ...axis.markers.map((m) => `${m.label}: ${m.above ? 'above ' : ''}level ${m.level}.`),
  ];

  return html`<tr class="matrix-row"><td colspan="3"><div class="ramp-axis">
    <p class="hint">Ramp levels 1 to ${R} of this build.</p>
    <svg id="ramp-axis" class="ramp-axis-svg" viewBox="0 0 ${AXIS_WIDTH} ${height}" role="img" aria-labelledby="ramp-axis-title" aria-describedby="ramp-axis-desc" data-ramp-size="${R}">
      <title id="ramp-axis-title">Ramps by level, 1 to ${R}</title>
      <g class="scale">${ticks.map((t) => html`<line x1="${x(t)}" y1="${SCALE_H - 6}" x2="${x(t)}" y2="${SCALE_H - 2}"/><text x="${x(t)}" y="${SCALE_H - 9}">${t}</text>`)}</g>
      ${lanes.map(lane)}
      ${axis.markers.length ? html`<text class="lane-label" x="0" y="${markersTop + 16}">other settings</text>` : ''}
      ${markers}
    </svg>
    <ul class="visually-hidden" id="ramp-axis-desc">${desc.map((d) => html`<li>${d}</li>`)}</ul>
    ${notDrawn.length ? html`<p class="hint">Not drawn until corrected: ${notDrawn.join(', ')}.</p>` : ''}
  </div></td></tr>`;
}
