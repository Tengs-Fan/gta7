// Gunfights on foot from where a player sees them: every gun fired from the hip and aimed, at a brick wall, at a shop
// window, at a parked car, at the ground and at a person, by day and at night; a reload and a switch for each; the bat and the knife swung
// at a man; a grenade and a molotov thrown; and a firefight with the police. Meant for --video: every segment's start
// is noted in report.json (`seg <name> <ms>`, page time since navigation), which scripts/playtests/gunfight-cut.sh
// cuts into one clip per weapon.
//
//   node scripts/playtest.mjs --video --script scripts/playtests/gunfight.mjs --out /tmp/gunfight
//   GF_PARTS=day,night,melee,throws,police,measure GF_GUNS=pistol,smg ...
//
// `stills` freezes the game on the frame of a shot (the game's step is held; the script steps the sim and the renderer
// one 60 Hz frame at a time) and shoots that frame, the next, the fifth and the twenty-fifth for every gun, by day and
// at night: a 25 fps screencast can miss a flash that lasts one or two frames.
//
// The stage is found the same way every run (the nearest brick building to the start with a free street in front of
// its face), so two builds' clips compare shot for shot.

const PARTS = (process.env.GF_PARTS ?? 'day,night,melee,throws,police,stills,measure').split(',');
const GUNS = (process.env.GF_GUNS ?? 'pistol,smg,shotgun,rifle,sniper,rocket').split(',');
const TIERS = (process.env.GF_TIERS ?? 'high,medium,low').split(',');
/** How long the trigger is held for a burst (automatics), and the gap between single shots (s) per gun. */
const BURST = { smg: 1.1, rifle: 1.1 };
const GAP = { pistol: 320, shotgun: 950, sniper: 1350, rocket: 1600, smg: 0, rifle: 0 };

/** Runs in the page: the stage, a brick wall's face with free street in front of it, and where everything stands. */
function findStage(g) {
  const sim = g.sim;
  const w = sim.world;
  const p = sim.player.pos;
  const blds = w.layout.buildings.filter((b) => b.style === 'brick' && b.height > 8);
  blds.sort((a, b) => Math.hypot((a.rect.minX + a.rect.maxX) / 2 - p.x, (a.rect.minZ + a.rect.maxZ) / 2 - p.z) - Math.hypot((b.rect.minX + b.rect.maxX) / 2 - p.x, (b.rect.minZ + b.rect.maxZ) / 2 - p.z));
  for (const b of blds.slice(0, 60)) {
    const r = b.rect;
    const cx = (r.minX + r.maxX) / 2;
    const cz = (r.minZ + r.maxZ) / 2;
    const faces = [
      { fx: r.maxX, fz: cz, nx: 1, nz: 0, len: r.maxZ - r.minZ },
      { fx: r.minX, fz: cz, nx: -1, nz: 0, len: r.maxZ - r.minZ },
      { fx: cx, fz: r.maxZ, nx: 0, nz: 1, len: r.maxX - r.minX },
      { fx: cx, fz: r.minZ, nx: 0, nz: -1, len: r.maxX - r.minX },
    ];
    for (const f of faces) {
      if (f.len < 14) continue;
      const tx = -f.nz;
      const tz = f.nx;
      const at = (n, t) => ({ x: f.fx + f.nx * n + tx * t, z: f.fz + f.nz * n + tz * t });
      const stand = at(10, 0);
      const car = at(5.5, 4.2);
      const ped = at(6, -3.6);
      const ok = w.isFree(stand.x, stand.z, 1.5) && w.isFree(car.x, car.z, 2.6) && w.isFree(ped.x, ped.z, 0.8) && w.isFree(at(4, 0).x, at(4, 0).z, 1.5) && w.waterDepth(stand.x, stand.z) <= 0;
      if (!ok) continue;
      const gy = w.groundHeight(stand.x, stand.z);
      if (Math.abs(w.groundHeight(car.x, car.z) - gy) > 0.3 || Math.abs(w.groundHeight(ped.x, ped.z) - gy) > 0.3) continue;
      if (!w.lineOfSight(stand.x, gy + 1.5, stand.z, f.fx + f.nx * 0.3, gy + 1.5, f.fz + f.nz * 0.3)) continue;
      return { stand, car, ped, wall: { x: f.fx, z: f.fz }, ground: at(4.5, -0.8), heading: Math.atan2(-f.nx, -f.nz), carHeading: Math.atan2(tx, tz), y: gy, id: b.id };
    }
  }
  return null;
}

/** Runs in the page: the player at the stand with the gun given, everyone else gone, the car and a man in place. */
function setStage(g, st, opts) {
  const sim = g.sim;
  if (sim.player.vehicle) sim.playerCtl.ejectPlayer(true);
  for (const c of [...sim.characters]) if (!c.isPlayer && (c.missionTag === 'gf' || !c.vehicle)) sim.removeCharacter(c);
  for (const v of [...sim.vehicles]) if (v.missionTag === 'gf' || Math.hypot(v.pos.x - st.stand.x, v.pos.z - st.stand.z) < 60) sim.removeVehicle(v);
  g.place(st.stand.x, st.stand.z, st.heading);
  const p = sim.player;
  p.vel.x = p.vel.z = 0;
  if (opts.car) {
    const v = sim.spawnVehicle('sedan', st.car.x, st.car.z, st.carHeading, 0x8b9aa6);
    v.persistent = true;
    v.missionTag = 'gf';
  }
  if (opts.ped) window.__ped = pedAt(g, st.ped, st.heading + Math.PI);
}

/** Runs in the page: a man standing at `at`, facing `heading`. */
function pedAt(g, at, heading) {
  const sim = g.sim;
  const c = sim.spawnCharacter('civilian', at.x, at.z, { skin: 0xe0ac69, shirt: 0x9a3b2b, pants: 0x2c3e50, hair: 0x3b2a1a, hat: 0, height: 1.0, build: 1.0 });
  c.heading = heading;
  c.owner = 'mission';
  c.persistent = true;
  c.missionTag = 'gf';
  return c.id;
}

/** Runs in the page: turns the camera to look at (x, y, z) from the player's eye. */
function lookAt(g, x, y, z) {
  const p = g.sim.player.pos;
  const dx = x - p.x;
  const dz = z - p.z;
  const yaw = Math.atan2(dx, dz);
  const pitch = Math.atan2(y - (p.y + 1.55), Math.hypot(dx, dz));
  g.setCamera(yaw, pitch);
}

export default async function (t) {
  const mark = async (name) => {
    const ms = await t.page.evaluate(() => performance.now());
    t.note(`seg ${name} ${Math.round(ms)}`);
  };
  const down = (button) => t.page.mouse.down({ button });
  const up = (button) => t.page.mouse.up({ button });
  const look = (to) => t.game(lookAt, to.x, to.y, to.z);
  await t.boot();
  await t.newGame();
  await t.page.mouse.move(800, 450);
  const st = await t.game((g, findSrc) => {
    g.godMode(true);
    g.setClockRate(0);
    g.setTime(11);
    g.forceWeather('clear');
    g.sim.ambient = false;
    g.game.hud.root.style.visibility = 'hidden';
    const find = new Function(`return (${findSrc})`)();
    return find(g);
  }, findStage.toString());
  if (!st) throw new Error('no stage found');
  // The tier is set, not left to the game (GF_TIER, High by default), and recorded with the shots.
  await t.game((g, tier) => g.game.applySettings({ ...g.game.settings, quality: tier }, false), process.env.GF_TIER ?? 'high');
  await t.wait(1500);
  await t.snap(`tier-${process.env.GF_TIER ?? 'high'}`);
  t.note(`stage ${JSON.stringify(st)}`);
  const stage = (opts = { car: true, ped: false }) => t.game((g, st, opts, src, pedSrc) => {
    window.pedAt = new Function(`return (${pedSrc})`)();
    new Function('pedAt', `return (${src})`)(window.pedAt)(g, st, opts);
  }, st, opts, setStage.toString(), pedAt.toString());
  const targets = {
    wall: { x: st.wall.x, y: st.y + 5.6, z: st.wall.z },
    glass: { x: st.wall.x + (st.stand.x - st.wall.x) * 0.02 + (st.stand.z - st.wall.z) * 0.12, y: st.y + 1.6, z: st.wall.z + (st.stand.z - st.wall.z) * 0.02 - (st.stand.x - st.wall.x) * 0.12 },
    car: { x: st.car.x, y: st.y + 0.75, z: st.car.z },
    ground: { x: st.ground.x, y: st.y, z: st.ground.z },
    ped: { x: st.ped.x, y: st.y + 1.2, z: st.ped.z },
  };
  await stage();
  await t.wait(2500);

  /** Fires `gun` at `to`: one burst for an automatic, three single shots otherwise. */
  const fire = async (gun, to, aimed) => {
    await look(to);
    if (aimed) {
      await down('right');
      await t.wait(450);
      await look(to);
    } else await t.wait(250);
    if (BURST[gun]) {
      await down('left');
      await t.wait(BURST[gun] * 1000);
      await up('left');
    } else {
      for (let i = 0; i < (gun === 'rocket' ? 1 : 3); i++) {
        await down('left');
        await t.wait(60);
        await up('left');
        await t.wait(GAP[gun]);
      }
    }
    await t.wait(700);
    if (aimed) await up('right');
    await t.wait(200);
  };

  const guns = async (when) => {
    for (const gun of GUNS) {
      await stage({ car: true, ped: false });
      await t.game((g) => g.give('fists', 1));
      await t.wait(400);
      await mark(`${when}-${gun}`);
      // The switch: from empty hands to the gun.
      await t.game((g, gun) => g.give(gun, 300), gun);
      await t.wait(700);
      const rocket = gun === 'rocket';
      await fire(gun, targets.wall, false);
      await t.shot(`${when}-${gun}-hip-wall`);
      await fire(gun, targets.wall, true);
      if (!rocket) {
        if (when === 'day') await fire(gun, targets.glass, true);
        await fire(gun, targets.car, true);
        await fire(gun, targets.ground, true);
        if (when === 'day') {
          await t.game((g, at, h, src) => {
            window.__ped = new Function(`return (${src})`)()(g, at, h);
          }, st.ped, st.heading + Math.PI, pedAt.toString());
          await t.wait(500);
          await fire(gun, targets.ped, true);
        }
      }
      // A reload with the gun up.
      await down('right');
      await t.wait(300);
      await t.press('KeyR');
      await t.wait(rocket ? 2600 : 2400);
      await up('right');
      await t.wait(400);
      await mark(`${when}-${gun}-end`);
    }
  };

  if (PARTS.includes('day')) await guns('day');

  if (PARTS.includes('melee')) {
    for (const id of ['bat', 'knife']) {
      await stage({ car: false, ped: false });
      await t.game((g, at, h, src) => {
        window.__ped = new Function(`return (${src})`)()(g, at, h);
        // 1.4 m in front of him, facing him.
        const p = g.sim.player;
        g.place(at.x + Math.sin(h) * 1.4, at.z + Math.cos(h) * 1.4, h + Math.PI);
        p.heading = h + Math.PI;
      }, st.ped, st.heading + Math.PI, pedAt.toString());
      // Seen from the side, the swing across the view.
      await t.game((g, h) => g.setCamera(h + Math.PI / 2, -0.12), st.heading);
      await mark(`day-${id}`);
      await t.game((g, id) => g.give(id, 1), id);
      await t.wait(800);
      for (let i = 0; i < 4; i++) {
        await down('left');
        await t.wait(60);
        await up('left');
        await t.wait(id === 'bat' ? 750 : 450);
      }
      await t.wait(800);
      await mark(`day-${id}-end`);
    }
  }

  if (PARTS.includes('throws')) {
    for (const id of ['grenade', 'molotov']) {
      await stage({ car: false, ped: false });
      await t.game((g, h) => g.setCamera(h + Math.PI * 0.5, -0.02), st.heading);
      await mark(`day-${id}`);
      await t.game((g, id) => g.give(id, 5), id);
      await t.wait(800);
      // From the hip, then held aimed (the arc shown) and thrown.
      await down('left');
      await t.wait(60);
      await up('left');
      await t.wait(1400);
      await down('right');
      await t.wait(700);
      await down('left');
      await t.wait(60);
      await up('left');
      await t.wait(400);
      await up('right');
      await t.wait(3200);
      await mark(`day-${id}-end`);
    }
  }

  if (PARTS.includes('night')) {
    await t.game((g) => g.setTime(22.5));
    await t.wait(1500);
    await guns('night');
    await t.game((g) => g.setTime(11));
  }

  if (PARTS.includes('police')) {
    // Wanted at three stars with the rifle, police arriving; he shoots back for twenty seconds from the stand.
    await stage({ car: true, ped: false });
    await t.game((g) => {
      g.sim.ambient = true;
      g.give('rifle', 900);
      g.setWanted(3);
    });
    await mark('police');
    const t0 = Date.now();
    while (Date.now() - t0 < 24000) {
      const target = await t.game((g) => {
        const p = g.sim.player;
        let best = null;
        let bd = 60;
        for (const c of g.sim.characters) {
          if (!c.isLaw || !c.alive || c.vehicle) continue;
          const d = Math.hypot(c.pos.x - p.pos.x, c.pos.z - p.pos.z);
          if (d < bd) {
            bd = d;
            best = { x: c.pos.x, y: c.pos.y + 1.2, z: c.pos.z };
          }
        }
        return best;
      });
      if (target) {
        await look(target);
        await down('right');
        await t.wait(250);
        await look(target);
        await down('left');
        await t.wait(450);
        await up('left');
        await t.wait(300);
      } else await t.wait(500);
    }
    await up('right');
    await mark('police-end');
    await t.game((g) => {
      g.setWanted(0);
      g.sim.ambient = false;
    });
  }

  if (PARTS.includes('stills')) {
    await t.game((g) => {
      const game = g.game;
      const st = (window.__gf = { frozen: false, inp: null });
      if (!game.__origStep) game.__origStep = game.step;
      game.step = function (dt, fi) {
        if (!st.frozen) {
          st.inp = fi.player;
          return game.__origStep.call(this, dt, fi);
        }
        this.renderer.render(0, g.sim.player.aimZoom);
      };
      // One 60 Hz frame of the sim and the renderer, the trigger pulled or not.
      window.__gfStep = (fire) => {
        const inp = { ...st.inp, fire, firePressed: fire };
        const r = game.renderer.cameraCtl.rayFor();
        inp.aimOrigin = r.origin;
        inp.aimDir = r.dir;
        g.sim.update(1 / 60, inp);
        game.renderer.render(1 / 60, g.sim.player.aimZoom);
      };
    });
    const step = (fire, n = 1) => t.game((g, fire, n) => {
      for (let i = 0; i < n; i++) window.__gfStep(fire && i === 0);
    }, fire, n);
    for (const when of ['day', 'night']) {
      await t.game((g, h) => g.setTime(h), when === 'day' ? 11 : 22.5);
      for (const gun of GUNS) {
        await stage({ car: true, ped: false });
        await t.game((g, gun) => g.give(gun, 300), gun);
        await t.wait(900);
        await look(targets.wall);
        await down('right');
        await t.wait(800);
        await look(targets.wall);
        await t.wait(300);
        await t.game(() => {
          window.__gf.frozen = true;
        });
        await t.wait(150);
        await step(true);
        await t.wait(150);
        await t.shot(`still-${when}-${gun}-0`);
        await step(false);
        await t.wait(150);
        await t.shot(`still-${when}-${gun}-1`);
        await step(false, 4);
        await t.wait(150);
        await t.shot(`still-${when}-${gun}-5`);
        await step(false, 20);
        await t.wait(150);
        await t.shot(`still-${when}-${gun}-25`);
        if (when === 'day') {
          // Through a reload (by its fraction), then a switch to the pistol and back: the gun coming up from the hip.
          const reload = await t.game((g) => {
            g.sim.combat.startReload(g.sim.player);
            return g.sim.player.reloadTimer;
          });
          let done = 0;
          for (const f of [0.15, 0.45, 0.75, 0.92]) {
            const n = Math.max(1, Math.round((f * reload - done) * 60));
            await step(false, n);
            done += n / 60;
            await t.wait(150);
            await t.shot(`still-${when}-${gun}-reload-${Math.round(f * 100)}`);
          }
          await step(false, Math.round((reload - done) * 60) + 30);
          await t.game((g, gun) => {
            g.sim.player.inventory.current = gun === 'pistol' ? 'smg' : 'pistol';
          }, gun);
          await step(false, 30);
          await t.game((g, gun) => {
            g.sim.player.inventory.current = gun;
          }, gun);
          await step(false, 4);
          await t.wait(150);
          await t.shot(`still-${when}-${gun}-raise-4`);
        }
        await t.game(() => {
          window.__gf.frozen = false;
        });
        await up('right');
        await t.wait(300);
      }
    }
    await t.game((g) => g.setTime(11));
  }

  if (PARTS.includes('measure')) {
    // Per tier: the stage with the car, the pistol aimed at the wall, a burst of the SMG in progress.
    await stage({ car: true, ped: false });
    await t.game((g) => g.give('smg', 900));
    await t.wait(800);
    for (const tier of TIERS) {
      await t.game((g, tier) => g.game.applySettings({ ...g.game.settings, quality: tier }, false), tier);
      await t.wait(2500);
      await look(targets.wall);
      await t.snap(`idle-${tier}`);
      await down('right');
      await t.wait(400);
      await down('left');
      await t.wait(500);
      await t.snap(`burst-${tier}`);
      await t.measure(`burst-${tier}`, 1500);
      await up('left');
      await up('right');
      await t.wait(1500);
      await t.snap(`after-${tier}`);
    }
    await t.game((g) => g.game.applySettings({ ...g.game.settings, quality: 'high' }, false));
  }
}
