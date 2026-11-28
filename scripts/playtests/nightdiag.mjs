// Finds what blacks a High frame at the beach at 19:00: the frame's mean with each night addition hidden in turn.
export default async function (t) {
  await t.boot();
  await t.newGame();
  await t.game((g) => {
    g.godMode(true);
    g.setClockRate(0);
    g.setTime(19);
    g.setWeather('clear', { instant: true });
    g.game.applySettings({ ...g.game.settings, quality: 'high' }, false);
    g.teleport(540, 10);
    g.setCamera(-Math.PI / 2, 0.14);
  });
  await t.wait(3000);
  const rows = [];
  const mean = async (label) => {
    await t.wait(600);
    const s = await t.game((g) => g.samplePixels());
    rows.push(`${label}: mean ${s.mean.toFixed(1)} colours ${s.colors}`);
    await t.shot(label);
  };
  await mean('all');
  rows.push(JSON.stringify(await t.game((g) => {
    const c = g.game.renderer.city.cityLights;
    const h = c.halos;
    let parentsVisible = true;
    for (let o = c.group; o; o = o.parent) parentsVisible &&= o.visible;
    return { group: c.group.visible, parentsVisible, halos: h.visible, pools: c.pools.visible, haloCount: h.geometry.getAttribute('position').count, poolCount: c.pools.count, night: h.material.uniforms.uNight.value, occ: h.material.uniforms.uOccupancy.value, ppm: h.material.uniforms.uPixelsPerMetre.value, tier: g.game.renderer.currentQuality, programs: g.game.renderer.renderer.info.programs.map((p) => p.name).filter((n) => /city|halo|pool/.test(n)) };
  })));
  const groups = ['city-halos', 'city-pools', 'architectural-trim', 'facade-', 'storefronts', 'street-lighting', 'light-sprites'];
  for (const name of groups) {
    await t.game((g, n) => {
      g.game.renderer.scene.traverse((o) => {
        if (o.name.startsWith(n)) for (const m of [o.material].flat()) if (m) (m.userData.__hid ??= m.visible), (m.visible = false);
      });
    }, name);
    await mean(`no-${name}`);
    await t.game((g, n) => {
      g.game.renderer.scene.traverse((o) => {
        if (o.name.startsWith(n)) for (const m of [o.material].flat()) if (m && m.userData.__hid !== undefined) (m.visible = m.userData.__hid), delete m.userData.__hid;
      });
    }, name);
  }
  await t.game((g) => (g.game.renderer.streetLighting.group.visible = false));
  await mean('no-lamp-spots');
  await t.game((g) => (g.game.renderer.streetLighting.group.visible = true));
  for (const h of [21, 2]) {
    await t.game((g, a) => g.setTime(a), h);
    await mean(`all-${h}`);
  }
  // At 02:00 from the shallows (black there on High as well), with the city lights hidden and shown.
  const x = await t.game((g) => Math.max(...g.sim.world.layout.vLines.map((l) => l.pos)) + 90);
  await t.game((g, a) => {
    g.teleport(a, -30);
    g.setCamera(-Math.PI / 2 + 0.05, 0.16);
  }, x);
  await t.wait(2000);
  await mean('shallows-02');
  await t.game((g) => (g.game.renderer.city.cityLights.group.visible = false));
  await mean('shallows-02-no-city-lights');
  await t.game((g) => (g.game.renderer.city.cityLights.group.visible = true));
  await t.game((g) => g.game.applySettings({ ...g.game.settings, quality: 'medium' }, false));
  await t.wait(2000);
  await mean('shallows-02-medium');
  t.note(rows.join('\n'));
}
