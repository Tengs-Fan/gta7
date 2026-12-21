// The common cars as a player meets them, for judging their glass, interiors, lamps, signals, plates and outline
// before and after a change: from the pavement 2 m off (side, front three-quarter, rear three-quarter and in through
// the driver's window), from the chase camera by day and at night braking, a street of standing cars measured on every
// tier, a pile-up of fifteen dented cars (frame cost, draws and geometries alive, then after they are cleared), traffic
// through a junction (a clip) and the player's car turning and braking at dusk (a clip).
//
//   node scripts/playtest.mjs --script scripts/playtests/carlook3.mjs --out /tmp/carlook3
//   CARLOOK3_PARTS=junction node scripts/playtest.mjs --script scripts/playtests/carlook3.mjs --out /tmp/j --video
//
// The camera is held where the script puts it (the game's own camera is suspended) for the stills and the junction.

const KINDS = (process.env.CARLOOK3_KINDS ?? 'sedan,taxi,police,compact,muscle,sports,pickup,van').split(',');
const PARTS = (process.env.CARLOOK3_PARTS ?? 'pave,chase,tiers,pile').split(',');
const COLORS = { sedan: 0x2e86c1, compact: 0xc0392b, taxi: undefined, sports: 0xf1c40f, muscle: 0x1e8449, pickup: 0x7f8c8d, van: 0xf2f3f4, police: undefined };

/** Runs in the page: holds the camera at window.__fixed ({ pos, at, fov }) while it is set. */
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

/** Runs in the page: one car of `kind` in the car park, the camera 2 m off it at `view`, a driver in it for 'window'. */
function stage(g, kind, view, color) {
  const sim = g.sim;
  const st = window.__stage;
  for (const v of [...sim.vehicles]) if (v.missionTag === 'look') sim.removeVehicle(v);
  for (const c of [...sim.characters]) if (c.__look) sim.removeCharacter(c);
  const v = sim.spawnVehicle(kind, st.x, st.z, st.heading, color ?? undefined);
  v.persistent = true;
  v.missionTag = 'look';
  if (view === 'window') {
    const d = sim.addDriver(v, 'civilian', 'traffic');
    d.__look = true;
    v.ai = null;
  }
  window.__look = v;
  const { length: L, width: W, height: H } = v.spec;
  const hw = W / 2;
  const hl = L / 2;
  const h = st.heading;
  // Vehicle-local (x left, z forward) to world.
  const w = (x, y, z) => [st.x + x * Math.cos(h) + z * Math.sin(h), st.y + y, st.z - x * Math.sin(h) + z * Math.cos(h)];
  const views = {
    side: { pos: [hw + 2, 1.6, 0], at: [0, H * 0.45, 0], fov: 62 },
    front: { pos: [hw + 1.45, 1.6, hl + 1.45], at: [0, H * 0.4, hl * 0.25], fov: 62 },
    rear: { pos: [hw + 1.45, 1.6, -hl - 1.45], at: [0, H * 0.4, -hl * 0.25], fov: 62 },
    window: { pos: [hw + 0.75, 1.5, 0.15], at: [-0.2, H * 0.55, 0.05], fov: 60 },
  };
  const c = views[view];
  window.__fixed = { pos: w(...c.pos), at: w(...c.at), fov: c.fov };
  const p = sim.player;
  const pp = w(-hw - 6, 0, 0);
  p.pos.x = pp[0];
  p.pos.z = pp[2];
  p.pos.y = sim.world.groundHeight(pp[0], pp[2]);
}

/** Runs in the page: the player in a car of `kind` on the street, the chase camera behind it. */
function chase(g, kind, color) {
  const sim = g.sim;
  for (const v of [...sim.vehicles]) if (v.missionTag === 'look' || v.missionTag === 'street') sim.removeVehicle(v);
  window.__fixed = null;
  const st = window.__street;
  if (sim.player.vehicle) sim.playerCtl.ejectPlayer(true);
  g.teleport(st.x, st.z - 5.2);
  const v = sim.spawnVehicle(kind, st.x, st.z, st.heading, color ?? undefined);
  v.missionTag = 'look';
  v.persistent = true;
  sim.seat(sim.player, v, 0);
  v.usedByPlayer = true;
  g.game.renderer.cameraCtl.reset(sim);
}

/**
 * CARLOOK3_RUNS="before=http://localhost:4556/,after=http://localhost:4506/" shoots every part on each build in turn in
 * the one browser (each shot and measure named after its run), and notes when each clip part starts and ends on the
 * session's video (seconds from the script's start).
 */
export default async function (t) {
  const runs = (process.env.CARLOOK3_RUNS ?? '').split(',').filter(Boolean).map((r) => r.split('='));
  const T0 = Date.now();
  const at = () => ((Date.now() - T0) / 1000).toFixed(1);
  if (runs.length === 0) {
    await look(t, '', null, at);
    return;
  }
  for (const [label, url] of runs) await look(t, `${label}-`, url, at);
}

async function look(base, prefix, url, at) {
  // Every shot and measure named after the run.
  const t = { ...base, shot: (n) => base.shot(`${prefix}${n}`), snap: (n) => base.snap(`${prefix}${n}`), measure: (n, ms) => base.measure(`${prefix}${n}`, ms) };
  if (url) {
    await base.page.goto(`${url}?intro=0`, { waitUntil: 'load' });
    await base.page.waitForFunction(() => window.__gta7 && window.__gta7.state().frames > 20, null, { timeout: 90_000 });
  } else await t.boot();
  await t.newGame();
  // The tier is set, not left to the game's choice (CARLOOK3_TIER, High by default), and recorded with the stills.
  await t.game((g, tier) => g.game.applySettings({ ...g.game.settings, quality: tier }, false), process.env.CARLOOK3_TIER ?? 'high');
  await t.wait(1500);
  await t.snap('tier');
  await t.game((g) => {
    g.godMode(true);
    g.setClockRate(0);
    g.setTime(11);
    g.forceWeather('clear');
    const sim = g.sim;
    sim.ambient = false;
    for (const c of [...sim.characters]) if (!c.isPlayer && !c.vehicle) sim.removeCharacter(c);
    for (const v of [...sim.vehicles]) if (Math.hypot(v.pos.x - sim.player.pos.x, v.pos.z - sim.player.pos.z) < 250) sim.removeVehicle(v);
    const start = sim.player.pos;
    window.__street = { x: start.x, y: sim.world.groundHeight(start.x, start.z + 5.2), z: start.z + 5.2, heading: Math.PI / 2 };
    const lots = sim.world.layout.ground.filter((g) => g.kind === 'parking').map((g) => g.rect);
    lots.sort((a, b) => (b.maxX - b.minX) * (b.maxZ - b.minZ) - (a.maxX - a.minX) * (a.maxZ - a.minZ));
    const lot = lots[0];
    const along = lot.maxX - lot.minX >= lot.maxZ - lot.minZ;
    window.__lot = { x: (lot.minX + lot.maxX) / 2, z: (lot.minZ + lot.maxZ) / 2 };
    window.__stage = { x: window.__lot.x, y: sim.world.groundHeight(window.__lot.x, window.__lot.z), z: window.__lot.z, heading: along ? Math.PI / 2 : 0 };
    // The sim clears a car's brake flag each step; the looked-at car keeps it while __brake is set.
    const update = sim.update.bind(sim);
    sim.update = (dt, input) => {
      update(dt, input);
      if (window.__brake) for (const v of sim.vehicles) if (v.missionTag === 'look') v.braking = true;
    };
  });
  await t.game(installCamera);
  await t.wait(1500);

  if (PARTS.includes('pave')) {
    await t.game((g) => {
      const sim = g.sim;
      g.teleport(window.__lot.x, window.__lot.z);
      for (const v of [...sim.vehicles]) if (Math.hypot(v.pos.x - sim.player.pos.x, v.pos.z - sim.player.pos.z) < 250) sim.removeVehicle(v);
    });
    await t.wait(1500);
    for (const kind of KINDS) {
      for (const view of ['side', 'front', 'rear', 'window']) {
        await t.game(stage, kind, view, COLORS[kind] ?? null);
        await t.wait(900);
        await t.shot(`pave-${kind}-${view}`);
      }
    }
    await t.game((g) => {
      for (const v of [...g.sim.vehicles]) if (v.missionTag === 'look') g.sim.removeVehicle(v);
      window.__fixed = null;
    });
  }

  if (PARTS.includes('chase')) {
    for (const [hour, brake] of [[11, false], [21.5, true]]) {
      await t.game((g, hour, brake) => {
        g.setTime(hour);
        window.__brake = brake;
      }, hour, brake);
      for (const kind of KINDS) {
        await t.game(chase, kind, COLORS[kind] ?? null);
        await t.wait(2200);
        await t.shot(`${brake ? 'brakes-night' : 'chase-day'}-${kind}`);
      }
    }
    // Braking by day too: the lit brake lamps must read in the sun.
    await t.game((g) => {
      g.setTime(13);
      window.__brake = true;
    });
    for (const kind of ['sedan', 'compact', 'pickup']) {
      await t.game(chase, kind, COLORS[kind] ?? null);
      await t.wait(2200);
      await t.shot(`brakes-day-${kind}`);
    }
    await t.game((g) => {
      window.__brake = false;
      g.setTime(11);
    });
  }

  if (PARTS.includes('tiers')) {
    // A street of standing cars in the traffic mix ahead of the player's sedan in both lanes out to 150 m.
    await t.game((g) => {
      const sim = g.sim;
      const st = window.__street;
      const mix = ['sedan', 'compact', 'sedan', 'taxi', 'pickup', 'sedan', 'van', 'compact', 'muscle', 'sedan', 'compact', 'pickup', 'taxi', 'sedan', 'van', 'compact', 'sports', 'sedan', 'bus', 'compact'];
      const palette = [0x2e86c1, 0xc0392b, 0xf2f3f4, 0x1c2833, 0x7f8c8d, 0x1e8449, 0xb9770e, 0x8e44ad];
      let n = 0;
      for (let d = 9; d <= 150; d += 7.5) {
        for (const lane of [0, 3.6]) {
          const kind = mix[n % mix.length];
          const v = sim.spawnVehicle(kind, st.x + d + (lane ? 3 : 0), st.z + lane, lane ? -Math.PI / 2 : Math.PI / 2, palette[n % palette.length]);
          v.persistent = true;
          v.missionTag = 'street';
          n++;
        }
      }
      const v = sim.spawnVehicle('sedan', st.x, st.z, st.heading, 0x2e86c1);
      v.missionTag = 'look';
      v.persistent = true;
      if (sim.player.vehicle) sim.playerCtl.ejectPlayer(true);
      sim.seat(sim.player, v, 0);
      v.usedByPlayer = true;
      window.__fixed = null;
      g.game.renderer.cameraCtl.reset(sim);
    });
    for (const [hour, label] of [[11, 'day'], [21.5, 'night']]) {
      await t.game((g, hour) => g.setTime(hour), hour);
      for (const tier of ['high', 'medium', 'low']) {
        await t.game((g, tier) => g.game.applySettings({ ...g.game.settings, quality: tier }, false), tier);
        await t.wait(2500);
        await t.measure(`street-${label}-${tier}`, 2500);
        await t.snap(`street-${label}-${tier}`);
        await t.shot(`street-${label}-${tier}`);
      }
    }
    await t.game((g) => {
      g.setTime(11);
      g.game.applySettings({ ...g.game.settings, quality: 'high' }, false);
    });
  }

  if (PARTS.includes('pile')) {
    // Fifteen dented cars piled up round a junction-sized patch of the car park, from 12 m: the frame's cost, draws and
    // the geometries alive with them undented, dented, and after they are cleared away.
    const mem = () => t.game((g) => ({ geometries: g.game.renderer.renderer.info.memory.geometries, textures: g.game.renderer.renderer.info.memory.textures }));
    await t.game((g) => {
      const sim = g.sim;
      for (const v of [...sim.vehicles]) if (v.missionTag === 'look' || v.missionTag === 'street') sim.removeVehicle(v);
      if (sim.player.vehicle) sim.playerCtl.ejectPlayer(true);
      g.teleport(window.__lot.x - 14, window.__lot.z);
      const kinds = ['sedan', 'compact', 'taxi', 'police', 'muscle', 'pickup', 'sports', 'van'];
      for (let i = 0; i < 15; i++) {
        const v = sim.spawnVehicle(kinds[i % kinds.length], window.__lot.x + (i % 5) * 5.2 - 10, window.__lot.z + Math.floor(i / 5) * 3.4 - 3.4, (i * 1.3) % (Math.PI * 2));
        v.persistent = true;
        v.missionTag = 'pile';
      }
      const st = window.__stage;
      window.__fixed = { pos: [st.x - 16, st.y + 3.2, st.z - 6], at: [st.x, st.y + 0.6, st.z], fov: 60 };
    });
    await t.wait(2500);
    t.note(`${prefix}pile undented ${JSON.stringify(await mem())}`);
    await t.measure('pile-undented', 3000);
    await t.snap('pile-undented');
    await t.shot('pile-undented');
    await t.game((g) => {
      for (const v of g.sim.vehicles) {
        if (v.missionTag !== 'pile') continue;
        const { length: L, width: W, height: H } = v.spec;
        v.dents.push({ lx: 0.2, ly: H * 0.45, lz: L / 2 - 0.05, nx: 0, nz: -1, depth: 0.3 }, { lx: -0.3, ly: H * 0.45, lz: -L / 2 + 0.05, nx: 0, nz: 1, depth: 0.15 }, { lx: W / 2 - 0.02, ly: H * 0.4, lz: 0.3, nx: -1, nz: 0, depth: 0.1 });
        v.dentVersion++;
      }
    });
    await t.wait(2500);
    t.note(`${prefix}pile dented ${JSON.stringify(await mem())}`);
    await t.measure('pile-dented', 3000);
    await t.snap('pile-dented');
    await t.shot('pile-dented');
    // Every car takes a fourth dent in the same frame: the cost of a crash-heavy frame.
    const hit = await t.game((g) => {
      for (const v of g.sim.vehicles) {
        if (v.missionTag !== 'pile') continue;
        v.dents.push({ lx: 0, ly: v.spec.height, lz: 0, nx: 0, nz: 0, depth: 0.12 });
        v.dentVersion++;
      }
      const r = g.game.renderer;
      const t0 = performance.now();
      r.syncVehicles(g.sim, 1 / 60, 0);
      return performance.now() - t0;
    });
    t.note(`pile: 15 cars dented again in one sync: ${hit.toFixed(2)} ms`);
    await t.game((g) => {
      for (const v of [...g.sim.vehicles]) if (v.missionTag === 'pile') g.sim.removeVehicle(v);
      window.__fixed = { pos: [window.__stage.x + 400, window.__stage.y + 3, window.__stage.z], at: [window.__stage.x + 420, window.__stage.y, window.__stage.z], fov: 60 };
    });
    await t.wait(3000);
    t.note(`${prefix}pile cleared ${JSON.stringify(await mem())}`);
    await t.game((g) => (window.__fixed = null));
  }

  if (PARTS.includes('junction')) {
    t.note(`${prefix}junction starts at ${at()} s`);
    // Traffic through the junction ahead of the start, from its corner at eye height: twelve cars driven on the lanes
    // that lead into it, by day, for twenty seconds.
    await t.game((g) => {
      const sim = g.sim;
      for (const v of [...sim.vehicles]) if (v.missionTag) sim.removeVehicle(v);
      if (sim.player.vehicle) sim.playerCtl.ejectPlayer(true);
      g.setTime(17.5);
      const st = window.__street;
      const node = sim.roads.nearestNode(st.x + 45, st.z);
      window.__node = { x: node.x, z: node.z };
      const lanes = sim.roads.lanes.filter((l) => l.to === node.id && l.length > 40);
      const kinds = ['sedan', 'taxi', 'compact', 'police', 'pickup', 'muscle', 'van', 'sedan', 'compact', 'sports', 'taxi', 'sedan'];
      let n = 0;
      for (const lane of lanes) {
        for (const back of [12, 26, 40]) {
          if (n >= kinds.length) break;
          const s = lane.length - back;
          const v = sim.spawnVehicle(kinds[n], lane.sx + lane.dx * s, lane.sz + lane.dz * s, lane.heading);
          v.persistent = true;
          v.missionTag = 'junction';
          sim.addDriver(v, 'civilian', 'traffic');
          v.ai.setLane(lane, s);
          n++;
        }
      }
      g.teleport(node.x - node.halfX - 3, node.z - node.halfZ - 3);
      window.__fixed = { pos: [node.x - node.halfX - 2.5, sim.world.groundHeight(node.x, node.z) + 1.7, node.z - node.halfZ - 2.5], at: [node.x + 6, sim.world.groundHeight(node.x, node.z) + 0.6, node.z + 6], fov: 70 };
    });
    await t.wait(20000);
    t.note(`${prefix}junction ends at ${at()} s`);
    await t.shot('junction-end');
    await t.game((g) => (window.__fixed = null));
  }

  if (PARTS.includes('signals')) {
    // Signals at a standstill at dusk: the player's sedan steering right (from the chase camera, then from ahead), and a
    // traffic car beside it its driver left (hazards), each shot twice a third of a second apart (a flash on and off).
    await t.game((g) => {
      const sim = g.sim;
      for (const v of [...sim.vehicles]) if (v.missionTag) sim.removeVehicle(v);
      g.setTime(19.6);
      const st = window.__street;
      const w = sim.spawnVehicle('compact', st.x + 9, st.z, st.heading, 0xc0392b);
      w.missionTag = 'street';
      w.persistent = true;
      w.owner = 'traffic';
    });
    await t.game(chase, 'sedan', 0x2e86c1);
    await t.wait(2000);
    await t.page.keyboard.down('KeyD');
    await t.wait(700);
    for (const k of [0, 1, 2]) {
      await t.shot(`signal-chase-${k}`);
      await t.wait(330);
    }
    await t.game((g) => {
      const v = g.sim.player.vehicle;
      const h = v.heading;
      const f = [Math.sin(h), Math.cos(h)];
      window.__fixed = { pos: [v.pos.x + f[0] * 6 - f[1] * 2.2, v.pos.y + 1.5, v.pos.z + f[1] * 6 + f[0] * 2.2], at: [v.pos.x, v.pos.y + 0.6, v.pos.z], fov: 55 };
    });
    await t.wait(300);
    for (const k of [0, 1, 2]) {
      await t.shot(`signal-front-${k}`);
      await t.wait(330);
    }
    await t.page.keyboard.up('KeyD');
    await t.game((g) => (window.__fixed = null));
  }

  if (PARTS.includes('dusk')) {
    // The player's sedan at dusk, driven by the keys: away, braking, a slow left turn into the cross street, braking to a stop.
    await t.game((g) => {
      const sim = g.sim;
      for (const v of [...sim.vehicles]) if (v.missionTag) sim.removeVehicle(v);
      g.setTime(19.4);
    });
    await t.game(chase, 'sedan', 0x2e86c1);
    await t.wait(2500);
    t.note(`${prefix}dusk starts at ${at()} s`);
    await t.hold('KeyW', 2600);
    await t.hold('KeyS', 900);
    await t.wait(500);
    await t.page.keyboard.down('KeyA');
    await t.hold('KeyW', 1800);
    await t.wait(900);
    await t.page.keyboard.up('KeyA');
    await t.hold('KeyW', 1500);
    await t.hold('KeyS', 1400);
    await t.wait(1500);
    await t.page.keyboard.down('KeyD');
    await t.hold('KeyW', 1600);
    await t.wait(800);
    await t.page.keyboard.up('KeyD');
    await t.hold('KeyS', 1200);
    await t.wait(1500);
    t.note(`${prefix}dusk ends at ${at()} s`);
    await t.shot('dusk-end');
  }
  await t.snap('end');
}
