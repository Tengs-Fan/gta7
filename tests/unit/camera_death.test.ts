// The camera over a body (WASTED): its slow orbit keeps the lens clear of the walls beside it, with room for the shop fronts
// that stand out of them. Beside the shops at (-74.5, -114) a third of the picture was the inside of one.

import { expect, it } from 'vitest';
import { CameraController } from '../../src/render/camera';
import { Sim } from '../../src/sim/sim';
import { blocksCamera, makeRayHit } from '../../src/world/colliders';
import { world } from './helpers';

it('the death camera stays clear of the walls on every side while it circles a body by a shop', () => {
  const sim = new Sim({ world: world(), ambient: false, police: false, startHour: 12 });
  const me = sim.players[0]!;
  const p = sim.player;
  const hit = makeRayHit();
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    p.pos.x = -74.5;
    p.pos.z = -114;
    p.pos.y = sim.world.groundHeight(-74.5, -114, 1);
    me.deathKind = null;
    const ctl = new CameraController(16 / 9);
    ctl.mode = 'play';
    const cam = ctl.camera;
    ctl.reset(sim);
    ctl.yaw = yaw;
    ctl.update(1 / 60, sim, false);
    me.deathKind = 'wasted';
    let close = 99;
    for (let i = 0; i < 60 * 4.5; i++) {
      ctl.update(1 / 60, sim, false);
      if (i < 30) continue;
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * 2 * Math.PI;
        const c = cam.position;
        // (For the first two seconds it may still be coming out from between him and the wall, 0.5 m away.)
        if (sim.world.grid.raycast(c.x, c.y, c.z, Math.sin(a), 0, Math.cos(a), 3, hit, blocksCamera)) close = Math.min(close, hit.t + (i < 120 ? 0.1 : 0));
      }
      // And once it has come round to the open side, never on top of him.
      if (i >= 120) expect(cam.position.distanceTo(p.pos)).toBeGreaterThan(2);
    }
    expect(close, `from yaw ${yaw.toFixed(1)}`).toBeGreaterThan(0.4);
  }
});
