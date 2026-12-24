// The city's landmarks: the concrete tower with its pod, the city hall, the domed stadium, the flatiron with its painted wall, the
// market hall and the castle on the hill. A plan names the block each stands on and the street
// it fronts (StreetPlan.sights); here is the ground it needs, what of it is solid and where one can walk on it. Their models are
// scripts/assets/landmarks/models.py, whose measures these are: x to the right as one stands before it, z out to the street
// (the models' -y), heights from the pavement. render/city/sightView.ts draws them.

import type { ColliderTag } from './colliders';
import { CURB_H } from './constants';
import { frameAt, localX, localZ, rectCentre, toWorld, type Frame, type PlanRect } from './frame';
import type { Rect, Side } from './layout';

export type SightId = 'tower' | 'hall' | 'dome' | 'flatiron' | 'market' | 'castle';

export interface SightPlan {
  id: SightId;
  bi: number;
  bj: number;
  front: Side;
}

/** A box about its frame's origin, or a drum as wide as the box (`round`), between two heights of the world. */
export interface SightSolid {
  frame: Frame;
  rect: Rect;
  round: boolean;
  y0: number;
  y1: number;
  tag: ColliderTag;
}

export interface Sight {
  id: SightId;
  /** Its own frame: the origin in the middle of its ground, z out to the street. */
  frame: Frame;
  /** The height of the ground it stands on. */
  y: number;
  ground: PlanRect;
  solids: SightSolid[];
}

type Spot = readonly [x: number, z: number];

/** What the map calls each, the ground it needs along its street and away from it (m), whether it has the block to itself, whether it stands in the sharpest corner of its block, how far to either side of its front's middle no tree stands before it, and what the city puts on it and before it: open spots, trees, lamps, raised beds (from x0 to x1, `deep` out from z). */
export const SIGHTS: Readonly<Record<SightId, { name: string; wide: number; deep: number; alone: boolean; corner?: true; open: number; spots: readonly Spot[]; trees: readonly Spot[]; lamps: readonly Spot[]; beds: ReadonlyArray<{ x0: number; x1: number; z: number; deep: number }> }>> = {
  tower: { name: 'Halcyon Tower', wide: 44, deep: 44, alone: false, open: 6, spots: [], trees: [], lamps: [], beds: [] },
  hall: {
    name: 'City Hall',
    wide: 66,
    deep: 93,
    alone: true,
    open: 0,
    spots: [[-23.5, 31], [0, 15]],
    // Three on each side of the square; the others on the paving that widens before it where the avenue runs aslant, a way open between them.
    trees: [[-31.3, 37.5], [-31.3, 24], [30.6, 41], [30.6, 31], [30.6, 21], [-10, 51.7], [-1, 51.7], [-8.5, 58.7], [-30, 51.7], [-30, 58.7], [-30, 67.2]],
    lamps: [[-30.8, 30.7], [-30.8, 18], [30.4, 36], [30.4, 26], [-15.5, 54.8], [-24.5, 63]],
    beds: [{ x0: -13, x1: 5, z: 50.5, deep: 2.4 }, { x0: -13, x1: -4.5, z: 57.5, deep: 2.4 }, { x0: -33, x1: -27, z: 50.5, deep: 2.4 }, { x0: -33, x1: -27, z: 57.5, deep: 2.4 }, { x0: -33, x1: -27, z: 66, deep: 2.4 }],
  },
  // On the ground the generator gives the bowl; its trees and beds on the forecourt towards the water, none before its porch, the tower or the bus stop.
  dome: { name: 'Halcyon Dome', wide: 107.4, deep: 74, alone: false, open: 17, spots: [[0, 45]],
    trees: [-48, -38, -28, -18, 18, 28, 38, 48].flatMap((x): Spot[] => [[x, 40], [x + (x < 0 ? 5 : -5), 46.5]]).filter(([x]) => Math.abs(x) >= 18),
    lamps: [[-43, 44.5], [-23, 44.5], [23, 44.5], [43, 44.5], [-68, 44], [-100, 40]],
    beds: [{ x0: -47, x1: -18, z: 41.6, deep: 1.7 }, { x0: 18, x1: 47, z: 41.6, deep: 1.7 }] },
  flatiron: { name: 'Heron Corner', wide: 32, deep: 60, alone: false, corner: true, open: 0, spots: [], trees: [[-13, -26], [13, -26]], lamps: [[0, -25]], beds: [{ x0: -9, x1: -1.5, z: -14, deep: 2.2 }, { x0: 1.5, x1: 9, z: -14, deep: 2.2 }] },
  market: { name: 'Market Hall', wide: 34, deep: 68, alone: true, open: 9, spots: [], trees: [[-24, -28], [-24, -17], [-24, -6], [-24, 5], [-24, 16], [-24, 27]], lamps: [[-20.5, -11.5], [-20.5, 10.5]], beds: [] },
  castle: { name: 'Wrenfield Castle', wide: 45, deep: 31, alone: true, open: 15, spots: [], trees: [], lamps: [], beds: [] },
};

/** (The flatiron's ground reaches 20 m past its painted wall, so that one sees it from both streets.) From where the two walls of the flatiron would meet to the middle of its ground. */
export const FLATIRON_IN = 22.3;

const TURN: Readonly<Record<Side, number>> = { S: 0, E: Math.PI / 2, N: Math.PI, W: -Math.PI / 2 };

/** The solids of a model, each put down in its own frame. */
class Solids {
  readonly list: SightSolid[] = [];
  constructor(private readonly frame: Frame, private readonly ground: number) {}

  /** `w` by `d` about (x, z), turned by `rot`. */
  box(x: number, z: number, w: number, d: number, y0: number, y1: number, tag: ColliderTag = 'building', rot = 0): void {
    const at = toWorld(this.frame, x, z);
    this.list.push({ frame: frameAt(0, 0, at.x, at.z, this.frame.rot + rot), rect: { minX: -w / 2, minZ: -d / 2, maxX: w / 2, maxZ: d / 2 }, round: false, y0: this.ground + y0, y1: this.ground + y1, tag });
  }

  drum(x: number, z: number, r: number, y0: number, y1: number, tag: ColliderTag = 'building'): void {
    const at = toWorld(this.frame, x, z);
    this.list.push({ frame: frameAt(0, 0, at.x, at.z, 0), rect: { minX: -r, minZ: -r, maxX: r, maxZ: r }, round: true, y0: this.ground + y0, y1: this.ground + y1, tag });
  }
}

// ---------------------------------------------------------------------------
// The tower

/** The pod's height, the tower's whole, and what stands how far out over it: the shaft between the fins, the pod, the shaft over it, the mast. */
const POD = 203;
export const TOWER_H = 330;
const DRUMS: ReadonlyArray<readonly [r: number, y0: number, y1: number]> = [
  [15.2, 0, 7.4], [18.9, 7.4, 9.6], [4.8, 9.6, POD - 9], [9.5, POD - 9, POD - 2], [14.9, POD - 2, POD + 5], [16.5, POD + 5, POD + 13], [13, POD + 13, POD + 18], [4.4, POD + 18, 262], [6.6, 262, 271], [1.7, 271, TOWER_H],
];
/** The fins get narrower with the height: how far out, and half how wide they are. */
const finOut = (y: number) => 6.6 + 10.6 * Math.exp(-y / 27) + 3 * (1 - y / POD);
const finHalf = (y: number) => 1.75 + 0.95 * (1 - y / POD) + 0.5 * Math.exp(-y / 27);
const FIN_STEPS = [0, 3, 7.4, 15, 26, 45, 90, 196];

function towerSolids(s: Solids): void {
  for (const [r, y0, y1] of DRUMS) s.drum(0, 0, r, y0, y1);
  for (const a of [0, 1, 2]) {
    // One fin at the back, the others to the right and the left of the door.
    const rot = Math.PI + (a * 2 * Math.PI) / 3;
    for (let i = 0; i + 1 < FIN_STEPS.length; i++) {
      const [y0, y1] = [FIN_STEPS[i]!, FIN_STEPS[i + 1]!];
      const out = finOut(y0);
      s.box((Math.sin(rot) * out) / 2, (Math.cos(rot) * out) / 2, 2 * finHalf(y0), out, y0, y1, 'building', rot);
    }
  }
  for (const x of [-3.05, 3.05]) s.box(x, 18.15, 0.3, 0.3, 0, 3.9, 'lamp');
}

// ---------------------------------------------------------------------------
// The city hall

/** Its podium: half its width, how far it reaches to the front and to the back, its corners' radius and its roof's height. */
const PODIUM = { half: 30.6, front: 2.6, back: -44.6, r: 7.4, top: 7.6 } as const;
/** The stair up to it: its sides, its foot and its head. */
const STAIR = { x0: -22.5, x1: -12.5, foot: 17.2, head: 3.4 } as const;
const RAIL = 1;
/** The middle of the ring the two towers and the chamber stand on, and that ring's radius. */
const RING_Z = -21;
const RING_R = 22;
/** The towers: from where to where round the ring (degrees, from the right to the back), and their height. */
const CRESCENTS = [{ from: -54, to: 62, top: 93 }, { from: 118, to: 234, top: 70 }] as const;
const POOL = { x0: -11, x1: 27, z0: 21, z1: 39 } as const;
const ARCHES = [[34.6, 36.4, 8.2], [30, 30, 10.6], [25.4, 23.6, 8.2]] as const;

/** How high the stair is where it is `z` out. */
const stairY = (z: number) => Math.min(PODIUM.top, Math.max(0, (PODIUM.top * (STAIR.foot - z)) / (STAIR.foot - STAIR.head)));

function hallSolids(s: Solids): void {
  const { half, front, back, r, top } = PODIUM;
  const midZ = (front + back) / 2;
  s.box(0, midZ, 2 * half, front - back - 2 * r, 0, top);
  s.box(0, midZ, 2 * (half - r), front - back, 0, top);
  // The parapet, 0.3 m outside the floor's edge, open at the stair, and round the corners in short pieces.
  const wall = (x0: number, x1: number, z0: number, z1: number) => s.box((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, top, top + RAIL, 'wall');
  wall(-(half - r), STAIR.x0, front + 0.3, front + 0.9);
  wall(STAIR.x1, half - r, front + 0.3, front + 0.9);
  wall(-(half - r), half - r, back - 0.9, back - 0.3);
  for (const side of [-1, 1]) {
    const x = side * (half + 0.6);
    wall(x - 0.3, x + 0.3, back + r, front - r);
    for (const [z, turn] of [[front - r, side > 0 ? 0 : -Math.PI / 2], [back + r, side > 0 ? Math.PI / 2 : Math.PI]] as const) {
      s.drum(side * (half - r), z, r, 0, top);
      for (let i = 0; i < 4; i++) {
        const a = turn + ((i + 0.5) * Math.PI) / 8;
        s.box(side * (half - r) + Math.sin(a) * (r + 0.6), z + Math.cos(a) * (r + 0.6), 3.3, 0.6, top, top + RAIL, 'wall', a);
      }
    }
  }
  // The stair, and the walls beside it.
  const steps = 7;
  for (let i = 0; i < steps; i++) {
    const deep = (STAIR.foot - STAIR.head) / steps;
    const z = STAIR.foot - (i + 0.5) * deep;
    if (i) s.box((STAIR.x0 + STAIR.x1) / 2, z, STAIR.x1 - STAIR.x0, deep, 0, stairY(z + deep / 2));
    for (const x of [STAIR.x0 - 0.2, STAIR.x1 + 0.2]) s.box(x, z, 0.4, deep, 0, stairY(z) + RAIL, 'wall');
  }
  // The two towers, in chords of the ring, thickest in their middle; the chamber between them on its stem.
  for (const { from, to, top: high } of CRESCENTS) {
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = ((from + ((to - from) * (i + 0.5)) / n) * Math.PI) / 180;
      const thick = 3.2 + 4.6 * Math.sin((Math.PI * (i + 0.5)) / n) ** 0.8;
      const mid = RING_R + thick / 2;
      s.box(mid * Math.cos(a), RING_Z - mid * Math.sin(a), thick, ((to - from) / n) * (Math.PI / 180) * (RING_R + thick), top, high, 'building', a);
    }
  }
  for (const [rr, y0, y1] of [[4.6, 0, 3.6], [9.5, 3.6, 5.2], [13.9, 5.2, 9.4], [9, 9.4, 12]] as const) s.drum(0, RING_Z, rr, top + y0, top + y1);
  // The canopy's posts, the poles, the benches.
  for (const x of [-8.2, 8.2]) s.box(x, 8.8, 0.4, 0.4, 0, 3.9, 'lamp');
  for (let i = 0; i < 3; i++) s.drum(20 + 3.2 * i, 11, 0.3, 0, 15, 'lamp');
  for (const [x, z] of [[-28, 41], [-28, 34], [-28, 27], [-19, 42], [-19, 35], [-19, 28]] as const) s.box(x, z, 0.6, 4, 0, 0.5, 'bench');
  // The pool's edge, and the arches over it in chords: what is over the heads is there for the shots.
  const { x0, x1, z0, z1 } = POOL;
  for (const z of [z0 - 0.25, z1 + 0.25]) s.box((x0 + x1) / 2, z, x1 - x0 + 1, 0.5, 0, 0.45, 'bench');
  for (const x of [x0 - 0.25, x1 + 0.25]) s.box(x, (z0 + z1) / 2, 0.5, z1 - z0, 0, 0.45, 'bench');
  for (const [za, zb, h] of ARCHES) {
    const at = (t: number) => ({ x: x0 - 1.4 + (x1 - x0 + 2.8) * t, z: za + (zb - za) * t, y: h * (1 - (2 * t - 1) ** 2) ** 0.82 });
    for (const e of [at(0), at(1)]) s.box(e.x, e.z, 3, 2.9, 0, 0.75, 'pillar');
    const n = 12;
    for (let i = 0; i < n; i++) {
      const [a, b] = [at(i / n), at((i + 1) / n)];
      s.box((a.x + b.x) / 2, (a.z + b.z) / 2, b.x - a.x, 1.5, Math.min(a.y, b.y), Math.max(a.y, b.y) + 0.5, 'pillar');
    }
  }
}

// ---------------------------------------------------------------------------
// The domed stadium: a drum on a superellipse, its roof in steps, a round tower of stairs at each shoulder

const DOME = { a: 48, b: 31.5, wall: 18.4, roofA: 45.4, roofB: 29.6, rise: 24.5 } as const;
/** How far a superellipse of the stadium's kind reaches across at `t` of its length. */
const across = (t: number) => Math.max(0, 1 - Math.abs(t) ** 2.7) ** (1 / 2.7);

function domeSolids(s: Solids): void {
  const { a, b, wall, roofA, roofB, rise } = DOME;
  const at = (k: number) => {
    const [c, d] = [Math.cos(k), Math.sin(k)];
    return { x: 0.985 * a * Math.sign(c) * Math.abs(c) ** (2 / 2.7), z: 0.985 * b * Math.sign(d) * Math.abs(d) ** (2 / 2.7) };
  };
  const n = 48;
  for (let i = 0; i < n; i++) {
    const [p, q] = [at((2 * Math.PI * i) / n), at((2 * Math.PI * (i + 1)) / n)];
    const [dx, dz] = [q.x - p.x, q.z - p.z];
    const len = Math.hypot(dx, dz);
    // Its outer face on the chord, deep enough to reach what fills the middle.
    s.box((p.x + q.x) / 2 - (dz / len) * 2.5, (p.z + q.z) / 2 + (dx / len) * 2.5, len, 5, 0, wall, 'building', -Math.atan2(dz, dx));
  }
  const slices = 12;
  for (let i = 0; i < slices; i++) {
    const [x0, x1] = [-1 + (2 * i) / slices, -1 + (2 * (i + 1)) / slices];
    const w = across(Math.max(Math.abs(x0), Math.abs(x1)));
    if (w > 0.05) s.box(((x0 + x1) / 2) * a, 0, (2 * a) / slices, 2 * w * (b - 1.5), 0, wall);
    // (And across, so that no room is left behind the walls at the two ends.)
    if (w > 0.05) s.box(0, ((x0 + x1) / 2) * b, 2 * w * (a - 1.5), (2 * b) / slices, 0, wall);
    const r = across((x0 + x1) / 2);
    for (const [t0, t1] of [[0, 0.4], [0.4, 0.7], [0.7, 0.9], [0.9, 1]] as const) {
      const half = roofB * r * Math.sqrt(1 - ((t0 + t1) / 2) ** 2);
      s.box(((x0 + x1) / 2) * roofA, 0, (2 * roofA) / slices, 2 * half, wall + rise * r * t0, wall + rise * r * t1);
    }
  }
  for (const x of [-0.845, 0.845]) for (const z of [-0.8, 0.8]) s.drum(x * a, z * b, 5.2, 0, 19.6);
  // The posts of the porch before its doors.
  for (const x of [-12.4, -6.2, 0, 6.2, 12.4]) s.box(x, 34.75, 0.4, 1.7, 0, 5, 'pillar');
}

// ---------------------------------------------------------------------------
// The flatiron: its nose z out to the junction, the painted wall behind

const IRON = { half: (23.2 * Math.PI) / 180, nose: 2.8, at: 15, long: 28.5, top: 20 } as const;

function flatironSolids(s: Solids): void {
  const { half, nose, at, long, top } = IRON;
  const [c, d] = [Math.cos(half), Math.sin(half)];
  // The two walls from the nose's round back to the painted one, and what lies between them.
  const back = at + nose * d - long * c;
  for (const side of [-1, 1]) {
    const mid = { x: nose * c + (long / 2) * d, z: at + nose * d - (long / 2) * c };
    s.box(side * (mid.x - 0.75 * c), mid.z - 0.75 * d, 1.5, long, 0, top, 'building', -side * half);
  }
  const steps = 6;
  for (let i = 0; i < steps; i++) {
    const [z0, z1] = [back + ((at - back) * i) / steps, back + ((at - back) * (i + 1)) / steps];
    const w = nose * c + ((at + nose * d - z1) * d) / c;
    s.box(0, (z0 + z1) / 2, 2 * w, z1 - z0, 0, top);
    if (i < steps - 1) s.box(0, (z0 + z1) / 2, 2 * w - 1, z1 - z0, top, top + 4.5);
  }
  s.drum(0, at, nose, 0, top);
  s.drum(0, at, nose + 0.5, top, top + 5);
  s.drum(0, at, nose / 2, top + 5, top + 8);
  for (const [x, z] of [[-7, -7.5], [7, -7.5], [0, -1]] as const) s.box(x, z, 1.5, 1.1, top + 4.5, top + 6.7);
}

// ---------------------------------------------------------------------------
// The market hall: its long sides under awnings, its gables to the front and the back

const MARKET = { half: 14.5, long: 32.3, eave: 8.6, ridge: 15.6 } as const;

function marketSolids(s: Solids): void {
  const { half, long, eave, ridge } = MARKET;
  s.box(0, 0, 2 * half, 2 * long, 0, eave);
  const steps = 4;
  for (let i = 0; i < steps; i++) {
    const [t0, t1] = [i / steps, (i + 1) / steps];
    s.box(0, 0, 2 * half * (1 - (t0 + t1) / 2), 2 * long - 1, eave + (ridge - eave) * t0, eave + (ridge - eave) * t1);
  }
  s.box(0, 0, 6.6, 2 * long - 8, ridge - 1, ridge + 1.6);
  for (const x of [-1, 1]) for (const z of [-1, 1]) s.drum(x * 14.2, z * 32, 1.75, 0, 13.4);
}

// ---------------------------------------------------------------------------
// The castle: the great house and its wings, its towers, the open gatehouse before its door, the balustrade round its terrace

function castleSolids(s: Solids): void {
  // [from x, to x, from z, to z, its walls' height, its roof's], each roof in two steps along x or z.
  for (const [x0, x1, z0, z1, wall, roof, along] of [
    [-9, 13, -12, 1, 11.4, 7.6, 'x'], [13, 21.5, -13.5, -1.5, 8.6, 5.4, 'z'], [-18.5, -9, -13, -1.5, 8, 5.2, 'x'], [6.2, 12.4, 1, 4.6, 11.4, 4.8, 'z'],
  ] as const) {
    const [x, z, w, d] = [(x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0];
    s.box(x, z, w, d, 0, wall);
    for (const [k, y0, y1] of [[0.7, 0, 0.5], [0.25, 0.5, 1]] as const) s.box(x, z, along === 'x' ? w : w * k, along === 'x' ? d * k : d, wall + roof * y0, wall + roof * y1);
  }
  for (const [x, z, r, y0, y1] of [[-11.2, 3.2, 3.9, 0, 15.6], [-11.2, 3.2, 2.4, 15.6, 20], [15.2, 2.2, 4, 0, 22.3], [18.6, 3.9, 1.35, 0, 23.4], [-7, 2, 1.1, 0, 17], [-18, -1.2, 4, 0, 7]] as const) s.drum(x, z, r, y0, y1);
  // The gatehouse: walls at its corners, all of them under one roof.
  for (const x of [-3.8, 3.2]) s.box(x, 11.2, 1.6, 0.8, 0, 4.9);
  for (const x of [-4.2, 3.6]) {
    s.box(x, 10.25, 0.8, 2.7, 0, 4.9);
    s.box(x, 2.35, 0.8, 2.7, 0, 4.9);
  }
  s.box(-0.3, 6.3, 8.6, 10.6, 4.9, 7.4);
  for (const [xa, za, xb, zb] of [[-22, 15, -7.5, 15], [6.9, 15, 22, 15], [22, 15, 22, 0], [-22, 4, -22, 15]] as const) {
    // (0.35 m thick, within its line.)
    const [w, d] = [Math.abs(xb - xa), Math.abs(zb - za)];
    s.box((xa + xb) / 2 - (w ? 0 : Math.sign(xa) * 0.17), (za + zb) / 2 - (w ? 0.17 : 0), w || 0.36, d || 0.36, 0, 1.05, 'wall');
  }
}

const SOLIDS: Readonly<Record<SightId, (s: Solids) => void>> = { tower: towerSolids, hall: hallSolids, dome: domeSolids, flatiron: flatironSolids, market: marketSolids, castle: castleSolids };

/** The landmark on the ground `stand`, whose side `front` lies on its street, at the height `y`. */
export function sightOn(id: SightId, stand: PlanRect, front: Side, y = CURB_H): Sight {
  const c = rectCentre(stand.frame, stand);
  const frame = frameAt(0, 0, c.x, c.z, stand.frame.rot + TURN[front]);
  const s = new Solids(frame, y);
  SOLIDS[id](s);
  return { id, frame, y, ground: stand, solids: s.list };
}

/** The height of what one walks on up on the landmark at the world's (x, z), the hall's stair and its podium's roof; -Infinity elsewhere. */
export function sightFloor(s: Sight, x: number, z: number): number {
  if (s.id !== 'hall' || Math.abs(x - s.frame.x) > 60 || Math.abs(z - s.frame.z) > 60) return -Infinity;
  const lx = localX(s.frame, x, z);
  const lz = localZ(s.frame, x, z);
  const { half, front, back, r, top } = PODIUM;
  if (lx > STAIR.x0 && lx < STAIR.x1 && lz >= front && lz < STAIR.foot) return CURB_H + stairY(lz);
  const ox = Math.max(0, Math.abs(lx) - (half - r));
  const oz = Math.max(0, lz - (front - r), back + r - lz);
  return Math.hypot(ox, oz) <= r ? CURB_H + top : -Infinity;
}
