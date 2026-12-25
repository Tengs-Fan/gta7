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
  // Visit the pass before the harbour to include its first draw. Return east for a separate
  // drive on the bridge. Places with many lights are sampled both dry and in rain.
  for (const [label, x, z, yaw, hour, weather = 'clear'] of [
    ['hillcrest-dusk', 118, -292, Math.PI, 19.35],
    ['east-elm-day', 222, -162, -1.12, 14],
    ['east-elm-night', 222, -162, -1.12, 23],
    ['east-elm-rain', 222, -162, -1.12, 21, 'rain'],
    ['prairie-day', -909, -266, -2.12, 15],
    ['coyote-pass-drive', -1345, 82, -Math.PI / 2, 12],
    ['cedar-harbour', -2650, 116, -Math.PI / 2, 22],
    ['market-day', -2810, 119, Math.PI, 14],
    ['raven-head', -2740, -221, 0.24, 17],
    ['kiln-point', -2776, 400, 1.84, 14],
    ['tideglass-rain', -2514, 308, 1.91, 20, 'rain'],
    ['inside-passage', -2481, 298, Math.PI / 2, 21],
    ['narrows-drive', -2220, 118, -Math.PI / 2, 18],
  ]) {
    const drive = label.endsWith('-drive');
    await t.game((g, x, z, yaw, hour, drive, weather) => {
      if (!drive && g.sim.player.vehicle) g.sim.playerCtl.ejectPlayer(true);
      g.setWeather(weather, { instant: true });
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
    }, x, z, yaw, hour, drive, weather);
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
        const intervals = [], cpu = [];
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
          cpu.push(g.game.perf.frameMs);
        }
        intervals.sort((a, b) => a - b);
        cpu.sort((a, b) => a - b);
        const pct = (p, xs = intervals) => +xs[Math.ceil(p * xs.length) - 1].toFixed(2);
        return {
          frames: intervals.length, p50ms: pct(0.50), p95ms: pct(0.95), p99ms: pct(0.99),
          worstMs: pct(1), cpuP95ms: pct(0.95, cpu),
          // A 30 Hz interval can be reported as 33.4 ms after clock quantisation.
          overBudget: intervals.filter(ms => ms > 33.4).length,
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
