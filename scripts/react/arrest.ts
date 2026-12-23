// He drives from the police for a while, then stops dead and stays in his car (or gets out and stands): how long until
// BUSTED, how many officers stand within 4 m of him and how they are spread, what is left of him and his car.
//
//   npx tsx scripts/react/arrest.ts [--seeds 1,2,...] [--levels 1,2,3,4,5] [--foot]

import { fleeBot, getaway } from '../../tests/unit/r2_police_helpers';
import { neutralInput } from '../../src/sim/input';
import { arg, DT, f1, gameSim, mean, median, nums } from './common';

const seeds = nums(arg('seeds', '1,2,3,4,5,6,7,8'));
const foot = process.argv.includes('--foot');
for (const level of nums(arg('levels', '1,2,3,4,5'))) {
  const took: number[] = [];
  const fromFirst: number[] = [];
  const crowd: number[] = [];
  const arc: number[] = [];
  const ends: Record<string, number> = {};
  const hurt: number[] = [];
  const car8: number[] = [];
  let front = 0;
  let rear = 0;
  for (const seed of seeds) {
    const sim = gameSim(seed);
    const { car } = getaway(sim, seed);
    const bot = fleeBot(sim, car);
    sim.wanted.setLevel(level);
    for (let t = 0; t < 20; t += DT) {
      if (sim.wanted.level < level) sim.wanted.setLevel(level);
      sim.player.health = 100;
      car.health = Math.max(car.health, 700);
      sim.update(DT, bot(DT));
    }
    // Brakes, then sits (or gets out).
    let stopped = -1;
    let first = -1;
    let end = 'nothing in 40 s';
    let wantedAt = 0;
    const p = sim.player;
    let asked = false;
    let health = 100;
    let maxCars = 0;
    for (let t = 0; t < 60; t += DT) {
      const cmd = { ...neutralInput(), cameraYaw: car.heading, handbrake: true, brake: car.forwardSpeed > 0.5 ? 1 : 0 };
      if (stopped >= 0 && foot && !asked) {
        asked = true;
        cmd.enterExit = true;
      }
      sim.update(DT, cmd);
      if (stopped < 0 && car.speed < 1) {
        stopped = t;
        health = p.health;
        wantedAt = sim.wanted.level;
      }
      if (stopped < 0) continue;
      const law = sim.characters.filter((c) => c.isLaw && c.alive && !c.removed && c.state === 'normal');
      const dist = (c: { pos: { x: number; z: number } }) => Math.hypot(c.pos.x - (p.vehicle ?? p).pos.x, c.pos.z - (p.vehicle ?? p).pos.z);
      if (first < 0 && (law.some((c) => dist(c) < 32) || sim.vehicles.some((v) => v.owner === 'police' && !v.removed && dist(v) < 20))) first = t;
      maxCars = Math.max(maxCars, sim.vehicles.filter((v) => v.owner === 'police' && !v.removed && dist(v) < 14).length);
      if (sim.deathKind) {
        end = sim.deathKind;
        took.push(t - stopped);
        if (first >= 0) fromFirst.push(t - first);
      }
      if (sim.deathKind || t - stopped > 40) {
        crowd.push(law.filter((c) => dist(c) < 4).length);
        const at = law.filter((c) => dist(c) < 16).map((c) => Math.atan2(c.pos.x - p.pos.x, c.pos.z - p.pos.z)).sort((a, b) => a - b);
        // The widest gap between neighbours round him: 360 is one place, a full ring small.
        let gap = at.length ? Math.PI * 2 - (at[at.length - 1]! - at[0]!) : NaN;
        for (let i = 1; i < at.length; i++) gap = Math.max(gap, at[i]! - at[i - 1]!);
        if (at.length > 2) arc.push(360 - gap * 57.3);
        break;
      }
    }
    if (stopped < 0) end = 'never stopped';
    else if (!sim.deathKind && sim.wanted.level < wantedAt) end = 'had lost them';
    ends[end] = (ends[end] ?? 0) + 1;
    // Whether a police car shuts him in ahead and behind (within 6 m of his bumpers, across his width).
    for (const end of [1, -1]) {
      const shut = sim.vehicles.some((v) => {
        if (v.owner !== 'police' || v.removed) return false;
        const dx = v.pos.x - car.pos.x;
        const dz = v.pos.z - car.pos.z;
        const along = (dx * Math.sin(car.heading) + dz * Math.cos(car.heading)) * end;
        return along > 1 && along < car.halfL + v.halfL + 6 && Math.abs(dx * Math.cos(car.heading) - dz * Math.sin(car.heading)) < 2.6;
      });
      if (shut && end > 0) front++;
      else if (shut) rear++;
    }
    hurt.push(health - p.health);
    car8.push(maxCars);
  }
  console.log(`${level} stars ${foot ? 'on foot' : 'in car '} | ${Object.entries(ends).map(([k, n]) => `${k} ${n}`).join(', ')} | after stopping ${f1(median(took))} s (worst ${f1(Math.max(...took))}), after the first police are there ${f1(median(fromFirst))} s (worst ${f1(Math.max(...fromFirst))}) | officers within 4 m ${f1(mean(crowd))}, spread over ${f1(mean(arc))} degrees | police cars within 14 m ${f1(mean(car8))} | shut in ahead ${front}, behind ${rear} | he lost ${f1(mean(hurt))} health`);
}
