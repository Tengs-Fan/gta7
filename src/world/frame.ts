// A pose on the ground: straight local coordinates, turned and moved into the world. A block, a building, a garage or a
// shop's room is laid out in its own axis-aligned local coordinates (its "plan") and stands in the world through its frame.

import { obbVsAabb, obbVsObb, type Contact, type OBB } from '../core/collision';
import { wrapAngle } from '../core/math';
import type { Rect } from './layout';

export interface Frame {
  /** Where the local origin stands in the world. */
  readonly x: number;
  readonly z: number;
  /** Turn about y (radians), as three.js's rotation.y: a heading h in the plan is h + rot in the world. */
  readonly rot: number;
  readonly cos: number;
  readonly sin: number;
}

/** The plan is the world: what a city on a straight grid uses everywhere. */
export const IDENTITY: Frame = { x: 0, z: 0, rot: 0, cos: 1, sin: 0 };

/** The frame that turns the plan by `rot` about its point (px, pz) and stands that point on the world's (x, z). */
export function frameAt(px: number, pz: number, x: number, z: number, rot: number): Frame {
  if (rot === 0 && px === x && pz === z) return IDENTITY;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  return { x: x - (cos * px + sin * pz), z: z - (cos * pz - sin * px), rot, cos, sin };
}

export function worldX(f: Frame, lx: number, lz: number): number {
  return f.x + f.cos * lx + f.sin * lz;
}

export function worldZ(f: Frame, lx: number, lz: number): number {
  return f.z + f.cos * lz - f.sin * lx;
}

export function localX(f: Frame, x: number, z: number): number {
  return f.cos * (x - f.x) - f.sin * (z - f.z);
}

export function localZ(f: Frame, x: number, z: number): number {
  return f.sin * (x - f.x) + f.cos * (z - f.z);
}

/** A heading of the plan in the world. */
export function worldHeading(f: Frame, h: number): number {
  return f.rot === 0 ? h : wrapAngle(h + f.rot);
}

/** A rectangle of a plan with the frame it stands in. */
export interface PlanRect extends Rect {
  frame: Frame;
}

export function planRect(frame: Frame, r: Rect): PlanRect {
  return { frame, minX: r.minX, minZ: r.minZ, maxX: r.maxX, maxZ: r.maxZ };
}

/** Whether the world's (x, z) is in the rectangle `r` of f's plan, or within `margin` of it along its axes. */
export function inPlanRect(f: Frame, r: Rect, x: number, z: number, margin = 0): boolean {
  const lx = localX(f, x, z);
  const lz = localZ(f, x, z);
  return lx >= r.minX - margin && lx <= r.maxX + margin && lz >= r.minZ - margin && lz <= r.maxZ + margin;
}

/** The world's (x, z) of a plan's point. */
export function toWorld(f: Frame, lx: number, lz: number): { x: number; z: number } {
  return { x: worldX(f, lx, lz), z: worldZ(f, lx, lz) };
}

/** The world-axis box round a plan's rectangle. */
export function worldBounds(f: Frame, r: Rect): Rect {
  if (f.rot === 0) return { minX: f.x + r.minX, minZ: f.z + r.minZ, maxX: f.x + r.maxX, maxZ: f.z + r.maxZ };
  const x = worldX(f, (r.minX + r.maxX) / 2, (r.minZ + r.maxZ) / 2);
  const z = worldZ(f, (r.minX + r.maxX) / 2, (r.minZ + r.maxZ) / 2);
  const hx = (r.maxX - r.minX) / 2;
  const hz = (r.maxZ - r.minZ) / 2;
  const ex = Math.abs(f.cos) * hx + Math.abs(f.sin) * hz;
  const ez = Math.abs(f.sin) * hx + Math.abs(f.cos) * hz;
  return { minX: x - ex, minZ: z - ez, maxX: x + ex, maxZ: z + ez };
}

/** The middle of a plan's rectangle, in the world. */
export function rectCentre(f: Frame, r: Rect): { x: number; z: number } {
  return toWorld(f, (r.minX + r.maxX) / 2, (r.minZ + r.maxZ) / 2);
}

const plan: OBB = { x: 0, z: 0, hw: 0, hl: 0, h: 0 };

/** An oriented box of the world against a plan's rectangle; the normal (in the world) pushes `o` out. */
export function obbVsPlanRect(o: OBB, f: Frame, r: Rect, out: Contact): boolean {
  if (f.rot === 0) return obbVsAabb(o, r, out);
  const c = rectCentre(f, r);
  plan.x = c.x;
  plan.z = c.z;
  plan.hw = (r.maxX - r.minX) / 2;
  plan.hl = (r.maxZ - r.minZ) / 2;
  plan.h = f.rot;
  return obbVsObb(o, plan, out);
}
