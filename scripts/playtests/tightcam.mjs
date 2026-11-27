// The camera scenes of tightcam-scenes.mjs played in the page, for clips: his back to a wall, along it, round a shop's
// corner, under an awning, in a doorway, between parked cars and in an alley; into and out of a car, a bike and a boat;
// off the beach into the sea and back, and off a quay. Each scene's steps are held for their frames' worth of time
// (f / 60 s) by a driver in the page that holds the keys and turns the view through look(), as the mouse does.
//
//   node scripts/playtest.mjs --script scripts/playtests/tightcam.mjs --video --out /tmp/tightcam
//   TIGHTCAM_ONLY=car,boat node scripts/playtest.mjs --script scripts/playtests/tightcam.mjs --video --out /tmp/tightcam
//
// report.json gets one note, "tightcam <json>": per scene its span in the video (s) and, measured per drawn frame, the
// largest change of the view's pitch (degrees) and of the camera's position (m) between frames, the share of frames his
// head is in the frame, and the share in which the view is over 30 degrees steeper than the player's pitch.
// scripts/camera-scenes.ts measures the same at a fixed step in Node, which a loaded machine cannot upset.

import { scenes } from './tightcam-scenes.mjs';

const ONLY = process.env.TIGHTCAM_ONLY?.split(',') ?? null;
const HOUR = Number(process.env.TIGHTCAM_HOUR ?? 11);

/** Runs in the page: plays one scene and resolves with its measures. */
function play(g, sc) {
  const sim = g.sim;
  const cc = g.game.renderer.cameraCtl;
  const V = cc.camera.position.constructor;
  const codes = { F: 'KeyF' };
  const key = (code, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: code.replace('Key', '').toLowerCase(), bubbles: true }));
  const held = new Set();
  const hold = (want) => {
    for (const c of held) if (!want.has(c)) key(c, false);
    for (const c of want) if (!held.has(c)) key(c, true);
    held.clear();
    for (const c of want) held.add(c);
  };
  const keysOf = (st) => {
    const s = new Set();
    const [mx, mz] = st.move ?? [0, 0];
    if (mz > 0 || st.throttle) s.add('KeyW');
    if (mz < 0 || st.brake) s.add('KeyS');
    if (mx > 0) s.add('KeyD');
    if (mx < 0) s.add('KeyA');
    if (st.sprint) s.add('ShiftLeft');
    return s;
  };
  const m = { start: performance.now() / 1000, frames: 0, foot: 0, inFrame: 0, steep: 0, dPitch: 0, dPos: 0 };
  const dir = new V();
  const last = new V().copy(cc.camera.position);
  let lastPitch = NaN;
  return new Promise((done) => {
    let i = 0;
    let t0 = performance.now();
    let prev = t0;
    let pressed = false;
    const tick = (now) => {
      const dt = Math.min(0.1, (now - prev) / 1000);
      prev = now;
      const st = sc.steps[i];
      if (!st) {
        hold(new Set());
        m.end = performance.now() / 1000;
        done(m);
        return;
      }
      if (st.press && !pressed) {
        key(codes[st.press], true);
        setTimeout(() => key(codes[st.press], false), 60);
        pressed = true;
      }
      hold(keysOf(st));
      if (st.pan) cc.look((-st.pan * dt) / (0.0024 * cc.sensitivity), 0);
      if (st.tilt) cc.look(0, (-st.tilt * dt) / (0.0024 * cc.sensitivity));
      // Measures of the frame drawn before this one.
      const cam = cc.camera;
      cam.updateMatrixWorld();
      cam.getWorldDirection(dir);
      const view = Math.asin(dir.y);
      const p = sim.player;
      const v = p.vehicle;
      const head = v ? new V(v.pos.x, v.pos.y + v.spec.height * 0.75, v.pos.z) : new V(p.pos.x, p.pos.y + (p.state === 'swimming' ? 1.6 : 1.58 * p.appearance.height), p.pos.z);
      const s = head.clone().project(cam);
      m.frames++;
      if (Math.abs(s.x) <= 1 && Math.abs(s.y) <= 1 && s.z < 1) m.inFrame++;
      if (!v) {
        m.foot++;
        if (view < cc.pitch - (30 * Math.PI) / 180) m.steep++;
      }
      if (!Number.isNaN(lastPitch)) {
        m.dPitch = Math.max(m.dPitch, (Math.abs(view - lastPitch) * 180) / Math.PI);
        m.dPos = Math.max(m.dPos, cam.position.distanceTo(last));
      }
      last.copy(cam.position);
      lastPitch = view;
      if (now - t0 >= (st.f / 60) * 1000) {
        i++;
        t0 = now;
        pressed = false;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

export default async function (t) {
  await t.boot();
  await t.newGame();
  await t.game((g, hour, src) => {
    g.godMode(true);
    g.setClockRate(0);
    g.setTime(hour);
    g.sim.ambient = false;
    window.__scenes = new Function(`return (${src})`)()(g.sim.world);
  }, HOUR, scenes.toString());
  const list = (await t.game(() => window.__scenes)).filter((s) => !ONLY || ONLY.includes(s.name));
  const results = [];
  for (const sc of list) {
    await t.game((g, sc) => {
      const sim = g.sim;
      const p = sim.player;
      if (p.vehicle) sim.playerCtl.ejectPlayer(true);
      for (const c of [...sim.characters]) if (!c.isPlayer && !c.vehicle) sim.removeCharacter(c);
      for (const v of [...sim.vehicles]) if (v !== p.vehicle) sim.removeVehicle(v);
      for (const c of sc.cars ?? []) {
        const v = sim.spawnVehicle(c.kind, c.x, c.z, c.heading, 0x2e6b8f);
        v.persistent = true;
      }
      if (sc.weapon) {
        g.give(sc.weapon, 100);
        p.inventory.current = sc.weapon;
      } else p.inventory.current = 'fists';
      g.teleport(sc.at.x, sc.at.z);
      p.heading = sc.at.heading;
      g.setCamera(sc.at.yaw, sc.at.pitch);
    }, sc);
    await t.wait(1200);
    // (A scene that aims holds the aim button through all of it.)
    const aims = sc.steps.some((st) => st.aim);
    if (aims) {
      await t.page.mouse.move(800, 450);
      await t.page.mouse.down({ button: 'right' });
    }
    const m = await t.game((g, sc, src) => new Function(`return (${src})`)()(g, sc), sc, play.toString());
    if (aims) await t.shot(`${sc.name}-held`);
    if (aims) await t.page.mouse.up({ button: 'right' });
    results.push({ scene: sc.name, video: [+m.start.toFixed(2), +m.end.toFixed(2)], frames: m.frames, dPitchMax: +m.dPitch.toFixed(2), dPosMax: +m.dPos.toFixed(3), inFrame: +(m.inFrame / m.frames).toFixed(3), steep: m.foot ? +(m.steep / m.foot).toFixed(3) : 0 });
    await t.shot(sc.name);
  }
  await t.snap('end');
  console.table(results);
  t.note('tightcam ' + JSON.stringify(results));
}
