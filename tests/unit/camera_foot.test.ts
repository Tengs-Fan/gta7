// The on-foot camera on an open road: how much of the frame the player fills at rest, on the far zoom and aiming, and on
// each Field of view setting; that it keeps up with him at a steady walk or sprint and has a little weight when he
// starts, stops or turns, with no bob and no roll; and that the over-the-shoulder aim still shoots what the crosshair is
// on, near and far, with him clear of the target.

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CameraController, FOOT_BOOM, FOOT_BOOM_AIM, FOOT_BOOM_FAR, FOOT_FOV_AIM, FOOT_FOV_FAR, FOOT_FOV_REST, footBoom, footFov } from '../../src/render/camera';
import { CrowdView } from '../../src/render/crowd';
import { markerFade } from '../../src/render/markers';
import type { PlayerInput } from '../../src/sim/input';
import type { Sim } from '../../src/sim/sim';
import { input, makeSim, placeInCar, teleport } from './helpers';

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
    return new Proxy(store, { get: (o, k) => (k in o ? o[k] : () => {}) });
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

interface Run {
  sim: Sim;
  cam: CameraController;
  crowd: CrowdView;
  h: number;
}

/** The player in the middle of a long open road facing along it (trees and breakables cleared), the camera behind him. */
function openRoad(base = 68): Run {
  const sim = makeSim({ police: false });
  for (const c of sim.world.grid.colliders) if (c.breakable || c.tag === 'tree' || c.tag === 'palm') c.broken = true;
  for (const lane of sim.roads.lanes) {
    if (lane.length < 80) continue;
    const s = lane.length / 2;
    const x = lane.sx + lane.dx * s;
    const z = lane.sz + lane.dz * s;
    const rx = -Math.cos(lane.heading);
    const rz = Math.sin(lane.heading);
    let open = true;
    for (let a = -12; a <= 30 && open; a++) for (let l = -4; l <= 4 && open; l++) open = sim.world.isFree(x + lane.dx * a + rx * l, z + lane.dz * a + rz * l, 0.5);
    if (!open || sim.world.layout.props.some((q) => Math.hypot(q.x - x, q.z - z) < 14)) continue;
    teleport(sim, x, z);
    sim.player.heading = lane.heading;
    const cam = new CameraController(16 / 9);
    cam.mode = 'play';
    cam.baseFov = base;
    cam.reset(sim);
    cam.yaw = lane.heading;
    return { sim, cam, crowd: new CrowdView(), h: lane.heading };
  }
  throw new Error('no open road');
}

/** One frame as the game runs it: the crosshair ray from rayFor, the sim, the camera, then the crowd. */
function frame(r: Run, over: Partial<PlayerInput> = {}, aiming = false): void {
  const ray = r.cam.rayFor();
  r.sim.update(DT, input({ ...over, aim: aiming, cameraYaw: r.cam.yaw, aimOrigin: ray.origin, aimDir: ray.dir }));
  r.cam.update(DT, r.sim, aiming);
  r.crowd.sync([r.sim.player], r.cam.camera.position.x, r.cam.camera.position.z, DT);
}

/** The player's drawn figure on screen (normalised device coordinates): its top and bottom, and its share of the frame's height. */
function figure(r: Run): { top: number; bottom: number; share: number; left: number; right: number } {
  const cam = r.cam.camera;
  cam.updateMatrixWorld(true);
  r.crowd.group.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  const m = new THREE.Matrix4();
  const out = { top: -Infinity, bottom: Infinity, share: 0, left: Infinity, right: -Infinity };
  r.crowd.group.traverse((o) => {
    if (!(o instanceof THREE.InstancedMesh) || o.count === 0 || o.name.startsWith('gun-')) return;
    const pos = o.geometry.getAttribute('position');
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m);
      m.premultiply(o.matrixWorld);
      for (let k = 0; k < pos.count; k++) {
        v.fromBufferAttribute(pos, k).applyMatrix4(m).project(cam);
        out.top = Math.max(out.top, v.y);
        out.bottom = Math.min(out.bottom, v.y);
        out.left = Math.min(out.left, v.x);
        out.right = Math.max(out.right, v.x);
      }
    }
  });
  out.share = (out.top - out.bottom) / 2;
  return out;
}

/** How far (m) the camera stands back from his head along the view: the boom's length. */
function boom(r: Run): number {
  const p = r.sim.player;
  const c = r.cam.camera.position;
  const d = r.cam.camera.getWorldDirection(new THREE.Vector3());
  return (p.pos.x - c.x) * d.x + (p.pos.y + 1.58 * p.appearance.height - c.y) * d.y + (p.pos.z - c.z) * d.z;
}

describe('the on-foot camera frames him close, over the right shoulder', () => {
  it('at rest he stands 45 to 50% of the frame, whole, his head just above the middle and left of the crosshair', () => {
    const r = openRoad();
    for (let i = 0; i < 90; i++) frame(r);
    expect(r.cam.camera.fov).toBeCloseTo(68 + FOOT_FOV_REST, 1);
    expect(boom(r)).toBeCloseTo(FOOT_BOOM, 1);
    const f = figure(r);
    expect(f.share).toBeGreaterThan(0.45);
    expect(f.share).toBeLessThan(0.5);
    // Soles at least 6% of the frame clear of its bottom edge, crown below its top.
    expect(f.bottom).toBeGreaterThan(-0.88);
    expect(f.top).toBeLessThan(0.3);
    expect(f.top).toBeGreaterThan(0.05);
    // All of him left of the crosshair.
    expect(f.right).toBeLessThan(0);
  });

  it('the far zoom is a distinctly wider view: the full setting, a longer boom, him under two thirds of the size', () => {
    const r = openRoad();
    for (let i = 0; i < 90; i++) frame(r);
    const rest = figure(r).share;
    r.cam.zoomLevel = 1;
    for (let i = 0; i < 120; i++) frame(r);
    expect(r.cam.camera.fov).toBeCloseTo(68 + FOOT_FOV_FAR, 1);
    expect(boom(r)).toBeCloseTo(FOOT_BOOM_FAR, 1);
    const far = figure(r);
    expect(far.share).toBeLessThan(rest * 0.67);
    expect(far.share).toBeGreaterThan(0.25);
    expect(far.bottom).toBeGreaterThan(-0.8);
  });

  it('the Field of view setting moves every foot lens with it, the far zoom always wider than rest and aiming narrower', () => {
    let last = Infinity;
    let lastBoom = Infinity;
    for (const base of [55, 62, 68, 80, 90]) {
      expect(footFov(base, false, false, 0)).toBe(base + FOOT_FOV_REST);
      expect(footFov(base, false, true, 0)).toBe(base + FOOT_FOV_FAR);
      expect(footFov(base, true, false, 0)).toBe(base + FOOT_FOV_AIM);
      expect(footFov(base, true, true, 7)).toBe(base + FOOT_FOV_AIM);
      expect(footFov(base, false, true, 0)).toBeGreaterThan(footFov(base, false, false, 0) + 5);
      const r = openRoad(base);
      for (let i = 0; i < 90; i++) frame(r);
      expect(r.cam.camera.fov, `setting ${base}`).toBeCloseTo(base + FOOT_FOV_REST, 1);
      const f = figure(r);
      // A wider setting shows him smaller (on the widest, 90 degrees, he is as big as the 68 degree setting showed him
      // from 4.3 m); a narrower one never crops his feet: the boom stands back further instead (footBoom).
      expect(f.share, `setting ${base}`).toBeLessThan(last);
      expect(f.share, `setting ${base}`).toBeGreaterThan(0.3);
      expect(f.bottom, `setting ${base}`).toBeGreaterThan(-0.92);
      expect(boom(r), `setting ${base}`).toBeCloseTo(footBoom(base, false), 1);
      expect(footBoom(base, false)).toBeLessThanOrEqual(lastBoom);
      lastBoom = footBoom(base, false);
      last = f.share;
    }
    expect(footBoom(55, false)).toBeGreaterThan(FOOT_BOOM + 0.8);
    expect(footBoom(68, false)).toBe(FOOT_BOOM);
  });
});

describe('the on-foot camera moves with him', () => {
  it('keeps up at a steady walk and sprint (no trail), the sprint opening the lens a little', () => {
    for (const sprint of [false, true]) {
      const r = openRoad();
      for (let i = 0; i < 60; i++) frame(r);
      const rest = figure(r).share;
      for (let i = 0; i < 150; i++) frame(r, { moveZ: 1, sprint });
      const speed = Math.hypot(r.sim.player.vel.x, r.sim.player.vel.z);
      expect(speed).toBeGreaterThan(sprint ? 7 : 4);
      // The boom as at rest, to a few cm: a follow point easing after him at 22/s used to trail a sprinter by 0.34 m.
      expect(Math.abs(boom(r) - FOOT_BOOM), sprint ? 'sprint' : 'walk').toBeLessThan(0.06);
      const share = figure(r).share;
      if (sprint) {
        expect(r.cam.camera.fov).toBeGreaterThan(68 + FOOT_FOV_REST + 3);
        expect(share).toBeGreaterThan(rest * 0.78);
      } else {
        expect(r.cam.camera.fov).toBeCloseTo(68 + FOOT_FOV_REST, 0);
        expect(share).toBeGreaterThan(rest * 0.94);
      }
    }
  });

  it('has a little weight starting, stopping and turning, settles within a second, and never bobs or rolls', () => {
    const r = openRoad();
    for (let i = 0; i < 60; i++) frame(r);
    const y0 = r.cam.camera.position.y;
    const along = () => {
      const p = r.sim.player.pos;
      const c = r.cam.camera.position;
      return (p.x - c.x) * Math.sin(r.h) + (p.z - c.z) * Math.cos(r.h);
    };
    const rest = along();
    let most = 0;
    let lowest = Infinity;
    let highest = -Infinity;
    const watch = () => {
      most = Math.max(most, Math.abs(along() - rest));
      lowest = Math.min(lowest, r.cam.camera.position.y);
      highest = Math.max(highest, r.cam.camera.position.y);
      const up = r.cam.camera.up;
      expect(Math.hypot(up.x, up.z)).toBeLessThan(1e-9);
    };
    // Starting to sprint: the camera falls back, then comes up to its place.
    for (let i = 0; i < 20; i++) {
      frame(r, { moveZ: 1, sprint: true });
      watch();
    }
    expect(most).toBeGreaterThan(0.1);
    expect(most).toBeLessThan(0.33);
    for (let i = 0; i < 60; i++) frame(r, { moveZ: 1, sprint: true });
    expect(Math.abs(along() - rest)).toBeLessThan(0.05);
    // Stopping: it drifts in, and is back in place within a second.
    most = 0;
    for (let i = 0; i < 60; i++) {
      frame(r);
      watch();
    }
    expect(most).toBeGreaterThan(0.1);
    expect(most).toBeLessThan(0.33);
    expect(Math.abs(along() - rest)).toBeLessThan(0.03);
    // Turning a corner at a walk (the stick held right of ahead): a sideways sway, as small.
    let side = 0;
    for (let i = 0; i < 40; i++) {
      frame(r, { moveZ: 1, moveX: i < 20 ? 0 : 1 });
      const p = r.sim.player.pos;
      const c = r.cam.camera.position;
      side = Math.max(side, Math.abs((p.x - c.x) * -Math.cos(r.h) + (p.z - c.z) * Math.sin(r.h) + 0.42));
      watch();
    }
    expect(side).toBeLessThan(0.33);
    // On flat ground the camera holds its height to a centimetre the whole time: no bob.
    expect(highest - lowest).toBeLessThan(0.01);
    expect(Math.abs(highest - y0)).toBeLessThan(0.01);
  });

  it('a pan of the view as he walks or sprints on is the look, not a change of his pace: no sway', () => {
    for (const sprint of [false, true]) {
      const r = openRoad();
      for (let i = 0; i < 90; i++) frame(r, { moveZ: 1, sprint });
      let most = 0;
      // A quarter turn in half a second, as a flick of the mouse.
      for (let i = 0; i < 30; i++) {
        r.cam.look(-(Math.PI / 2) / 30 / 0.0024, 0);
        frame(r, { moveZ: 1, sprint });
        most = Math.max(most, (r.cam as unknown as { swayNow: THREE.Vector3 }).swayNow.length());
      }
      // Taken in the world his velocity swung round with the view, and the camera swung out by its whole 0.32 m.
      expect(most, sprint ? 'sprint' : 'walk').toBeLessThan(0.06);
    }
  });

  it('nor in mid-air: a flick of the view in a sprint\'s jump, where his velocity does not follow it, swings nothing, in the air or on landing', () => {
    const r = openRoad();
    for (let i = 0; i < 90; i++) frame(r, { moveZ: 1, sprint: true });
    const g0 = r.sim.player.pos.y;
    let air = 0;
    let most = 0;
    for (let i = 0; i < 60; i++) {
      if (i < 30) r.cam.look(-(Math.PI / 2) / 30 / 0.0024, 0);
      frame(r, { moveZ: 1, sprint: true, jump: i === 0 });
      if (r.sim.player.pos.y > g0 + 0.02) air++;
      most = Math.max(most, (r.cam as unknown as { swayNow: THREE.Vector3 }).swayNow.length());
    }
    expect(air).toBeGreaterThan(10);
    // (It swung 0.18 m in the air and 0.22 m on landing.)
    expect(most).toBeLessThan(0.06);
  });
});

describe('aiming over the shoulder', () => {
  it('a pistol shot hits the person under the crosshair, 3 m off and 14 m off, and he never covers that person', () => {
    for (const dist of [3, 14]) {
      for (const side of [-0.5, 0, 0.4]) {
        const r = openRoad();
        const p = r.sim.player;
        p.inventory.give('pistol', 50);
        p.inventory.current = 'pistol';
        for (let i = 0; i < 40; i++) frame(r, {}, true);
        const yaw = r.h + side / dist;
        const civ = r.sim.spawnCharacter('civilian', p.pos.x + Math.sin(yaw) * dist, p.pos.z + Math.cos(yaw) * dist);
        civ.owner = 'mission';
        civ.persistent = true;
        const chest = new THREE.Vector3(civ.pos.x, civ.pos.y + 1.15, civ.pos.z);
        // Turn the view until the crosshair ray from where the camera stands passes through his chest, as a player does.
        for (let k = 0; k < 60; k++) {
          const ray = r.cam.rayFor();
          r.cam.yaw = Math.atan2(chest.x - ray.origin.x, chest.z - ray.origin.z);
          r.cam.pitch = Math.atan2(chest.y - ray.origin.y, Math.hypot(chest.x - ray.origin.x, chest.z - ray.origin.z));
          if (k % 3 === 0) frame(r, {}, true);
        }
        for (let i = 0; i < 30; i++) frame(r, {}, true);
        const label = `${dist} m, ${side} m aside`;
        expect(boom(r), label).toBeCloseTo(FOOT_BOOM_AIM, 1);
        expect(r.cam.camera.fov, label).toBeCloseTo(68 + FOOT_FOV_AIM, 1);
        // He stays left of the crosshair: nothing of him within 4% of the frame's width of the target's chest.
        const f = figure(r);
        const at = chest.clone().project(r.cam.camera);
        expect(Math.abs(at.x), label).toBeLessThan(0.01);
        expect(f.right, label).toBeLessThan(at.x - 0.08);
        const before = civ.health;
        const ray = r.cam.rayFor();
        r.sim.update(DT, input({ aim: true, fire: true, firePressed: true, cameraYaw: r.cam.yaw, aimOrigin: ray.origin, aimDir: ray.dir }));
        expect(civ.health, label).toBeLessThan(before);
      }
    }
  });
});

describe('getting out of a car', () => {
  it('the chase camera hands over to the boom behind him: no look down from over him, an ease in, never in the car', () => {
    const r = openRoad();
    const p = r.sim.player;
    const v = r.sim.spawnVehicle('sedan', p.pos.x, p.pos.z, r.h);
    placeInCar(r.sim, v);
    r.cam.reset(r.sim);
    for (let i = 0; i < 90; i++) frame(r);
    expect(p.vehicle).toBe(v);
    expect(r.sim.playerCtl.exitVehicle(false)).toBe(true);
    const booms: number[] = [];
    for (let i = 0; i < 45; i++) {
      frame(r);
      const label = `frame ${i}`;
      // (The follow point eased out of the car's body left the boom's root inside it: the camera stood right over him
      // looking 50 degrees down for the first quarter second.)
      expect(Math.asin(r.cam.camera.getWorldDirection(new THREE.Vector3()).y), label).toBeGreaterThan(-0.3);
      const c = r.cam.camera.position;
      const dx = c.x - v.pos.x;
      const dz = c.z - v.pos.z;
      const along = dx * Math.sin(v.heading) + dz * Math.cos(v.heading);
      const across = dx * Math.cos(v.heading) - dz * Math.sin(v.heading);
      expect(Math.abs(along) > v.halfL + 0.1 || Math.abs(across) > v.halfW + 0.1 || c.y > v.pos.y + v.spec.height + 0.1, label).toBe(true);
      booms.push(boom(r));
    }
    // From further back than the boom, in to it within half a second, never back out.
    expect(booms[0]).toBeGreaterThan(FOOT_BOOM + 1);
    for (let i = 1; i < booms.length; i++) expect(booms[i]!).toBeLessThanOrEqual(booms[i - 1]! + 0.01);
    expect(booms[30]!).toBeCloseTo(FOOT_BOOM, 1);
  });
});

describe('a shot kicks the camera (addRecoil)', () => {
  const kick = (r: Run) => (r.cam as unknown as { kickPos: THREE.Vector3 }).kickPos;

  it('back along the view and a little up, by the weapon, and back to rest within half a second', () => {
    const swing = (weapon: 'pistol' | 'smg' | 'shotgun' | 'fists' | 'grenade') => {
      const r = openRoad();
      for (let i = 0; i < 60; i++) frame(r);
      const d = r.cam.camera.getWorldDirection(new THREE.Vector3());
      r.cam.addRecoil(weapon);
      let back = 0;
      let up = 0;
      for (let i = 0; i < 30; i++) {
        frame(r);
        back = Math.max(back, -kick(r).dot(d));
        up = Math.max(up, kick(r).y);
      }
      expect(kick(r).length(), weapon).toBeLessThan(0.005);
      return { back, up };
    };
    const pistol = swing('pistol');
    const smg = swing('smg');
    const shotgun = swing('shotgun');
    expect(shotgun.back).toBeGreaterThan(0.06);
    expect(shotgun.back).toBeLessThan(0.1);
    expect(pistol.back).toBeLessThan(shotgun.back * 0.7);
    expect(smg.back).toBeLessThan(pistol.back);
    expect(smg.back).toBeGreaterThan(0.015);
    expect(pistol.up).toBeGreaterThan(0.005);
    expect(pistol.up).toBeLessThan(pistol.back);
    expect(swing('fists').back).toBe(0);
    expect(swing('grenade').back).toBe(0);
  });

  it('every shot of an automatic weapon held down stays a small kick, never building up', () => {
    for (const weapon of ['smg', 'rifle'] as const) {
      const r = openRoad();
      for (let i = 0; i < 60; i++) frame(r);
      let most = 0;
      let next = 0;
      for (let i = 0; i < 240; i++) {
        if (i * DT >= next) {
          r.cam.addRecoil(weapon);
          next += 1 / (weapon === 'smg' ? 11 : 7);
        }
        frame(r);
        most = Math.max(most, kick(r).length());
      }
      expect(most, weapon).toBeLessThan(0.06);
      // Even called every frame.
      for (let i = 0; i < 120; i++) {
        r.cam.addRecoil('shotgun');
        frame(r);
        most = Math.max(most, kick(r).length());
      }
      expect(most, weapon).toBeLessThan(0.12);
    }
  });

  it('none through a scope or with the Camera shake setting off', () => {
    const r = openRoad();
    for (let i = 0; i < 60; i++) frame(r);
    r.cam.shakeEnabled = false;
    r.cam.addRecoil('shotgun');
    frame(r);
    expect(kick(r).length()).toBe(0);
    r.cam.shakeEnabled = true;
    const p = r.sim.player;
    p.inventory.give('sniper', 10);
    p.inventory.current = 'sniper';
    for (let i = 0; i < 10; i++) frame(r, {}, true);
    expect(r.cam.scoped).toBe(true);
    r.cam.addRecoil('sniper');
    for (let i = 0; i < 10; i++) frame(r);
    expect(kick(r).length()).toBe(0);
  });
});

describe('the interaction markers fade by where he stands in this frame (markerView)', () => {
  it('hands over his depth along the heading from the camera as it stands, so a marker beside him stays drawn however the view is', () => {
    const r = openRoad();
    const p = r.sim.player;
    p.inventory.give('pistol', 50);
    p.inventory.current = 'pistol';
    // A marker 3 m to his left and level with him.
    const mx = p.pos.x + Math.cos(r.h) * 3;
    const mz = p.pos.z - Math.sin(r.h) * 3;
    for (const [pitch, aim] of [[-0.12, false], [0.6, false], [-0.7, false], [-1.0, false], [-0.12, true]] as const) {
      r.cam.pitch = pitch;
      for (let i = 0; i < 60; i++) frame(r, {}, aim);
      const view = r.cam.markerView()!;
      const c = r.cam.camera.position;
      const t = (r.cam as unknown as { target: THREE.Vector3 }).target;
      expect(view.boom, `pitch ${pitch}${aim ? ', aiming' : ''}`).toBeCloseTo((t.x - c.x) * view.dx + (t.z - c.z) * view.dz, 9);
      expect(markerFade(c, mx, mz, view), `pitch ${pitch}${aim ? ', aiming' : ''}`).toBe(1);
    }
  });
});

describe('aiming, pausing and being moved by a script', () => {
  it('pressing aim eases the camera out to the aim\'s shoulder, and the menu\'s frame (no aim, no time) leaves it where it is', () => {
    const r = openRoad();
    const p = r.sim.player;
    p.inventory.give('pistol', 50);
    p.inventory.current = 'pistol';
    for (let i = 0; i < 60; i++) frame(r);
    let prev = r.cam.camera.position.clone();
    let most = 0;
    for (let i = 0; i < 40; i++) {
      frame(r, {}, true);
      const c = r.cam.camera.position;
      // Across the view: the shoulder's offset going from 0.42 to 0.62 m (it moved 0.2 m in the first frame).
      most = Math.max(most, Math.abs((c.x - prev.x) * -Math.cos(r.h) + (c.z - prev.z) * Math.sin(r.h)));
      prev = c.clone();
    }
    expect(most).toBeLessThan(0.05);
    const at = r.cam.camera.position.clone();
    for (let i = 0; i < 5; i++) r.cam.update(0, r.sim, false);
    expect(r.cam.camera.position.distanceTo(at)).toBeLessThan(1e-9);
  });

  it('paused through a scope, the scope\'s view and lens hold behind the menu', () => {
    const r = openRoad();
    const p = r.sim.player;
    p.inventory.give('sniper', 10);
    p.inventory.current = 'sniper';
    for (let i = 0; i < 30; i++) frame(r, {}, true);
    expect(r.cam.scoped).toBe(true);
    const at = r.cam.camera.position.clone();
    const fov = r.cam.camera.fov;
    for (let i = 0; i < 5; i++) r.cam.update(0, r.sim, false);
    expect(r.cam.camera.position.distanceTo(at)).toBeLessThan(1e-9);
    expect(r.cam.camera.fov).toBe(fov);
    expect(r.cam.scoped).toBe(true);
  });

  it('put somewhere else by a script (no reset), the camera starts again behind him there rather than gliding across', () => {
    const r = openRoad();
    const p = r.sim.player;
    for (let i = 0; i < 60; i++) frame(r);
    p.pos.x += 40;
    p.pos.z += 25;
    frame(r);
    const head = (r.cam as unknown as { target: THREE.Vector3 }).target;
    expect(Math.hypot(head.x - p.pos.x, head.z - p.pos.z)).toBeLessThan(0.1);
    expect(r.cam.camera.position.distanceTo(head)).toBeLessThan(FOOT_BOOM + 0.5);
    // A sprint is no such move.
    const r2 = openRoad();
    for (let i = 0; i < 120; i++) frame(r2, { moveZ: 1, sprint: true });
    const yaw = r2.cam.yaw;
    r2.cam.look(-50, 0);
    const turned = r2.cam.yaw;
    frame(r2, { moveZ: 1, sprint: true });
    expect(turned).not.toBe(yaw);
    expect(r2.cam.yaw).toBe(turned);
  });
});

describe('falling and tumbling', () => {
  it('the follow point keeps up with a fall, and a bail\'s tumble does not open the sprint\'s lens', () => {
    const r = openRoad();
    const p = r.sim.player;
    for (let i = 0; i < 30; i++) frame(r);
    p.pos.y += 30;
    r.cam.reset(r.sim);
    let worst = 0;
    for (let i = 0; i < 150 && p.pos.y > r.sim.world.groundHeight(p.pos.x, p.pos.z) + 1; i++) {
      frame(r);
      const t = (r.cam as unknown as { target: THREE.Vector3 }).target;
      if (-p.vel.y > 15) worst = Math.max(worst, t.y - (p.pos.y + 1.58 * p.appearance.height));
    }
    // (It trailed him by 0.9 m at 20 m/s.)
    expect(worst).toBeLessThan(0.15);
    // Knocked down and sliding at 12 m/s: the foot lens, not the sprint's wider one.
    const k = openRoad();
    for (let i = 0; i < 60; i++) frame(k);
    k.sim.player.state = 'knocked';
    for (let i = 0; i < 20; i++) {
      k.sim.player.vel.x = Math.sin(k.h) * 12;
      k.sim.player.vel.z = Math.cos(k.h) * 12;
      k.cam.update(DT, k.sim, false);
    }
    expect(k.cam.camera.fov).toBeCloseTo(68 + FOOT_FOV_REST, 1);
  });
});

describe('a multiplayer server correction of the predicted player', () => {
  /**
   * Walks him on the open road for a second, then for `frames` frames draws him as the client does after a correction
   * (net/client.ts writeLocal: the rendered pose, the predicted velocity): his position `shift` m aside, taken up as the
   * predictor does (net/predictor.ts renderPose: a tenth of a second's decay, at most 0.25 m a frame), and his velocity
   * `velFor` frames at `vel` instead. The most the camera moves along the ground in a frame, after and before.
   */
  function corrected(shift: number, vel: { x: number; z: number } | null, velFor = 0): { before: number; after: number; sway: number } {
    const r = openRoad();
    const p = r.sim.player;
    const last = new THREE.Vector3();
    const offset = { x: Math.cos(r.h) * shift, z: -Math.sin(r.h) * shift };
    let before = 0;
    let after = 0;
    let sway = 0;
    for (let i = 0; i < 150; i++) {
      const ray = r.cam.rayFor();
      r.sim.update(DT, input({ moveZ: 1, cameraYaw: r.cam.yaw, aimOrigin: ray.origin, aimDir: ray.dir }));
      const k = i - 90;
      const saved = { x: p.pos.x, z: p.pos.z, vx: p.vel.x, vz: p.vel.z };
      if (k >= 0) {
        // The offset the predictor fades out: exp(-dt / 0.1) a frame, never more than 0.25 m of it at once.
        const decay = Math.exp(-DT / 0.1);
        const step = Math.min(0.25, Math.hypot(offset.x, offset.z) * (1 - decay));
        const len = Math.hypot(offset.x, offset.z);
        if (len > 0) {
          offset.x -= (offset.x / len) * step;
          offset.z -= (offset.z / len) * step;
        }
        p.pos.x += offset.x;
        p.pos.z += offset.z;
        if (vel && k < velFor) {
          p.vel.x = vel.x;
          p.vel.z = vel.z;
        }
      } else {
        // (Before the correction he is drawn where he is: the offset waits.)
        p.pos.x += offset.x;
        p.pos.z += offset.z;
      }
      r.cam.update(DT, r.sim, false);
      p.pos.x = saved.x;
      p.pos.z = saved.z;
      p.vel.x = saved.vx;
      p.vel.z = saved.vz;
      const c = r.cam.camera.position;
      const mv = Math.hypot(c.x - last.x, c.z - last.z);
      if (i > 30 && k < 0) before = Math.max(before, mv);
      if (k >= 0) after = Math.max(after, mv);
      if (k >= 0) sway = Math.max(sway, (r.cam as unknown as { swayNow: THREE.Vector3 }).swayNow.length());
      last.copy(c);
    }
    return { before, after, sway };
  }

  it('half a metre aside moves the camera no faster than his walk and the predictor\'s own easing of it', () => {
    const { before, after } = corrected(0.5, null);
    // Walking 4.3 m/s (0.072 m a frame) plus the first frame's share of the correction (0.077 m).
    expect(after).toBeLessThan(before + 0.08);
  });

  it('a velocity the replay changes for a few frames (him stopped, then walking on) swings the camera no more than stopping does', () => {
    for (const velFor of [2, 6, 20]) {
      const { before, after, sway } = corrected(0.5, { x: 0, z: 0 }, velFor);
      console.log(velFor, before, after, sway);
      expect(after, `${velFor} frames`).toBeLessThan(before + 0.1);
    }
  });
});

describe('getting into and out of a car or onto and off a bike', () => {
  /** The camera's distance (m) outside vehicle `v`'s box (negative: inside it). */
  function outside(r: Run, v: { pos: { x: number; y: number; z: number }; heading: number; halfW: number; halfL: number; spec: { height: number } }): number {
    const c = r.cam.camera.position;
    const dx = c.x - v.pos.x;
    const dz = c.z - v.pos.z;
    const along = Math.abs(dx * Math.sin(v.heading) + dz * Math.cos(v.heading)) - v.halfL;
    const across = Math.abs(dx * Math.cos(v.heading) - dz * Math.sin(v.heading)) - v.halfW;
    const up = c.y - (v.pos.y + v.spec.height);
    return Math.max(along, across, up);
  }

  it('the camera goes round to the chase camera and back in half a second, at any frame rate, never through the body', () => {
    for (const kind of ['sedan', 'sportbike'] as const) {
      for (const hz of [30, 60, 144]) {
        const dt = 1 / hz;
        const r = openRoad();
        const p = r.sim.player;
        const v = r.sim.spawnVehicle(kind, p.pos.x + Math.cos(r.h) * 2.2, p.pos.z - Math.sin(r.h) * 2.2, r.h);
        r.cam.yaw = r.h - 0.6;
        const step = (over: Partial<PlayerInput> = {}) => {
          const ray = r.cam.rayFor();
          r.sim.update(dt, input({ ...over, cameraYaw: r.cam.yaw, aimOrigin: ray.origin, aimDir: ray.dir }));
          r.cam.update(dt, r.sim, false);
        };
        for (let t = 0; t < 0.5; t += dt) step();
        const label = `${kind} at ${hz} Hz`;
        let most = 0;
        let prev = r.cam.camera.position.clone();
        let seated = -1;
        step({ enterExit: true });
        for (let k = 0; k * dt < 4; k++) {
          step();
          const c = r.cam.camera.position;
          most = Math.max(most, (c.distanceTo(prev) * hz) / 60);
          prev = c.clone();
          if (p.vehicle === v && seated < 0) seated = k;
          if (p.vehicle === v) expect(outside(r, v), `${label}, frame ${k}`).toBeGreaterThan(0);
        }
        expect(p.vehicle, label).toBe(v);
        // (Getting in was a cut of 2 to 3.4 m.)
        expect(most, label).toBeLessThan(0.35);
        expect(r.sim.playerCtl.exitVehicle(false), label).toBe(true);
        most = 0;
        for (let k = 0; k * dt < 1.5; k++) {
          step();
          const c = r.cam.camera.position;
          most = Math.max(most, (c.distanceTo(prev) * hz) / 60);
          prev = c.clone();
          expect(outside(r, v), `${label}, out, frame ${k}`).toBeGreaterThan(0);
        }
        // (Getting out moved it 1.5 m in its first frame, then 0.5 m a frame.)
        expect(most, label).toBeLessThan(0.35);
        expect(r.cam.rayFor().origin.x, label).toBeCloseTo(r.cam.camera.position.x, 6);
      }
    }
  });
});
