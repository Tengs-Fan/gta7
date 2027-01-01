// Scripted drivers for chapter 2's car missions, and the runs that measure Last Call and Off the Road with them over
// many seeds: a person's getaway (Last Call) and a person's ram (Off the Road), in the game's own street setting.

import { DriverAI } from '../../src/sim/driver';
import type { Vehicle } from '../../src/sim/entities';
import { Sim } from '../../src/sim/sim';
import { laneOffset, type Lane, laneDX, laneDZ, type Turn } from '../../src/world/roads';
import { freshWorld, input, teleport } from './helpers';
import { KERB_LANE_W, LANE_W } from '../../src/world/constants';
import { chaseCamera } from './r2_police_helpers';
import { roadView } from './road_view';

// As story2_helpers has them (which imports vitest: these run under tsx too).
const CHAPTER1 = ['wheels', 'delivery', 'repo', 'loose_lips', 'heatwave', 'big_score'];
const CHAPTER2 = ['shadow_play', 'room_service', 'showroom', 'off_the_road', 'rush_hour', 'last_call'];

/** A sim as the game makes one for single player (traffic, crowds, police, street crime), every mission before `id` done. */
export function gameSim(id: string, seed: number): Sim {
  const sim = new Sim({ world: freshWorld(), ambient: true, police: true, streetCrime: true, seed, startHour: 15 });
  const all = [...CHAPTER1, ...CHAPTER2];
  for (const m of all.slice(0, all.indexOf(id))) sim.progress.markDone(m);
  sim.update(1 / 60, input());
  return sim;
}

/** DriverAI internals the getaway bot steers with (as the flee bot does, r2_police_helpers). */
interface PathPriv {
  segs: Array<{ lane: Lane | null; turn: Turn | null; length: number }>;
  s: number;
  blockedTime: number;
  reverseTimer: number;
  limiter: string;
  blockerGap: number;
  pointAhead(dist: number): { x: number; z: number };
  chooseTurn(l: Lane): Turn | null;
  gapBehind(v: Vehicle): number;
}

/** Seconds of road ahead over which the bot picks its line, of closing time it keeps from oncoming traffic, the gain (m/s) a new line must bring, and how fast (m/s) it moves across. */
const LOOK = 5;
const ONCOMING = 4.5;
const GAIN = 3;
const SHIFT = 6;
/** How far (m) past the kerb it will put a wheel when the road is blocked: onto the sidewalk or the verge. */
const KERB_OUT = 3;

/**
 * The getaway bot: the flee bot of the police tests (r2_police_helpers' fleeBot, whose code this follows) driving the
 * way a player under the police does. While `goal()` gives a point it takes the turns of the shortest drive there, as
 * a player follows the GPS; with none, straight on or the first legal turn. Its line across the road may run over the
 * kerb (up to KERB_OUT m, clear of the street's fixtures) when the road is blocked, and stood still with something in
 * front of it for longer than a moment, it backs up and pulls round (where the flee bot waits for a line to free).
 */
export function routeBot(sim: Sim, car: Vehicle, goal: () => { x: number; z: number } | null) {
  const ai = new DriverAI(sim, car, 'flee');
  const priv = ai as unknown as PathPriv;
  const roads = sim.roads;
  const world = sim.world;
  priv.chooseTurn = (lane: Lane) => {
    const g = goal();
    if (g) {
      const to = roads.nearestNode(g.x, g.z).id;
      if (to !== lane.to) {
        const route = roads.findRoute(lane.to, to);
        const t = route && route.length > 1 ? roads.turnTowards(lane, route[1]!) : null;
        if (t) return t;
      }
    }
    const turns = lane.turns;
    return turns.find((t) => t.kind === 'straight') ?? turns.find((t) => t.legal) ?? turns[0] ?? null;
  };
  ai.speedMul = 3;
  ai.cornering = 11 / 9;
  ai.maxSpeed = car.spec.maxSpeed;
  let offset = 0;
  let target = 0;
  let backing = 0;
  let backSteer = 0;
  let still = 0;
  let shove = 0;
  let shoves = 0;
  const along = priv.pointAhead.bind(ai);
  priv.pointAhead = (d: number) => {
    const p = along(d);
    if (offset === 0) return p;
    const q = along(d + 0.5);
    const tx = q.x - p.x;
    const tz = q.z - p.z;
    const l = Math.hypot(tx, tz);
    if (l < 1e-6) return p;
    return { x: p.x + (tz / l) * offset, z: p.z - (tx / l) * offset };
  };
  ai.resetPath();
  const pickLine = () => {
    const seg = priv.segs[0];
    if (!seg) return;
    const lane = seg.lane ?? (seg.turn && seg.turn.kind === 'straight' ? seg.turn.to : null);
    const next = seg.lane ? priv.segs[1] : seg;
    if (!lane || (!!next?.turn && next.turn.kind !== 'straight' && seg.length - priv.s < 15 + car.speed * (0.4 + Math.abs(offset) / SHIFT))) {
      target = 0;
      return;
    }
    const road = roadView(lane, car.pos);
    const centre = laneOffset(lane);
    // (Between parked cars the lanes are narrow, and he goes by others closer.)
    const berth = lane.width < LANE_W ? 0.55 : 1;
    // ... and keeps out of the strip they stand in, and off the pavement behind it.
    const parked = lane.width < LANE_W && sim.vehicles.some((o) => {
      const seen = o.atKerb && road.of(o.pos, 40);
      return !!seen && seen.a > -6 && seen.a < 40;
    });
    const half = lane.line.width / 2 - (parked ? KERB_LANE_W - 0.3 : 0);
    const over = parked ? 0 : KERB_OUT;
    const roadLeft = centre + half - car.halfW - 0.4;
    const roadRight = half - centre - car.halfW - 0.4;
    const speed = Math.max(car.speed, 8);
    const cruise = ai.maxSpeed;
    // What it would go at on a clear road: held back behind a slower car, it still sees the gain of passing it.
    const want = Math.max(speed, Math.min(cruise, lane.speedLimit * 1.5));
    const reach = 20 + want * 6;
    const obs: Array<{ lat: number; side: number; gap: number; v: number }> = [];
    for (const o of sim.vehicles) {
      if (o === car || o.removed) continue;
      const seen = road.of(o.pos, reach);
      if (!seen) continue;
      const { a, lat, fx, fz } = seen;
      const [lx, lz] = [fz, -fx];
      if (a > reach || a < -12) continue;
      const ofx = Math.sin(o.heading);
      const ofz = Math.cos(o.heading);
      const dot = ofx * fx + ofz * fz;
      const v = o.vel.x * fx + o.vel.z * fz;
      if (Math.abs(dot) < 0.5 && o.speed > 2) continue;
      const extAlong = Math.abs(dot) * o.halfL + Math.abs(ofx * lx + ofz * lz) * o.halfW;
      const extSide = Math.abs(ofx * lx + ofz * lz) * o.halfL + Math.abs(dot) * o.halfW;
      const gap = a - car.halfL - extAlong;
      if (gap < -2 * car.halfL - 1) continue;
      obs.push({ lat, side: extSide + berth, gap, v });
    }
    for (const c of sim.characters) {
      if (c.removed || c.state === 'inVehicle' || c.state === 'dead') continue;
      const seen = road.of(c.pos, reach);
      if (!seen || seen.a > reach || seen.a < 0) continue;
      obs.push({ lat: seen.lat, side: 1.5, gap: seen.a - car.halfL - 0.4, v: 0 });
    }
    // A line over the kerb: the first fixture (a lamp, a tree, a hydrant, a wall) along it, as a standing obstacle.
    const fixture = (o: number): number => {
      if (o <= roadLeft && o >= -roadRight) return Infinity;
      for (let a = 2; a < Math.min(reach, 60); a += 2.5) {
        const { x, z } = road.point(a, o);
        if (!world.isFree(x, z, car.halfW + 0.2)) return a - car.halfL;
      }
      return Infinity;
    };
    const value = (o: number): number => {
      let v = cruise;
      const f = fixture(o);
      if (f <= 0) return -2;
      if (f / speed < LOOK) v = 0;
      for (const b of obs) {
        if (Math.abs(b.lat - o) > car.halfW + b.side) continue;
        if (b.gap <= 0) return -2;
        if (b.v < -1) {
          if (b.gap / (speed - b.v) < ONCOMING) return -1;
          continue;
        }
        if (want > b.v && b.gap / (want - b.v) < LOOK) v = Math.min(v, Math.max(0, b.v));
      }
      return v;
    };
    const options: number[] = [0];
    for (let o = 1; o <= roadLeft + over; o += 1) options.push(o);
    for (let o = -1; o >= -(roadRight + over); o -= 1) options.push(o);
    // Over the kerb costs most: only for a clear gain.
    const cost = (o: number) => Math.abs(o) * (o > centre - car.halfW ? 0.6 : 0.3) + Math.abs(o - offset) * 0.2 + (o > roadLeft || o < -roadRight ? 4 : 0);
    const now = value(target);
    let best = target;
    let bestV = now;
    for (const o of options) {
      const v = value(o);
      if (v > bestV + 0.5 || (v >= bestV - 0.5 && cost(o) < cost(best))) {
        best = o;
        bestV = v;
      }
    }
    dbg.now = now;
    dbg.best = best;
    dbg.bestV = bestV;
    dbg.lane = lane.id;
    dbg.vals = options.map((o) => `${o}:${value(o).toFixed(0)}`).join(' ');
    if (best !== target && (bestV > now + GAIN || now < 0 || (bestV >= now - 0.5 && cost(best) < cost(target) - 1))) target = best;
  };
  const dbg: Record<string, unknown> = {};
  let goalWas = goal();
  const bot = (dt = 1 / 60) => {
    const g = goal();
    // A new leg: plan the path afresh.
    if ((g === null) !== (goalWas === null) || (g && goalWas && (g.x !== goalWas.x || g.z !== goalWas.z))) ai.resetPath();
    goalWas = g;
    if (backing > 0) {
      backing -= dt;
      if (priv.gapBehind(car) < 1) backing = 0;
      return input({ throttle: 0, brake: 1, steer: backSteer, handbrake: false, ...chaseCamera(car) });
    }
    if (shove > 0) {
      // Pushing a stopped car out of the way, as a player does with the police behind him.
      shove -= dt;
      ai.update(dt);
      return input({ throttle: 1, brake: 0, steer: car.controls.steer, handbrake: false, ...chaseCamera(car) });
    }
    if (car.speed > 6) shoves = 0;
    pickLine();
    const step = SHIFT * dt;
    offset = Math.abs(target - offset) <= step ? target : offset + Math.sign(target - offset) * step;
    priv.blockedTime = 0;
    ai.update(dt);
    // Stood still with something in front: back up with the wheels turned towards the freer side, then go round.
    const blocked = car.speed < 1.5 && priv.reverseTimer <= 0 && (priv.limiter === 'obstacle' || car.controls.throttle > 0.5);
    still = blocked ? still + dt : 0;
    if (still > 0.8) {
      still = 0;
      // First shove whatever stands in front, then, if it will not give, back up and pull round it.
      if (shoves++ % 2 === 0 || priv.gapBehind(car) <= 2) shove = 1.5;
      else {
        backing = 1.2;
        backSteer = target > 0.5 ? 1 : target < -0.5 ? -1 : offset >= 0 ? 1 : -1;
      }
    }
    const c = car.controls;
    return input({ throttle: c.throttle, brake: c.brake, steer: c.steer, handbrake: c.handbrake, ...chaseCamera(car) });
  };
  return Object.assign(bot, { ai, dbg, target: () => target });
}

/** Off the Road's ram bot steers by eye within this range (m): in the county's open country (where the lanes have no U-turn and a player does), and in the city's streets (where the buildings' corners are in the way). */
const RAM_DIRECT = 450;
const RAM_DIRECT_CITY = 40;

/**
 * Off the Road's ram bot, driving as a player does: a target coming at it down the road within RAM_DIRECT m, it turns
 * round to his way of going before he passes (the handbrake, from speed); otherwise within RAM_DIRECT m in the county
 * (RAM_DIRECT_CITY in the city) and in sight, it goes straight for where he will be (a lead of up to a second), round
 * whatever stands in that line; farther off, a pursuit DriverAI follows the lanes to him, with the flee bot's lift on
 * the lane limits.
 * Stood still against something, it backs off a second and comes again.
 */
export function ramDriver(sim: Sim, truck: Vehicle, target: () => Vehicle | null) {
  const ai = new DriverAI(sim, truck, 'chase');
  ai.speedMul = 3;
  ai.cornering = 11 / 9;
  ai.maxSpeed = truck.spec.maxSpeed;
  let was: Vehicle | null = null;
  let still = 0;
  let backing = 0;
  let backSteer = 0;
  let pushing = 0;
  let easeOff = 0;
  return (dt = 1 / 60) => {
    const t = target();
    if (t !== was) {
      ai.target = t;
      ai.resetPath();
      was = t;
    }
    if (!t) return input({ brake: 1, ...chaseCamera(truck) });
    if (backing > 0) {
      backing -= dt;
      return input({ brake: 1, steer: backSteer, ...chaseCamera(truck) });
    }
    const dx = t.pos.x - truck.pos.x;
    const dz = t.pos.z - truck.pos.z;
    const d = Math.hypot(dx, dz);
    // Coming at him down the road: turn round to his way of going before he passes, and let him come up alongside.
    const fx = Math.sin(truck.heading);
    const fz = Math.cos(truck.heading);
    const closing = -((t.vel.x * dx + t.vel.z * dz) / Math.max(d, 1));
    const oncoming = t.speed > 8 && closing > 8 && (t.vel.x * fx + t.vel.z * fz) / t.speed < -0.3 && d > 25;
    // Dry Creek is a town: its streets are driven as the city's are.
    const town = sim.world.layout.country.plots.find((p) => p.kind === 'town')?.rect;
    const county = truck.pos.x < sim.world.bounds.landMinX && !(town && truck.pos.x > town.minX && truck.pos.x < town.maxX && truck.pos.z > town.minZ && truck.pos.z < town.maxZ);
    // By sight within reach; farther off, on the road behind him, as the lanes lead.
    const direct = d < (county ? RAM_DIRECT : RAM_DIRECT_CITY);
    // In the open country he is in sight, or behind a rise at most; in the city, round a corner is out of the way.
    const seen = direct && (county || sim.world.lineOfSight(truck.pos.x, truck.pos.y + 1.2, truck.pos.z, t.pos.x, t.pos.y + 1.2, t.pos.z));
    let throttle = 0;
    let brake = 0;
    let steer = 0;
    let handbrake = false;
    let open = false;
    if (seen) {
      const lead = Math.min(1, d / 30);
      let a = oncoming ? Math.atan2(t.vel.x, t.vel.z) : Math.atan2(dx + t.vel.x * lead, dz + t.vel.z * lead);
      // Round a pole, a fence or a tree on the way: the smallest turn off that line whose next stretch is clear.
      const look = Math.min(d - 3, 10 + truck.speed * 0.7);
      const clear = (h: number) => {
        for (let k = 4; k < look; k += 3) if (!sim.world.isFree(truck.pos.x + Math.sin(h) * k, truck.pos.z + Math.cos(h) * k, truck.halfW + 0.3)) return false;
        return true;
      };
      for (const off of [0, 0.25, -0.25, 0.5, -0.5, 0.85, -0.85]) {
        if (clear(a + off)) {
          a += off;
          open = true;
          break;
        }
      }
      let diff = a - truck.heading;
      while (diff > Math.PI) diff -= 2 * Math.PI;
      while (diff < -Math.PI) diff += 2 * Math.PI;
      // Heading grows turning left; a positive steer turns right.
      steer = Math.max(-1, Math.min(1, -diff * 2.5));
      const turning = Math.abs(diff) > 1.2;
      // Turning round from speed: braked down first (a tall pickup thrown round at speed rolls over), then round on
      // the handbrake.
      throttle = turning && truck.speed > 10 ? 0 : Math.abs(diff) > 1.6 ? 0.6 : 1;
      brake = turning && truck.speed > 16 ? 1 : 0;
      handbrake = turning && truck.speed > 6 && truck.speed < 16;
      if (turning && truck.speed > 16) steer *= 0.3;
      // Nose to his tail at his speed it only pushes him (a hit does damage from 2.5 m/s up): drop back and hit again.
      pushing = d < 7 && closing < 3 && !oncoming ? pushing + dt : 0;
      if (pushing > 0.8) {
        pushing = 0;
        easeOff = 1.2;
      }
      if (easeOff > 0) {
        easeOff -= dt;
        throttle = 0;
        brake = 0.4;
      }
    }
    // Out of sight, too far, or every straight way blocked (the shore, a town's walls): as the lanes lead.
    if (!direct || !seen || !open) {
      ai.update(dt);
      const c = truck.controls;
      throttle = c.throttle;
      brake = c.brake;
      steer = c.steer;
      handbrake = c.handbrake;
    }
    still = truck.speed < 1.5 && throttle > 0.5 ? still + dt : 0;
    if (still > 1) {
      still = 0;
      backing = 1;
      backSteer = -steer;
    }
    return input({ throttle, brake, steer, handbrake, ...chaseCamera(truck) });
  };
}

/** Gets the player into `v` from beside its driver's door, as story2_helpers' enterVehicle does. */
export function boardCar(sim: Sim, v: Vehicle): void {
  if (sim.player.vehicle === v) return;
  if (sim.player.vehicle) sim.playerCtl.ejectPlayer(true);
  const sx = Math.cos(v.heading);
  const sz = -Math.sin(v.heading);
  teleport(sim, v.pos.x + sx * (v.halfW + 0.8), v.pos.z + sz * (v.halfW + 0.8));
  sim.update(1 / 60, input({ enterExit: true }));
  for (let f = 0; f < 180 && sim.player.vehicle !== v; f++) sim.update(1 / 60, input());
}

/** Seconds a bailed-out player runs from his car before he stops and keeps his head down. */
const RUN_FOR = 10;
/** How far (m) a player on foot goes for another car to take. */
const JACK_RANGE = 45;

/**
 * A player in a getaway: at the wheel, the driver `drive(car)` makes for that car. When the car catches fire or can go
 * no further, he gets out (the HUD says to press F), and takes the nearest other car within JACK_RANGE, as a player with
 * the police on him does; with none there, he runs from the road onto dry land and keeps his head down out there.
 */
export function person(sim: Sim, drive: (car: Vehicle) => () => ReturnType<typeof input>) {
  const p = sim.player;
  let car: Vehicle | null = null;
  let driver: (() => ReturnType<typeof input>) | null = null;
  let ran = 0;
  let yaw = 0;
  let f = 0;
  return () => {
    f++;
    const v = p.vehicle;
    if (v) {
      if (v !== car) {
        car = v;
        driver = drive(v);
        ran = 0;
        yaw = 0;
      }
      if (v.burning || !v.drivable) return input({ enterExit: f % 2 === 0 });
      return driver!();
    }
    if (p.state !== 'normal') return input();
    ran += 1 / 60;
    // Clear of the burning car first.
    if (ran < 2.5 && car) {
      const dx = p.pos.x - car.pos.x;
      const dz = p.pos.z - car.pos.z;
      return input({ cameraYaw: Math.atan2(dx, dz), moveZ: 1, sprint: true });
    }
    const take = sim.nearestVehicle(p.pos.x, p.pos.z, JACK_RANGE, (o) => o !== car && (!car || Math.hypot(o.pos.x - car.pos.x, o.pos.z - car.pos.z) > 12) && o.drivable && !o.burning && !o.destroyed && o.spec.class === 'car' && o.owner !== 'police' && !o.spec.police && o.speed < 12);
    if (take) {
      const dx = take.pos.x - p.pos.x;
      const dz = take.pos.z - p.pos.z;
      // F takes a car within 2 m of its body: up against its side, or at its end.
      const d = Math.hypot(dx, dz);
      return input({ cameraYaw: Math.atan2(dx, dz), moveZ: d < take.halfW + 1.4 ? 0 : 1, sprint: true, enterExit: d < take.halfL + 1.8 && f % 2 === 0 });
    }
    if (yaw === 0) {
      // Square off the road, to the side with dry land.
      const { lane, s } = sim.roads.nearestLane(p.pos.x, p.pos.z);
      const [dx, dz] = [laneDX(lane, s), laneDZ(lane, s)];
      const dry = (k: number) => sim.world.waterDepth(p.pos.x + dz * k * 20, p.pos.z - dx * k * 20) < 0;
      const side = dry(1) ? 1 : -1;
      yaw = Math.atan2(dz * side, -dx * side);
    }
    if (ran > RUN_FOR) return input({ cameraYaw: yaw });
    return input({ cameraYaw: yaw, moveZ: 1, sprint: true });
  };
}
