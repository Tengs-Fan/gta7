// How soon the police reach a player on foot at the opening kerb who keeps shooting: the first car within 60 m and the
// first officer on foot within 40 m, per level.
//
//   npx tsx scripts/react/response.ts [--seeds 1,2,...] [--off]

import { neutralInput } from '../../src/sim/input';
import { liveUnits } from '../../tests/unit/r2_police_helpers';
import { arg, DT, f1, footCam, gameSim, median, nums, setOnFoot } from './common';

const seeds = nums(arg('seeds', '1,2,3,4,5,6,7,8'));
for (const level of [2, 3, 5]) {
  const car: number[] = [];
  const cop: number[] = [];
  for (const seed of seeds) {
    const sim = gameSim(seed);
    if (process.argv.includes('--off')) Object.assign(sim.streetCrime, { panic: false, pursuit: false });
    sim.cheats.godMode = true;
    sim.missions.noBust = true;
    setOnFoot(sim, -44.8, -278.2);
    sim.populate();
    for (let t = 0; t < 10; t += DT) sim.update(DT, footCam(sim, 0, {}, neutralInput()));
    sim.player.inventory.give('rifle', 9000);
    sim.player.inventory.current = 'rifle';
    sim.wanted.setLevel(level);
    let c = 60;
    let o = 60;
    const p = sim.player.pos;
    for (let i = 0, t = 0; t < 60 && o === 60; i++, t = i * DT) {
      const fire = i % 120 < 50;
      sim.update(DT, footCam(sim, Math.floor(t / 4), { aim: true, fire, firePressed: fire && i % 10 === 0 }, neutralInput()));
      if (c === 60 && liveUnits(sim).some((v) => Math.hypot(v.pos.x - p.x, v.pos.z - p.z) < 60)) c = t;
      if (sim.characters.some((x) => x.isLaw && x.alive && x.state === 'normal' && Math.hypot(x.pos.x - p.x, x.pos.z - p.z) < 40)) o = t;
    }
    car.push(c);
    cop.push(o);
  }
  console.log(`${level} stars: car within 60 m after ${f1(median(car))} s (${car.map(f1).join(' ')}), officer on foot within 40 m after ${f1(median(cop))} s (${cop.map(f1).join(' ')})`);
}
