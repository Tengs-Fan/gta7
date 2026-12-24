// What becomes of each police car sent after a player on wheels: where it joined, how soon it was with him, how long it
// stayed and was in his picture, and what held it up the rest of the time.
//
//   npx tsx scripts/react/units.ts [--seeds 1,2,...] [--level 3] [--kmh 60] [--off] [--near x,z,r]

import type { Vehicle } from '../../src/sim/entities';
import { fleeBot, liveUnits } from '../../tests/unit/r2_police_helpers';
import { placeInCar } from '../../tests/unit/helpers';
import { arg, DT, f1, gameSim, mean, median, nums, startNear, stayNear } from './common';

const seeds = nums(arg('seeds', '1,2,3,4,5,6'));
const level = Number(arg('level', '3'));
const kmh = Number(arg('kmh', '60'));
interface U { v: Vehicle; at: number; d: number; along: number; reached: number; with: number; view: number; life: number; held: Record<string, number>; end: string; tried: boolean }
const all: U[] = [];
const far: Record<string, number> = {};
let joins = 0;
let none = 0;
for (const seed of seeds) {
  const sim = gameSim(seed);
  if (process.argv.includes('--off')) sim.streetCrime.pursuit = false;
  sim.cheats.godMode = true;
  sim.missions.noBust = true;
  const lane = startNear(sim, seed);
  const car = sim.spawnVehicle('sports', lane.sx + lane.dx * 10, lane.sz + lane.dz * 10, lane.heading);
  placeInCar(sim, car);
  sim.populate();
  car.vel.x = lane.dx * 14;
  car.vel.z = lane.dz * 14;
  const bot = fleeBot(sim, car, kmh / 3.6);
  stayNear(bot, seed);
  bot.ai.resetPath();
  sim.wanted.setLevel(level);
  const tac = sim.police.tactics;
  const join = tac.joinAt.bind(tac);
  tac.joinAt = (...a) => {
    const s = join(...a);
    if (s) joins++;
    else none++;
    return s;
  };
  const us = new Map<Vehicle, U>();
  for (let i = 0; i < 60 * 60; i++) {
    if (i % 60 === 0 && sim.wanted.level !== level) sim.wanted.setLevel(level);
    sim.update(DT, bot(DT));
    if (i % 15) continue;
    const live = new Set(liveUnits(sim).filter((v) => v.driver && !sim.roadblocks.isParked(v)));
    for (const v of live) {
      const dx = v.pos.x - car.pos.x;
      const dz = v.pos.z - car.pos.z;
      const d = Math.hypot(dx, dz);
      const along = dx * Math.sin(car.heading) + dz * Math.cos(car.heading);
      let u = us.get(v);
      if (!u) us.set(v, (u = { v, at: i * DT, d, along, reached: -1, with: 0, view: 0, life: 0, held: {}, end: 'still there', tried: false }));
      u.life += 0.25;
      if (d < 45) {
        u.with += 0.25;
        if (u.reached < 0) u.reached = i * DT - u.at;
      } else {
        const ai = v.ai!;
        const k = ai.manoeuvre ? ai.manoeuvre.kind : v.speed > 12 ? 'driving' : `slow:${ai.limiter}`;
        u.held[k] = (u.held[k] ?? 0) + 0.25;
        far[k] = (far[k] ?? 0) + 0.25;
      }
      const c = sim.cam;
      const l = sim.camDir;
      const cx = v.pos.x - c.x;
      const cz = v.pos.z - c.z;
      if (d < 90 && (cx * l.x + cz * l.z) / (Math.hypot(cx, cz) * Math.hypot(l.x, l.z)) > 0.82 && sim.world.lineOfSight(c.x, c.y, c.z, v.pos.x, v.pos.y + 1, v.pos.z)) u.view += 0.25;
    }
    for (const u of us.values()) if (!live.has(u.v) && u.end === 'still there') u.end = u.v.removed ? 'gone' : 'out';
  }
  all.push(...us.values());
}
const show = (name: string, us: U[]) => {
  const r = us.filter((u) => u.reached >= 0);
  console.log(`${name}: ${f1(us.length / seeds.length)} a minute, ${r.length}/${us.length} got within 45 m, after ${f1(median(r.map((u) => u.reached)))} s; then with him ${f1(mean(r.map((u) => u.with)))} s of ${f1(mean(us.map((u) => u.life)))} s alive; in the picture ${f1(mean(us.map((u) => u.view)))} s each`);
};
show('all', all);
show('joined ahead of him', all.filter((u) => u.along > 10));
show('joined behind him', all.filter((u) => u.along <= 10));
show('joined over 140 m off', all.filter((u) => u.d > 140));
console.log(`joins ${joins}, no place found ${none}`);
const sum = Object.values(far).reduce((a, b) => a + b, 0);
console.log('while further than 45 m:', Object.entries(far).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${((v / sum) * 100).toFixed(0)}%`).join(', '), `(${f1(sum / seeds.length)} car-s a minute)`);
