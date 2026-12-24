// The city's landmarks: the concrete tower with its pod and the city hall. A plan names the block each stands on and the street
// it fronts (StreetPlan.sights); here is the ground it needs, what of it is solid and where one can walk on it. Their models are
// scripts/assets/landmarks/models.py, whose measures these are: x to the right as one stands before it, z out to the street
// (the models' -y), heights from the pavement. render/city/sightView.ts draws them.

import type { ColliderTag } from './colliders';
import { CURB_H } from './constants';
import { frameAt, localX, localZ, rectCentre, toWorld, type Frame, type PlanRect } from './frame';
import type { Rect, Side } from './layout';

export type SightId = 'tower' | 'hall';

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
  ground: PlanRect;
  solids: SightSolid[];
}

type Spot = readonly [x: number, z: number];

/** The ground each needs along its street and away from it (m), whether it has the block to itself, and what the city puts on it and before it: open spots, trees, lamps, raised beds (from x0 to x1, `deep` out from z). */
export const SIGHTS: Readonly<Record<SightId, { wide: number; deep: number; alone: boolean; spots: readonly Spot[]; trees: readonly Spot[]; lamps: readonly Spot[]; beds: ReadonlyArray<{ x0: number; x1: number; z: number; deep: number }> }>> = {
  tower: { wide: 44, deep: 44, alone: false, spots: [], trees: [], lamps: [], beds: [] },
  hall: {
    wide: 66,
    deep: 93,
    alone: true,
    spots: [[-23.5, 31], [0, 15]],
    // Three on each side of the square; the others on the paving that widens before it where the avenue runs aslant, a way open between them.
    trees: [[-31.3, 37.5], [-31.3, 24], [30.6, 41], [30.6, 31], [30.6, 21], [-10, 51.7], [-1, 51.7], [-8.5, 58.7], [-30, 51.7], [-30, 58.7], [-30, 67.2]],
    lamps: [[-30.8, 30.7], [-30.8, 18], [30.4, 36], [30.4, 26], [-15.5, 54.8], [-24.5, 63]],
    beds: [{ x0: -13, x1: 5, z: 50.5, deep: 2.4 }, { x0: -13, x1: -4.5, z: 57.5, deep: 2.4 }, { x0: -33, x1: -27, z: 50.5, deep: 2.4 }, { x0: -33, x1: -27, z: 57.5, deep: 2.4 }, { x0: -33, x1: -27, z: 66, deep: 2.4 }],
  },
};

const TURN: Readonly<Record<Side, number>> = { S: 0, E: Math.PI / 2, N: Math.PI, W: -Math.PI / 2 };

/** The solids of a model, each put down in its own frame. */
class Solids {
  readonly list: SightSolid[] = [];
  constructor(private readonly frame: Frame) {}

  /** `w` by `d` about (x, z), turned by `rot`. */
  box(x: number, z: number, w: number, d: number, y0: number, y1: number, tag: ColliderTag = 'building', rot = 0): void {
    const at = toWorld(this.frame, x, z);
    this.list.push({ frame: frameAt(0, 0, at.x, at.z, this.frame.rot + rot), rect: { minX: -w / 2, minZ: -d / 2, maxX: w / 2, maxZ: d / 2 }, round: false, y0: CURB_H + y0, y1: CURB_H + y1, tag });
  }

  drum(x: number, z: number, r: number, y0: number, y1: number, tag: ColliderTag = 'building'): void {
    const at = toWorld(this.frame, x, z);
    this.list.push({ frame: frameAt(0, 0, at.x, at.z, 0), rect: { minX: -r, minZ: -r, maxX: r, maxZ: r }, round: true, y0: CURB_H + y0, y1: CURB_H + y1, tag });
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

/** The landmark on the ground `stand`, whose side `front` lies on its street. */
export function sightOn(id: SightId, stand: PlanRect, front: Side): Sight {
  const c = rectCentre(stand.frame, stand);
  const frame = frameAt(0, 0, c.x, c.z, stand.frame.rot + TURN[front]);
  const s = new Solids(frame);
  (id === 'tower' ? towerSolids : hallSolids)(s);
  return { id, frame, ground: stand, solids: s.list };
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
