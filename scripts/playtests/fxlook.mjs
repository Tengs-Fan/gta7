// Smoke, fire and explosions filmed from where a player sees them, for judging them before and after a change: a car
// smoking lightly and heavily, burning, blowing up and its burnt wreck after, from the pavement (5 m) and from across
// the car park (40 m); the player's own damaged car from the chase camera, moving and stopped; a handbrake turn's tyre
// smoke; a rocket's trail and blast; a grenade; a molotov's fire; Dry Creek's petrol pumps going up; a crash into a
// wall; driving on dirt in the county; a damaged boat; smoke seen through another car's windows. Every case by day (12:00) and at night (22:00), then ten cars
// burning in view measured on High, Medium and Low (t.measure and t.snap: state().perf and state().render.effects).
//
//   node scripts/playtest.mjs --script scripts/playtests/fxlook.mjs --video --out /tmp/fxlook
//   FX_CASES=light,heavy FX_HOURS=22 node scripts/playtest.mjs --script scripts/playtests/fxlook.mjs --video --out /tmp/fx
//
// report.json gets one note per filmed segment, "clip <json>" with its name and its start and end (s) from the
// script's start, which is within a few tenths of a second of the video's.

const CASES = (process.env.FX_CASES ?? 'light,heavy,glass,burning,explode,wreck,burnwreck,pool,chaseburn,drive,handbrake,rocket,grenade,molotov,crash,dirt,boat,pump,perf').split(',');
const HOURS = (process.env.FX_HOURS ?? '12,22').split(',').map(Number);
/** The quality tier every case is shot on (the perf case goes through all three). */
const TIER = process.env.FX_TIER ?? 'high';

/**
 * Runs in the page: stops the game's own frame loop and steps it by fixed `dt` (s) `n` times, so stills taken between
 * calls are at known times after an event whatever the frame rate the browser manages; `resume` restarts the loop.
 */
function stepGame(g, dt, n, resume = false) {
  const game = g.game;
  if (resume) {
    game.running = true;
    game.last = performance.now();
    requestAnimationFrame(game.frame);
    return;
  }
  game.running = false;
  for (let i = 0; i < n; i++) game.step(dt, game.input.poll(dt));
}

/** Runs in the page: holds the camera at window.__fixed ({ pos, at, fov }) while it is set; null hands it back. */
function installCamera(g) {
  const ctl = g.game.renderer.cameraCtl;
  if (!window.__origUpdate) window.__origUpdate = ctl.update;
  window.__fixed = null;
  ctl.update = function (dt, sim, aiming) {
    const f = window.__fixed;
    if (!f) return window.__origUpdate.call(this, dt, sim, aiming);
    this.camera.position.set(f.pos[0], f.pos[1], f.pos[2]);
    this.camera.fov = f.fov;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(f.at[0], f.at[1], f.at[2]);
    this.camera.updateMatrixWorld();
  };
  g.game.hud.root.style.visibility = 'hidden';
}

/** Runs in the page: clears the stage's cars and puts one of `kind` on it (the stage's heading), the player well off. */
function car(g, kind = 'sedan', dx = 0, dz = 0) {
  const sim = g.sim;
  const st = window.__stage;
  const h = st.heading;
  const x = st.x + dx * Math.cos(h) + dz * Math.sin(h);
  const z = st.z - dx * Math.sin(h) + dz * Math.cos(h);
  const v = sim.spawnVehicle(kind, x, z, h, 0x2e86c1);
  v.persistent = true;
  v.missionTag = 'fx';
  return v.id;
}

/** Runs in the page: removes every car the script spawned, and gets the player out of any car onto the stage's edge. */
function clear(g) {
  const sim = g.sim;
  const p = sim.player;
  if (p.vehicle) sim.playerCtl.ejectPlayer(true);
  for (const v of [...sim.vehicles]) if (v.missionTag === 'fx' || v.usedByPlayer) sim.removeVehicle(v);
  for (const a of sim.combat.fire?.areas ?? []) a.removed = true;
  const st = window.__stage;
  p.pos.x = st.x - 60 * Math.sin(st.heading);
  p.pos.z = st.z - 60 * Math.cos(st.heading);
  p.pos.y = sim.world.groundHeight(p.pos.x, p.pos.z);
}

/** Runs in the page: the camera `view` round the stage point (dx, dz in the stage's frame), looking at height `at`. */
function look(g, view, dx = 0, dz = 0, at = 1.4) {
  const st = window.__stage;
  const h = st.heading;
  const w = (x, y, z) => [st.x + (x + dx) * Math.cos(h) + (z + dz) * Math.sin(h), st.y + y, st.z - (x + dx) * Math.sin(h) + (z + dz) * Math.cos(h)];
  const v = {
    // On the pavement beside the car, at eye height.
    near: { pos: w(4.6, 1.65, -1.8), at: w(0, at + 0.9, 0), fov: 70 },
    // Across the car park, along its length.
    far: { pos: w(7, 3.5, -39), at: w(0, at + 1.5, 0), fov: 42 },
    // A wide, high look at the ten cars.
    ten: { pos: w(26, 6, -14), at: w(0, 2, 6), fov: 60 },
  }[view];
  window.__fixed = v;
}

/** Runs in the page: the player into a car of `kind` at the stage, the chase camera on him; `condition` its health share. */
function drive(g, kind, condition, dz = -30) {
  const sim = g.sim;
  const st = window.__stage;
  const h = st.heading;
  const v = sim.spawnVehicle(kind, st.x + dz * Math.sin(h), st.z + dz * Math.cos(h), h, 0x2e86c1);
  v.persistent = true;
  v.usedByPlayer = true;
  v.health = v.spec.health * condition;
  sim.seat(sim.player, v, 0);
  window.__fixed = null;
  g.game.renderer.cameraCtl.reset(sim);
  return st.heading;
}

export default async function (t) {
  const T0 = Date.now();
  const clips = [];
  /** Films `ms` of whatever is set up now as clip `name`. */
  const film = async (name, ms) => {
    const a = (Date.now() - T0) / 1000;
    await t.wait(ms);
    const b = (Date.now() - T0) / 1000;
    clips.push({ name, a, b });
    t.note(`clip ${JSON.stringify({ name, a, b })}`);
  };
  await t.boot();
  await t.newGame();
  await t.game((g, q) => g.game.applySettings({ ...g.game.settings, quality: q }, false), TIER);
  await t.wait(1500);
  t.note(`tier ${await t.game((g) => g.state().render.tier)}`);
  await t.game((g) => {
    g.godMode(true);
    g.setClockRate(0);
    g.setTime(12);
    g.forceWeather('clear');
    const sim = g.sim;
    sim.ambient = false;
    for (const c of [...sim.characters]) if (!c.isPlayer && !c.vehicle) sim.removeCharacter(c);
    // The middle of the largest car park, open on every side.
    const lots = sim.world.layout.ground.filter((q) => q.kind === 'parking').map((q) => q.rect);
    lots.sort((a, b) => (b.maxX - b.minX) * (b.maxZ - b.minZ) - (a.maxX - a.minX) * (a.maxZ - a.minZ));
    const lot = lots[0];
    const along = lot.maxX - lot.minX >= lot.maxZ - lot.minZ;
    const x = (lot.minX + lot.maxX) / 2;
    const z = (lot.minZ + lot.maxZ) / 2;
    g.teleport(x, z);
    for (const v of [...sim.vehicles]) if (Math.hypot(v.pos.x - x, v.pos.z - z) < 300) sim.removeVehicle(v);
    window.__stage = { x, y: sim.world.groundHeight(x, z), z, heading: along ? Math.PI / 2 : 0, lot };
  });
  await t.game(installCamera);
  t.note(`stage ${JSON.stringify(await t.game(() => window.__stage))} wind ${JSON.stringify(await t.game((g) => g.sim.weather.state.wind))}`);
  await t.wait(1500);

  const run = async (name, fn) => {
    try {
      await fn();
    } catch (e) {
      t.note(`case ${name} failed: ${e.message}`);
    }
  };

  for (const hour of HOURS) {
    const tod = hour >= 19 || hour < 6 ? 'night' : 'day';
    await t.game((g, h) => g.setTime(h), hour);
    await t.game(clear);
    await t.wait(1200);

    for (const [name, condition] of [['light', 0.35], ['heavy', 0.15]]) {
      if (!CASES.includes(name)) continue;
      await run(name, async () => {
        await t.game(clear);
        const id = await t.game(car);
        await t.game((g, id, c) => {
          const v = g.sim.vehicles.find((q) => q.id === id);
          v.health = v.spec.health * c;
        }, id, condition);
        await t.game(look, 'near', 0, 0, 1.6);
        await t.wait(2500);
        await film(`${tod}-${name}-5m`, 5000);
        await t.game(look, 'far', 0, 0, 1.6);
        await t.wait(600);
        await film(`${tod}-${name}-40m`, 4000);
      });
    }

    if (CASES.includes('glass')) {
      await run('glass', async () => {
        // A heavily smoking car seen through the windows of a car parked between it and the eye.
        await t.game(clear);
        const id = await t.game(car);
        await t.game((g, id) => {
          const v = g.sim.vehicles.find((q) => q.id === id);
          v.health = v.spec.health * 0.15;
        }, id);
        await t.game(car, 'sedan', 3.4, -1.2);
        await t.game((g) => {
          const st = window.__stage;
          const h = st.heading;
          const w = (x, y, z) => [st.x + x * Math.cos(h) + z * Math.sin(h), st.y + y, st.z - x * Math.sin(h) + z * Math.cos(h)];
          window.__fixed = { pos: w(6.2, 1.35, -1.6), at: w(0, 1.6, 0), fov: 62 };
        });
        await t.wait(3000);
        await film(`${tod}-glass-5m`, 4000);
      });
    }

    if (CASES.includes('burning')) {
      await run('burning', async () => {
        await t.game(clear);
        const id = await t.game(car);
        await t.game((g, id) => g.sim.combat.igniteVehicle(g.sim.vehicles.find((q) => q.id === id), 60), id);
        await t.game(look, 'near', 0, 0, 1.8);
        await t.wait(1500);
        for (const at of [0.5, 1, 1.5, 2]) {
          await t.game(stepGame, 1 / 30, 15);
          await t.shot(`${tod}-burning-${TIER}-+${at.toFixed(1)}s`);
        }
        await t.game(stepGame, 0, 0, true);
        await film(`${tod}-burning-5m`, 5000);
        await t.game(look, 'far', 0, 0, 1.8);
        await t.wait(600);
        await film(`${tod}-burning-40m`, 4000);
      });
    }

    if (CASES.includes('explode')) {
      await run('explode', async () => {
        for (const view of ['near', 'far']) {
          await t.game(clear);
          const id = await t.game(car);
          await t.game(look, view, 0, 0, 1.8);
          await t.wait(1200);
          if (view === 'near') {
            // Stills at fixed times after the blast (the game stepped by 1/30 s between them), then the clip.
            await t.game((g, id) => g.sim.combat.explodeVehicle(g.sim.vehicles.find((q) => q.id === id)), id);
            for (const [k, at] of [0.03, 0.1, 0.2, 0.35, 0.6, 1, 1.5, 2.2, 3.5].entries()) {
              const prev = [0, 0.03, 0.1, 0.2, 0.35, 0.6, 1, 1.5, 2.2][k];
              await t.game(stepGame, 1 / 30, Math.max(1, Math.round((at - prev) * 30)));
              await t.shot(`${tod}-explode-${TIER}-${at.toFixed(2)}s`);
            }
            await t.game(stepGame, 0, 0, true);
            await t.game(clear);
            const id2 = await t.game(car);
            await t.wait(1200);
            const a2 = (Date.now() - T0) / 1000;
            await t.game((g, id) => g.sim.combat.explodeVehicle(g.sim.vehicles.find((q) => q.id === id)), id2);
            await t.wait(6000);
            clips.push({ name: `${tod}-explode-5m`, a: a2 - 0.5, b: (Date.now() - T0) / 1000 });
            t.note(`clip ${JSON.stringify(clips.at(-1))}`);
            continue;
          }
          const a = (Date.now() - T0) / 1000;
          await t.game((g, id) => g.sim.combat.explodeVehicle(g.sim.vehicles.find((q) => q.id === id)), id);
          await t.wait(6000);
          clips.push({ name: `${tod}-explode-${view === 'near' ? '5m' : '40m'}`, a: a - 0.5, b: (Date.now() - T0) / 1000 });
          t.note(`clip ${JSON.stringify(clips.at(-1))}`);
        }
      });
    }

    if (CASES.includes('wreck')) {
      await run('wreck', async () => {
        // The burnt wreck as its burn ends (the sim's 25 s) and after: cold.
        await t.game(clear);
        const id = await t.game(car);
        await t.game((g, id) => g.sim.combat.explodeVehicle(g.sim.vehicles.find((q) => q.id === id)), id);
        await t.wait(2500);
        await t.game((g, id) => {
          const v = g.sim.vehicles.find((q) => q.id === id);
          v.wreckTime = 19;
        }, id);
        await t.game(look, 'near', 0, 0, 1.2);
        await t.wait(600);
        await film(`${tod}-wreck-5m`, 9000);
        await t.game(look, 'far', 0, 0, 1.2);
        await t.wait(600);
        await film(`${tod}-wreck-40m`, 3000);
      });
    }

    if (CASES.includes('burnwreck')) {
      await run('burnwreck', async () => {
        // The wreck in full burn, the seconds after its blast.
        await t.game(clear);
        const id = await t.game(car);
        await t.game((g, id) => g.sim.combat.explodeVehicle(g.sim.vehicles.find((q) => q.id === id)), id);
        await t.game(look, 'near', 0, 0, 1.6);
        await t.wait(5000);
        await t.shot(`${tod}-burnwreck-${TIER}-5m`);
        await film(`${tod}-burnwreck-5m`, 4000);
        await t.game(look, 'far', 0, 0, 1.8);
        await t.wait(600);
        await t.shot(`${tod}-burnwreck-${TIER}-40m`);
      });
    }

    if (CASES.includes('pool')) {
      await run('pool', async () => {
        // A fire's light on the road on every tier, under a car and under a bus.
        for (const kind of ['sedan', 'bus']) {
          await t.game(clear);
          const id = await t.game(car, kind);
          await t.game((g, id) => g.sim.combat.igniteVehicle(g.sim.vehicles.find((q) => q.id === id), 60), id);
          await t.game(() => {
            const st = window.__stage;
            const h = st.heading;
            const w = (x, y, z) => [st.x + x * Math.cos(h) + z * Math.sin(h), st.y + y, st.z - x * Math.sin(h) + z * Math.cos(h)];
            window.__fixed = { pos: w(8, 4.5, -6), at: w(0, 0.3, 0), fov: 60 };
          });
          for (const q of ['high', 'medium', 'low']) {
            await t.game((g, q) => g.game.applySettings({ ...g.game.settings, quality: q }, false), q);
            await t.wait(2000);
            await t.shot(`${tod}-pool-${kind}-${q}`);
            await t.snap(`${tod}-pool-${kind}-${q}`);
          }
          await t.game((g, q) => g.game.applySettings({ ...g.game.settings, quality: q }, false), TIER);
        }
      });
    }

    if (CASES.includes('chaseburn')) {
      await run('chaseburn', async () => {
        // The player's own car on fire, driven off, from the chase camera.
        await t.game(clear);
        await t.game(drive, 'sedan', 1, -45);
        await t.wait(1000);
        await t.game((g) => g.sim.combat.igniteVehicle(g.sim.player.vehicle, 30));
        const a = (Date.now() - T0) / 1000;
        await t.page.keyboard.down('KeyW');
        await t.wait(2200);
        await t.shot(`${tod}-chaseburn-${TIER}`);
        await t.page.keyboard.up('KeyW');
        clips.push({ name: `${tod}-chaseburn`, a, b: (Date.now() - T0) / 1000 });
        t.note(`clip ${JSON.stringify(clips.at(-1))}`);
      });
    }

    if (CASES.includes('drive')) {
      await run('drive', async () => {
        // The player's own damaged car from the chase camera: driving off (a trail), then stopped (a column).
        for (const [name, condition] of [['light', 0.35], ['heavy', 0.15]]) {
          await t.game(clear);
          await t.game(drive, 'sedan', condition, -40);
          await t.wait(1500);
          const a = (Date.now() - T0) / 1000;
          await t.hold('KeyW', 3200);
          await t.hold('KeyS', 1200);
          await t.wait(2500);
          clips.push({ name: `${tod}-chase-${name}`, a, b: (Date.now() - T0) / 1000 });
          t.note(`clip ${JSON.stringify(clips.at(-1))}`);
        }
      });
    }

    if (CASES.includes('handbrake')) {
      await run('handbrake', async () => {
        await t.game(clear);
        await t.game(drive, 'sports', 1, -45);
        await t.wait(1200);
        const a = (Date.now() - T0) / 1000;
        await t.page.keyboard.down('KeyW');
        await t.wait(1500);
        await t.page.keyboard.down('Space');
        await t.page.keyboard.down('KeyA');
        await t.wait(350);
        await t.shot(`${tod}-handbrake-${TIER}`);
        await t.wait(450);
        await t.shot(`${tod}-handbrake-${TIER}-b`);
        await t.wait(600);
        await t.page.keyboard.up('KeyA');
        await t.page.keyboard.up('Space');
        await t.page.keyboard.up('KeyW');
        await t.wait(2500);
        clips.push({ name: `${tod}-handbrake-chase`, a, b: (Date.now() - T0) / 1000 });
        t.note(`clip ${JSON.stringify(clips.at(-1))}`);
      });
    }

    if (CASES.includes('rocket')) {
      await run('rocket', async () => {
        // A rocket fired from 45 m off across the view into the ground by the stage.
        for (const view of ['near', 'far']) {
          await t.game(clear);
          await t.game(look, view, 0, 0, 1.5);
          await t.wait(1000);
          const a = (Date.now() - T0) / 1000;
          await t.game((g) => {
            const sim = g.sim;
            const st = window.__stage;
            const h = st.heading;
            const from = { x: st.x - 45 * Math.sin(h) - 6 * Math.cos(h), y: st.y + 4, z: st.z - 45 * Math.cos(h) + 6 * Math.sin(h) };
            const to = { x: st.x, y: st.y, z: st.z };
            const d = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
            g.game.renderer.effects.rocketLaunched(from.x, from.y, from.z);
            sim.combat.launchRocket(sim.player, from, (to.x - from.x) / d, (to.y - from.y) / d, (to.z - from.z) / d);
          });
          await t.wait(5500);
          clips.push({ name: `${tod}-rocket-${view === 'near' ? '5m' : '40m'}`, a, b: (Date.now() - T0) / 1000 });
          t.note(`clip ${JSON.stringify(clips.at(-1))}`);
        }
      });
    }

    if (CASES.includes('grenade')) {
      await run('grenade', async () => {
        for (const view of ['near', 'far']) {
          await t.game(clear);
          await t.game(look, view, 0, 0, 1.2);
          await t.wait(1000);
          const a = (Date.now() - T0) / 1000;
          await t.game((g) => {
            const st = window.__stage;
            g.sim.combat.explosion(st.x, st.y + 0.25, st.z, 6, 0, null, null);
          });
          await t.wait(5000);
          clips.push({ name: `${tod}-grenade-${view === 'near' ? '5m' : '40m'}`, a, b: (Date.now() - T0) / 1000 });
          t.note(`clip ${JSON.stringify(clips.at(-1))}`);
        }
      });
    }

    if (CASES.includes('molotov')) {
      await run('molotov', async () => {
        await t.game(clear);
        await t.game((g) => {
          const st = window.__stage;
          g.sim.combat.fire.ignite(st.x, st.y, st.z, null);
        });
        await t.game(look, 'near', 0, 0, 0.9);
        await t.wait(1500);
        await t.shot(`${tod}-molotov-${TIER}`);
        await film(`${tod}-molotov-5m`, 5000);
        await t.game(look, 'far', 0, 0, 0.9);
        await t.wait(500);
        await film(`${tod}-molotov-40m`, 4000);
      });
    }

    if (CASES.includes('crash')) {
      await run('crash', async () => {
        // Into the nearest building wall at 16 m/s, from the chase camera.
        await t.game(clear);
        await t.game((g) => {
          const sim = g.sim;
          const st = window.__stage;
          // Walk out from the stage along the lot's short side until a solid wall is ahead.
          const h = st.heading + Math.PI / 2;
          let d = 4;
          for (; d < 120; d += 1) if (!sim.world.lineOfSight(st.x, st.y + 0.8, st.z, st.x + Math.sin(h) * d, st.y + 0.8, st.z + Math.cos(h) * d)) break;
          window.__wall = { d, h };
          const id = sim.spawnVehicle('sedan', st.x + Math.sin(h) * (d - 18), st.z + Math.cos(h) * (d - 18), h, 0xc0392b).id;
          const v = sim.vehicles.find((q) => q.id === id);
          v.usedByPlayer = true;
          sim.seat(sim.player, v, 0);
          window.__fixed = null;
          g.game.renderer.cameraCtl.reset(sim);
          v.vel.x = Math.sin(h) * 17;
          v.vel.z = Math.cos(h) * 17;
        });
        const a = (Date.now() - T0) / 1000;
        await t.hold('KeyW', 1500);
        await t.wait(3000);
        clips.push({ name: `${tod}-crash-chase`, a, b: (Date.now() - T0) / 1000 });
        t.note(`clip ${JSON.stringify(clips.at(-1))} wall ${JSON.stringify(await t.game(() => window.__wall))}`);
      });
    }

    if (CASES.includes('boat')) {
      await run('boat', async () => {
        await t.game(clear);
        await t.game((g) => {
          const sim = g.sim;
          const b = sim.world.layout.props.find((p) => p.kind === 'boat');
          const x = b.x + 14;
          const z = b.z;
          const v = sim.spawnVehicle('speedboat', x, z, 0.4, 0xf4f6f7);
          v.persistent = true;
          v.missionTag = 'fx';
          v.health = v.spec.health * 0.2;
          window.__boat = { x, z };
          window.__fixed = { pos: [x + 7, 2.2, z - 5], at: [x, 1.4, z], fov: 62 };
        });
        await t.wait(2500);
        await film(`${tod}-boat-8m`, 5000);
        await t.game(() => {
          const { x, z } = window.__boat;
          window.__fixed = { pos: [x + 30, 4, z - 26], at: [x, 2.5, z], fov: 42 };
        });
        await t.wait(500);
        await film(`${tod}-boat-40m`, 4000);
      });
    }

    if (CASES.includes('dirt')) {
      await run('dirt', async () => {
        // Gravel Gulch, the county's dirt track, driven across from the chase camera.
        await t.game(clear);
        await t.game((g) => {
          const sim = g.sim;
          const tr = sim.world.layout.country.places.track;
          const { x, z, heading: h } = tr.start;
          const r = tr.drive;
          g.teleport(x, z);
          const id = sim.spawnVehicle('pickup', x, z, h, 0x7f8c8d).id;
          const v = sim.vehicles.find((q) => q.id === id);
          v.usedByPlayer = true;
          sim.seat(sim.player, v, 0);
          window.__fixed = null;
          g.game.renderer.cameraCtl.reset(sim);
          window.__dirt = { r, h };
        });
        await t.wait(2500);
        const a = (Date.now() - T0) / 1000;
        await t.hold('KeyW', 3500);
        await t.page.keyboard.down('Space');
        await t.hold('KeyD', 1200);
        await t.page.keyboard.up('Space');
        await t.wait(2000);
        clips.push({ name: `${tod}-dirt-chase`, a, b: (Date.now() - T0) / 1000 });
        t.note(`clip ${JSON.stringify(clips.at(-1))} dirt ${JSON.stringify(await t.game(() => window.__dirt))}`);
        await t.game((g) => {
          const st = window.__stage;
          g.teleport(st.x, st.z);
        });
      });
    }

    if (CASES.includes('pump')) {
      await run('pump', async () => {
        await t.game(clear);
        await t.game((g) => {
          const sim = g.sim;
          const world = sim.world;
          const pumps = world.layout.country.places.town.pumps;
          // Stand them up again (each goes once a game), then knock the first down: it and the rest go up.
          const up = world.restoreProps('pump');
          if (up.length) sim.events.emit('propsRestored', { indices: up });
          const p = world.layout.props[pumps[0]];
          const q = world.layout.props[pumps[pumps.length - 1]];
          const cx = (p.x + q.x) / 2;
          const cz = (p.z + q.z) / 2;
          g.teleport(cx + 60, cz);
          window.__pump = { x: cx, z: cz, y: world.groundHeight(cx, cz) };
          window.__fixed = { pos: [cx + 32, window.__pump.y + 4, cz + 22], at: [cx, window.__pump.y + 3, cz], fov: 50 };
        });
        await t.wait(2500);
        const a = (Date.now() - T0) / 1000;
        await t.game((g) => {
          const sim = g.sim;
          const world = sim.world;
          const i = world.layout.country.places.town.pumps[0];
          world.breakCollider(world.grid.colliders[world.propColliders[i]]);
          sim.events.emit('propBroken', { index: i, dirX: 1, dirZ: 0 });
        });
        await t.wait(9000);
        clips.push({ name: `${tod}-pump-40m`, a, b: (Date.now() - T0) / 1000 });
        t.note(`clip ${JSON.stringify(clips.at(-1))}`);
        await t.game(() => {
          const { x, z, y } = window.__pump;
          window.__fixed = { pos: [x + 9, y + 1.7, z + 6], at: [x, y + 2, z], fov: 62 };
        });
        await t.wait(300);
        await film(`${tod}-pump-fire-10m`, 4000);
        await t.game((g) => {
          const st = window.__stage;
          g.teleport(st.x, st.z);
        });
      });
    }
  }

  if (CASES.includes('perf')) {
    await run('perf', async () => {
      // Ten cars burning in view, then blown up (their wrecks' plumes at their densest), per tier, at 1600x900.
      await t.game((g) => g.setTime(12));
      for (const q of ['high', 'medium', 'low']) {
        await t.game((g, q) => g.game.applySettings({ ...g.game.settings, quality: q }, false), q);
        await t.game(clear);
        const ids = [];
        for (let i = 0; i < 10; i++) ids.push(await t.game(car, 'sedan', (i % 5) * 6 - 12, Math.floor(i / 5) * 9));
        await t.game((g, ids) => {
          for (const id of ids) g.sim.combat.igniteVehicle(g.sim.vehicles.find((v) => v.id === id), 60);
        }, ids);
        await t.game(look, 'ten');
        await t.wait(4000);
        await t.measure(`${q}-ten-burning`, 3000);
        await t.snap(`${q}-ten-burning`);
        if (q === 'high') await t.shot('ten-burning-high');
        await t.game((g, ids) => {
          for (const id of ids) g.sim.combat.explodeVehicle(g.sim.vehicles.find((v) => v.id === id));
        }, ids);
        await t.wait(4000);
        await t.measure(`${q}-ten-wrecks`, 3000);
        await t.snap(`${q}-ten-wrecks`);
        if (q === 'high') await t.shot('ten-wrecks-high');
      }
      await t.game((g) => g.game.applySettings({ ...g.game.settings, quality: 'high' }, false));
    });
  }
  t.note(`clips ${JSON.stringify(clips)}`);
}
