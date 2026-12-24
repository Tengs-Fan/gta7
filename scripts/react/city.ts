// The traffic over ten minutes, on the straight grid or on the bent city: a player on foot stands two minutes at each of
// five junctions (the same by name in both cities) and turns round slowly; everything within 130 m of him counts.
// Jams, touches, near misses, hard stops, speed, how cars keep to the road, and the buses' stops.
//
//   npx tsx scripts/react/city.ts [--plan bend|grid] [--seeds 1,2,3] [--places 5] [--secs 120] [--where] [--at 4,7;5,5]
//
// --where: what jammed, touched or left the road, and where.

import type { Vehicle } from '../../src/sim/entities';
import { neutralInput } from '../../src/sim/input';
import { bodyGapAt } from '../../src/sim/driver';
import { Sim } from '../../src/sim/sim';
import type { Lane } from '../../src/world/roads';
import { StaticWorld } from '../../src/world/staticWorld';
import { streetPlan } from '../../src/world/streetPlan';
import { GRID_PLAN } from '../../src/world/streets';
import { arg, DT, f1, f2, nums, setOnFoot } from './common';

const plan = arg('plan', 'grid');
const seeds = nums(arg('seeds', '1,2,3'));
const places = Number(arg('places', '5'));
const secs = Number(arg('secs', '120'));
const where = process.argv.includes('--where');
/** Junctions all over the city, (i, j); each seed takes the next `places` of them. */
const JUNCTIONS = arg('at', '4,7;5,5;7,3;2,6;8,6;3,3;6,8;1,4;9,5;5,2;6,5;3,8;8,2;2,2;7,7').split(';').map((s) => nums(s) as [number, number]);

const sum = { carSecs: 0, dist: 0, moving: 0, over20: 0, jamSecs: 0, longest: 0, touches: 0, impacts: 0, near: 0, hard: 0, off: 0, wrong: 0, busSecs: 0, busDist: 0, busStops: 0, stood: [] as number[], reds: 0 };
const notes: string[] = [];
const kinds = new Map<string, number>();
const why = new Map<string, number>();
/** What the driver was braking for by his own account (DriverAI's limiter), and whether his lane bends. */
const forWhat = new Map<string, number>();
for (const [k, seed] of seeds.entries()) {
  const world = new StaticWorld(undefined, plan === 'bend' ? streetPlan() : GRID_PLAN);
  const sim = new Sim({ world, ambient: true, police: false, seed, startHour: 17, streetCrime: true, serviceVehicles: true });
  sim.cheats.godMode = true;
  sim.missions.noBust = true;
  const { roads } = world;
  const traffic = (v: Vehicle) => !v.removed && !v.destroyed && !!v.ai && !!v.driver && !v.driver.isPlayer && v.owner === 'traffic';
  let here = '';
  const at = { x: 0, z: 0 };
  const note = (what: string, v: Vehicle, more = '') => {
    if (where) notes.push(`seed ${seed} at ${here} ${sim.time.toFixed(0)} s: ${what} ${v.kind} ${v.id} (${v.pos.x.toFixed(0)}, ${v.pos.z.toFixed(0)}) ${more}`);
  };
  sim.events.on('impact', (e) => {
    if (e.vehicle && traffic(e.vehicle) && Math.hypot(e.x - at.x, e.z - at.z) < 130 && (e.strength ?? 0) > 1) {
      sum.impacts++;
      note('impact', e.vehicle, `${(e.strength ?? 0).toFixed(1)} at (${e.x.toFixed(1)}, ${e.z.toFixed(1)}), ${e.vehicle.speed.toFixed(1)} m/s`);
    }
  });
  for (let q = 0; q < places; q++) {
    const [i, j] = JUNCTIONS[(k * places + q) % JUNCTIONS.length]!;
    const n = roads.node(i, j);
    here = `(${i}, ${j})`;
    // On the pavement by the junction.
    const kerb = world.walk.nodes.reduce((m, o) => (Math.hypot(o.x - n.x, o.z - n.z) < Math.hypot(m.x - n.x, m.z - n.z) ? o : m));
    setOnFoot(sim, kerb.x, kerb.z);
    at.x = sim.player.pos.x;
    at.z = sim.player.pos.z;
    sim.populate();
    let yaw = 0;
    const was = new Map<Vehicle, { speed: number; x: number; z: number; stuck: number; stop: number; off: boolean }>();
    const touching = new Set<string>();
    const close = new Map<string, boolean>();
    for (let f = 0; f < secs * 60; f++) {
      sim.player.pos.x = at.x;
      sim.player.pos.z = at.z;
      yaw += 0.15 / 60;
      const d = { x: Math.sin(yaw), y: -0.1, z: Math.cos(yaw) };
      sim.update(DT, { ...neutralInput(), cameraYaw: yaw, aimDir: d, aimOrigin: { x: at.x - d.x * 4.3, y: sim.player.pos.y + 2.6, z: at.z - d.z * 4.3 } });
      if (f % 6) continue;
      const near = sim.vehicles.filter((v) => traffic(v) && Math.hypot(v.pos.x - at.x, v.pos.z - at.z) < 130);
      for (const v of near) {
        const old = was.get(v);
        const [sin, cos] = [Math.sin(v.heading), Math.cos(v.heading)];
        sum.carSecs += 0.1;
        sum.dist += v.speed * 0.1;
        if (v.speed > 1) sum.moving += 0.1;
        // A corner of the body over the kerb.
        const off = v.speed > 1 && [[1, 1], [1, -1], [-1, 1], [-1, -1]].some(([a, b]) => !world.isOnRoad(v.pos.x + sin * v.halfL * 0.92 * a! + cos * v.halfW * 0.92 * b!, v.pos.z + cos * v.halfL * 0.92 * a! - sin * v.halfW * 0.92 * b!));
        if (off) {
          sum.off += 0.1;
          if (!old?.off) note('over the kerb', v, `${v.speed.toFixed(1)} m/s`);
        }
        if (v.stuckTime > 20) {
          sum.jamSecs += 0.1;
          sum.longest = Math.max(sum.longest, v.stuckTime);
          if ((old?.stuck ?? 0) <= 20) {
            sum.over20++;
            note('stands 20 s', v);
          }
        }
        if (old && (old.speed - v.speed) / 0.1 > 6 && v.speed > 2) {
          sum.hard++;
          const lane = roads.nearestLane(v.pos.x, v.pos.z, v.heading);
          const by = sim.characters.some((c) => !c.vehicle && !c.removed && Math.hypot(c.pos.x - v.pos.x, c.pos.z - v.pos.z) < 9 && world.isOnRoad(c.pos.x, c.pos.z)) ? 'people on the road' : near.some((o) => o !== v && Math.hypot(o.pos.x - v.pos.x, o.pos.z - v.pos.z) < 11) ? 'a car near' : lane.lane.length - lane.s < 14 || lane.s < 3 || lane.dist > 2 ? 'at a junction' : 'on the open street';
          why.set(by, (why.get(by) ?? 0) + 1);
          const ai = v.ai as unknown as { limiter: string; blocker: { kind?: string } | null; currentLane(): Lane | null };
          const on = ai.currentLane();
          const what = `${ai.limiter === 'obstacle' ? (ai.blocker ? (ai.blocker.kind ? 'a car' : 'somebody') : 'the car in front') : ai.limiter}, ${on ? (on.pts ? 'bent lane' : 'straight lane') : 'turning'}`;
          forWhat.set(what, (forWhat.get(what) ?? 0) + 1);
          if (where && process.argv.includes('--hard')) note(`hard, ${what}`, v, `${old.speed.toFixed(1)} to ${v.speed.toFixed(1)} m/s`);
        }
        if (v.kind === 'bus') {
          sum.busSecs += 0.1;
          sum.busDist += v.speed * 0.1;
          if (v.atStop >= 0 && (old?.stop ?? -1) < 0) sum.busStops++;
        }
        was.set(v, { speed: v.speed, x: v.pos.x, z: v.pos.z, stuck: v.stuckTime, stop: v.atStop, off });
      }
      for (let a = 0; a < near.length; a++) {
        for (let b = a + 1; b < near.length; b++) {
          const [v, o] = [near[a]!, near[b]!];
          const key = `${v.id}:${o.id}`;
          if (Math.hypot(v.pos.x - o.pos.x, v.pos.z - o.pos.z) > 14) {
            if (close.delete(key)) sum.near++;
            continue;
          }
          const gap = bodyGapAt(v, v.pos.x, v.pos.z, v.heading, o);
          const between = Math.hypot(v.vel.x - o.vel.x, v.vel.z - o.vel.z);
          if (gap > 0.3) touching.delete(key);
          else if (gap < 0.05 && !touching.has(key)) {
            touching.add(key);
            close.delete(key);
            sum.touches++;
            const c = Math.cos(v.heading - o.heading);
            const kind = c > 0.8 ? 'same way' : c < -0.8 ? 'head on' : 'across';
            kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
            note(`touch, ${kind},`, v, `and ${o.kind} ${o.id} at ${between.toFixed(1)} m/s between them`);
          }
          // (Going the same way or past each other in their lanes is no near miss.)
          if (gap < 0.6 && gap >= 0.05 && between > 4 && !touching.has(key) && Math.abs(Math.cos(v.heading - o.heading)) < 0.9) close.set(key, true);
        }
      }
    }
    sum.near += close.size;
  }
}
for (const n of notes) console.log(n);
const cm = sum.carSecs / 60;
console.log(`${plan}, seeds ${seeds.join(',')}, ${places} places of ${secs} s each: ${cm.toFixed(0)} car-minutes, ${(sum.carSecs / (seeds.length * places * secs)).toFixed(1)} cars about`);
console.log(`jams: ${sum.over20} drivers over 20 s, longest ${sum.longest.toFixed(0)} s, ${sum.jamSecs.toFixed(0)} s in all past the 20 (${f2(sum.jamSecs / cm)} a car-minute)`);
console.log(`touches ${sum.touches} (${f2((100 * sum.touches) / cm)} per 100 car-minutes: ${[...kinds].map(([k, n]) => `${k} ${n}`).join(', ') || 'none'}); impacts ${sum.impacts}; near misses ${sum.near} (${f2((100 * sum.near) / cm)})`);
console.log(`hard stops over 6 m/s2 ${sum.hard} (tenths of a second; ${f2(sum.hard / cm)} a car-minute: ${[...why].map(([k, n]) => `${k} ${n}`).join(', ')}); mean speed ${f2(sum.dist / sum.carSecs)} m/s, ${((100 * sum.moving) / sum.carSecs).toFixed(0)} % moving; a corner over the kerb ${((100 * sum.off) / sum.moving).toFixed(2)} % of the time moving`);
console.log(`  braking for: ${[...forWhat].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join('; ')}`);
console.log(`buses: ${f1(sum.busSecs / 60)} bus-minutes, ${sum.busStops} stops (${f2(sum.busStops / (sum.busSecs / 60 || 1))} a bus-minute), ${f2(sum.busDist / (sum.busSecs || 1))} m/s`);
