// Westwind's piers connect to the streets at a right angle. Walking straight
// from the last junction to the aircraft would cut across open water.
import { dist2, type V2 } from '../core/math';
import { DOWNTOWN_PACIFIC, HARBOUR_FRONT } from '../world/country/downtown';
import { CEDAR_PIER, CEDAR_PIER_HEAD } from '../world/country/harbour';
import { rectContains, rectCZ, type CityLayout } from '../world/layout';
import { lineLength, nearestOnLine, subLine } from '../world/outline';
import { COASTAL_STOPS, hasSoundline } from '../world/coastalFerry';
import { VALLEY_APPROACH } from '../world/ferryTerminals';
import { WESTWIND } from '../world/westwind';

const azur = WESTWIND[0].name;
const pacific = { x: DOWNTOWN_PACIFIC.pts[0]!, z: DOWNTOWN_PACIFIC.pts[1]! };
const gap = (a: V2, b: V2) => dist2(a.x, a.z, b.x, b.z);

// Each Soundline gate has a surveyed walking line to a real street.
// Stay between two containers at Seaview, on the long trestle in
// Les Collines and on the east side of Expo Boulevard at Tideglass.
const [east, valley, west] = COASTAL_STOPS;
const approaches = [
  Float64Array.of(east.x, 526, east.x, east.z - 11),
  Float64Array.of(...VALLEY_APPROACH, valley.x, valley.z - 12),
  Float64Array.of(-3178, west.z, west.x - 12, west.z),
];

function along(line: Float64Array, a: V2, b: V2): V2[] {
  const start = nearestOnLine(line, a.x, a.z).s;
  const end = nearestOnLine(line, b.x, b.z).s;
  const xy = subLine(line, Math.min(start, end), Math.max(start, end));
  const way: V2[] = [];
  for (let i = 0; i < xy.length; i += 2) way.push({ x: xy[i]!, z: xy[i + 1]! });
  if (start > end) way.reverse();
  return way;
}

export function ferryHead(x: number, z: number): boolean {
  return COASTAL_STOPS.some(s => Math.abs(x - s.x) < 14 && Math.abs(z - s.z) < 14);
}

export function pierHead(x: number, z: number): boolean {
  // The speedboat and floatplane are only twelve metres apart on Cedar Pier.
  return ferryHead(x, z) || rectContains(CEDAR_PIER_HEAD, x, z) || dist2(x, z, WESTWIND[0].x, WESTWIND[0].z) < 25;
}

type Pier = string | Float64Array;
function pierAt(city: CityLayout, p: V2): Pier | undefined {
  if (hasSoundline(city)) for (const way of approaches) {
    const { d, s } = nearestOnLine(way, p.x, p.z);
    if (s > 6 && d < 6) return way;
  }
  for (const { name, rect } of city.decks) {
    if (name !== azur && name !== CEDAR_PIER) continue;
    if (rectContains(rect, p.x, p.z)) return name;
    // Include the short approach across the beach, up to the foot of the deck.
    if (name === azur && rect.minX < WESTWIND[0].x && p.x >= rect.minX - 23 && p.x < rect.minX &&
        Math.abs(p.z - rectCZ(rect)) <= 6) return name;
  }
  return undefined;
}

// Starting from a deck, follow its middle to the road. Include every suitable
// exit so that either end of Shore Drive can be used, depending on the trip.
function exits(city: CityLayout, pier: Pier | undefined, p: V2, other: V2): V2[][] {
  if (!pier) return [[p]];
  if (typeof pier !== 'string') return [[p, ...along(pier, p, { x: pier[0]!, z: pier[1]! })]];
  const deck = city.decks.find(d => d.name === pier)!;
  const z = rectCZ(deck.rect);
  const middle = { x: p.x, z };
  if (pier === CEDAR_PIER) {
    const mouth = { x: HARBOUR_FRONT, z };
    if (other.x <= pacific.x && other.x >= mouth.x && Math.abs(other.z - z) <= 10) return [[p, middle, mouth, other]];
    return [[p, middle, mouth, pacific]];
  }

  // The boardwalk meets Shore Drive halfway down a long bend. Stay on that bend
  // when the radar recalculates while the player walks along it.
  const pts = city.streets.find(s => s.line === city.vLines.at(-1) && s.pts[1]! <= z && s.pts.at(-1)! >= z)!.pts;
  const turn = nearestOnLine(pts, deck.rect.minX, z).s;
  const here = nearestOnLine(pts, other.x, other.z);
  const onto = (s: number) => {
    const xy = subLine(pts, Math.min(s, turn), Math.max(s, turn));
    const road: V2[] = [];
    for (let i = 0; i < xy.length; i += 2) road.push({ x: xy[i]!, z: xy[i + 1]! });
    const walk = p.x < deck.rect.minX ? [p] : [p, middle];
    return [...walk, ...(s < turn ? road.reverse() : road)];
  };
  return here.d < 14 ? [[...onto(here.s), other]] : [onto(0), onto(lineLength(pts))];
}

export function pierDirections(city: CityLayout, from: V2, to: V2, connect: (a: V2, b: V2) => V2[]): V2[] | null {
  const a = pierAt(city, from), b = pierAt(city, to);
  if (!a && !b) return null;
  if (a && a === b) {
    if (typeof a !== 'string') return gap(from, to) < 10 ? [from, to]
      : [from, ...along(a, from, to).filter(p => gap(from, p) > 0.01 && gap(to, p) > 0.01), to];
    if (Math.abs(from.x - to.x) < 1) return [from, to];
    const { rect } = city.decks.find(d => d.name === a)!;
    const z = rectCZ(rect);
    const via = (p: V2) => p.z === z || (a === azur && p.x < rect.minX) ? [] : [{ x: p.x, z }];
    return [from, ...via(from), ...via(to), to];
  }
  const starts = exits(city, a, from, to), ends = exits(city, b, to, from);
  let shortest = Infinity, path: V2[] = [];
  for (const start of starts) for (const end of ends) {
    const x = start.at(-1)!, y = end.at(-1)!;
    const road = gap(x, y) < 0.01 ? [] : connect(x, y);
    const route = [...start, ...road.slice(1, -1), ...end.slice().reverse()];
    const metres = route.reduce((sum, p, i) => i ? sum + gap(route[i - 1]!, p) : sum, 0);
    if (metres < shortest) {
      shortest = metres;
      path = route;
    }
  }
  return path.filter((p, i) => !i || gap(path[i - 1]!, p) > 0);
}
