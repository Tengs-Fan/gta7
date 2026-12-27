// Raised pavements and quay walls on the urban stretch of the outer road network.
import * as THREE from 'three';
import { CURB_H, SEABED_Y } from '../../world/constants';
import { COLUMNS, harbourBuildings, QUAY, ROWS, pavements } from '../../world/country/harbour';
import { boxC } from './parts';
import { buildCedarStalls } from './cedarStalls';
import { GeoBuilder } from '../geo';
import type { CountryView } from './index';
import { buildRavenHead } from './raven';
import { buildInlet } from './inlet';
import { buildWestCity } from './westCity';
import { buildRivetYard } from './rivetYard';
import { buildNarrows } from './narrows';
import { buildCedarGardens } from './cedarGardens';
import { buildCedarPier } from './cedarPier';
import { buildAnchorage } from './anchorage';
import { buildLanternLane } from './lanternLane';
import { buildHarbourWalk } from './harbourWalk';
import { buildCapstan } from './capstan';
import { buildMariner } from './mariner';
import { buildSteamClock } from './steamClock';
import { buildWestSkyline } from './westSkyline';
import { buildWindward } from './windward';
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
          if (COLUMNS.includes(x + dir * 100) || (dir > 0 && x === -3308 && z === 116)) paint.flat(x + a, z + j, x + a + 3, z + j + 0.49, 0.03, uv);
          if (ROWS.includes(z + dir * 100) || (dir > 0 && x === -3308 && z === 216)) paint.flat(x + j, z + a, x + j + 0.49, z + a + 3, 0.03, uv);
        }
      }
    }
  view.add(paint.build(), new THREE.MeshStandardMaterial({ color: 0xdedccc, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), {
    name: 'cedar-crosswalks',
  });

  // The seawall walk changes to timber along the water's edge. Its opening between
  // the pines frames the view of the market when you turn in from the water.
  const planks = new GeoBuilder(false);
  planks.flat(QUAY.minX, QUAY.minZ, -3639, QUAY.maxZ, CURB_H + 0.004, { kind: 'world', scale: 3 });
  view.add(planks.build(), view.city.wet.patch(view.city.surface('wood')), { name: 'cedar-boardwalk', split: false });
  buildCedarGardens(view);
  buildCedarStalls(view);
  const wells = new GeoBuilder(true);
  for (const p of view.world.layout.props)
    if (p.x < QUAY.maxX && p.z > QUAY.minZ && p.z <= QUAY.maxZ && p.kind === 'tree') {
      boxC(wells, p.x - 0.74, CURB_H, p.z - 0.74, p.x + 0.74, CURB_H + 0.018, p.z + 0.74, [0.087, 0.057, 0.038]);
    }
  view.add(wells.build(), new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }), {
    name: 'cedar-tree-wells',
  });
  buildRavenHead(view);
  buildInlet(view);
  buildWestCity(view);
  buildRivetYard(view);
  buildNarrows(view);
  buildCedarPier(view);
  buildHarbourWalk(view);
  buildAnchorage(view);
  const walls = buildHarbourTowers(view, harbourBuildings);
  if (walls) {
    buildWestSkyline(view, walls);
    buildWindward(view, walls.glass);
  }
  buildLanternLane(view);
  buildSteamClock(view);
  buildCapstan(view);
  buildMariner(view);
}
