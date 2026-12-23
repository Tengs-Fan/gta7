import { describe, expect, it } from 'vitest';
import { circleVsObb, makeContact, type OBB } from '../../src/core/collision';
import { Rng } from '../../src/core/rng';
import { circleVsBox, colliderDist, makeRayHit, obbVsBox, StaticGrid, type StaticCollider } from '../../src/world/colliders';
import { frameAt, IDENTITY, toWorld, worldHeading } from '../../src/world/frame';

/**
 * The same boxes twice: along the axes in one grid, and the whole of it turned in another. Whatever is asked of the
 * second, turned the same way, must be answered as the first answers it.
 */
describe('boxes turned off the axes', () => {
  const rng = new Rng(77);
  const f = frameAt(0, 0, 31, -17, 0.61);
  const plain = new StaticGrid(-200, -200, 200, 200, 16);
  const turned = new StaticGrid(-200, -200, 200, 200, 16);
  for (let k = 0; k < 140; k++) {
    const x = rng.range(-90, 90);
    const z = rng.range(-90, 90);
    const r = { minX: x, minZ: z, maxX: x + rng.range(0.4, 25), maxZ: z + rng.range(0.4, 25) };
    const y1 = rng.range(1, 20);
    const tag = rng.chance(0.3) ? 'glass' : 'building';
    plain.addPlanBox(IDENTITY, r, 0, y1, tag);
    turned.addPlanBox(f, r, 0, y1, tag);
  }
  const turn = (x: number, z: number) => ({ x: f.cos * x + f.sin * z, z: f.cos * z - f.sin * x });
  const a = makeContact();
  const b = makeContact();

  it('meet a body as they would along them', () => {
    let hits = 0;
    for (let k = 0; k < 4000; k++) {
      const [x, z, r] = [rng.range(-100, 100), rng.range(-100, 100), rng.range(0.3, 2)];
      const p = toWorld(f, x, z);
      const car: OBB = { x, z, hw: 1, hl: 2.3, h: rng.range(-3, 3) };
      const there: OBB = { ...car, x: p.x, z: p.z, h: worldHeading(f, car.h) };
      const near = new Set<StaticCollider>();
      turned.query(p.x - 3, p.z - 3, p.x + 3, p.z + 3, (c) => near.add(c));
      plain.colliders.forEach((c, i) => {
        const t = turned.colliders[i]!;
        expect(colliderDist(t, p.x, p.z)).toBeCloseTo(colliderDist(c, x, z), 6);
        const hit = circleVsBox(x, z, r, c, a);
        expect(circleVsBox(p.x, p.z, r, t, b)).toBe(hit);
        const same = () => {
          hits++;
          expect(near.has(t)).toBe(true);
          expect(b.depth).toBeCloseTo(a.depth, 6);
          const n = turn(a.nx, a.nz);
          expect(b.nx).toBeCloseTo(n.x, 6);
          expect(b.nz).toBeCloseTo(n.z, 6);
        };
        if (hit) same();
        const struck = obbVsBox(car, c, a);
        expect(obbVsBox(there, t, b)).toBe(struck);
        if (struck) same();
      });
    }
    expect(hits).toBeGreaterThan(2000);
  });

  it('stop a shot and a look where they would along them', () => {
    const h = makeRayHit();
    const g = makeRayHit();
    let hits = 0;
    let faces = 0;
    for (let k = 0; k < 6000; k++) {
      const [x, y, z] = [rng.range(-110, 110), rng.range(0.2, 25), rng.range(-110, 110)];
      const [q, e] = [rng.range(0, Math.PI * 2), rng.range(-0.6, 0.6)];
      const d = { x: Math.sin(q) * Math.cos(e), z: Math.cos(q) * Math.cos(e) };
      const p = toWorld(f, x, z);
      const v = turn(d.x, d.z);
      const hit = plain.raycast(x, y, z, d.x, Math.sin(e), d.z, 80, h);
      expect(turned.raycast(p.x, y, p.z, v.x, Math.sin(e), v.z, 80, g)).toBe(hit);
      expect(turned.lineOfSight(p.x, y, p.z, p.x + v.x * 30, y, p.z + v.z * 30, g)).toBe(plain.lineOfSight(x, y, z, x + d.x * 30, y, z + d.z * 30, h));
      if (!hit) continue;
      turned.raycast(p.x, y, p.z, v.x, Math.sin(e), v.z, 80, g);
      plain.raycast(x, y, z, d.x, Math.sin(e), d.z, 80, h);
      hits++;
      expect(g.t).toBeCloseTo(h.t, 6);
      if (h.t === 0) continue;
      faces++;
      const n = turn(h.nx, h.nz);
      expect([g.nx, g.ny, g.nz].map((c) => Math.round(c * 1e5) + 0)).toEqual([n.x, h.ny, n.z].map((c) => Math.round(c * 1e5) + 0));
    }
    expect(hits).toBeGreaterThan(1500);
    expect(faces).toBeGreaterThan(500);
  });

  it('hold a body pushed out of them clear', () => {
    const o: OBB = { x: 0, z: 0, hw: 4, hl: 2, h: 0.6 };
    for (let k = 0; k < 500; k++) {
      const [x, z] = [rng.range(-4, 4), rng.range(-4, 4)];
      if (!circleVsObb(x, z, 0.4, o, a)) continue;
      expect(circleVsObb(x + a.nx * (a.depth + 1e-6), z + a.nz * (a.depth + 1e-6), 0.4, o, b)).toBe(false);
    }
  });
});
