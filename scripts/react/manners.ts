// How the ordinary traffic drives, as seen from the wheel: the scripted driver of scripts/playtests/motion.mjs goes from
// junction to junction through the city, and of the cars within 70 m of him it is written down
//   gaps:    behind a car in the same lane, moving: the time gap; standing: the bumper distance. All alike, or not?
//   green:   the first in line when the light turns green: how long until it moves; and the next ones after the one ahead.
//   brakes:  braking lamps coming on at speed, and how often with nothing there to brake for.
//   stops:   from town speed to a stand: how hard at the hardest and on the whole, and what for; and pulling away.
//   lanes:   on an avenue behind a slower car or a queue with the lane beside free: how long, and does anyone change.
//   speeds:  with a free road, the speed against the limit; and of all of them, standing or not.
//   player:  he drives straight through the lights at 14 m/s: at the junctions with lights, how often one of the traffic
//            touches him (at over 3 m/s between them) and how often one goes by within 1.2 m at over 5 m/s, a crossing.
//
//   npx tsx scripts/react/manners.ts [--seeds 1,2,3,4] [--secs 240]

// @ts-ignore: a plain module of the playtests
import { install } from '../playtests/motion.mjs';
import { bodyGapAt } from '../../src/sim/driver';
import type { Vehicle } from '../../src/sim/entities';
import { neutralInput } from '../../src/sim/input';
import { axisOf, type Lane } from '../../src/world/roads';
import { arg, DT, f1, f2, footCam, gameSim, mean, median, nums } from './common';

const seeds = nums(arg('seeds', '1,2,3,4'));
const secs = Number(arg('secs', '240'));
const q = (xs: number[], p: number) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))]! : NaN);
const spread = (xs: number[]) => `median ${f2(median(xs))}, middle 80 % ${f2(q(xs, 0.1))} to ${f2(q(xs, 0.9))} (${xs.length})`;
const share = (n: number, of: number) => `${((100 * n) / Math.max(1, of)).toFixed(0)} %`;

const timeGaps: number[] = [];
const standGaps: number[] = [];
const firstOff: number[] = [];
const nextOff: number[] = [];
const speeds: number[] = [];
const every: number[] = [];
let crossings = 0;
let rams = 0;
let misses = 0;
let touches = 0;
const whose = new Map<string, number>();
const hardWhy = new Map<string, number>();
const struck = new Map<Vehicle, number>();
const born = new Map<Vehicle, number>();
let carSecs = 0;
let lampOn = 0;
let forNothing = 0;
let hard = 0;
let held = 0;
let heldFree = 0;
let heldQueue = 0;
let changes = 0;
const stops: { peak: number; mean: number; why: string }[] = [];
const pulls: number[] = [];
const past = new Map<string, number[]>();
const lastSeen = new Map<string, number>();
const nothingWhy = new Map<string, number>();
for (const seed of seeds) {
  const sim = gameSim(seed, 12);
  const p = sim.player;
  for (let t = 0; t < 2; t += DT) sim.update(DT, footCam(sim, 0, {}, neutralInput()));
  const { lane } = sim.roads.nearestLane(p.pos.x, p.pos.z);
  const me = sim.spawnVehicle('sedan', lane.sx + lane.dx * lane.length * 0.4, lane.sz + lane.dz * lane.length * 0.4, lane.heading);
  sim.seat(p, me, 0);
  me.usedByPlayer = true;
  sim.cheats.godMode = true;
  sim.missions.noBust = true;
  sim.populate();
  const keys = new Set<string>();
  let tick = () => {};
  const g = globalThis as Record<string, unknown>;
  g.window = { dispatchEvent: (e: { type: string; code: string }) => void (e.type === 'keydown' ? keys.add(e.code) : keys.delete(e.code)) };
  g.KeyboardEvent = class { code: string; constructor(public type: string, o: { code: string }) { this.code = o.code; } };
  const timer = g.setInterval;
  g.setInterval = (f: () => void) => { tick = f; return 0; };
  install({ sim });
  g.setInterval = timer;
  const a = (g.window as { __auto: Record<string, any> }).__auto;
  a.sample = () => 0;
  a.sign = -1;
  a.people = true;
  a.cruise = 14;
  a.corner = 7;
  // Round the blocks of the inner city.
  const ring: [number, number][] = [[4, 4], [7, 4], [7, 6], [4, 6], [5, 3], [8, 5], [3, 5]];
  a.plan(ring.map(([x, z]) => sim.roads.node(x, z).id));
  a.on = true;
  const was = new Map<number, { lamp: boolean; speed: number; lane: number; atLine: boolean; green: number; off: boolean; stood: number }>();
  let acc = 0;
  sim.events.on('impact', (e) => void (e.vehicle && struck.set(e.vehicle, sim.time)));
  let inside = -1;
  const met = new Map<Vehicle, { gap: number; hit: boolean }>();
  const touching = new Set<Vehicle>();
  for (let f = 0; f < secs * 60; f++) {
    acc += DT;
    if (acc >= 0.033) { acc -= 0.033; tick(); }
    if (a.at >= a.path.length - 4) a.plan(ring.map(([x, z]) => sim.roads.node(x, z).id));
    const on = (c: string) => (keys.has(c) ? 1 : 0);
    const steer = on('KeyD') - on('KeyA');
    const yaw = me.heading;
    sim.update(DT, { ...neutralInput(), cameraYaw: yaw, aimOrigin: { x: me.pos.x - Math.sin(yaw) * 6, y: me.pos.y + 2.5, z: me.pos.z - Math.cos(yaw) * 6 }, aimDir: { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) }, throttle: on('KeyW'), brake: on('KeyS'), steer, steerDigital: steer !== 0 });
    const here = sim.roads.nodes.find((n) => n.signal && Math.abs(me.pos.x - n.x) < n.halfX + 3 && Math.abs(me.pos.z - n.z) < n.halfZ + 3)?.id ?? -1;
    if (here !== inside) {
      for (const m of met.values()) if (m.hit) rams++; else misses++;
      met.clear();
      if (here >= 0 && me.speed > 3) crossings++;
      inside = here;
    }
    for (const o of sim.vehicles) {
      if (o === me || o.removed || !o.ai || !o.driver || o.owner !== 'traffic' || Math.hypot(o.pos.x - me.pos.x, o.pos.z - me.pos.z) > 14) continue;
      const between = Math.hypot(o.vel.x - me.vel.x, o.vel.z - me.vel.z);
      const gap = bodyGapAt(me, me.pos.x, me.pos.z, me.heading, o);
      if (gap > 0.3) touching.delete(o);
      const hit = gap < 0.08 && between > 3;
      if (hit && !touching.has(o)) {
        touching.add(o);
        touches++;
        // Whose nose it was: the one whose middle is behind the other's along its own way, and is the faster along it.
        const [dx, dz] = [o.pos.x - me.pos.x, o.pos.z - me.pos.z];
        const mine = dx * Math.sin(me.heading) + dz * Math.cos(me.heading) > me.halfL * 0.8;
        const theirs = -(dx * Math.sin(o.heading) + dz * Math.cos(o.heading)) > o.halfL * 0.8;
        const kind = mine && !theirs ? 'he ran into them' : theirs && !mine ? 'they ran into him' : 'nose to nose or side to side';
        whose.set(kind, (whose.get(kind) ?? 0) + 1);
      }
      // (Going the same way or past each other in their lanes is no near miss.)
      if (here < 0 || !(hit || (gap < 1.2 && between > 5 && Math.abs(Math.cos(o.heading - me.heading)) < 0.9))) continue;
      const m = met.get(o) ?? { gap, hit: false };
      met.set(o, { gap: Math.min(m.gap, gap), hit: m.hit || hit });
    }
    if (f % 6 !== 0) continue;
    const near = sim.vehicles.filter((v) => !v.removed && Math.hypot(v.pos.x - me.pos.x, v.pos.z - me.pos.z) < 110);
    const place = new Map<Vehicle, { lane: Lane; s: number; side: number }>();
    for (const v of near) {
      const l = sim.roads.nearestLane(v.pos.x, v.pos.z, v.heading);
      const side = (v.pos.x - l.lane.sx) * l.lane.dz - (v.pos.z - l.lane.sz) * l.lane.dx;
      if (Math.cos(v.heading - l.lane.heading) > 0.95 && l.dist < 1.6) place.set(v, { lane: l.lane, s: l.s, side });
    }
    for (const v of near) {
      if (v === me || !v.ai || !v.driver || v.owner !== 'traffic' || v.destroyed || Math.hypot(v.pos.x - me.pos.x, v.pos.z - me.pos.z) > 70) continue;
      carSecs += 0.1;
      if (!born.has(v)) born.set(v, sim.time);
      every.push(v.speed);
      const at = place.get(v);
      const limiter = v.ai.limiter;
      const old = was.get(v.id);
      const now = { lamp: v.braking, speed: v.speed, lane: at?.lane.id ?? -1, atLine: false, green: old?.green ?? -1, off: old?.off ?? false, stood: old?.stood ?? 0 };
      was.set(v.id, now);
      let lead: Vehicle | null = null;
      let gap = Infinity;
      if (at) for (const [o, b] of place) {
        if (o === v || b.lane !== at.lane || b.s <= at.s) continue;
        const d = b.s - at.s - v.halfL - o.halfL;
        if (d < gap) [gap, lead] = [d, o];
      }
      if (lead && v.speed > 5 && lead.speed > 5 && gap < 40) timeGaps.push(gap / v.speed);
      if (lead && v.speed < 0.1 && lead.speed < 0.1 && gap < 12 && f % 60 === 0) standGaps.push(gap);
      const toLine = at ? at.lane.length - at.s - v.halfL : Infinity;
      if (v.speed > 5 && gap > 45 && toLine > 45 && limiter === 'none' && at) speeds.push(v.speed / at.lane.speedLimit);
      // The brakes.
      if (old && now.lamp && !old.lamp && v.speed > 4) {
        lampOn++;
        const fx = Math.sin(v.heading);
        const fz = Math.cos(v.heading);
        const see = 8 + v.speed * 2.2;
        const inWay = (o: { pos: { x: number; z: number } }, w: number) => {
          const dx = o.pos.x - v.pos.x;
          const dz = o.pos.z - v.pos.z;
          const along = dx * fx + dz * fz;
          return along > 0 && along < see && Math.abs(dx * fz - dz * fx) < w;
        };
        const reason = !at || toLine < see + 6 || near.some((o) => o !== v && inWay(o, 3)) || sim.characters.some((c) => !c.vehicle && !c.removed && inWay(c, 3));
        if (!reason) {
          forNothing++;
          nothingWhy.set(limiter, (nothingWhy.get(limiter) ?? 0) + 1);
        }
      }
      if (old && (old.speed - v.speed) / 0.1 > 6 && v.speed > 2) hard++;
      // The whole stop, from the last 6 s of speeds (every 0.1 s, the change taken over 0.3 s).
      const key = `${seed}/${v.id}`;
      // (Out of the circle for a moment, he begins afresh.)
      const row = lastSeen.get(key) === f - 6 ? past.get(key)! : [];
      past.set(key, row);
      lastSeen.set(key, f);
      const n = row.push(v.speed);
      if (n > 60) row.shift();
      if (row.length > 20 && row[row.length - 2]! >= 0.5 && v.speed < 0.5) {
        const top = Math.max(...row);
        const from = row.lastIndexOf(top);
        if (top > 8) {
          let peak = 0;
          for (let i = from; i + 3 < row.length; i++) peak = Math.max(peak, (row[i]! - row[i + 3]!) / 0.3);
          if (peak > 6) {
            const b = (v.ai as unknown as { blocker: Vehicle | { state: string; vel: { x: number; z: number } } | null }).blocker;
            const hit = sim.time - (struck.get(v) ?? -99) < 6;
            const what = hit ? 'crashed' : !b ? `nothing (${limiter})` : !('kind' in b) ? 'someone on foot' : b === me ? 'the player' : !b.driver ? 'an empty car' : Math.cos(b.heading - v.heading) > 0.7 ? `a car ahead (${limiter})` : 'a car across';
            if (process.argv.includes('--trace') && !hit) {
              const k = v.ai as unknown as Record<string, unknown>;
              console.log(`  ${seed}/${v.id} ${v.kind} t ${sim.time.toFixed(1)} ${what}: ${row.slice(from).map((u) => u.toFixed(1)).join(' ')} | temper ${k.temper ? 'yes' : 'no'} age ${(sim.time - (born.get(v) ?? 0)).toFixed(1)} line ${toLine.toFixed(1)}`);
            }
            hardWhy.set(what, (hardWhy.get(what) ?? 0) + 1);
          }
          stops.push({ peak, mean: (top - v.speed) / ((row.length - 1 - from) * 0.1), why: limiter });
        }
      }
      if (row.length > 25 && row[row.length - 21]! < 0.3 && v.speed > 4 && row[row.length - 2]! <= 4) pulls.push(v.speed / Math.max(0.1, (row.length - 1 - row.findLastIndex((u) => u < 0.3)) * 0.1));
      // Off at the green.
      if (at && sim.roads.nodes[at.lane.to]!.signal) {
        const green = sim.roads.signalState(at.lane.to, axisOf(at.lane.dir), sim.time) === 'green';
        const first = toLine < 5 && gap > 12;
        if (!green) {
          now.green = -1;
          now.off = false;
          now.stood = v.speed < 0.2 ? now.stood + 0.1 : 0;
        } else {
          if (now.green < 0) now.green = sim.time;
          if (!now.off && now.stood > 1 && v.speed > 0.7) {
            now.off = true;
            if (first || (toLine < 6 && (!lead || lead.speed > v.speed))) firstOff.push(sim.time - now.green);
          }
        }
      }
      if (old && old.speed <= 0.7 && v.speed > 0.7 && lead && gap < 14 && lead.speed > 0.7) nextOff.push(gap);
      // Behind somebody slower with the lane beside free.
      if (at && at.lane.lanesInDir > 1 && toLine > 12 && lead && gap < 18 && lead.speed < at.lane.speedLimit * 0.6) {
        held += 0.1;
        const beside = [...place].some(([o, b]) => o !== v && b.lane !== at.lane && b.lane.to === at.lane.to && b.lane.from === at.lane.from && b.s > at.s - 14 && b.s < at.s + 30);
        if (!beside) {
          heldFree += 0.1;
          if (lead.speed < 0.5) heldQueue += 0.1;
        }
      }
      if (old && at && old.lane >= 0 && old.lane !== now.lane) {
        const o = sim.roads.lanes[old.lane];
        if (o && o.from === at.lane.from && o.to === at.lane.to) changes++;
      }
    }
  }
  console.log(`seed ${seed}: ${(carSecs / 60).toFixed(0)} car-minutes so far`);
}
const cm = carSecs / 60;
console.log(`time gap to the car ahead, moving (s): ${spread(timeGaps)}`);
console.log(`bumper distance standing (m): ${spread(standGaps)}`);
console.log(`first in line off after the green (s): ${spread(firstOff)}`);
console.log(`gap when the next one gets going (m): ${spread(nextOff)}`);
console.log(`speed on a free road, of the limit: ${spread(speeds)}`);
console.log(`speed of all, standing or not (m/s): mean ${f2(mean(every))}; standing ${share(every.filter((x) => x < 0.3).length, every.length)}`);
console.log(`the player straight through ${crossings} junctions: rammed ${rams} (${f2((100 * rams) / crossings)} per 100), near misses ${misses} (${f2((100 * misses) / crossings)}); touched by traffic anywhere ${touches} (${[...whose].map(([k, n]) => `${k} ${n}`).join(', ')})`);
if (hardWhy.size > 0) console.log(`stops harder than 6 m/s2, behind what: ${[...hardWhy].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')}`);
console.log(`brake lamps on at speed: ${f1(lampOn / cm)} a car-minute, for nothing ${f1(forNothing / cm)} (${share(forNothing, lampOn)}: ${[...nothingWhy].map(([k, n]) => `${k} ${n}`).join(', ')}); braking over 6 m/s2 ${f2(hard / cm)} a car-minute`);
for (const w of ['light', 'obstacle', 'yield', 'turn']) {
  const l = stops.filter((x) => x.why === w);
  if (l.length) console.log(`stops from over 8 m/s (${w}), m/s2: hardest ${spread(l.map((x) => x.peak))}; on the whole ${spread(l.map((x) => x.mean))}; over 6: ${share(l.filter((x) => x.peak > 6).length, l.length)}`);
}
console.log(`pulling away to 4 m/s, m/s2: ${spread(pulls)}`);
console.log(`avenue, held up by a slower car: ${f1(held / cm)} s a car-minute, of it with the lane beside free ${f1(heldFree / cm)} (behind a standing one ${f1(heldQueue / cm)}); lane changes ${f2(changes / cm)} a car-minute`);
console.log(`cars within 70 m: ${f1(carSecs / (secs * seeds.length))}, mean time gap ${f2(mean(timeGaps))}`);
