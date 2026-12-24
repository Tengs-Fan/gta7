// What stands in the yard of Lou's Auto Repair: tyres, drums and pallets against the garage's walls and in the corner by the
// canal, off the cars' way to its door and off the place where its owner talks to people. Drawn with the promenade's things;
// not solid, like the rest of the dressing.

import * as THREE from 'three';
import { worldX, worldZ } from '../../world/frame';
import { rectsOverlap, type Garage, type Rect } from '../../world/layout';
import type { StaticWorld } from '../../world/staticWorld';
import { DRESSING_SIZE, DressingRules } from '../dressing';
import { drumGeometry, ModelBuilder, tyreRackGeometry, tyreStackGeometry } from '../furniture';
import type { GeoBuilder } from '../geo';
import { dockThings } from './dockPlan';
import { DOCK_FAR, forkliftGeometry, mastGeometry, timberGeometry } from './dockYard';
import type { LodBatch } from './kitLod';

type Kind = 'tyres' | 'tyrerack' | 'drum' | 'pallets' | 'forklift' | 'mast' | 'timber';
export interface YardThing { kind: Kind; x: number; z: number; rot: number; color: number; hx: number; hz: number; back: boolean }

const PALLETS = [0.62, 0.52] as const;
/** Drum paint: blue, oxide red, green and bare steel. */
const DRUMS = [0x2e5f8a, 0x7a3326, 0x3d5a41, 0x8a8a84];

const louGarage = (world: StaticWorld): Garage => world.layout.garages.find((g) => g.poi === 'lou')!;

/** The paved yard Lou's garage stands in, in the garage's plan. */
export function louYardRect(world: StaticWorld): Rect {
  const lou = louGarage(world).rect;
  const area = (r: Rect) => (r.maxX - r.minX) * (r.maxZ - r.minZ);
  return world.layout.ground.filter((g) => g.kind === 'plaza' && rectsOverlap(g.rect, lou)).map((g) => g.rect).sort((a, b) => area(b) - area(a))[0]!;
}

export function louYardThings(world: StaticWorld): YardThing[] {
  const rules = new DressingRules(world);
  const { rect: lou, frame } = louGarage(world);
  const yard = louYardRect(world);
  const out: YardThing[] = [];
  const add = (kind: Kind, x: number, z: number, rot: number, color = 0xffffff): void => {
    const [hx, hz] = kind === 'pallets' ? PALLETS : DRESSING_SIZE[kind as 'tyres' | 'tyrerack' | 'drum'];
    const it = { kind, x: worldX(frame, x, z), z: worldZ(frame, x, z), rot: rot + frame.rot, color, hx, hz, back: kind === 'tyrerack' };
    // Against the garage's own walls, which keep everything else a metre and a half off.
    const why = rules.violation(it);
    if (!why || why === 'garage lou') out.push(it);
  };
  const drum = (x: number, z: number, k: number) => add('drum', x, z, k * 2.1, DRUMS[k % DRUMS.length]!);
  const [east, south] = [lou.maxX, lou.maxZ];
  add('tyrerack', east, lou.minZ + 5.6, Math.PI / 2);
  add('tyres', east + 0.45, lou.minZ + 7.1, 0.3);
  add('tyres', east + 0.5, lou.minZ + 7.9, 1.2);
  add('tyres', east + 1.2, lou.minZ + 7.5, 2.2);
  drum(east + 0.46, lou.minZ + 9.3, 0);
  drum(east + 0.48, lou.minZ + 9.95, 1);
  drum(east + 1.05, lou.minZ + 9.6, 3);
  add('pallets', east + 0.7, lou.minZ + 11.8, Math.PI / 2 + 0.04, 0xd8c8b0);
  // Behind the garage.
  add('pallets', lou.minX + 1.2, south + 0.7, 0.05, 0xc8c2b8);
  add('pallets', lou.minX + 2.7, south + 0.72, -0.09, 0xe0cfb4);
  for (let k = 0; k < 4; k++) drum(lou.minX + 5 + (k % 2) * 0.66 + (k > 1 ? 0.3 : 0), south + (k > 1 ? 1.06 : 0.46), k + 1);
  add('tyres', east - 1.6, south + 0.5, 0.8);
  add('tyres', east - 0.8, south + 0.55, 2.8);
  // The corner by the canal.
  const [cx, cz] = [yard.maxX - 1, yard.maxZ - 1];
  add('pallets', cx, cz - 0.2, 0.1, 0xd0c6b6);
  add('pallets', cx - 1.6, cz - 0.1, -0.06, 0xdccbb0);
  add('pallets', cx - 0.1, cz - 1.7, 1.5, 0xc2bab0);
  drum(cx - 2.9, cz + 0.2, 1);
  drum(cx - 3.55, cz + 0.1, 2);
  drum(cx + 0.3, cz - 3, 0);
  return out;
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/** Five pallets in an untidy stack, 1.2 m by 1 m. */
function palletsGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  for (let k = 0; k < 5; k++) {
    const [y, dx, dz, shade] = [k * 0.144, [0, 0.03, -0.02, 0.04, -0.05][k]!, [0, -0.02, 0.03, 0.01, -0.04][k]!, [0.8, 1, 0.72, 0.9, 1.05][k]!];
    for (const z of [-0.45, 0, 0.45]) {
      b.add('foot', box(1.2, 0.022, 0.1, dx, y + 0.011, z + dz), 0x8a7354, shade * 0.85);
      for (const x of [-0.53, 0, 0.53]) b.add('block', box(0.13, 0.08, 0.1, x + dx, y + 0.062, z + dz), 0x7d6748, shade * 0.8);
    }
    for (let q = 0; q < 7; q++) if (k !== 4 || q !== 4) b.add('board', box(0.13, 0.022, 1, -0.535 + q * 0.178 + dx, y + 0.122, dz), 0x927b5a, shade * (q % 3 === 1 ? 0.82 : 1));
  }
  return b.build('pallets');
}

/** Each as a few faces of its outline. */
const FAR: Record<Kind, () => THREE.BufferGeometry> = {
  tyres: () => new ModelBuilder().add('far', new THREE.CylinderGeometry(0.33, 0.33, 0.8, 7).translate(0, 0.4, 0), 0x1c1c1c).build('tyres'),
  tyrerack: () => new ModelBuilder().add('far', box(1.5, 1.3, 0.16, 0, 0.72, 0.1), 0x1c1c1c).build('tyrerack'),
  drum: () => new ModelBuilder().add('far', new THREE.CylinderGeometry(0.29, 0.29, 0.88, 7).translate(0, 0.44, 0), 0xffffff).build('drum'),
  pallets: () => new ModelBuilder().add('far', box(1.2, 0.72, 1, 0, 0.36, 0), 0x6f5d44).build('pallets'),
  // Looked up as they are drawn: this file and dockYard.ts need each other.
  forklift: () => DOCK_FAR.forklift(),
  mast: () => DOCK_FAR.mast(),
  timber: () => DOCK_FAR.timber(),
};
const NEAR: Record<Kind, () => THREE.BufferGeometry> = { tyres: tyreStackGeometry, tyrerack: tyreRackGeometry, drum: drumGeometry, pallets: palletsGeometry, forklift: () => forkliftGeometry(), mast: () => mastGeometry(), timber: () => timberGeometry() };

/** A model's triangles set down at an item's place, flat shaded, its colours times the item's. */
function stamp(g: GeoBuilder, geo: THREE.BufferGeometry, m: THREE.Matrix4, tint: THREE.Color): void {
  const [p, c] = [geo.getAttribute('position'), geo.getAttribute('color')];
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const;
  for (let i = 0; i < p.count; i += 3) {
    v.forEach((q, k) => q.fromBufferAttribute(p, i + k).applyMatrix4(m));
    g.tri(v[0].x, v[0].y, v[0].z, v[1].x, v[1].y, v[1].z, v[2].x, v[2].y, v[2].z, [0, 0, 1, 0, 0, 1], [c.getX(i) * tint.r, c.getY(i) * tint.g, c.getZ(i) * tint.b]);
  }
}

/** Lou's yard and the docks'. */
export function dressYards(world: StaticWorld, things: LodBatch): void {
  const models = new Map<Kind, readonly [THREE.BufferGeometry, THREE.BufferGeometry]>();
  const [m, tint] = [new THREE.Matrix4(), new THREE.Color()];
  for (const it of [...louYardThings(world), ...dockThings(world)]) {
    let pair = models.get(it.kind);
    if (!pair) models.set(it.kind, (pair = [NEAR[it.kind](), FAR[it.kind]()]));
    m.makeRotationY(it.rot).setPosition(it.x, world.groundHeight(it.x, it.z), it.z);
    tint.set(it.color);
    things.open(it.x, it.z);
    stamp(things.near, pair[0], m, tint);
    stamp(things.far, pair[1], m, tint);
  }
  for (const pair of models.values()) for (const g of pair) g.dispose();
}
