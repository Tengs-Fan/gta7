// The masts' light on the docks' boxes and yards (render/city/dockLight.ts): bright where a mast shines, dark in the gaps.

import { describe, expect, it } from 'vitest';
import { dockLight } from '../../src/render/city/dockLight';
import { dockThings, MAST } from '../../src/render/city/dockPlan';
import { CURB_H } from '../../src/world/constants';
import { world } from './helpers';

const W = world();
const L = W.layout;

describe("the docks' light", () => {
  it('is worked out in a moment', () => {
    const t = performance.now();
    const light = dockLight(L);
    const ms = performance.now() - t;
    console.log(`dock light ${ms.toFixed(0)} ms, boxes ${light.boxes.image.width} x ${light.boxes.image.height}, ground ${light.ground.image.width} x ${light.ground.image.height}`);
    expect(dockLight(L)).toBe(light);
    expect(light.row.size).toBe(L.props.filter((p) => p.kind === 'container').length);
  });

  it('falls in pools: the brightest side of a box ten times its darkest, roofs under a box and gaps nearly black', () => {
    const { boxes } = dockLight(L);
    const { data, width } = boxes.image as unknown as { data: Uint8Array; width: number };
    const faces: number[] = [];
    let covered = 0;
    let own = 0;
    L.props.filter((p) => p.kind === 'container').forEach((p, k, all) => {
      const mean = (f: number, c: 0 | 1) => {
        let sum = 0;
        for (let j = 0; j < 4; j++) for (let i = 0; i < 8; i++) sum += (data[((k * 4 + j) * width + f * 8 + i) * 2 + c]! / 255) ** (c ? 1 : 2) / 32;
        return sum;
      };
      const sides = [0, 1, 2, 3].map((f) => mean(f, 0));
      faces.push(...sides);
      if (Math.max(...sides) > 0.1 && Math.min(...sides) < Math.max(...sides) / 10) own++;
      if (all.some((q) => q.x === p.x && q.z === p.z && Math.abs(q.y - p.y - p.h) < 0.01)) {
        covered++;
        expect(mean(4, 0)).toBeLessThan(0.001);
        expect(mean(4, 1)).toBeLessThan(0.35);
      }
    });
    expect(covered).toBeGreaterThan(40);
    expect(own).toBeGreaterThan(30);
    expect(Math.max(...faces)).toBeGreaterThan(0.25);
    expect(faces.filter((v) => v < 0.01).length).toBeGreaterThan(faces.length / 4);
  });

  it("lights the aisle beside a mast more than a street lamp's edge, and nothing far from one", () => {
    const { at } = dockLight(L);
    const masts = dockThings(W).filter((t) => t.kind === 'mast');
    expect(masts.length).toBeGreaterThan(5);
    for (const m of masts) {
      const lit = [3, -3].map((s) => at(m.x + Math.sin(m.rot) * s, CURB_H, m.z + Math.cos(m.rot) * s, 0, 1, 0)[0]);
      expect(Math.max(...lit), `${m.x}, ${m.z}`).toBeGreaterThan(0.3);
      expect(at(m.x, CURB_H + MAST + 1, m.z, 0, 1, 0)[0]).toBe(0);
    }
    expect(at(0, 0, 0, 0, 1, 0)).toEqual([0, 1]);
  });
});
