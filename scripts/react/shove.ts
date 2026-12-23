// A car in traffic pushed along by the player's at 30, 50 and 80 km/h for 15 s: how soon its driver honks and does
// something about it, what, and whether he gets away from the bonnet.
//
//   npx tsx scripts/react/shove.ts [--seeds 1,2,...] [--off]

import { placeInCar } from '../../tests/unit/helpers';
import { neutralInput } from '../../src/sim/input';
import { arg, DT, f1, gameSim, mean, median, nums } from './common';

const seeds = nums(arg('seeds', '1,2,3,4,5,6,7,8,9,10,11,12'));
for (const kmh of [30, 50, 80]) {
  const horn: number[] = [];
  const acts: number[] = [];
  const free: number[] = [];
  const out: number[] = [];
  let gotOut = 0;
  let hurt = 0;
  const moves: Record<string, number> = {};
  for (const seed of seeds) {
    const sim = gameSim(seed, 12, { ambient: false });
    if (process.argv.includes('--off')) sim.shoved.update = () => {};
    const lanes = sim.roads.gridLanes.filter((l) => l.line.avenue && l.length > 80);
    const lane = lanes[(seed * 7) % lanes.length]!;
    const at = (s: number) => [lane.sx + lane.dx * s, lane.sz + lane.dz * s] as const;
    const car = sim.spawnVehicle('muscle', ...at(6), lane.heading);
    placeInCar(sim, car);
    const v = sim.spawnVehicle('sedan', ...at(6 + car.halfL * 2 + 0.8), lane.heading);
    // Characters' ids decide the temperament: a different one each seed.
    for (let i = 0; i < seed; i++) sim.removeCharacter(sim.spawnCharacter('civilian', 0, 0));
    const driver = sim.addDriver(v, 'civilian', 'traffic');
    v.owner = 'traffic';
    for (const o of [car, v]) {
      o.vel.x = (lane.dx * kmh) / 3.6;
      o.vel.z = (lane.dz * kmh) / 3.6;
    }
    let honked = -1;
    let acted = -1;
    let clear = -1;
    let wide = 0;
    sim.events.on('horn', (e) => {
      if (e.vehicle === v && honked < 0) honked = sim.time;
    });
    const t0 = sim.time;
    const health = v.health;
    for (let t = 0; t < 15; t += DT) {
      const dx = v.pos.x - car.pos.x;
      const dz = v.pos.z - car.pos.z;
      // He keeps his nose on it as long as it is within reach ahead of him.
      const off = Math.atan2(dx, dz) - car.heading;
      const e = Math.atan2(Math.sin(off), Math.cos(off));
      const reach = Math.abs(e) < 0.9 && Math.hypot(dx, dz) < 14;
      sim.update(DT, { ...neutralInput(), cameraYaw: car.heading, steer: reach ? Math.max(-1, Math.min(1, -e * 3)) : 0, throttle: car.speed < kmh / 3.6 + 1 ? 1 : 0.25 });
      if (acted < 0 && (v.ai?.manoeuvre || sim.panic.frightened(driver) || driver.vehicle !== v)) {
        acted = sim.time;
        const what = sim.panic.frightened(driver) ? 'runs for it' : { stop: 'brakes', swerve: 'swerves', aside: 'pulls over' }[v.ai?.manoeuvre?.kind as 'stop'] ?? 'other';
        moves[what] = (moves[what] ?? 0) + 1;
      }
      if (clear < 0 && (Math.hypot(dx, dz) > 11 || Math.abs(dx * Math.cos(car.heading) - dz * Math.sin(car.heading)) > 2.1)) clear = sim.time;
      wide = Math.max(wide, Math.abs((v.pos.x - lane.sx) * lane.dz - (v.pos.z - lane.sz) * lane.dx) * (Math.abs(t) < 6 ? 1 : 0));
      if (driver.vehicle !== v && driver.alive) {
        gotOut++;
        break;
      }
    }
    if (honked >= 0) horn.push(honked - t0);
    if (acted >= 0) acts.push(acted - t0);
    if (clear >= 0) free.push(clear - t0);
    out.push(wide);
    hurt += health - v.health;
  }
  console.log(`${kmh} km/h | honks ${horn.length}/${seeds.length} after ${f1(median(horn))} s | does something ${acts.length}/${seeds.length} after ${f1(median(acts))} s: ${Object.entries(moves).map(([k, n]) => `${k} ${n}`).join(', ') || '-'} | off the bonnet ${free.length}/${seeds.length} after ${f1(median(free))} s | furthest off his line in 6 s ${f1(mean(out))} m | got out ${gotOut} | damage to his car ${f1(hurt / seeds.length)}`);
}
