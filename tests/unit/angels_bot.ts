// The Angel's Share played as a player plays it, on foot and at the helm: his ways are found over the water or the ground
// on a grid of points, his boat keeps an eye on the patrol, and he fires at whoever fires at him.

import { circleVsObb, makeContact } from '../../src/core/collision';
import type { Vehicle } from '../../src/sim/entities';
import type { PlayerInput } from '../../src/sim/input';
import type { MissionCtx } from '../../src/sim/missions/runner';
import { harbourSpots } from '../../src/sim/missions/spots';
import type { Sim } from '../../src/sim/sim';
import { vehicleObb } from '../../src/sim/vehiclePhysics';
import { aimAt, input } from './helpers';

const DT = 1 / 60;
interface P {
  x: number;
  z: number;
}

/** The shortest way over points `cell` m apart that are `open`, or null. */
export function wayOver(open: (x: number, z: number) => boolean, from: P, to: P, cell: number): P[] | null {
  // (On one lattice whoever asks, so that a point is looked at once: see depthOf.)
  const [ox, oz] = [Math.round(from.x / cell) * cell, Math.round(from.z / cell) * cell];
  const key = (i: number, j: number) => (i + 2048) * 4096 + j + 2048;
  const [ti, tj] = [Math.round((to.x - ox) / cell), Math.round((to.z - oz) / cell)];
  const cost = new Map<number, number>([[key(0, 0), 0]]);
  const back = new Map<number, number>();
  const shut = new Set<number>();
  const heap: Array<[number, number, number]> = [[Math.hypot(ti, tj), 0, 0]];
  const push = (e: [number, number, number]) => {
    let i = heap.push(e) - 1;
    while (i > 0 && heap[(i - 1) >> 1]![0] > heap[i]![0]) {
      const p = (i - 1) >> 1;
      [heap[p], heap[i]] = [heap[i]!, heap[p]!];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0]!;
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      for (let i = 0; ; ) {
        const [l, r] = [2 * i + 1, 2 * i + 2];
        let m = i;
        if (l < heap.length && heap[l]![0] < heap[m]![0]) m = l;
        if (r < heap.length && heap[r]![0] < heap[m]![0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i]!, heap[m]!];
        i = m;
      }
    }
    return top;
  };
  while (heap.length > 0 && shut.size < 200_000) {
    const [, i, j] = pop();
    const k = key(i, j);
    if (shut.has(k)) continue;
    shut.add(k);
    if (Math.abs(i - ti) <= 1 && Math.abs(j - tj) <= 1) {
      const out: P[] = [to];
      for (let q: number | undefined = k; q !== undefined && q !== key(0, 0); q = back.get(q)) out.push({ x: ox + (Math.floor(q / 4096) - 2048) * cell, z: oz + ((q % 4096) - 2048) * cell });
      return out.reverse();
    }
    for (let di = -1; di <= 1; di++) {
      for (let dj = -1; dj <= 1; dj++) {
        if (!di && !dj) continue;
        const n = key(i + di, j + dj);
        if (shut.has(n) || !open(ox + (i + di) * cell, oz + (j + dj) * cell)) continue;
        const c = cost.get(k)! + Math.hypot(di, dj);
        if (c >= (cost.get(n) ?? Infinity)) continue;
        cost.set(n, c);
        back.set(n, k);
        push([c + Math.hypot(ti - i - di, tj - j - dj), i + di, j + dj]);
      }
    }
  }
  return null;
}

/** The water's depth every 1.5 m, each point asked for once. */
const depths = new WeakMap<object, Map<number, number>>();
function depthOf(w: Sim['world'], x: number, z: number): number {
  let map = depths.get(w.layout);
  if (!map) depths.set(w.layout, (map = new Map()));
  const [i, j] = [Math.round(x / 1.5), Math.round(z / 1.5)];
  const k = (i + 4096) * 8192 + j + 4096;
  let d = map.get(k);
  if (d === undefined) map.set(k, (d = w.waterDepth(i * 1.5, j * 1.5)));
  return d;
}
/** As patrol.ts has it, by those points. */
function landBetween(w: Sim['world'], ax: number, az: number, bx: number, bz: number): boolean {
  const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 4);
  for (let i = 1; i < n; i++) if (depthOf(w, ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n) < 0) return true;
  return false;
}

export interface AngelsPlan {
  boat: 'speedboat' | 'dinghy';
  /** He goes straight over, whatever the patrol does, or watches it go its round and keeps out of its way. */
  careful: boolean;
  /** Between Ferry Island and Willow Island, as the patrol goes, or round the far side of Ferry Island. */
  way: 'east' | 'west';
  /** Seconds he looks at the water before he goes. */
  waits: number;
  to: 'lou' | 'castle';
  /** From the quay, in the car at the kerb or on foot. */
  leaves: 'foot' | 'car';
}

const at = (a: P, b: P) => Math.hypot(a.x - b.x, a.z - b.z);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** What he does each frame. */
export function angelsPlayer(sim: Sim, m: MissionCtx, plan: AngelsPlan): () => PlayerInput {
  const w = sim.world;
  const spots = harbourSpots(w);
  const p = sim.player;
  // (Past Gull Island it is narrow.)
  const berth = plan.way === 'west' ? 3 : 4;
  const pad = 4;
  const piers = w.layout.plan.jetties!.map((j) => j.rect);
  const pier = (x: number, z: number, by: number) => piers.some((q) => x > q.minX - by && x < q.maxX + by && z > q.minZ - by && z < q.maxZ + by);
  const deep = (x: number, z: number) => !pier(x, z, pad) && [0, 1, 2, 3, 4, 5, 6, 7].every((a) => depthOf(w, x + Math.sin((a * Math.PI) / 4) * berth, z + Math.cos((a * Math.PI) / 4) * berth) > 0.9);
  const dry = (x: number, z: number) => w.waterDepth(x, z) < -0.05 && w.isFree(x, z, 0.5);
  let way: P[] = [];
  let goal: P | null = null;
  let again = Infinity;
  let pressed = 0;
  let waited = 0;
  let afoot = 0;
  let ashoreFor = 0;
  let last = { x: 0, z: 0, t: 0 };
  const follow = (to: P, open: (x: number, z: number) => boolean, cell: number, near: number): P => {
    const me = sim.playerPos();
    if (!goal || at(goal, to) > 1 || sim.time > again) {
      goal = { ...to };
      // (Hard by a beach there is none to be found: straight for it, till he has more water round him.)
      way = wayOver(open, me, to, cell) ?? [to];
      again = way.length === 1 && at(me, to) > 20 ? sim.time + 1.5 : Infinity;
    }
    while (way.length > 1 && at(way[0]!, me) < near) way.shift();
    return way[0]!;
  };
  const press = () => (pressed = (pressed + 1) % 24) === 0;
  const walk = (to: P, sprint = true): PlayerInput => {
    const q = follow(to, dry, 1.5, 1.6);
    const me = sim.playerPos();
    // Stuck on somebody or something: a new way from here.
    if (sim.time - last.t > 3) {
      if (at(last, me) < 1) goal = null;
      last = { x: me.x, z: me.z, t: sim.time };
    }
    const yaw = Math.atan2(q.x - me.x, q.z - me.z);
    // He looks before he crosses: a car that would be where he is about to be goes first.
    const [sx, sz] = [Math.sin(yaw) * 6, Math.cos(yaw) * 6];
    const hit = (go: number) =>
      sim.vehicles.some((v) => v.speed > 3 && at(v.pos, me) < 45 && [0.3, 0.6, 0.9, 1.2, 1.5, 1.8].some((t) => {
        const [dx, dz] = [me.x + sx * t * go - v.pos.x - v.vel.x * t, me.z + sz * t * go - v.pos.z - v.vel.z * t];
        const [f, r] = [dx * Math.sin(v.heading) + dz * Math.cos(v.heading), dx * Math.cos(v.heading) - dz * Math.sin(v.heading)];
        return Math.abs(f) < v.halfL + 2 && Math.abs(r) < v.halfW + 1.2;
      }));
    if (hit(1) && !hit(0)) return input({ cameraYaw: yaw });
    return input({ moveZ: 1, cameraYaw: yaw, sprint });
  };
  const fight = (): PlayerInput | null => {
    let best = null;
    let d = 45;
    for (const c of m.characters) {
      if (c.role !== 'gang' || !c.alive || c.removed || c.vehicle || c.brain!.mode === 'stand' || at(c.pos, p.pos) > d || !w.lineOfSight(p.pos.x, p.pos.y + 1.5, p.pos.z, c.pos.x, c.pos.y + 1.2, c.pos.z)) continue;
      best = c;
      d = at(c.pos, p.pos);
    }
    // (The gun is out for as long as there is somebody to use it on.)
    p.inventory.current = best ? 'pistol' : 'fists';
    if (!best) return null;
    const beat = Math.floor(sim.time * 60) % 16 === 0;
    return aimAt(sim, { x: best.pos.x, y: best.pos.y + 1.2, z: best.pos.z }, { aim: true, firePressed: beat, fire: beat, reload: false });
  };
  const patrol = () => m.vehicles.find((v) => v.spec.class === 'boat' && v.driver && !v.driver.isPlayer);
  /** As far as he keeps from the boat whichever way it looks, the Muskie's engine turning its light on him; and how fast he expects to go. */
  const reach = plan.boat === 'speedboat' ? 70 : 34;
  const pace = plan.boat === 'speedboat' ? 20 : 12;
  const lookAhead = plan.boat === 'speedboat' ? 13 : 7;
  const { course } = spots;
  const open = (x: number, z: number) => x > -260 && x < 520 && z > 560 && z < 960 && deep(x, z) && (chased || (plan.way === 'east' ? x > -30 || z < 700 : x < 118 || z > 800 || z < 690));
  let look = 0;
  /** Chased off the way he meant to take, he goes home by any. */
  let chased = false;
  let holds = false;
  /** How long he waits for the patrol in all (s): in a Muskie he is off again soon enough. */
  const patience = plan.boat === 'speedboat' ? 70 : 150;

  /** Whether the patrol, going on round as it does, would hear or light him in the next seconds if he went on (or stayed). */
  const caught = (v: Vehicle, b: Vehicle, goes: boolean): boolean => {
    // Which leg it is on: the one it is nearest to that runs its way.
    let next = 0;
    let least = Infinity;
    course.forEach(([x, z], i) => {
      const [px, pz] = course[(i + course.length - 1) % course.length]!;
      const l = Math.hypot(x - px, z - pz);
      const t = Math.max(0, Math.min(1, ((b.pos.x - px) * (x - px) + (b.pos.z - pz) * (z - pz)) / (l * l)));
      const d = Math.hypot(px + (x - px) * t - b.pos.x, pz + (z - pz) * t - b.pos.z) + (((x - px) * Math.sin(b.heading) + (z - pz) * Math.cos(b.heading)) / l < 0.2 ? 60 : 0);
      if (d < least) [least, next] = [d, i];
    });
    let [bx, bz] = [b.pos.x, b.pos.z];
    let [mx, mz] = [v.pos.x, v.pos.z];
    let k = 0;
    for (let t = 0; t < 22; t += 0.5) {
      let [gx, gz] = course[next]!;
      let d = Math.hypot(gx - bx, gz - bz);
      if (d < 5) {
        next = (next + 1) % course.length;
        [gx, gz] = course[next]!;
        d = Math.hypot(gx - bx, gz - bz);
      }
      const [hx, hz] = [(gx - bx) / d, (gz - bz) / d];
      bx += hx * 3.75;
      bz += hz * 3.75;
      for (let left = goes ? pace * 0.5 : 0; left > 0 && k < way.length; ) {
        const l = Math.hypot(way[k]!.x - mx, way[k]!.z - mz);
        const s = Math.min(1, left / Math.max(l, 0.01));
        mx += (way[k]!.x - mx) * s;
        mz += (way[k]!.z - mz) * s;
        left -= l;
        if (s === 1) k++;
      }
      const off = Math.hypot(mx - bx, mz - bz);
      const before = (mx - bx) * hx + (mz - bz) * hz > off * 0.5;
      if ((goes && off < reach || before && off < 58) && !landBetween(w, bx, bz, mx, mz)) return true;
    }
    return false;
  };

  let aground = 0;
  let backs = 0;
  /** The way out of their light: to the nearest water with land between it and them, or too far off for them, the longer way counted for where they will be by then. */
  const cover = (v: Vehicle, b: Vehicle): P[] | null => {
    const cell = 6;
    const from: P = { x: Math.round(v.pos.x / cell) * cell, z: Math.round(v.pos.z / cell) * cell };
    const back = new Map<string, P | null>([['0,0', null]]);
    let edge: Array<[number, number]> = [[0, 0]];
    // At cruising speed even the shortest path on the next ring takes at least n * cell / pace.
    let best = Infinity;
    let safe: P[] | null = null;
    for (let n = 0; n < 42 && edge.length > 0 && n * cell / pace < best; n++) {
      const on: Array<[number, number]> = [];
      for (const [i, j] of edge) {
        const here = { x: from.x + i * cell, z: from.z + j * cell };
        // (A Puffin gets behind something; a Muskie runs, and round a corner only if that is on its way.)
        const clear = at(here, b.pos) > 118 || (n > (plan.boat === 'speedboat' ? 8 : 0) && landBetween(w, b.pos.x, b.pos.z, here.x, here.z));
        if (n > 0 && clear) {
          const out: P[] = [];
          for (let q: P | null = { x: i, z: j }; q; q = back.get(`${q.x},${q.z}`) ?? null) out.push({ x: from.x + q.x * cell, z: from.z + q.z * cell });
          const path = out.reverse().slice(1);
          // Allow for the turn to the first waypoint. A gap just astern can take longer to reach than one ahead.
          const aim = path.find((q) => at(q, v.pos) >= lookAhead) ?? here;
          const turn = Math.abs(wrap(Math.atan2(aim.x - v.pos.x, aim.z - v.pos.z) - v.heading));
          const t = n * cell / pace + turn / v.spec.boat!.turnRate;
          if (t < best) { best = t; safe = path; }
          continue;
        }
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
          const k = `${i + di},${j + dj}`;
          if (back.has(k) || !deep(from.x + (i + di) * cell, from.z + (j + dj) * cell)) continue;
          back.set(k, { x: i, z: j });
          on.push([i + di, j + dj]);
        }
      }
      edge = on;
    }
    return safe;
  };
  let hide: P[] | null = null;
  let hides = 0;
  let dodge: P[] | null = null;
  let until = 0;
  const sail = (v: Vehicle, to: P): PlayerInput => {
    const them = patrol();
    // (On the sand, or among the boats at the dock, before they have called it in he is out of it as well.)
    const left = Number(/SEES YOU (\d+)/.exec(m.counter ?? '')?.[1] ?? 0);
    if (left > 0 && them && at(v.pos, to) > Math.max(70, left * pace * 0.6)) {
      if (!hide || (hides += DT) > 1.5) {
        hides = 0;
        hide = cover(v, them) ?? hide;
        goal = null;
      }
      chased = true;
      while (hide && hide.length > 1 && at(hide[0]!, v.pos) < lookAhead) hide.shift();
      if (hide && at(v.pos, hide[0]!) > 5) {
        way = hide;
        return steer(v, hide[0]!);
      }
      if (hide) return input({ brake: v.speed > 1 ? 0.14 : 0 });
    } else hide = null;
    return helm(v, to);
  };
  const helm = (v: Vehicle, to: P): PlayerInput => {
    if (at(v.pos, to) < 8 || (v.speed < 0.3 && at(v.pos, to) < 25)) {
      if (v.speed > 2) return input({ brake: 1 });
      return input({ enterExit: press() });
    }
    // (From where he is he may have to find his way out of the shallows first.)
    const q = follow(to, (x, z) => open(x, z) || (Math.hypot(x - v.pos.x, z - v.pos.z) < 40 && depthOf(w, x, z) > 0.4 && !pier(x, z, 4)), 3, plan.boat === 'speedboat' ? 10 : 6);
    const b = patrol();
    if (plan.careful && b && (!m.counter || m.counter.includes('SEES'))) holds = false;
    // (Once a Muskie is off, it is off: everybody has heard it.)
    else if (plan.boat === 'speedboat' && at(v.pos, spots.dock) > 30 && at(v.pos, spots.landing) > 30) holds = false;
    else if (plan.careful && b && sim.time > look) {
      look = sim.time + 0.5;
      const goes = caught(v, b, true);
      const stays = goes && caught(v, b, false);
      holds = waited < patience && goes && !stays;
      // On its way to him, wherever he stands: behind something while there is time.
      if (stays && plan.boat === 'dinghy' && waited < patience) {
        dodge = cover(v, b);
        until = sim.time + 1;
      }
    }
    if (dodge && sim.time < until && plan.careful) {
      waited += DT;
      while (dodge.length > 1 && at(dodge[0]!, v.pos) < 7) dodge.shift();
      goal = null;
      way = dodge;
      if (at(v.pos, dodge[0]!) > 4) return steer(v, dodge[0]!);
      return input({ brake: v.speed > 1 ? 0.14 : 0 });
    }
    if (plan.careful && holds) {
      waited += DT;
      aground = 0;
      was = { x: v.pos.x, z: v.pos.z, t: sim.time };
      return input({ brake: v.speed > 1 ? 0.14 : 0 });
    }
    // Run aground: astern for a while, and a new way from there.
    if ((backs -= DT) > 0) {
      goal = null;
      return input({ brake: 1 });
    }
    aground = v.speed < 0.5 ? aground + DT : 0;
    if (aground > 2) {
      aground = 0;
      backs = 2.5;
    }
    return steer(v, q);
  };
  let was = { x: 0, z: 0, t: 0 };
  let hop: P | null = null;
  let turns = 0;
  const steer = (v: Vehicle, to: P): PlayerInput => {
    // Nowhere for eight seconds with the engine on: astern, and off to one side or the other before he tries again.
    if (sim.time - was.t > 8) {
      if (sim.time - was.t < 12 && at(was, v.pos) < 5) {
        for (let k = 0; k < 8 && !hop; k++) {
          const a = v.heading + Math.PI + (++turns * 2.4);
          const s = { x: v.pos.x + Math.sin(a) * 24, z: v.pos.z + Math.cos(a) * 24 };
          if (deep(s.x, s.z)) hop = s;
        }
        backs = 2.5;
      } else hop = null;
      was = { x: v.pos.x, z: v.pos.z, t: sim.time };
    }
    if ((backs -= DT) > 0) return input({ brake: 1 });
    if (hop && at(hop, v.pos) < 7) hop = null;
    const q = hop ?? to;
    const err = wrap(Math.atan2(q.x - v.pos.x, q.z - v.pos.z) - v.heading);
    // As fast as the way ahead is straight: he looks as far as it takes him to slow down.
    let far = at(q, v.pos);
    let bend = Math.abs(err);
    for (let k = 1; k < way.length && far < 8 + v.speed * 1.6; k++) {
      const [a, c] = [way[k - 1]!, way[k]!];
      far += at(a, c);
      bend = Math.max(bend, Math.abs(wrap(Math.atan2(c.x - v.pos.x, c.z - v.pos.z) - v.heading)));
    }
    const quick = plan.boat === 'speedboat' ? 1.6 : 1;
    const most = bend > 0.7 ? 5 * quick : bend > 0.35 ? 9 * quick : pace * 1.2;
    return input({ throttle: v.speed < most ? (Math.abs(err) > 0.9 ? 0.35 : 1) : 0, brake: v.speed > most + 3 ? 0.6 : 0, steer: Math.max(-1, Math.min(1, -err * 2.5)) });
  };

  // Keep heading for the same boat across the shallows, even when the other one is still back at the quay.
  const nearest = () => m.vehicles.filter((v) => v.spec.class === 'boat' && !v.driver && !v.removed && v.drivable)
    .sort((a, b) => at(a.pos, p.pos) - at(b.pos, p.pos))[0];

  // When the way ashore runs through a hull, swim across its face until there's a clear stroke.
  const hull = { x: 0, z: 0, h: 0, hw: 0, hl: 0 };
  const hit = makeContact();
  const swim = (to: P, boarding: Vehicle | null): PlayerInput => {
    const yaw = Math.atan2(to.x - p.pos.x, to.z - p.pos.z);
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    for (const v of m.vehicles) {
      if (v === boarding || v.removed || v.spec.class !== 'boat') continue;
      if (!circleVsObb(p.pos.x + dx * p.radius, p.pos.z + dz * p.radius, p.radius, vehicleObb(v, hull), hit)) continue;
      const side = (p.pos.x - v.pos.x) * dz > (p.pos.z - v.pos.z) * dx ? 1 : -1;
      return input({ moveZ: 1, cameraYaw: Math.atan2(-side * hit.nz, side * hit.nx) });
    }
    return input({ moveZ: 1, cameraYaw: yaw, enterExit: !!boarding && press() });
  };

  return () => {
    if (p.state === 'inVehicle' || p.vehicle) {
      const v = p.vehicle;
      if (!v || v.spec.class !== 'boat') return input({ enterExit: press() });
      const home = m.checkpointReached >= 2;
      if (!home && (afoot += DT) < plan.waits) return input({});
      return sail(v, home ? { x: spots.dock.x + (plan.way === 'west' ? -6 : 6), z: spots.dock.z + 19 } : { x: spots.landing.x, z: spots.landing.z - 6 });
    }
    if (p.state === 'swimming') {
      if (m.checkpointReached === 1 && p.pos.z > 815) return input({ moveZ: 1, cameraYaw: Math.atan2(spots.cask.x - p.pos.x, spots.cask.z - p.pos.z) + 0.9 * Math.sin(sim.time * 0.5) });
      const boat = m.checkpointReached < 2 || p.pos.z > 700 ? nearest() : null;
      return boat ? swim(boat.pos, boat) : swim(spots.dock, null);
    }
    const gun = fight();
    if (gun) return gun;
    if (m.checkpointReached < 1) return walk(spots.dock);
    if (m.checkpointReached < 2) {
      if (p.pos.z > 830) {
        // (He knows the riddle's answer; how a stranger to it fares is the test's to ask.)
        return sim.distToPlayer(spots.cask.x, spots.cask.z) < 2 ? input({ interact: press() }) : walk(spots.cask);
      }
      const boat = m.vehicles.find((v) => v.kind === plan.boat && !v.driver && !v.removed);
      if (boat) return aboard(boat);
      return input({});
    }
    if (m.checkpointReached < 3) {
      const boat = nearest();
      // He stays on the sand until the light has gone out of the lagoon, and is behind Willow Island.
      const b = patrol();
      if (plan.careful && m.counter === null && ashoreFor < 110 && p.pos.z > 840 && b && (plan.boat === 'speedboat' ? at(b.pos, p.pos) < 150 : !(b.pos.x > 240 && b.pos.z < 780))) {
        ashoreFor += DT;
        return input({});
      }
      return boat ? aboard(boat) : input({});
    }
    return walk(plan.to === 'lou' ? spots.lane : spots.gate);
  };

  function aboard(boat: Vehicle): PlayerInput {
    const d = at(boat.pos, p.pos);
    // (Over the planks or the sand, with nothing in between.)
    return input({ moveZ: d < 3 ? 0 : 1, cameraYaw: Math.atan2(boat.pos.x - p.pos.x, boat.pos.z - p.pos.z), sprint: d > 12, enterExit: d < 7 && press() });
  }
}
