// Clips for the city at night, recorded with --video (the notes give each clip's start and end in seconds of the video):
// a brick facade panned past at 20 m and 80 m by day (the trim's antialiasing along cell edges), dusk falling over the
// skyline from the shallows with the clock run fast (18:30 to 21:30 in 24 s), and a drive down a Downtown avenue at 22:00.
//
//   node scripts/playtest.mjs --video --script scripts/playtests/nightclips.mjs --out /tmp/nightclips

export default async function (t) {
  // Seconds into the video (it starts with the page; a batch run sets the start for all its scripts).
  const t0 = globalThis.__nightVideoT0 ?? Date.now();
  const at = () => ((Date.now() - t0) / 1000).toFixed(1);
  const marks = [];
  await t.boot();
  await t.newGame();
  await t.game((g) => {
    g.godMode(true);
    g.setClockRate(0);
    g.setTime(11);
    g.setWeather('clear', { instant: true });
    g.game.applySettings({ ...g.game.settings, quality: 'high' }, false);
  });
  await t.wait(1500);

  // A brick facade from 20 m and from 80 m, the view panned slowly across it.
  const facade = await t.game((g) => {
    const L = g.sim.world.layout;
    const c = L.buildings.filter((b) => b.district === 'southgate' && b.style === 'brick' && b.groundSides.length > 0 && b.height > 14).sort((p, q) => p.id - q.id);
    const b = c[Math.floor(c.length / 2)];
    const r = b.rect;
    const side = b.groundSides[0];
    const n = { S: [0, 1], N: [0, -1], E: [1, 0], W: [-1, 0] }[side];
    const w = { S: [(r.minX + r.maxX) / 2, r.maxZ], N: [(r.minX + r.maxX) / 2, r.minZ], E: [r.maxX, (r.minZ + r.maxZ) / 2], W: [r.minX, (r.minZ + r.maxZ) / 2] }[side];
    return { w, n, h: b.height };
  });
  for (const d of [20, 80]) {
    const start = at();
    for (let k = 0; k <= 60; k++) {
      const s = (k / 60 - 0.5) * 12;
      await t.game(
        (g, a) => {
          const c = g.game.renderer.cameraCtl;
          c.__own ??= c.update.bind(c);
          const u = [-a.n[1], a.n[0]];
          const p = [a.w[0] + a.n[0] * a.d + u[0] * a.s, 1.7, a.w[1] + a.n[1] * a.d + u[1] * a.s];
          const l = [a.w[0] + u[0] * a.s, a.h * 0.55, a.w[1] + u[1] * a.s];
          c.update = (dt, sim, aim) => {
            c.__own(dt, sim, aim);
            c.camera.position.set(p[0], p[1], p[2]);
            c.camera.lookAt(l[0], l[1], l[2]);
            c.camera.updateMatrixWorld();
          };
        },
        { ...facade, d, s },
      );
      await t.wait(80);
    }
    marks.push(`brick-${d}m ${start}-${at()}`);
  }
  await t.game((g) => (g.game.renderer.cameraCtl.update = g.game.renderer.cameraCtl.__own));

  // Dusk over the skyline from the shallows east of the city.
  const x = await t.game((g) => Math.max(...g.sim.world.layout.vLines.map((l) => l.pos)) + 90);
  await t.game((g, a) => {
    g.teleport(a.x, -30);
    g.setTime(18.5);
    g.setCamera(-Math.PI / 2 + 0.05, 0.16);
  }, { x });
  await t.wait(2500);
  const dusk = at();
  await t.game((g) => g.setClockRate(7.5));
  await t.wait(24000);
  await t.game((g) => g.setClockRate(0));
  marks.push(`dusk ${dusk}-${at()}`);

  // A drive down a Downtown avenue at 22:00.
  const start = await t.game((g) => {
    const L = g.sim.world.layout;
    const line = L.vLines.filter((l) => Math.abs(l.pos) < 160).sort((p, q) => Math.abs(p.pos) - Math.abs(q.pos))[0];
    return { x: line.pos + line.width / 4, z: 300 };
  });
  await t.game((g, a) => {
    g.setTime(22);
    g.teleport(a.x, a.z);
    g.spawnVehicle('sports', true);
    g.place(a.x, a.z, Math.PI);
    g.sim.populate?.();
  }, start);
  await t.wait(3000);
  const drive = at();
  await t.page.keyboard.down('KeyW');
  await t.wait(14000);
  await t.page.keyboard.up('KeyW');
  marks.push(`drive ${drive}-${at()}`);
  t.note(marks.join('\n'));
}
