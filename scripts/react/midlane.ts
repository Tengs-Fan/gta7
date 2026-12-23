// Rush-hour traffic behind a car left standing in the middle of a street lane, the scene of
// tests/unit/traffic_midlane_regression.test.ts over many seeds: who stood over 20 s within 130 m, and for how long.
//
// And how fast the traffic is on the whole (--clear: without that car), with the standard error over the seeds.
//
//   npx tsx scripts/react/midlane.ts [--seeds 1,2,3] [--game] [--watch] [--clear] [--off buses,crowd] [--trace]

import { neutralInput } from '../../src/sim/input';
import { Sim } from '../../src/sim/sim';
import { StaticWorld } from '../../src/world/staticWorld';
import { arg, DT, mean, median, nums, setOnFoot } from './common';

const seeds = nums(arg('seeds', '1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20'));
const game = process.argv.includes('--game');
const watch = process.argv.includes('--watch');
const trace = process.argv.includes('--trace');
const off = arg('off', '').split(',').filter(Boolean);
const worst: number[] = [];
const counts: number[] = [];
let cars = 0;
let moving = 0;
let n60 = 0;
const pace: number[] = [];
for (const seed of seeds) {
  const sim = new Sim({ world: new StaticWorld(), ambient: true, police: false, seed, startHour: 17, ...(game ? { streetCrime: true, serviceVehicles: true } : {}) });
  if (watch) {
    // Somebody keeps his eyes on every car that stands: none of them may simply go.
    const seen = sim.isVisible.bind(sim);
    sim.isVisible = (x, y, z, far) => sim.vehicles.some((v) => v.stuckTime > 5 && v.pos.x === x && v.pos.z === z) || seen(x, y, z, far);
  }
  for (const k of off) (sim.streetCrime as unknown as Record<string, boolean>)[k] = false;
  const n = sim.roads.node(4, 7);
  const lane = sim.roads.lanes.find((l) => l.from === n.id)!;
  const car = sim.spawnVehicle('sedan', lane.sx + lane.dx * lane.length * 0.5, lane.sz + lane.dz * lane.length * 0.5, lane.heading);
  car.usedByPlayer = true;
  if (process.argv.includes('--clear')) sim.removeVehicle(car);
  let sum = 0;
  let n1 = 0;
  const x = n.x + n.halfX + 3;
  const z = n.z + n.halfZ + 3;
  setOnFoot(sim, x, z);
  let yaw = 0;
  const stuck = new Map<number, number>();
  const told = new Set<number>();
  for (let f = 0; f < 180 * 60; f++) {
    sim.player.pos.x = x;
    sim.player.pos.z = z;
    yaw += 0.15 / 60;
    const d = { x: Math.sin(yaw), y: -0.1, z: Math.cos(yaw) };
    sim.update(DT, { ...neutralInput(), cameraYaw: yaw, aimDir: d, aimOrigin: { x: x - d.x * 4.3, y: sim.player.pos.y + 2.6, z: z - d.z * 4.3 } });
    for (const v of sim.vehicles) {
      if (v.removed || !v.ai || !v.driver || v.driver.isPlayer || v.destroyed || Math.hypot(v.pos.x - x, v.pos.z - z) > 130) continue;
      if (f % 60 === 0) { cars++; sum += v.speed; n1++; if (Math.hypot(v.vel.x, v.vel.z) > 1) moving++; }
      if (v.stuckTime > 20) stuck.set(v.id, Math.max(stuck.get(v.id) ?? 0, v.stuckTime));
      if (trace && v.stuckTime > 12 && !told.has(v.id)) {
        told.add(v.id);
        const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
        const rel = (p: { x: number; z: number }) => `${((p.x - v.pos.x) * fx + (p.z - v.pos.z) * fz).toFixed(1)} on, ${((p.x - v.pos.x) * fz - (p.z - v.pos.z) * fx).toFixed(1)} over`;
        const ahead = (p: { x: number; z: number }, r: number) => { const a = (p.x - v.pos.x) * fx + (p.z - v.pos.z) * fz; return a > 0 && a < r && Math.abs((p.x - v.pos.x) * fz - (p.z - v.pos.z) * fx) < 4; };
        const vs = sim.vehicles.filter((o) => o !== v && !o.removed && ahead(o.pos, 16)).map((o) => `${o.id}${o === car ? ' THE CAR' : ''} ${o.kind} ${rel(o.pos)} driver ${o.driver ? 'in' : 'none'} stuck ${o.stuckTime.toFixed(0)}`);
        const cs = sim.characters.filter((c) => !c.vehicle && !c.removed && ahead(c.pos, 12)).map((c) => `${c.id} ${c.brain?.mode} ${(c as { act?: string }).act ?? ''} ${rel(c.pos)} ${c.speed.toFixed(1)} m/s`);
        console.log(`  ${(f / 60).toFixed(0)}s ${v.id} ${v.kind} at ${v.pos.x.toFixed(0)},${v.pos.z.toFixed(0)}: cars [${vs.join(' | ')}] people [${cs.join(' | ')}]`);
      }
    }
  }
  worst.push(Math.max(0, ...stuck.values()));
  counts.push(stuck.size);
  pace.push(sum / n1);
  if (Math.hypot(car.pos.x - (lane.sx + lane.dx * lane.length * 0.5), car.pos.z - (lane.sz + lane.dz * lane.length * 0.5)) > 1) n60++;
  if (trace) console.log(`seed ${seed}: ${[...stuck].map(([k, s]) => `${k} ${s.toFixed(0)}s`).join(', ') || 'nobody'}`);
}
console.log(`seeds with somebody over 20 s ${counts.filter((c) => c > 0).length} of ${seeds.length}; drivers over 20 s ${counts.reduce((a, b) => a + b, 0)}; worst: median ${median(worst).toFixed(0)} s, mean ${mean(worst).toFixed(0)}, max ${Math.max(...worst).toFixed(0)}; ${(100 * moving / cars).toFixed(0)} % of cars moving, ${(cars / 180 / seeds.length).toFixed(1)} about; car shoved ${n60}; per seed ${worst.map((w) => w.toFixed(0)).join(' ')}`);
const sd = Math.sqrt(mean(pace.map((p) => (p - mean(pace)) ** 2)));
console.log(`speed of all, standing or not (m/s): ${mean(pace).toFixed(2)} +- ${(sd / Math.sqrt(pace.length - 1)).toFixed(2)}`);
