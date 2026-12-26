// The docks' fences and yards and the cemetery's wall on a street plan that bends: laid out in plans, standing in the world.

import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { boxMatrix } from '../../src/render/city/dockLight';
import { boxGaps, CONTAINER, dockThings, dockYards } from '../../src/render/city/dockPlan';
import { groundPlan, parkAt, PARK_STEP } from '../../src/render/city/parkMap';
import { makeContact, obbVsObb, type OBB } from '../../src/core/collision';
import { attractionOf } from '../../src/world/attractions';
import { SIDEWALK_W } from '../../src/world/constants';
import { containerDoors, isTurned } from '../../src/world/containers';
import { containerYards, docksBlock, FENCE } from '../../src/world/dockFence';
import { inPlanRect, localX, localZ, planRect, rectCentre, toWorld } from '../../src/world/frame';
import { nearestOnLine } from '../../src/world/outline';
import { StaticWorld } from '../../src/world/staticWorld';
import { streetPlan } from '../../src/world/streetPlan';
import { BENT_PLAN } from '../support/bentPlan';

describe.each([BENT_PLAN, streetPlan()])('on a city that bends: $name', (plan) => {
  const W = new StaticWorld(undefined, plan);
  const L = W.layout;
  const runs = L.props.slice(L.firstDockFence);
  const yards = containerYards(L);
  const { frame, rect: lot, anchors } = attractionOf(L, 'cemetery');
  const boxOf = (p: { x: number; z: number; rot: number; w: number; d: number }): OBB => ({ x: p.x, z: p.z, hw: p.w / 2, hl: p.d / 2, h: p.rot });
  const wall = W.cemeteryWall.map(({ rect: r }): OBB => ({ ...rectCentre(frame, r), hw: (r.maxX - r.minX) / 2, hl: (r.maxZ - r.minZ) / 2, h: frame.rot }));
  /** The solids of both, and every older one a body or a car can meet. */
  const first = W.propColliders[L.firstDockFence]!;
  const older = W.grid.colliders.slice(0, first - W.cemeteryWall.length).filter((c) => c.y0 < 2.5 && c.tag !== 'terrain');
  const c = makeContact();

  it('stands every fence inside its yard, along a pavement, off the road and as solid as it is drawn', () => {
    expect(runs.length).toBeGreaterThan(5);
    const solid = W.grid.colliders.slice(first, first + runs.length);
    runs.forEach((p, i) => {
      const yard = yards.find((y) => inPlanRect(y.frame, y.rect, p.x, p.z))!;
      // Its front looks out over a pavement to the street.
      const out = { x: p.x + Math.sin(p.rot) * 7.4, z: p.z + Math.cos(p.rot) * 7.4 };
      expect(nearestOnLine(docksBlock(L, planRect(yard.frame, yard.rect))!.outline, p.x, p.z, true).d).toBeLessThan(8);
      expect(inPlanRect(yard.frame, yard.rect, out.x, out.z)).toBe(false);
      for (const s of [-1, 1]) {
        const [x, z] = [p.x + (Math.cos(p.rot) * s * FENCE.run) / 2, p.z - (Math.sin(p.rot) * s * FENCE.run) / 2];
        expect(inPlanRect(yard.frame, yard.rect, x, z, 0.01)).toBe(true);
        expect(W.isOnRoad(x, z)).toBe(false);
        // Solid at both its ends, and not beside them.
        const near = { x: p.x + (Math.cos(p.rot) * s * (FENCE.run - 0.4)) / 2, z: p.z - (Math.sin(p.rot) * s * (FENCE.run - 0.4)) / 2 };
        expect(obbVsObb(boxOf(p), { ...near, hw: 0.05, hl: 0.05, h: 0 }, c)).toBe(true);
        expect(near.x >= solid[i]!.minX && near.x <= solid[i]!.maxX && near.z >= solid[i]!.minZ && near.z <= solid[i]!.maxZ).toBe(true);
        expect(W.isFree(near.x, near.z, 0.1)).toBe(false);
        expect(W.isFree(near.x + Math.sin(p.rot) * 0.3, near.z + Math.cos(p.rot) * 0.3, 0.15)).toBe(true);
      }
    });
  });

  it('keeps the fences and the wall clear of everything older, of the walks and of where pickups lie', () => {
    const bad: string[] = [];
    const all = [...runs.map((p) => ({ what: 'fence', box: boxOf(p) })), ...wall.map((box) => ({ what: 'wall', box }))];
    for (const { what, box } of all) {
      const at = `${what} at ${box.x.toFixed(1)}, ${box.z.toFixed(1)}`;
      for (const s of L.openSpots) {
        const [u, v] = [Math.cos(box.h) * (s.x - box.x) - Math.sin(box.h) * (s.z - box.z), Math.sin(box.h) * (s.x - box.x) + Math.cos(box.h) * (s.z - box.z)];
        if (Math.hypot(Math.max(0, Math.abs(u) - box.hw), Math.max(0, Math.abs(v) - box.hl)) < 2.4) bad.push(`${at}: an open spot`);
      }
      for (const [a, b] of W.walk.walkEdges) {
        const [p, q] = [W.walk.nodes[a]!, W.walk.nodes[b]!];
        if (!(p.x >= L.bounds.landMinX && q.x >= L.bounds.landMinX)) continue;
        const way: OBB = { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2, hw: 0.35, hl: Math.hypot(q.x - p.x, q.z - p.z) / 2, h: Math.atan2(q.x - p.x, q.z - p.z) };
        if (obbVsObb(box, way, c)) bad.push(`${at}: the walk from ${a} to ${b}`);
      }
      // What is round is taken as the square round it, a little less than its own.
      // The tests' plan gives the cemetery a lot narrower than its vaults stand apart.
      for (const o of older) {
        if (what === 'wall' && plan === BENT_PLAN && o.tag === 'building') continue;
        const [hw, hl] = [(o.maxX - o.minX) / 2, (o.maxZ - o.minZ) / 2];
        if (Math.hypot(o.cx - box.x, o.cz - box.z) > Math.hypot(hw, hl) + Math.hypot(box.hw, box.hl)) continue;
        const solid: OBB = o.obb ?? { x: o.cx, z: o.cz, hw: hw * (o.circle ? 0.75 : 1), hl: hl * (o.circle ? 0.75 : 1), h: 0 };
        if (obbVsObb(box, solid, c)) bad.push(`${at}: ${o.tag} at ${o.cx.toFixed(1)}, ${o.cz.toFixed(1)}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('leaves the gate of every fenced side as wide as a lorry', () => {
    for (const y of yards) {
      const mine = runs.filter((p) => inPlanRect(y.frame, y.rect, p.x, p.z)).map((p) => ({ x: localX(y.frame, p.x, p.z), z: localZ(y.frame, p.x, p.z), side: Math.round(((p.rot - y.frame.rot) / (Math.PI / 2) + 4) % 4) % 4 }));
      for (const side of new Set(mine.map((p) => p.side))) {
        const alongX = side % 2 === 0;
        const t = mine.filter((p) => p.side === side).map((p) => (alongX ? p.x : p.z)).sort((a, b) => a - b);
        const all = [(alongX ? y.rect.minX : y.rect.minZ) - FENCE.run / 2, ...t, (alongX ? y.rect.maxX : y.rect.maxZ) + FENCE.run / 2];
        expect(Math.max(...all.slice(1).map((v, i) => v - all[i]! - FENCE.run))).toBeGreaterThan(5.5);
      }
    }
  });

  it("closes the cemetery but for its gate and gaps, and lets one walk in", () => {
    const long = W.cemeteryWall.filter((p) => p.out).reduce((s, { rect: r }) => s + Math.max(r.maxX - r.minX, r.maxZ - r.minZ), 0);
    expect(long).toBeGreaterThan(0.75 * 2 * (lot.maxX - lot.minX + lot.maxZ - lot.minZ));
    const x = (anchors.gate.x0 + anchors.gate.x1) / 2;
    for (let z = lot.minZ - 3; z < lot.minZ + 4; z += 0.25) {
      const p = toWorld(frame, x, z);
      expect(W.isFree(p.x, p.z, 0.8), `${z - lot.minZ} m in`).toBe(true);
    }
  });

  it("draws each park's ground in a place of its own on the one map, and the cemetery's path out to the pavement", () => {
    const areas = groundPlan(L).map((a) => ({ a, u1: a.u + (a.box.maxX - a.box.minX + 2) / PARK_STEP, v1: a.v + (a.box.maxZ - a.box.minZ + 2) / PARK_STEP }));
    for (const p of areas) {
      expect([p.u1 <= p.a.map.w, p.v1 <= p.a.map.h], p.a.zone).toEqual([true, true]);
      for (const q of areas) if (p !== q) expect(p.a.u < q.u1 && q.a.u < p.u1 && p.a.v < q.v1 && q.a.v < p.v1, `${p.a.zone} and ${q.a.zone}`).toBe(false);
    }
    const x = (anchors.gate.x0 + anchors.gate.x1) / 2;
    const block = L.blocks.find((b) => b.frame === frame)!;
    for (let z = lot.minZ - 1; ; z--) {
      const p = toWorld(frame, x, z);
      if (nearestOnLine(block.outline, p.x, p.z, true).d < SIDEWALK_W + 1) break;
      expect(parkAt(L, p.x, p.z)![1], `${lot.minZ - z} m before the gate`).toBeGreaterThan(200);
    }
    // And none that comes out of the closed wall.
    for (const { rect: r, out } of W.cemeteryWall) {
      for (let k = 0; out && k <= 40; k++) {
        const p = toWorld(frame, out[0] ? (out[0] < 0 ? lot.minX : lot.maxX) + out[0] : r.minX + 1.5 + ((r.maxX - r.minX - 3) * k) / 40, out[1] ? (out[1] < 0 ? lot.minZ : lot.maxZ) + out[1] : r.minZ + 1.5 + ((r.maxZ - r.minZ - 3) * k) / 40);
        if (nearestOnLine(block.outline, p.x, p.z, true).d > SIDEWALK_W) expect(parkAt(L, p.x, p.z)![1], `gravel at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`).toBeLessThan(128);
      }
    }
  });

  it('draws every box as its collider stands, its doors where the dockers work', () => {
    const [m, v] = [new THREE.Matrix4(), new THREE.Vector3()];
    L.props.forEach((p, i) => {
      if (p.kind !== 'container') return;
      boxMatrix(p, isTurned(p), m);
      const doors = containerDoors(p);
      v.set(0, 0, CONTAINER.len / 2).applyMatrix4(m);
      expect(Math.hypot(v.x - doors.x, v.z - doors.z)).toBeLessThan(0.01);
      const { obb, minX, maxX, minZ, maxZ } = W.grid.colliders[W.propColliders[i]!]!;
      const solid = obb ?? { x: p.x, z: p.z, hw: (maxX - minX) / 2, hl: (maxZ - minZ) / 2, h: 0 };
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        v.set((a * CONTAINER.wid) / 2, 0, (b * CONTAINER.len) / 2).applyMatrix4(m);
        const [dx, dz] = [v.x - solid.x, v.z - solid.z];
        expect(Math.abs(Math.cos(solid.h) * dx - Math.sin(solid.h) * dz)).toBeCloseTo(solid.hw, 2);
        expect(Math.abs(Math.sin(solid.h) * dx + Math.cos(solid.h) * dz)).toBeCloseTo(solid.hl, 2);
      }
    });
  });

  it("paves the docks' yards alone, and stands what lies about in the gaps between two boxes", () => {
    const things = dockThings(W);
    const gaps = boxGaps(L);
    expect(gaps.length).toBeGreaterThan(8);
    expect(dockYards(L).every((y) => docksBlock(L, planRect(y.frame, y.rect)))).toBe(true);
    for (const t of things) {
      expect(gaps.some((g) => Math.hypot(g.x - t.x, g.z - t.z) < 1)).toBe(true);
      for (const p of L.props) if (p.kind === 'container') expect(obbVsObb({ x: t.x, z: t.z, hw: 0.2, hl: 0.2, h: t.rot }, boxOf(p), c)).toBe(false);
    }
  });
});
