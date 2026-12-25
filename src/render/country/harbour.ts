// Raised pavements and quay walls on the urban stretch of the outer road network.
import * as THREE from 'three';
import { CURB_H, SEABED_Y } from '../../world/constants';
import { COLUMNS, harbourBuildings, QUAY, ROWS, PRODUCE_STANDS, pavements } from '../../world/country/harbour';
import { boxC, pitched } from './parts';
import { prism } from '../city/rooftops';
import { GeoBuilder, type RGB } from '../geo';
import type { CountryView } from './index';
import { buildRavenHead } from './raven';
import { buildNarrows } from './narrows';
import { buildCedarPier } from './cedarPier';
import { buildHarbourTowers } from './burrardTowers';

export function buildHarbour(view: CountryView): void {
  const slab = new GeoBuilder(false);
  slab.box(QUAY.minX, SEABED_Y, QUAY.minZ, QUAY.maxX, 0, QUAY.maxZ, { uv: { kind: 'world', scale: 4 } });
  view.add(slab.build(), view.city.wet.patch(view.city.surface('concrete')), { name: 'cedar-seawall', split: false });
  const pavement = new GeoBuilder(false);
  for (const r of pavements) {
    pavement.box(r.minX, 0, r.minZ, r.maxX, CURB_H, r.maxZ, { uv: { kind: 'world', scale: 4 } });
  }
  view.add(pavement.build(), view.city.wet.patch(view.city.surface('sidewalk')), { name: 'cedar-pavements' });

  const paint = new GeoBuilder(false);
  const uv = { kind: 'unit' } as const;
  for (const x of COLUMNS)
    for (const z of ROWS) {
      for (const dir of [-1, 1]) {
        for (let j = -4.6; j < 4.6; j += 1) {
          const a = dir === 1 ? 5.5 : -8.5;
          if (COLUMNS.includes(x + dir * 100) || (dir > 0 && x === -2540 && z === 116)) paint.flat(x + a, z + j, x + a + 3, z + j + 0.49, 0.03, uv);
          if (ROWS.includes(z + dir * 100)) paint.flat(x + j, z + a, x + j + 0.49, z + a + 3, 0.03, uv);
        }
      }
    }
  view.add(paint.build(), new THREE.MeshStandardMaterial({ color: 0xdedccc, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), {
    name: 'cedar-crosswalks',
  });

  // The seawall walk changes to timber along the water's edge. Its opening between
  // the pines frames the view of the market when you turn in from the water.
  const planks = new GeoBuilder(false);
  planks.flat(QUAY.minX, QUAY.minZ, -2871, QUAY.maxZ, CURB_H + 0.004, { kind: 'world', scale: 3 });
  view.add(planks.build(), view.city.wet.patch(view.city.surface('wood')), { name: 'cedar-boardwalk', split: false });
  const lawn = new GeoBuilder(false);
  for (const [x0, z0, x1, z1] of [[-2868, -24, -2745, 3], [-2735, -24, -2503, 3], [-2868, 225, -2503, 252]] as const) {
    lawn.flat(x0, z0, x1, z1, CURB_H + 0.005, { kind: 'world', scale: 5 });
  }
  lawn.flat(-2868, 3, -2852, 225, CURB_H + 0.005, { kind: 'world', scale: 5 });
  view.add(lawn.build(), view.city.wet.patch(view.city.surface('grass')), { name: 'cedar-lawn', split: false });
  // Street stalls leave a wide break around the courier's loading bay.
  const wood: RGB = [0.32, 0.15, 0.055],
    linen: RGB = [0.93, 0.84, 0.56];
  const fruit: RGB[] = [
    [0.72, 0.05, 0.025],
    [0.95, 0.35, 0.04],
    [0.43, 0.63, 0.07],
    [0.14, 0.06, 0.19],
  ];
  const stalls = new GeoBuilder(true);
  for (const [i, x] of PRODUCE_STANDS.entries()) {
    const dye: RGB = i % 2 ? [0.025, 0.21, 0.18] : [0.62, 0.05, 0.04];
    for (const side of [-1, 1])
      for (const z of [105.05, 106.24]) boxC(stalls, x + side * 1.82 - 0.045, CURB_H, z, x + side * 1.82 + 0.045, 2.6, z + 0.08, wood);
    boxC(stalls, x - 1.9, 0.2, 105, x + 1.9, 0.92, 106.3, dye);
    for (let k = 0; k < 12; k++) {
      const a = x - 2 + k / 3;
      const cloth = k % 2 ? linen : dye;
      pitched(stalls, { minX: a, maxX: a + 1 / 3, minZ: 104.74, maxZ: 106.68 }, 2.65, 3.18, true, 0, cloth, null);
      boxC(stalls, a, 2.42, 106.63, a + 1 / 3, 2.65, 106.68, cloth);
    }
    for (let row = 0; row < 4; row++) {
      const a = x - 1.74 + row * 0.88;
      boxC(stalls, a, 0.92, 105.1, a + 0.84, 1.04, 106.25, wood);
      for (let j = 0; j < 4; j++)
        for (let k = 0; k < 5; k++) {
          const c = fruit[(i + row) % 4]!;
          prism(stalls, a + 0.12 + j * 0.2, 105.26 + k * 0.2, 0.098, 0.07, 1.035, 1.15 + 0.04 * Math.sin(j + k), 6, c);
        }
    }
  }
  for (const p of view.world.layout.props)
    if (p.x < QUAY.maxX && p.z > QUAY.minZ && p.kind === 'tree') {
      boxC(stalls, p.x - 0.74, CURB_H, p.z - 0.74, p.x + 0.74, CURB_H + 0.018, p.z + 0.74, [0.087, 0.057, 0.038]);
    }
  view.add(stalls.build(), new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }), {
    name: 'cedar-market',
    shadow: true,
    split: false,
  });
  buildRavenHead(view);
  buildNarrows(view);
  buildCedarPier(view);
  buildHarbourTowers(view, harbourBuildings);
}
