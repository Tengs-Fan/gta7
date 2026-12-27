// A fast localhost boot used to hide the fallback to the old box-shaped cars.
// GTA7_COLD_MBPS=2 node scripts/playtest.mjs --script scripts/playtests/cold-load.mjs --out /tmp/gta7-cold
export default async function (t) {
  const mbps = Number(process.env.GTA7_COLD_MBPS ?? 12);
  if (!(mbps > 0 && Number.isFinite(mbps))) throw new Error('Expected a positive speed in Mbps');
  const { page, report } = t;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false, latency: 25, downloadThroughput: mbps * 125_000, uploadThroughput: -1,
  });
  await page.addInitScript(() => localStorage.setItem('gta7.settings.v1', JSON.stringify({ quality: 'high', resolutionScale: 1 })));
  await t.boot({}, 230_000);
  await cdp.detach();
  report.boot = await t.game(g => {
    const library = g.ext.assets;
    return {
      build: document.querySelector('script[type=module]').src.split('/').pop(),
      titleMs: Math.round(performance.now()),
      cars: library.ids().filter(id => id.startsWith('veh.car.')).length,
      ...library.report(),
    };
  });
  report.boot.mbps = mbps;
  await t.newGame();
  await t.game(g => {
    g.setClockRate(0);
    g.setTime(19.6);
    g.setWeather('clear', { instant: true });
    g.setWeather({ wet: 1 });
    g.place(282, -156.7);
    g.spawnVehicle('sports');
    g.place(282, -156.7, -1.8);
    g.game.renderer.cameraCtl.reset(g.sim);
    g.setCamera(-1.8, -0.1);
  });
  await t.wait(600);
  await t.shot('club-orbit');
  // A downloaded file alone doesn't prove the car picked up that model.
  const body = await t.game(g => g.game.renderer.vehicleViews.get(g.sim.player.vehicle.id)?.kindAssets.model?.id ?? null);
  report.boot.body = body;
  const { cars, loaded, manifest, ms, timedOut } = report.boot;
  console.log({ mbps, cars, loaded, manifest, ms, body });
  if (!manifest || loaded !== manifest || timedOut || body !== 'veh.car.sports') throw new Error('Cold start lost detail');
  if (report.errors.length) throw new Error('See report.json for console messages');
}
