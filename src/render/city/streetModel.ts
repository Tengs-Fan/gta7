// A small scanned prop of the street kit (scripts/assets/street.mjs streetModels) as one geometry and one material, for
// an instanced draw; null when it is not loaded (Node tests, ?assets=0), where the caller draws its own shape.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { assets } from '../assets';

export function streetModel(id: string): { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial } | null {
  const t = assets.model(id);
  if (!t) return null;
  const parts: THREE.BufferGeometry[] = [];
  let material: THREE.MeshStandardMaterial | null = null;
  t.scene.updateMatrixWorld(true);
  t.scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const src = o.geometry as THREE.BufferGeometry;
    const g = new THREE.BufferGeometry();
    // The file's attributes are quantized: read out as floats, so the node's matrix can be baked in.
    for (const name of ['position', 'normal', 'uv']) {
      const a = src.getAttribute(name);
      const v = new Float32Array(a.count * a.itemSize);
      for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) v[i * a.itemSize + k] = a.getComponent(i, k);
      g.setAttribute(name, new THREE.BufferAttribute(v, a.itemSize));
    }
    if (src.index) g.setIndex(src.index.clone());
    parts.push(g.applyMatrix4(o.matrixWorld));
    material ??= (o.material as THREE.MeshStandardMaterial).clone();
  });
  if (!parts.length || !material) return null;
  return { geometry: parts.length > 1 ? mergeGeometries(parts, false)! : parts[0]!, material };
}
