// Run against npm run preview with:
// node scripts/playtest.mjs --script scripts/playtests/high-fps.mjs --size 1920x1080 --out /tmp/gta7-high
// Compare report.json on the actual laptop GPUs. Keep the tab visible in headed mode.
export default async function (t) {
  // High must be selected before WebGL creates its multisampled drawing buffer.
  await t.page.addInitScript(() => {
    localStorage.setItem('gta7.settings.v1', JSON.stringify({ quality: 'high', resolutionScale: 1, weather: 'clear', fpsCap: 0 }));
  });
  await t.boot();
  await t.newGame();
  const device = await t.game((g) => {
    g.godMode();
    g.setClockRate(1);
    const r = g.game.renderer;
    const gl = r.renderer.getContext();
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      gpu: gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
      buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      viewport: [innerWidth, innerHeight],
      quality: r.currentQuality,
      software: r.software,
    };
  });
  console.log(device);
  if (device.software || device.quality !== 'high') throw new Error('High hardware graphics required: ' + JSON.stringify(device));

  const rows = [];
  for (const [label, x, z, yaw, hour] of [
    ['hillcrest-dusk', 118, -292, Math.PI, 19.35],
    ['east-elm-day', 222, -162, -1.12, 14],
    ['east-elm-night', 222, -162, -1.12, 23],
    ['cedar-harbour', -2650, 116, -Math.PI / 2, 22],
    ['narrows-drive', -2220, 118, -Math.PI / 2, 18],
    ['coyote-pass-drive', -1345, 82, -Math.PI / 2, 12],
  ]) {
    const drive = label.endsWith('-drive');
    await t.game((g, x, z, yaw, hour, drive) => {
      g.setTime(hour);
      g.setWanted(0);
      g.place(x, z, yaw);
      if (drive) {
        if (!g.sim.player.vehicle) g.spawnVehicle('sports');
        g.place(x, z, yaw);
      }
      g.game.renderer.cameraCtl.reset(g.sim);
      g.setCamera(yaw, -0.08);
      g.sim.populate();
    }, x, z, yaw, hour, drive);
    await t.wait(2000);
    if (drive) {
      await t.page.keyboard.down('KeyW');
      await t.wait(1000);
    }

    const ms = drive ? 8000 : 5000;
    // Sample completed game frames. A skipped browser callback or a long frame must count in full.
    const [segment, stats] = await Promise.all([
      t.measure(label, ms),
      t.game(async (g, duration) => {
        const intervals = [];
        const startX = g.sim.playerPos().x;
        let frame = g.game.frames;
        let elapsed = 0;
        while (elapsed < duration) {
          await new Promise(requestAnimationFrame);
          if (frame === g.game.frames) continue;
          frame = g.game.frames;
          const dt = g.game.perf.frameIntervalMs;
          elapsed += dt;
          intervals.push(dt);
        }
        intervals.sort((a, b) => a - b);
        const pct = (p) => +intervals[Math.ceil(p * intervals.length) - 1].toFixed(2);
        return {
          frames: intervals.length, p50ms: pct(0.50), p95ms: pct(0.95), p99ms: pct(0.99),
          avgFps: +(intervals.length * 1000 / elapsed).toFixed(2),
          westMetres: Math.round(startX - g.sim.playerPos().x),
        };
      }, ms),
    ]);
    if (drive) await t.page.keyboard.up('KeyW');
    Object.assign(segment, stats, { device });
    rows.push({ label, ...stats, calls: segment.render.calls, triangles: segment.render.triangles });
    if (drive && stats.westMetres < 100) throw new Error(label + ' interrupted. Check the scene and repeat the run.');
  }
  console.table(rows);
  const under = rows.filter(row => row.avgFps < 30).map(row => row.label);
  if (under.length) throw new Error('Below 30 FPS on High in ' + under.join(', '));
}
