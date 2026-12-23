import { it } from 'vitest';
import { input, step } from './helpers';
import { missionSpots } from '../../src/sim/missions/spots';
import { gameSim, routeBot } from './story2_bots';
import { drive, table } from './story2_runs';
import { robTheBank, toTheCar } from './bank_bot';
it('escape', () => {
  const rows = [];
  const from = Number(process.env.FROM ?? 1);
  for (let seed = from; seed < from + Number(process.env.N ?? 12); seed++) {
    const sim = gameSim('big_score', seed);
    sim.missions.start('big_score', process.env.FULL ? {} : { resume: 1 });
    if (process.env.FULL) robTheBank(sim);
    step(sim, 1 / 60);
    const s = missionSpots(sim.world);
    const car = sim.missions.active!.vehicles[0]!;
    const walk = toTheCar(sim, car);
    const t0 = sim.time;
    while (!sim.player.vehicle && sim.player.alive && sim.time - t0 < 25) sim.update(1 / 60, walk());
    const into = sim.time - t0;
    const r = drive(sim, seed, t0, 300, (v) => {
      const bot = routeBot(sim, v, () => s.marina);
      // Straight out of the alley first, as anybody would; the bot knows only roads.
      return () => (v.pos.x > 32 && v.pos.x < 38 && v.pos.z > -160 && v.pos.z < -130 ? input({ throttle: 1 }) : bot());
    }, () => into);
    rows.push(r); const p = sim.playerPos();
    console.log('#', seed, r.outcome, r.seconds.toFixed(0), r.where, r.cause, 'in car', into.toFixed(1), 'car', car.health.toFixed(0), 'hp', sim.player.health.toFixed(0), 'at', p.x.toFixed(0), p.z.toFixed(0), 'stars', sim.wanted.level);
  }
  console.log(table(rows));
}, 900000);
