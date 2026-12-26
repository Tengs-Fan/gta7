// Beyond Cedar Street the paths follow the mountain survey, outside the traffic graph.
// Each spur starts on its parent line. The Seawall loops and two paths meet at the pavilion.
import { dist2, type V2 } from '../core/math';
import { SEAWALL_PATH } from '../sim/activities/seawall';
import { COLUMNS, MARKET_BAY, QUAY, ROWS } from '../world/country/harbour';
import {
  BRIDGE_BOX, isKestrel, KESTREL_BOX, KESTREL_ROAD, KESTREL_TRAIL, LODGE, TURNAROUND, TURNOUTS,
} from '../world/country/kestrel';
import { FIREPLACE, PLATFORMS } from '../world/country/kestrelVenues';
import { isRavenHead, SUMMIT_TRAILS } from '../world/country/raven';
import { rectContains, rectCX } from '../world/layout';
import { lineLength, nearestOnLine, pointAt, subLine } from '../world/outline';

interface Line { xy: Float64Array; join?: Position }
interface Position { line: Line; s: number }

function spur(parent: Line, xy: Float64Array): Line {
  const { s } = nearestOnLine(parent.xy, xy[0]!, xy[1]!);
  const p = pointAt(parent.xy, s);
  const points = xy.slice();
  points[0] = p.x;
  points[1] = p.z;
  return { xy: points, join: { line: parent, s } };
}

const sea: Line = { xy: Float64Array.from(SEAWALL_PATH.flatMap(p => [p.x, p.z])) };
const lap = lineLength(sea.xy);
const cedar = { x: sea.xy[0]!, z: ROWS[0]! };
const marketTurn = { x: cedar.x, z: ROWS[1]! };
const neck = spur(sea, Float64Array.of(cedar.x, sea.xy[1]!, cedar.x, cedar.z));
const street: Position = { line: neck, s: lineLength(neck.xy) };
const cx = rectCX(BRIDGE_BOX);
const bridge = spur(sea, Float64Array.of(cx, BRIDGE_BOX.maxZ + 6, cx, BRIDGE_BOX.maxZ, cx, BRIDGE_BOX.minZ));
const walks = SUMMIT_TRAILS.map(path => spur(sea, path));
const pavilion = walks.map(line => ({ line, s: lineLength(line.xy) }));
const park = [sea, neck, bridge, ...walks];
const road = spur(bridge, KESTREL_ROAD);
const driveway = spur(road, Float64Array.of(-2720, -649, -2701, -649, -2701, -660));
const court = spur(road, Float64Array.of(TURNAROUND.x, -895, -2636, -894, -2633, -887));
const platform = (parent: Line, i: number, x: number, z: number, approach: number): Line => {
  const { exit, board } = PLATFORMS[i]!;
  return spur(parent, Float64Array.of(x, z, approach, z, exit.x, exit.z, board.x, board.z));
};
const mountain = [
  road, driveway, court,
  platform(driveway, 0, -2701, -649, -2692),
  platform(court, 1, -2633, -887, -2614),
  // Come to the hearth through the open south doorway, clear of the wings and the chimney.
  spur(court, Float64Array.of(-2633, -887, -2634, -865, LODGE.x, -865, FIREPLACE.x, FIREPLACE.z)),
  // The summit walk crosses the road just behind the lodge.
  spur(road, Float64Array.of(-2681, -895, ...KESTREL_TRAIL.slice(2))),
  ...TURNOUTS.map(p => spur(road, Float64Array.of(p.x, p.z, p.x, p.z))),
];

function nearest(lines: Line[], p: V2): Position {
  let best = Infinity, line = lines[0]!, s = 0;
  for (const candidate of lines) {
    const point = nearestOnLine(candidate.xy, p.x, p.z);
    if (point.d < best) {
      best = point.d;
      line = candidate;
      s = point.s;
    }
  }
  return { line, s };
}

function locate(p: V2): Position | null {
  if (p.x > KESTREL_BOX.maxX || p.z >= cedar.z) return null;
  if (rectContains(BRIDGE_BOX, p.x, p.z)) return nearest([bridge], p);
  if (isKestrel(p.x, p.z)) return nearest(mountain, p);
  if (Math.abs(p.x - cedar.x) < 8 && p.z >= sea.xy[1]!) return nearest([neck], p);
  if (isRavenHead(p.x, p.z)) return nearest(park, p);
  return null;
}

function append(out: V2[], p: V2): void {
  const last = out.at(-1);
  if (!last || Math.abs(last.x - p.x) + Math.abs(last.z - p.z) > 0.01) out.push(p);
}

function span(out: V2[], line: Line, a: number, b: number): void {
  const p = subLine(line.xy, Math.min(a, b), Math.max(a, b));
  for (let i = 0; i < p.length; i += 2) {
    const k = b >= a ? i : p.length - 2 - i;
    append(out, { x: p[k]!, z: p[k + 1]! });
  }
}

function chain(at: Position): Position[] {
  const path = [at];
  while (at.line.join) {
    at = at.line.join;
    path.push(at);
  }
  return path;
}

// Leave the approach on its first common line with the destination, then head down
// the destination spurs in the opposite order. Avoid a U-turn for a small saving.
function follow(out: V2[], from: Position, to: Position, heading?: number): void {
  const up = chain(from), down = chain(to);
  let a = up.pop()!, b = down.pop()!;
  while (up.length && down.length && up.at(-1)!.line === down.at(-1)!.line) {
    a = up.pop()!;
    b = down.pop()!;
  }
  for (const p of up) span(out, p.line, p.s, 0);
  if (a.line === sea) {
    const direct = Math.abs(a.s - b.s);
    let penalty = 0;
    if (heading !== undefined && from.line === sea) {
      const { dx, dz } = pointAt(sea.xy, a.s);
      const forward = dx * Math.sin(heading) + dz * Math.cos(heading);
      penalty = forward * (b.s - a.s) < 0 ? 40 : -40;
    }
    if (direct + penalty > lap - direct) {
      span(out, sea, a.s, a.s < b.s ? 0 : lap);
      a = { line: sea, s: a.s < b.s ? lap : 0 };
    }
  }
  span(out, a.line, a.s, b.s);
  for (const p of down.reverse()) span(out, p.line, 0, p.s);
}

// If either pin is on a Raven Head walk, compare its usual exit onto the Seawall
// with going over the top. Both walks end under the same roof. Through traffic
// stays on the paved loop, never across the gravel or the bluff.
function throughPark(out: V2[], from: Position, to: Position, heading?: number): void {
  const a = walks.indexOf(from.line), b = walks.indexOf(to.line);
  if (a === b) return follow(out, from, to, heading);
  const coast: V2[] = [], hill: V2[] = [];
  follow(coast, from, to, heading);
  if (a < 0) follow(hill, from, pavilion[1 - b]!, heading);
  else span(hill, from.line, from.s, pavilion[a]!.s);
  if (b < 0) follow(hill, pavilion[1 - a]!, to);
  else span(hill, to.line, pavilion[b]!.s, to.s);
  const metres = (path: V2[]) => path.reduce((sum, p, i) =>
    i ? sum + dist2(path[i - 1]!.x, path[i - 1]!.z, p.x, p.z) : sum, 0);
  for (const p of metres(hill) < metres(coast) ? hill : coast) append(out, p);
}

type Streets = (a: V2, b: V2, heading?: number, onStreet?: boolean) => V2[];

// Once past Inlet St the player is back on the traffic graph. The market bay is
// mid-block, so replanning to its nearest junction would overshoot it by 30 m.
function marketArrival(from: V2, to: V2): V2[] | null {
  if (!rectContains(QUAY, from.x, from.z) || dist2(to.x, to.z, MARKET_BAY.x, MARKET_BAY.z) > MARKET_BAY.radius) return null;
  const route = [from];
  const onPacific = Math.abs(from.z - marketTurn.z) <= 5 && from.x >= COLUMNS[0]! && from.x <= marketTurn.x + 5;
  if (!onPacific) {
    if (from.z < cedar.z || from.z > marketTurn.z || Math.abs(from.x - cedar.x) > 5) return null;
    route.push(marketTurn);
  }
  if (Math.abs(to.z - marketTurn.z) > 5) route.push({ x: to.x, z: marketTurn.z });
  route.push(to);
  return route;
}

export function kestrelDirections(from: V2, to: V2, streets: Streets, heading?: number): V2[] | null {
  const a = locate(from), b = locate(to);
  if (!a && !b) return marketArrival(from, to);
  const result: V2[] = [];
  if (!a) for (const p of streets(from, cedar, heading, rectContains(QUAY, from.x, from.z))) append(result, p);
  else append(result, from);
  throughPark(result, a ?? street, b ?? street, heading);
  if (!b) {
    // The quay is two-way. Route from the market's lane to avoid driving past it
    // to the nearest junction, then reversing 30 m back to the loading bay.
    const leg = rectContains(QUAY, to.x, to.z) ? streets(to, cedar, undefined, true).reverse() : streets(cedar, to);
    for (const p of leg) append(result, p);
  } else append(result, to);
  // A snapped endpoint may have landed within a centimetre of the actual pin.
  result[result.length - 1] = to;
  return result;
}
