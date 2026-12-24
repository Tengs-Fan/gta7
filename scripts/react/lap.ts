// (With --turns: every turn that kind of vehicle takes in the traffic, once, from 30 m before it and for 20 s.)
// Every lane of the city driven by the ordinary drivers, a car started on each and followed for a minute through the
// turns it takes, 14 at a time and nobody else about: what solid thing it touches, where its middle leaves the road, where
// it stands still, how far it strays from its lane's middle, how hard it goes round bends, and where it brakes hard with
// nobody near (and what for).
//
//   npx tsx scripts/react/lap.ts [--plan bend|grid] [--kind sedan] [--secs 60] [--turns] [--say]

import { makeContact, obbBounds } from '../../src/core/collision';
import type { Vehicle } from '../../src/sim/entities';
import { neutralInput } from '../../src/sim/input';
import { throughAvenues } from '../../src/sim/driver';
import { Sim } from '../../src/sim/sim';
import { obbVsBox } from '../../src/world/colliders';
import { type Lane, laneAlong, laneHeading, laneRight, laneX, laneZ, type Turn } from '../../src/world/roads';
import { StaticWorld } from '../../src/world/staticWorld';
import { streetPlan } from '../../src/world/streetPlan';
import { GRID_PLAN } from '../../src/world/streets';
import { arg, DT, f1, f2 } from './common';

const plan = arg('plan', 'bend');
const kind = arg('kind', 'sedan') as Vehicle['kind'];
const everyTurn = process.argv.includes('--turns');
const secs = Number(arg('secs', everyTurn ? '20' : '60'));
const say = process.argv.includes('--say');

const world = new StaticWorld(undefined, plan === 'bend' ? streetPlan() : GRID_PLAN);
const sim = new Sim({ world, ambient: false, police: false, streetCrime: true, seed: 1 });
sim.cheats.godMode = true;
const contact = makeContact();
const box = { minX: 0, minZ: 0, maxX: 0, maxZ: 0 };
const tally = (m: Map<string, number>, k: string, n = 1) => m.set(k, (m.get(k) ?? 0) + n);
const touched = new Map<string, number>();
const offRoad = new Map<string, number>();
const stuck: string[] = [];
const hard = new Map<string, number>();
const hardAt: string[] = [];
let [turns, carSecs, dist, laneSecs, strayed, worst, sideways, gone] = [0, 0, 0, 0, 0, 0, 0, 0];
let worstAt = '';
let sideAt = '';

/** The parts of a driver that this reads and forces. */
interface Inside {
  chooseTurn(l: Lane): Turn | null;
  ordinary(turns: readonly Turn[]): readonly Turn[];
}
const starts: Array<{ lane: Lane; turn: Turn | null }> = [];
if (!everyTurn) for (const lane of world.roads.gridLanes) starts.push({ lane, turn: null });
else {
  const probe = sim.spawnVehicle(kind, 0, 0, 0);
  sim.addDriver(probe, 'civilian', 'traffic');
  const avenues = throughAvenues(world.roads);
  for (const lane of world.roads.gridLanes) if (kind !== 'bus' || avenues.has(lane)) for (const turn of (probe.ai as unknown as Inside).ordinary(lane.turns)) starts.push({ lane, turn });
  sim.removeVehicle(probe);
}
// (Shuffled, so that those started together are far apart.)
const order = starts.map((o, i) => ({ ...o, key: (i * 7919) % 9973 })).sort((a, b) => a.key - b.key);
for (let at = 0; at < order.length; at += 14) {
  const cars = order.slice(at, at + 14).map(({ lane, turn }) => {
    const s = turn ? Math.max(Math.min(6, lane.length / 3), lane.length - 30) : Math.min(6, lane.length / 3);
    const v = sim.spawnVehicle(kind, laneX(lane, s), laneZ(lane, s), laneHeading(lane, s));
    v.owner = 'traffic';
    v.persistent = true;
    sim.addDriver(v, 'civilian', 'traffic');
    const inside = v.ai as unknown as Inside;
    const own = inside.chooseTurn.bind(v.ai);
    if (turn) inside.chooseTurn = (l) => (l === lane ? turn : own(l));
    v.ai!.setLane(lane, s);
    return { v, from: lane, turn, last: lane as Lane | null, still: 0, speed: 0, heading: v.heading };
  });
  for (let f = 0; f < secs * 60; f++) {
    sim.update(DT, neutralInput());
    if (f % 6) continue;
    for (const k of cars) {
      const { v } = k;
      if (v.removed) continue;
      if (!v.ai) {
        gone++;
        sim.removeVehicle(v);
        continue;
      }
      const lane = v.ai.currentLane();
      if (lane && lane !== k.last) {
        turns++;
        k.last = lane;
      }
      if (lane && lane.line.index < 0) {
        sim.removeVehicle(v);
        continue;
      }
      const here = `(${v.pos.x.toFixed(0)}, ${v.pos.z.toFixed(0)})`;
      carSecs += 0.1;
      dist += v.speed * 0.1;
      k.still = v.speed < 0.3 ? k.still + 0.1 : 0;
      if (k.still > 45 && k.still < 45.15) stuck.push(`${here} lane ${k.last?.id}`);
      const s = lane ? laneAlong(lane, v.pos.x, v.pos.z) : -1;
      const onLane = !!lane && s > 8 && s < lane.length - 4;
      if (onLane) {
        const off = Math.abs(laneRight(lane, v.pos.x, v.pos.z));
        laneSecs += 0.1;
        strayed += off * 0.1;
        if (off > worst) [worst, worstAt] = [off, `${here} lane ${lane.id}`];
      }
      let turned = v.heading - k.heading;
      turned = Math.abs(Math.atan2(Math.sin(turned), Math.cos(turned)));
      if (onLane && (turned / 0.1) * v.speed > sideways) [sideways, sideAt] = [(turned / 0.1) * v.speed, `${here} lane ${lane.id}, ${f1(v.speed)} m/s`];
      if ((k.speed - v.speed) / 0.1 > 6 && v.speed > 2 && !cars.some((o) => o !== k && !o.v.removed && Math.hypot(o.v.pos.x - v.pos.x, o.v.pos.z - v.pos.z) < 25)) {
        const why = (v.ai as unknown as { limiter: string }).limiter;
        tally(hard, `${why}, ${onLane ? 'on the lane' : 'at the junction'}`);
        if (hardAt.length < 400) hardAt.push(`${here} ${k.speed.toFixed(1)} to ${v.speed.toFixed(1)}: ${why} lane ${k.last?.id}`);
      }
      k.speed = v.speed;
      k.heading = v.heading;
      const body = { x: v.pos.x, z: v.pos.z, hw: v.halfW + 0.04, hl: v.halfL + 0.04, h: v.heading };
      obbBounds(body, box);
      world.grid.query(box.minX, box.minZ, box.maxX, box.maxZ, (c) => {
        if (c.y1 < v.pos.y + 0.25 || c.y0 > v.pos.y + 1.4) return;
        if (c.circle) {
          // (Its middle in the body's own frame: x across, z along.)
          const [dx, dz, sin, cos] = [c.cx - v.pos.x, c.cz - v.pos.z, Math.sin(v.heading), Math.cos(v.heading)];
          const out = Math.hypot(Math.max(0, Math.abs(dx * cos - dz * sin) - body.hw), Math.max(0, Math.abs(dx * sin + dz * cos) - body.hl));
          if (out >= c.r) return;
        } else if (!obbVsBox(body, c, contact)) return;
        tally(touched, `${c.tag}${c.breakable ? ' (breaks)' : ''} at (${c.cx.toFixed(0)}, ${c.cz.toFixed(0)})`, 0.1);
        if (say) console.log(`${c.tag}: car ${here}, started on ${k.from.id}, now on ${k.last?.id}${k.turn ? `, ${k.turn.kind} into ${k.turn.to.id}, radius ${f1(k.turn.radius ?? 0)}` : ''}, ${f1(v.speed)} m/s`);
      });
      if (!world.isOnRoad(v.pos.x, v.pos.z)) tally(offRoad, here, 0.1);
    }
  }
  for (const k of cars) if (!k.v.removed) sim.removeVehicle(k.v);
  sim.update(DT, neutralInput());
}
if (say) for (const h of hardAt) console.log('hard', h);
const list = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([k, n]) => `${k} ${f1(n)} s`).join('; ') || 'nothing';
console.log(`${plan}, ${kind}: ${order.length} ${everyTurn ? 'turns' : 'lanes'}, ${turns} turns taken, ${(carSecs / 60).toFixed(0)} car-minutes, ${f2(dist / carSecs)} m/s, ${gone} lost their driver`);
console.log(`stood over 45 s: ${stuck.length} ${stuck.join('; ')}`);
console.log(`touched: ${list(touched)}`);
console.log(`middle off the road: ${list(offRoad)}`);
console.log(`off the lane's middle ${f2(strayed / laneSecs)} m on average, at most ${f2(worst)} at ${worstAt}; sideways at most ${f1(sideways)} m/s2 at ${sideAt}`);
console.log(`hard braking with nobody near (tenths of a second): ${[...hard].map(([k, n]) => `${k} ${n}`).join('; ') || 'none'}`);
