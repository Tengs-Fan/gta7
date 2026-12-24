// The market on its quay (world/quays.ts): the county's farm stand as its stalls, each awning in a colour of its own, in one batch.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { marketStalls } from '../../world/quays';
import { standGeometry } from '../country/oddityModels';
import type { CityView } from './index';

const STRIPES = [0xc4262e, 0x2f5470, 0x3f7a4a, 0xd08a2c, 0x7a3f6a, 0x2f8a88];

export function buildQuays(view: CityView): void {
  const stalls = marketStalls(view.world.layout.plan);
  if (!stalls.length) return;
  const parts = stalls.map(({ x, z, rot }, k) =>
    standGeometry(STRIPES[(k * 5 + (k >> 2)) % STRIPES.length]!, false).applyMatrix4(new THREE.Matrix4().makeRotationY(rot).setPosition(x, view.world.groundHeight(x, z), z)));
  const all = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  view.add(all, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), { shadow: true, name: 'market' });
}
