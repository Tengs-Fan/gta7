import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { clamp } from '../../src/core/math';
import { CameraController } from '../../src/render/camera';
import { kestrelTrailGeometry, opalScopeGeometry } from '../../src/render/country/kestrelTrail';
import { Sim } from '../../src/sim/sim';
import { colliderDist, StaticGrid } from '../../src/world/colliders';
import { OPAL_LOOKOUT } from '../../src/world/country/crownRoute';
import { addCrownSafetyColliders } from '../../src/world/country/crownSafety';
import { KESTREL_TRAIL, SUMMIT, kestrelGround, kestrelTrailEdge } from '../../src/world/country/kestrel';
import {
  addKestrelTrailColliders, KESTREL_SCOPE, TRAIL_BOARDS, TRAIL_METRES, kestrelLens, kestrelTrailPosts, scopeLens,
} from '../../src/world/country/kestrelTrail';
import { OPAL_SCOPE } from '../../src/world/country/opalScope';
import { toWorld } from '../../src/world/frame';
import { nearestOnLine, pointsOn } from '../../src/world/outline';
import { input, step, teleport, world } from './helpers';

const w = world();
const trail = pointsOn(KESTREL_TRAIL);
const grid = new StaticGrid(-3776, -1024, -3188, -300, 20);
addKestrelTrailColliders(grid);
const geometry = kestrelTrailGeometry();

it('bolts the Opal instrument to the deck, clear of both benches and the guide, with room to swing the lens', () => {
  const { x, y, z, pivot } = OPAL_SCOPE;
  const { head, metal } = opalScopeGeometry();
  const stand = new THREE.Box3().setFromBufferAttribute(metal.getAttribute('position') as THREE.BufferAttribute);
  expect(stand.min.y).toBeLessThan(y);
  expect(stand.max.y).toBeCloseTo(pivot.y - 0.1, 3);
  expect(new THREE.Box3().setFromBufferAttribute(head.getAttribute('position') as THREE.BufferAttribute).max.z).toBeCloseTo(0.46, 3);
  expect(w.isFree(x, z, 0.2)).toBe(false);
  const deck = new StaticGrid(x - 20, z - 20, x + 20, z + 20, 10);
  addCrownSafetyColliders(deck);
  const nearby = deck.colliders.filter(c => c.y1 > y && colliderDist(c, x, z) < 2);
  for (const [u, v] of [[3, 2.6], [0, 2.6], [-3.45, 0.1], [3.45, 0.1]] as const) {
    const p = toWorld(OPAL_LOOKOUT.frame, u, v);
    expect(w.isFree(p.x, p.z, 0.35)).toBe(true);
  }
  let clearance = Infinity;
  for (let yaw = -Math.PI; yaw < Math.PI; yaw += 0.1) for (let i = 0; i <= 30; i++) {
    const lens = scopeLens(pivot, yaw, -0.84 + i * 1.48 / 30);
    for (const c of nearby) {
      const dy = Math.max(0, c.y0 - lens.y, lens.y - c.y1);
      const dxz = Math.max(0, colliderDist(c, lens.x, lens.z));
      clearance = Math.min(clearance, Math.hypot(dxz, dy));
    }
  }
  expect(clearance).toBeGreaterThan(0.11);
});

describe('Mount Kestrel summit trail', () => {
  it('keeps the red markers off the walking line and measures the remaining hike along its switchbacks', () => {
    let clearance = Infinity;
    for (let s = 0; s <= TRAIL_METRES; s += 0.25) {
      const p = trail(s);
      for (const c of grid.colliders) clearance = Math.min(clearance, colliderDist(c, p.x, p.z));
    }
    expect(clearance).toBeGreaterThan(1.7);
    const posts = kestrelTrailPosts();
    expect(posts.filter(p => Number(p.board)).map(p => TRAIL_METRES - p.s)).toEqual([150, 100, 50]);
    for (const { frame, y } of posts) expect(y).toBe(kestrelGround(frame.x, frame.z));
  });

  it('keeps the camera on the runner across both hairpins even when weaving between markers', () => {
    const sim = new Sim({ world: w, ambient: false, police: false });
    const p = sim.player.pos;
    teleport(sim, trail(0).x, trail(0).z);
    const cam = new CameraController(16 / 9);
    cam.mode = 'play'; cam.reset(sim); cam.pitch = -0.14;
    const health = sim.player.health;
    for (const goal of [TRAIL_METRES, 0]) {
      let remaining = TRAIL_METRES, blocked = 0, edge = -Infinity;
      for (let i = 0; i < 700; i++) {
        const { s } = nearestOnLine(KESTREL_TRAIL, p.x, p.z);
        remaining = Math.abs(goal - s);
        if (remaining < 0.6) break;
        const target = trail(clamp(s + Math.sign(goal - s) * 1.9, 0, TRAIL_METRES));
        const off = 0.72 * Math.sin((s + 14) * 0.062) * Math.min(1, remaining / 8);
        cam.yaw = Math.atan2(target.x - p.x - off * target.dz, target.z - p.z + off * target.dx);
        step(sim, 0.05, input({ cameraYaw: cam.yaw, moveZ: 1, sprint: true }));
        cam.update(0.05, sim, false);
        const eye = cam.camera.position;
        if (!w.lineOfSight(p.x, p.y + 1.5, p.z, eye.x, eye.y, eye.z)) blocked++;
        edge = Math.max(edge, kestrelTrailEdge(p.x, p.z));
      }
      expect(remaining).toBeLessThan(0.6);
      expect(blocked).toBe(0);
      expect(edge).toBeLessThan(0);
    }
    expect(sim.player.health).toBe(health);
  });

  it('aligns the turning head with the lens and keeps its near plane outside the housing', () => {
    const { pivot, lens } = KESTREL_SCOPE;
    const box = new THREE.Box3().setFromBufferAttribute(geometry.head.getAttribute('position') as THREE.BufferAttribute);
    expect(box.max.z).toBeCloseTo(0.46, 3);
    const axis = new THREE.Vector3();
    let gap = Infinity;
    for (let yaw = -Math.PI; yaw < Math.PI; yaw += 0.12) for (let pitch = -0.73; pitch <= 0.73; pitch += 0.12) {
      const v = kestrelLens(yaw, pitch);
      axis.set(0, 0, 0.64).applyEuler(new THREE.Euler(-pitch, yaw, 0, 'YXZ'));
      expect(Math.hypot(v.x - pivot.x - axis.x, v.y - pivot.y - axis.y, v.z - pivot.z - axis.z)).toBeLessThan(1e-10);
      for (const c of grid.colliders) if (v.y >= c.y0 - 0.12 && v.y <= c.y1 + 0.12) gap = Math.min(gap, colliderDist(c, v.x, v.z));
    }
    expect(gap).toBeGreaterThan(0.11);
    for (const [x, y, z] of [[-3480, 31, -501], [-3426, 141, -875], [-3384, 139, -878], [-3440, 24, -218]] as const) {
      expect(w.lineOfSight(lens.x, lens.y, lens.z, x, y, z)).toBe(true);
    }
  });

  it('shows the engraved plates on approach and keeps the survey disc flush underfoot', () => {
    const ink = new THREE.Mesh(geometry.ink);
    for (const { board, frame: f, y } of kestrelTrailPosts()) {
      const { bottom, height } = TRAIL_BOARDS[board];
      const h = board === 'stake' ? y + 1.12 : y + bottom + height / 2;
      const ray = new THREE.Raycaster(new THREE.Vector3(f.x + f.sin, h, f.z + f.cos), new THREE.Vector3(-f.sin, 0, -f.cos), 0, 1);
      expect(ray.intersectObject(ink)).not.toHaveLength(0);
    }
    const eye = new THREE.Vector3(SUMMIT.x + 0.19, SUMMIT.y + 1, SUMMIT.z);
    const ray = new THREE.Raycaster(eye, new THREE.Vector3(0, -1, 0), 0, 1);
    expect(ray.intersectObject(ink)[0]?.distance).toBeCloseTo(0.968, 3);
    let triangles = 0;
    for (const geo of Object.values(geometry)) {
      triangles += geo.index!.count / 3;
      for (const a of Object.values(geo.attributes)) expect(a.array.every(Number.isFinite)).toBe(true);
    }
    expect(triangles).toBeLessThan(8000);
    expect(geometry.ink.getAttribute('uv').array.every(t => t >= 0 && t <= 1)).toBe(true);
  });
});
