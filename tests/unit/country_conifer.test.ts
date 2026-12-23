import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { coniferGeometry, PINE_H, pineAge, pineHash } from '../../src/render/country/pineModels';

const tris = (g: THREE.BufferGeometry) => g.getAttribute('position').count / 3;

describe('the scanned conifer', () => {
  it('keeps every tree the shader draws inside its bounds, its young boughs within reach of the camera\'s dissolve, near model and far', () => {
    for (const far of [false, true]) {
      const g = coniferGeometry(far);
      const pos = g.getAttribute('position');
      const pine = g.getAttribute('aPine');
      const v = new THREE.Vector3();
      let past = 0;
      let breadth = 0;
      let low = Infinity;
      for (let k = 0; k < 300; k++) {
        const [x, z] = [-1900 + k * 3.7, -280 + k * 1.3];
        const { age, base, dead } = pineAge(x, z);
        const tall = 0.82 + 0.32 * age;
        const wide = 1.08 - 0.24 * age;
        const droop = 0.5 + 1.1 * pineHash(x, z, 2);
        const lean = [(pineHash(x, z, 3) - 0.5) * 0.05, (pineHash(x, z, 4) - 0.5) * 0.05] as const;
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i);
          const part = pine.getX(i);
          if (part === 0) v.y *= tall;
          else if (part === 1) {
            const t = (v.y - 1.7) / (PINE_H - 1.7);
            v.set(v.x * wide, base + t * (PINE_H * tall - base) - pine.getZ(i) * 0.22 * (droop - 1), v.z * wide);
            if (age < 0.25 && v.y > 1.6 && v.y < 2.4) breadth = Math.max(breadth, Math.hypot(v.x, v.z));
            low = Math.min(low, v.y);
          } else {
            v.y = base * (0.25 + 0.7 * v.y);
            if (!dead) (v.x = 0), (v.z = 0);
          }
          v.x += lean[0] * v.y;
          v.z += lean[1] * v.y;
          past = Math.max(past, g.boundingSphere!.distanceToPoint(v));
        }
      }
      expect(past).toBeLessThanOrEqual(1e-3);
      expect(breadth).toBeLessThanOrEqual(2);
      // The lowest boughs hang to the ground at the most, not through it by more than the slope they stand on.
      expect(low).toBeGreaterThan(-0.4);
    }
  });

  it('draws the far model in a third of the near one\'s triangles and no more than the drawn pine took', () => {
    expect(tris(coniferGeometry())).toBeLessThanOrEqual(300);
    expect(tris(coniferGeometry(true))).toBeLessThanOrEqual(90);
  });
});
