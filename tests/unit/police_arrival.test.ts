import { describe, expect, it } from 'vitest';
import { Sim } from '../../src/sim/sim';
import { StaticWorld } from '../../src/world/staticWorld';
import { streetPlan } from '../../src/world/streetPlan';
import { input, teleport } from './helpers';

const DT = 1 / 60;
const PLACES = 16;
const LONGEST = 45;

/** Saint-Azur's own plan, whichever project this runs in: on the straight grid the police keep their old rule. */
const world = () => new StaticWorld(undefined, streetPlan());

describe('the police on bent streets', () => {
  it('reach a man who stands on a pavement soon, and never appear before his eyes', () => {
    const w = world();
    const nodes = w.walk.nodes.filter((o) => Math.abs(o.x) < 480 && Math.abs(o.z) < 480 && w.isFree(o.x, o.z, 0.6));
    const took: number[] = [];
    const inView: string[] = [];
    let sent = 0;
    for (let k = 0; k < PLACES; k++) {
      const sim = new Sim({ world: world(), ambient: true, police: true, seed: k + 1 });
      sim.cheats.godMode = true;
      sim.missions.noBust = true;
      const o = nodes[Math.floor(((k * 0.6180339) % 1) * nodes.length)]!;
      teleport(sim, o.x, o.z);
      sim.wanted.setLevel(2);
      const p = sim.player.pos;
      let known = new Set(sim.vehicles);
      let t = 0;
      // Till an officer on foot has him in sight: from two stars a crew halts 22 m off and covers him from there.
      const covered = () => sim.characters.some((c) => c.isLaw && c.alive && c.state === 'normal' && Math.hypot(c.pos.x - p.x, c.pos.z - p.z) < 25 && sim.world.lineOfSight(c.pos.x, c.pos.y + 1.5, c.pos.z, p.x, p.y + 1.2, p.z));
      while (t < LONGEST && !covered()) {
        sim.update(DT, input());
        t += DT;
        for (const v of sim.vehicles) {
          if (known.has(v) || v.owner !== 'police') continue;
          sent++;
          if (sim.isVisible(v.pos.x, v.pos.y, v.pos.z)) inView.push(`place ${k}, ${t.toFixed(1)} s`);
        }
        known = new Set(sim.vehicles);
      }
      took.push(t);
    }
    took.sort((a, b) => a - b);
    console.log(`[arrival] median ${took[PLACES / 2]!.toFixed(1)} s, longest ${took[PLACES - 1]!.toFixed(1)} s, ${sent} cars sent`);
    expect(sent).toBeGreaterThanOrEqual(PLACES);
    expect(inView).toEqual([]);
    expect(took[PLACES / 2]!).toBeLessThan(16);
    // (One may lose them for good: he stands where nobody has seen him, and the stars fade.)
    expect(took.filter((x) => x >= LONGEST).length).toBeLessThanOrEqual(1);
  });
});
