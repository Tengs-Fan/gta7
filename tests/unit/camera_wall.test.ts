// The on-foot camera with little room behind the player (his back to a wall downtown, in a narrow alley, in a garage and
// its corner): the boom shortens along its own line toward his shoulder and nothing else changes. The view keeps the
// look's pitch and yaw, the camera stays on his side of every wall with its near plane clear of them, it slides along
// the wall as the view turns and comes in and out without a jump, aiming or not (the crosshair ray stays the view
// drawn); he is whole from 0.8 m of boom and dissolves at the lens nearer than that, as anyone does (with a gun out: with nothing in hand the camera goes up over a boom that short). Elsewhere (an open
// street, a trunk behind him, the sniper's scope) it frames him as before.

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CameraController, FOOT_BOOM, FOOT_SHOULDER, FOOT_SHOULDER_AIM } from '../../src/render/camera';
import { CrowdView, LENS_FADE_FULL } from '../../src/render/crowd';
import { Overhangs } from '../../src/render/overhangs';
import { CARPORT } from '../../src/world/carport';
import { blocksCamera } from '../../src/world/colliders';
import { localX, toWorld } from '../../src/world/frame';
import type { PlayerInput } from '../../src/sim/input';
import { Sim } from '../../src/sim/sim';
import { isSolidForSight, makeRayHit } from '../../src/world/colliders';
import type { StaticWorld } from '../../src/world/staticWorld';
import { input, placeInCar, world } from './helpers';

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  const ctx2d = (): unknown => {
    const store: Record<string | symbol, unknown> = {
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      measureText: () => ({ width: 100 }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      createRadialGradient: () => ({ addColorStop: () => {} }),
    };
    // Every other 2D call is a no-op; property writes are kept.
    return new Proxy(store, {
      get: (o, k) => (k in o ? o[k] : () => {}),
      set: (o, k, v) => {
        o[k] = v;
        return true;
      },
    });
  };
  const canvas = (): Record<string, unknown> => ({
    width: 300,
    height: 150,
    clientWidth: 1280,
    clientHeight: 720,
    style: {},
    getContext: (kind: string) => (kind === '2d' ? ctx2d() : null),
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  g.document ??= { createElement: canvas, createElementNS: canvas };
  g.window ??= { devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720, addEventListener: () => {} };
});

const DT = 1 / 60;
const REST = -0.12;
const sightHit = makeRayHit();

/**
 * How much of the player CrowdView draws in the frame: every vertex of his drawn parts, those inside the frame, and of
 * those the ones nearer the lens (by depth along the view, as the shader measures it) than LENS_FADE_FULL, which it
 * dissolves.
 */
function drawn(crowd: CrowdView, cam: THREE.PerspectiveCamera): { total: number; inFrame: number; dissolving: number } {
  cam.updateMatrixWorld(true);
  crowd.group.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  const q = new THREE.Vector3();
  const m = new THREE.Matrix4();
  const out = { total: 0, inFrame: 0, dissolving: 0 };
  crowd.group.traverse((o) => {
    // (Revised, mission 3 effects: his body only. A modelled gun has some 20 times the vertices of the old box gun and
    // would outweigh the body in these vertex fractions.)
    if (!(o instanceof THREE.InstancedMesh) || o.count === 0 || o.name.startsWith('gun-')) return;
    const pos = o.geometry.getAttribute('position');
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m);
      m.premultiply(o.matrixWorld);
      for (let k = 0; k < pos.count; k++) {
        v.fromBufferAttribute(pos, k).applyMatrix4(m);
        out.total++;
        const depth = -q.copy(v).applyMatrix4(cam.matrixWorldInverse).z;
        const s = q.copy(v).project(cam);
        if (depth <= cam.near || Math.abs(s.x) > 1 || Math.abs(s.y) > 1) continue;
        out.inFrame++;
        if (depth < LENS_FADE_FULL) out.dissolving++;
      }
    }
  });
  return out;
}

/** The fraction of the drawn parts `names`' vertices in the frame and not dissolving at the lens (nearer than LENS_FADE_FULL). */
function readable(crowd: CrowdView, cam: THREE.PerspectiveCamera, names: string[]): Record<string, number> {
  cam.updateMatrixWorld(true);
  crowd.group.updateMatrixWorld(true);
  const parts = (crowd as unknown as { parts: Record<string, { mesh: THREE.InstancedMesh }> }).parts;
  const v = new THREE.Vector3();
  const q = new THREE.Vector3();
  const m = new THREE.Matrix4();
  const out: Record<string, number> = {};
  for (const name of names) {
    const mesh = parts[name]!.mesh;
    const pos = mesh.geometry.getAttribute('position');
    let ok = 0;
    for (let k = 0; k < pos.count; k++) {
      mesh.getMatrixAt(0, m);
      m.premultiply(mesh.matrixWorld);
      v.fromBufferAttribute(pos, k).applyMatrix4(m);
      const depth = -q.copy(v).applyMatrix4(cam.matrixWorldInverse).z;
      const s = q.copy(v).project(cam);
      if (depth >= LENS_FADE_FULL && Math.abs(s.x) <= 1 && Math.abs(s.y) <= 1) ok++;
    }
    out[name] = ok / pos.count;
  }
  return out;
}

/** A camera in play (not the title flyover). */
function playCamera(): CameraController {
  const cam = new CameraController(16 / 9);
  cam.mode = 'play';
  return cam;
}

interface Run {
  sim: Sim;
  cam: CameraController;
  crowd: CrowdView;
}

/** The player at (x, z) facing `heading`, the camera reset behind him and looking `off` rad round from his heading. */
function standAt(w: StaticWorld, x: number, z: number, heading: number, off = 0, pitch = REST): Run {
  const sim = new Sim({ world: w, ambient: false, police: false, startHour: 12 });
  const p = sim.player;
  p.pos.x = x;
  p.pos.z = z;
  p.pos.y = w.groundHeight(x, z);
  p.heading = heading;
  p.inventory.give('pistol', 50);
  p.inventory.current = 'pistol';
  const cam = playCamera();
  cam.reset(sim);
  cam.yaw = heading + off;
  cam.pitch = pitch;
  return { sim, cam, crowd: new CrowdView() };
}

/** One frame as the game runs it: the crosshair ray from rayFor, the sim, the camera, then the crowd. */
function frame(r: Run, over: Partial<PlayerInput> = {}, aiming = false, dt = DT): void {
  const ray = r.cam.rayFor();
  r.sim.update(dt, input({ ...over, cameraYaw: r.cam.yaw, aimOrigin: ray.origin, aimDir: ray.dir }));
  r.cam.update(dt, r.sim, aiming);
  r.crowd.sync([r.sim.player], r.cam.camera.position.x, r.cam.camera.position.z, dt);
}

const viewPitch = (cam: CameraController) => Math.asin(cam.camera.getWorldDirection(new THREE.Vector3()).y);

/** The drawn head's centre (the only character drawn). */
function headCentre(crowd: CrowdView): THREE.Vector3 {
  const m = new THREE.Matrix4();
  (crowd as unknown as { parts: Record<string, { mesh: THREE.InstancedMesh }> }).parts.head!.mesh.getMatrixAt(0, m);
  return new THREE.Vector3(0, 0.15, 0).applyMatrix4(m);
}

/** What every framing must keep: no solid between his head and the lens, and the crosshair ray is the view drawn. */
function expectSoundView(r: Run, label: string): void {
  const c = r.cam.camera.position;
  const head = headCentre(r.crowd);
  const to = c.clone().sub(head);
  const L = to.length();
  expect(r.sim.world.grid.raycast(head.x, head.y, head.z, to.x / L, to.y / L, to.z / L, L, sightHit, isSolidForSight), `${label}: a solid between his head and the lens`).toBe(false);
  const ray = r.cam.rayFor();
  const dir = r.cam.camera.getWorldDirection(new THREE.Vector3());
  expect(Math.hypot(ray.origin.x - c.x, ray.origin.y - c.y, ray.origin.z - c.z), label).toBeLessThan(1e-6);
  expect(Math.hypot(ray.dir.x - dir.x, ray.dir.y - dir.y, ray.dir.z - dir.z), label).toBeLessThan(1e-6);
  // Still looking the way the view's yaw does.
  expect(Math.abs(Math.atan2(Math.sin(Math.atan2(dir.x, dir.z) - r.cam.yaw), Math.cos(Math.atan2(dir.x, dir.z) - r.cam.yaw))), label).toBeLessThan(1e-6);
}

/** The camera's follow point: the centre of his head as the camera eases after it. */
const followed = (cam: CameraController) => (cam as unknown as { target: THREE.Vector3 }).target;

/**
 * What the boom must keep wherever it stops: the view at the look's own yaw and pitch; the camera on the line back
 * along the view from over his shoulder (his head's centre no higher or lower in the view than the lens, and between
 * 0 and the shoulder's offset to its left, give or take `slack`: the camera's weight swings it up to 0.32 m as he
 * starts, stops or turns); and its near plane clear of walls (no line from the lens to one of its corners meets one).
 */
function expectOnBoom(r: Run, label: string, shoulder = FOOT_SHOULDER, slack = 1e-6): void {
  const cam = r.cam.camera;
  cam.updateMatrixWorld(true);
  const dir = cam.getWorldDirection(new THREE.Vector3());
  expect(Math.asin(dir.y), `${label}: the view's pitch`).toBeCloseTo(r.cam.pitch, 9);
  expect(Math.abs(Math.atan2(Math.sin(Math.atan2(dir.x, dir.z) - r.cam.yaw), Math.cos(Math.atan2(dir.x, dir.z) - r.cam.yaw))), label).toBeLessThan(1e-9);
  const right = new THREE.Vector3(-Math.cos(r.cam.yaw), 0, Math.sin(r.cam.yaw));
  const up = new THREE.Vector3().crossVectors(right, dir);
  const to = followed(r.cam).clone().sub(cam.position);
  expect(Math.abs(to.dot(up)), `${label}: his head off the boom's line`).toBeLessThan(0.2);
  expect(to.dot(right), label).toBeLessThanOrEqual(slack);
  expect(to.dot(right), label).toBeGreaterThan(-shoulder - slack);
  const n = cam.near;
  const hy = n * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
  const hx = hy * cam.aspect;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const c = dir.clone().multiplyScalar(n).addScaledVector(right, hx * sx).addScaledVector(up, hy * sy);
      const L = c.length();
      c.divideScalar(L);
      const p = cam.position;
      expect(r.sim.world.grid.raycast(p.x, p.y, p.z, c.x, c.y, c.z, L, sightHit, blocksCamera), `${label}: a wall in the near plane's corner ${sx} ${sy}`).toBe(false);
    }
  }
}

interface Face {
  side: string;
  x: number;
  z: number;
  ox: number;
  oz: number;
}

/** Faces of building tiers (two a side) with open ground 6 m out in front of their middle and no prop near. */
function openFaces(w: StaticWorld): Face[] {
  const out: Face[] = [];
  const count: Record<string, number> = { N: 0, S: 0, E: 0, W: 0 };
  for (const b of w.layout.buildings) {
    const t = b.tiers[0];
    if (!t) continue;
    for (const side of ['N', 'S', 'E', 'W'] as const) {
      if (count[side]! >= 2) continue;
      const alongX = side === 'N' || side === 'S';
      if ((alongX ? t.maxX - t.minX : t.maxZ - t.minZ) < 8) continue;
      const x = side === 'W' ? t.minX : side === 'E' ? t.maxX : (t.minX + t.maxX) / 2;
      const z = side === 'N' ? t.minZ : side === 'S' ? t.maxZ : (t.minZ + t.maxZ) / 2;
      const ox = side === 'W' ? -1 : side === 'E' ? 1 : 0;
      const oz = side === 'N' ? -1 : side === 'S' ? 1 : 0;
      let open = true;
      for (let o = 0.36; o <= 6 && open; o += 0.4) for (const a of [-3, -1.5, 0, 1.5, 3]) if (!w.isFree(x + ox * o + (alongX ? a : 0), z + oz * o + (alongX ? 0 : a), 0.35)) open = false;
      if (!open || w.layout.props.some((q) => Math.hypot(q.x - x, q.z - z) < 7)) continue;
      if (!w.grid.raycast(x + ox, w.groundHeight(x + ox, z + oz) + 1.6, z + oz, -ox, 0, -oz, 1.2, sightHit, isSolidForSight)) continue;
      out.push({ side, x, z, ox, oz });
      count[side]!++;
    }
  }
  return out;
}

/** Alleys: gaps of 1.8 to 4 m between two buildings' tier-0 walls (running north-south), 8 m long or more. */
function alleys(w: StaticWorld): Array<{ west: number; east: number; z: number }> {
  const rects = w.layout.buildings.map((b) => b.tiers[0]).filter((t) => t !== undefined);
  const out: Array<{ west: number; east: number; z: number }> = [];
  for (const a of rects) {
    for (const b of rects) {
      const gap = b.minX - a.maxX;
      if (gap < 1.8 || gap > 4) continue;
      const z0 = Math.max(a.minZ, b.minZ);
      const z1 = Math.min(a.maxZ, b.maxZ);
      if (z1 - z0 < 8) continue;
      const z = (z0 + z1) / 2;
      if (!w.isFree(a.maxX + 0.4, z, 0.35) || !w.isFree(b.minX - 0.4, z, 0.35)) continue;
      out.push({ west: a.maxX, east: b.minX, z });
    }
  }
  return out;
}

/** How deep (m) along the view his head's centre stands from the lens. */
function depthOf(r: Run): number {
  const cam = r.cam.camera;
  return followed(r.cam).clone().sub(cam.position).dot(cam.getWorldDirection(new THREE.Vector3()));
}

describe('his back to a wall, the boom shortens along its line toward his shoulder', () => {
  it('downtown faces facing every way, 0.36 to 1.2 m off, the view straight out or turned up to a radian either way', () => {
    const W = world();
    const faces = openFaces(W);
    expect(faces.length).toBe(8);
    let cases = 0;
    for (const f of faces) {
      for (const gap of [0.36, 0.45, 0.8, 1.2]) {
        for (const off of [0, -0.5, 0.5, -1, 1]) {
          const r = standAt(W, f.x + f.ox * gap, f.z + f.oz * gap, Math.atan2(f.ox, f.oz), off);
          for (let k = 0; k < 60; k++) frame(r);
          const label = `${f.side} face, ${gap} m, view ${off} rad`;
          const p = r.sim.player;
          expect(Math.hypot(p.pos.x - (f.x + f.ox * gap), p.pos.z - (f.z + f.oz * gap)), label).toBeLessThan(0.05);
          expectOnBoom(r, label);
          expectSoundView(r, label);
          // On his side of the wall.
          const c = r.cam.camera.position;
          expect((c.x - f.x) * f.ox + (c.z - f.z) * f.oz, label).toBeGreaterThan(0);
          const d = drawn(r.crowd, r.cam.camera);
          // Whole wherever the boom has room for it (0.9 m and more of depth to his head, and his back a little nearer).
          if (depthOf(r) >= LENS_FADE_FULL + 0.3) expect(d.dissolving, `${label}: ${JSON.stringify(d)}`).toBe(0);
          // In the frame, by how much room the boom has behind him (shares of his vertices, measured on round 10's
          // camera): 1.2 m off the wall, 70% looking straight out (his legs below the frame's edge 1.2 m from his head)
          // and 65 to 98% turned; 0.8 m off, 49% straight out. Nearer the wall the camera is at his shoulder and he is
          // out of the frame or dissolving at the lens, as the boom has no room to see him from (20 to 28% straight out).
          if (gap >= 1.2) expect(d.inFrame / d.total, `${label}: ${JSON.stringify(d)}`).toBeGreaterThan(0.62);
          if (gap >= 0.8 && off === 0) expect(d.inFrame / d.total, `${label}: ${JSON.stringify(d)}`).toBeGreaterThan(0.45);
          cases++;
        }
      }
    }
    expect(cases).toBe(160);
  });

  it('a wall within the closer boom (1.5 to 3.4 m behind him, FOOT_BOOM 3.2) stops it on his side, never in the wall', () => {
    const W = world();
    const faces = openFaces(W);
    let stopped = 0;
    for (const f of faces) {
      for (const gap of [1.5, 2, 2.6, 3, 3.4]) {
        for (const off of [0, -0.4, 0.4, -0.9, 0.9]) {
          const r = standAt(W, f.x + f.ox * gap, f.z + f.oz * gap, Math.atan2(f.ox, f.oz), off);
          for (let k = 0; k < 60; k++) frame(r);
          const label = `${f.side} face, ${gap} m, view ${off} rad`;
          const c = r.cam.camera.position;
          const front = (c.x - f.x) * f.ox + (c.z - f.z) * f.oz;
          expect(front, label).toBeGreaterThan(0.015);
          if (front < 0.3) stopped++;
          const d = drawn(r.crowd, r.cam.camera);
          expect(d.dissolving, `${label}: ${JSON.stringify(d)}`).toBe(0);
          expectOnBoom(r, label);
          expectSoundView(r, label);
        }
      }
    }
    // (The wall did stop the boom in some of these: at 1.5 and 2 m straight out it is shorter than the boom.)
    expect(stopped).toBeGreaterThan(0);
  });

  it('in narrow alleys, his back to either wall', () => {
    const W = world();
    const list = alleys(W).slice(0, 6);
    expect(list.length).toBe(6);
    for (const a of list) {
      for (const [x, heading] of [[a.west + 0.4, Math.PI / 2], [a.east - 0.4, -Math.PI / 2]] as const) {
        for (const off of [0, 0.6, -0.6]) {
          const r = standAt(W, x, a.z, heading, off);
          for (let k = 0; k < 60; k++) frame(r);
          const label = `alley ${a.west.toFixed(1)}..${a.east.toFixed(1)} at z ${a.z.toFixed(1)}, facing ${heading > 0 ? 'east' : 'west'}, view ${off}`;
          const c = r.cam.camera.position;
          expect(c.x, label).toBeGreaterThan(a.west);
          expect(c.x, label).toBeLessThan(a.east);
          expectOnBoom(r, label);
          expectSoundView(r, label);
          const d = drawn(r.crowd, r.cam.camera);
          if (depthOf(r) >= LENS_FADE_FULL + 0.3) expect(d.dissolving, `${label}: ${JSON.stringify(d)}`).toBe(0);
          // (No share of him in the frame is pinned: 0.4 m from a wall across an alley 1.8 to 4 m wide, the boom has
          // 0.4 to 3.6 m of room, and he is 14 to 48% in the frame.)
        }
      }
    }
  });

  it('inside each garage, his back to its back wall and in its back corners, under its roof', () => {
    const W = world();
    expect(W.layout.garages.length).toBeGreaterThanOrEqual(4);
    let cases = 0;
    for (const g of W.layout.garages) {
      const rc = g.rect;
      const n = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[g.side] as [number, number];
      const inner = { minX: rc.minX + 0.5, maxX: rc.maxX - 0.5, minZ: rc.minZ + 0.5, maxZ: rc.maxZ - 0.5 };
      const cx = (rc.minX + rc.maxX) / 2;
      const cz = (rc.minZ + rc.maxZ) / 2;
      const face = { x: n[0] !== 0 ? (n[0] > 0 ? inner.minX : inner.maxX) : cx, z: n[1] !== 0 ? (n[1] > 0 ? inner.minZ : inner.maxZ) : cz };
      const heading = Math.atan2(n[0], n[1]);
      const right = { x: -Math.cos(heading), z: Math.sin(heading) };
      const across = 5 - 0.4;
      for (const along of [0, across, -across]) {
        const x = face.x + n[0] * 0.4 + right.x * along;
        const z = face.z + n[1] * 0.4 + right.z * along;
        expect(W.isFree(x, z, 0.35), `${g.poi} ${along}`).toBe(true);
        for (const off of [0, 0.6, -0.6]) {
          for (const aim of [false, true]) {
            const r = standAt(W, x, z, heading, off);
            for (let k = 0; k < 60; k++) frame(r, { aim }, aim);
            const label = `${g.poi}, ${along === 0 ? 'back wall' : along > 0 ? 'right corner' : 'left corner'}, view ${off}${aim ? ', aiming' : ''}`;
            const c = r.cam.camera.position;
            expect(c.x > inner.minX && c.x < inner.maxX && c.z > inner.minZ && c.z < inner.maxZ, `${label}: camera ${c.toArray()}`).toBe(true);
            expect(c.y, label).toBeLessThan(r.sim.player.pos.y + g.height - 0.3);
            expectOnBoom(r, label, aim ? FOOT_SHOULDER_AIM : FOOT_SHOULDER);
            expectSoundView(r, label);
            cases++;
          }
        }
      }
    }
    expect(cases).toBe(W.layout.garages.length * 18);
  });
});

describe('his back flat to a wall or in a corner with nothing in hand, at 30, 60, 144 and 240 Hz', () => {
  /** Whether his head and both shoulders are in the frame, and whether any of him in it is dissolving at the lens. */
  function seen(r: Run): { inFrame: boolean; fading: boolean } {
    const cam = r.cam.camera;
    cam.updateMatrixWorld(true);
    const head = headCentre(r.crowd);
    const right = new THREE.Vector3(Math.cos(r.sim.player.heading), 0, -Math.sin(r.sim.player.heading));
    const points = [head, head.clone().addScaledVector(right, 0.22).setY(head.y - 0.27), head.clone().addScaledVector(right, -0.22).setY(head.y - 0.27)];
    const inFrame = points.every((q) => {
      const v = q.clone().project(cam);
      return Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 && v.z < 1;
    });
    // Every drawn vertex, not the head's centre: the lens dissolves by the pixel, and the hair facing a camera above him
    // is 0.14 m nearer than the centre.
    return { inFrame, fading: drawn(r.crowd, cam).dissolving > 0 };
  }

  it('the camera rises over the short boom: head and shoulders in frame, whole, no steeper than 47 degrees, clear of the wall', () => {
    const W = world();
    const places = openFaces(W).map((f) => ({ label: `${f.side} face`, x: f.x + f.ox * 0.36, z: f.z + f.oz * 0.36, heading: Math.atan2(f.ox, f.oz), height: Infinity }));
    for (const g of W.layout.garages) {
      // The back corners: the back wall behind him and a side wall beside him.
      const n = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[g.side] as [number, number];
      const rc = g.rect;
      const heading = Math.atan2(n[0], n[1]);
      const back = { x: n[0] > 0 ? rc.minX + 0.9 : n[0] < 0 ? rc.maxX - 0.9 : (rc.minX + rc.maxX) / 2, z: n[1] > 0 ? rc.minZ + 0.9 : n[1] < 0 ? rc.maxZ - 0.9 : (rc.minZ + rc.maxZ) / 2 };
      for (const side of [1, -1]) {
        const half = Math.abs(n[0]) > 0 ? (rc.maxZ - rc.minZ) / 2 : (rc.maxX - rc.minX) / 2;
        const a = side * (half - 0.9);
        places.push({ label: `${g.poi} corner ${side}`, x: back.x - Math.cos(heading) * a, z: back.z + Math.sin(heading) * a, heading, height: g.height });
      }
    }
    let frames = 0;
    let framed = 0;
    for (const at of places) {
      for (const off of [0, 0.5, -0.5, 1, -1]) {
        const r = standAt(W, at.x, at.z, at.heading, off);
        r.sim.player.inventory.current = 'fists';
        for (let k = 0; k < 60; k++) frame(r);
        const label = `${at.label}, view ${off}`;
        const s = seen(r);
        frames++;
        if (s.inFrame) framed++;
        expect(s.fading, label).toBe(false);
        expect(viewPitch(r.cam), label).toBeGreaterThan(-0.82);
        const c = r.cam.camera.position;
        expect(insideWall(W, c), label).toBe(false);
        if (Number.isFinite(at.height)) expect(c.y, label).toBeLessThan(r.sim.player.pos.y + at.height - 0.1);
        // The crosshair ray is the view drawn.
        const ray = r.cam.rayFor();
        expect(ray.dir.y, label).toBeCloseTo(Math.sin(viewPitch(r.cam)), 6);
        expect(Math.hypot(ray.origin.x - c.x, ray.origin.y - c.y, ray.origin.z - c.z), label).toBeLessThan(1e-6);
      }
    }
    expect(framed / frames, `${framed} of ${frames}`).toBeGreaterThan(0.9);
  });

  it('walking back into the wall, panning there and walking off, it moves without a jump at any rate', () => {
    const W = world();
    for (const hz of [30, 60, 144, 240]) {
      for (const f of openFaces(W).slice(0, 4)) {
        const r = standAt(W, f.x + f.ox * 3, f.z + f.oz * 3, Math.atan2(f.ox, f.oz));
        r.sim.player.inventory.current = 'fists';
        const dt = 1 / hz;
        for (let t = 0; t < 0.5; t += dt) frame(r, {}, false, dt);
        let prev = r.cam.camera.position.clone();
        let pitch = viewPitch(r.cam);
        let most = 0;
        let turn = 0;
        for (let t = 0; t < 7; t += dt) {
          if (t >= 1.5 && t < 4.5) r.cam.look(-((t < 2.5 || t >= 3.5 ? 1 : -1) * dt) / 0.0024, 0);
          frame(r, t < 1.5 ? { moveZ: -1 } : t >= 5 ? { moveZ: 1 } : {}, false, dt);
          most = Math.max(most, (r.cam.camera.position.distanceTo(prev) * hz) / 60);
          turn = Math.max(turn, (Math.abs(viewPitch(r.cam) - pitch) * hz) / 60);
          prev = r.cam.camera.position.clone();
          pitch = viewPitch(r.cam);
        }
        expect(most, `${hz} Hz, ${f.side} face`).toBeLessThan(0.2);
        expect(turn, `${hz} Hz, ${f.side} face`).toBeLessThan(0.08);
      }
    }
  });

  it('keeps a downward pan under the carport roof on the near side of its back wall', () => {
    const W = world();
    const a = W.carport.area;
    const wall = a.maxX - CARPORT.wallDepth;
    const at = toWorld(a.frame, wall - 1.8, a.minZ + 9);
    const r = standAt(W, at.x, at.z, a.frame.rot, 0, -0.72);
    r.sim.player.inventory.current = 'fists';
    const roof = r.sim.player.pos.y + CARPORT.height - 0.22;
    r.cam.overhangs = new Overhangs();
    r.cam.overhangs.add(a.minX - 0.2, a.minZ - 0.2, a.maxX + 0.2, a.maxZ + 0.2, roof, a.frame);
    for (let i = 0; i < 120; i++) {
      r.cam.yaw = a.frame.rot + i * Math.PI / 60;
      frame(r);
      const c = r.cam.camera.position;
      expect(localX(a.frame, c.x, c.z)).toBeLessThan(wall);
      expect(c.y).toBeLessThan(roof);
      expectSoundView(r, `carport pan ${i}`);
    }
  });

  it('backs under a low awning at eye level and restores the local player on the way out', () => {
    const W = world();
    const f = openFaces(W)[0]!;
    const r = standAt(W, f.x + f.ox * 2.5, f.z + f.oz * 2.5, Math.atan2(f.ox, f.oz));
    const p = r.sim.player;
    p.inventory.current = 'fists';
    const roof = p.pos.y + 1.9;
    r.cam.overhangs = new Overhangs();
    r.cam.overhangs.add(f.x - 2, f.z - 2, f.x + 2, f.z + 2, roof);
    const other = r.sim.addPlayer(f.x + f.ox * 5, f.z + f.oz * 5).character;
    const c = r.cam.camera.position;
    const fades = () => {
      r.crowd.sync([p, other], c.x, c.z, DT, p.id, r.cam.playerFade);
      const parts = (r.crowd as unknown as { parts: Record<string, { mesh: THREE.InstancedMesh }> }).parts;
      const a = parts.head!.mesh.geometry.getAttribute('instanceFade');
      return [a.getX(0), a.getX(1)];
    };
    for (let i = 0; i < 120; i++) {
      frame(r, { moveZ: -1 });
      expect(c.y).toBeLessThan(roof);
      expect(viewPitch(r.cam)).toBeCloseTo(REST, 4);
    }
    expect(c.distanceTo(followed(r.cam))).toBeLessThan(0.05);
    expect(fades()).toEqual([0, 1]);
    expectSoundView(r, 'under the awning');
    for (let i = 0; i < 130; i++) frame(r, { moveZ: i < 50 ? 1 : 0 });
    expect(fades()).toEqual([1, 1]);
    expect(c.distanceTo(followed(r.cam))).toBeGreaterThan(2);
  });

  it('tilting up and down at the wall, and dying there, it moves without a jump at any rate', () => {
    const W = world();
    const f = openFaces(W)[3]!;
    for (const hz of [30, 60, 144, 240]) {
      for (const dies of [false, true]) {
        const r = standAt(W, f.x + f.ox * 0.4, f.z + f.oz * 0.4, Math.atan2(f.ox, f.oz));
        r.sim.player.inventory.current = 'fists';
        const dt = 1 / hz;
        for (let t = 0; t < 1; t += dt) frame(r, {}, false, dt);
        if (dies) r.sim.combat.damageCharacter(r.sim.player, 1000, null, 'fall', 0, 0, 0);
        const cam = r.cam.camera;
        let prev = cam.position.clone();
        let pitch = viewPitch(r.cam);
        let fov = cam.fov;
        let most = 0;
        let turn = 0;
        let lens = 0;
        for (let t = 0; t < 3.5; t += dt) {
          if (!dies) r.cam.look(0, ((t < 1 || (t >= 2.5 && t < 3) ? 1.4 : t < 2.5 ? -1.4 : 0) * dt) / 0.0024);
          frame(r, {}, false, dt);
          most = Math.max(most, (cam.position.distanceTo(prev) * hz) / 60);
          turn = Math.max(turn, (Math.abs(viewPitch(r.cam) - pitch) * hz) / 60);
          lens = Math.max(lens, (Math.abs(cam.fov - fov) * hz) / 60);
          prev = cam.position.clone();
          pitch = viewPitch(r.cam);
          fov = cam.fov;
        }
        const label = `${hz} Hz, ${dies ? 'dying' : 'tilting'}`;
        expect(most, label).toBeLessThan(0.2);
        expect(turn, label).toBeLessThan(0.08);
        expect(lens, label).toBeLessThan(3);
      }
    }
  });

  it('looking up to 0.7 rad above level with his back to the wall, he never dissolves', () => {
    const W = world();
    const f = openFaces(W)[0]!;
    for (const pitch of [0, 0.15, 0.3, 0.45, 0.6, 0.7]) {
      const r = standAt(W, f.x + f.ox * 0.36, f.z + f.oz * 0.36, Math.atan2(f.ox, f.oz));
      r.sim.player.inventory.current = 'fists';
      r.cam.pitch = pitch;
      for (let k = 0; k < 90; k++) frame(r);
      expect(drawn(r.crowd, r.cam.camera).dissolving, `look ${pitch}`).toBe(0);
    }
  });

  it('through the pans, tilts and steps of standing at a wall and in a corner, head and shoulders are in frame and whole', () => {
    const W = world();
    const f = openFaces(W)[3]!;
    const g = W.layout.garages[0]!;
    const n = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[g.side] as [number, number];
    const rc = g.rect;
    const heading = Math.atan2(n[0], n[1]);
    const half = n[0] !== 0 ? (rc.maxZ - rc.minZ) / 2 : (rc.maxX - rc.minX) / 2;
    const bx = n[0] > 0 ? rc.minX + 0.9 : n[0] < 0 ? rc.maxX - 0.9 : (rc.minX + rc.maxX) / 2;
    const bz = n[1] > 0 ? rc.minZ + 0.9 : n[1] < 0 ? rc.maxZ - 0.9 : (rc.minZ + rc.maxZ) / 2;
    type Step = { f: number; pan?: number; tilt?: number; move?: number };
    const scenes: { name: string; x: number; z: number; heading: number; steps: Step[] }[] = [
      // Standing at a wall: pans both ways, then looks up to 0.85 rad and back.
      { name: 'wall', x: f.x + f.ox * 0.4, z: f.z + f.oz * 0.4, heading: Math.atan2(f.ox, f.oz), steps: [{ f: 45 }, { f: 75, pan: 1 }, { f: 150, pan: -1 }, { f: 75, pan: 1 }, { f: 60, tilt: -1.4 }, { f: 90, tilt: 1.4 }, { f: 30, tilt: -1.4 }, { f: 30 }] },
      // A garage's back corner: the view swung both ways, then out of it and back in.
      { name: 'corner', x: bx - Math.cos(heading) * (half - 0.9), z: bz + Math.sin(heading) * (half - 0.9), heading, steps: [{ f: 60 }, { f: 45, pan: 1 }, { f: 90, pan: -1 }, { f: 45, pan: 1 }, { f: 60, move: 1 }, { f: 60, move: -1 }, { f: 45 }] },
    ];
    for (const sc of scenes) {
      const r = standAt(W, sc.x, sc.z, sc.heading);
      r.sim.player.inventory.current = 'fists';
      let frames = 0;
      let readably = 0;
      let run = 0;
      let longest = 0;
      for (const st of sc.steps) {
        for (let k = 0; k < st.f; k++) {
          r.cam.look((-(st.pan ?? 0) * DT) / 0.0024, (-(st.tilt ?? 0) * DT) / 0.0024);
          frame(r, st.move ? { moveZ: st.move } : {});
          const s = seen(r);
          frames++;
          if (s.inFrame && !s.fading) readably++;
          run = s.fading ? run + 1 : 0;
          longest = Math.max(longest, run);
        }
      }
      process.stdout.write(`${sc.name}: ${readably} of ${frames} readable, longest dissolve ${longest} frames\n`);
      expect(readably / frames, `${sc.name}: ${readably} of ${frames}`).toBeGreaterThan(0.75);
      // A passing moment: under half a second.
      expect(longest, sc.name).toBeLessThan(30);
    }
  });

  it('with a gun out the view stays the look\'s', () => {
    const W = world();
    const f = openFaces(W)[0]!;
    const r = standAt(W, f.x + f.ox * 0.36, f.z + f.oz * 0.36, Math.atan2(f.ox, f.oz));
    for (let k = 0; k < 60; k++) frame(r);
    expect(viewPitch(r.cam)).toBeCloseTo(REST, 9);
  });
});

describe('getting there and turning there is smooth, at any frame rate', () => {
  /**
   * Plays `seconds` of play at `hz` with the input `each` gives (t in seconds), checking expectOnBoom every frame, and
   * notes the most the camera moves along the ground (`slide`, per 1/60 s) and up or down (`rise`, per 1/60 s) in a
   * frame, and where it ends.
   */
  function track(r: Run, seconds: number, each: (t: number) => Partial<PlayerInput>, hz = 60, look?: (dt: number, t: number) => void): { slide: number; rise: number; end: THREE.Vector3 } {
    const dt = 1 / hz;
    const last = new THREE.Vector3().copy(r.cam.camera.position);
    const out = { slide: 0, rise: 0, end: new THREE.Vector3() };
    const n = Math.round(seconds * hz);
    for (let k = 0; k < n; k++) {
      look?.(dt, k * dt);
      frame(r, each(k * dt), false, dt);
      const c = r.cam.camera.position;
      expectOnBoom(r, `${hz} Hz, frame ${k}`, FOOT_SHOULDER, 0.33);
      out.slide = Math.max(out.slide, (Math.hypot(c.x - last.x, c.z - last.z) * hz) / 60);
      out.rise = Math.max(out.rise, (Math.abs(c.y - last.y) * hz) / 60);
      last.copy(c);
    }
    out.end.copy(r.cam.camera.position);
    return out;
  }

  it('walking backward into a wall: the camera comes in with him, level, without a jump', () => {
    const W = world();
    for (const f of openFaces(W).slice(0, 4)) {
      const r = standAt(W, f.x + f.ox * 5, f.z + f.oz * 5, Math.atan2(f.ox, f.oz));
      for (let k = 0; k < 30; k++) frame(r);
      const t = track(r, 3, (s) => ({ moveZ: s < 2 ? -1 : 0 }));
      const p = r.sim.player;
      expect((p.pos.x - f.x) * f.ox + (p.pos.z - f.z) * f.oz, f.side).toBeLessThan(0.5);
      // His own pace (0.07 m a frame) and a little: the boom draws in ahead of the wall rather than at it.
      expect(t.slide, `${f.side}: ${JSON.stringify(t)}`).toBeLessThan(0.12);
      // The camera's height follows the boom's line, which rises 0.12 m per m back on the rest pitch.
      expect(t.rise, `${f.side}: ${JSON.stringify(t)}`).toBeLessThan(0.02);
    }
  });

  it('turning the view across the wall behind him, the camera slides along it; tilting, the view follows the look all the way', () => {
    const W = world();
    const f = openFaces(W)[1]!;
    const heading = Math.atan2(f.ox, f.oz);
    const pan = standAt(W, f.x + f.ox * 0.36, f.z + f.oz * 0.36, heading, -1.3);
    for (let k = 0; k < 30; k++) frame(pan);
    const t = track(pan, 100 / 60, () => ({}), 60, () => pan.cam.look(-0.026 / 0.0024, 0));
    expect(t.slide, JSON.stringify(t)).toBeLessThan(0.1);
    expect(t.rise, JSON.stringify(t)).toBeLessThan(0.05);
    const tilt = standAt(W, f.x + f.ox * 0.36, f.z + f.oz * 0.36, heading, 0, -1.2);
    for (let k = 0; k < 30; k++) frame(tilt);
    track(tilt, 140 / 60, () => ({}), 60, () => tilt.cam.look(0, -0.02 / 0.0024));
    expect(viewPitch(tilt.cam)).toBeGreaterThan(1.3);
  });

  it('the same walk and pan at 30, 60, 144 and 240 Hz end in the same place and move as smoothly', () => {
    const W = world();
    const f = openFaces(W)[0]!;
    const heading = Math.atan2(f.ox, f.oz);
    const ends: THREE.Vector3[] = [];
    for (const hz of [30, 60, 144, 240]) {
      const r = standAt(W, f.x + f.ox * 4, f.z + f.oz * 4, heading, 0);
      for (let k = 0; k < 30; k++) frame(r);
      // Backing up to the wall for 1.5 s, then the view turning 1.2 rad/s for a second as he stands there.
      const t = track(r, 2.5, (s) => ({ moveZ: s < 1.5 ? -1 : 0 }), hz, (dt, s) => {
        if (s >= 1.5) r.cam.look(-(1.2 * dt) / 0.0024, 0);
      });
      expect(t.slide, `${hz} Hz: ${JSON.stringify(t)}`).toBeLessThan(0.12);
      ends.push(t.end);
    }
    for (const e of ends) expect(e.distanceTo(ends[1]!), `${e.toArray()} against ${ends[1]!.toArray()}`).toBeLessThan(0.1);
  });
  it('starting to aim against the wall does not jump, and paused it holds still', () => {
    const W = world();
    const f = openFaces(W)[2]!;
    const r = standAt(W, f.x + f.ox * 0.8, f.z + f.oz * 0.8, Math.atan2(f.ox, f.oz));
    for (let k = 0; k < 60; k++) frame(r);
    const at = r.cam.camera.position.clone();
    const view = viewPitch(r.cam);
    for (let k = 0; k < 10; k++) frame(r, {}, false, 0);
    expect(r.cam.camera.position.distanceTo(at)).toBeLessThan(1e-9);
    expect(viewPitch(r.cam)).toBeCloseTo(view, 9);
    let moved = 0;
    let prev = r.cam.camera.position.clone();
    for (let k = 0; k < 90; k++) {
      frame(r, { aim: true }, true);
      moved = Math.max(moved, r.cam.camera.position.distanceTo(prev));
      prev = r.cam.camera.position.clone();
      expectOnBoom(r, `aiming, frame ${k}`, FOOT_SHOULDER_AIM);
      expectSoundView(r, `aiming, frame ${k}`);
    }
    expect(moved).toBeLessThan(0.1);
  });
});

describe('aiming with his back to a wall', () => {
  function settleAim(r: Run, label: string): void {
    for (let k = 0; k < 90; k++) frame(r, { aim: true }, true);
    expectOnBoom(r, label, FOOT_SHOULDER_AIM);
    expectSoundView(r, label);
    expect(r.cam.scoped, label).toBe(false);
  }

  it('downtown faces facing every way, 0.36 to 1.2 m off: the view is the look, and with 1.2 m behind him his head and torso are in the frame', () => {
    const W = world();
    let cases = 0;
    for (const f of openFaces(W)) {
      for (const gap of [0.36, 0.8, 1.2]) {
        for (const off of [0, -0.5, 0.5]) {
          const r = standAt(W, f.x + f.ox * gap, f.z + f.oz * gap, Math.atan2(f.ox, f.oz), off);
          const label = `${f.side} face, ${gap} m, view ${off} rad`;
          settleAim(r, label);
          if (gap >= 1.2 && off === 0) {
            const seen = readable(r.crowd, r.cam.camera, ['head', 'torso']);
            expect(seen.head, `${label}: ${JSON.stringify(seen)}`).toBeGreaterThan(0.99);
            // (Under the aim's 44 degree lens 1.2 m from his head, the bottom of his torso is below the frame: 73%.)
            expect(seen.torso, `${label}: ${JSON.stringify(seen)}`).toBeGreaterThan(0.7);
          }
          cases++;
        }
      }
    }
    expect(cases).toBe(72);
  });

  it('in narrow alleys, his back to either wall', () => {
    const W = world();
    const list = alleys(W).slice(0, 6);
    for (const a of list) {
      for (const [x, heading] of [[a.west + 0.4, Math.PI / 2], [a.east - 0.4, -Math.PI / 2]] as const) {
        for (const off of [0, 0.5, -0.5]) {
          const r = standAt(W, x, a.z, heading, off);
          settleAim(r, `alley ${a.west.toFixed(1)}..${a.east.toFixed(1)} at z ${a.z.toFixed(1)}, facing ${heading > 0 ? 'east' : 'west'}, view ${off}`);
          const c = r.cam.camera.position;
          expect(c.x).toBeGreaterThan(a.west);
          expect(c.x).toBeLessThan(a.east);
        }
      }
    }
  });

  it('the crosshair ray is the camera ray every frame, through a turn of the look while aiming at the wall', () => {
    const W = world();
    const f = openFaces(W)[0]!;
    const r = standAt(W, f.x + f.ox * 0.36, f.z + f.oz * 0.36, Math.atan2(f.ox, f.oz));
    for (let k = 0; k < 120; k++) {
      r.cam.look(k < 60 ? 3 : -3, k < 30 ? 2 : k < 90 ? -1 : 1);
      frame(r, { aim: true }, true);
      expectSoundView(r, `frame ${k}`);
    }
  });

  it('a shot along the crosshair, with his back to the wall, hits someone it passes through', () => {
    const W = world();
    const f = openFaces(W)[1]!;
    const heading = Math.atan2(f.ox, f.oz);
    const r = standAt(W, f.x + f.ox * 0.36, f.z + f.oz * 0.36, heading);
    for (let k = 0; k < 90; k++) frame(r, { aim: true }, true);
    const p = r.sim.player;
    // The ray's crossing of the vertical plane 3 m ahead of him, and the pitch that puts it at chest height there.
    const crossing = (pitch: number) => {
      r.cam.pitch = pitch;
      const ray = r.cam.rayFor();
      const ahead = Math.hypot(ray.dir.x, ray.dir.z);
      const t = (3 - ((ray.origin.x - p.pos.x) * f.ox + (ray.origin.z - p.pos.z) * f.oz)) / ((ray.dir.x * f.ox + ray.dir.z * f.oz) || ahead);
      return { y: ray.origin.y + ray.dir.y * t, x: ray.origin.x + ray.dir.x * t, z: ray.origin.z + ray.dir.z * t };
    };
    for (let pass = 0; pass < 6; pass++) {
      let lo = -1.2;
      let hi = 1.3;
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (crossing(mid).y < p.pos.y + 1.2) lo = mid;
        else hi = mid;
      }
      r.cam.pitch = (lo + hi) / 2;
      for (let k = 0; k < 40; k++) frame(r, { aim: true }, true);
    }
    const at = crossing(r.cam.pitch);
    expect(Math.abs(at.y - (p.pos.y + 1.2))).toBeLessThan(0.05);
    const e = r.sim.spawnCharacter('gang', at.x, at.z);
    e.armor = 5000;
    const spot = { x: e.pos.x, z: e.pos.z };
    const shots: Array<{ shooter: unknown; hit: string }> = [];
    r.sim.events.on('shot', (s) => shots.push(s));
    const home = { x: p.pos.x, z: p.pos.z };
    for (let k = 0; k < 20; k++) {
      p.pos.x = home.x;
      p.pos.z = home.z;
      e.pos.x = spot.x;
      e.pos.z = spot.z;
      e.vel.x = 0;
      e.vel.z = 0;
      frame(r, { aim: true, fire: k === 10, firePressed: k === 10 }, true);
    }
    expect(shots.filter((s) => s.shooter === p).map((s) => s.hit)).toEqual(['flesh']);
    expect(e.armor).toBeLessThan(5000);
  });
});

describe('aiming with room behind him, and through the scope, is framed as before', () => {
  it('in an open street the aim view is the look and the boom is 2.4 m, with no rise', () => {
    const W = world();
    const f = openFaces(W)[3]!;
    const r = standAt(W, f.x + f.ox * 8, f.z + f.oz * 8, Math.atan2(f.ox, f.oz) + Math.PI);
    for (let k = 0; k < 90; k++) frame(r, { aim: true }, true);
    expect(viewPitch(r.cam)).toBeCloseTo(REST, 9);
    const head = headCentre(r.crowd);
    expect(Math.hypot(r.cam.camera.position.x - head.x, r.cam.camera.position.z - head.z)).toBeGreaterThan(2.2);
    expect(r.cam.camera.position.y - head.y).toBeLessThan(0.6);
    expectSoundView(r, 'open street');
  });

  it('with a sniper rifle and his back to the wall the scope is still the eye view: no rise, no tilt, narrowed field of view', () => {
    const W = world();
    const f = openFaces(W)[0]!;
    const r = standAt(W, f.x + f.ox * 0.36, f.z + f.oz * 0.36, Math.atan2(f.ox, f.oz));
    r.sim.player.inventory.give('sniper', 20);
    r.sim.player.inventory.current = 'sniper';
    const baseFov = r.cam.camera.fov;
    for (let k = 0; k < 90; k++) frame(r, { aim: true }, true);
    expect(r.cam.scoped).toBe(true);
    expect(viewPitch(r.cam)).toBeCloseTo(REST + (r.cam as unknown as { swayPitch: number }).swayPitch, 6);
    expect(r.cam.camera.fov).toBeLessThan(baseFov / 2);
    const p = r.sim.player;
    expect(r.cam.camera.position.y - (p.pos.y + 1.62 * p.appearance.height)).toBeCloseTo(0, 9);
    const ray = r.cam.rayFor();
    const c = r.cam.camera.position;
    const dir = r.cam.camera.getWorldDirection(new THREE.Vector3());
    expect(Math.hypot(ray.origin.x - c.x, ray.origin.y - c.y, ray.origin.z - c.z)).toBeLessThan(1e-9);
    expect(Math.hypot(ray.dir.x - dir.x, ray.dir.y - dir.y, ray.dir.z - dir.z)).toBeLessThan(1e-9);
  });
});

describe('with room behind him the camera frames him as before', () => {
  it('in an open street, and with a trunk 2 m behind him, the view is the look and the boom its full length', () => {
    const W = world();
    const f = openFaces(W)[3]!;
    const heading = Math.atan2(f.ox, f.oz);
    // Facing the wall from 6 m out: nothing behind him for the boom.
    const r = standAt(W, f.x + f.ox * 6, f.z + f.oz * 6, heading + Math.PI);
    for (let k = 0; k < 60; k++) frame(r);
    expect(viewPitch(r.cam)).toBeCloseTo(REST, 9);
    expect(r.cam.camera.position.distanceTo(headCentre(r.crowd))).toBeGreaterThan(FOOT_BOOM);
    const d = drawn(r.crowd, r.cam.camera);
    expect(d.dissolving).toBe(0);
    expect(d.inFrame / d.total).toBeGreaterThan(0.8);

    // A lone street tree 2 m behind him: the trunk stops the boom (no nearer than 1.3 m), which needs no rise.
    const tree = W.layout.props.find((q) => q.kind === 'tree' && W.isFree(q.x, q.z + 2, 0.35) && W.isFree(q.x, q.z + 6, 0.35) && !W.layout.props.some((o) => o !== q && Math.hypot(o.x - q.x, o.z - q.z) < 8) && !W.grid.raycast(q.x, W.groundHeight(q.x, q.z + 2) + 1.7, q.z + 2, 0, 0, 1, 6, sightHit, isSolidForSight))!;
    expect(tree).toBeDefined();
    const t = standAt(W, tree.x, tree.z + 2, 0);
    for (let k = 0; k < 60; k++) frame(t);
    expect(t.cam.camera.position.z).toBeGreaterThan(tree.z);
    expect(viewPitch(t.cam)).toBeCloseTo(REST, 9);
  });
});

describe('getting out of a car parked against a wall, in an alley or between cars', () => {
  /** Every frame of the hand-over: nothing solid between his head and the lens, the near plane clear of walls, and the lens outside every vehicle's box. */
  function expectClearView(r: Run, label: string): void {
    const cam = r.cam.camera;
    cam.updateMatrixWorld(true);
    const c = cam.position;
    const head = followed(r.cam);
    const to = c.clone().sub(head);
    const L = to.length();
    expect(r.sim.world.grid.raycast(head.x, head.y, head.z, to.x / L, to.y / L, to.z / L, L, sightHit, blocksCamera), `${label}: a wall between his head and the lens`).toBe(false);
    const dir = cam.getWorldDirection(new THREE.Vector3());
    const right = new THREE.Vector3().crossVectors(dir, cam.up).normalize();
    const up = new THREE.Vector3().crossVectors(right, dir);
    const n = cam.near;
    const hy = n * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
    const hx = hy * cam.aspect;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const k = dir.clone().multiplyScalar(n).addScaledVector(right, hx * sx).addScaledVector(up, hy * sy);
        const len = k.length();
        k.divideScalar(len);
        expect(r.sim.world.grid.raycast(c.x, c.y, c.z, k.x, k.y, k.z, len, sightHit, blocksCamera), `${label}: a wall in the near plane`).toBe(false);
      }
    }
    for (const v of r.sim.vehicles) {
      const dx = c.x - v.pos.x;
      const dz = c.z - v.pos.z;
      const along = Math.abs(dx * Math.sin(v.heading) + dz * Math.cos(v.heading)) - v.halfL;
      const across = Math.abs(dx * Math.cos(v.heading) - dz * Math.sin(v.heading)) - v.halfW;
      expect(Math.max(along, across, c.y - (v.pos.y + v.spec.height)), `${label}: in a car`).toBeGreaterThan(0);
    }
  }

  it('the hand-over from the chase camera never looks through a wall or a car, whichever way the view was turned', () => {
    const W = world();
    const f = openFaces(W)[0]!;
    const a = alleys(W)[0]!;
    // Parked along the wall 0.5 m off it; in the alley along its middle; and between two parked sedans 1.2 m apart.
    const along = Math.atan2(-f.oz, f.ox);
    const spots = [
      { name: 'against a wall', x: f.x + f.ox * (0.5 + 0.9), z: f.z + f.oz * (0.5 + 0.9), heading: along, others: [] as Array<[number, number]> },
      { name: 'against a wall, the other way', x: f.x + f.ox * (0.5 + 0.9), z: f.z + f.oz * (0.5 + 0.9), heading: along + Math.PI, others: [] as Array<[number, number]> },
      { name: 'in an alley', x: (a.west + a.east) / 2, z: a.z, heading: 0, others: [] as Array<[number, number]> },
      { name: 'between cars', x: f.x + f.ox * 5, z: f.z + f.oz * 5, heading: along, others: [[f.ox * 2.4, f.oz * 2.4], [-f.ox * 2.4, -f.oz * 2.4]] as Array<[number, number]> },
    ];
    let exits = 0;
    for (const sp of spots) {
      for (const orbit of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) {
        const r = standAt(W, sp.x, sp.z, sp.heading);
        for (const [ox, oz] of sp.others) r.sim.spawnVehicle('sedan', sp.x + ox, sp.z + oz, sp.heading);
        const v = r.sim.spawnVehicle('sedan', sp.x, sp.z, sp.heading);
        placeInCar(r.sim, v);
        r.cam.reset(r.sim);
        for (let k = 0; k < 60; k++) {
          if (k < 20) r.cam.look(-orbit / 20 / 0.0024, 0);
          frame(r);
        }
        if (!r.sim.playerCtl.exitVehicle(false)) continue;
        exits++;
        let prev = r.cam.camera.position.clone();
        let most = 0;
        for (let k = 0; k < 45; k++) {
          frame(r);
          const label = `${sp.name}, the view turned ${orbit.toFixed(2)}, frame ${k}`;
          expectClearView(r, label);
          most = Math.max(most, r.cam.camera.position.distanceTo(prev));
          prev = r.cam.camera.position.clone();
        }
        // Going round the car it moves at most 0.27 m in a frame; the view turned right round (the chase camera in front
        // of the car, looking back at it), its way round meets the alley's wall or the car beside it, and it cuts in to
        // the stop there by 0.5 to 1.4 m in one frame (leaving a car used to cut 1.5 m in its first frame everywhere).
        expect(most, `${sp.name}, the view turned ${orbit.toFixed(2)}`).toBeLessThan(Math.abs(orbit) > 3 ? 1.5 : 0.3);
      }
    }
    expect(exits).toBeGreaterThan(8);
  });
});

/** Whether `p` lies inside a collider the camera stops at. */
function insideWall(w: StaticWorld, p: THREE.Vector3): boolean {
  let inside = false;
  w.grid.query(p.x - 0.01, p.z - 0.01, p.x + 0.01, p.z + 0.01, (c) => {
    if (!blocksCamera(c) || c.broken || p.y < c.y0 || p.y > c.y1) return;
    if (c.circle ? Math.hypot(p.x - c.cx, p.z - c.cz) < c.r : p.x > c.minX && p.x < c.maxX && p.z > c.minZ && p.z < c.maxZ) inside = true;
  });
  return inside;
}

describe('looking up with a wall behind him, at 30, 60, 144 and 240 Hz', () => {
  it('the boom stops where its line meets the ground instead of the camera rising inside the wall', () => {
    const W = world();
    const faces = openFaces(W).slice(0, 2);
    for (const hz of [30, 60, 144, 240]) {
      for (const f of faces) {
        for (const pitch of [0.6, 1.0, 1.3]) {
          for (const gap of [0.6, 1.2, 1.8, 2.6]) {
            const r = standAt(W, f.x + f.ox * gap, f.z + f.oz * gap, Math.atan2(f.ox, f.oz), 0, pitch);
            for (let t = 0; t < 0.7; t += 1 / hz) frame(r, {}, false, 1 / hz);
            const label = `${hz} Hz, ${f.side} face, pitch ${pitch}, wall ${gap} m behind`;
            const c = r.cam.camera.position;
            // (On main and before this, 64 of 600 such cases put the camera up to 0.53 m inside the wall, lifted straight
            // up from under the ground.)
            expect((c.x - f.x) * f.ox + (c.z - f.z) * f.oz, label).toBeGreaterThan(0);
            expect(insideWall(W, c), label).toBe(false);
            expectOnBoom(r, label);
            expectSoundView(r, label);
          }
        }
      }
    }
  });
});

describe('raised ground: a stunt ramp, a deck, a quay, at 30, 60, 144 and 240 Hz', () => {
  it('walking over a ramp and turning by its back face, the boom eases in and out of the ground rather than cutting', () => {
    const W = world();
    for (const hz of [30, 60, 144, 240]) {
      for (const rp of W.layout.ramps.slice(0, 2)) {
        for (const dir of [1, -1]) {
          const fx = Math.sin(rp.heading) * dir;
          const fz = Math.cos(rp.heading) * dir;
          const r = standAt(W, rp.x - fx * (rp.length / 2 + 4), rp.z - fz * (rp.length / 2 + 4), Math.atan2(fx, fz));
          const dt = 1 / hz;
          for (let t = 0; t < 0.5; t += dt) frame(r, {}, false, dt);
          let prev = r.cam.camera.position.clone();
          let most = 0;
          let turning = 0;
          const n = Math.round(((rp.length + 8) / 4) * hz);
          const label = `${hz} Hz, ramp ${rp.id}, ${dir > 0 ? 'up it' : 'to its back'}`;
          for (let k = 0; k < n + 2 * hz; k++) {
            if (k >= n) r.cam.look(-(1.5 * dt) / 0.0024, 0);
            frame(r, k < n ? { moveZ: 1 } : {}, false, dt);
            const c = r.cam.camera.position;
            // Never in the ground, and never through it to his head.
            expect(c.y, `${label}, frame ${k}`).toBeGreaterThan(W.groundHeight(c.x, c.z) + 0.3);
            if (k > 0 && k < n) most = Math.max(most, c.distanceTo(prev));
            if (k > n) turning = Math.max(turning, c.distanceTo(prev));
            prev = c.clone();
          }
          // (Applied after the boom's easing, a ramp's crest cut it 3.2 to 1.5 m in a frame and its back face to nothing.
          // Off the ramp's 2.2 m lip he lands at 9.5 m/s, and the camera moves 0.45 m in that frame. Turning at 1.5 rad/s
          // with his back to the ramp's 2.2 m face the boom draws in at up to 14 m/s and its last 0.2 m is a cut, at any
          // rate: the face stands right behind him.)
          expect(most, label).toBeLessThan(0.5);
          expect(turning, label).toBeLessThan(Math.max(0.25, 15 / hz));
        }
      }
    }
  });

  it('walking or sprinting off a ramp\'s lip, the boom is in before the ramp\'s face stops it', () => {
    const W = world();
    for (const hz of [60, 144, 240]) {
      for (const rp of W.layout.ramps.slice(0, 2)) {
        for (const sprint of [false, true]) {
          const fx = Math.sin(rp.heading);
          const fz = Math.cos(rp.heading);
          const r = standAt(W, rp.x - fx * (rp.length / 2 + 4), rp.z - fz * (rp.length / 2 + 4), rp.heading);
          const dt = 1 / hz;
          for (let t = 0; t < 0.5; t += dt) frame(r, {}, false, dt);
          let prev = r.cam.camera.position.clone();
          let most = 0;
          for (let t = 0; t < 5; t += dt) {
            frame(r, { moveZ: 1, sprint }, false, dt);
            most = Math.max(most, r.cam.camera.position.distanceTo(prev));
            prev = r.cam.camera.position.clone();
          }
          // (A sprint is 0.12 m a frame at 60 Hz. Led by his velocity alone the boom came in 0.9 m in one frame walking,
          // at every rate.)
          expect(most, `${hz} Hz, ramp ${rp.id}${sprint ? ', sprinting' : ''}`).toBeLessThan(hz === 60 ? 0.35 : 0.2);
        }
      }
    }
  });

  it('turning on the edge of the west quay, the sea behind him, and on a Marina deck', () => {
    const W = world();
    const b = W.layout.bounds;
    let qx = b.landMinX + 6;
    const qz = -364;
    while (W.groundHeight(qx - 0.25, qz) > -1) qx -= 0.25;
    const m = W.layout.pois.find((p) => p.id === 'marina')!;
    let mz = m.z;
    while (W.groundHeight(m.x, mz + 0.25) > -1) mz += 0.25;
    for (const hz of [30, 60, 144, 240]) {
      for (const [x, z, heading] of [[qx + 0.5, qz, Math.PI / 2], [m.x, mz - 0.5, Math.PI]] as const) {
        const r = standAt(W, x, z, heading);
        const dt = 1 / hz;
        for (let t = 0; t < 0.5; t += dt) frame(r, {}, false, dt);
        let prev = r.cam.camera.position.clone();
        let most = 0;
        for (let k = 0; k < 4 * hz; k++) {
          r.cam.look(-(Math.PI / 2) * dt / 0.0024, 0);
          frame(r, {}, false, dt);
          const c = r.cam.camera.position;
          expect(c.y, `${hz} Hz, frame ${k}`).toBeGreaterThan(Math.max(W.groundHeight(c.x, c.z), -1) + 0.3);
          expectSoundView(r, `${hz} Hz, frame ${k}`);
          if (k > 0) most = Math.max(most, (c.distanceTo(prev) * hz) / 60);
          prev = c.clone();
        }
        expect(most, `${hz} Hz at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBeLessThan(0.3);
      }
    }
  });
});

describe('past a building\'s corner, the wall at his right hand, at 30, 60, 144 and 240 Hz', () => {
  it('the root easing back out over his shoulder does not swing the boom into the corner behind him', () => {
    const W = world();
    for (const hz of [30, 60, 144, 240]) {
      for (const f of [openFaces(W)[0]!, openFaces(W)[2]!]) {
        // Along the face with it 0.55 m off his right side, sprinting on past its end.
        const tx = -f.oz;
        const tz = f.ox;
        const r = standAt(W, f.x + f.ox * 0.55 - tx * 2, f.z + f.oz * 0.55 - tz * 2, Math.atan2(tx, tz));
        const dt = 1 / hz;
        for (let t = 0; t < 0.5; t += dt) frame(r, {}, false, dt);
        let prev = r.cam.camera.position.clone();
        let most = 0;
        for (let k = 0; k < 4 * hz; k++) {
          frame(r, { moveZ: 1, sprint: true }, false, dt);
          const c = r.cam.camera.position;
          most = Math.max(most, c.distanceTo(prev));
          prev = c.clone();
          expectSoundView(r, `${hz} Hz, ${f.side} face, frame ${k}`);
        }
        // His sprint (7.4 m/s) and the boom drawing in ahead of the corner, and no cut (it was 1.9 m in a frame).
        expect(most, `${hz} Hz, ${f.side} face`).toBeLessThan(Math.max(0.2, 12 / hz));
      }
    }
  });
});
