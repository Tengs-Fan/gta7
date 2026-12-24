// The backs of a row's buildings: which walls a neighbour stands against (they have no windows), and what the walls on the
// yards have instead of a shop front: service doors, small high windows, a downpipe, a meter box, and here and there a dumpster.

import { within } from '../core/math';
import { CURB_H, SIDEWALK_W } from './constants';
import { frameAt, inPlanRect, planRect, rectCentre, toWorld, worldX, worldZ, type Frame, type PlanRect } from './frame';
import { hashInts, type Building, type CityLayout, type Side } from './layout';
import { insetLoop, nearestOnLine, OutlineIndex } from './outline';
import { entry } from './wedges';

/** A neighbour within this (m) of a wall stands against it; one of less than `LOW` of its height does not count. */
const NEAR = 1.3;
const LOW = 0.35;
const OUT: Record<Side, readonly [number, number]> = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
const SIDES = Object.keys(OUT) as Side[];
const NONE: ReadonlySet<Side> = new Set();

/** The buildings of the blocks laid out in rows, by block. */
function rowsOf(layout: CityLayout): Map<number, Building[]> {
  const out = new Map<number, Building[]>();
  for (const b of layout.buildings) if (b.parcel) (out.get(b.parcel.block) ?? out.set(b.parcel.block, []).get(b.parcel.block)!).push(b);
  return out;
}

/** By a building's id, its sides that a neighbour in its row stands against. */
export function partyWalls(layout: CityLayout): Map<number, ReadonlySet<Side>> {
  const out = new Map<number, ReadonlySet<Side>>();
  for (const row of rowsOf(layout).values()) {
    for (const b of row) {
      if (b.style === 'house' || b.style === 'glassBlue' || b.style === 'glassTeal' || b.special) continue;
      const { minX, maxX, minZ, maxZ } = b.rect;
      const f = b.frame;
      const others = row.filter((o) => o !== b && o.height > b.height * LOW);
      const sides = SIDES.filter((side) => {
        if (b.groundSides.includes(side)) return false;
        const [nx, nz] = OUT[side];
        const [wx, wz] = [worldX(f, nx, nz) - f.x, worldZ(f, nx, nz) - f.z];
        // Three quarters of the wall at least.
        const hit = [0.1, 0.3, 0.5, 0.7, 0.9].filter((t) => {
          const p = toWorld(f, nx ? (nx > 0 ? maxX : minX) : minX + (maxX - minX) * t, nz ? (nz > 0 ? maxZ : minZ) : minZ + (maxZ - minZ) * t);
          return others.some((o) => entry(o.frame, o.rect, p.x, p.z, wx, wz) < NEAR);
        });
        return hit.length >= 4;
      });
      if (sides.length > 0) out.set(b.id, new Set(sides));
    }
  }
  return out;
}

export function partyOf(party: ReadonlyMap<number, ReadonlySet<Side>>, b: Building): ReadonlySet<Side> {
  return party.get(b.id) ?? NONE;
}

/** A dumpster (m): along the wall, out from it, and its height. */
export const DUMPSTER = { long: 1.9, deep: 1.15, high: 1.3, off: 0.2 };
/** A service door stands every so many metres of a back at most. */
const DOORS = 18;
/** Open ground (m) before a service door. */
const BEFORE = 1.8;
/** No dumpster within this (m) of a place's building or a lot kept for a vehicle: the bank's alley is a way out, the fire truck needs its stand. */
const KEPT = 4;

export interface Back {
  building: Building;
  side: Side;
  /** The wall's own plan: x runs along it from 0 to `length`, to the right as seen from the yard, and z out from it. */
  frame: Frame;
  length: number;
  /** Middles along the wall (m) of its doors, its small windows, and its dumpster. */
  doors: number[];
  windows: number[];
  dumpster: number | null;
  pipe: number;
  seed: number;
}

const plans = new WeakMap<CityLayout, Back[]>();

export function backsOf(layout: CityLayout): Back[] {
  if (!plans.has(layout)) plans.set(layout, layBacks(layout));
  return plans.get(layout)!;
}

function layBacks(layout: CityLayout): Back[] {
  const out: Back[] = [];
  const party = partyWalls(layout);
  for (const [id, row] of rowsOf(layout)) {
    const block = layout.blocks.find((b) => b.id === id)!;
    const inner = new OutlineIndex([insetLoop(block.outline, SIDEWALK_W)]);
    const near = layout.buildings.filter((b) => !b.parcel || b.parcel.block === id);
    const drives = layout.plan.drives ?? [];
    const kept = [...layout.buildings.filter((b) => b.special).map((b) => ({ frame: b.frame, rect: b.rect })), ...Object.values(layout.sites ?? {}).map((s) => ({ frame: s.frame, rect: s })), ...layout.sights.map(({ ground: g }) => ({ frame: g.frame, rect: g }))];
    const solid = [...near, ...layout.garages].map((o) => ({ frame: o.frame, rect: o.rect, ...rectCentre(o.frame, o.rect), r: Math.hypot(o.rect.maxX - o.rect.minX, o.rect.maxZ - o.rect.minZ) / 2 + 0.2 }));
    const free = (x: number, z: number) =>
      inner.contains(x, z) && !solid.some((o) => within(o.x - x, o.z - z, o.r) && inPlanRect(o.frame, o.rect, x, z, 0.05)) && !drives.some((d) => nearestOnLine(d.pts, x, z).d < d.width / 2 + 0.3);
    for (const b of row) {
      if (b.style === 'house' || b.special || b.ground === 'none') continue;
      const { minX, maxX, minZ, maxZ } = b.rect;
      for (const side of SIDES) {
        if (b.groundSides.includes(side) || partyOf(party, b).has(side)) continue;
        const [nx, nz] = OUT[side];
        const corner = toWorld(b.frame, side === 'S' || side === 'W' ? minX : maxX, side === 'S' || side === 'E' ? maxZ : minZ);
        const frame = frameAt(0, 0, corner.x, corner.z, b.frame.rot + Math.atan2(nx, nz));
        const length = nz ? maxX - minX : maxZ - minZ;
        const seed = hashInts(b.id, SIDES.indexOf(side), 0xbac);
        const open = (x: number, z: number) => {
          const p = toWorld(frame, x, z);
          return free(p.x, p.z);
        };
        const n = Math.max(1, Math.round(length / DOORS));
        const doors: number[] = [];
        for (let k = 0; k < n; k++) {
          const want = ((k + 0.3 + 0.4 * (((seed >>> (4 * k)) % 16) / 15)) * length) / n;
          // The nearest place to it with open ground before the door, clear of the corners.
          const at = Array.from({ length: 13 }, (_, i) => want + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.5).find((x) => x > 1.4 && x < length - 1.4 && [0.4, 1.1, BEFORE].every((d) => [-0.6, 0, 0.6].every((o) => open(x + o, d))));
          if (at !== undefined) doors.push(at);
        }
        if (doors.length === 0) continue;
        let dumpster: number | null = null;
        if (seed % 100 < 45) {
          const { long, deep, off } = DUMPSTER;
          const fits = (x: number) => {
            if (x < long / 2 + 0.7 || x > length - long / 2 - 0.7 || doors.some((d) => Math.abs(d - x) < long / 2 + 0.9)) return false;
            // Room to pass before it, no lawn under it, no car parked at it.
            if (![-1, 0, 1].every((k) => [0.3, off + deep, off + deep + 1.6].every((d) => open(x + (k * long) / 2, d)))) return false;
            const p = toWorld(frame, x, off + deep / 2);
            if (kept.some((o) => inPlanRect(o.frame, o.rect, p.x, p.z, KEPT))) return false;
            // Among houses the ground is lawn but where a yard is paved.
            const lawn = block.district === 'hillcrest' || block.district === 'westside';
            const on = layout.ground.filter((g) => inPlanRect(g.frame, g.rect, p.x, p.z, 0.8));
            if (on.some((g) => g.kind === 'grass' || g.kind === 'yard') || (lawn && !on.some((g) => (g.kind === 'plaza' || g.kind === 'parking') && inPlanRect(g.frame, g.rect, p.x, p.z, -0.5)))) return false;
            return !layout.parking.some((s) => Math.hypot(s.x - p.x, s.z - p.z) < 4);
          };
          dumpster = [2.4, -2.4, 3.4, -3.4, 5, -5].map((d) => doors[0]! + d).find(fits) ?? null;
        }
        const windows: number[] = [];
        for (let x = 1.9; x < length - 1.5; x += 3.2) if (doors.every((d) => Math.abs(d - x) > 1.3) && hashInts(seed, Math.round(x * 10)) % 3 > 0) windows.push(x);
        out.push({ building: b, side, frame, length, doors, windows, dumpster, pipe: seed % 2 ? 0.4 : length - 0.4, seed });
      }
    }
  }
  return out;
}

/** The dumpsters as boxes for the colliders. */
export function dumpsters(layout: CityLayout): Array<{ rect: PlanRect; y1: number }> {
  const { long, deep, high, off } = DUMPSTER;
  return backsOf(layout).flatMap((b) => (b.dumpster === null ? [] : [{ rect: planRect(b.frame, { minX: b.dumpster - long / 2, minZ: off, maxX: b.dumpster + long / 2, maxZ: off + deep }), y1: CURB_H + high }]));
}
