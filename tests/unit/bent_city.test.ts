// A city on a street plan that bends (tests/support/bentPlan.ts, and Saint-Azur's own): what must hold of its shape whatever the plan.

import { describe, expect, it } from 'vitest';
import { makeContact, obbVsObb, type OBB } from '../../src/core/collision';
import { CURB_H, PED_INSET, SIDEWALK_W } from '../../src/world/constants';
import { IDENTITY, inPlanRect, localX, rectCentre, type Frame } from '../../src/world/frame';
import type { Rect } from '../../src/world/layout';
import { carsAt } from '../../src/world/monorail';
import { nearestOnLine } from '../../src/world/outline';
import { laneDist, laneX, laneZ } from '../../src/world/roads';
import { StaticWorld } from '../../src/world/staticWorld';
import { streetPlan } from '../../src/world/streetPlan';
import { bluffRise, CORE_COVER, CORE_INSET, HEAD_BROW, lookoutRail, riseAt, terrainCores } from '../../src/world/terrain';
import { BENT_PLAN } from '../support/bentPlan';

const box = (f: Frame, r: Rect, by = 0): OBB => ({ ...rectCentre(f, r), hw: (r.maxX - r.minX) / 2 + by, hl: (r.maxZ - r.minZ) / 2 + by, h: f.rot });
/** Points every `step` m over a rectangle of a plan, its edges among them. */
function* over(f: Frame, r: Rect, step: number): Generator<[number, number]> {
  const nx = Math.ceil((r.maxX - r.minX) / step);
  const nz = Math.ceil((r.maxZ - r.minZ) / step);
  for (let i = 0; i <= nx; i++) {
    for (let k = 0; k <= nz; k++) {
      const p = rectCentre(f, { minX: r.minX, minZ: r.minZ, maxX: r.minX + (2 * (r.maxX - r.minX) * i) / nx, maxZ: r.minZ + (2 * (r.maxZ - r.minZ) * k) / nz });
      yield [p.x, p.z];
    }
  }
}

describe.each([BENT_PLAN, streetPlan()])('a city that bends: $name', (plan) => {
  const W = new StaticWorld(undefined, plan);
  const L = W.layout;
  const inCity = (x: number) => x >= L.bounds.landMinX;
  const buildings = L.buildings.slice(0, L.country.firstBuilding);

  it('stands every building and garage on dry land off the streets', () => {
    const bad: string[] = [];
    for (const b of [...buildings, ...L.garages.slice(0, L.country.firstGarage).map((g) => ({ id: g.poi, frame: g.frame, rect: g.rect }))]) {
      for (const [x, z] of over(b.frame, b.rect, 2)) if (W.isOnRoad(x, z) || W.waterDepth(x, z) > 0) bad.push(`${b.id} at ${x.toFixed(1)}, ${z.toFixed(1)}`);
    }
    expect(bad.slice(0, 10)).toEqual([]);
  });

  it('keeps every building clear of every other', () => {
    const c = makeContact();
    const bad: string[] = [];
    buildings.forEach((a, i) => buildings.slice(i + 1).forEach((b) => obbVsObb(box(a.frame, a.rect, -0.02), box(b.frame, b.rect, -0.02), c) && bad.push(`${a.id} and ${b.id}`)));
    expect(bad).toEqual([]);
  });

  it("keeps every lot a pavement's width inside its block's kerb", () => {
    const bad = L.blocks.flatMap((b) => [...over(b.frame, b.lot, 3)].map(([x, z]) => nearestOnLine(b.outline, x, z, true).d).filter((d) => d < SIDEWALK_W - 0.15).map((d) => `${b.bi}, ${b.bj}: ${d.toFixed(2)}`));
    expect(bad.slice(0, 10)).toEqual([]);
  });

  it('runs every lane and every turn over asphalt, a car wide', () => {
    const bad: string[] = [];
    for (const l of W.roads.gridLanes) {
      const on = (x: number, z: number, what: string) => W.isOnRoad(x, z) && W.waterDepth(x, z) < 0 || bad.push(`${what} of lane ${l.id} (${l.line.name}) at ${x.toFixed(1)}, ${z.toFixed(1)}`);
      for (let s = 0; s <= l.length; s += 2) {
        const [x, z] = [laneX(l, s), laneZ(l, s)];
        for (let a = 0; a < 8; a++) on(x + Math.cos(a * 0.785) * 1.2, z + Math.sin(a * 0.785) * 1.2, 'the way');
      }
      for (const t of l.turns) if (t.to.id < W.roads.gridLaneCount && t.legal) for (let k = 0; k < t.pts.length; k += 2) for (let a = 0; a < 8; a++) on(t.pts[k]! + Math.cos(a * 0.785) * 1, t.pts[k + 1]! + Math.sin(a * 0.785) * 1, `a ${t.kind} turn`);
    }
    expect(bad.slice(0, 10)).toEqual([]);
  });

  it('keeps every walk off the streets and out of the water but at its crosswalks', () => {
    const bad: string[] = [];
    for (const n of W.walk.nodes) {
      if (!inCity(n.x)) continue;
      if (W.isOnRoad(n.x, n.z) || W.waterDepth(n.x, n.z) > 0) bad.push(`node ${n.id} at ${n.x.toFixed(1)}, ${n.z.toFixed(1)}`);
      for (const e of n.edges) {
        const m = W.walk.nodes[e.to]!;
        for (let k = 1; k < 10 && !e.crosswalk; k++) {
          const [x, z] = [n.x + ((m.x - n.x) * k) / 10, n.z + ((m.z - n.z) * k) / 10];
          if (inCity(x) && (W.isOnRoad(x, z) || W.waterDepth(x, z) > 0)) bad.push(`${n.id} to ${m.id} at ${x.toFixed(1)}, ${z.toFixed(1)}`);
        }
      }
    }
    expect(bad.slice(0, 10)).toEqual([]);
  });

  it('joins every walk of the city', () => {
    const start = W.walk.nodes.findIndex((n) => inCity(n.x));
    const seen = new Set([start]);
    for (const id of seen) for (const e of W.walk.nodes[id]!.edges) seen.add(e.to);
    expect(W.walk.nodes.filter((n) => inCity(n.x) && !seen.has(n.id)).map((n) => `${n.x.toFixed(0)}, ${n.z.toFixed(0)}`)).toEqual([]);
  });

  it('stands every place on dry ground off the streets, near a walk', () => {
    const bad: string[] = [];
    for (const p of L.pois) {
      if (!inCity(p.x) || p.kind === 'marina') continue;
      const near = Math.min(...W.walk.walkEdges.map(([a, b]) => nearestOnLine([W.walk.nodes[a]!.x, W.walk.nodes[a]!.z, W.walk.nodes[b]!.x, W.walk.nodes[b]!.z], p.x, p.z).d));
      if (W.isOnRoad(p.x, p.z) || W.waterDepth(p.x, p.z) > 0 || near > PED_INSET) bad.push(`${p.id}: ${near.toFixed(1)} m from a walk`);
    }
    expect(bad).toEqual([]);
  });

  it('opens every shop onto ground a body can stand on', () => {
    expect(W.places.rooms.filter((p) => !W.isFree(p.outside.x, p.outside.z, 0.35)).map((p) => p.spec.id)).toEqual([]);
    expect(W.places.rooms.map((p) => p.spec.id)).toEqual(new StaticWorld().places.rooms.map((p) => p.spec.id));
  });

  it('stands the street furniture off the asphalt and out of the sea', () => {
    const kinds = new Set(['lamp', 'signal', 'tree', 'palm', 'bench', 'bin', 'hydrant', 'billboard', 'crane']);
    const bad = L.props.filter((p) => inCity(p.x) && kinds.has(p.kind) && (W.isOnRoad(p.x, p.z) || W.waterDepth(p.x, p.z) > 0)).map((p) => `${p.kind} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
    expect(bad.slice(0, 10)).toEqual([]);
  });

  it("puts the stunt ramps, their run-up and their landing on land", () => {
    const bad = L.ramps.filter((r) => inCity(r.x)).flatMap((r) => [-30, 0, 40].filter((s) => W.waterDepth(r.x + Math.sin(r.heading) * s, r.z + Math.cos(r.heading) * s) > 0).map((s) => `ramp ${r.id} ${s} m on`));
    expect(bad).toEqual([]);
  });

  it("runs the monorail down the canal's middle, its pylons in the water and clear of every lane and deck, its stations on the platforms' side of the banks", () => {
    const m = L.monorail;
    const bad: string[] = [];
    for (const p of m.pylons) {
      const at = `pylon at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`;
      expect(nearestOnLine(L.shape!.canal, p.x, p.z).d).toBeLessThan(0.01);
      if (W.waterDepth(p.x, p.z) < 5) bad.push(`${at} on the ground`);
      if (L.decks.some((d) => inPlanRect(d.frame, d.rect, p.x, p.z, 1.5))) bad.push(`${at} by a deck`);
      if (W.roads.lanes.some((l) => laneDist(l, p.x, p.z) < 8)) bad.push(`${at} by a lane`);
    }
    m.pylons.slice(1).forEach((p, i) => expect(p.s - m.pylons[i]!.s).toBeLessThanOrEqual(45));
    expect(m.stations.map((s) => s.name)).toEqual(['Northshore', 'Seaview']);
    for (const s of m.stations) {
      if (!W.isFree(s.foot.x, s.foot.z, 0.5) || W.isOnRoad(s.foot.x, s.foot.z)) bad.push(`the foot of ${s.name}`);
      // The three cars stand straight along the platform, a step from it.
      for (const c of carsAt(m, s.s)) if (Math.abs(localX(s.frame, c.x, c.z) - s.x) > 0.15) bad.push(`a car at ${s.name}`);
      for (const [x, z] of over(s.frame, s.tower, 1)) if (W.isOnRoad(x, z) || W.waterDepth(x, z) > 0) bad.push(`${s.name}'s tower at ${x.toFixed(1)}, ${z.toFixed(1)}`);
    }
    expect(bad.slice(0, 10)).toEqual([]);
  });

  it("keeps every lane dry, the county's and the links to it too", () => {
    const bad: string[] = [];
    for (const l of W.roads.lanes) for (let s = 0; s <= l.length; s += 2) if (W.waterDepth(laneX(l, s), laneZ(l, s)) > 0) bad.push(`lane ${l.id} at ${laneX(l, s).toFixed(1)}, ${laneZ(l, s).toFixed(1)}`);
    expect(bad.slice(0, 10)).toEqual([]);
  });

  it('holds with the coast, the kerbs and the ground telling the same story', () => {
    for (const c of L.coast) expect(c.edge.length).toBe(c.pts.length / 2);
    const bad: string[] = [];
    for (const k of L.kerbs) {
      expect(k.back.length).toBe(k.pts.length);
      for (let q = 0; q < k.pts.length; q += 2) {
        const mid = [(k.pts[q]! + k.back[q]!) / 2, (k.pts[q + 1]! + k.back[q + 1]!) / 2] as const;
        if (W.isOnRoad(...mid) || W.waterDepth(...mid) > 0) bad.push(`${k.kind} at ${mid[0].toFixed(1)}, ${mid[1].toFixed(1)}`);
      }
    }
    expect(bad.slice(0, 10)).toEqual([]);
  });

  it("raises Azur Point as a hill in its coast's own shape: no wall but a low scarp by the sea, the lighthouse on its level top", () => {
    const hill = bluffRise(L.rises);
    const q = hill.bounds;
    const up = (x: number, z: number) => riseAt(L.rises, x, z);
    const dry = (x: number, z: number) => W.waterDepth(x, z) <= 0;
    let steepest = 0;
    let scarp = 0;
    let shore = 0;
    for (let x = q.minX; x < q.maxX; x += 1) {
      for (let z = q.minZ; z < q.maxZ; z += 1) {
        if (!dry(x, z)) continue;
        const edge = !dry(x + 1, z) || !dry(x, z + 1) || !dry(x - 1, z) || !dry(x, z - 1);
        // (But for the Bend's spur, where the top reaches the sea and one dives off it: bend.test.ts.)
        const { spur } = L.plan;
        if (spur && Math.abs(x - spur[0]) < spur[2] * 1.3 && z < spur[1] + HEAD_BROW + spur[2] * 1.3) expect(Math.hypot(up(x + 1, z) - up(x, z), dry(x, z + 1) ? up(x, z + 1) - up(x, z) : 0), `the spur at ${x}, ${z}`).toBeLessThan(edge ? 12 : 1);
        else if (edge) scarp = Math.max(scarp, up(x, z));
        else steepest = Math.max(steepest, Math.hypot(up(x + 1, z) - up(x, z), up(x, z + 1) - up(x, z)));
        if (edge) shore++;
        if (W.isOnRoad(x, z)) expect(up(x, z), `on the road at ${x}, ${z}`).toBeLessThan(1e-6);
      }
    }
    expect(shore).toBeGreaterThan(100);
    expect(steepest).toBeLessThan(0.7);
    expect(scarp).toBeLessThan(2.6);
    const light = L.props.find((p) => p.kind === 'lighthouse')!;
    const rail = lookoutRail(L);
    const point = L.headlands.find((h) => h.name === 'Azur Point')!;
    // The tests' own plan has a point too short for a level top.
    if (plan !== BENT_PLAN) for (const [x, z] of [[light.x - 9, light.z - 7], [light.x + 9, light.z + 11], [rail.minX, rail.minZ], [rail.maxX, rail.minZ]] as const) expect(up(x, z), `the top at ${x}, ${z}`).toBeCloseTo(hill.height, 3);
    for (let z = light.z + 12; z < point.box!.maxZ; z += 1) expect(Math.abs(up(light.x, z + 1) - up(light.x, z)), `the path at ${z}`).toBeLessThan(0.21);
    // Smuggler's Isle, which reaches into the hill's box, lies flat.
    const key = L.headlands.find((h) => h.name === "Smuggler's Isle")!;
    for (const r of key.rects) for (const [x, z] of over(IDENTITY, r, 4)) expect(up(x, z)).toBe(0);
    for (const c of terrainCores([hill])) for (const [x, z] of over(IDENTITY, { minX: c.minX - CORE_INSET, minZ: c.minZ - CORE_INSET, maxX: c.maxX + CORE_INSET, maxZ: c.maxZ + CORE_INSET }, 2)) expect(CURB_H + up(x, z)).toBeGreaterThan(c.y1 + CORE_COVER - 1e-3);
  });
});
