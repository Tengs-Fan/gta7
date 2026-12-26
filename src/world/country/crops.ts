// The harvest, wheel tracks and straw left on each field, shared by the landscape and paper map.
import { hashInts } from '../layout';
import type { Crop, Field } from './farms';

/** A field as drawn. */
export type FieldState = 'canola' | 'corn' | 'sunflower' | 'lettuce' | 'ripe' | 'green' | 'stubble' | 'ploughed' | 'tilled' | 'fallow';

/** The states a crop may be drawn in, the first where none may be picked. */
const CHOICES: Readonly<Record<Crop, readonly FieldState[]>> = {
  canola: ['canola'],
  corn: ['corn'],
  sunflower: ['sunflower'],
  lettuce: ['lettuce'],
  wheat: ['ripe', 'green', 'stubble'],
  furrow: ['ploughed', 'tilled', 'fallow'],
};
/** The hash's salt, chosen by looking at the result: the valley gets one field of stubble and one of green wheat. */
const STATE_SALT = 0x5ef9f;

/** The combine and crop circle need standing wheat. Elsewhere each field keeps its harvest even if reordered. */
export function fieldState(field: Field, keep = false): FieldState {
  const c = CHOICES[field.crop];
  if (keep || c.length === 1) return c[0]!;
  return c[(hashInts(Math.round(field.rect.minX), Math.round(field.rect.minZ), STATE_SALT) >>> 3) % c.length]!;
}

/** The tramlines: across the rows, the middle of each 24 m tile, the two wheel tracks either side of it and their width (m). */
export const TRAMLINE = { spacing: 24, at: 12, track: 0.9, width: 0.45 } as const;

/** The row frame of a field: u along its rows, v across them. */
export function fieldFrame(f: Field): { ux: number; uz: number; vx: number; vz: number } {
  return { ux: Math.sin(f.rowAngle), uz: Math.cos(f.rowAngle), vx: Math.cos(f.rowAngle), vz: -Math.sin(f.rowAngle) };
}

/** The bales lie down the middle of every other 6 m pass of the combine, one every BALE_EVERY m or so along it. */
const BALE_EVERY = 14;
/** Where the small bales lie on a field of stubble: down the middle of every other pass, about BALE_EVERY m apart, each a little askew. */
export function fieldBales(f: Field, k: number): Array<{ x: number; z: number; yaw: number }> {
  const { ux, uz, vx, vz } = fieldFrame(f);
  const r = f.rect;
  const corners = [[r.minX, r.minZ], [r.maxX, r.minZ], [r.minX, r.maxZ], [r.maxX, r.maxZ]] as const;
  const us = corners.map(([x, z]) => x * ux + z * uz);
  const vs = corners.map(([x, z]) => x * vx + z * vz);
  const out: Array<{ x: number; z: number; yaw: number }> = [];
  for (let p = Math.ceil(Math.min(...vs) / 12); p * 12 < Math.max(...vs); p++) {
    const v = p * 12 + 3;
    for (let u = Math.min(...us) + 4 + (hashInts(k, p, 3) % 700) / 100; u < Math.max(...us) - 3; u += BALE_EVERY * (0.7 + (hashInts(k, p, Math.round(u)) % 600) / 1000)) {
      const h = hashInts(k, p, Math.round(u * 10), 5);
      const vv = v + ((h & 0xff) / 255 - 0.5) * 1.4;
      const x = u * ux + vv * vx;
      const z = u * uz + vv * vz;
      if (x < r.minX + 2 || x > r.maxX - 2 || z < r.minZ + 2 || z > r.maxZ - 2) continue;
      out.push({ x, z, yaw: f.rowAngle + (((h >>> 8) & 0xff) / 255 - 0.5) * 0.5 });
    }
  }
  return out;
}
