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
  await t.game((g) => g.setPost({ grade: false }));
  t.note(rows.join('\n'));
}
