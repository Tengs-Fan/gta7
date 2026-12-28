// One batch for the weathered ironwork and wayfinding on Cedar Pier.
import * as THREE from 'three';
import { WATER_Y } from '../../world/constants';
import { CEDAR_LANDING, CEDAR_PIER, CEDAR_PIER_HEAD } from '../../world/country/harbour';
import { HARBOUR_FRONT } from '../../world/country/downtown';
import { prism } from '../city/rooftops';
import { GeoBuilder, type RGB } from '../geo';
import type { CountryView } from './index';
import { boxC, face, tri } from './parts';

const IRON: RGB = [0.046, 0.072, 0.075];
const RUBBER: RGB = [0.018, 0.022, 0.025];
const YELLOW: RGB = [0.9, 0.48, 0.045];
const WHITE: RGB = [0.86, 0.84, 0.71];
const UP = [0, 1, 0] as const;
const UV = { kind: 'unit' } as const;

// A painted anchor facing up the pier, the same motif as the launch on the radar.
function stencil(g: GeoBuilder, x: number, y: number, z: number): void {
  const stroke = (ax: number, az: number, bx: number, bz: number) => {
    const k = 0.074 / Math.hypot(bx - ax, bz - az);
    const dx = (bz - az) * k, dz = (ax - bx) * k;
    face(g, [x + ax - dx, y, z + az - dz], [x + ax + dx, y, z + az + dz],
      [x + bx + dx, y, z + bz + dz], [x + bx - dx, y, z + bz - dz], UP, WHITE);
  };
  stroke(-0.6, 0, 0.82, 0);
  stroke(-0.34, -0.45, -0.34, 0.45);
  for (const s of [-1, 1]) {
    stroke(0.82, 0, 0.67, s * 0.45);
    stroke(0.67, s * 0.45, 0.34, s * 0.75);
    tri(g, [x + 0.13, y, z + s * 0.88], [x + 0.39, y, z + s * 0.5], [x + 0.55, y, z + s * 0.86], UP, WHITE);
  }
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6, b = a + Math.PI / 6;
    stroke(-0.78 + 0.2 * Math.cos(a), 0.2 * Math.sin(a), -0.78 + 0.2 * Math.cos(b), 0.2 * Math.sin(b));
  }
  for (const d of [-1.2, -1.52]) for (const s of [-1, 1]) {
    face(g, [x + d, y, z], [x + d + 0.19, y, z], [x + d + 0.52, y, z + s], [x + d + 0.33, y, z + s], UP, YELLOW);
  }
}

export function buildCedarPier(view: CountryView): void {
  const g = new GeoBuilder(true);
  const { minX: edge, maxX, minZ, maxZ } = CEDAR_PIER_HEAD;
  const { x, z } = CEDAR_LANDING;
  const y = view.world.groundHeight(x, z);
  const bollard = (bx: number, bz: number) => {
    prism(g, bx, bz, 0.18, 0.16, y, y + 0.07, 8, IRON);
    prism(g, bx, bz, 0.11, 0.1, y + 0.07, y + 0.35, 8, IRON, false);
    prism(g, bx, bz, 0.15, 0.13, y + 0.35, y + 0.43, 8, YELLOW);
  };
  for (const deck of view.world.layout.decks) {
    if (deck.name !== CEDAR_PIER || deck.rect.minZ >= minZ) continue;
    const r = deck.rect;
    for (const bx of [r.minX + 0.22, r.maxX - 0.22]) {
      for (let t = r.minZ + 1; t < r.maxZ; t += 8) bollard(bx, t);
    }
  }
  for (const bx of [edge + 0.32, maxX - 0.32]) for (const bz of [minZ + 0.55, maxZ - 0.55]) bollard(bx, bz);
  // Two sets of marks, one at the market entrance and one at the berth itself.
  stencil(g, HARBOUR_FRONT - 4, y + 0.008, z);
  stencil(g, edge + 3.1, y + 0.008, z);
  for (const s of [-1, 1]) {
    bollard(edge + 0.3, z + s * 3.65);
    for (const offset of [1.2, 2.8]) {
      const f = z + s * offset;
      boxC(g, edge - 0.16, WATER_Y - 0.2, f - 0.16, edge, y, f + 0.16, RUBBER);
      boxC(g, edge - 0.17, y - 0.2, f - 0.17, edge, y - 0.09, f + 0.17, YELLOW);
    }
  }
  // Edge paint leaves the step aboard completely open.
  g.flat(edge + 0.03, z - 3.4, edge + 0.23, z + 3.4, y + 0.008, UV, YELLOW);
  view.add(g.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 }), { name: 'cedar-pier', split: false });
}
