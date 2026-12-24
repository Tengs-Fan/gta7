// How the city answers the player, as strips: the game is held and stepped one 60 Hz frame at a time with a scripted
// player, and a picture is taken every so many seconds from his own camera and from a camera over the street.
//
//   node scripts/playtest.mjs --size 960x540 --script scripts/playtests/react.mjs --out /tmp/react
//   REACT_PARTS=fight,chase,arrest,people,crowds,bus,push,depot,views,witness,gather,doors (default: fight)
//   REACT_VIEWS=docks@12,promenade@4 (views: which of streetViews.mjs, at what hour; default: all at noon)

import { standOf, VIEWS } from './streetViews.mjs';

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
  /** `drawn`: the last frames are, unless nobody looks. */
  st.step = (n, over, drawn = true) => {
    for (let i = 0; i < n; i++) {
      const o = over ? over(i) : {};
      if (o.yaw !== undefined) cc.yaw = o.yaw;
      const yaw = o.yaw ?? cc.yaw;
      const p = g.sim.playerPos();
      const aim = { cameraYaw: yaw, aimOrigin: { x: p.x - Math.sin(yaw) * 3.5, y: p.y + 2.1, z: p.z - Math.cos(yaw) * 3.5 }, aimDir: { x: Math.sin(yaw), y: -0.04, z: Math.cos(yaw) } };
      g.sim.update(1 / 60, { ...st.inp, ...aim, ...(o.input ?? {}) });
      if (drawn && i >= n - 12) game.renderer.render(1 / 60, g.sim.player.aimZoom);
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
  /** Away at REACT_LEVEL stars for 15 s, then he stops dead and gives up: the arrest, a picture a second, arrests on. */
  async arrest(t) {
    const level = Number(process.env.REACT_LEVEL ?? 3);
    await t.game(async (g, level) => {
      const { fleeBot, startLane } = await import('/tests/unit/r2_police_helpers.ts');
      const { placeInCar } = await import('/tests/unit/helpers.ts');
      const sim = g.sim;
      g.setTime(12);
      g.setClockRate(0);
      window.__react.frozen = true;
      const lane = startLane(sim, 4);
      const car = sim.spawnVehicle('sports', lane.sx + lane.dx * 10, lane.sz + lane.dz * 10, lane.heading);
      placeInCar(sim, car);
      sim.populate();
      const bot = fleeBot(sim, car, 60 / 3.6);
      window.__car = car;
      g.setWanted(level);
      for (let k = 0; k < 15; k++) {
        window.__react.step(60, () => ({ yaw: car.heading, input: bot(1 / 60) }));
        if (sim.wanted.level < level) g.setWanted(level);
        sim.player.health = 100;
      }
    }, level);
    for (let k = 0; k < 14; k++) {
      const m = await t.game((g) => {
        const car = window.__car;
        const h = car.heading;
        window.__react.cam = { x: car.pos.x - Math.sin(h) * 11 + Math.cos(h) * 7, y: car.pos.y + 7.5, z: car.pos.z - Math.cos(h) * 11 - Math.sin(h) * 7, tx: car.pos.x, ty: car.pos.y + 0.6, tz: car.pos.z };
        window.__react.step(60, () => ({ yaw: h, input: { handbrake: true, throttle: 0, brake: car.forwardSpeed > 0.5 ? 1 : 0 } }));
        return `${g.sim.wanted.level} stars, car ${car.speed.toFixed(1)} m/s, ${g.sim.deathKind ?? 'free'}, officers out ${g.sim.characters.filter((c) => c.isLaw && !c.removed && c.state === 'normal' && Math.hypot(c.pos.x - car.pos.x, c.pos.z - car.pos.z) < 25).length}`;
      });
      t.note(`arrest ${k}: ${m}`);
      await t.shot(`arrest-${String(k).padStart(2, '0')}`);
    }
    await t.game(() => {
      window.__react.cam = null;
    });
  },
  /** On the pavement: he stands in people's way, a man drops dead, a car burns out, then shots. */
  async people(t) {
    await t.game((g) => {
      const sim = g.sim;
      g.setTime(12);
      g.setClockRate(0);
      g.godMode(true);
      sim.missions.noBust = true;
      window.__react.frozen = true;
      g.game.hud.root.style.visibility = 'hidden';
      g.teleport(-44.8, -278.2);
      sim.populate();
      window.__watch = (x, z, from, up) => {
        const p = sim.player.pos;
        const d = Math.hypot(x - p.x, z - p.z) || 1;
        window.__react.cam = { x: x - ((x - p.x) / d) * from, y: up, z: z - ((z - p.z) / d) * from, tx: x, ty: 1, tz: z };
      };
      // Into the middle of the walking line nearest him.
      const w = sim.world.walk;
      const e = [...w.walkEdges].map(([a, b]) => [w.nodes[a], w.nodes[b]]).filter(([a, b]) => Math.hypot(a.x - b.x, a.z - b.z) > 40).sort((p, q) => Math.hypot((p[0].x + p[1].x) / 2 + 44.8, (p[0].z + p[1].z) / 2 + 278.2) - Math.hypot((q[0].x + q[1].x) / 2 + 44.8, (q[0].z + q[1].z) / 2 + 278.2))[0];
      g.teleport((e[0].x + e[1].x) / 2, (e[0].z + e[1].z) / 2);
      window.__yaw = Math.atan2(e[1].x - e[0].x, e[1].z - e[0].z);
      window.__react.step(60 * 3, () => ({ yaw: window.__yaw }));
    });
    const go = async (name, n, secs, each) => {
      for (let k = 0; k < n; k++) {
        const m = await t.game(each, { k, secs });
        t.note(`${name} ${k}: ${m}`);
        await t.shot(`${name}-${String(k).padStart(2, '0')}`);
      }
    };
    await go('stand', 8, 1.5, (g, { secs }) => {
      const p = g.sim.player.pos;
      const y = window.__yaw;
      window.__react.cam = { x: p.x - Math.sin(y) * 7 + Math.cos(y) * 2.5, y: 3.4, z: p.z - Math.cos(y) * 7 - Math.sin(y) * 2.5, tx: p.x + Math.sin(y) * 2, ty: 1, tz: p.z + Math.cos(y) * 2 };
      window.__react.step(60 * secs, () => ({ yaw: y }));
      return g.sim.characters.filter((c) => c.role === 'civilian' && Math.hypot(c.pos.x - p.x, c.pos.z - p.z) < 6).length + ' near him';
    });
    const acts = `(g, x, z) => { const n = {}; for (const c of g.sim.characters) if (!c.removed && c.alive && c.role === 'civilian' && c.onFoot && Math.hypot(c.pos.x - x, c.pos.z - z) < 40) { const k = c.act !== 'none' ? c.act : c.brain?.mode; n[k] = (n[k] ?? 0) + 1; } return JSON.stringify(n); }`;
    await t.page.evaluate(`window.__acts = ${acts}`);
    for (const what of ['body', 'wreck', 'shots']) {
      await t.game((g, what) => {
        const sim = g.sim;
        const p = sim.player.pos;
        const y = window.__yaw;
        if (what === 'body') {
          const v = sim.characters.filter((c) => c.role === 'civilian' && c.state === 'normal' && c.brain?.mode === 'wander').sort((a, b) => Math.hypot(a.pos.x - p.x, a.pos.z - p.z) - Math.hypot(b.pos.x - p.x, b.pos.z - p.z))[0];
          window.__at = { x: v.pos.x, z: v.pos.z };
          sim.combat.damageCharacter(v, 999, null, 'fall', 0, 0, 1);
        } else if (what === 'wreck') {
          const l = sim.roads.nearestLane(p.x + Math.sin(y) * 14, p.z + Math.cos(y) * 14);
          const x = l.lane.sx + l.lane.dx * l.s;
          const z = l.lane.sz + l.lane.dz * l.s;
          const car = sim.spawnVehicle('sedan', x, z, l.lane.heading);
          car.health = 0;
          car.destroyed = true;
          car.wreckTime = 1;
          window.__at = { x, z };
        } else {
          window.__at = { x: p.x, z: p.z };
          g.give('pistol', 900);
        }
      }, what);
      await go(what, 10, what === 'shots' ? 0.8 : 3, (g, { k, secs }) => {
        const a = window.__at;
        const p = g.sim.player.pos;
        const y = window.__yaw;
        const shooting = g.sim.player.inventory.current === 'pistol';
        if (shooting) window.__react.cam = { x: p.x - Math.sin(y) * 16, y: 9, z: p.z - Math.cos(y) * 16, tx: p.x + Math.sin(y) * 6, ty: 0, tz: p.z + Math.cos(y) * 6 };
        else window.__watch(a.x, a.z, 12, 5);
        window.__react.step(60 * secs, (i) => ({ yaw: y, input: shooting && k < 4 ? { aim: true, fire: i < 4, firePressed: i === 0 } : {} }));
        return window.__acts(g, a.x, a.z);
      });
    }
    await t.game(() => {
      window.__react.cam = null;
    });
  },
  /** Where most people walk: a burning car, somebody lying there, shots; close enough to see what each of them does. */
  async crowds(t) {
    for (const what of ['wreck', 'body', 'shots']) {
      await t.game((g, what) => {
        const sim = g.sim;
        const R = window.__react;
        g.setTime(12);
        g.setClockRate(0);
        g.godMode(true);
        sim.missions.noBust = true;
        g.game.hud.root.style.visibility = 'hidden';
        R.frozen = true;
        R.cam = null;
        g.setWanted(0);
        const folk = () => sim.characters.filter((c) => c.role === 'civilian' && !c.removed && c.alive && c.onFoot && c.state === 'normal' && c.brain?.mode !== 'shop' && !c.brain?.indoors && !sim.world.places.containing(c.pos.x, c.pos.z) && !sim.world.isOnRoad(c.pos.x, c.pos.z));
        // (g.teleport would fill the streets afresh.)
        const put = (px, pz) => {
          const p = sim.player.pos;
          [p.x, p.z] = [px, pz];
          p.y = sim.world.groundHeight(px, pz);
        };
        // The busiest of a few streets, round somebody walking there.
        const walking = (c) => c.brain?.mode === 'wander';
        const busiest = () => {
          const all = folk();
          let [most, best] = [-1, null];
          for (const c of all) {
            if (!walking(c) || Math.hypot(c.pos.x - sim.player.pos.x, c.pos.z - sim.player.pos.z) > 70) continue;
            const n = all.filter((o) => Math.hypot(o.pos.x - c.pos.x, o.pos.z - c.pos.z) < 14).length;
            if (n > most) [most, best] = [n, c];
          }
          return { most, best };
        };
        const spots = [[-44.8, -278.2], [60, -100], [-4, 171], [-89, 80], [90, 20]];
        const visit = ([sx, sz]) => {
          g.teleport(sx, sz);
          sim.populate();
          R.step(60 * 4, undefined, false);
          return busiest();
        };
        let where = spots[0];
        let most = -1;
        for (const q of spots) {
          const b = visit(q);
          if (b.most > most) [most, where] = [b.most, q];
        }
        const best = visit(where).best;
        const l = sim.roads.nearestLane(best.pos.x, best.pos.z);
        const x = l.lane.sx + l.lane.dx * l.s;
        const z = l.lane.sz + l.lane.dz * l.s;
        window.__what = what;
        window.__folk = folk;
        window.__heading = l.lane.heading;
        if (what === 'wreck') {
          put(x + l.lane.dx * 30, z + l.lane.dz * 30);
          const car = sim.spawnVehicle('sedan', x, z, l.lane.heading);
          car.health = 0;
          car.destroyed = true;
          car.wreckTime = 1;
          window.__at = { x, z };
        } else if (what === 'body') {
          window.__at = { x: best.pos.x, z: best.pos.z };
          sim.combat.damageCharacter(best, 999, null, 'fall', 0, 0, 1);
        } else {
          put(x, z);
          window.__at = { x, z };
          g.give('pistol', 900);
        }
      }, what);
      for (let k = 0; k < 8; k++) {
        const m = await t.game((g, k) => {
          const a = window.__at;
          const R = window.__react;
          const shots = window.__what === 'shots';
          // From across the trouble at those who react to it.
          const who = window.__folk().filter((c) => (c.act !== 'none' || shots) && Math.hypot(c.pos.x - a.x, c.pos.z - a.z) < 28);
          who.sort((c, d) => Math.hypot(c.pos.x - a.x, c.pos.z - a.z) - Math.hypot(d.pos.x - a.x, d.pos.z - a.z));
          const few = who.slice(0, 4);
          if (few.length && (k < 3 || !shots)) {
            const cx = few.reduce((n, c) => n + c.pos.x, 0) / few.length;
            const cz = few.reduce((n, c) => n + c.pos.z, 0) / few.length;
            // From the open road (no awning overhead), 5 m from them or a little more, clear of the fire.
            let best = null;
            for (const r of [5, 6, 7, 8, 10, 12]) {
              for (let q = 0; q < 16 && !best; q++) {
                const [x, z] = [cx + Math.sin((q * Math.PI) / 8) * r, cz + Math.cos((q * Math.PI) / 8) * r];
                const clear = window.__what !== 'wreck' || Math.hypot(x - a.x, z - a.z) > 5;
                if (clear && g.sim.world.isOnRoad(x, z) && g.sim.world.lineOfSight(x, 2.2, z, cx, 1.2, cz)) best = { x, z };
              }
            }
            if (best && (!R.cam || k % 2 === 0)) R.cam = { x: best.x, y: 2.2, z: best.z, tx: cx, ty: 1.1, tz: cz };
          } else if (!R.cam) R.cam = { x: a.x + 8, y: 5, z: a.z + 8, tx: a.x, ty: 0.5, tz: a.z };
          const yaw = R.cam ? Math.atan2(R.cam.tx - a.x, R.cam.tz - a.z) : 0;
          R.step(60 * (shots ? 0.8 : 2.5), (i) => ({ yaw, input: shots && k > 0 && k < 4 ? { aim: true, fire: i < 4, firePressed: i === 0 } : {} }));
          const n = {};
          for (const c of window.__folk()) if (Math.hypot(c.pos.x - a.x, c.pos.z - a.z) < 30) { const q = c.act !== 'none' ? c.act : c.brain?.mode; n[q] = (n[q] ?? 0) + 1; }
          return JSON.stringify(n);
        }, k);
        t.note(`${what} ${k}: ${m}`);
        await t.shot(`c${what}-${String(k).padStart(2, '0')}`);
      }
    }
    await t.game(() => {
      window.__react.cam = null;
    });
  },
  /** By a bus stop until a bus has called there: it draws in, stands with its door open, goes. */
  async bus(t) {
    await t.game((g) => {
      const sim = g.sim;
      const R = window.__react;
      g.setTime(12);
      g.setClockRate(0);
      sim.missions.noBust = true;
      g.godMode(true);
      g.game.hud.root.style.visibility = 'hidden';
      R.frozen = true;
      g.setWanted(0);
      for (const v of [...sim.vehicles]) if (v.owner === 'police' && !v.occupants().includes(sim.player)) sim.removeVehicle(v);
      const i = sim.buses.stops.findIndex((p) => p.s > 40 && p.lane.length - p.s > 20);
      const p = (window.__stop = sim.buses.stops[i]);
      const [fx, fz] = [Math.sin(p.rot), Math.cos(p.rot)];
      g.teleport(p.x - fx * 3 + p.lane.dx * 9, p.z - fz * 3 + p.lane.dz * 9);
      sim.populate();
      R.cam = { x: p.x - fx * 3.4 + p.lane.dx * 8, y: 2.6, z: p.z - fz * 3.4 + p.lane.dz * 8, tx: p.x + fx * 1.5 - p.lane.dx * 5, ty: 1.2, tz: p.z + fz * 1.5 - p.lane.dz * 5 };
      // He looks down the street, away from where it comes from.
      const yaw = p.lane.heading;
      window.__comes = () => sim.vehicles.some((v) => sim.buses.calls.has(v) && Math.hypot(v.pos.x - p.x, v.pos.z - p.z) < 30);
      for (let k = 0; k < 200 && !window.__comes(); k++) R.step(60, () => ({ yaw }), false);
    });
    for (let k = 0; k < 12; k++) {
      const m = await t.game((g) => {
        window.__react.step(80, () => ({ yaw: window.__stop.lane.heading }));
        const v = g.sim.vehicles.filter((v) => v.kind === 'bus').sort((a, b) => Math.hypot(a.pos.x - window.__stop.x, a.pos.z - window.__stop.z) - Math.hypot(b.pos.x - window.__stop.x, b.pos.z - window.__stop.z))[0];
        return v ? `${v.speed.toFixed(1)} m/s, atStop ${v.atStop}, boarding ${g.sim.peds.life.boarding(v)}` : 'no bus';
      });
      t.note(`bus ${k}: ${m}`);
      await t.shot(`bus-${String(k).padStart(2, '0')}`);
    }
    await t.game(() => {
      window.__react.cam = null;
    });
  },
  /** A sedan pushed along at 60 km/h: three drivers of different tempers. */
  async push(t) {
    for (let d = 0; d < 3; d++) {
      await t.game((g, d) => {
        const sim = g.sim;
        const R = window.__react;
        g.setTime(12);
        g.setClockRate(0);
        sim.missions.noBust = true;
        g.godMode(true);
        g.game.hud.root.style.visibility = 'hidden';
        R.frozen = true;
        const lane = sim.roads.gridLanes.filter((l) => l.line.avenue && l.length > 80)[4 + d];
        g.teleport(lane.sx, lane.sz);
        for (const v of [...sim.vehicles]) if (v.owner === 'traffic' && Math.hypot(v.pos.x - lane.sx, v.pos.z - lane.sz) < 130) sim.removeVehicle(v);
        const at = (s) => [lane.sx + lane.dx * s, lane.sz + lane.dz * s];
        const car = (window.__car = sim.spawnVehicle('muscle', ...at(6), lane.heading));
        sim.seat(sim.player, car, 0);
        const v = (window.__v = sim.spawnVehicle('sedan', ...at(6.8 + car.halfL * 2), lane.heading));
        for (let i = 0; i < d * 3; i++) sim.removeCharacter(sim.spawnCharacter('civilian', 0, 0));
        sim.addDriver(v, 'civilian', 'traffic').owner = 'traffic';
        v.owner = 'traffic';
        for (const o of [car, v]) [o.vel.x, o.vel.z] = [lane.dx * 16, lane.dz * 16];
      }, d);
      for (let k = 0; k < 6; k++) {
        const m = await t.game((g) => {
          const { __car: car, __v: v, __react: R } = window;
          R.cam = { x: car.pos.x - Math.sin(car.heading) * 9 + Math.cos(car.heading) * 4, y: 6, z: car.pos.z - Math.cos(car.heading) * 9 - Math.sin(car.heading) * 4, tx: v.pos.x, ty: 0.5, tz: v.pos.z };
          R.step(42, () => {
            const off = Math.atan2(v.pos.x - car.pos.x, v.pos.z - car.pos.z) - car.heading;
            const e = Math.atan2(Math.sin(off), Math.cos(off));
            return { yaw: car.heading, input: { throttle: car.speed < 17 ? 1 : 0.25, steer: Math.abs(e) < 0.6 ? Math.max(-1, Math.min(1, -e * 3)) : 0 } };
          });
          return `${v.ai?.manoeuvre?.kind ?? (v.driver && g.sim.panic.frightened(v.driver) ? 'runs' : v.driver ? '-' : 'got out')}, he ${v.speed.toFixed(0)} m/s, me ${car.speed.toFixed(0)}`;
        });
        t.note(`push ${d} ${k}: ${m}`);
        await t.shot(`push${d}-${String(k).padStart(2, '0')}`);
      }
      await t.game((g) => {
        g.sim.removeVehicle(window.__v);
        window.__react.cam = null;
      });
    }
  },
  /** Three times: a shot is fired, somebody who saw it gets himself away and rings for the police. From beside him and from above. */
  async witness(t) {
    for (const [n, [x, z]] of [[-44.8, -278.2], [88, -218], [-14, 218]].entries()) {
      await t.game((g, { x, z }) => {
        const { sim } = g;
        const R = window.__react;
        g.setTime(12);
        g.setClockRate(0);
        g.godMode(true);
        sim.missions.noBust = true;
        g.game.hud.root.style.visibility = 'hidden';
        R.frozen = true;
        R.cam = null;
        g.setWanted(0);
        sim.witnesses.reset();
        sim.witnesses.log.length = 0;
        g.teleport(x, z);
        sim.populate();
        R.step(60 * 3);
        const p = sim.player;
        sim.events.emit('weaponFired', { shooter: p, weapon: 'pistol', x: p.pos.x, y: 1.4, z: p.pos.z, dx: 0, dy: 0, dz: 1, pellets: 1 });
        sim.witnesses.witnessed('gunfire', p.pos.x, p.pos.z, sim.players[0]);
      }, { x, z });
      for (let k = 0; k < 6; k++) {
        const m = await t.game((g, k) => {
          const { sim } = g;
          const call = sim.witnesses.log[0];
          if (!call) return 'nobody saw it';
          const c = call.caller;
          const p = sim.player.pos;
          window.__react.step(k === 0 ? 20 : 75);
          // Behind the player on the line to him, over the player's shoulder; every other one from the side near him.
          const d = Math.hypot(c.pos.x - p.x, c.pos.z - p.z) || 1;
          const [fx, fz] = [(c.pos.x - p.x) / d, (c.pos.z - p.z) / d];
          window.__react.cam = k % 2 === 0 ? { x: p.x - fx * 4 + fz * 1.5, y: 4, z: p.z - fz * 4 - fx * 1.5, tx: c.pos.x, ty: 1, tz: c.pos.z } : { x: c.pos.x - fx * 4 + fz * 3, y: 2.2, z: c.pos.z - fz * 4 - fx * 3, tx: c.pos.x, ty: 1.1, tz: c.pos.z };
          window.__react.step(1);
          return `${d.toFixed(0)} m off, ${c.brain?.mode}, phone ${c.phoneTimer.toFixed(1)}, ${call.state}`;
        }, k);
        t.note(`witness ${n}-${k}: ${m}`);
        await t.shot(`witness${n}-${k}`);
      }
    }
    await t.game(() => {
      window.__react.cam = null;
    });
  },
  /** A burnt-out car by the kerb of a shopping street, from across the road, every seven seconds: who comes to look and goes again. */
  async gather(t) {
    await t.game((g) => {
      const { sim } = g;
      const R = window.__react;
      g.setTime(12);
      g.setClockRate(0);
      g.godMode(true);
      sim.missions.noBust = true;
      g.game.hud.root.style.visibility = 'hidden';
      R.frozen = true;
      g.setWanted(0);
      const l = sim.roads.nearestLane(14, -218);
      const [x, z] = [l.lane.sx + l.lane.dx * l.s, l.lane.sz + l.lane.dz * l.s];
      // (Up the street in the open, his camera clear of the walls behind him: a wreck out of his sight is cleared away.)
      g.teleport(x - 24 * l.lane.dx, z - 24 * l.lane.dz);
      sim.populate();
      R.step(60 * 6, undefined, false);
      const car = sim.spawnVehicle('sedan', x, z, l.lane.heading + 0.3);
      car.health = 0;
      car.destroyed = true;
      car.wreckTime = 1;
      window.__look = Math.atan2(x - sim.player.pos.x, z - sim.player.pos.z);
      window.__at = { x, z };
      window.__side = { x: l.lane.dz, z: -l.lane.dx };
    });
    for (let k = 0; k < 9; k++) {
      const m = await t.game((g) => {
        const { x, z } = window.__at;
        const s = window.__side;
        window.__react.cam = { x: x + s.x * 3 + s.z * 21, y: 8, z: z + s.z * 3 - s.x * 21, tx: x, ty: 0.5, tz: z };
        window.__react.step(60 * 7, () => ({ yaw: window.__look }));
        const n = {};
        for (const c of g.sim.characters) if (!c.removed && c.alive && c.act !== 'none' && Math.hypot(c.pos.x - x, c.pos.z - z) < 26) n[c.act] = (n[c.act] ?? 0) + 1;
        return Object.entries(n).map(([a, k]) => `${a} ${k}`).join(', ');
      });
      t.note(`gather ${k}: ${m}`);
      await t.shot(`gather-${k}`);
    }
    await t.game(() => {
      window.__react.cam = null;
    });
  },
  /** Somebody coming out of a shop, then somebody going in: eight pictures each, a third of a second apart, from the kerb. */
  async doors(t) {
    await t.game((g) => {
      const { sim } = g;
      g.setTime(12);
      g.setClockRate(0);
      g.godMode(true);
      sim.missions.noBust = true;
      g.game.hud.root.style.visibility = 'hidden';
      window.__react.frozen = true;
      g.teleport(88, -211);
      sim.populate();
    });
    for (const [name, phase] of [['out', 14], ['in', 13]]) {
      const found = await t.game((g, phase) => {
        const { sim } = g;
        const p = sim.player.pos;
        for (let i = 0; i < 60 * 120; i++) {
          window.__react.step(1, () => ({ yaw: Math.PI / 2 }), false);
          const c = sim.characters.find((o) => o.doorway && !o.removed && o.brain?.phase === phase && Math.hypot(o.pos.x - p.x, o.pos.z - p.z) < 60);
          if (!c) continue;
          const b = c.brain;
          // The way out of the door: from the place he makes for, or against the way he goes in.
          const h = phase === 14 ? c.heading : b.spotYaw + Math.PI;
          const [nx, nz] = [Math.sin(h), Math.cos(h)];
          window.__react.cam = { x: b.spotX + nx * 4.5 + nz * 3, y: 1.8, z: b.spotZ + nz * 4.5 - nx * 3, tx: b.spotX - nx * 0.7, ty: 1.1, tz: b.spotZ - nz * 0.7 };
          return true;
        }
        return false;
      }, phase);
      t.note(`doors ${name}: ${found}`);
      for (let k = 0; found && k < 8; k++) {
        await t.game(() => window.__react.step(20, () => ({ yaw: Math.PI / 2 })));
        await t.shot(`door-${name}-${k}`);
      }
    }
    await t.game(() => {
      window.__react.cam = null;
    });
  },
  /** The eight fixed views of the pavements, twenty seconds after he got there, from his own height. */
  async views(t) {
    const list = (process.env.REACT_VIEWS ?? VIEWS.map((v) => `${v.name}@12`).join(',')).split(',').map((w) => w.split('@'));
    await t.page.evaluate(`window.__standOf = ${standOf.toString()}`);
    for (const [name, hour] of list) {
      const n = await t.game((g, { view, hour }) => {
        const { sim } = g;
        const R = window.__react;
        g.setTime(hour);
        g.setClockRate(0);
        g.godMode(true);
        sim.missions.noBust = true;
        g.game.hud.root.style.visibility = 'hidden';
        R.frozen = true;
        const at = window.__standOf(sim.world.walk, view);
        g.teleport(at.x, at.z);
        R.step(1, () => ({ yaw: at.yaw }), false);
        sim.populate();
        const [fx, fz] = [Math.sin(at.yaw), Math.cos(at.yaw)];
        R.cam = { x: at.x - fx * 3.5, y: 2.1, z: at.z - fz * 3.5, tx: at.x + fx * 20, ty: 1.5, tz: at.z + fz * 20 };
        R.step(60 * 20, () => ({ yaw: at.yaw }));
        // (Drawn long enough that everybody has faded in, crowd.ts PED_FADE_IN.)
        for (let k = 0; k < 5; k++) R.step(12, () => ({ yaw: at.yaw }));
        return sim.characters.filter((c) => c.owner === 'ped' && !c.removed && Math.hypot(c.pos.x - at.x, c.pos.z - at.z) < 90 && (c.pos.x - at.x) * fx + (c.pos.z - at.z) * fz > 0).length;
      }, { view: VIEWS.find((v) => v.name === name), hour: Number(hour) });
      t.note(`${name} at ${hour}: ${n} people ahead within 90 m`);
      await t.shot(`view-${name}-${hour}`);
    }
    await t.game(() => {
      window.__react.cam = null;
    });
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
  // One frame of the game's own first: its input is what a held frame is stepped with.
  await t.page.waitForFunction(() => window.__react.inp !== null);
  for (const p of PARTS) await SCENES[p](t);
}
