import { describe, expect, it } from 'vitest';
import { onSummit, summitGround, SUMMITS } from '../../src/render/country/summits';
import { CROWN_BOX, crownGround } from '../../src/world/country/crown';
import { crownProjection } from '../../src/world/country/crownRoute';
import { highlineEdge } from '../../src/world/country/highline';
import { lakePlan } from '../../src/world/lakePlan';
import { StaticWorld } from '../../src/world/staticWorld';

describe('the Crown Range\'s drawn summits', () => {
  it('stand where nobody comes on foot, whatever he jumps up to on the way', () => {
    const world = new StaticWorld(undefined, lakePlan());
    const { minX, minZ, maxX, maxZ } = CROWN_BOX;
    const w = maxX - minX + 1, h = maxZ - minZ + 1;
    const ground = Float32Array.from({ length: w * h }, (_, k) => world.groundHeight(minX + (k % w), minZ + Math.floor(k / w)));
    const slope = (i: number, j: number) => {
      const k = j * w + i;
      return i < 1 || j < 1 || i > w - 2 || j > h - 2 ? 0 : Math.hypot(ground[k + 1]! - ground[k - 1]!, ground[k + w]! - ground[k - w]!) / 2;
    };
    // From the shores, the road and the Highline: down anywhere, up by walking or by a jump onto ground that holds him.
    const seen = new Uint8Array(w * h);
    const open: number[] = [];
    const reach = (k: number) => {
      if (seen[k]) return;
      seen[k] = 1;
      open.push(k);
    };
    for (let k = 0; k < w * h; k++) {
      const x = minX + (k % w), z = minZ + Math.floor(k / w);
      if (ground[k]! < 2 || crownProjection(x, z).d < 9 || highlineEdge(x, z) < 1) reach(k);
    }
    while (open.length) {
      const k = open.pop()!, i = k % w, j = (k - i) / w;
      for (let b = -3; b <= 3; b++) {
        for (let a = -3; a <= 3; a++) {
          const x = i + a, z = j + b;
          if (x < 0 || z < 0 || x >= w || z >= h) continue;
          const up = ground[z * w + x]! - ground[k]!;
          if (up <= 0 || (up <= 1.5 && slope(x, z) < 0.85)) reach(z * w + x);
        }
      }
    }
    for (const box of SUMMITS) {
      let drawn = 0, met = 0, cut = 0;
      for (let z = box.minZ; z <= box.maxZ; z++) {
        for (let x = box.minX; x <= box.maxX; x++) {
          if (!onSummit(x, z)) continue;
          drawn++;
          if (seen[(z - minZ) * w + x - minX]) met++;
          if (x === box.minX || x === box.maxX || z === box.minZ || z === box.maxZ) cut++;
          expect(summitGround(x, z) - crownGround(x, z)).toBeLessThan(50);
        }
      }
      expect(drawn).toBeGreaterThan(3000);
      expect(met).toBe(0);
      // Nor does a box cut one off in the air.
      expect(cut).toBe(0);
    }
  });
});
