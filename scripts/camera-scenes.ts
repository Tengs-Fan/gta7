// Plays the camera scenes of scripts/playtests/tightcam-scenes.mjs in Node at a fixed 1/60 s step, the game's order
// each frame (crosshair ray, sim, camera), and measures per scene: the largest change of the view's pitch (degrees) and
// of the camera's position (m) and of its view's direction (degrees, dTurnMax) from one frame to the next, the share of frames his head is in the frame (projected
// inside it, at least LENS_FADE_GONE deep: some of him drawn) and drawn whole (at least LENS_FADE_FULL deep), and the
// share in which the view looks more than 30 degrees steeper than the player's own pitch, and the largest move in the
// second after he gets into (dPosIn) or out of (dPosOut) a vehicle. Vehicle frames count the
// vehicle's look point for "in frame".
//
//   npx tsx scripts/camera-scenes.ts [out.json] [scene,scene...]
//   TRACE=alley:200:210 npx tsx scripts/camera-scenes.ts "" alley   (prints frames 200..209 of a scene, with the boom's state)

import { writeFileSync } from 'node:fs';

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
const canvas = (): Record<string, unknown> => ({ width: 300, height: 150, clientWidth: 1280, clientHeight: 720, style: {}, getContext: (k: string) => (k === '2d' ? ctx2d() : null), addEventListener: () => {}, removeEventListener: () => {} });
g.document ??= { createElement: canvas, createElementNS: canvas };
g.window ??= { devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720, addEventListener: () => {} };

const THREE = await import('three');
const { CameraController } = await import('../src/render/camera');
const { LENS_FADE_FULL, LENS_FADE_GONE } = await import('../src/render/crowd');
const { neutralInput } = await import('../src/sim/input');
const { Sim } = await import('../src/sim/sim');
const { StaticWorld } = await import('../src/world/staticWorld');
const { GRID_PLAN } = await import('../src/world/streets');
const { scenes } = await import('./playtests/tightcam-scenes.mjs');

const DT = 1 / 60;
const STEEP = (30 * Math.PI) / 180;
const out = process.argv[2];
const only = process.argv[3]?.split(',');
// (The scenes' places are the straight grid's.)
const world = new StaticWorld(undefined, GRID_PLAN);
const results: Record<string, unknown>[] = [];

for (const sc of scenes(world)) {
  if (only && !only.includes(sc.name)) continue;
  const sim = new Sim({ world, ambient: false, police: false, startHour: 12 });
  sim.cheats.godMode = true;
  for (const c of sc.cars ?? []) {
    const v = sim.spawnVehicle(c.kind, c.x, c.z, c.heading);
    v.persistent = true;
  }
  const p = sim.player;
  if (sc.weapon) {
    p.inventory.give(sc.weapon, 100);
    p.inventory.current = sc.weapon;
  }
  p.pos.x = sc.at.x;
  p.pos.z = sc.at.z;
  p.pos.y = world.groundHeight(sc.at.x, sc.at.z);
  p.heading = sc.at.heading;
  const cam = new CameraController(16 / 9);
  cam.mode = 'play';
  cam.reset(sim);
  cam.yaw = sc.at.yaw;
  cam.pitch = sc.at.pitch;
  const dir = new THREE.Vector3();
  const head = new THREE.Vector3();
  const q = new THREE.Vector3();
  const last = new THREE.Vector3();
  let lastPitch = NaN;
  const m = { frames: 0, foot: 0, inFrame: 0, whole: 0, steep: 0, dPitch: 0, dPos: 0, dPitchAt: '', dPosAt: '', minBoom: Infinity, worstSteep: 0, swim: 0, veh: 0, dTurn: 0, dPosIn: 0, dPosOut: 0 };
  // Frames since he got into or out of a vehicle (for dPosIn and dPosOut: the largest move in the second after).
  let sinceIn = Infinity;
  let sinceOut = Infinity;
  let wasIn = false;
  const lastDir = new THREE.Vector3();
  let k = 0;
  for (const st of sc.steps) {
    for (let i = 0; i < st.f; i++, k++) {
      if (st.pan) cam.look((-st.pan * DT) / 0.0024, 0);
      if (st.tilt) cam.look(0, (-st.tilt * DT) / 0.0024);
      const ray = cam.rayFor();
      const press = st.press === 'F' && i === 0;
      const inp = { ...neutralInput(), moveX: st.move?.[0] ?? 0, moveZ: st.move?.[1] ?? 0, throttle: st.throttle ? 1 : 0, brake: st.brake ? 1 : 0, sprint: !!st.sprint, aim: !!st.aim, enterExit: press, cameraYaw: cam.yaw, aimOrigin: ray.origin, aimDir: ray.dir };
      sim.update(DT, inp);
      cam.update(DT, sim, !!st.aim);
      const c = cam.camera;
      c.updateMatrixWorld(true);
      c.getWorldDirection(dir);
      const view = Math.asin(dir.y);
      const v = p.vehicle;
      if (v) head.set(v.pos.x, v.pos.y + v.spec.height * 0.75, v.pos.z);
      else head.set(p.pos.x, p.pos.y + (p.state === 'swimming' ? 1.6 : 1.58 * p.appearance.height), p.pos.z);
      const depth = -q.copy(head).applyMatrix4(c.matrixWorldInverse).z;
      const s = q.copy(head).project(c);
      const inside = Math.abs(s.x) <= 1 && Math.abs(s.y) <= 1;
      m.frames++;
      if (p.state === 'swimming') m.swim++;
      if (v) m.veh++;
      if (!!v !== wasIn) {
        if (v) sinceIn = 0;
        else sinceOut = 0;
      }
      wasIn = !!v;
      if (inside && depth > LENS_FADE_GONE) m.inFrame++;
      if (inside && depth >= LENS_FADE_FULL) m.whole++;
      if (!v) {
        m.foot++;
        m.minBoom = Math.min(m.minBoom, depth);
        if (view < cam.pitch - STEEP) m.steep++;
        m.worstSteep = Math.max(m.worstSteep, cam.pitch - view);
      }
      if (k > 0) {
        const dp = Math.abs(view - lastPitch) * (180 / Math.PI);
        const dx = c.position.distanceTo(last);
        m.dTurn = Math.max(m.dTurn, (dir.angleTo(lastDir) * 180) / Math.PI);
        if (sinceIn < 60) m.dPosIn = Math.max(m.dPosIn, dx);
        if (sinceOut < 60) m.dPosOut = Math.max(m.dPosOut, dx);
        if (dp > m.dPitch) {
          m.dPitch = dp;
          m.dPitchAt = `frame ${k} (${p.state})`;
        }
        if (dx > m.dPos) {
          m.dPos = dx;
          m.dPosAt = `frame ${k} (${p.state})`;
        }
      }
      if (process.env.TRACE && sc.name === process.env.TRACE.split(':')[0] && k >= +process.env.TRACE.split(':')[1] && k < +process.env.TRACE.split(':')[2]) {
        const cc = cam as unknown as Record<string, number>;
        console.log(k, p.state, 'p', p.pos.x.toFixed(2), p.pos.z.toFixed(2), 'cam', c.position.x.toFixed(2), c.position.y.toFixed(2), c.position.z.toFixed(2), 'view', view.toFixed(3), 'pitch', cam.pitch.toFixed(3), 'yaw', cam.yaw.toFixed(3), 'depth', depth.toFixed(2), 'reach', (+cc.reachNow).toFixed(2), 'len', (+cc.lenNow).toFixed(2), 'pk', (+cc.pivotK).toFixed(2), 'dist', (+cc.dist).toFixed(2), 'rv', (+cc.reachVel).toFixed(2), 'rate', (+cc.yawRate).toFixed(2), v ? `veh ${v.pos.x.toFixed(2)},${v.pos.z.toFixed(2)}` : '');
      }
      sinceIn++;
      sinceOut++;
      last.copy(c.position);
      lastDir.copy(dir);
      lastPitch = view;
    }
  }
  const r = {
    scene: sc.name,
    frames: m.frames,
    dPitchMax: +m.dPitch.toFixed(2),
    dPitchAt: m.dPitchAt,
    dPosMax: +m.dPos.toFixed(3),
    dTurnMax: +m.dTurn.toFixed(2),
    dPosIn: +m.dPosIn.toFixed(3),
    dPosOut: +m.dPosOut.toFixed(3),
    dPosAt: m.dPosAt,
    inFrame: +(m.inFrame / m.frames).toFixed(3),
    whole: +(m.whole / m.frames).toFixed(3),
    steep: m.foot ? +(m.steep / m.foot).toFixed(3) : 0,
    worstSteepDeg: +((m.worstSteep * 180) / Math.PI).toFixed(1),
    nearestHead: +m.minBoom.toFixed(2),
    end: p.state,
    swim: m.swim,
    veh: m.veh,
    at: `${p.pos.x.toFixed(1)},${p.pos.z.toFixed(1)}`,
  };
  results.push(r);
}
console.table(results);
if (out) writeFileSync(out, `${JSON.stringify(results, null, 1)}\n`);
