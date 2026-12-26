// The melt stream runs south out of a shaded notch on the high side of Opal Lake.
import { lerp, smoothstep } from '../../core/math';
import { WATER_Y } from '../constants';

export const OPAL_FALLS = { x: -2450, y: 46, z: -54, width: 11.8, sourceZ: -92, impactZ: -42 } as const;

export function streamX(z: number): number {
  const u = Math.max(0, OPAL_FALLS.z - z);
  return OPAL_FALLS.x + (2.8 * Math.sin(0.193 * u) - u * 0.125) * smoothstep(4, 26, u);
}

export function streamY(z: number): number {
  const u = Math.max(0, OPAL_FALLS.z - z);
  return OPAL_FALLS.y + u * (0.086 + 0.0068 * u) + 0.43 * smoothstep(10, 15, u) + 0.7 * smoothstep(24, 29, u);
}

export function streamHalfWidth(z: number): number {
  const u = Math.max(0, OPAL_FALLS.z - z);
  return OPAL_FALLS.width / 2 - (2.25 - 0.58 * Math.sin(0.34 * u)) * smoothstep(0, 27, u);
}

// Raise a hanging valley across the north shore. The ledges downstream of
// the lip step back to the west, opening a view of the plunge from the pass.
export function opalCut(x: number, z: number, h: number, chip: number, cracks: number): number {
  const f = OPAL_FALLS;
  const u = x - streamX(z);
  const d = Math.abs(u) - streamHalfWidth(z);
  const t = z - f.z;
  const shore = smoothstep(-110, -98, z) * (1 - smoothstep(21, 42, d));
  if (shore === 0) return h;

  const bank = Math.max(0, d + 0.8);
  const bankRise = bank * (0.21 + 0.17 * smoothstep(1, 6, bank));
  const ridge = smoothstep(1, 8, bank);
  const flutes = Math.sin(0.51 * u + 0.14 * z) + 2.1 * chip + 2.7 * cracks;
  const step = smoothstep(3, 9, bank) * (1.45 * flutes + 0.34 * u);
  const bed = streamY(z) - 0.21 + bankRise + ridge * (1.87 * flutes + 1.4 * Math.sin(0.8 * u));
  // Scour the soft lower beds under the sheet. Leave room to swim in
  // the gap between the falling water and the foot of the cliff.
  const scour = smoothstep(0, 6, t) * (1 - smoothstep(0, 7, d));
  const rock = bed - Math.max(0, t - step) * lerp(6.9 + 1.8 * chip, 9.3 + 0.93 * chip, scour);
  const toe = 1 - smoothstep(7 + step, 31 + step, t);
  const pool = WATER_Y - 4.9 + 1.3 * chip + 0.7 * cracks + 0.39 * Math.max(0, d - 3);
  return lerp(h, Math.max(rock, pool), shore * toe);
}

// The fan of foam moves out into the lake. A floating swimmer drifts
// with it, but a full stroke still makes headway against the strongest flow.
export function opalCurrent(x: number, z: number): number {
  const dx = Math.abs(x - OPAL_FALLS.x), dz = z - OPAL_FALLS.impactZ;
  if (dx >= 15 || dz < -6 || dz >= 21) return 0;
  const flow = smoothstep(-6, 1, dz) * (1 - smoothstep(1, 21, dz));
  return 1.37 * flow * (1 - smoothstep(4, 10 + 0.21 * dz, dx));
}

export function bareChannel(x: number, z: number): boolean {
  return z > -100 && z < -30 && Math.abs(x - OPAL_FALLS.x) < 24 && Math.abs(x - streamX(z)) < streamHalfWidth(z) + 5;
}
