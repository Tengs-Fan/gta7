// A pose on the ground: straight local coordinates, turned and moved into the world. A block, a building, a garage or a
// shop's room is laid out in its own axis-aligned local coordinates (its "plan") and stands in the world through its frame.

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
