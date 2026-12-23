// Who shoots the player's car to pieces at a star level: officers of a road block, the crews of cars that stopped, or
// others; from how far, and how fast he was going. (Follows `chase.ts --mode survive`.)
import { fleeBot, startLane } from '../../tests/unit/r2_police_helpers';
import { placeInCar } from '../../tests/unit/helpers';
import { arg, DT, gameSim, nums } from './common';

const level = Number(arg('level', '3'));
const by: Record<string, number> = {};
const seeds = nums(arg('seeds', '1,2,3,4,5,6'));
for (const seed of seeds) {
  const sim = gameSim(seed);
  sim.missions.noBust = true;
  const lane = startLane(sim, seed);
  const car = sim.spawnVehicle('sports', lane.sx + lane.dx * 10, lane.sz + lane.dz * 10, lane.heading);
  placeInCar(sim, car);
  sim.populate();
  const bot = fleeBot(sim, car, 80 / 3.6);
  sim.wanted.setLevel(level);
  const hurt = sim.combat.damageVehicle.bind(sim.combat);
  sim.combat.damageVehicle = (v, amount, attacker, kind) => {
    const was = v.health;
    hurt(v, amount, attacker, kind);
    if (v !== car || kind !== 'bullet' || !attacker || attacker.vehicle) return;
    const c = attacker.brain?.car;
    const who = c && sim.roadblocks.isParked(c) ? 'road block' : c ? 'crew' : 'no car';
    const d = Math.hypot(attacker.pos.x - car.pos.x, attacker.pos.z - car.pos.z);
    const k = `${who}, he ${car.speed < 3 ? 'stands' : 'drives'}, ${d < 15 ? 'under 15' : d < 35 ? '15 to 35' : 'over 35'} m`;
    by[k] = (by[k] ?? 0) + was - v.health;
  };
  for (let i = 0; i < 60 * 90 && !car.burning && !car.destroyed && sim.player.alive; i++) sim.update(DT, bot(DT));
}
for (const [k, v] of Object.entries(by).sort((a, b) => b[1] - a[1])) console.log(`${(v / seeds.length).toFixed(0).padStart(5)}  ${k}`);
