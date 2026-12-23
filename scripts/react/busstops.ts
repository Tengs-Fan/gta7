// Buses at the bus stops: the player stands by one for five minutes. How often one calls, how it stands (from the sign,
// from the kerb), how long, who gets on and off, and what the traffic behind it loses.
//
//   npx tsx scripts/react/busstops.ts [--seeds 1,2,...] [--off]

import { busStops } from '../../src/world/busStops';
import { neutralInput } from '../../src/sim/input';
import { arg, DT, f1, footCam, gameSim, mean, median, nums, setOnFoot } from './common';

const seeds = nums(arg('seeds', '1,2,3,4,5,6'));
const off = process.argv.includes('--off');
const stood: number[] = [];
const along: number[] = [];
const kerb: number[] = [];
const speeds: number[] = [];
const waits: number[] = [];
let passed = 0;
let got = 0;
const why: string[] = [];
for (const seed of seeds) {
  const sim = gameSim(seed);
  if (off) sim.streetCrime.buses = false;
  const stops = busStops(sim.world);
  const stop = stops[(seed * 5) % stops.length]!;
  setOnFoot(sim, stop.x - Math.sin(stop.rot) * 3, stop.z - Math.cos(stop.rot) * 3);
  sim.missions.noBust = true;
  sim.cheats.godMode = true;
  sim.populate();
  const at = new Map<object, number>();
  const seen = new Set<object>();
  const inBus = new Set<object>();
  for (let t = 0; t < 300; t += DT) {
    sim.update(DT, footCam(sim, 0, {}, neutralInput()));
    for (const v of sim.vehicles) {
      if (v.owner === 'traffic' && v.driver && Math.hypot(v.pos.x - stop.x, v.pos.z - stop.z) < 60) speeds.push(v.speed);
      if (v.kind !== 'bus') continue;
      if (!seen.has(v) && v.ai?.currentLane() === stop.lane) {
        seen.add(v);
        passed++;
      }
      if (v.atStop >= 0 && !at.has(v)) {
        at.set(v, t);
        const p = stops[v.atStop]!;
        along.push((p.x - v.pos.x) * p.lane.dx + (p.z - v.pos.z) * p.lane.dz - 4.76);
        kerb.push((p.x - v.pos.x) * -p.lane.dz + (p.z - v.pos.z) * p.lane.dx - v.halfW);
      } else if (v.atStop < 0 && at.has(v)) {
        stood.push(t - at.get(v)!);
        at.delete(v);
      }
      waits.push(v.stuckTime);
    }
    for (const c of sim.characters) if (c.vehicle?.kind === 'bus' && c.vehicle.driver !== c && !inBus.has(c)) { inBus.add(c); got++; }
  }
  why.push(`${sim.buses.called}`);
}
console.log(`buses that came down the stop's own lane ${passed} in ${seeds.length * 5} min | calls at any stop near him ${stood.length} (by seed ${why.join(' ')}) | stood ${f1(median(stood))} s (${f1(Math.min(...stood))} to ${f1(Math.max(...stood))}) | door short of the sign ${f1(Math.min(...along))} to ${f1(Math.max(...along))} m | its side to the sign ${f1(Math.min(...kerb))} to ${f1(Math.max(...kerb))} m | on and off ${got} | traffic within 60 m goes ${f1(mean(speeds) * 3.6)} km/h | longest a bus stood stuck ${f1(waits.reduce((a, b) => Math.max(a, b), 0))} s`);
