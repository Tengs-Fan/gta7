// Les Collines County's drawn coast on the bent plan (world/country/coast.ts): it gains and loses empty ground only.

import { describe, expect, it } from 'vitest';
import { REGATTA_GATE_R, REGATTA_GATES, REGATTA_START } from '../../src/sim/activities/regatta';
import { WATER_Y } from '../../src/world/constants';
import { CAUSEWAY, BRIDGE, countryFloor, countryGround, inLake } from '../../src/world/country';
import { countyCores } from '../../src/world/country/hills';
import { BANK } from '../../src/world/country/coast';
import { countyPatches } from '../../src/world/country/patches';
import { StaticWorld } from '../../src/world/staticWorld';
import { GRID_PLAN } from '../../src/world/streets';
import { streetPlan } from '../../src/world/streetPlan';

const W = new StaticWorld(undefined, streetPlan());
const C = W.layout.country;
const OLD = new StaticWorld(undefined, GRID_PLAN);
const shore = C.shore!;
const pts = C.coast.flatMap((c) => Array.from(c.edge, (_, k) => [c.pts[2 * k]!, c.pts[2 * k + 1]!] as const));

describe("the county's coast", () => {
  it('is drawn on a plan that bends only', () => {
    expect(OLD.layout.country.shore).toBe(null);
    expect(OLD.layout.country.coast).toEqual([]);
    expect(C.coast.length).toBe(6);
  });

  it('keeps every plot, road and thing of the county well on its land', () => {
    const bad: string[] = [];
    const on = (x: number, z: number, clear: number, what: string) => shore.at(x, z) <= -clear || bad.push(`${what} at ${x.toFixed(0)}, ${z.toFixed(0)}: ${(-shore.at(x, z)).toFixed(1)} m from the edge`);
    for (const p of C.plots) for (const x of [p.rect.minX, p.rect.maxX]) for (const z of [p.rect.minZ, p.rect.maxZ]) on(x, z, 6, p.name);
    for (const { road, nodes } of W.roads.outerRoads) {
      for (let k = 1; k < nodes.length; k++) {
        const [a, b] = [W.roads.nodes[nodes[k - 1]!]!, W.roads.nodes[nodes[k]!]!];
        for (let t = 0; t <= 1; t += 0.05) if (a.x + (b.x - a.x) * t < -716) on(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, road.width / 2 + 6, road.name);
      }
    }
    for (const p of OLD.layout.props.slice(OLD.layout.country.firstProp)) if (p.x < CAUSEWAY.minX && countryFloor(OLD.layout.country, p.x, p.z) === 0) on(p.x, p.z, 2, p.kind);
    for (const b of W.layout.buildings.slice(C.firstBuilding)) for (const x of [b.rect.minX, b.rect.maxX]) for (const z of [b.rect.minZ, b.rect.maxZ]) on(x, z, 4, 'a building');
    expect(bad.slice(0, 40)).toEqual([]);
  });

  it('meets the causeway and the bridge where the old shore did', () => {
    for (const r of [CAUSEWAY, BRIDGE]) for (const z of [r.minZ, r.maxZ]) expect(Math.abs(shore.at(r.minX, z))).toBeLessThan(0.1);
  });

  it('leaves the Sound 110 m of water, deep down its middle', () => {
    const { shape } = W.layout;
    let least = Infinity;
    for (const [x, z] of pts) {
      if (x < -760 || Math.abs(z) > 500) continue;
      let far = 0;
      while (x + 8 + far < -300 && !shape!.isLand(x + 8 + far, z)) far++;
      least = Math.min(least, far);
    }
    expect(least).toBeGreaterThanOrEqual(110);
    for (let z = -560; z <= 560; z += 10) if (z < CAUSEWAY.minZ || z > CAUSEWAY.maxZ) expect(WATER_Y - W.baseGround(-560, z), `depth at ${z}`).toBeGreaterThan(3);
  });

  it('runs its beach down from the line, and is not a board: no straight stretch over 60 m', () => {
    for (const [x, z] of pts) if (!inLake(x, z)) expect(Math.abs(countryFloor(C, x, z))).toBeLessThan(0.15);
    const main = C.coast[0]!;
    const n = main.edge.length;
    let run = 0;
    let turned = 0;
    let longest = 0;
    for (let k = 0; k < n; k++) {
      const p = (i: number) => [main.pts[2 * ((k + i) % n)]!, main.pts[2 * ((k + i) % n) + 1]!] as const;
      const [a, b, c] = [p(0), p(1), p(2)];
      run += Math.hypot(b[0] - a[0], b[1] - a[1]);
      const [u, v] = [Math.atan2(b[1] - a[1], b[0] - a[0]), Math.atan2(c[1] - b[1], c[0] - b[0])];
      turned += Math.abs(Math.atan2(Math.sin(v - u), Math.cos(v - u)));
      if (turned < 0.06) longest = Math.max(longest, run);
      else run = turned = 0;
    }
    expect(longest).toBeLessThan(60);
  });

  it('is flat on its inland rectangles, which lie inside it', () => {
    for (const r of C.land) for (const x of [r.minX, r.maxX]) for (const z of [r.minZ, r.maxZ]) expect(shore.at(x, z)).toBeLessThanOrEqual(0);
    expect(C.land.length).toBeLessThan(220);
  });

  it('has sand in its bays, little on its headlands, and about a third of it bank or rock', () => {
    const p = C.coast[0]!.pts;
    let [all, bank, wide] = [0, 0, 0];
    for (let k = 0; k < p.length; k += 2) {
      const len = Math.hypot(p[(k + 2) % p.length]! - p[k]!, p[(k + 3) % p.length]! - p[k + 1]!);
      const s = shore.sandy(p[k]!, p[k + 1]!);
      all += len;
      if (s < BANK) bank += len;
      if (s > 0.6) wide += len;
    }
    console.log(`[county_coast] bank or rock ${((100 * bank) / all).toFixed(0)} %, broad sand ${((100 * wide) / all).toFixed(0)} %`);
    expect(bank / all).toBeGreaterThan(0.28);
    expect(bank / all).toBeLessThan(0.42);
    expect(wide / all).toBeGreaterThan(0.25);
    // The cove in the west is sand; the drive-in's cape is not.
    expect(shore.sandy(-2224, 180)).toBeGreaterThan(0.75);
    expect(shore.sandy(-638, 110)).toBeLessThan(BANK);
    // By the links it is the middle: the beach the rectangles had.
    for (const r of [CAUSEWAY, BRIDGE]) for (const z of [r.minZ, r.maxZ]) for (const d of [2, 8, 20]) expect(Math.abs(shore.sandy(r.minX + d, z) - 0.5)).toBeLessThan(0.1);
  });

  it('lays no sand on a plot or a road, and stands its rocks, scrub and reeds along the water', () => {
    const bad: string[] = [];
    for (const q of C.plots) {
      if (q.kind === 'wild' || q.id === 'lake') continue;
      for (let u = 0; u <= 1; u += 0.05) for (let v = 0; v <= 1; v += 0.05) if (shore.sand(q.rect.minX + (q.rect.maxX - q.rect.minX) * u, q.rect.minZ + (q.rect.maxZ - q.rect.minZ) * v) > 0) bad.push(q.name);
    }
    for (const { road, nodes } of W.roads.outerRoads) for (let k = 1; k < nodes.length; k++) {
      const [a, b] = [W.roads.nodes[nodes[k - 1]!]!, W.roads.nodes[nodes[k]!]!];
      for (let t = 0; t <= 1; t += 0.05) if (a.x + (b.x - a.x) * t < -740 && shore.sand(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t) > -road.width / 2 - 2) bad.push(road.name);
    }
    expect([...new Set(bad)]).toEqual([]);
    const { rocks, stones, reeds, solids } = C.shoreThings;
    console.log(`[county_coast] ${rocks.length} boulders, ${stones.length} stones, ${reeds.length} clumps of reeds`);
    expect(solids.length).toBe(rocks.length);
    expect(rocks.length).toBeGreaterThan(200);
    expect(reeds.length).toBeGreaterThan(200);
    for (const r of [...rocks, ...stones]) {
      expect(shore.at(r.x, r.z)).toBeGreaterThan(-7);
      expect(shore.at(r.x, r.z)).toBeLessThan(16);
      expect(W.isOnRoad(r.x, r.z)).toBe(false);
    }
    for (const r of reeds) expect(r.y + r.h).toBeGreaterThan(WATER_Y + 0.4);
    expect(OLD.layout.country.shoreThings.rocks).toEqual([]);
    expect(OLD.layout.country.shoreThings.solids).toEqual([]);
  });

  it('leaves the Regatta its water, every gate and every leg', () => {
    const shallow: string[] = [];
    let from: { x: number; z: number } = REGATTA_START;
    for (const g of REGATTA_GATES) {
      const n = Math.ceil(Math.hypot(g.x - from.x, g.z - from.z) / 4);
      for (let k = 1; k <= n; k++) {
        const [x, z] = [from.x + ((g.x - from.x) * k) / n, from.z + ((g.z - from.z) * k) / n];
        if (WATER_Y - W.baseGround(x, z) < 2) shallow.push(`${x.toFixed(0)}, ${z.toFixed(0)}`);
      }
      for (let k = 0; k < 12; k++) {
        const [x, z] = [g.x + Math.cos((k * Math.PI) / 6) * REGATTA_GATE_R, g.z + Math.sin((k * Math.PI) / 6) * REGATTA_GATE_R];
        if (WATER_Y - W.baseGround(x, z) < 1) shallow.push(`gate ${x.toFixed(0)}, ${z.toFixed(0)}`);
      }
      from = g;
    }
    expect(shallow).toEqual([]);
  });

  it("keeps the hills' sight cores under the ground, and the sea's shelf to the rectangles its shader takes", () => {
    for (const c of countyCores(C)) for (let u = 0; u <= 1; u += 0.1) for (let v = 0; v <= 1; v += 0.1) expect(W.baseGround(c.minX + (c.maxX - c.minX) * u, c.minZ + (c.maxZ - c.minZ) * v)).toBeGreaterThan(c.y1 - 0.01);
    expect(C.shelf.length).toBeLessThanOrEqual(14);
    for (const [x, z] of pts) if (shore.at(x, z) < 1) {
      const out = Math.min(...C.shelf.map((r) => Math.hypot(Math.max(r.minX - x, 0, x - r.maxX), Math.max(r.minZ - z, 0, z - r.maxZ))));
      expect(out, `the shelf's land from ${x.toFixed(0)}, ${z.toFixed(0)}`).toBeLessThan(60);
    }
  });

  it('lays its farmland in strips along the roads, on free ground', () => {
    const patches = countyPatches(W.layout);
    expect(patches.length).toBeGreaterThan(40);
    expect(countyPatches(OLD.layout)).toEqual([]);
    for (const p of patches) for (let k = 0; k < p.pts.length; k += 2) {
      const [x, z] = [p.pts[k]!, p.pts[k + 1]!];
      expect(shore.at(x, z)).toBeLessThan(-10);
      expect(inLake(x, z)).toBe(false);
      expect(C.plots.some((q) => x > q.rect.minX && x < q.rect.maxX && z > q.rect.minZ && z < q.rect.maxZ)).toBe(false);
    }
  });

  it('answers for the ground as quickly as the rectangles did', () => {
    const time = (w: StaticWorld) => {
      const t = performance.now();
      let s = 0;
      for (let k = 0; k < 200000; k++) s += countryGround(w.layout.country, -2300 + (k * 7.13) % 1600, -580 + (k * 3.77) % 1160);
      expect(s).toBeGreaterThan(-Infinity);
      return performance.now() - t;
    };
    time(OLD);
    time(W);
    const [before, now] = [time(OLD), time(W)];
    console.log(`[county_coast] 200,000 heights: ${before.toFixed(0)} ms on rectangles, ${now.toFixed(0)} ms on the outline; ${C.land.length} rectangles inland`);
    expect(now).toBeLessThan(before * 1.5);
  });
});
