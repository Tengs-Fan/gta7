// The verges' tall grass on High: tufts of the wildflowers' grass cards (woods.ts's atlas and material, swaying on the
// props' wind), with a buttercup or a daisy among them now and then, in the band of rough grass the mower leaves past
// every county road's shoulder (land.ts paints it on every tier). About two to a metre of verge on either side of the
// road, laid only on the county's land, off the roads, the yards, the fields and the town; cut into the county's cells
// and drawn within VERGE_RING of the camera, none on Medium, Low or the software tier.

import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { onCountyGrass } from '../../world/country';
import { COVE_GRAVEL } from '../../world/country/southCove';
import { rectContains } from '../../world/layout';
import { flowerColumn, FLOWER_COLUMNS } from './woods';
import type { CountryView } from './index';
import { SHOULDER } from './land';
import { PASS_APRON } from '../../world/energy';
import { grassDeckBounds } from './meadow';

/** How far from the camera (m) the verges' tufts are drawn, by tier: High only. */
export const VERGE_RING = { high: 150, medium: 0, low: 0, software: 0 } as const;
/** The tufts stand from just past the gravel shoulder to this much (m) further. */
const VERGE_OUT = 2.6;
/** Tufts a metre of verge, each side of the road. */
const DENSITY = 2;

/** The verges' tufts: two crossed cards each, 0.4 to 0.75 m tall, their foot on the ground. */
export function vergeGeometry(view: Pick<CountryView, 'world'>): THREE.BufferGeometry {
  const world = view.world;
  const c = world.layout.country;
  const rng = new Rng(8821);
  const pos: number[] = [];
  const nrm: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const sway: number[] = [];
  const idx: number[] = [];
  const keepOut = [
    ...c.farms.fields.map((f) => f.rect), ...c.valley.fields.map((f) => f.rect), ...c.farms.farmsteads.map((f) => f.yard),
    ...c.plots.filter((p) => p.kind === 'town').map((p) => p.rect), ...grassDeckBounds(world.layout),
  ];
  const tuft = (x: number, z: number) => {
    if (!onCountyGrass(c, x, z) || world.isOnRoad(x, z) || keepOut.some((r) => rectContains(r, x, z))) return;
    const y = world.groundHeight(x, z) - 0.03;
    const flower = rng.next() < 0.08;
    const column = flower ? flowerColumn(rng.next() < 0.5 ? 'buttercup' : 'daisy') : flowerColumn('grass');
    const w = rng.range(0.45, 0.8);
    const h = w * rng.range(0.8, 1.0);
    const turn = rng.range(0, Math.PI);
    const shade = rng.range(0.78, 1.08);
    // Skip after the rolls so the rest of the seeded verge stays put.
    if (rectContains(PASS_APRON, x, z)) return;
    if (z > 471 && world.layout.plan.name === 'lakefront' && COVE_GRAVEL.some(r => rectContains(r, x, z, 0.4))) return;
    for (const t of [turn, turn + Math.PI / 2]) {
      const dx = Math.cos(t) * (w / 2);
      const dz = Math.sin(t) * (w / 2);
      const base = pos.length / 3;
      pos.push(x - dx, y, z - dz, x + dx, y, z + dz, x + dx, y + h, z + dz, x - dx, y + h, z - dz);
      for (let i = 0; i < 4; i++) {
        nrm.push(0, 1, 0);
        col.push(shade, shade * 1.02, shade * 0.9);
      }
      uv.push(column / FLOWER_COLUMNS, 0, (column + 1) / FLOWER_COLUMNS, 0, (column + 1) / FLOWER_COLUMNS, 1, column / FLOWER_COLUMNS, 1);
      sway.push(0, 0, 1, 1);
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  };
  for (const { road, nodes } of world.roads.outerRoads) {
    const edge = road.width / 2 + SHOULDER;
    for (let k = 1; k < nodes.length; k++) {
      const a = world.roads.nodes[nodes[k - 1]!]!;
      const b = world.roads.nodes[nodes[k]!]!;
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 1) continue;
      const tx = (b.x - a.x) / len;
      const tz = (b.z - a.z) / len;
      for (const side of [-1, 1]) {
        for (let s = rng.range(0, 1); s < len; s += rng.range(0.3, 2 / DENSITY + 0.2)) {
          const out = edge + 0.15 + rng.next() ** 1.6 * VERGE_OUT;
          tuft(a.x + tx * s - tz * out * side, a.z + tz * s + tx * out * side);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 1));
  g.setIndex(pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
  return g;
}
