// What the Lakefront has and the Bend has not: islands off the harbour, jetties, green river banks and a steel arch
// (src/world/lakePlan.ts). The jobs, shops and police are tested on it by the 'lake' project in vitest.config.ts.

import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { shoreLand, shoreLawn } from '../../src/render/city/shoreLand';
import { dressingItems } from '../../src/render/dressing';
import { countyDepthAt, countyShore } from '../../src/render/sea';
import { jettyMoorings } from '../../src/sim/boats';
import { neutralInput } from '../../src/sim/input';
import { Sim } from '../../src/sim/sim';
import { VEHICLE_SPECS } from '../../src/sim/specs';
import { CURB_H, SEABED_Y } from '../../src/world/constants';
import { worldX, worldZ } from '../../src/world/frame';
import { rectContains } from '../../src/world/layout';
import { lakePlan } from '../../src/world/lakePlan';
import { lineLength, nearestOnLine, pointAt } from '../../src/world/outline';
import { marketStalls, quayAt, sandBeds } from '../../src/world/quays';
import { StaticWorld } from '../../src/world/staticWorld';

const W = new StaticWorld(undefined, lakePlan());
const L = W.layout;
const isles = L.country.isles!;

describe('the islands off the harbour', () => {
  it('lie in the world, clear of its edge and of the city', () => {
    expect(isles.maxZ).toBeLessThan(L.bounds.worldMaxZ - 100);
    expect(isles.maxX).toBeLessThan(L.bounds.worldMaxX);
    for (const c of L.coast) for (let k = 0; k < c.pts.length; k += 2) expect(c.pts[k]! > isles.minX && c.pts[k]! < isles.maxX && c.pts[k + 1]! > isles.minZ).toBe(false);
  });

  it('are ground to walk on, with trees that stand on it', () => {
    const trees = L.props.filter((p) => p.kind === 'tree' && rectContains(isles, p.x, p.z));
    expect(trees.length).toBeGreaterThan(100);
    for (const p of trees) expect(W.waterDepth(p.x, p.z)).toBeLessThanOrEqual(0);
  });

  it('leave every lagoon open to a boat, and the sea is drawn as deep as it is', () => {
    const step = 3;
    const [nx, nz] = [Math.round((isles.maxX - isles.minX) / step), Math.round((isles.maxZ - isles.minZ) / step)];
    const at = (i: number, j: number) => [isles.minX + i * step, isles.minZ + j * step] as const;
    // Water a metre deep, three metres to every side.
    const wet = (i: number, j: number) => [-3, 0, 3].every((a) => [-3, 0, 3].every((b) => W.waterDepth(at(i, j)[0] + a, at(i, j)[1] + b) >= 1));
    const seen = new Uint8Array(nx * nz);
    const todo = [0];
    seen[0] = 1;
    while (todo.length) {
      const k = todo.pop()!;
      const [i, j] = [k % nx, Math.floor(k / nx)];
      for (const [u, v] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]] as const) {
        if (u < 0 || v < 0 || u >= nx || v >= nz || seen[v * nx + u] || !wet(u, v)) continue;
        seen[v * nx + u] = 1;
        todo.push(v * nx + u);
      }
    }
    let [shut, open] = [0, 0];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (wet(i, j)) seen[j * nx + i] ? open++ : shut++;
    expect(open).toBeGreaterThan(8000);
    expect(shut / open).toBeLessThan(0.002);

    const drawn = countyShore(L.country);
    for (let j = 4; j < nz - 4; j += 5) for (let i = 4; i < nx - 4; i += 5) {
      const [x, z] = at(i, j);
      const deep = -1 - Math.max(SEABED_Y, W.baseGround(x, z));
      if (deep > 0.3 && deep < 5) expect(Math.abs(countyDepthAt(drawn, x, z) - deep), `${x}, ${z}`).toBeLessThan(0.6);
    }
  });
});

it('has a jetty on either side of the harbour, a boat afloat at each, and level steps on to them', () => {
  const jetties = L.plan.jetties!;
  for (const [k, m] of jettyMoorings(W).entries()) {
    const long = VEHICLE_SPECS[m.kind].length / 2;
    for (const d of [-long, 0, long]) expect(W.waterDepth(m.x, m.z + d)).toBeGreaterThan(0.8);
    const { rect } = jetties[k]!;
    const x = (rect.minX + rect.maxX) / 2;
    const landward = W.waterDepth(x, rect.minZ - 2) <= 0 ? [rect.minZ - 1, rect.minZ + 1] : [rect.maxZ + 1, rect.maxZ - 1];
    const [a, b] = landward.map((z) => W.groundHeight(x, z)) as [number, number];
    expect(Math.abs(a - b)).toBeLessThan(0.5);
  }
});

describe('the river', () => {
  const shape = L.shape!;

  it('runs between lawns with trees', () => {
    let [lawn, all] = [0, 0];
    for (let s = 120; s < lineLength(shape.canal) - 120; s += 5) for (const d of [-28, 28]) {
      const p = pointAt(shape.canal, s);
      const [x, z] = [p.x - p.dz * d, p.z + p.dx * d];
      if (!shape.isLand(x, z) || L.streets.some((q) => nearestOnLine(q.pts, x, z).d < q.width / 2 + 8)) continue;
      all++;
      if (shoreLawn(L, x, z) > 0) lawn++;
    }
    expect(all).toBeGreaterThan(100);
    expect(lawn / all).toBeGreaterThan(0.85);
  });

  it('is crossed by one steel arch, its posts on the banks beside the pavements', () => {
    expect(L.arches.length).toBe(1);
    const [a] = L.arches as [(typeof L.arches)[number]];
    for (const x of [a.x0, a.x1]) for (const z of a.ribs) {
      const [px, pz] = [worldX(a.frame, x, z), worldZ(a.frame, x, z)];
      expect(shape.isLand(px, pz)).toBe(true);
      expect(shape.isRoad(px, pz)).toBe(false);
      expect(W.groundHeight(px, pz)).toBeCloseTo(CURB_H);
      expect(L.props.filter((p) => Math.hypot(p.x - px, p.z - pz) < 1)).toEqual([]);
    }
  });
});

describe('the quays with a use of their own', () => {
  const stalls = marketStalls(L.plan);

  it('have a market whose stalls are solid, a lane to walk between them, and land under all of it', () => {
    expect(stalls.length).toBeGreaterThan(8);
    for (const s of stalls) {
      expect(W.isFree(s.x, s.z, 0.35)).toBe(false);
      for (const [x, z] of [[s.x - 3, s.z - 3], [s.x + 3, s.z + 3]] as const) expect(L.shape!.isLand(x, z)).toBe(true);
    }
    const { x, z0, z1 } = L.plan.quays!.find((q) => q.lane)!.lane!;
    for (let z = z0 - 2; z < z1 + 2; z += 0.5) for (const dx of [-3, 0, 3]) expect(W.isFree(x + dx, z, 0.35), `${x + dx}, ${z}`).toBe(true);
    for (const p of [...L.pois, ...L.openSpots]) expect(Math.min(...stalls.map((s) => Math.hypot(s.x - p.x, s.z - p.z)))).toBeGreaterThan(6);
  });

  const pieces = shoreLand(W);
  /** What the ground is laid as where a piece's middle is nearest. */
  const shorePieceAt = (x: number, z: number) => pieces.map((p) => ({ kind: p.kind, d: Math.hypot(p.ring.reduce((s, q) => s + q.x, 0) / p.ring.length - x, p.ring.reduce((s, q) => s + q.z, 0) / p.ring.length - z) })).sort((a, b) => a.d - b.d)[0]!.kind;

  it('have a beach with umbrellas and loungers on the sand, clear of its walk', () => {
    const sand = L.plan.quays!.find((q) => q.use === 'sand')!.rect;
    const items = dressingItems(W).filter((d) => d.area === 'quay' && rectContains(sand, d.x, d.z));
    expect(items.filter((d) => d.kind === 'umbrella').length).toBeGreaterThan(8);
    // (People sit on every one the plan has: each must be there.)
    expect(items.filter((d) => d.kind === 'lounger').length).toBe(sandBeds(L).flatMap((b) => b.loungers).length);
    expect(items.filter((d) => d.kind === 'lounger').length).toBeGreaterThan(10);
    // (The sand lies where a lawn would, and no grass grows on it.)
    for (const d of items) expect([shorePieceAt(d.x, d.z), shoreLawn(L, d.x, d.z) > 0]).toEqual(['lawn', false]);
  });

  /** Who is on the quays and doing what, `t` s after he has come to (x, z) at `hour`, looking up and down. */
  const crowd = (x: number, z: number, hour: number, rain: number, t = 60) => {
    const sim = new Sim({ world: W, seed: 5, streetCrime: true });
    sim.clock.hours = hour;
    sim.clock.rate = 0;
    sim.weather.setFields({ rain, wet: rain });
    const input = neutralInput();
    const step = (yaw: number) => {
      input.aimDir = { x: Math.sin(yaw), y: 0, z: -Math.cos(yaw) };
      input.aimOrigin = { x, y: 3, z };
      sim.update(1 / 60, input);
    };
    Object.assign(sim.player.pos, { x, y: W.groundHeight(x, z), z });
    step(0);
    sim.peds.populate();
    const seen = { sells: 0, sits: 0, buys: 0, all: 0, most: 0 };
    for (let k = 1; k <= t * 60; k++) {
      step(1.6 * Math.sin((k / 60) * 0.3));
      if (k % 30) continue;
      const peds = sim.characters.filter((c) => !c.removed && c.owner === 'ped');
      const here = peds.filter((c) => quayAt(L.plan, c.pos.x, c.pos.z));
      const sells = here.filter((c) => stalls.some((s) => Math.hypot(c.pos.x - s.x, c.pos.z - s.z) < 0.6)).length;
      const buys = here.filter((c) => c.brain!.mode === 'browse').length - sells;
      seen.sells = Math.max(seen.sells, sells);
      seen.buys = Math.max(seen.buys, buys);
      seen.sits = Math.max(seen.sits, here.filter((c) => c.sit > 0.9).length);
      seen.all = here.length;
      seen.most = Math.max(seen.most, peds.length);
    }
    return seen;
  };

  it('have sellers and buyers at the market and people on its benches by day, nobody in the rain or at night', () => {
    const day = crowd(-88, 618, 12, 0);
    // (A third of the stalls has nobody behind it, another third every day.)
    expect(day.sells).toBe((stalls.length * 2) / 3);
    expect(day.buys).toBeGreaterThan(0);
    expect(day.sits).toBeGreaterThan(3);
    expect(day.most).toBeLessThanOrEqual(64);
    for (const [hour, rain] of [[12, 1], [23, 0]] as const) expect(crowd(-88, 618, hour, rain, 20).all, `${hour} h, rain ${rain}`).toBeLessThanOrEqual(1);
  });

  it('have people on the loungers of the beach by day, nobody there in the rain or at night', () => {
    expect(crowd(137, 612, 13, 0).sits).toBeGreaterThan(3);
    for (const [hour, rain] of [[13, 1], [23, 0]] as const) expect(crowd(137, 612, hour, rain, 20).all, `${hour} h, rain ${rain}`).toBeLessThanOrEqual(1);
  });

  it('have no taxi fare, parcel or casualty: those wait along the streets', () => {
    const rng = new Rng(3);
    for (let k = 0; k < 400; k++) {
      const p = W.walk.randomPointNear(rng, -88, 590, 0, 120)!;
      expect(quayAt(L.plan, p.x, p.z), `${p.x}, ${p.z}`).toBeUndefined();
    }
  });

  it('have a boat at each jetty, in water deep enough for it', () => {
    const at = L.plan.quays!.find((q) => q.use === 'boats')!.rect;
    const boats = jettyMoorings(W).filter((m) => m.x > at.minX && m.x < at.maxX);
    expect(boats.length).toBe(2);
    for (const b of boats) for (const dz of [-3, 3]) expect(W.waterDepth(b.x, b.z + dz)).toBeGreaterThan(1);
  });
});
