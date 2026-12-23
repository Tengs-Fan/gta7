import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { cowGeometry } from '../../src/render/country/farmModels';
import { loft } from '../../src/render/country/loft';
import { COW_H } from '../../src/world/country/farms';

describe('the county\'s animals', () => {
  it('lofts a body that faces out all round, whichever way its path runs', () => {
    for (const path of [[[0, 1, -1, 0.3, 0.3], [0, 1, 1, 0.3, 0.3]], [[0, 1, 0, 0.1, 0.1], [0, 0, 0, 0.1, 0.1]], [[0, 0, 0, 0.1, 0.1], [0, 1, 1, 0.1, 0.1]]] as const) {
      const g = loft(path).toNonIndexed();
      const p = g.getAttribute('position');
      const c = new THREE.Box3().setFromBufferAttribute(p as THREE.BufferAttribute).getCenter(new THREE.Vector3());
      const [a, b, d] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
      for (let i = 0; i < p.count; i += 3) {
        a.fromBufferAttribute(p, i), b.fromBufferAttribute(p, i + 1), d.fromBufferAttribute(p, i + 2);
        const mid = a.clone().add(b).add(d).divideScalar(3).sub(c);
        const face = b.clone().sub(a).cross(d.clone().sub(a));
        if (face.lengthSq() > 1e-12) expect(face.dot(mid)).toBeGreaterThan(0);
      }
    }
  });

  it('keeps the cow under the height her collider has', () => {
    const g = cowGeometry();
    expect(g.boundingBox!.max.y).toBeLessThanOrEqual(COW_H + 0.05);
    expect(g.boundingBox!.min.y).toBeGreaterThanOrEqual(-0.01);
  });
});
