// Where people go off the street: the ways across City Hall's square, through the old distillery's lane, round the market
// hall, and round the harbour's quays (StreetPlan.quays), and what there is to do there. All of it follows from the layout,
// so a plan without such a place has none of it. sidewalks.ts joins the ways to the pavements; sim/pavements.ts says how
// many people each has and when, sim/streetLife.ts who stops at what.

import type { CharacterAct } from '../sim/entities';
import { localX, localZ, toWorld, worldHeading, type Frame } from './frame';
import type { CityLayout } from './layout';
import type { Sight } from './sights';
import type { Quay } from './streets';

export type SquareUse = Quay['use'] | 'plaza' | 'hall' | 'lane';

/** A way people walk, in the world, and which of its ends lead on to the nearest pavement. Ways with a point in common meet there. */
export interface Way {
  use: SquareUse;
  pts: ReadonlyArray<readonly [x: number, z: number]>;
  from: boolean;
  to: boolean;
}

/** Somewhere to stop: to stand with one's back to a wall (`lean`), to look at something, to take a picture of it (`film`), or for two or three to talk. */
export interface Stop {
  use: SquareUse;
  act: Extract<CharacterAct, 'lean' | 'film' | 'none'> | 'talk';
  x: number;
  z: number;
  yaw: number;
}

/** A stone seat: a stretch of the pool's edge or of one of the square's benches, its middle, the way one sits on it, and how long it is. */
export interface StoneSeat {
  x: number;
  z: number;
  rot: number;
  long: number;
}

type P = readonly [number, number];

/** The square before the city hall (its frame: z out to the avenue): across it, in from the avenue, along the pool, before the doors. */
const PLAZA: ReadonlyArray<{ pts: readonly P[]; from?: true; to?: true }> = [
  { pts: [[-23.5, 45.6], [-16.3, 45.6], [8, 45.6], [30, 45.6]], from: true, to: true },
  { pts: [[-20, 65], [-20, 52], [-16.3, 45.6]], from: true },
  { pts: [[10, 55], [8, 45.6]], from: true },
  { pts: [[-23.5, 45.6], [-23.5, 32], [-23.5, 19.6]] },
  { pts: [[-16.3, 45.6], [-16.3, 32], [-16.3, 19.6]] },
  { pts: [[-27.5, 19.6], [-23.5, 19.6], [-16.3, 19.6], [-5, 15], [12, 15], [31, 15]], from: true, to: true },
];
/** Pictures are taken from the avenue's side and across the pool, of the towers behind it. */
const PICTURES: readonly P[] = [[-7.5, 43.2], [1, 43.8], [11.5, 43.4], [21, 43.2], [-21.4, 47.6], [-13.6, 18.2]];
const TALKS: readonly P[] = [[-20.2, 22.6], [3.5, 17.6], [15.5, 47.9], [-9.5, 47.8], [20.5, 17.8], [25.5, 47.8]];

/** Round the market hall (its frame: z out to its front). */
const HALL: typeof PLAZA = [
  { pts: [[-17.6, 32.6], [-17.6, 11], [-17.6, -11], [-17.6, -35], [0, -38.5], [17.6, -35], [17.6, -11], [17.6, 11], [17.6, 32.6]], from: true, to: true },
  { pts: [[-17.6, -35], [-29, -38.5]], to: true },
];
/** Its walls stand this far to either side; one looks at what lies under the awnings from so far out. */
const HALL_SIDE = 14.5;
const LOOK_OUT = 0.95;

const facing = (from: P, to: P): number => Math.atan2(to[0] - from[0], to[1] - from[1]);

const inFrame = (f: Frame, use: SquareUse, ways: typeof PLAZA): Way[] =>
  ways.map(({ pts, from, to }) => ({ use, from: !!from, to: !!to, pts: pts.map(([x, z]) => { const p = toWorld(f, x, z); return [p.x, p.z] as const; }) }));

/** The way between two of a row of bollards nearest to `at`. */
function gap(row: readonly number[], at: number): number {
  const s = [...row].sort((a, b) => a - b);
  const mids = s.slice(1).map((z, i) => (z + s[i]!) / 2);
  return mids.reduce((m, z) => (Math.abs(z - at) < Math.abs(m - at) ? z : m));
}

/** The distillery's lane: two lines of people down it, and the ways in from the river's side and between the sheds. */
function laneWays(L: CityLayout): Way[] {
  const d = L.distillery;
  if (!d) return [];
  const { lane, ways: [yard, between], bollards } = d;
  const mid = (lane.minX + lane.maxX) / 2;
  const ends = bollards.filter(([x, z]) => x > lane.minX && x < lane.maxX && z < lane.minZ + 2).map(([x]) => x);
  // (Past the yard's bench, which stands in its middle.)
  const zy = gap(bollards.filter(([x]) => x > lane.maxX + 1).map(([, z]) => z), (yard!.minZ + yard!.maxZ) / 2 - 3);
  const zg = between!.minZ + 0.9;
  const at = [lane.minZ + 6, lane.minZ + (lane.maxZ - lane.minZ) * 0.16, zg, zy, lane.minZ + (lane.maxZ - lane.minZ) * 0.78, lane.maxZ - 6];
  const line = (side: number): P[] => {
    const end = gap(ends, mid + side);
    return [[end, lane.minZ - 1], [end, lane.minZ + 2.4], ...at.map((z): P => [mid + side * 1.4, z]), [end, lane.maxZ - 2.4], [end, lane.maxZ + 1]];
  };
  return inFrame(d.frame, 'lane', [
    { pts: line(-1), from: true, to: true },
    { pts: line(1), from: true, to: true },
    { pts: [[yard!.maxX + 1, zy], [mid + 1.4, zy], [mid - 1.4, zy]], from: true },
    { pts: [[between!.minX - 1, zg], [mid - 1.4, zg], [mid + 1.4, zg]], from: true },
  ]);
}

/** The ways off the street, on a plan that has such places. */
export function squareWays(L: CityLayout): Way[] {
  const at = (id: Sight['id']) => L.sights.find((s) => s.id === id)?.frame;
  const [hall, market] = [at('hall'), at('market')];
  return [
    ...(L.plan.quays ?? []).flatMap(({ stroll, use }): Way[] => (stroll ? [{ use, pts: stroll, from: true, to: true }] : [])),
    ...(hall ? inFrame(hall, 'plaza', PLAZA) : []),
    ...(market ? inFrame(market, 'hall', HALL) : []),
    ...laneWays(L),
  ];
}

/** Where people stop there. */
export function squareStops(L: CityLayout): Stop[] {
  const out: Stop[] = [];
  const add = (f: Frame, use: SquareUse, act: Stop['act'], [x, z]: P, to: P) => out.push({ use, act, ...toWorld(f, x, z), yaw: worldHeading(f, facing([x, z], to)) });
  for (const { id, frame: f } of L.sights) {
    if (id === 'hall') {
      for (const p of PICTURES) add(f, 'plaza', 'film', p, [0, -21]);
      for (const p of TALKS) add(f, 'plaza', 'talk', p, [0, 0]);
    } else if (id === 'market') {
      for (const side of [-1, 1]) {
        for (let z = -27; z <= 27; z += 4.5) add(f, 'hall', 'none', [side * (HALL_SIDE + LOOK_OUT), z], [0, z]);
        for (const z of [-22, 0, 24]) add(f, 'hall', 'talk', [side * 19.6, z], [0, z]);
      }
    }
  }
  const d = L.distillery;
  if (d) {
    const { lane } = d;
    const [mid, long] = [(lane.minX + lane.maxX) / 2, lane.maxZ - lane.minZ];
    const z = (t: number) => lane.minZ + long * t;
    const wall = (lane.maxX - lane.minX) / 2 - 0.42;
    for (const [side, t] of [[1, 0.09], [-1, 0.28], [1, 0.42], [-1, 0.55], [-1, 0.76], [1, 0.95]] as const) add(d.frame, 'lane', 'lean', [mid + side * wall, z(t)], [mid, z(t)]);
    for (const [side, t] of [[-1, 0.12], [1, 0.25], [1, 0.5], [-1, 0.68], [1, 0.77], [-1, 0.95]] as const) add(d.frame, 'lane', 'talk', [mid + side * 2.4, z(t)], [mid, z(t)]);
    for (const t of [0.03, 0.97]) add(d.frame, 'lane', 'film', [mid, z(t)], [mid, z(0.5)]);
    add(d.frame, 'lane', 'film', [mid + 6.5, z(0.55)], [d.chimney.x, d.chimney.z]);
  }
  return out;
}

/** What of the square before the city hall one can sit on, in lengths for two or three. */
export function stoneSeats(L: CityLayout): StoneSeat[] {
  const hall = L.sights.find((s) => s.id === 'hall');
  if (!hall) return [];
  const PIECE = 3.6;
  return hall.solids.filter((s) => s.tag === 'bench').flatMap(({ frame: f, rect: r }) => {
    const [w, d] = [r.maxX - r.minX, r.maxZ - r.minZ];
    const alongX = w > d;
    const long = Math.max(w, d);
    const n = Math.max(1, Math.floor(long / PIECE));
    const there = toWorld(f, 0, 0);
    // On a bench one looks at the pool, on the pool's edge away from it.
    const lx = localX(hall.frame, there.x, there.z);
    const lz = localZ(hall.frame, there.x, there.z);
    const way = alongX ? (lz > 30 ? 0 : Math.PI) : lx < -15 ? Math.PI / 2 : lx < 8 ? -Math.PI / 2 : Math.PI / 2;
    return Array.from({ length: n }, (_, i): StoneSeat => {
      const s = -long / 2 + ((i + 0.5) * long) / n;
      return { ...toWorld(f, alongX ? s : 0, alongX ? 0 : s), rot: worldHeading(f, way), long: long / n };
    });
  });
}
