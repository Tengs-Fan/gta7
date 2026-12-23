// What stands on a lot is built in its plan and stood in the world by its frame (world/frame.ts): turned things must land
// where the plan's do, once the turn is taken off again.
import { describe, expect, it } from 'vitest';
import { LodBatch } from '../../src/render/city/kitLod';
import { DressingRules, dressingItems } from '../../src/render/dressing';
import { GeoBuilder } from '../../src/render/geo';
import { insideness, interiorsOf } from '../../src/render/interiorLight';
import { Overhangs } from '../../src/render/overhangs';
import { standSpots, toPlan, turned } from '../../src/render/placed';
import { frameAt, IDENTITY, inPlanRect, worldX, worldZ, type Frame } from '../../src/world/frame';
import { StaticWorld } from '../../src/world/staticWorld';

const UV = { kind: 'world', scale: 1 } as const;
const F = frameAt(10, 20, 40, -5, 0.4);
const world = (f: Frame, x: number, z: number): [number, number] => [worldX(f, x, z), worldZ(f, x, z)];

describe('geometry', () => {
  it('stands what was added since the last call, normals with it, and leaves the plan alone on the identity', () => {
    const [plain, g] = [new GeoBuilder(false), new GeoBuilder(false)];
    for (const b of [plain, g]) b.box(0, 0, 0, 2, 3, 4, { uv: UV });
    g.stand(IDENTITY);
    const first = g.build().getAttribute('position').count;
    expect(Array.from(g.build().getAttribute('position').array)).toEqual(Array.from(plain.build().getAttribute('position').array));
    for (const b of [plain, g]) b.box(5, 0, 5, 7, 3, 9, { uv: UV });
    g.stand(F);
    const [p, q] = [plain.build(), g.build()];
    const [pp, qp, pn, qn] = [p.getAttribute('position'), q.getAttribute('position'), p.getAttribute('normal'), q.getAttribute('normal')];
    expect(Array.from(q.getAttribute('uv').array)).toEqual(Array.from(p.getAttribute('uv').array));
    for (let i = 0; i < pp.count; i++) {
      const f = i < first ? IDENTITY : F;
      const [x, z] = world(f, pp.getX(i), pp.getZ(i));
      const [nx, nz] = turned(f, pn.getX(i), pn.getZ(i));
      expect([qp.getX(i), qp.getY(i), qp.getZ(i)]).toEqual([expect.closeTo(x, 4), pp.getY(i), expect.closeTo(z, 4)]);
      expect([qn.getX(i), qn.getY(i), qn.getZ(i)]).toEqual([expect.closeTo(nx, 5), pn.getY(i), expect.closeTo(nz, 5)]);
    }
  });

  it('stands a kit batch with the spot each of its parts is chosen by', () => {
    const b = new LodBatch();
    b.open(1, 2);
    b.near.box(0, 0, 0, 2, 1, 4, { uv: UV });
    b.far.box(0, 0, 0, 2, 1, 4, { uv: UV });
    b.stand(F);
    b.open(1, 2);
    b.near.box(0, 0, 0, 2, 1, 4, { uv: UV });
    b.far.box(0, 0, 0, 2, 1, 4, { uv: UV });
    b.stand(IDENTITY);
    const [x, z] = world(F, 1, 2);
    const spots = (b as unknown as { spans: Array<{ x: number; z: number }> }).spans.map((s) => [s.x, s.z]);
    expect(spots).toEqual([[expect.closeTo(x, 9), expect.closeTo(z, 9)], [1, 2]]);
  });

  it('turns the spots of a list and what they face, and only those added since', () => {
    const list = [{ x: 1, z: 2, nx: 0, nz: 1 }, { x: 1, z: 2, nx: 0, nz: 1 }];
    standSpots(list, 1, F);
    expect(list[0]).toEqual({ x: 1, z: 2, nx: 0, nz: 1 });
    const back = toPlan(F, list[1]!);
    expect([back.x, back.z]).toEqual([expect.closeTo(1, 9), expect.closeTo(2, 9)]);
    expect([list[1]!.nx, list[1]!.nz]).toEqual([expect.closeTo(Math.sin(F.rot), 9), expect.closeTo(Math.cos(F.rot), 9)]);
  });
});

describe('what asks a plan from the world', () => {
  it('keeps the chase camera under a turned awning, and lets it by beside one', () => {
    const [flat, stood] = [new Overhangs(), new Overhangs()];
    flat.addOnWall(0, 0, 1, 0, 1, 7, 1.5, 3);
    stood.addOnWall(0, 0, 1, 0, 1, 7, 1.5, 3, F);
    let under = 0;
    for (let i = 0; i < 400; i++) {
      const [ax, az, bx, bz] = [(i % 20) * 0.5 - 1, Math.floor(i / 20) * 0.2 - 0.5, (i % 7) - 1, (i % 11) * 0.5 - 1];
      const [a, b] = [world(F, ax, az), world(F, bx, bz)];
      const want = flat.ceiling({ x: ax, y: 1, z: az }, { x: bx, y: 4, z: bz }, 0.3, 0.2);
      const got = stood.ceiling({ x: a[0], y: 1, z: a[1] }, { x: b[0], y: 4, z: b[1] }, 0.3, 0.2);
      if (want < Infinity) under++;
      if (want === Infinity) expect(got, `${i}`).toBe(Infinity);
      else expect(got, `${i}`).toBeCloseTo(want, 6);
    }
    expect(under).toBeGreaterThan(40);
  });

  it('a turned garage is as dark inside as a straight one', () => {
    const W = new StaticWorld();
    const plan = interiorsOf(W.layout.garages, () => 0);
    for (const g of W.layout.garages) g.frame = F;
    const stood = interiorsOf(W.layout.garages, () => 0);
    expect(stood).toHaveLength(plan.length);
    let inside = 0;
    for (const r of plan) for (let i = 0; i < 60; i++) {
      const [x, z] = [r.minX - 3 + ((r.maxX - r.minX + 6) * (i % 10)) / 9, r.minZ - 3 + ((r.maxZ - r.minZ + 6) * Math.floor(i / 10)) / 5];
      const want = insideness(plan, x, 1.5, z);
      if (want > 0.9) inside++;
      expect(insideness(stood, ...([world(F, x, z)[0], 1.5, world(F, x, z)[1]] as const))).toBeCloseTo(want, 6);
    }
    expect(inside).toBeGreaterThan(20);
  });
});

describe('a street of houses at an angle', () => {
  it('has its yards\' things where the straight street has them', () => {
    // (Placements are kept per world: the turned street is another one.)
    const straight = dressingItems(new StaticWorld()).filter((d) => d.area === 'yard');
    const W = new StaticWorld();
    const L = W.layout;
    // A block turned about its middle, with the ground, the houses and the trees on it.
    const block = L.blocks.find((b) => b.district === 'westside' && L.buildings.filter((q) => q.style === 'house' && inPlanRect(b.frame, b.lot, q.rect.minX, q.rect.minZ)).length > 6)!;
    const [cx, cz] = [(block.rect.minX + block.rect.maxX) / 2, (block.rect.minZ + block.rect.maxZ) / 2];
    const f = frameAt(cx, cz, cx, cz, 0.2);
    const on = (r: { minX: number; minZ: number; maxX: number; maxZ: number }) => inPlanRect(IDENTITY, block.lot, (r.minX + r.maxX) / 2, (r.minZ + r.maxZ) / 2);
    const homes = new Set(L.buildings.filter((b) => on(b.rect)).map((b) => b.id));
    for (const l of [L.buildings, L.ground, L.garages]) for (const b of l) if (on(b.rect)) b.frame = f;
    for (const l of [L.props, L.parking, L.openSpots]) for (const p of l) if (inPlanRect(IDENTITY, block.lot, p.x, p.z)) [p.x, p.z] = world(f, p.x, p.z);
    block.frame = f;
    const items = dressingItems(W).filter((d) => d.area === 'yard' && homes.has(d.owner));
    const before = straight.filter((d) => homes.has(d.owner));
    const rules = new DressingRules(W);
    let same = 0;
    for (const it of items) {
      expect(rules.violation(it)).toBeNull();
      const p = toPlan(f, it);
      if (before.some((q) => q.kind === it.kind && q.owner === it.owner && Math.hypot(q.x - p.x, q.z - p.z) < 1e-6 && Math.abs(q.rot + f.rot - it.rot) < 1e-9)) same++;
    }
    // (The block's corners swing out over the road and the pavement, where nothing may stand.)
    expect(items.length).toBeGreaterThan(before.length * 0.6);
    expect(same).toBe(items.length);
  });
});
