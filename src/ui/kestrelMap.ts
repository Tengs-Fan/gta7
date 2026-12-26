// The Mount Kestrel sheet. Terrain, trail, switchbacks and lift towers all come from the
// playable survey. Only the paper sheet gets the detailed slope wash and downhill strokes.
import {
  BRIDGE_BOX, BRIDGE_CHANNEL, KESTREL, KESTREL_BOX, KESTREL_BRIDGE, KESTREL_HALF, KESTREL_ROAD, KESTREL_STEP,
  KESTREL_WALKS, kestrelContours, kestrelGround, LODGE, LODGE_PAD, SUMMIT, TRAM_PADS, TRAM_STOPS,
  tramPoint, TURNAROUND, TURNOUTS,
} from '../world/country/kestrel';
import { KESTREL_VIEWPOINTS } from '../world/country/kestrelSafety';
import { LIFT_ANGLE, PYLONS, TRACK } from '../world/country/kestrelVenues';
import { subLine } from '../world/outline';
import { mkRect, rectCX, type Rect } from '../world/layout';
import type { Ctx, NamedRun, PlaceName } from './cityMap';
import { mountainRelief, summitMark } from './mountainMap';
import { roof } from './westernRoofs';

const { minX, minZ, maxX } = KESTREL_BOX;
const bridgeX = rectCX(BRIDGE_BOX);
const join = BRIDGE_BOX.maxZ + 6; // Up to Raven Head's Seawall path.
const [lower] = TRAM_STOPS;

// Include the 28 m shoal and the bridge all the way down to the Seawall path.
export function kestrelVisible(canvas: HTMLCanvasElement, t: DOMMatrix): boolean {
  return (maxX + 28) * t.a + t.e >= 0 && (minX - 28) * t.a + t.e < canvas.width &&
    (join + 6) * t.d + t.f >= 0 && (minZ - 28) * t.d + t.f < canvas.height;
}

export function kestrelNames(): PlaceName[] {
  return [
    { text: KESTREL, x: -3518, z: -846, size: 15, kind: 'region', from: 0, until: 0.64 },
    { text: KESTREL, x: SUMMIT.x, z: SUMMIT.z - 29, size: 14, kind: 'district', from: 0.64 },
    { text: SUMMIT.y + ' m', x: SUMMIT.x - 21, z: SUMMIT.z + 1, size: 12, kind: 'place', from: 1.25 },
    { text: 'Kestrel Lodge', x: LODGE.x - 14, z: LODGE.z + 26, size: 13, kind: 'place', from: 0.84 },
    ...KESTREL_VIEWPOINTS.map((p, i): PlaceName => ({
      text: p.name, x: p.x + (i ? 1 : -1) * 24, z: p.z - 22, size: 12, kind: 'place', from: 1.1,
    })),
    { text: 'Sky Tram', x: lower.x + 41, z: lower.z - 17, size: 12, kind: 'place', from: 0.98, color: '#285653' },
  ];
}

export function kestrelRuns(): NamedRun[] {
  // Letter the long traverses away from the bends, the cable and the crossing to the summit trail.
  const traverse = (s: number, from: number): NamedRun => ({
    name: 'Switchback Road', avenue: false, width: KESTREL_HALF * 2, from, pts: subLine(KESTREL_ROAD, s, s + 144),
  });
  return [
    { name: KESTREL_BRIDGE, avenue: false, width: KESTREL_HALF * 2, from: 0.65, pts: [bridgeX, join, bridgeX, BRIDGE_BOX.minZ] },
    traverse(338, 0.78), traverse(794, 1.7), traverse(1263, 0.78),
  ];
}

function trace(ctx: Ctx, points: ArrayLike<number>): void {
  ctx.moveTo(points[0]!, points[1]!);
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i]!, points[i + 1]!);
}

export const kestrelRelief = mountainRelief(KESTREL_BOX, KESTREL_STEP, kestrelGround, kestrelContours);

function rect(ctx: Ctx, b: Rect): void {
  ctx.rect(b.minX, b.minZ, b.maxX - b.minX, b.maxZ - b.minZ);
}

/** Kestrel Bridge has red steel ribs along the open channel. Leave the deck clear for directions. */
function bridge(ctx: Ctx, k: number, radar: boolean): void {
  const b = BRIDGE_BOX;
  const { minZ: north, maxZ: south } = BRIDGE_CHANNEL;
  const w = b.maxX - b.minX;
  ctx.fillStyle = radar ? '#011c2b' : '#2d5c6e66';
  ctx.fillRect(b.minX + 4, north, w, south - north);
  ctx.fillStyle = radar ? '#637584' : '#d4c9b3';
  ctx.fillRect(b.minX, b.minZ, w, join - b.minZ);
  ctx.fillStyle = radar ? '#d58461' : '#a43e2a';
  for (const x of [b.minX, b.maxX]) {
    const width = Math.min(2.4, Math.max(1.2, 1.35 / k));
    ctx.fillRect(x - width / 2, north - 5, width, south - north + 10);
    for (const z of [north - 5, south + 5]) ctx.fillRect(x - 1.7, z - 2.2, 3.4, 4.4);
  }
}

function skyTram(ctx: Ctx, k: number, radar: boolean): void {
  const paint = radar ? '#56c6bc' : '#076e70';
  const halo = radar ? '#17353c' : '#f0f0dc';
  // A single line reads best on the radar. At close scale separate the uphill and downhill ropes.
  const twin = !radar && k >= 1.45;
  const width = twin ? Math.max(0.65, 1.6 / k) : Math.min(3, Math.max(1.35, 1.9 / k));
  ctx.beginPath();
  for (const offset of twin ? [-TRACK, TRACK] : [0]) {
    const a = tramPoint(0, offset), b = tramPoint(1, offset);
    ctx.moveTo(a.x, a.z);
    ctx.lineTo(b.x, b.z);
  }
  ctx.strokeStyle = halo;
  ctx.lineWidth = 2.2 * width;
  ctx.stroke();
  ctx.strokeStyle = paint;
  ctx.lineWidth = width;
  ctx.stroke();
  for (const { t, frame } of PYLONS) {
    const a = tramPoint(t, -4.5), b = tramPoint(t, 4.5);
    ctx.beginPath();
    ctx.moveTo(a.x, a.z);
    ctx.lineTo(b.x, b.z);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(frame.x, frame.z, 2.5, 0, Math.PI * 2);
    ctx.fillStyle = halo;
    ctx.fill();
    ctx.stroke();
  }
}

export function kestrelLinks(ctx: Ctx, k: number, radar: boolean): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  bridge(ctx, k, radar);
  ctx.beginPath();
  rect(ctx, LODGE_PAD);
  for (const pad of TRAM_PADS) rect(ctx, pad);
  rect(ctx, mkRect(-3418, -891, -3382, -866));
  ctx.fillStyle = radar ? '#676c67' : '#d5c5aa';
  ctx.fill();

  // Outline the paved areas first so no seam cuts across a turnout or either end of the bridge.
  const width = Math.max(2.1 / k, KESTREL_HALF * 2);
  const edge = Math.min(1.35, 0.93 / k);
  for (const fill of [false, true]) {
    const colour = fill ? (radar ? '#b5c3c6' : '#fff3d6') : (radar ? '#172936' : '#836637');
    ctx.strokeStyle = ctx.fillStyle = colour;
    ctx.lineWidth = 2 * edge;
    ctx.beginPath();
    for (const [i, bay] of TURNOUTS.entries()) {
      const side = i ? 1 : -1;
      ctx.moveTo(bay.x - 19 * side, bay.z - 19);
      for (const [u, v] of [[-5.5, -19], [6, -9], [6, 9], [-5.5, 19], [-19, 19]] as const) ctx.lineTo(bay.x + u * side, bay.z + v);
      ctx.closePath();
    }
    rect(ctx, mkRect(-3489, -652.7, -3467, -645.3));
    rect(ctx, mkRect(-3472, -663, -3466, -645));
    ctx.moveTo(TURNAROUND.x + TURNAROUND.r, TURNAROUND.z);
    ctx.arc(TURNAROUND.x, TURNAROUND.z, TURNAROUND.r, 0, 2 * Math.PI);
    if (fill) ctx.fill();
    else ctx.stroke();
    ctx.lineCap = fill ? 'round' : 'butt';
    ctx.lineWidth = width + (fill ? 0 : 2 * edge);
    ctx.beginPath();
    ctx.moveTo(bridgeX, join);
    for (let i = 0; i < KESTREL_ROAD.length; i += 2) ctx.lineTo(KESTREL_ROAD[i]!, KESTREL_ROAD[i + 1]!);
    ctx.stroke();
  }

  // A narrow dashed footpath beyond the turning circle. The summit spot is a survey triangle.
  ctx.beginPath();
  for (const path of KESTREL_WALKS) trace(ctx, path);
  ctx.strokeStyle = radar ? '#254446' : '#fffbed';
  ctx.lineWidth = Math.max(3.5, 2.1 / k);
  ctx.stroke();
  ctx.setLineDash([4, 3]);
  ctx.lineWidth = Math.max(1.6, 1.1 / k);
  ctx.strokeStyle = radar ? '#b1cbc1' : '#884931';
  ctx.stroke();
  ctx.setLineDash([]);
  summitMark(ctx, k, radar, SUMMIT);

  skyTram(ctx, k, radar);
  // The walk between the two tram platforms follows the cable, with the canopy across it.
  for (const stop of TRAM_STOPS) {
    ctx.save();
    ctx.translate(stop.x, stop.z);
    ctx.rotate(-LIFT_ANGLE);
    if (radar) {
      ctx.fillStyle = '#367c7a';
      ctx.fillRect(-7.55, -6.35, 15.1, 12.7);
    } else roof(ctx, mkRect(-7.55, -6.35, 7.55, 6.35), k, 8, '#236864', true);
    ctx.restore();
  }
  ctx.translate(LODGE.x, LODGE.z);
  if (radar) {
    ctx.fillStyle = '#63938c';
    ctx.fillRect(-15, -8, 30, 16);
  } else {
    // Three north-south gables. The chimney stands on the rear of the high middle ridge.
    roof(ctx, mkRect(-15, -8, 15, 8), k, 11.4, '#345655');
    for (const x of [-10.1, 0, 10.1]) {
      // The central roof widens a little towards the sea.
      const depth = x ? 9 : 9.6;
      for (const side of [-1, 1]) {
        const a = x + 5.05 * side;
        const b = a + (x ? -Math.sign(x) : side) * 0.8;
        ctx.beginPath();
        ctx.moveTo(x, -depth);
        ctx.lineTo(a, -8);
        ctx.lineTo(b, 8);
        ctx.lineTo(x, depth);
        ctx.fillStyle = side < 0 ? '#789685' : '#375956';
        ctx.fill();
      }
      ctx.fillStyle = '#ddb67e';
      ctx.fillRect(x - 0.23, -depth, 0.46, depth * 2);
    }
    ctx.fillStyle = '#443d3b';
    ctx.fillRect(-1.1, -7.7, 2.2, 1.4);
  }
  ctx.restore();
}
