// A chase as the player has it: a getaway bot at 60 or 120 km/h through the city's streets or round its outer
// avenues, at one to five stars. How many police cars are with him, where they came from, and how long it takes
// someone who drives well (turns off every few junctions) to lose each level.
//
//   npx tsx scripts/react/chase.ts [--mode near|lose] [--seeds 1,2,...] [--levels 1,2,3,4,5] [--off]

import type { Vehicle } from '../../src/sim/entities';
import type { Lane, Turn } from '../../src/world/roads';
import { fleeBot, liveUnits, startLane } from '../../tests/unit/r2_police_helpers';
import { placeInCar } from '../../tests/unit/helpers';
import { arg, DT, f1, f2, gameSim, mean, median, nums } from './common';

const mode = arg('mode', 'near');
const seeds = nums(arg('seeds', '1,2,3,4,5,6'));
const levels = nums(arg('levels', '1,2,3,4,5'));
const off = process.argv.includes('--off');
const SECONDS = Number(arg('seconds', '60'));

interface Run { near: number; tail: number; beside: number; ahead: number; two: number; lost: number; popIn: number; wrecks: number; blocks: number; caught: number }

function run(level: number, seed: number, kmh: number, road: 'city' | 'ring', turny: boolean, untilLost: boolean, seconds: number): Run {
  const sim = gameSim(seed);
  if (off) Object.assign(sim.streetCrime, { pursuit: false });
  sim.cheats.godMode = true;
  sim.missions.noBust = true;
  const L = sim.world.layout;
  const edge = (l: Lane) => (l.line.vertical ? l.line.pos === L.vLines[0]!.pos || l.line.pos === L.vLines[L.vLines.length - 1]!.pos : l.line.pos === L.hLines[0]!.pos || l.line.pos === L.hLines[L.hLines.length - 1]!.pos);
  const lanes = sim.roads.gridLanes.filter((l) => edge(l) && l.length > 60);
  const lane = road === 'ring' ? lanes[(seed * 7919) % lanes.length]! : startLane(sim, seed);
  const car = sim.spawnVehicle('sports', lane.sx + lane.dx * 10, lane.sz + lane.dz * 10, lane.heading);
  placeInCar(sim, car);
  sim.populate();
  car.vel.x = lane.dx * 14;
  car.vel.z = lane.dz * 14;
  const bot = fleeBot(sim, car, kmh / 3.6);
  const priv = bot.ai as unknown as { chooseTurn(l: Lane): Turn | null };
  const plain = priv.chooseTurn;
  let n = seed;
  if (road === 'ring') priv.chooseTurn = (l) => l.turns.find((t) => edge(t.to) && t.kind === 'straight') ?? l.turns.find((t) => edge(t.to)) ?? plain(l);
  else if (turny)
    priv.chooseTurn = (l) => {
      n++;
      const turns = l.turns.filter((t) => t.to.line.index >= 0);
      // Off to one side at every second junction, now left, now right.
      if (n % 2 === 0) {
        const t = turns.find((u) => u.kind === (n % 4 === 0 ? 'left' : 'right')) ?? turns.find((u) => u.kind !== 'straight');
        if (t) return t;
      }
      return plain(l);
    };
  bot.ai.resetPath();
  sim.wanted.setLevel(level);
  const seen = new Set<Vehicle>(sim.vehicles);
  const r: Run = { near: 0, tail: 0, beside: 0, ahead: 0, two: 0, lost: -1, popIn: 0, wrecks: 0, blocks: 0, caught: 0 };
  sim.events.on('roadblock', () => void r.blocks++);
  sim.events.on('vehicleDestroyed', (e) => {
    if (e.vehicle.spec.police) r.wrecks++;
  });
  let stood = 0;
  let loose = 0;
  let lock = 1;
  let samples = 0;
  let wanted = 0;
  for (let i = 0, t = 0; t < seconds; i++, t = i * DT) {
    if (sim.wanted.level === 0) {
      if (r.lost < 0) r.lost = t;
      if (untilLost) break;
    }
    if (!untilLost && i % 60 === 0 && sim.wanted.level > level) sim.wanted.setLevel(level);
    // Hemmed in, a player does not wait: back with the wheels turned, then forwards on the other lock, whatever is there.
    let cmd = bot(DT);
    stood = car.speed < 2 ? stood + DT : 0;
    if (stood > 1.2 && loose <= 0) {
      loose = 2.8;
      lock = -lock;
      stood = 0;
    }
    if (loose > 0) {
      loose -= DT;
      const back = loose > 1.5;
      cmd = { ...cmd, throttle: back ? 0 : 1, brake: back ? 1 : 0, steer: back ? lock : -lock, handbrake: false };
      if (loose <= 0) bot.ai.resetPath();
    }
    sim.update(DT, cmd);
    for (const v of sim.vehicles) {
      if (seen.has(v)) continue;
      seen.add(v);
      const d = Math.hypot(v.pos.x - car.pos.x, v.pos.z - car.pos.z);
      if (v.spec.police && v.driver && d < 180 && sim.isVisible(v.pos.x, 1, v.pos.z)) r.popIn++;
    }
    if (i % 15 === 0 && sim.wanted.level > 0) {
      wanted++;
      // Boxed in or crashed: counted as that, not as a chase.
      if (car.speed < 3) {
        r.caught++;
        if (process.argv.includes('--trace') && i % 60 === 0) {
          const b = (bot.ai as unknown as { blocker: { pos: { x: number; z: number }; kind?: string; owner?: string } | null; limiter: string });
          console.log(`  ${t.toFixed(0)} s stands at ${car.pos.x.toFixed(0)},${car.pos.z.toFixed(0)} ${b.limiter} ${b.blocker ? `${b.blocker.kind} ${b.blocker.owner}` : '-'} throttle ${car.controls.throttle.toFixed(2)} brake ${car.controls.brake.toFixed(2)} flat ${car.flat.filter(Boolean).length} health ${car.health.toFixed(0)}`);
        }
        continue;
      }
      samples++;
      const s = Math.max(car.speed, 1);
      const fx = car.speed > 3 ? car.vel.x / s : Math.sin(car.heading);
      const fz = car.speed > 3 ? car.vel.z / s : Math.cos(car.heading);
      let k = 0;
      let tail = false;
      let beside = false;
      let ahead = false;
      for (const v of liveUnits(sim)) {
        const dx = v.pos.x - car.pos.x;
        const dz = v.pos.z - car.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 80) continue;
        k++;
        const a = dx * fx + dz * fz;
        if (d < 45 && a < -4) tail = true;
        if (d < 14 && Math.abs(a) < 6) beside = true;
        if (a > 6 && v.speed > 2) ahead = true;
      }
      r.near += k;
      if (tail) r.tail++;
      if (beside) r.beside++;
      if (ahead) r.ahead++;
      if (k >= 2) r.two++;
    }
  }
  for (const k of ['near', 'tail', 'beside', 'ahead', 'two'] as const) r[k] /= Math.max(1, samples);
  r.caught /= Math.max(1, wanted);
  return r;
}

if (mode === 'near') {
  console.log('stars road km/h | cars within 80 m | on the tail  alongside  ahead  two or more | stars lost  pop-ins  police wrecks  road blocks  standing');
  for (const level of levels)
    for (const road of ['city', 'ring'] as const)
      for (const kmh of [60, 120]) {
        const rs = seeds.map((s) => run(level, s, kmh, road, false, false, SECONDS));
        const m = (k: keyof Run) => mean(rs.map((r) => r[k]));
        const pc = (k: keyof Run) => `${(m(k) * 100).toFixed(0)}%`.padStart(5);
        console.log(`${level}     ${road} ${String(kmh).padStart(4)} | ${f2(m('near')).padStart(6)}            | ${pc('tail')}       ${pc('beside')}      ${pc('ahead')}   ${pc('two')}      | ${rs.filter((r) => r.lost >= 0).length}/${rs.length}         ${f1(m('popIn'))}      ${f1(m('wrecks'))}            ${f1(m('blocks'))}          ${pc('caught')}`);
      }
} else {
  console.log('stars km/h | time to lose them: median, quarters; not lost in 240 s');
  for (const level of levels)
    for (const kmh of [80, 120]) {
      const t = seeds.map((s) => run(level, s, kmh, 'city', true, true, 240).lost).map((x) => (x < 0 ? Infinity : x)).sort((a, b) => a - b);
      const q = (p: number) => t[Math.min(t.length - 1, Math.floor(p * t.length))]!;
      console.log(`${level}     ${String(kmh).padStart(4)} | ${f1(median(t))} s (${f1(q(0.25))} to ${f1(q(0.75))}), ${t.filter((x) => x === Infinity).length}/${t.length}`);
    }
}
