// One triangle at every point, shared by the wheels, camera, shots and rotor clearance.
// The origin and the opposite corner of each survey are on the same whole lattice.
import { SEABED_Y, WATER_Y } from '../constants';
import type { Rect } from '../layout';

export function mountainSurvey(box: Rect, step: number, bakeHeight: () => Float32Array) {
  const { minX, minZ, maxX, maxZ } = box;
  const nx = (maxX - minX) / step + 1;
  const nz = (maxZ - minZ) / step + 1;
  let heights: Float32Array | undefined;

  /** Same diagonal as GeoBuilder.heightGridWhere. The road and crags are both part of the ground. */
  function ground(x: number, z: number): number {
    if (x < minX || x > maxX || z < minZ || z > maxZ) return SEABED_Y;
    const h = heights ??= bakeHeight();
    const u = (x - minX) / step;
    const v = (z - minZ) / step;
    const i = Math.min(Math.floor(u), nx - 2);
    const j = Math.min(Math.floor(v), nz - 2);
    const a = i + j * nx;
    const du = u - i;
    const dv = v - j;
    if (du + dv < 1) return h[a]! * (1 - du - dv) + h[a + 1]! * du + h[a + nx]! * dv;
    return h[a + nx + 1]! * (du + dv - 1) + h[a + 1]! * (1 - dv) + h[a + nx]! * (1 - du);
  }

  /** Highest lattice vertex under a helicopter's rotor, including the edges of the cells it overlaps. */
  function top(x: number, z: number, radius: number): number {
    const h = heights ??= bakeHeight();
    const i0 = Math.max(0, Math.floor((x - radius - minX) / step));
    const i1 = Math.min(nx - 1, Math.ceil((x + radius - minX) / step));
    const j0 = Math.max(0, Math.floor((z - radius - minZ) / step));
    const j1 = Math.min(nz - 1, Math.ceil((z + radius - minZ) / step));
    let top = SEABED_Y;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) top = Math.max(top, h[i + j * nx]!);
    return top;
  }

  /** First hit of the actual terrain triangles. Between consecutive crossings of x, z or x+z
   * lattice lines, the vertical clearance over a triangle changes linearly. */
  function ray(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, t0: number, t1: number): number {
    const x = ox + dx * t0, z = oz + dz * t0;
    if (Math.max(x, ox + dx * t1) < minX || Math.min(x, ox + dx * t1) > maxX ||
        Math.max(z, oz + dz * t1) < minZ || Math.min(z, oz + dz * t1) > maxZ) return -1;
    const next = (u: number, speed: number) => {
      if (speed === 0) return Infinity;
      const f = Math.sign(speed) * u / step;
      return t0 + (Math.floor(f) + 1 - f) * step / Math.abs(speed);
    };
    let tx = next(x, dx), tz = next(z, dz), td = next(x + z, dx + dz);
    let t = t0, prev = t0, above = 0;
    for (;;) {
      const height = ground(ox + dx * t, oz + dz * t);
      const d = oy + dy * t - height;
      if (d < 0 && height > WATER_Y) return above > 0 ? prev + (t - prev) * above / (above - d) : t;
      if (t >= t1) return -1;
      above = d;
      prev = t;
      t = Math.min(tx, tz, td, t1);
      if (t === tx) tx += step / Math.abs(dx);
      if (t === tz) tz += step / Math.abs(dz);
      if (t === td) td += step / Math.abs(dx + dz);
    }
  }

  return { ground, top, ray };
}
