// The weight of the player on foot (sim/characterPhysics.ts playerPush): he starts at once, takes a step or two to stop, and
// turns about on a foot; the walk key holds him to a walk. Everyone else moves as before.
import { describe, expect, it } from 'vitest';
import type { PlayerInput } from '../../src/sim/input';
import { neutralInput } from '../../src/sim/input';
import { WALK_SPEED } from '../../src/sim/player';
import { makeSim } from './helpers';

const DT = 1 / 60;
function runner() {
  const sim = makeSim();
  const p = sim.player;
  p.heading = 0;
  const step = (over: Partial<PlayerInput>, n = 1) => {
    for (let i = 0; i < n; i++) sim.update(DT, { ...neutralInput(), aimDir: { x: 0, y: 0, z: 1 }, ...over });
  };
  /** Steps until `done`, how long it takes (s). */
  const until = (over: Partial<PlayerInput>, done: () => boolean): number => {
    let n = 0;
    while (!done() && n++ < 300) step(over);
    return n * DT;
  };
  return { sim, p, step, until };
}

describe('the player on foot', () => {
  it('moves within 50 ms of the key, and is at a run in about a quarter of a second', () => {
    const { p, step, until } = runner();
    const z = p.pos.z;
    step({ moveZ: 1 }, 3);
    expect(p.pos.z).toBeGreaterThan(z + 0.02);
    expect(p.speed).toBeGreaterThan(0.7);
    const t = until({ moveZ: 1 }, () => p.speed > 4.2);
    expect(t).toBeGreaterThan(0.1);
    expect(t).toBeLessThan(0.35);
  });

  it('takes a step or two to stop, more from a sprint, and next to none from a walk', () => {
    for (const [over, secs, metres] of [[{}, [0.25, 0.45], [0.45, 1]], [{ sprint: true }, [0.4, 0.65], [1.3, 2.4]], [{ walk: true }, [0.08, 0.25], [0.05, 0.25]]] as const) {
      const { p, step, until } = runner();
      step({ moveZ: 1, ...over }, 90);
      const z = p.pos.z;
      const t = until({}, () => p.speed < 0.05);
      expect(t).toBeGreaterThan(secs[0]);
      expect(t).toBeLessThan(secs[1]);
      expect(p.pos.z - z).toBeGreaterThan(metres[0]);
      expect(p.pos.z - z).toBeLessThan(metres[1]);
    }
  });

  it('turns about on a foot: he answers at once and is on his way back within half a second', () => {
    const { p, step, until } = runner();
    step({ moveZ: 1 }, 90);
    const v = p.vel.z;
    step({ moveZ: -1 }, 3);
    expect(p.vel.z).toBeLessThan(v - 0.6);
    const t = until({ moveZ: -1 }, () => p.vel.z < -3);
    expect(t).toBeGreaterThan(0.25);
    expect(t).toBeLessThan(0.6);
    // From a stand he has turned before he is at his full pace.
    const s = runner();
    const full = s.until({ moveZ: -1 }, () => s.p.speed > 4.2);
    expect(full).toBeLessThan(0.65);
    expect(Math.abs(Math.cos(s.p.heading) + 1)).toBeLessThan(0.05);
  });

  it('walks while the walk key is held, sprint before it', () => {
    const { p, step } = runner();
    step({ moveZ: 1, walk: true }, 60);
    expect(p.speed).toBeCloseTo(WALK_SPEED, 2);
    step({ moveZ: 1, walk: true, sprint: true }, 90);
    expect(p.speed).toBeCloseTo(7.4, 1);
  });

  it('leaves everyone else at the pace their paths are planned with', () => {
    const { sim } = runner();
    const c = sim.spawnCharacter('civilian', sim.player.pos.x + 3, sim.player.pos.z);
    c.brain = null;
    c.moveZ = 1;
    c.moveSpeed = 3;
    for (let i = 0; i < 6; i++) sim.update(DT, neutralInput());
    expect(c.speed).toBeCloseTo(3, 5);
  });
});
