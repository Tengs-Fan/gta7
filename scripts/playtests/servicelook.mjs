// The big vehicles, the roof equipment and the wheels, from where a player sees them: the bus, fire engine, ambulance,
// riot van and tractor from the pavement 3 m off (both flanks and both three-quarters) and whole, the cruiser and the
// taxi for their roof gear, the vans and sporty cars for their wheels; each from the chase camera; at night with lamps
// and light bars lit; dented; a street of them measured on High, Medium and Low; and, recorded with --video, a bus
// pulling through a junction and a fire engine and an ambulance passing with their lights on.
//
//   node scripts/playtest.mjs --video --script scripts/playtests/servicelook.mjs --out /tmp/servicelook
//   SERVICE_PARTS=look,night node scripts/playtest.mjs --script scripts/playtests/servicelook.mjs --out /tmp/servicelook
//
// The camera is held where the script puts it (the game's own camera is suspended), and the player stands out of view.
// report.json's notes give each clip's start and end in seconds of the video.

const PARTS = (process.env.SERVICE_PARTS ?? 'look,wheels,chase,night,dent,street,clips').split(',');
const SERVICE = ['bus', 'firetruck', 'ambulance', 'swat', 'tractor'];

/** Runs in the page: holds the camera at window.__fixed ({ pos, at, fov }) while it is set, and moves the scripted cars. */
function install(g) {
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
  // Scripted movers: each step, a car is put at its distance along its path (x, z pairs) at its speed, heading along it.
  const sim = g.sim;
  window.__movers = [];
  const update = sim.update.bind(sim);
  sim.update = (dt, input) => {
    update(dt, input);
    for (const m of window.__movers) {
      m.s = Math.min(m.s + m.speed * dt, m.len);
      let s = m.s;
      let k = 0;
      while (k < m.segs.length - 1 && s > m.segs[k].l) s -= m.segs[k++].l;
      const seg = m.segs[k];
      const u = Math.min(1, s / seg.l);
      const v = m.v;
      const h = Math.atan2(seg.dx, seg.dz);
      v.pos.x = seg.x + seg.dx * seg.l * u;
      v.pos.z = seg.z + seg.dz * seg.l * u;
      v.pos.y = sim.world.groundHeight(v.pos.x, v.pos.z);
      let dh = h - v.heading;
      while (dh > Math.PI) dh -= Math.PI * 2;
      while (dh < -Math.PI) dh += Math.PI * 2;
      v.angVel = dt > 0 ? dh / dt : 0;
      v.heading = h;
      v.vel.x = seg.dx * m.speed;
      v.vel.z = seg.dz * m.speed;
      v.forwardSpeed = m.s < m.len ? m.speed : 0;
      v.steer = Math.max(-1, Math.min(1, v.angVel * 2));
      if (m.siren) v.siren = true;
    }
  };
  // The sim clears a car's brake flag each step: the scripted ones keep theirs while __brake is set.
}

/**
 * Runs in the page: one vehicle of `kind` at the stage with a driver in it when `driven` (its lamps and bars powered),
 * the camera at `view` round it. 'L' and 'R' stand 3 m off its left and right flank at eye height looking at its
 * middle, 'FL' / 'FR' / 'RL' / 'RR' 3 m off a front or rear corner, 'side' the whole broadside from further off.
 */
function stage(g, kind, view, opts) {
  const sim = g.sim;
  const st = window.__stage;
  for (const v of [...sim.vehicles]) if (v.missionTag === 'look') sim.removeVehicle(v);
  for (const c of [...sim.characters]) if (c.__lookDriver) sim.removeCharacter(c);
  const v = sim.spawnVehicle(kind, st.x, st.z, st.heading, st.colors[kind]);
  v.persistent = true;
  v.missionTag = 'look';
  v.lights = opts.lights ? 'on' : 'off';
  if (opts.driven) {
    const c = sim.spawnCharacter('civilian', st.x + 8, st.z + 8);
    c.owner = 'mission';
    c.persistent = true;
    c.__lookDriver = true;
    sim.seat(c, v, 0);
  }
  if (opts.siren) v.siren = true;
  if (opts.dents) {
    const { length: L, width: W, height: H } = v.spec;
    v.dents.push({ lx: W / 2 - 0.02, ly: H * 0.4, lz: 0.3, nx: -1, nz: 0, depth: 0.12 }, { lx: -0.3, ly: H * 0.45, lz: -L / 2 + 0.05, nx: 0, nz: 1, depth: 0.15 }, { lx: 0.4, ly: H * 0.4, lz: L / 2 - 0.05, nx: 0, nz: -1, depth: 0.3 });
    v.dentVersion++;
  }
  window.__look = v;
  const spec = v.spec;
  const h = st.heading;
  const w = (x, y, z) => [st.x + x * Math.cos(h) + z * Math.sin(h), st.y + y, st.z - x * Math.sin(h) + z * Math.cos(h)];
  const hw = spec.width / 2;
  const hl = spec.length / 2;
  const eye = 1.6;
  const mid = spec.height * 0.5;
  const c45 = Math.SQRT1_2;
  const views = {
    L: { pos: [hw + 3, eye, 0], at: [0, mid, 0], fov: 75 },
    R: { pos: [-hw - 3, eye, 0], at: [0, mid, 0], fov: 75 },
    FL: { pos: [hw + 3 * c45, eye, hl + 3 * c45], at: [0, mid, hl * 0.2], fov: 70 },
    FR: { pos: [-hw - 3 * c45, eye, hl + 3 * c45], at: [0, mid, hl * 0.2], fov: 70 },
    RL: { pos: [hw + 3 * c45, eye, -hl - 3 * c45], at: [0, mid, -hl * 0.2], fov: 70 },
    RR: { pos: [-hw - 3 * c45, eye, -hl - 3 * c45], at: [0, mid, -hl * 0.2], fov: 70 },
    side: { pos: [Math.max(5.5, spec.length * 1.25), 1.45, 0], at: [0, spec.height * 0.45, 0], fov: 50 },
    sideR: { pos: [-Math.max(5.5, spec.length * 1.25), 1.45, 0], at: [0, spec.height * 0.45, 0], fov: 50 },
    wheel: { pos: [hw + 2.2, 0.9, spec.length * 0.3 - 0.4], at: [hw, 0.5, -spec.length * 0.05], fov: 60 },
  };
  const a = views[view];
  window.__fixed = { pos: w(...a.pos), at: w(...a.at), fov: a.fov };
  const p = sim.player;
  const pp = w(-hw - 30, 0, 0);
  p.pos.x = pp[0];
  p.pos.z = pp[2];
  p.pos.y = sim.world.groundHeight(pp[0], pp[2]);
  return v.id;
}

/** Runs in the page: the player drives `kind` on the street in front of the start, seen from the chase camera. */
function chase(g, kind, opts) {
  const sim = g.sim;
  for (const v of [...sim.vehicles]) if (v.missionTag === 'look' || v.missionTag === 'street') sim.removeVehicle(v);
  window.__fixed = null;
  const st = window.__street;
  if (sim.player.vehicle) sim.playerCtl.ejectPlayer(true);
  g.teleport(st.x, st.z - 5.2);
  const v = sim.spawnVehicle(kind, st.x, st.z, st.heading, window.__stage.colors[kind]);
  v.missionTag = 'look';
  v.persistent = true;
  v.lights = opts.lights ? 'on' : 'auto';
  sim.seat(sim.player, v, 0);
  v.usedByPlayer = true;
  if (opts.siren) v.siren = true;
  g.game.renderer.cameraCtl.reset(sim);
}

export default async function (t) {
  const T0 = Date.now();
  const at = () => ((Date.now() - T0) / 1000).toFixed(1);
  await t.boot();
  await t.newGame();
  await t.game((g) => {
    g.godMode(true);
    g.setClockRate(0);
    g.setTime(11);
    g.forceWeather('clear');
    // The tier is set, not left to the game's pick: High, where the working vehicles' detail is drawn.
    g.game.applySettings({ ...g.game.settings, quality: 'high' }, false);
    const sim = g.sim;
    sim.ambient = false;
    for (const c of [...sim.characters]) if (!c.isPlayer && !c.vehicle) sim.removeCharacter(c);
    const start = sim.player.pos;
    window.__street = { x: start.x, y: sim.world.groundHeight(start.x, start.z + 5.2), z: start.z + 5.2, heading: Math.PI / 2 };
    const lots = sim.world.layout.ground.filter((q) => q.kind === 'parking').map((q) => q.rect);
    lots.sort((a, b) => (b.maxX - b.minX) * (b.maxZ - b.minZ) - (a.maxX - a.minX) * (a.maxZ - a.minZ));
    const lot = lots[0];
    const along = lot.maxX - lot.minX >= lot.maxZ - lot.minZ;
    g.teleport((lot.minX + lot.maxX) / 2, (lot.minZ + lot.maxZ) / 2);
    for (const v of [...sim.vehicles]) if (Math.hypot(v.pos.x - sim.player.pos.x, v.pos.z - sim.player.pos.z) < 250) sim.removeVehicle(v);
    const p = sim.player;
    const colors = { bus: 0x2e86c1, van: 0xf2f3f4, pickup: 0x7f8c8d, sports: 0xf1c40f, muscle: 0x1e8449, sedan: 0x2e86c1, compact: 0xc0392b };
    window.__stage = { x: p.pos.x, y: sim.world.groundHeight(p.pos.x, p.pos.z), z: p.pos.z, heading: along ? Math.PI / 2 : 0, colors, lot };
  });
  await t.game(install);
  t.note(`stage ${JSON.stringify(await t.game(() => window.__stage))}`);
  await t.wait(1500);

  await t.snap('tier-high');
  if (PARTS.includes('look')) {
    for (const kind of SERVICE) {
      for (const view of ['side', 'R', 'FL', 'RR', 'wheel']) {
        await t.game(stage, kind, view, {});
        await t.wait(700);
        await t.shot(`${kind}-${view}`);
      }
    }
    for (const kind of ['police', 'taxi']) {
      for (const view of ['FL', 'wheel']) {
        await t.game(stage, kind, view, {});
        await t.wait(700);
        await t.shot(`${kind}-${view}`);
      }
    }
  }

  if (PARTS.includes('wheels')) {
    for (const kind of ['van', 'pickup']) {
      await t.game(stage, kind, 'wheel', {});
      await t.wait(700);
      await t.shot(`${kind}-wheel`);
    }
    // The sports car and the muscle car side by side, nose to nose with the camera, both flanks' wheels in view.
    await t.game((g) => {
      const sim = g.sim;
      const st = window.__stage;
      for (const v of [...sim.vehicles]) if (v.missionTag === 'look') sim.removeVehicle(v);
      const h = st.heading;
      const w = (x, y, z) => [st.x + x * Math.cos(h) + z * Math.sin(h), st.y + y, st.z - x * Math.sin(h) + z * Math.cos(h)];
      for (const [kind, x] of [['sports', 1.4], ['muscle', -1.4]]) {
        const p = w(x, 0, 0);
        const v = sim.spawnVehicle(kind, p[0], p[2], h, st.colors[kind]);
        v.persistent = true;
        v.missionTag = 'look';
      }
      window.__fixed = { pos: w(0, 1.3, 6.5), at: w(0, 0.5, 0), fov: 60 };
    });
    await t.wait(900);
    await t.shot('sports-muscle-front');
    await t.game((g) => {
      const st = window.__stage;
      const h = st.heading;
      const w = (x, y, z) => [st.x + x * Math.cos(h) + z * Math.sin(h), st.y + y, st.z - x * Math.sin(h) + z * Math.cos(h)];
      window.__fixed = { pos: w(5.2, 1.0, 1.5), at: w(1.4, 0.45, 0), fov: 55 };
    });
    await t.wait(700);
    await t.shot('sports-muscle-side');
    await t.game((g) => {
      for (const v of [...g.sim.vehicles]) if (v.missionTag === 'look') g.sim.removeVehicle(v);
    });
  }

  if (PARTS.includes('chase')) {
    for (const kind of [...SERVICE, 'police', 'taxi']) {
      await t.game(chase, kind, {});
      await t.wait(2200);
      await t.shot(`chase-${kind}`);
    }
    await t.game((g) => {
      if (g.sim.player.vehicle) g.sim.playerCtl.ejectPlayer(true);
      g.teleport(window.__stage.x, window.__stage.z);
    });
    await t.wait(1200);
  }

  if (PARTS.includes('night')) {
    await t.game((g) => g.setTime(21.5));
    await t.wait(1500);
    for (const [kind, siren] of [['police', true], ['swat', true], ['ambulance', false], ['firetruck', false], ['bus', false], ['tractor', false]]) {
      for (const view of ['FL']) {
        await t.game(stage, kind, view, { lights: true, driven: true, siren });
        // Two shots a sixth of a second apart catch both phases of a flashing bar.
        await t.wait(800);
        await t.shot(`night-${kind}-${view}`);
        await t.wait(170);
        await t.shot(`night-${kind}-${view}-b`);
      }
    }
    for (const kind of ['police', 'firetruck']) {
      await t.game(chase, kind, { lights: true, siren: kind === 'police' });
      await t.wait(2200);
      await t.shot(`night-chase-${kind}`);
    }
    await t.game((g) => {
      if (g.sim.player.vehicle) g.sim.playerCtl.ejectPlayer(true);
      g.teleport(window.__stage.x, window.__stage.z);
      g.setTime(11);
    });
    await t.wait(1500);
  }

  if (PARTS.includes('dent')) {
    for (const kind of [...SERVICE, 'police']) {
      for (const view of ['FL']) {
        await t.game(stage, kind, view, { dents: true });
        await t.wait(700);
        await t.shot(`dented-${kind}-${view}`);
      }
    }
  }

  if (PARTS.includes('street')) {
    // A street of the big vehicles and cruisers standing in both lanes ahead of the player's sedan, out to 120 m, from
    // the chase camera; measured on each tier. Then the same with the camera 6 m off a bus's flank.
    await t.game((g) => {
      const sim = g.sim;
      for (const v of [...sim.vehicles]) if (v.missionTag === 'look') sim.removeVehicle(v);
      const st = window.__street;
      const mix = ['bus', 'police', 'firetruck', 'sedan', 'ambulance', 'swat', 'taxi', 'bus', 'van', 'pickup'];
      let n = 0;
      for (let d = 10; d <= 120; d += 12) {
        for (const lane of [0, 3.6]) {
          const kind = mix[n % mix.length];
          const v = sim.spawnVehicle(kind, st.x + d + (lane ? 3 : 0), st.z + lane, lane ? -Math.PI / 2 : Math.PI / 2);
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
      g.setCamera(Math.PI / 2, -0.05);
    });
    for (const tier of ['high', 'medium', 'low']) {
      await t.game((g, tier) => g.game.applySettings({ ...g.game.settings, quality: tier }, false), tier);
      await t.wait(2500);
      await t.measure(`street-${tier}`, 2500);
      await t.snap(`street-${tier}`);
      await t.shot(`street-${tier}`);
    }
    // Close to the first bus: its near version fills the frame.
    await t.game((g) => {
      const st = window.__street;
      window.__fixed = { pos: [st.x + 10, st.y + 1.6, st.z - 5], at: [st.x + 10, st.y + 1.6, st.z], fov: 70 };
    });
    for (const tier of ['high', 'medium', 'low']) {
      await t.game((g, tier) => g.game.applySettings({ ...g.game.settings, quality: tier }, false), tier);
      await t.wait(2000);
      await t.snap(`bus-near-${tier}`);
      await t.shot(`bus-near-${tier}`);
    }
    await t.game((g) => {
      g.game.applySettings({ ...g.game.settings, quality: 'high' }, false);
      const sim = g.sim;
      for (const v of [...sim.vehicles]) if (v.missionTag === 'street') sim.removeVehicle(v);
      if (sim.player.vehicle) sim.playerCtl.ejectPlayer(true);
      g.teleport(window.__stage.x, window.__stage.z);
    });
    await t.wait(1500);
  }

  if (PARTS.includes('clips')) {
    // A bus pulling through a junction: along the lane into the junction nearest the start, through its right turn, and
    // out along the cross street, by day, the camera on the corner's pavement.
    const ok = await t.game((g) => {
      const sim = g.sim;
      for (const v of [...sim.vehicles]) if (v.missionTag === 'look') sim.removeVehicle(v);
      const roads = sim.roads;
      const st = window.__street;
      let best = null;
      for (const lane of roads.gridLanes) {
        const node = roads.nodes[lane.to];
        if (!node || node.degree < 4) continue;
        const turn = lane.turns.find((q) => q.kind === 'right' && q.legal);
        if (!turn || lane.length < 40 || turn.to.length < 40) continue;
        const d = Math.hypot(node.x - st.x, node.z - st.z);
        if (!best || d < best.d) best = { d, lane, turn, node };
      }
      if (!best) return false;
      const pts = [];
      const { lane, turn, node } = best;
      pts.push([lane.ex - lane.dx * 35, lane.ez - lane.dz * 35]);
      for (let i = 0; i < turn.pts.length; i += 2) pts.push([turn.pts[i], turn.pts[i + 1]]);
      pts.push([turn.to.sx + turn.to.dx * 35, turn.to.sz + turn.to.dz * 35]);
      const segs = [];
      let len = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, z0] = pts[i];
        const [x1, z1] = pts[i + 1];
        const l = Math.hypot(x1 - x0, z1 - z0);
        if (l < 1e-3) continue;
        segs.push({ x: x0, z: z0, dx: (x1 - x0) / l, dz: (z1 - z0) / l, l });
        len += l;
      }
      for (const v of [...sim.vehicles]) if (Math.hypot(v.pos.x - node.x, v.pos.z - node.z) < 80) sim.removeVehicle(v);
      const v = sim.spawnVehicle('bus', segs[0].x, segs[0].z, Math.atan2(segs[0].dx, segs[0].dz), 0x2e86c1);
      v.persistent = true;
      v.missionTag = 'look';
      const c = sim.spawnCharacter('civilian', node.x + 30, node.z + 30);
      c.owner = 'mission';
      c.persistent = true;
      sim.seat(c, v, 0);
      window.__movers = [{ v, segs, len, s: 0, speed: 6 }];
      // The corner on the inside of the turn, 1.7 m up on the pavement, looking at the junction's middle.
      const ox = -lane.dz;
      const oz = lane.dx;
      const cx = node.x + (lane.dx * -1 - ox) * (node.halfX + 3);
      const cz = node.z + (lane.dz * -1 - oz) * (node.halfZ + 3);
      window.__fixed = { pos: [cx, sim.world.groundHeight(cx, cz) + 1.7, cz], at: [node.x, sim.world.groundHeight(node.x, node.z) + 1.4, node.z], fov: 70 };
      g.teleport(node.x + 60, node.z + 60);
      window.__fixed.pos[1] = sim.world.groundHeight(cx, cz) + 1.7;
      return true;
    });
    t.note(`clip bus-junction ${ok ? 'start' : 'skipped'} ${at()}`);
    if (ok) {
      await t.wait(14000);
      await t.shot('clip-bus-junction-end');
      t.note(`clip bus-junction end ${at()}`);
    }
    // A fire engine and then an ambulance passing along the street at dusk with their lights on, the camera on the
    // pavement.
    await t.game((g) => {
      const sim = g.sim;
      window.__movers = [];
      for (const v of [...sim.vehicles]) if (v.missionTag === 'look') sim.removeVehicle(v);
      g.setTime(20.5);
      const st = window.__street;
      const segs = [{ x: st.x - 60, z: st.z, dx: 1, dz: 0, l: 120 }];
      const movers = [];
      for (const [kind, lag] of [['firetruck', 0], ['ambulance', 28]]) {
        const v = sim.spawnVehicle(kind, st.x - 60 - lag, st.z, Math.PI / 2);
        v.persistent = true;
        v.missionTag = 'look';
        v.lights = 'on';
        const c = sim.spawnCharacter('civilian', st.x + 30, st.z + 30);
        c.owner = 'mission';
        c.persistent = true;
        sim.seat(c, v, 0);
        movers.push({ v, segs, len: 120 + lag, s: -lag, speed: 11 });
      }
      // (A negative distance waits before the start.)
      for (const m of movers) m.segs = [{ ...segs[0], x: segs[0].x - (m.s < 0 ? -m.s : 0) }];
      for (const m of movers) {
        m.len = 120 + (m.s < 0 ? -m.s : 0);
        m.s = 0;
      }
      window.__movers = movers;
      window.__fixed = { pos: [st.x, st.y + 1.6, st.z - 6.5], at: [st.x - 6, st.y + 1.3, st.z], fov: 65 };
      g.teleport(st.x + 80, st.z - 40);
    });
    t.note(`clip service-pass start ${at()}`);
    await t.wait(4500);
    await t.shot('clip-service-pass-firetruck');
    await t.wait(2600);
    await t.shot('clip-service-pass-ambulance');
    await t.wait(5000);
    t.note(`clip service-pass end ${at()}`);
    await t.game((g) => {
      window.__movers = [];
      g.setTime(11);
    });
  }
  await t.snap('end');
}
