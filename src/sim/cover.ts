// Cover: the faces of walls, crates, pillars and standing vehicles a man can put between himself and a gun. Everything here
// is read off the world's colliders and the vehicles as they stand, nothing is marked by hand: a face is low (up to the
// chest: he crouches behind it and fires over it) or tall (he stands against it and leans out at its end).
//
//   Cover.nearest  the face a player who wants cover goes to (playerCover.ts)
//   Cover.spots    places round an NPC that hide him from his man, and how he gets a shot from each (gunfight.ts)

import type { Vehicle } from './entities';
import type { Sim } from './sim';
import type { StaticCollider } from '../world/colliders';
import { hasBonnet, rayVehicle, waistOf } from './carShape';

/** How far (m) from a face a man's middle is who leans against it. */
export const LEAN_OFF = 0.46;
/** A face below this (m) hides nobody; up to TALL he crouches behind it, above he stands. */
const LOW_MIN = 0.72;
export const TALL = 1.58;
/** How far (m) he steps out past the end of a face to fire round it. */
export const STEP_OUT = 0.85;
/** The eyes and the gun of a man standing, and the middle of one who crouches (m). */
export const STAND_EYE = 1.5;
const LOW_BODY = 0.72;

/** One side of something solid, seen from outside it. */
export interface Face {
  /** The point of the face nearest to who asked, and its outward normal. */
  x: number;
  z: number;
  nx: number;
  nz: number;
  /** Along the face: a unit vector to the left of somebody who stands with his back to it, how far the nearest point is that way from its middle, and half its length. */
  tx: number;
  tz: number;
  s: number;
  half: number;
  /** How high it hides him over the ground there (m). */
  top: number;
  vehicle: Vehicle | null;
}

/** How one gets a shot from a cover spot: over it, or a step out to the left or the right (tx, tz or the other way). */
export type Peek = 'over' | 'left' | 'right';

export interface CoverSpot {
  x: number;
  z: number;
  y: number;
  nx: number;
  nz: number;
  low: boolean;
  peek: Peek;
  /** Where he stands to fire. */
  px: number;
  pz: number;
  vehicle: Vehicle | null;
  /** Where that vehicle was, so that its driving off is noticed. */
  vx: number;
  vz: number;
}

/** Half a man's width where he squeezes past something, and how far from a corner he goes round it (m). */
const BODY = 0.36;
const ROUND = 0.55;

interface Box {
  x: number;
  z: number;
  hw: number;
  hl: number;
  h: number;
  top: number;
  vehicle: Vehicle | null;
}

/** How far along the way from one point to the other (0..1) it enters a box widened by `pad`, or -1. */
function enters(b: Box, pad: number, ax: number, az: number, bx: number, bz: number): number {
  const sn = Math.sin(b.h);
  const cs = Math.cos(b.h);
  const ow = (ax - b.x) * cs - (az - b.z) * sn;
  const ol = (ax - b.x) * sn + (az - b.z) * cs;
  const dw = (bx - ax) * cs - (bz - az) * sn;
  const dl = (bx - ax) * sn + (bz - az) * cs;
  let t0 = 0;
  let t1 = 1;
  for (const [o, d, h] of [[ow, dw, b.hw + pad], [ol, dl, b.hl + pad]] as const) {
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(o) >= h) return -1;
      continue;
    }
    const a = (-h - o) / d;
    const c = (h - o) / d;
    t0 = Math.max(t0, Math.min(a, c));
    t1 = Math.min(t1, Math.max(a, c));
  }
  return t0 < t1 ? t0 : -1;
}

export class Cover {
  private readonly boxes: Box[] = [];
  private readonly near: Vehicle[] = [];

  constructor(private readonly sim: Sim) {}

  /** What stands within `r` of (x, z) at a man's feet and is big enough to hide him, as boxes. */
  private gather(x: number, z: number, y: number, r: number): Box[] {
    const { sim, boxes } = this;
    boxes.length = 0;
    sim.world.grid.query(x - r, z - r, x + r, z + r, (c: StaticCollider) => {
      if (c.broken || !(c.tag === 'building' || c.tag === 'wall' || c.tag === 'container' || c.tag === 'pillar' || c.tag === 'fitting')) return;
      if (c.y0 > y + 0.35 || c.y1 < y + LOW_MIN) return;
      const o = c.obb;
      const b = o ? { x: o.x, z: o.z, hw: o.hw, hl: o.hl, h: o.h } : { x: (c.minX + c.maxX) / 2, z: (c.minZ + c.maxZ) / 2, hw: (c.maxX - c.minX) / 2, hl: (c.maxZ - c.minZ) / 2, h: 0 };
      // A post hides nobody.
      if (Math.max(b.hw, b.hl) < 0.28) return;
      boxes.push({ ...b, top: c.y1 - y, vehicle: null });
    });
    this.near.length = 0;
    for (const v of sim.vehicles) {
      if (v.removed || Math.hypot(v.pos.x - x, v.pos.z - z) > r + v.halfL + 20) continue;
      this.near.push(v);
      if (v.speed > 0.4 || v.spec.class !== 'car' || v.airborne || Math.abs(v.pos.y - y) > 0.8 || Math.hypot(v.pos.x - x, v.pos.z - z) > r + v.halfL) continue;
      boxes.push({ x: v.pos.x, z: v.pos.z, hw: v.halfW, hl: v.halfL, h: v.heading, top: v.pos.y + v.spec.height - y, vehicle: v });
    }
    return boxes;
  }

  /** The face `k` (0 front, 1 back, 2 left, 3 right) of a box, as seen from (x, z). */
  private face(b: Box, k: number, x: number, z: number): Face {
    const fx = Math.sin(b.h);
    const fz = Math.cos(b.h);
    const sx = Math.cos(b.h);
    const sz = -Math.sin(b.h);
    const ends = k < 2;
    const sign = k % 2 ? -1 : 1;
    const nx = (ends ? fx : sx) * sign;
    const nz = (ends ? fz : sz) * sign;
    const out = ends ? b.hl : b.hw;
    const half = ends ? b.hw : b.hl;
    // With his back to the face he looks along the normal: his left is the normal turned a quarter to the left.
    const tx = nz;
    const tz = -nx;
    const s = Math.max(-half, Math.min(half, (x - b.x) * tx + (z - b.z) * tz));
    return { x: b.x + nx * out + tx * s, z: b.z + nz * out + tz * s, nx, nz, tx, tz, s, half, top: b.top, vehicle: b.vehicle };
  }

  /**
   * The face a man at (x, z) who wants cover gets behind: the nearest within `reach`, one he moves or looks towards
   * (dx, dz) before one behind him. Null where there is none he could stand against.
   */
  nearest(x: number, z: number, y: number, reach: number, dx = 0, dz = 0): Face | null {
    let best: Face | null = null;
    let bs = Infinity;
    for (const b of this.gather(x, z, y, reach)) {
      for (let k = 0; k < 4; k++) {
        const f = this.face(b, k, x, z);
        // Only from outside, and only a face wide enough for his shoulders.
        const off = (x - f.x) * f.nx + (z - f.z) * f.nz;
        const d = Math.hypot(x - f.x, z - f.z);
        if (off < 0.05 || d > reach || f.half < 0.25) continue;
        const score = d + 0.9 * ((f.nx * dx + f.nz * dz) + 1);
        if (score >= bs) continue;
        const px = f.x + f.nx * LEAN_OFF;
        const pz = f.z + f.nz * LEAN_OFF;
        if (!this.sim.world.isFree(px, pz, 0.3, false, true) || Math.abs(this.sim.world.groundHeight(px, pz, y) - y) > 0.5) continue;
        bs = score;
        best = f;
      }
    }
    return best;
  }

  /** Whether something (a wall, or a vehicle that stands or drives there) stops a round from one point to the other. */
  blocked(ax: number, ay: number, az: number, bx: number, by: number, bz: number, vehicles: readonly Vehicle[] = this.sim.vehicles): boolean {
    if (!this.sim.world.lineOfSight(ax, ay, az, bx, by, bz)) return true;
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const l = Math.hypot(dx, dy, dz) || 1;
    for (const v of vehicles) {
      if (v.removed) continue;
      const along = ((v.pos.x - ax) * dx + (v.pos.z - az) * dz) / l;
      if (along < -v.halfL || along > l + v.halfL) continue;
      const t = rayVehicle(v, ax, ay, az, dx / l, dy / l, dz / l, l);
      if (t >= 0 && t < l) return true;
    }
    return false;
  }

  /**
   * The places within `r` of a man at (x, y, z) where something hides him from a gun at `foe` (its height included) and
   * from which he can still fire at it, nearest first.
   */
  spots(x: number, y: number, z: number, r: number, foe: { x: number; y: number; z: number }): CoverSpot[] {
    const { world } = this.sim;
    const boxes = this.gather(x, z, y, r).slice();
    const near = this.sim.vehicles.filter((v) => !v.removed && Math.hypot(v.pos.x - x, v.pos.z - z) < r + 12);
    const out: CoverSpot[] = [];
    for (const b of boxes) {
      for (let k = 0; k < 4; k++) {
        const f = this.face(b, k, x, z);
        const fx = foe.x - f.x;
        const fz = foe.z - f.z;
        const fl = Math.hypot(fx, fz) || 1;
        // The side away from him.
        if ((f.nx * fx + f.nz * fz) / fl > -0.35 || f.half < 0.3) continue;
        const mx = f.x - f.tx * f.s;
        const mz = f.z - f.tz * f.s;
        // At either end of the face, and where he would come to it (a long face has more room than its ends).
        const inset = Math.min(0.3, f.half * 0.5);
        const at = new Set([f.half - inset, inset - f.half]);
        if (f.top < TALL || (f.vehicle && hasBonnet(f.vehicle))) at.add(Math.max(inset - f.half, Math.min(f.half - inset, f.s)));
        for (const s of at) {
          const px = mx + f.tx * s + f.nx * LEAN_OFF;
          const pz = mz + f.tz * s + f.nz * LEAN_OFF;
          const d = Math.hypot(px - x, pz - z);
          if (d > r) continue;
          const g = world.freeGround(px, pz, 0.3, false, !!world.places.containing(x, z), y);
          if (g === null || Math.abs(g - y) > 0.6 || this.inVehicle(px, pz, near, f.vehicle)) continue;
          const low = f.top < TALL || (!!f.vehicle && waistOf(f.vehicle) < TALL);
          if (!this.blocked(foe.x, foe.y, foe.z, px, g + (low ? LOW_BODY : 1.3), pz, near)) continue;
          const peek = this.peekFrom(f, px, pz, g, s, foe, near, low);
          if (!peek) continue;
          out.push({ x: px, z: pz, y: g, nx: f.nx, nz: f.nz, low, ...peek, vehicle: f.vehicle, vx: f.vehicle?.pos.x ?? 0, vz: f.vehicle?.pos.z ?? 0 });
        }
      }
    }
    return out.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }

  /** How he gets a shot at `foe` from (px, pz) on a face: over it if it is low enough, else a step past the end he is at. */
  private peekFrom(f: Face, px: number, pz: number, g: number, s: number, foe: { x: number; y: number; z: number }, near: readonly Vehicle[], low: boolean): { peek: Peek; px: number; pz: number } | null {
    const { world } = this.sim;
    if (low && !this.blocked(px, g + STAND_EYE, pz, foe.x, foe.y, foe.z, near)) return { peek: 'over', px, pz };
    for (const side of s >= 0 ? [1, -1] : [-1, 1]) {
      const left = f.half - side * s;
      if (left > 0.7) continue;
      const k = (left + STEP_OUT - 0.3) * side;
      const qx = px + f.tx * k;
      const qz = pz + f.tz * k;
      if (!world.isFree(qx, qz, 0.3, false, true) || this.inVehicle(qx, qz, near, f.vehicle)) continue;
      if (!this.blocked(qx, g + STAND_EYE, qz, foe.x, foe.y, foe.z, near)) return { peek: side > 0 ? 'left' : 'right', px: qx, pz: qz };
    }
    return null;
  }

  /**
   * Where a man at (x, z) who wants to get to (tx, tz) runs to first: there, or the corner of whatever stands in the way
   * that makes the shorter way round. Looked up again every step, so it takes him round one thing after another.
   */
  way(x: number, z: number, tx: number, tz: number, y: number): { x: number; z: number } {
    const there = { x: tx, z: tz };
    const l = Math.hypot(tx - x, tz - z);
    if (l < 0.6) return there;
    let first: Box | null = null;
    let ft = Infinity;
    const see = (b: Box) => {
      const t = enters(b, BODY, x, z, tx, tz);
      if (t >= 0 && t < ft) {
        ft = t;
        first = b;
      }
    };
    this.sim.world.grid.query(Math.min(x, tx) - 1, Math.min(z, tz) - 1, Math.max(x, tx) + 1, Math.max(z, tz) + 1, (c: StaticCollider) => {
      if (c.broken || c.circle || c.y0 > y + 1.6 || c.y1 < y + 0.4) return;
      const o = c.obb;
      see(o ? { x: o.x, z: o.z, hw: o.hw, hl: o.hl, h: o.h, top: 0, vehicle: null } : { x: (c.minX + c.maxX) / 2, z: (c.minZ + c.maxZ) / 2, hw: (c.maxX - c.minX) / 2, hl: (c.maxZ - c.minZ) / 2, h: 0, top: 0, vehicle: null });
    });
    for (const v of this.sim.vehicles) {
      if (v.removed || v.speed > 3 || Math.hypot(v.pos.x - x, v.pos.z - z) > l + v.halfL + 2) continue;
      see({ x: v.pos.x, z: v.pos.z, hw: v.halfW, hl: v.halfL, h: v.heading, top: 0, vehicle: v });
    }
    if (!first) return there;
    const b = first as Box;
    const fx = Math.sin(b.h);
    const fz = Math.cos(b.h);
    let best = there;
    let bd = Infinity;
    for (const i of [1, -1]) {
      for (const j of [1, -1]) {
        const w = (b.hw + ROUND) * i;
        const k = (b.hl + ROUND) * j;
        const q = { x: b.x + fz * w + fx * k, z: b.z - fx * w + fz * k };
        const d = Math.hypot(q.x - x, q.z - z);
        // (He is at this corner already: the next.)
        if (d < 0.15 || enters(b, BODY, x, z, q.x, q.z) >= 0) continue;
        const sum = d + Math.hypot(tx - q.x, tz - q.z);
        if (sum < bd) {
          bd = sum;
          best = q;
        }
      }
    }
    return best;
  }

  /** Whether a man at (x, z) would stand in a vehicle other than `but`. */
  private inVehicle(x: number, z: number, near: readonly Vehicle[], but: Vehicle | null): boolean {
    for (const v of near) {
      if (v === but) continue;
      const rx = x - v.pos.x;
      const rz = z - v.pos.z;
      const sn = Math.sin(v.heading);
      const cs = Math.cos(v.heading);
      if (Math.abs(rx * sn + rz * cs) < v.halfL + 0.3 && Math.abs(rx * cs - rz * sn) < v.halfW + 0.3) return true;
    }
    return false;
  }

  /** Whether a spot still hides a man from `foe`: the car it is behind has not moved off, and he has not come round it. */
  holds(s: CoverSpot, foe: { x: number; y: number; z: number }): boolean {
    if (s.vehicle && (s.vehicle.removed || Math.hypot(s.vehicle.pos.x - s.vx, s.vehicle.pos.z - s.vz) > 0.3)) return false;
    return this.blocked(foe.x, foe.y, foe.z, s.x, s.y + (s.low ? LOW_BODY : 1.3), s.z);
  }
}
