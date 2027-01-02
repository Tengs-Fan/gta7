// Measures what a player meets in a car chase, and what the police do when he hides, without a browser:
//   npx tsx scripts/chase-bench.ts <out.json> [scenes] [levels] [places] [seeds] [seconds]
// chase: a getaway car driven well for so long (90 s), which cannot be wrecked, its driver not hurt: how often he is boxed in
// and how he gets out, how often and how hard police cars hit him and turn him round, what that and their bullets would
// have cost him, and what he meets by way of roadblocks.
// shop, park, roof: on foot he runs into a shop, across a park, or under a garage's roof at once, before anybody is there, and
// stands there with empty hands; shopSeen, parkSeen, roofSeen: only when the first officer sees him. swap, keep: out of their sight a hundred metres off he takes another car, or stays in the
// one they look for, and drives on with the traffic.

import { writeFileSync } from 'node:fs';
import type { Vehicle } from '../src/sim/entities';
import type { PlayerInput } from '../src/sim/input';
import { Sim } from '../src/sim/sim';
import { toWorld } from '../src/world/frame';
import { laneHeading, laneX, laneZ } from '../src/world/roads';
import { StaticWorld } from '../src/world/staticWorld';
import { input, placeInCar } from '../tests/unit/helpers';
import { fleeBot, shoving } from '../tests/unit/r2_police_helpers';

const STARTS: Record<string, Array<[number, number]>> = {
  city: [[120, -60], [0, -150], [-380, -420], [60, 250]],
  county: [[-900, -280], [-1300, -100], [-1900, 100], [-900, 200]],
  cedar: [[-3800, 100], [-3900, 200], [-3700, 300], [-3850, 0]],
};
const DT = 1 / 60;
const [, , out, sceneArg, levelArg, placeArg, seedArg, secondArg] = process.argv;
if (!out) throw new Error('usage: tsx scripts/chase-bench.ts <out.json> [scenes] [levels] [places] [seeds] [seconds]');
const scenes = (sceneArg || 'chase,shop,park,roof,shopSeen,parkSeen,roofSeen,swap,keep').split(',');
const levels = (levelArg || '1,2,3,4,5').split(',').map(Number);
const places = (placeArg || 'city,county,cedar').split(',');
const seeds = Number(seedArg || 4);
const seconds = Number(secondArg || 90);
const world = new StaticWorld();
type Row = Record<string, number | string>;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);

function simAt(seed: number, x: number, z: number): { sim: Sim; lane: ReturnType<Sim['roads']['nearestLane']>['lane']; s: number } {
  const sim = new Sim({ world, seed: 100 + seed * 17, ambient: true, police: true, startHour: 12, streetCrime: true });
  const { lane, s } = sim.roads.nearestLane(x, z);
  return { sim, lane, s };
}

function chase(place: string, level: number, seed: number): Row {
  const [x, z] = STARTS[place]![seed % 4]!;
  const { sim, lane, s } = simAt(seed, x, z);
  const p = sim.player;
  const car = sim.spawnVehicle(seed % 2 ? 'sports' : 'sedan', laneX(lane, s), laneZ(lane, s), laneHeading(lane, s));
  placeInCar(sim, car);
  sim.populate();
  const bot = shoving(car, fleeBot(sim, car, 24 + 4 * (seed % 3), place !== 'city'));
  sim.update(DT, input());
  sim.wanted.setLevel(level);
  const r = { boxes: 0, boxFree: 0, boxHeld: 0, boxTime: 0, hits: 0, hard: 0, turned: 0, carLost: 0, hurt: 0, blocks: 0, met: 0, seenAt: 0, burst: 0, through: 0, held: 0, speed: 0, most: 0 };
  // Boxed in: one in front of him, one beside and one behind (or on the other side) all within 9 m, and he under 60 % of the
  // pace he had when they closed.
  let boxed = 0;
  let pace = 0;
  let freeFor = 0;
  let boxWas = false;
  const near = (v: Vehicle) => v.owner === 'police' && !v.removed && !v.destroyed && !sim.roadblocks.isParked(v) && Math.hypot(v.pos.x - car.pos.x, v.pos.z - car.pos.z) < 11;
  let hitAt = -9;
  let turnedAt = -9;
  sim.events.on('impact', (e) => {
    if (e.vehicle !== car || e.strength < 2) return;
    if (!sim.vehicles.some((v) => v.owner === 'police' && !v.removed && Math.hypot(v.pos.x - car.pos.x, v.pos.z - car.pos.z) < 6.5)) return;
    r.hits++;
    if (e.strength > 5) r.hard++;
    hitAt = sim.time;
  });
  const met = new Map<number, { seen: number; done: boolean; bursts: number }>();
  let n = 0;
  for (let t = 0; t < seconds; t += DT) {
    if (sim.wanted.level !== level) sim.wanted.setLevel(level);
    sim.wanted.heat = Math.min(sim.wanted.heat, 1e9);
    sim.update(DT, bot(DT));
    r.carLost += Math.max(0, car.spec.health - car.health);
    r.hurt += Math.max(0, p.maxHealth - p.health);
    car.health = car.spec.health;
    p.health = p.maxHealth;
    if (sim.time % 30 < DT) car.flat.fill(false);
    n++;
    r.speed += car.speed;
    const fx = Math.sin(car.heading);
    const fz = Math.cos(car.heading);
    const about = sim.vehicles.filter(near).map((v) => ({ along: (v.pos.x - car.pos.x) * fx + (v.pos.z - car.pos.z) * fz, side: (v.pos.x - car.pos.x) * fz - (v.pos.z - car.pos.z) * fx }));
    r.most = Math.max(r.most, about.length);
    const front = about.some((q) => q.along > 3 && Math.abs(q.side) < 3);
    const left = about.some((q) => Math.abs(q.along) < 4.5 && q.side < -1.2);
    const right = about.some((q) => Math.abs(q.along) < 4.5 && q.side > 1.2);
    const back = about.some((q) => q.along < -3 && Math.abs(q.side) < 3);
    const shut = front && ((left && right) || ((left || right) && back));
    if (shut) {
      if (!boxWas && boxed === 0) pace = Math.max(car.speed, 6);
      boxed += DT;
      r.boxTime += DT;
      freeFor = 0;
      if (boxed - DT < 1 && boxed >= 1) r.boxes++;
    } else if (boxed > 0 && (freeFor += DT) > 1.5) {
      // Out of it, by himself, moving again within a few seconds; or held until he stood.
      if (boxed >= 1) (car.speed > Math.max(5, pace * 0.5) ? r.boxFree++ : r.boxHeld++);
      boxed = 0;
    }
    boxWas = shut;
    const slip = car.speed > 6 ? Math.abs(wrap(Math.atan2(car.vel.x, car.vel.z) - car.heading)) : 0;
    if (slip > 0.7 && slip < 2.5 && sim.time - hitAt < 1.2 && sim.time - turnedAt > 3) {
      r.turned++;
      turnedAt = sim.time;
    }
    for (const rb of sim.roadblocks.roadblocks) {
      let m = met.get(rb.id);
      if (!m) {
        met.set(rb.id, (m = { seen: -1, done: false, bursts: 0 }));
        r.blocks++;
      }
      const d = Math.hypot(rb.x - car.pos.x, rb.z - car.pos.z);
      if (m.seen < 0 && world.lineOfSight(car.pos.x, car.pos.y + 1.3, car.pos.z, rb.x, world.groundHeight(rb.x, rb.z) + 1.6, rb.z) && (rb.x - car.pos.x) * car.vel.x + (rb.z - car.pos.z) * car.vel.z > 0) m.seen = d;
      const past = (car.pos.x - rb.x) * -rb.ux + (car.pos.z - rb.z) * -rb.uz;
      if (!m.done && d < 12) {
        m.done = true;
        r.met++;
        r.seenAt += Math.max(0, m.seen);
        (rb.strip?.bursts ?? 0) > 0 ? r.burst++ : 0;
        m.bursts = 1;
      }
      if (m.done && m.bursts > 0 && past > 6 && past < 40) {
        r.through++;
        m.bursts = -1;
      }
      if (m.done && m.bursts > 0 && car.speed < 1) r.held += DT;
    }
  }
  return { ...r, speed: r.speed / n, seenAt: r.met ? r.seenAt / r.met : 0 };
}

/** Where he is when the first officer sees him, and where he runs to. */
function hideout(scene: string, seed: number): { from: [number, number]; to: [number, number] } | null {
  if (scene === 'shop') {
    const shops = world.places.list;
    const q = shops[(seed * 7 + 2) % shops.length]!;
    // Behind something in the room, away from the door, where there is room to stand.
    for (const [a, d] of [[0.15, 0.85], [0.85, 0.85], [0.85, 0.5], [0.15, 0.5], [0.5, 0.6]] as const) {
      const at = q.at(q.plan.w * a, q.plan.d * d);
      if (world.isFree(at.x, at.z, 0.35)) return { from: [q.outside.x, q.outside.z], to: [at.x, at.z] };
    }
    return { from: [q.outside.x, q.outside.z], to: [q.inside.x, q.inside.z] };
  }
  if (scene === 'park') {
    const parks = world.layout.blocks.filter((b) => b.district === 'park');
    const b = parks[seed % parks.length]!;
    const { lot, frame } = b;
    const a = toWorld(frame, lot.minX + 2, lot.minZ + 2);
    const c = toWorld(frame, lot.minX + (lot.maxX - lot.minX) * 0.62, lot.minZ + (lot.maxZ - lot.minZ) * 0.58);
    const f = world.findFreeSpot(a.x, a.z, 0.5, 8);
    const g = world.findFreeSpot(c.x, c.z, 0.5, 8);
    return f && g ? { from: [f.x, f.z], to: [g.x, g.z] } : null;
  }
  const garages = world.layout.garages;
  const g = garages[seed % garages.length]!;
  const mid = toWorld(g.frame, (g.rect.minX + g.rect.maxX) / 2, (g.rect.minZ + g.rect.maxZ) / 2);
  const poi = world.layout.pois.find((q) => q.id === g.poi);
  return poi ? { from: [poi.x, poi.z], to: [mid.x, mid.z] } : null;
}

const blank = { seen: -1, hid: -1, searched: 0, again: 0, came: 0, nearest: 999, heli: 0, busted: -1, dead: -1, away: -1 };

function hide(name: string, level: number, seed: number): Row | null {
  const late = name.endsWith('Seen');
  const spot = hideout(name.replace('Seen', ''), seed);
  if (!spot) return null;
  const { sim } = simAt(seed, spot.from[0], spot.from[1]);
  const p = sim.player;
  p.pos.x = spot.from[0];
  p.pos.z = spot.from[1];
  p.pos.y = world.groundHeight(p.pos.x, p.pos.z);
  sim.populate();
  sim.update(DT, input());
  sim.wanted.setLevel(level);
  const r = { ...blank };
  let searching = false;
  let inside = false;
  for (let t = 0; t < 150; t += DT) {
    const law = sim.characters.filter((c) => c.isLaw && c.alive && !c.removed);
    const pos = p.pos;
    if (r.seen < 0 && (!late || t > 40 || law.some((c) => {
      const q = c.vehicle ? c.vehicle.pos : c.pos;
      return Math.hypot(q.x - pos.x, q.z - pos.z) < 45 && world.lineOfSight(q.x, q.y + 1.5, q.z, pos.x, pos.y + 1.4, pos.z);
    }))) r.seen = t;
    let inp: PlayerInput = input();
    const d = Math.hypot(spot.to[0] - pos.x, spot.to[1] - pos.z);
    if (r.seen >= 0 && !inside) {
      const w = world.places.way(pos.x, pos.z, spot.to[0], spot.to[1]) ?? sim.cover.way(pos.x, pos.z, spot.to[0], spot.to[1], pos.y);
      const yaw = Math.atan2(w.x - pos.x, w.z - pos.z);
      inp = input({ cameraYaw: yaw, moveZ: 1, sprint: d > 4 });
      if (d < 0.9 || t - r.seen > 20) {
        inside = true;
        r.hid = t;
      }
    }
    sim.update(DT, inp);
    if (inside) {
      if (sim.wanted.searching) r.searched += DT;
      if (searching && !sim.wanted.searching && sim.wanted.level > 0) r.again++;
      searching = sim.wanted.searching;
      if (sim.helis.some((h) => sim.wanted.heliSees(h, pos.x, pos.z, pos.y))) r.heli += DT;
      for (const c of law) if (!c.vehicle) {
        const q = Math.hypot(c.pos.x - pos.x, c.pos.z - pos.z);
        r.nearest = Math.min(r.nearest, q);
        if (q < 6) r.came = 1;
      }
    }
    const end = sim.players[0]!.deathKind;
    if (end) {
      r[end === 'wasted' ? 'dead' : 'busted'] = t - Math.max(0, r.seen);
      break;
    }
    if (sim.wanted.level === 0) {
      r.away = t - Math.max(0, r.seen);
      break;
    }
  }
  return r;
}

function drive(scene: string, place: string, level: number, seed: number): Row {
  const [x, z] = STARTS[place]![seed % 4]!;
  const { sim, lane, s } = simAt(seed, x, z);
  const p = sim.player;
  let car = sim.spawnVehicle('sports', laneX(lane, s), laneZ(lane, s), laneHeading(lane, s), 0xc0392b);
  placeInCar(sim, car);
  sim.populate();
  let bot = shoving(car, fleeBot(sim, car, 28, place !== 'city'));
  sim.update(DT, input());
  sim.wanted.setLevel(level);
  const r = { ...blank };
  let searching = false;
  let lost = false;
  for (let t = 0; t < 170; t += DT) {
    if (!lost && t > 22) {
      // He has slipped round a few corners: a hundred metres from where they last saw him.
      const w = sim.wanted;
      const spots = sim.roads.lanes.filter((l) => l.length > 40).map((l) => ({ l, x: laneX(l, l.length / 2), z: laneZ(l, l.length / 2) })).filter((q) => Math.abs(Math.hypot(q.x - car.pos.x, q.z - car.pos.z) - 100) < 25 && !w.copWitness(q.x, q.z, 90, 0) && sim.traffic.isClear(q.x, q.z, 7));
      if (spots.length) {
        const q = spots[(seed * 31) % spots.length]!;
        const h = laneHeading(q.l, q.l.length / 2);
        if (scene === 'swap') {
          const old = car;
          sim.unseat(p);
          old.removed = true;
          car = sim.spawnVehicle('sedan', q.x, q.z, h, 0xdde0e2);
          placeInCar(sim, car);
        } else {
          car.pos.x = q.x;
          car.pos.z = q.z;
          car.heading = h;
          car.vel.x = car.vel.z = 0;
          p.pos.x = q.x;
          p.pos.z = q.z;
        }
        bot = fleeBot(sim, car, 12, place !== 'city');
        w.responseUntil = -Infinity;
        w.lastSeen = sim.time - 3;
        w.searching = searching = true;
        lost = true;
        r.hid = t;
      }
    }
    sim.update(DT, bot(DT));
    if (!lost) {
      car.health = car.spec.health;
      p.health = p.maxHealth;
      if (sim.wanted.level !== level) sim.wanted.setLevel(level);
    } else {
      if (sim.wanted.searching) r.searched += DT;
      if (searching && !sim.wanted.searching && sim.wanted.level > 0) r.again++;
      searching = sim.wanted.searching;
      for (const v of sim.vehicles) if (v.owner === 'police' && v.driver && !v.removed) r.nearest = Math.min(r.nearest, Math.hypot(v.pos.x - car.pos.x, v.pos.z - car.pos.z));
    }
    const end = sim.players[0]!.deathKind;
    if (end) {
      r[end === 'wasted' ? 'dead' : 'busted'] = t - Math.max(0, r.hid);
      break;
    }
    if (lost && sim.wanted.level === 0) {
      r.away = t - r.hid;
      break;
    }
  }
  return r;
}

const rows: Array<Row & { scene: string; place: string; level: number; seed: number }> = [];
for (const scene of scenes) {
  const onFoot = /^(shop|park|roof)/.test(scene);
  for (const place of onFoot ? ['any'] : places) {
    for (const level of levels) {
      for (let seed = 0; seed < seeds; seed++) {
        const r = scene === 'chase' ? chase(place, level, seed) : onFoot ? hide(scene, level, seed) : drive(scene, place, level, seed);
        if (r) rows.push({ ...r, scene, place, level, seed });
        console.error(scene, place, level, seed, JSON.stringify(r));
      }
      const set = rows.filter((q) => q.scene === scene && q.place === place && q.level === level);
      const avg = (k: string) => mean(set.map((q) => q[k] as number));
      const f = (v: number, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '-').padStart(6);
      if (scene === 'chase') {
        if (level === levels[0]) console.log('scene    place  *  boxes in-free held  boxT | hits  hard turned carLost hurt | blocks met seenAt burst through heldT | speed most');
        console.log(scene.padEnd(8), place.padEnd(6), level, f(avg('boxes'), 2), f(avg('boxFree'), 2), f(avg('boxHeld'), 2), f(avg('boxTime')), '|', f(avg('hits')), f(avg('hard')), f(avg('turned'), 2), f(avg('carLost'), 0), f(avg('hurt'), 0), '|', f(avg('blocks')), f(avg('met'), 2), f(mean(set.filter((q) => (q.met as number) > 0).map((q) => q.seenAt as number)), 0), f(avg('burst'), 2), f(avg('through'), 2), f(avg('held')), '|', f(avg('speed')), f(avg('most')), `| runs boxed ${set.filter((q) => (q.boxes as number) > 0).length}/${set.length}`);
      } else {
        const end = (k: string) => {
          const e = set.filter((q) => (q[k] as number) >= 0);
          return `${e.length}/${set.length} ${f(mean(e.map((q) => q[k] as number)), 0)}`;
        };
        if (level === levels[0]) console.log('scene    place  *  | dead | busted | away | searched again came nearest heli-sees');
        console.log(scene.padEnd(8), place.padEnd(6), level, '|', end('dead'), '|', end('busted'), '|', end('away'), '|', f(avg('searched')), f(avg('again')), f(avg('came'), 2), f(avg('nearest')), f(avg('heli')));
      }
    }
  }
}
writeFileSync(out, `${JSON.stringify(rows)}\n`);
