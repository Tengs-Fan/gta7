// Westwind's piers connect to the streets at a right angle. Walking straight
// from the last junction to the aircraft would cut across open water.
import { dist2, type V2 } from '../core/math';
import { CEDAR_PIER, CEDAR_PIER_HEAD, COLUMNS, QUAY, ROWS } from '../world/country/harbour';
import { rectContains, rectCZ, type CityLayout } from '../world/layout';
import { lineLength, nearestOnLine, subLine } from '../world/outline';
import { WESTWIND } from '../world/westwind';

const azur = WESTWIND[0].name;
const pacific = { x: COLUMNS[0]!, z: ROWS[1]! };
const gap = (a: V2, b: V2) => dist2(a.x, a.z, b.x, b.z);

export function pierHead(x: number, z: number): boolean {
  // The speedboat and floatplane are only twelve metres apart on Cedar Pier.
  return rectContains(CEDAR_PIER_HEAD, x, z) || dist2(x, z, WESTWIND[0].x, WESTWIND[0].z) < 25;
}

function pierAt(city: CityLayout, p: V2): string | undefined {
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
function exits(city: CityLayout, pier: string | undefined, p: V2, other: V2): V2[][] {
  if (!pier) return [[p]];
  const deck = city.decks.find(d => d.name === pier)!;
  const z = rectCZ(deck.rect);
  const middle = { x: p.x, z };
  if (pier === CEDAR_PIER) {
    const mouth = { x: QUAY.minX, z };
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
