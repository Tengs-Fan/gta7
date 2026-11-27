// One browser run for the night evidence: the night views (nightcity.mjs, narrowed by its NIGHTCITY_* variables), then
// the clips (nightclips.mjs) when NIGHTBATCH_CLIPS=1, and the busy street at 17:00 from eight headings for the black-frame
// check when NIGHTBATCH_NAN=1 (as round 9's nan-street.mjs). Run with --video when the clips are wanted.
import views from './nightcity.mjs';
import clips from './nightclips.mjs';

export default async function (t) {
  globalThis.__nightVideoT0 = Date.now();
  if (process.env.NIGHTBATCH_VIEWS !== '0') await views(t);
  if (process.env.NIGHTBATCH_NAN === '1') {
    await t.game((g) => {
      const c = g.game.renderer.cameraCtl;
      if (c.__own) c.update = c.__own;
      g.game.renderer.cameraCtl.baseFov = g.game.settings.fov;
      g.game.applySettings({ ...g.game.settings, quality: 'high' }, false);
      g.setClockRate(0);
      g.setTime(17);
      const p = g.sim.player;
      if (p.vehicle) g.sim.playerCtl.ejectPlayer(true);
      const b = g.poi('bank');
      g.teleport(b.x, b.z);
      g.sim.populate?.();
      g.setCamera(Math.PI / 2, -0.02);
    });
    await t.wait(7000);
    for (let k = 0; k < 8; k++) {
      await t.game((g, k) => g.setCamera((k * Math.PI) / 4, -0.02), k);
      await t.wait(500);
      await t.shot(`nan-street-yaw${k}`);
    }
  }
  if (process.env.NIGHTBATCH_CLIPS === '1') await clips(t);
}
