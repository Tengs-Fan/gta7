// The cost of one Sim.update in a busy street (the opening's, noon), calm, in a shootout and in a three-star chase:
// the median and the 95th percentile, best of `--runs` runs to keep other processes out of it.
//
//   npx tsx scripts/react/steptime.ts [--runs 3] [--off] [--without pavements,...] [--at x,z]

import { neutralInput } from '../../src/sim/input';
import { arg, DT, footCam, gameSim, setOnFoot } from './common';

const runs = Number(arg('runs', '3'));
const without = process.argv.includes('--off') ? ['panic', 'pursuit', 'crowd'] : arg('without', '').split(',').filter(Boolean);
const [atX, atZ] = arg('at', '-44.8,-278.2').split(',').map(Number) as [number, number];
for (const scene of ['calm', 'shootout'] as const) {
  let best = [Infinity, Infinity, Infinity, Infinity];
  for (let r = 0; r < runs; r++) {
    const sim = gameSim(3);
    for (const k of without) if (k in sim.streetCrime) (sim.streetCrime as unknown as Record<string, boolean>)[k] = false;
    sim.cheats.godMode = true;
    sim.missions.noBust = true;
    setOnFoot(sim, atX, atZ);
    sim.populate();
    for (let t = 0; t < 10; t += DT) sim.update(DT, footCam(sim, 0, {}, neutralInput()));
    if (scene === 'shootout') {
      sim.player.inventory.give('rifle', 9000);
      sim.player.inventory.current = 'rifle';
      sim.player.inventory.infinite = true;
      sim.wanted.setLevel(3);
    }
    const ms: number[] = [];
    for (let i = 0; i < 2400; i++) {
      const fire = scene === 'shootout' && i % 120 < 60;
      const input = footCam(sim, Math.floor(i / 600), scene === 'shootout' ? { aim: true, fire, firePressed: fire && i % 10 === 0 } : {}, neutralInput());
      const t0 = performance.now();
      sim.update(DT, input);
      ms.push(performance.now() - t0);
    }
    const mean = ms.reduce((a, b) => a + b, 0) / ms.length;
    ms.sort((a, b) => a - b);
    const got = [mean, ms[1200]!, ms[2280]!, ms[2388]!];
    if (got[0]! < best[0]!) best = got;
  }
  console.log(`${scene.padEnd(9)} mean ${best[0]!.toFixed(3)} ms, median ${best[1]!.toFixed(3)}, p95 ${best[2]!.toFixed(3)}, p99.5 ${best[3]!.toFixed(3)}`);
}
