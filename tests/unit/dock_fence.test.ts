// The docks' chain-link fence (src/world/dockFence.ts): props appended after every other, with contiguous colliders. A car
// flattens it, whoever drives, and people go round by the gates.

import { describe, expect, it } from 'vitest';
import { chainFrameGeometry, chainWireGeometry } from '../../src/render/city/chainLink';
import { containerYards, dockFence, FENCE, FENCE_GATE } from '../../src/world/dockFence';
import { rectContains } from '../../src/world/layout';
import { isSolidForSight } from '../../src/world/colliders';
import { input, makeSim, placeInCar, step, teleport, world } from './helpers';
import { dist, officer } from './r2_police_helpers';

const W = world();
const L = W.layout;
const runs = L.props.slice(L.firstDockFence);
const first = W.propColliders[L.firstDockFence]!;
const own = W.grid.colliders.slice(first, first + runs.length);
const yards = containerYards(L);
/** A length towards the street in the east of the first block, one a car can come at from the road. */
const run = runs.find((p) => p.x > -379 && p.x < -377 && p.color !== FENCE_GATE)!;

describe("the docks' fence", () => {
  it('stands last among the props, breakable, and hides nothing', () => {
    expect(runs.length).toBeGreaterThan(60);
    expect(runs.every((p) => p.kind === 'chainlink')).toBe(true);
    expect(L.props.slice(0, L.firstDockFence).some((p) => p.kind === 'chainlink')).toBe(false);
    expect(dockFence(L)).toEqual(runs);
    expect(own).toHaveLength(runs.length);
    own.forEach((c, i) => {
      expect(c.propIndex).toBe(L.firstDockFence + i);
      expect(c.breakable).toBe(true);
      expect(isSolidForSight(c)).toBe(false);
      expect(c.minX <= runs[i]!.x && c.maxX >= runs[i]!.x && c.minZ <= runs[i]!.z && c.maxZ >= runs[i]!.z).toBe(true);
    });
  });

  it('stands clear of the roads, the ways people walk, the boxes, the garages and every place of the layout', () => {
    const near = (p: { x: number; z: number }, d: number) => runs.some((r) => {
      const along = Math.abs(Math.sin(r.rot)) > 0.7;
      return Math.hypot(Math.max(0, Math.abs((along ? p.z - r.z : p.x - r.x)) - FENCE.run / 2), along ? p.x - r.x : p.z - r.z) < d;
    });
    for (const r of runs) expect(W.isOnRoad(r.x, r.z)).toBe(false);
    for (const s of L.openSpots) expect(near(s, 2.5)).toBe(false);
    for (const s of L.parking) expect(near(s, 3)).toBe(false);
    for (const p of L.pois) expect(near(p, 5), p.id).toBe(false);
    for (const g of L.garages) for (const r of runs) expect(rectContains(g.rect, r.x, r.z, 6)).toBe(false);
    for (const n of W.walk.nodes) {
      for (const e of n.edges) {
        const m = W.walk.nodes[e.to]!;
        const len = Math.hypot(m.x - n.x, m.z - n.z);
        for (let t = 0; t <= len; t += 1) expect(near({ x: n.x + ((m.x - n.x) * t) / len, z: n.z + ((m.z - n.z) * t) / len }, 0.7)).toBe(false);
      }
    }
    for (const c of W.grid.colliders) {
      if (c.y0 > 2.5 || (c.id >= first && c.id < first + runs.length)) continue;
      for (const r of own) expect(c.maxX > r.minX && c.minX < r.maxX && c.maxZ > r.minZ && c.minZ < r.maxZ, `${c.tag} at ${c.cx}, ${c.cz}`).toBe(false);
    }
  });

  it('leaves a gate a lorry takes in every side towards the street, and never more than 24 m without an opening', () => {
    for (const y of yards) {
      const own = runs.filter((p) => rectContains(y.rect, p.x, p.z));
      for (const along of [true, false]) {
        const lines = new Set(own.filter((p) => (Math.abs(Math.cos(p.rot)) > 0.7) === along).map((p) => (along ? p.z : p.x)));
        for (const line of lines) {
          const t = own.filter((p) => (Math.abs(Math.cos(p.rot)) > 0.7) === along && (along ? p.z : p.x) === line).map((p) => (along ? p.x : p.z)).sort((a, b) => a - b);
          // Between two lengths, or at a corner of the yard.
          const [a, b] = along ? [y.rect.minX, y.rect.maxX] : [y.rect.minZ, y.rect.maxZ];
          const all = [a - FENCE.run / 2, ...t, b + FENCE.run / 2];
          expect(Math.max(...all.slice(1).map((v, i) => v - all[i]! - FENCE.run)), `the side at ${line}`).toBeGreaterThan(5.5);
          let from = t[0]!;
          t.forEach((v, i) => {
            if (i && v - t[i - 1]! > FENCE.run + 0.1) from = v;
            expect(v - from + FENCE.run).toBeLessThanOrEqual(24.1);
          });
        }
      }
    }
  });

  it("goes down before a player's car and a car the police drive", () => {
    for (const police of [false, true]) {
      const sim = makeSim({ seed: 4, police: false });
      const k = L.firstDockFence + runs.indexOf(run);
      const c = sim.world.grid.colliders[sim.world.propColliders[k]!]!;
      const v = sim.spawnVehicle(police ? 'police' : 'sedan', run.x + 9, run.z, -Math.PI / 2);
      if (!police) placeInCar(sim, v);
      const fell: number[] = [];
      sim.events.on('propBroken', (e) => fell.push(e.index));
      v.vel.x = -12;
      step(sim, 1.2, police ? input() : input({ throttle: 1 } as never));
      expect(c.broken).toBe(true);
      expect(fell).toContain(k);
      expect(v.speed).toBeGreaterThan(2);
    }
  });

  it('stops a player on foot, who comes in by the gate; an officer after one finds the way round', () => {
    const sim = makeSim({ seed: 4, police: false });
    teleport(sim, run.x + 2, run.z);
    step(sim, 2, input({ moveX: -1, moveZ: 0, sprint: true } as never));
    const free = [...yards].find((y) => rectContains(y.rect, run.x, run.z))!;
    expect(sim.playerPos().x > run.x || !rectContains(free.rect, sim.playerPos().x, sim.playerPos().z)).toBe(true);
    for (const side of [2.5, -2.5]) {
      const s = makeSim({ seed: 6, police: true });
      teleport(s, run.x - 1.3, run.z);
      const cop = officer(s, run.x + side, run.z);
      s.cheats.godMode = true;
      s.wanted.setLevel(1);
      let nearest = Infinity;
      step(s, 25, () => {
        nearest = Math.min(nearest, dist(cop.pos, s.playerPos()));
        return input();
      });
      expect(nearest).toBeLessThan(1.8);
    }
  });

  it('is drawn as high and as long as it is solid', () => {
    for (const gate of [false, true]) {
      for (const g of [chainFrameGeometry(gate), chainWireGeometry(gate)]) {
        g.computeBoundingBox();
        const b = g.boundingBox!;
        expect(b.max.y).toBeCloseTo(FENCE.h, 1);
        expect(b.max.x - b.min.x).toBeLessThan(FENCE.run + 0.35);
        expect(b.min.z).toBeGreaterThan(-0.3);
      }
    }
  });
});
