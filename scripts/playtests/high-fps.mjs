// Same route, profile and measurements as the playable build's ?benchmark=high page.
// node scripts/playtest.mjs --script scripts/playtests/high-fps.mjs --size 1920x1080 --out /tmp/gta7-high
export default async function (t) {
  const { page } = t;
  await t.boot({ benchmark: 'high' });
  const panel = page.locator('.benchmark');
  await page.waitForFunction(() => ['ready', 'unsupported'].includes(document.querySelector('.benchmark')?.dataset.state));
  if (await panel.getAttribute('data-state') === 'unsupported') throw new Error(await panel.locator('.bench-machine').innerText());
  await panel.locator('[data-go]').click();
  await page.waitForFunction(() => ['complete', 'stopped'].includes(document.querySelector('.benchmark')?.dataset.state), null,
    { timeout: 280_000, polling: 500 });
  if (await panel.getAttribute('data-state') === 'stopped') throw new Error(await panel.locator('p').innerText());

  const { device, segments, build } = await panel.locator('[download]').evaluate(async a => (await fetch(a.href)).json());
  t.report.build = build;
  t.report.rssMB = await t.rss();
  t.report.segments.push(...segments.map(s => ({ ...s, fps: Math.round(s.avgFps), device })));
  await t.shot('high-results');
  console.log(device, build);
  console.table(segments.map(({ label, avgFps, p95ms, p99ms, worstMs, cpuP95ms, overBudget, metres, climbMetres, render }) =>
    ({ label, avgFps, p95ms, p99ms, worstMs, cpuP95ms, overBudget, metres, climbMetres, calls: render.calls, triangles: render.triangles })));
  console.table(segments.filter(s => s.driver).map(({ label, frames, driver }) => ({ label, frames, ...driver })));
  if (device.assets && (!device.assets.total || device.assets.loaded !== device.assets.total)) {
    throw new Error(`Reduced detail in ${build} · loaded ${device.assets.loaded} of ${device.assets.total} assets`);
  }
  const missing = ['kestrel-drive', 'kestrel-tram', 'kestrel-lodge', 'driver-east-elm', 'driver-narrows'].filter(label => !segments.some(s => s.label === label));
  if (missing.length) throw new Error('Missing High scenes in ' + build + ' — ' + missing.join(', '));
  const missed = segments.filter(s => !s.valid).map(s => s.problem ? s.label + ' — ' + s.problem : s.label);
  if (missed.length) throw new Error('Incomplete High scenes in ' + missed.join(', '));
  const under = segments.filter(s => s.avgFps < 30).map(s => s.label);
  if (under.length) throw new Error('Below 30 FPS on High in ' + under.join(', '));
}
