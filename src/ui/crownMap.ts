// West of the prairies. The Crown survey and Cathedral Reach meet along the
// ridge above the tunnel, so trace one waterline over the two height fields.
import { smoothstep } from '../core/math';
import { SEABED_Y, WATER_Y } from '../world/constants';
import { CAVERN, CAVERN_BOX, CAVERN_TUNNEL, cavernAxis, cavernBank, cavernGround, cavernLip } from '../world/country/cavern';
import { CROWN, CROWN_BOX, CROWN_PEAK, CROWN_STEP, OPAL_LAKE, TALON_PEAK, crownGround } from '../world/country/crown';
import { CROWN_FOREST_EAST } from '../world/country/crownForest';
import { CROWN_HALF, crownPoint, OPAL_LOOKOUT, OPAL_STATION, opalApron } from '../world/country/crownRoute';
import { CROWN_WEST } from '../world/country/crownSeam';
import { FALLS_BRIDGE, FALLS_FRAME, FALLS_SPAN, FALLS_TRAIL } from '../world/country/fallsWalk';
import { HIGHLINE, HIGHLINE_PATH } from '../world/country/highline';
import { OPAL_TRAIL } from '../world/country/opalTrail';
import { OPAL_FALLS, streamHalfWidth, streamX } from '../world/country/opalFalls';
import { ravenGround } from '../world/country/raven';
import { rectContains } from '../world/layout';
import { OutlineIndex, traceField } from '../world/outline';
import type { Ctx, NamedRun, PlaceName } from './cityMap';
import { mountainRelief, summitMark } from './mountainMap';

const box = { ...CROWN_BOX, minX: CAVERN_BOX.minX };
const { minX, minZ, maxX, maxZ } = box;

// The portal cuts run across the curving tunnel axis. Find each crossing
// at the centre of the sailing line rather than on the outside of the bend.
function portal(south: boolean): number {
  let z = south ? CAVERN_TUNNEL.maxZ : CAVERN_TUNNEL.minZ;
  for (let i = 0; i < 6; i++) z = cavernLip(cavernAxis(z), south);
  return z;
}
const north = portal(false), south = portal(true);
const peaks = [{ name: 'The Crown', ...CROWN_PEAK }, { name: 'Mount Talon', ...TALON_PEAK }];

export function inCrownForest(x: number, z: number): boolean {
  return (x >= CROWN_WEST && x < CROWN_FOREST_EAST && z <= CROWN_BOX.maxZ) ||
    (rectContains(CAVERN_BOX, x, z) && cavernGround(x, z) > ravenGround(x, z));
}

export function crownVisible(canvas: HTMLCanvasElement, t: DOMMatrix): boolean {
  return (maxX + 28) * t.a + t.e >= 0 && (minX - 28) * t.a + t.e < canvas.width &&
    (maxZ + 28) * t.d + t.f >= 0 && (minZ - 28) * t.d + t.f < canvas.height;
}

export function crownNames(): PlaceName[] {
  return [
    { text: CROWN, x: -2692, z: 72, size: 17, kind: 'region', from: 0, until: 0.66 },
    { text: CROWN, x: -2726, z: 72, size: 14, kind: 'district', from: 0.66 },
    { text: HIGHLINE, x: -3023, z: -134, size: 12, kind: 'place', from: 1.02 },
    { text: OPAL_LOOKOUT.name, x: OPAL_LOOKOUT.x + 25, z: OPAL_LOOKOUT.z - 17, size: 12, kind: 'place', from: 1.15 },
    { text: FALLS_BRIDGE, x: -2528, z: -76, size: 11, kind: 'place', from: 1.72 },
    { text: 'Opal Falls', x: OPAL_FALLS.x + 43, z: OPAL_FALLS.z - 2, size: 12, kind: 'water', from: 1.32 },
    { text: 'Opal Lake', ...OPAL_LAKE, size: 13, kind: 'water', from: 0.57 },
    ...peaks.flatMap((peak): PlaceName[] => [
      { text: peak.name, x: peak.x, z: peak.z - 28, size: 14, kind: 'place', from: 0.54 },
      { text: Math.round(crownGround(peak.x, peak.z)) + ' m', x: peak.x - 23, z: peak.z + 1, size: 12, kind: 'place', from: 1.25 },
    ]),
  ];
}

function height(x: number, z: number): number {
  const y = crownGround(x, z);
  // Raven Head overlaps the west end and gets a separate layer on top.
  if (x < CAVERN_TUNNEL.minX) return cavernBank(x, z);
  return x < CAVERN_BOX.maxX ? Math.max(y, cavernGround(x, z)) : y;
}

// The sea floor extends past the field, the Valley joins it on the east.
// Give the contour walker a ring of open water at all four edges.
const levels: Float64Array[][] = [];
function contour(i: number): Float64Array[] {
  const y = i ? i * 20 : WATER_Y;
  const step = i ? CROWN_STEP * 2 : CROWN_STEP;
  return levels[i] ??= traceField((x, z) => {
    const h = height(x, z);
    // The open sea is flat. Keep its blocks out of the contour search.
    return h === SEABED_Y ? -Infinity : h - y;
  }, minX - step, minZ - step, maxX + step, maxZ + step, step);
}

export function crownCoast(): Float64Array[] {
  return contour(0);
}

// The lake and the outer coastline both enclose the water sample. Only
// the inner loop excludes the summit. Clip all three shallows to that loop.
let lake: Float64Array | undefined;
export function opalLake(ctx: Ctx): void {
  const shore = lake ??= crownCoast().find(p => {
    const loop = new OutlineIndex([p]);
    return loop.contains(OPAL_LAKE.x, OPAL_LAKE.z) && !loop.contains(CROWN_PEAK.x, CROWN_PEAK.z);
  })!;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(shore[0]!, shore[1]!);
  for (let i = 2; i < shore.length; i += 2) ctx.lineTo(shore[i]!, shore[i + 1]!);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = '#438f9e';
  ctx.fill();
  for (const [width, ink] of [[56, '#4d9eaa'], [32, '#74b8b9'], [14, '#a1cfc9']] as const) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  ctx.restore();
}

function contours(radar: boolean): Float64Array[][] {
  for (let i = 0; i <= 13; i += radar ? 2 : 1) contour(i);
  return levels;
}

// Keep the snow cap across the high ridge, except on the steepest ribs.
// Use the same elevation and shelter thresholds as the alpine surface.
export const crownRelief = mountainRelief(box, CROWN_STEP, height, contours, (depth, up, grit) => {
  const cap = depth + 0.23 + 0.38 * (0.64 - up);
  return smoothstep(0.12, 0.65, cap) * smoothstep(0.21, 0.63, up + grit * 0.36);
});

// Keep letters slightly off the water course so the submerged passage stays legible.
export function reachName(): NamedRun {
  const pts = [];
  for (let z = north; z <= south; z += 4) pts.push(cavernAxis(z) + 16, z);
  return { name: CAVERN, water: true, avenue: true, width: 0, from: 0.74, pts };
}

// The footprint is already in layout.decks. Ink the outside rail and the
// two benches on the same frame, leaving the gravel entrance open.
export function lookoutRail(ctx: Ctx, k: number, radar: boolean): void {
  if (k < 0.55) return;
  const { frame, rect } = OPAL_LOOKOUT;
  const { minX: left, minZ: back, maxX: right, maxZ: front } = rect;
  ctx.save();
  ctx.translate(frame.x, frame.z);
  ctx.rotate(-frame.rot);
  ctx.beginPath();
  ctx.moveTo(left, back);
  ctx.lineTo(left, front);
  ctx.lineTo(right, front);
  ctx.lineTo(right, back);
  ctx.lineWidth = Math.min(1.6, 1.4 / k);
  ctx.strokeStyle = radar ? '#bcdaca' : '#5e432c';
  ctx.stroke();
  if (k >= 2.2 && !radar) {
    ctx.beginPath();
    for (let x = left + 0.9; x < right - 0.2; x += 0.9) {
      ctx.moveTo(x, back);
      ctx.lineTo(x, front);
    }
    ctx.strokeStyle = '#52362178';
    ctx.lineWidth = 0.65 / k;
    ctx.stroke();
  }
  if (k >= 1.6 && !radar) {
    ctx.fillStyle = '#f3d599';
    for (const x of [-3.45, 3.45]) ctx.fillRect(x - 1.05, -1.5, 2.1, 0.8);
    ctx.fillStyle = '#5e432c';
    ctx.fillRect(-1.3, front - 1.1, 2.6, 1.1);
  }
  ctx.restore();
}

// Thread the meltwater between the contours. Split the blue line into
// white cascades at the lip once the chart is large enough to read them.
function meltStream(ctx: Ctx, k: number, radar: boolean): void {
  const f = OPAL_FALLS;
  ctx.beginPath();
  for (let z: number = f.sourceZ; z <= f.impactZ; z++) ctx.lineTo(streamX(z) - streamHalfWidth(z), z);
  for (let z: number = f.impactZ; z >= f.sourceZ; z--) ctx.lineTo(streamX(z) + streamHalfWidth(z), z);
  ctx.closePath();
  ctx.lineWidth = Math.min(3, 1.6 / k);
  ctx.strokeStyle = radar ? '#244a4a' : '#386778';
  ctx.stroke();
  ctx.fillStyle = radar ? '#3e9b99' : '#6bbdc0';
  ctx.fill();
  if (k < 0.58 || radar) return;
  ctx.beginPath();
  for (let i = -2; i <= 2; i++) {
    ctx.moveTo(f.x + 2.2 * i, f.z - 4 + 1.4 * (i % 3));
    ctx.lineTo(f.x + 2.5 * i, f.impactZ + 3 - Math.abs(i));
  }
  ctx.strokeStyle = '#ebffff';
  ctx.lineWidth = Math.min(2.3, 1.5 / k);
  ctx.stroke();
}

// Thin dashed paths on shore. On the span the paired cables close around
// a line of warm boards with a short crossbar at each portal.
function fallsPath(ctx: Ctx, k: number, radar: boolean): void {
  if (k < 0.48 && !radar) return;
  ctx.save();
  ctx.beginPath();
  for (const { line } of [FALLS_TRAIL, OPAL_TRAIL]) {
    ctx.moveTo(line[0]!, line[1]!);
    for (let j = 2; j < line.length; j += 2) ctx.lineTo(line[j]!, line[j + 1]!);
  }
  ctx.lineWidth = radar ? 6.4 : 4.2;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = radar ? '#234a48' : '#634837';
  ctx.stroke();
  ctx.lineWidth = radar ? 3.8 : 2.65;
  ctx.strokeStyle = radar ? '#f4dfaa' : '#ffecbf';
  ctx.setLineDash([6, 2]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.translate(FALLS_FRAME.x, FALLS_FRAME.z);
  ctx.rotate(-FALLS_FRAME.rot);
  const h = radar ? 4 : 2.65;
  ctx.fillStyle = radar ? '#263937' : '#593527';
  ctx.fillRect(0, -h, FALLS_SPAN, 2 * h);
  ctx.fillStyle = radar ? '#ffc97d' : '#ffc787';
  ctx.fillRect(0, 1 - h, FALLS_SPAN, 2 * h - 2);
  if (!radar && k > 1.25) {
    ctx.fillStyle = '#b26e40';
    for (let i = 1; i < 36; i++) ctx.fillRect(i * FALLS_SPAN / 36, 1 - h, 0.5, 2 * h - 2);
  }
  for (const x of [0, FALLS_SPAN]) {
    ctx.fillStyle = radar ? '#243537' : '#593527';
    ctx.fillRect(x - 1.8, -1.8 * h, 3.6, 3.6 * h);
    ctx.fillStyle = radar ? '#ffaf6d' : '#de6a36';
    ctx.fillRect(x - 1, -1.45 * h, 2, 2.9 * h);
  }
  ctx.restore();
}

/** The mountain trails, gravel pull-off and water route through the ridge. */
export function crownLinks(ctx: Ctx, k: number, radar: boolean): void {
  ctx.save();
  meltStream(ctx, k, radar);
  // A thin earth path leads from the seawall. Keep the boat route visible under it.
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i < HIGHLINE_PATH.length; i += 2) ctx.lineTo(HIGHLINE_PATH[i]!, HIGHLINE_PATH[i + 1]!);
  ctx.strokeStyle = radar ? '#274a46' : '#775d41';
  ctx.lineWidth = radar ? 8 : 6.2;
  ctx.stroke();
  ctx.strokeStyle = radar ? '#d5d2ae' : '#f7deaf';
  ctx.lineWidth = radar ? 5.4 : 4.5;
  ctx.stroke();

  // Follow the actual bay tapers, then lay the highway over the inner edge.
  ctx.beginPath();
  for (let s = OPAL_STATION - 48; s <= OPAL_STATION + 48; s += 2) {
    const p = crownPoint(s, -6 - opalApron(s));
    ctx.lineTo(p.x, p.z);
  }
  for (let s = OPAL_STATION + 48; s >= OPAL_STATION - 48; s -= 4) {
    const p = crownPoint(s, -CROWN_HALF + 1);
    ctx.lineTo(p.x, p.z);
  }
  ctx.closePath();
  ctx.fillStyle = radar ? '#8c826e' : '#d4c4a7';
  ctx.strokeStyle = radar ? '#3b4744' : '#836850';
  ctx.lineWidth = Math.min(1.3, 0.8 / k);
  ctx.fill();
  ctx.stroke();
  fallsPath(ctx, k, radar);
  if (k > 0.46) for (const p of peaks) summitMark(ctx, k, radar, p);
  ctx.beginPath();
  ctx.moveTo(cavernAxis(north), north);
  for (let z = north + 2; z < south; z += 2) ctx.lineTo(cavernAxis(z), z);
  ctx.lineTo(cavernAxis(south), south);
  ctx.strokeStyle = radar ? '#123445' : '#166a7e9c';
  ctx.lineWidth = radar ? 12 : 9;
  ctx.stroke();
  ctx.strokeStyle = radar ? '#71dfeb' : '#ccf4ef';
  ctx.lineWidth = Math.min(4, 2.2 / k);
  ctx.setLineDash([9, 5]);
  ctx.stroke();
  ctx.setLineDash([]);
  for (const z of [north, south]) {
    ctx.save();
    ctx.translate(cavernAxis(z), z);
    ctx.scale(1, z === north ? 1 : -1);
    ctx.beginPath();
    ctx.moveTo(9, -3);
    ctx.arc(0, 0, 9, 0, Math.PI);
    ctx.lineTo(-9, -3);
    ctx.strokeStyle = radar ? '#d7e6de' : '#fbf8eb';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.strokeStyle = radar ? '#3c8792' : '#234456';
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}
