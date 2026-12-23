// How people move, frame by frame: each scene is played a sixtieth of a second at a time with the game's own loop held,
// seen by a camera of the scene's, and laid out as a strip of pictures.
//
//   node scripts/playtest.mjs --script scripts/playtests/people-strips.mjs --out /tmp/strips --port 4173
//
// STRIPS=walk,aim picks scenes (all without it), TIER=medium another quality. A scene is { eye, at, fov, size: [w, h],
// setup(k), frames, every, input(i, k), track }: `k` is the kit below, positions are off the place it stands on (x to the
// player's left, z ahead of him).
import { writeFileSync } from 'node:fs';
import { SCENES } from './people-strips-scenes.mjs';

const kit = () => {
  const g = window.__gta7;
  const game = g.game;
  const sim = g.sim;
  const R = game.renderer;
  const raf = window.requestAnimationFrame.bind(window);
  // (The game asks for its next frame first thing in one: that request is kept back, and the loop stops.)
  window.requestAnimationFrame = () => 0;
  const ctl = R.cameraCtl;
  const k = { g, game, sim, R, start: { x: sim.player.pos.x, z: sim.player.pos.z }, home: { x: sim.player.pos.x, z: sim.player.pos.z }, eye: [0, 1.5, 4], at: [0, 1, 0], fov: 40, track: null, made: [], raf };
  const update = ctl.update.bind(ctl);
  k.playerCamera = false;
  ctl.update = (dt, s, aiming) => {
    update(dt, s, aiming);
    if (k.playerCamera) return;
    const o = k.track ? k.track.pos : { x: k.home.x, y: sim.world.groundHeight(k.home.x, k.home.z), z: k.home.z };
    const cam = ctl.camera;
    cam.position.set(o.x + k.eye[0], o.y + k.eye[1], o.z + k.eye[2]);
    cam.up.set(0, 1, 0);
    cam.lookAt(o.x + k.at[0], o.y + k.at[1], o.z + k.at[2]);
    cam.fov = k.fov;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
  };
  const neutral = { moveX: 0, moveZ: 0, cameraYaw: 0, aimOrigin: { x: 0, y: 0, z: 0 }, aimDir: { x: 0, y: 0, z: 1 }, sprint: false, walk: false, jump: false, fire: false, firePressed: false, aim: false, enterExit: false, interact: false, reload: false, nextWeapon: false, prevWeapon: false, selectSlot: -1, throttle: 0, brake: 0, steer: 0, steerDigital: false, handbrake: false, horn: false, hornPressed: false, lightsPressed: false, job: false };
  k.step = (over = {}, dt = 1 / 60) => {
    const p = sim.player;
    const yaw = over.yaw ?? 0;
    const pitch = over.pitch ?? 0;
    const inp = { ...neutral, cameraYaw: yaw, aimOrigin: { x: p.pos.x, y: p.pos.y + 1.55, z: p.pos.z }, aimDir: { x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: Math.cos(yaw) * Math.cos(pitch) }, ...over };
    sim.update(dt, inp);
    // (What someone is up to for the picture only: the simulation would think better of it.)
    for (const c of k.made) if (c.pretend) c.brain = c.pretend;
    R.render(dt, false);
    for (const c of k.made) if (c.pretend) c.brain = null;
  };
  // A sixtieth of a second nobody sees.
  k.tick = () => sim.update(1 / 60, { ...neutral, aimOrigin: { x: sim.player.pos.x, y: sim.player.pos.y + 1.55, z: sim.player.pos.z } });
  k.person = (x, z, o = {}) => {
    const c = sim.spawnCharacter(o.role ?? 'civilian', k.home.x + x, k.home.z + z, { skin: 0xf1c27d, shirt: 0xc0392b, pants: 0x2c3e50, hair: 0x3b2a1a, hat: 0, height: o.height ?? 1, build: o.build ?? 1 });
    if (o.brain !== true) c.brain = null;
    c.owner = 'mission';
    c.persistent = true;
    c.heading = o.heading ?? 0;
    if (o.gun) { c.inventory.give(o.gun, 200); c.inventory.current = o.gun; }
    if (o.speed) { c.moveX = Math.sin(o.toward ?? c.heading); c.moveZ = Math.cos(o.toward ?? c.heading); c.moveSpeed = o.speed; }
    if (o.pretend) c.pretend = { threat: null, target: null, group: 0, ...o.pretend };
    k.made.push(c);
    return c;
  };
  k.clear = () => {
    for (const c of [...sim.characters]) if (!c.isPlayer) sim.removeCharacter(c);
    for (const v of [...sim.vehicles]) if (Math.hypot(v.pos.x - k.home.x, v.pos.z - k.home.z) < 25) sim.removeVehicle(v);
    k.made.length = 0;
    for (let i = 0; i < 50; i++) R.crowd.sync(sim.characters, 0, 0, 1, sim.player.id);
  };
  window.__kit = k;
};

export default async function (t) {
  await t.boot();
  await t.newGame();
  await t.game((g, tier) => {
    g.godMode(true);
    g.setClockRate(0);
    g.setTime(15);
    g.sim.ambient = false;
    if (tier) g.game.renderer.setQuality?.(tier);
    for (const c of [...g.sim.characters]) if (!c.isPlayer) g.sim.removeCharacter(c);
    for (const v of [...g.sim.vehicles]) if (Math.hypot(v.pos.x - g.sim.player.pos.x, v.pos.z - g.sim.player.pos.z) < 25) g.sim.removeVehicle(v);
  }, process.env.TIER ?? null);
  await t.wait(3500);
  await t.page.evaluate(kit);
  await t.wait(200);
  const only = process.env.STRIPS?.split(',');
  for (const [name, s] of Object.entries(SCENES)) {
    if (only && !only.includes(name)) continue;
    const src = Object.fromEntries(Object.entries(s).map(([key, v]) => [key, typeof v === 'function' ? { fn: v.toString() } : v]));
    // (What has to load first: a voice clip, which then plays as the scene does.)
    if (s.before) await t.page.evaluate(`(${s.before})(window.__kit)`);
    if (s.before) await t.wait(250);
    const data = await t.page.evaluate((src) => {
      const s = Object.fromEntries(Object.entries(src).map(([key, v]) => [key, v && v.fn ? new Function(`return (${v.fn})`)() : v]));
      const k = window.__kit;
      const p = k.sim.player;
      k.home = { ...k.start };
      k.g.setTime(s.time ?? 15);
      k.clear();
      k.track = null;
      p.pos.x = k.home.x;
      p.pos.z = k.home.z;
      p.heading = 0;
      p.state = 'normal';
      p.inventory.current = 'fists';
      k.R.crowd.hiddenId = s.player ? -1 : p.id;
      if (!s.player) p.pos.x += 30;
      k.eye = s.eye ?? [2.6, 1.5, 2.6];
      k.at = s.at ?? [0, 0.95, 0];
      k.fov = s.fov ?? 40;
      k.playerCamera = !!s.playerCamera;
      s.setup?.(k);
      const [w, h] = s.size ?? [300, 450];
      const n = s.frames ?? 8;
      const cols = Math.min(n, s.cols ?? 8);
      const out = document.createElement('canvas');
      out.width = cols * w;
      out.height = Math.ceil(n / cols) * h;
      const ctx = out.getContext('2d');
      const canvas = k.R.renderer.domElement;
      const every = s.every ?? 6;
      let i = 0;
      for (let f = -(s.warm ?? 40); f < n * every; f++) {
        k.step(s.input?.(f, k) ?? {});
        s.each?.(f, k);
        if (f < 0 || f % every) continue;
        // The middle of the picture, as much of it as fills a cell from top to bottom.
        const sh = canvas.height;
        const sw = Math.min(canvas.width, (sh * w) / h);
        ctx.drawImage(canvas, (canvas.width - sw) / 2, 0, sw, sh, (i % cols) * w, Math.floor(i / cols) * h, w, h);
        ctx.fillStyle = '#fff';
        ctx.font = '12px sans-serif';
        ctx.fillText(`${(f / 60).toFixed(2)}s`, (i % cols) * w + 4, Math.floor(i / cols) * h + 14);
        i++;
      }
      return { url: out.toDataURL('image/jpeg', 0.88), log: k.log, who: [...(k.R.crowd.avatars.states ?? [])].filter(([c]) => k.made.includes(c)).map(([, s]) => s.person?.name) };
    }, src).catch((e) => ({ failed: String(e).slice(0, 400) }));
    if (data.failed) {
      // (The scenes after it all the same.)
      console.log(name, 'FAILED', data.failed);
      process.exitCode = 1;
      continue;
    }
    writeFileSync(`${t.out}/${name}.jpg`, Buffer.from(data.url.split(',')[1], 'base64'));
    console.log(name, data.who.join(' '));
    if (data.log) console.log(name, JSON.stringify(data.log));
  }
}
