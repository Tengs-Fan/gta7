// What the streetcar's line sets on the pavement (world/streetcarStreet.ts): the poles that hold its wires up and the
// shelters at its stops. Local +z looks to the road.

import * as THREE from 'three';
import { SHELTER, WIRE_POLE_H } from '../world/streetcarStreet';
import { box, cyl, ModelBuilder } from './furniture';

/** A steel pole, cast at the foot, a collar where the span wire is made fast and a cap. */
export function wirePoleGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  b.add('foot', cyl(0.2, 0.22, 0.09, 12, 0, 0, 0), 0xffffff, 0.6);
  b.add('foot', cyl(0.145, 0.16, 1, 12, 0, 0.09, 0), 0xffffff, 0.75);
  b.add('collar', cyl(0.12, 0.165, 0.07, 12, 0, 1.09, 0), 0xffffff, 0.9);
  b.add('pole', cyl(0.08, 0.12, WIRE_POLE_H - 1.16, 12, 0, 1.16, 0), 0xffffff);
  b.add('collar', cyl(0.105, 0.105, 0.12, 12, 0, 6.48, 0), 0xffffff, 0.8);
  b.add('cap', cyl(0.02, 0.1, 0.09, 12, 0, WIRE_POLE_H, 0), 0xffffff, 0.8);
  return b.build('wire-pole');
}

const STEEL = 0x2c3133;
const PALE = 0xb9bcba;

/** The shelter but for its glass: two posts, rails, the roof on its brackets, a perch to lean on, the timetable in its case. */
export function shelterGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  const { half, h, reach } = SHELTER;
  for (const x of [-half + 0.05, 0, half - 0.05]) b.add('post', box(0.07, h, 0.07, x, h / 2, 0), STEEL, 0.9);
  for (const y of [0.22, 1.98]) b.add('rail', box(half * 2 - 0.1, 0.05, 0.04, 0, y, 0), STEEL);
  // The roof, a shallow tray with a pale soffit, and what bears it.
  b.add('roof', box(half * 2 + 0.24, 0.07, reach + 0.2, 0, h + 0.035, reach / 2 - 0.06), STEEL);
  b.add('soffit', box(half * 2 + 0.1, 0.02, reach + 0.06, 0, h - 0.012, reach / 2 - 0.06), PALE, 0.7);
  for (const x of [-half + 0.05, 0, half - 0.05]) b.add('bracket', box(0.05, 0.09, reach - 0.1, x, h - 0.06, reach / 2), STEEL, 0.8);
  b.add('perch', box(half - 0.3, 0.05, 0.26, -half / 2, 0.68, 0.2), 0x7a5a3c);
  for (const x of [-half + 0.3, -0.3]) b.add('bracket', box(0.04, 0.05, 0.2, x, 0.63, 0.12), STEEL);
  b.add('case', box(0.62, 0.95, 0.06, half - 0.55, 1.4, 0.03), STEEL);
  b.add('sheet', box(0.54, 0.87, 0.006, half - 0.55, 1.4, 0.063), 0xe9e6db);
  b.add('sheet', box(0.54, 0.13, 0.004, half - 0.55, 1.77, 0.067), 0x8e1f1b);
  for (let k = 0; k < 9; k++) b.add('sheet', box(0.44 - ((k * 7) % 3) * 0.07, 0.016, 0.003, half - 0.57, 1.62 - k * 0.07, 0.067), 0x4a4d50);
  return b.build('tram-shelter');
}

/** Its panes, between the rails. */
export function shelterGlassGeometry(): THREE.BufferGeometry {
  const { half } = SHELTER;
  const b = new ModelBuilder();
  for (const s of [-1, 1]) b.add('glass', box(half - 0.12, 1.7, 0.012, (s * half) / 2, 1.1, 0), 0xffffff);
  return b.build('tram-shelter-glass');
}
