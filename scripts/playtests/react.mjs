// How the city answers the player, as strips: the game is held and stepped one 60 Hz frame at a time with a scripted
// player, and a picture is taken every so many seconds from his own camera and from a camera over the street.
//
//   node scripts/playtest.mjs --size 960x540 --script scripts/playtests/react.mjs --out /tmp/react
//   REACT_PARTS=fight,aim,chase,walkers,crowd (default: all)

const PARTS = (process.env.REACT_PARTS ?? 'fight').split(',');

/** Runs in the page: the held game, stepped by window.__react.step(frames, input). */
function install(g) {
  const game = g.game;
  const st = (window.__react = { frozen: false, inp: null, cam: null });
  const cc = game.renderer.cameraCtl;
  const step = game.step;
  game.step = function (dt, fi) {
    if (!st.frozen) {
      st.inp = fi.player;
      return step.call(this, dt, fi);
    }
    game.renderer.render(0, 0);
  };
  const update = cc.update;
  cc.update = function (...a) {
    const r = update.apply(this, a);
    if (st.cam) {
      const c = this.camera;
      c.position.set(st.cam.x, st.cam.y, st.cam.z);
      c.lookAt(st.cam.tx, st.cam.ty, st.cam.tz);
      c.updateMatrixWorld(true);
    }
    return r;
  };
  st.step = (n, over) => {
    for (let i = 0; i < n; i++) {
      const o = over ? over(i) : {};
      if (o.yaw !== undefined) cc.yaw = o.yaw;
      const yaw = o.yaw ?? cc.yaw;
      const p = g.sim.playerPos();
      const aim = { cameraYaw: yaw, aimOrigin: { x: p.x - Math.sin(yaw) * 3.5, y: p.y + 2.1, z: p.z - Math.cos(yaw) * 3.5 }, aimDir: { x: Math.sin(yaw), y: -0.04, z: Math.cos(yaw) } };
      g.sim.update(1 / 60, { ...st.inp, ...aim, ...(o.input ?? {}) });
      if (i >= n - 12) game.renderer.render(1 / 60, g.sim.player.aimZoom);
    }
  };
}

const SCENES = {
  /** Five stars at the opening kerb, the player firing: what the traffic does, from his camera and from above. */
  async fight(t) {
    await t.game((g) => {
      g.setTime(12);
      g.setClockRate(0);
      g.godMode(true);
      g.sim.missions.noBust = true;
      g.teleport(-44.8, -278.2);
      window.__react.frozen = true;
      g.game.hud.root.style.visibility = 'hidden';
      // Until there is traffic beside him.
      const near = () => g.sim.vehicles.filter((v) => !v.removed && v.owner === 'traffic' && v.driver && Math.hypot(v.pos.x - g.sim.player.pos.x, v.pos.z - g.sim.player.pos.z) < 30).length;
      window.__react.step(60 * 6);
      for (let i = 0; i < 90 && near() < 4; i++) window.__react.step(60);
      g.give('rifle', 9000);
      g.setWanted(5);
      const l = g.sim.roads.nearestLane(-44.8, -278.2).lane;
      window.__lane = l;
    });
    for (let k = 0; k < 16; k++) {
      await t.game((g, k) => {
        const l = window.__lane;
        const s = window.__react;
        s.step(60, (i) => {
          let foe = null;
          let bd = 50;
          const p = g.sim.player.pos;
          for (const c of g.sim.characters) {
            const d = Math.hypot(c.pos.x - p.x, c.pos.z - p.z);
            if (c.isLaw && c.alive && !c.removed && d < bd) {
              bd = d;
              foe = c;
            }
          }
          const yaw = foe ? Math.atan2(foe.pos.x - p.x, foe.pos.z - p.z) : l.heading + (k % 4 > 1 ? Math.PI : 0);
          return { yaw, input: { aim: true, fire: i < 30, firePressed: i % 8 === 0 && i < 30 } };
        });
      }, k);
      await t.shot(`fight-own-${String(k).padStart(2, '0')}`);
      await t.game((g) => {
        const l = window.__lane;
        const p = g.sim.player.pos;
        const over = { x: l.dz * 9, z: -l.dx * 9 };
        window.__react.cam = { x: p.x - l.dx * 30 + over.x, y: 17, z: p.z - l.dz * 30 + over.z, tx: p.x + over.x * 0.7, ty: 0, tz: p.z + over.z * 0.7 };
        g.game.renderer.render(1e-4, 0);
        return [...g.sim.panic.scares.values()].map((s) => `${s.car.kind} ${s.move}`).join(', ');
      }).then((m) => t.note(`${k}: ${m}`));
      await t.shot(`fight-top-${String(k).padStart(2, '0')}`);
      await t.game(() => {
        window.__react.cam = null;
      });
    }
  },

  /** Away from the police at REACT_LEVEL stars (default 3) for 45 s: his own picture every 1.5 s, god mode on. */
  async chase(t) {
    const level = Number(process.env.REACT_LEVEL ?? 3);
    await t.game(async (g, level) => {
      const { fleeBot, startLane } = await import('/tests/unit/r2_police_helpers.ts');
      const { placeInCar } = await import('/tests/unit/helpers.ts');
      const sim = g.sim;
      g.setTime(12);
      g.setClockRate(0);
      g.godMode(true);
      sim.missions.noBust = true;
      window.__react.frozen = true;
      const lane = startLane(sim, 4);
      const car = sim.spawnVehicle('sports', lane.sx + lane.dx * 10, lane.sz + lane.dz * 10, lane.heading);
      placeInCar(sim, car);
      sim.populate();
      car.vel.x = lane.dx * 14;
      car.vel.z = lane.dz * 14;
      window.__bot = fleeBot(sim, car, 75 / 3.6);
      window.__car = car;
      g.setWanted(level);
    }, level);
    for (let k = 0; k < 30; k++) {
      const m = await t.game((g) => {
        const car = window.__car;
        window.__react.step(90, () => ({ yaw: car.heading, input: window.__bot(1 / 60) }));
        const near = g.sim.vehicles.filter((v) => !v.removed && v.owner === 'police' && v.driver && Math.hypot(v.pos.x - car.pos.x, v.pos.z - car.pos.z) < 80);
        return `${g.sim.wanted.level} stars, ${car.speed.toFixed(0)} m/s: ${near.map((v) => `${g.sim.police.tactics.roleOf(v)} ${Math.hypot(v.pos.x - car.pos.x, v.pos.z - car.pos.z).toFixed(0)} m`).join(', ') || 'nobody'}`;
      });
      t.note(`chase ${k}: ${m}`);
      await t.shot(`chase-${String(k).padStart(2, '0')}`);
    }
  },
  /** The fire truck in its passage: from the pavement across the street, from beside it, and from above. */
  async depot(t) {
    await t.game((g) => {
      g.setTime(12);
      g.setClockRate(0);
      // Put there while he is about but does not see the place: up the street first.
      window.__react.frozen = true;
      g.teleport(-120, 11);
      window.__react.step(60 * 4, () => ({ yaw: Math.PI / 2 }));
      g.teleport(-226, 11);
      window.__react.step(60 * 3, () => ({ yaw: Math.PI * 0.6 }));
    });
    for (const [name, c] of [['across', { x: -226, y: 1.9, z: 11, tx: -233, ty: 1.4, tz: -14 }], ['pavement', { x: -226.5, y: 1.8, z: -9.5, tx: -233.5, ty: 1.4, tz: -14 }], ['above', { x: -222, y: 14, z: 4, tx: -233, ty: 0, tz: -14 }]]) {
      await t.game((g, c) => {
        window.__react.cam = c;
        window.__react.step(20);
      }, c);
      await t.shot(`depot-${name}`);
    }
    await t.game(() => {
      window.__react.cam = null;
    });
  },
};

export default async function (t) {
  await t.boot();
  await t.newGame();
  await t.page.evaluate(`(${install.toString()})(window.__gta7)`);
  for (const p of PARTS) await SCENES[p](t);
}
