import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Character } from '../../src/sim/entities';
import { umbrellaGeometry } from '../../src/render/rainUmbrella';
import { makeAct } from '../../src/render/people/body';
import { canopyColour, inTheRain, roomAbove } from '../../src/render/people/umbrella';

describe('umbrellas on a rainy street', () => {
  it('covers both folded and spread cloth with one batch and a single set of bounds', () => {
    const g = umbrellaGeometry();
    expect(g.index!.count / 3).toBeLessThanOrEqual(1800);
    const point = new THREE.Vector3();
    for (const suffix of ['', 'B']) {
      const p = g.getAttribute('position' + suffix);
      const n = g.getAttribute('normal' + suffix);
      expect(n.count).toBe(p.count);
      expect(p.count).toBe(g.getAttribute('color').count);
      let radius = 0, worst = 0, inside = true;
      for (let i = 0; i < p.count; i++) {
        point.fromBufferAttribute(p, i);
        inside &&= g.boundingBox!.containsPoint(point) && g.boundingSphere!.containsPoint(point);
        radius = Math.max(radius, Math.hypot(point.x, point.z));
        worst = Math.max(worst, Math.abs(point.fromBufferAttribute(n, i).length() - 1));
      }
      expect(inside).toBe(true);
      expect(worst).toBeLessThan(1e-5);
      if (suffix) expect(radius).toBeCloseTo(0.59, 1);
      else expect(radius).toBeLessThan(0.11);
    }
  });

  it('only one of a pair raises a canopy, including equally tall friends, then they lower it as they part', () => {
    const outfit = { skin: 0, shirt: 0, pants: 0, hair: 0, hat: 0, height: 1, build: 1 };
    const a = new Character(1, 'civilian', 0, 0.15, 1, outfit);
    const b = new Character(2, 'civilian', 1, 0, 1, outfit);
    const load = { worn: null, held: null, heldColour: 0, wornColour: 0, canopy: 1, raised: 0 };
    const loads = new WeakMap([[a, load], [b, load]]);
    expect(roomAbove(a, [a, b], loads)).toBe(0);
    expect(roomAbove(b, [b, a], loads)).toBeCloseTo(0.46);
    const c = new Character(3, 'civilian', 1.8, 0, 1, outfit);
    const trio = new WeakMap([[a, load], [b, { ...load, raised: 0.46 }], [c, load]]);
    expect(roomAbove(c, [c, b, a], trio)).toBe(0.51);
    a.pos.x = 2.5;
    expect(roomAbove(b, [a, b], loads)).toBeGreaterThan(0);
    expect(roomAbove(b, [a, b], loads)).toBeLessThan(0.46);
    a.pos.x = 3;
    expect(roomAbove(b, [a, b], loads)).toBe(0);
    a.pos.x = 0;
    loads.delete(a);
    expect(roomAbove(b, [a, b], loads)).toBe(0);
  });

  it('staggered showers keep the same owners and colours, and the deck shelters the street below it', () => {
    const roof = { minX: 0, minZ: 0, cell: 2, data: new Float32Array([4]), width: 1, height: 1 };
    const crowd = Array.from({ length: 128 }, (_, i) => new Character(i + 1, 'civilian', 3, 0, 1, {
      skin: 0, shirt: 0, pants: 0, hair: 0, hat: 0, height: 1, build: 1,
    }));
    const act = makeAct();
    const up = (rain: number) => crowd.filter(c => inTheRain(c, act, rain, roof)).map(c => canopyColour(c.id));
    expect(up(0)).toEqual([]);
    const drizzle = up(0.32), storm = up(1);
    expect(drizzle.length).toBeGreaterThan(0);
    expect(storm.length).toBeGreaterThan(drizzle.length);
    expect(storm.length).toBeLessThan(crowd.length);
    expect(new Set(storm).size).toBeGreaterThan(4);
    for (const c of crowd) c.pos.x = 1;
    expect(up(1)).toEqual([]);
    for (const c of crowd) c.pos.y = 4;
    expect(up(1)).toEqual(storm);
    for (const c of crowd) c.act = 'work';
    expect(up(1)).toEqual([]);
  });
});
