// How long the police take to a player standing on a pavement: from the stars to the first officer on foot within 20 m,
// and where that time goes. The places are the walk graph's, as many of them on either plan.
//
//   npx tsx scripts/react/arrival.ts [--plan bend|grid] [--stars 2] [--n 40] [--where]

import { StaticWorld } from '../../src/world/staticWorld';
import { streetPlan } from '../../src/world/streetPlan';
import { GRID_PLAN } from '../../src/world/streets';
import { Sim } from '../../src/sim/sim';
import type { Vehicle } from '../../src/sim/entities';
import { input, teleport } from '../../tests/unit/helpers';
import { arg, DT, f1, mean, nums } from './common';

const plan = arg('plan', 'bend') === 'bend' ? streetPlan() : GRID_PLAN;
const n = Number(arg('n', '40'));
const where = process.argv.includes('--where');
const LONGEST = 60;
interface Unit { v: Vehicle; at: number; d: number; seen: boolean; near: number; out: number; drove: number; stuck: number; gone: number; close: number; x: number; z: number }

const nodes = (() => {
  const w = new StaticWorld(undefined, plan);
  return w.walk.nodes.filter((o) => Math.abs(o.x) < 480 && Math.abs(o.z) < 480 && w.isFree(o.x, o.z, 0.6));
})();
for (const stars of nums(arg('stars', '1,2,3'))) {
  const took: number[] = [];
  const late: string[] = [];
  /** An officer on foot who sees him from within 25 m: from two stars a crew halts 22 m off and covers him from there. */
  const covered: number[] = [];
  const parts = { sent: [] as number[], from: [] as number[], drive: [] as number[], out: [] as number[], walk: [] as number[], road: [] as number[], speed: [] as number[] };
  let [units, seen, seenNear, gone] = [0, 0, 0, 0];
  for (let k = 0; k < n; k++) {
    const sim = new Sim({ world: new StaticWorld(undefined, plan), ambient: true, police: true, seed: k + 1 });
    sim.cheats.godMode = true;
    sim.missions.noBust = true;
    const o = nodes[Math.floor(((k * 0.6180339) % 1) * nodes.length)]!;
    teleport(sim, o.x, o.z);
    sim.wanted.setLevel(stars);
    const p = sim.player.pos;
    const all = new Map<Vehicle, Unit>();
    let t = 0;
    let got = -1;
    let cover = -1;
    for (; t < LONGEST && got < 0; t += DT) {
      const before = new Set(sim.vehicles);
      sim.update(DT, input());
      for (const v of sim.vehicles) {
        if (v.owner !== 'police' || !v.ai && !all.has(v)) continue;
        const d = Math.hypot(v.pos.x - p.x, v.pos.z - p.z);
        let u = all.get(v);
        if (!u) {
          const inView = !before.has(v) && t > 0 && sim.isVisible(v.pos.x, v.pos.y, v.pos.z);
          all.set(v, (u = { v, at: t, d, seen: inView, near: -1, out: -1, drove: 0, stuck: 0, gone: -1, close: d, x: v.pos.x, z: v.pos.z }));
          units++;
          if (inView) seen++;
          if (inView && d < 160) seenNear++;
        }
        u.close = Math.min(u.close, d);
        if (u.near < 0 && d < 26) u.near = t;
        if (u.near < 0) u.drove += v.speed * DT;
        if (u.near < 0 && v.speed < 1) u.stuck += DT;
        if (u.out < 0 && !v.driver) u.out = t;
      }
      for (const u of all.values()) if (u.gone < 0 && u.v.removed) (u.gone = t, gone++);
      for (const c of sim.characters) {
        if (!c.isLaw || c.state !== 'normal' || !c.alive) continue;
        const d = Math.hypot(c.pos.x - p.x, c.pos.z - p.z);
        if (cover < 0 && d < 25 && sim.world.lineOfSight(c.pos.x, c.pos.y + 1.5, c.pos.z, p.x, p.y + 1.2, p.z)) cover = t;
        if (d < 20) {
          got = t;
          const u = all.get(c.brain!.car!);
          if (u) {
            const near = u.near < 0 ? u.out : u.near;
            parts.sent.push(u.at);
            parts.from.push(u.d);
            parts.drive.push(near - u.at);
            parts.out.push(u.out - near);
            parts.walk.push(got - u.out);
            parts.road.push(u.drove);
            parts.speed.push(u.drove / Math.max(0.1, near - u.at));
          }
          break;
        }
      }
    }
    took.push(got < 0 ? LONGEST : got);
    covered.push(cover < 0 ? (got < 0 ? LONGEST : got) : cover);
    if (got < 0 || got > 25) late.push(`${got < 0 ? 'never' : f1(got)} place ${k} (${o.x.toFixed(0)}, ${o.z.toFixed(0)}): ${[...all.values()].map((u) => `sent ${f1(u.at)} from ${u.d.toFixed(0)} m (${u.x.toFixed(0)}, ${u.z.toFixed(0)}), drove ${u.drove.toFixed(0)} m, stood ${f1(u.stuck)} s, within ${u.close.toFixed(0)} m${u.near >= 0 ? `, near ${f1(u.near)}` : ''}${u.out >= 0 ? `, out ${f1(u.out)}` : ''}${u.gone >= 0 ? `, taken away ${f1(u.gone)}` : ''} now (${u.v.pos.x.toFixed(0)}, ${u.v.pos.z.toFixed(0)})`).join(' | ')}`);
  }
  const q = (at: number, of = took) => f1([...of].sort((a, b) => a - b)[Math.floor(at * (n - 1))]!);
  console.log(`${plan.name} ${stars} stars, ${n} places: first officer within 20 m after ${q(0.25)} / ${q(0.5)} / ${q(0.75)} / ${q(0.9)} s (quarter, median, three quarters, 90 %); never ${took.filter((x) => x >= LONGEST).length}`);
  console.log(`   an officer on foot has him in sight within 25 m after ${q(0.25, covered)} / ${q(0.5, covered)} / ${q(0.75, covered)} / ${q(0.9, covered)} s; never ${covered.filter((x) => x >= LONGEST).length}`);
  console.log(`   the car that brought him: sent at ${f1(mean(parts.sent))} s from ${f1(mean(parts.from))} m, drove ${f1(mean(parts.road))} m (${f1(mean(parts.road.map((r, i) => r / Math.max(1, parts.from[i]! - 26))))} times the straight way) in ${f1(mean(parts.drive))} s at ${f1(mean(parts.speed))} m/s, crew out ${f1(mean(parts.out))} s later, on foot ${f1(mean(parts.walk))} s`);
  console.log(`   ${units} units: ${seen} appeared in his view (${seenNear} within 160 m), ${gone} taken away again`);
  if (where) for (const l of late) console.log('   ', l);
}
