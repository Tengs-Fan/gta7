// The cemetery's wall (src/world/cemeteryWall.ts): solid last of all, open where the paths and the gate are, clear of every
// route and place the sim uses, a wall to a car, and low enough to be jumped at a run as the quays' parapets are.

import { describe, expect, it } from 'vitest';
import * as activities from '../../src/sim/activities/places';
import * as shared from '../../src/sim/activities/shared';
import * as runs from '../../src/sim/activities/streetRun';
import * as scramble from '../../src/sim/activities/scramble';
import * as spots from '../../src/sim/missions/spots';
import { attractionOf } from '../../src/world/attractions';
import { CURB_H } from '../../src/world/constants';
import { PARAPET_H, rectCX, rectCZ, type Rect } from '../../src/world/layout';
import { input, makeSim, step, teleport, world } from './helpers';

const W = world();
const wall = W.cemeteryWall;
const lot = attractionOf(W.layout, 'cemetery').rect;
const inWall = (x: number, z: number, grow: number) => wall.some(({ rect: r }) => x > r.minX - grow && x < r.maxX + grow && z > r.minZ - grow && z < r.maxZ + grow);

/** Every {x, z} to be found in `v`, however deep. */
function points(v: unknown, seen = new Set<unknown>(), out: Array<{ x: number; z: number }> = []): Array<{ x: number; z: number }> {
  if (typeof v !== 'object' || v === null || seen.has(v) || ArrayBuffer.isView(v)) return out;
  seen.add(v);
  const p = v as { x?: unknown; z?: unknown };
  if (typeof p.x === 'number' && typeof p.z === 'number') out.push({ x: p.x, z: p.z });
  for (const q of v instanceof Map ? v.values() : Object.values(v)) points(q, seen, out);
  return out;
}

describe("the cemetery's wall", () => {
  it('stands just before the dock fences in the colliders, a piece each, as high as the parapets of the quays', () => {
    const fence = W.propColliders[W.layout.firstDockFence]!;
    const own = W.grid.colliders.slice(fence - wall.length, fence);
    expect(own).toHaveLength(wall.length);
    own.forEach((c, i) => {
      const { rect, top } = wall[i]!;
      expect([c.minX, c.minZ, c.maxX, c.maxZ, c.y0, c.y1, c.tag, c.breakable, c.propIndex]).toEqual([rect.minX, rect.minZ, rect.maxX, rect.maxZ, CURB_H, top, 'wall', false, -1]);
    });
    expect(new Set(wall.filter((p) => p.out).map((p) => p.top))).toEqual(new Set([CURB_H + PARAPET_H]));
    expect(wall.filter((p) => !p.out).length).toBe(2);
  });

  it('opens at the gate, at the four paths to the west, and behind the bin and the two benches, as the iron fence did', () => {
    const gaps = (out: readonly [number, number], lo: (r: Rect) => number, hi: (r: Rect) => number) => {
      const s = wall.filter((p) => p.out?.[0] === out[0] && p.out[1] === out[1]).map((p) => [lo(p.rect), hi(p.rect)] as const).sort((a, b) => a[0] - b[0]);
      return s.slice(1).map((p, i) => [s[i]![1], p[0]].map((v) => Math.round(v * 10) / 10));
    };
    expect(gaps([0, -1], (r) => r.minX, (r) => r.maxX)).toEqual([[-325.6, -318.4], [-306.4, -301.6]]);
    expect(gaps([0, 1], (r) => r.minX, (r) => r.maxX)).toEqual([[-354.4, -349.6]]);
    expect(gaps([-1, 0], (r) => r.minZ, (r) => r.maxZ)).toEqual([[-350, -342.8], [-326, -318.8], [-309.2, -302], [-292.4, -285.2]]);
    expect(gaps([1, 0], (r) => r.minZ, (r) => r.maxZ)).toEqual([[-314, -309.2]]);
  });

  it('stands on no route people walk, no road, and nothing the layout, the missions or the activities place', () => {
    const { nodes } = W.walk;
    for (const n of nodes) {
      for (const e of n.edges) {
        const m = nodes[e.to]!;
        const len = Math.hypot(m.x - n.x, m.z - n.z);
        for (let t = 0; t <= len; t += 0.25) expect(inWall(n.x + ((m.x - n.x) * t) / len, n.z + ((m.z - n.z) * t) / len, 0.6), `walk ${n.id} to ${m.id}`).toBe(false);
      }
    }
    for (const { rect: r } of wall) for (const x of [r.minX, rectCX(r), r.maxX]) for (const z of [r.minZ, rectCZ(r), r.maxZ]) expect(W.isOnRoad(x, z)).toBe(false);
    const sim = makeSim();
    const placed = points([W.layout.pois, W.layout.openSpots, W.layout.parking, W.layout.props, W.layout.ramps, W.parkLamps, attractionOf(W.layout, 'cemetery').anchors, sim.interactions.markers, sim.pickups]);
    for (const mod of [activities, shared, runs, scramble, spots]) {
      for (const f of Object.values(mod)) {
        if (typeof f !== 'function') {
          points(f, new Set(), placed);
          continue;
        }
        // The modules' own finders of places take the world or its layout; what takes more is a rule, not a place.
        if (f.length !== 1) continue;
        for (const arg of [W, W.layout]) {
          try {
            points((f as (w: unknown) => unknown)(arg), new Set(), placed);
          } catch {
            // Not one of them.
          }
        }
      }
    }
    expect(placed.length).toBeGreaterThan(4000);
    const near = placed.filter((p) => p.x > lot.minX - 6 && p.x < lot.maxX + 6 && p.z > lot.minZ - 6 && p.z < lot.maxZ + 6);
    expect(near.length).toBeGreaterThan(150);
    expect(near.filter((p) => inWall(p.x, p.z, 0.35))).toEqual([]);
  });

  it('leaves every open spot, epitaph and vault to be walked to from the pavement', () => {
    // A walker's width through a half-metre grid.
    const cell = 0.5;
    const [w, h] = [Math.round((lot.maxX - lot.minX + 8) / cell), Math.round((lot.maxZ - lot.minZ + 8) / cell)];
    const at = (i: number, j: number) => [lot.minX - 4 + (i + 0.5) * cell, lot.minZ - 4 + (j + 0.5) * cell] as const;
    const seen = new Set<number>([0]);
    const todo = [0];
    while (todo.length) {
      const k = todo.pop()!;
      const [i, j] = [k % w, Math.floor(k / w)];
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const [p, q] = [i + di, j + dj];
        const n = q * w + p;
        if (p < 0 || q < 0 || p >= w || q >= h || seen.has(n) || !W.isFree(...at(p, q), 0.36)) continue;
        seen.add(n);
        todo.push(n);
      }
    }
    const reached = (x: number, z: number) => [...seen].some((k) => {
      const [px, pz] = at(k % w, Math.floor(k / w));
      return Math.hypot(px - x, pz - z) < 0.8;
    });
    const { epitaphs, crypt } = attractionOf(W.layout, 'cemetery').anchors;
    const inside = W.layout.openSpots.filter((s) => s.x > lot.minX && s.x < lot.maxX && s.z > lot.minZ && s.z < lot.maxZ);
    expect(inside.length).toBe(15);
    for (const s of [...inside, ...epitaphs, crypt]) expect(reached(s.x, s.z), `${s.x}, ${s.z}`).toBe(true);
  });

  it('stops a car that runs into it, at a crawl and at speed', () => {
    for (const speed of [6, 25]) {
      const sim = makeSim({ police: false });
      // From the road, north: nothing else stands before the wall there.
      const v = sim.spawnVehicle('sedan', -339, lot.maxZ + 9, Math.PI);
      v.vel.z = -speed;
      let deepest = Infinity;
      step(sim, 2, () => {
        deepest = Math.min(deepest, v.pos.z);
        return input();
      });
      expect(deepest, `${speed} m/s`).toBeGreaterThan(lot.maxZ + 1);
      expect(Math.abs(v.speed)).toBeLessThan(4);
    }
  });

  it('stops Kai walking, and lets him over at a running jump', () => {
    const run = (jump: boolean) => {
      const sim = makeSim({ police: false });
      const p = sim.player;
      teleport(sim, -339, lot.maxZ + 3.2);
      let left = false;
      // North, towards the wall.
      step(sim, 1.6, () => {
        const go = jump && !left && p.pos.z < lot.maxZ + 1.55;
        if (go) left = true;
        return input({ moveZ: 1, cameraYaw: Math.PI, sprint: true, jump: go });
      });
      return p.pos.z;
    };
    expect(run(false)).toBeGreaterThan(lot.maxZ);
    expect(run(true)).toBeLessThan(lot.maxZ - 0.5);
  });
});
