// Raised pavements and quay walls on the urban stretch of the outer road network.
import * as THREE from 'three';
import { CURB_H, SEABED_Y } from '../../world/constants';
import { COLUMNS, harbourBuildings, QUAY, ROWS, pavements } from '../../world/country/harbour';
import { boxC } from './parts';
import { buildCedarStalls } from './cedarStalls';
import { GeoBuilder } from '../geo';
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
  buildCedarStalls(view);
  const wells = new GeoBuilder(true);
  for (const p of view.world.layout.props)
    if (p.x < QUAY.maxX && p.z > QUAY.minZ && p.kind === 'tree') {
      boxC(wells, p.x - 0.74, CURB_H, p.z - 0.74, p.x + 0.74, CURB_H + 0.018, p.z + 0.74, [0.087, 0.057, 0.038]);
    }
  view.add(wells.build(), new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }), {
    name: 'cedar-tree-wells',
  });
  buildRavenHead(view);
  buildNarrows(view);
  buildCedarPier(view);
  buildHarbourTowers(view, harbourBuildings);
}
