// The city at night from fixed spots, so two builds compare shot for shot: the skyline from the beach and from the
// shallows east of the city (and each landmark's crown through a long lens), a Downtown street from the pavement and
// from a car, a Midtown brick street, Hillcrest's houses, the Docks and a view over the city from a Midtown roof, at
// 19:00, 21:00 and 02:00, on High, Medium and Low. Every shot is followed by a snapshot (draw calls and triangles in
// report.json); the notes list them as a table.
//
//   node scripts/playtest.mjs --script scripts/playtests/nightcity.mjs --out /tmp/nightcity
//
// NIGHTCITY_TIERS=high and NIGHTCITY_HOURS=21 narrow the run; NIGHTCITY_ONLY=beach,downtown-car shoots only those views.

const TIERS = process.env.NIGHTCITY_TIERS?.split(',') ?? ['high', 'medium', 'low'];
const HOURS = process.env.NIGHTCITY_HOURS?.split(',').map(Number) ?? [19, 21, 2];
const ONLY = process.env.NIGHTCITY_ONLY?.split(',') ?? null;

export default async function (t) {
  await t.boot();
  await t.newGame();
  await t.game((g) => {
    g.godMode(true);
    g.setClockRate(0);
    g.setTime(21);
    g.setWeather('clear', { instant: true });
  });
  await t.wait(1500);
  const rows = [];

  /** Out of any car, on foot at (x, z), on the ground or at height y. */
  const standAt = (x, z, y = null) =>
    t.game(
      (g, a) => {
        const p = g.sim.player;
        if (p.vehicle) g.sim.playerCtl.ejectPlayer(true);
        g.teleport(a.x, a.z);
        if (a.y !== null) {
          p.pos.y = a.y;
          p.vel.y = 0;
          g.game.renderer.cameraCtl.reset(g.sim);
        }
      },
      { x, z, y },
    );
  /** On the pavement before the street wall of the middle building of a district and style; returns the yaw facing it. */
  const stand = (district, style, n = 0) =>
    t.game(
      (g, a) => {
        const p = g.sim.player;
        if (p.vehicle) g.sim.playerCtl.ejectPlayer(true);
        const L = g.sim.world.layout;
        const cands = L.buildings.filter((b) => b.district === a.district && b.style === a.style && b.groundSides.length > 0 && b.rect.maxX - b.rect.minX > 8);
        cands.sort((p, q) => p.id - q.id);
        const b = cands[Math.floor(cands.length / 2) + a.n];
        const side = b.groundSides[0];
        const blk = L.blocks.find((k) => b.rect.minX >= k.rect.minX - 0.01 && b.rect.maxX <= k.rect.maxX + 0.01 && b.rect.minZ >= k.rect.minZ - 0.01 && b.rect.maxZ <= k.rect.maxZ + 0.01);
        const cx = (b.rect.minX + b.rect.maxX) / 2;
        const cz = (b.rect.minZ + b.rect.maxZ) / 2;
        const k = 2.6;
        const spot = {
          S: { x: cx, z: blk.rect.maxZ - k, yaw: Math.PI },
          N: { x: cx, z: blk.rect.minZ + k, yaw: 0 },
          E: { x: blk.rect.maxX - k, z: cz, yaw: -Math.PI / 2 },
          W: { x: blk.rect.minX + k, z: cz, yaw: Math.PI / 2 },
        }[side];
        g.teleport(spot.x, spot.z);
        return spot.yaw;
      },
      { district, style, n },
    );
  /** Pins the camera at `p` looking at `l` (after the controller's own update each frame), or frees it (null). */
  const pin = (p, l) =>
    t.game(
      (g, a) => {
        const c = g.game.renderer.cameraCtl;
        c.__own ??= c.update.bind(c);
        c.update = a.p
          ? (dt, sim, aim) => {
              c.__own(dt, sim, aim);
              c.camera.position.set(a.p[0], a.p[1], a.p[2]);
              c.camera.lookAt(a.l[0], a.l[1], a.l[2]);
              c.camera.updateMatrixWorld();
            }
          : c.__own;
      },
      { p, l },
    );
  const lens = (fov) => t.game((g, f) => (g.game.renderer.cameraCtl.baseFov = f ?? g.game.settings.fov), fov);

  /** Each view: a name and a function that puts the player and camera there (returns yaw and pitch). */
  const views = [
    ['beach', async () => {
      await standAt(540, 10);
      return [-Math.PI / 2, 0.14];
    }],
    ['shallows', async () => {
      const x = await t.game((g) => Math.max(...g.sim.world.layout.vLines.map((l) => l.pos)) + 90);
      await standAt(x, -30);
      return [-Math.PI / 2 + 0.05, 0.16];
    }],
    ['downtown-pave', async () => {
      const yaw = await stand('downtown', 'glassBlue');
      return [yaw + Math.PI / 2, 0.22];
    }],
    ['midtown-brick', async () => {
      const yaw = await stand('midtown', 'brick');
      return [yaw + Math.PI / 2, 0.1];
    }],
    ['hillcrest', async () => {
      const yaw = await stand('hillcrest', 'house', 2);
      return [yaw + Math.PI * 0.75, 0.08];
    }],
    ['docks', async () => {
      // From the pavement 22 m out from a warehouse's street wall and 18 m along it, looking back along the wall.
      const v = await t.game((g) => {
        const L = g.sim.world.layout;
        const c = L.buildings.filter((b) => b.district === 'docks' && b.style === 'warehouse' && b.groundSides.length > 0).sort((p, q) => p.id - q.id);
        const b = c[Math.floor(c.length / 2)];
        const r = b.rect;
        const side = b.groundSides[0];
        const n = { S: [0, 1], N: [0, -1], E: [1, 0], W: [-1, 0] }[side];
        const w = { S: [(r.minX + r.maxX) / 2, r.maxZ], N: [(r.minX + r.maxX) / 2, r.minZ], E: [r.maxX, (r.minZ + r.maxZ) / 2], W: [r.minX, (r.minZ + r.maxZ) / 2] }[side];
        const u = [-n[1], n[0]];
        return { p: [w[0] + n[0] * 22 + u[0] * 18, 1.7, w[1] + n[1] * 22 + u[1] * 18], l: [w[0] - u[0] * 6, 4, w[1] - u[1] * 6], x: w[0] + n[0] * 22, z: w[1] + n[1] * 22 };
      });
      await standAt(v.x, v.z);
      await pin(v.p, v.l);
      return [null, 0];
    }],
    ['rooftop', async () => {
      // From the roof of a Midtown block of 30 to 45 m, 1.7 m over its parapet, looking over the towers towards the city's middle.
      const v = await t.game((g) => {
        const L = g.sim.world.layout;
        const c = L.buildings.filter((b) => b.district === 'midtown' && b.roof === 'flat' && b.height > 30 && b.height < 45).sort((p, q) => Math.hypot((p.rect.minX + p.rect.maxX) / 2, (p.rect.minZ + p.rect.maxZ) / 2) - Math.hypot((q.rect.minX + q.rect.maxX) / 2, (q.rect.minZ + q.rect.maxZ) / 2));
        const b = c.find((q) => Math.hypot((q.rect.minX + q.rect.maxX) / 2, (q.rect.minZ + q.rect.maxZ) / 2) > 220) ?? c[c.length - 1];
        const x = (b.rect.minX + b.rect.maxX) / 2;
        const z = (b.rect.minZ + b.rect.maxZ) / 2;
        const d = Math.hypot(x, z);
        return { p: [x - (x / d) * 4, b.height + 2.3, z - (z / d) * 4], l: [0, 70, 0], x, z };
      });
      await standAt(v.x, v.z);
      await pin(v.p, v.l);
      return [null, 0];
    }],
    ['downtown-car', async () => {
      // A car stopped in a Downtown street, the chase camera behind it, looking along the street.
      const yaw = await stand('downtown', 'office');
      await t.game((g) => g.spawnVehicle('sedan', true));
      return [null, 0];
    }],
  ];

  for (const tier of TIERS) {
    await t.game((g, q) => g.game.applySettings({ ...g.game.settings, quality: q }, false), tier);
    await t.wait(1500);
    for (const [name, go] of views) {
      if (ONLY && !ONLY.includes(name)) continue;
      await pin(null, null);
      const [yaw, pitch] = await go();
      for (const h of HOURS) {
        await t.game((g, a) => {
          g.setTime(a.h);
          if (a.yaw !== null) g.setCamera(a.yaw, a.pitch);
        }, { h, yaw, pitch });
        await t.wait(1800);
        const label = `${tier}-${name}-${String(h).padStart(2, '0')}`;
        await t.shot(label);
        const s = await t.snap(label);
        rows.push(`${label}\tcalls ${s.render.calls}\ttris ${s.render.triangles}\tglows ${s.render.glows ?? '-'}\tfps ${s.fps}`);
      }
    }
    await pin(null, null);
    // The landmarks' crowns from the shallows through an 18-degree lens, on High.
    if (tier === 'high' && (!ONLY || ONLY.includes('crowns'))) {
      const lms = await t.game((g) => {
        const L = g.sim.world.layout;
        const cz = (b) => (b.rect.minZ + b.rect.maxZ) / 2;
        const hidden = (b) => L.buildings.some((o) => o !== b && o.rect.minX > b.rect.maxX && o.height >= b.height - 4 && Math.min(o.rect.maxZ, b.rect.maxZ) - Math.max(o.rect.minZ, b.rect.minZ) > 0.5 * (b.rect.maxZ - b.rect.minZ));
        const out = [];
        for (const b of L.buildings.filter((q) => (q.district === 'downtown' || q.district === 'midtown') && q.roof === 'flat' && q.tiers.length > 0).sort((p, q) => q.height - p.height || p.id - q.id)) {
          if (out.length === 4) break;
          if (out.some((o) => Math.abs(cz(o) - cz(b)) < 45) || hidden(b)) continue;
          out.push(b);
        }
        const east = Math.max(...L.vLines.map((l) => l.pos));
        return out.map((b) => ({ x: east + 90, z: cz(b), dist: east + 90 - (b.rect.minX + b.rect.maxX) / 2, roof: b.height }));
      });
      for (const [k, lm] of lms.entries()) {
        const kind = ['stepped', 'pyramid', 'crown', 'wedge'][k];
        await standAt(lm.x, lm.z);
        await lens(18);
        const aim = Math.atan2(lm.roof + 15 - 2, lm.dist) + 0.02;
        for (const h of HOURS) {
          await t.game((g, a) => {
            g.setTime(a.h);
            g.setCamera(-Math.PI / 2, a.aim);
          }, { h, aim });
          await t.wait(1800);
          const label = `${tier}-crown-${kind}-${String(h).padStart(2, '0')}`;
          await t.shot(label);
        }
        await lens(null);
      }
    }
  }
  t.note(rows.join('\n'));
}
