// Loose Lips played as a player plays it: from Dex's door to his own car at the kerb, after Benny through the traffic,
// rammed and shot at from the window with the pistol Repo Man hands out, until he is dead or gives up.

import { Rng } from '../../src/core/rng';
import type { Vehicle } from '../../src/sim/entities';
import type { PlayerInput } from '../../src/sim/input';
import type { MissionCtx } from '../../src/sim/missions/runner';
import type { Sim } from '../../src/sim/sim';
import type { VehicleKind } from '../../src/sim/specs';
import { aimAt, input, teleport } from './helpers';
import { boardCar, gameSim, ramDriver, routeBot } from './story2_bots';

const DT = 1 / 60;
/** He steers straight at Benny within this (m) and in sight, and shoots at him within SHOOT; else he follows the streets. */
const CLOSE = 40;
const SHOOT = 40;
/** How far off his aim is at worst (radians), from the window and on foot; it changes twice a second. He fires three shots a second. */
const AIM_DRIVING = 0.09;
const AIM_ON_FOOT = 0.04;
/** How far (m) he goes on foot for another car. */
const JACK_RANGE = 45;

export interface LooseRun {
  seed: number;
  /** passed (Benny is dead, or has his hands up: what becomes of him then is benny.test.ts's), wasted, busted, or the reason the mission failed. */
  outcome: string;
  /** Seconds from "Take out Benny" to the end, and to Benny spotting him (-1: never). */
  seconds: number;
  spotted: number;
}

/** The player after Benny: what he does each frame, in the car he sits in or on foot (`car` is his own). */
export function loosePlayer(sim: Sim, m: MissionCtx, car: Vehicle, seed: number): () => PlayerInput {
  const roads = sim.roads;
  const aim = new Rng(seed * 977);
  const benny = m.characters[0]!;
  const ride = m.vehicles[0]!;
  /** Benny's car, or on foot a stand-in for the drivers to steer at, which they know as a vehicle by these fields only. */
  const target = (): Vehicle | null => {
    if (benny.vehicle) return benny.vehicle;
    if (!benny.alive || benny.removed) return null;
    return { pos: benny.pos, vel: benny.vel, speed: Math.hypot(benny.vel.x, benny.vel.z), heading: benny.heading, halfL: 0.4, halfW: 0.4 } as unknown as Vehicle;
  };
  const seat = (v: Vehicle): (() => PlayerInput) => {
    const ram = ramDriver(sim, v, target);
    const goal = () => {
      const q = target();
      const n = q && roads.nodes[roads.nearestLane(q.pos.x, q.pos.z, q.heading).lane.to]!;
      return n && { x: n.x, z: n.z };
    };
    const road = routeBot(sim, v, goal);
    // The GPS line leads off behind him: a U-turn, as a player makes one (no lane of the city's has it).
    const wrongWay = () => {
      const g = goal();
      const l = roads.nearestLane(v.pos.x, v.pos.z, v.heading);
      if (!g || l.dist > 4 || l.s < 18 || l.lane.length - l.s < 18) return false;
      const field = roads.distanceField(roads.nearestNode(g.x, g.z).id);
      return field[l.lane.to]! + l.lane.length - l.s > field[l.lane.from]! + l.s + 60;
    };
    let close = false;
    let turning = 0;
    let turnTo = 0;
    let checked = 0;
    return () => {
      const q = target();
      if (!q) return input({ brake: 1 });
      if (turning > 0) {
        turning -= DT;
        if (Math.abs(Math.atan2(Math.sin(v.heading - turnTo), Math.cos(v.heading - turnTo))) < 0.35 || turning <= 0) {
          turning = 0;
          road.ai.resetPath();
          checked = sim.time + 2;
        }
        const stuck = v.speed < 0.6 && turning < 5;
        return input({ throttle: stuck || v.forwardSpeed >= 9 ? 0 : 0.8, brake: stuck || v.forwardSpeed > 12 ? 1 : 0, steer: stuck ? 1 : -1, handbrake: v.forwardSpeed > 6 });
      }
      if (sim.time > checked) {
        checked = sim.time + 0.5;
        if (v.speed < 20 && wrongWay()) {
          turning = 6;
          turnTo = v.heading + Math.PI;
        }
      }
      const now = Math.hypot(q.pos.x - v.pos.x, q.pos.z - v.pos.z) < CLOSE && sim.world.lineOfSight(v.pos.x, v.pos.y + 1.2, v.pos.z, q.pos.x, q.pos.y + 1.2, q.pos.z);
      if (close && !now) road.ai.resetPath();
      close = now;
      return now ? ram() : road();
    };
  };
  const seats = new Map<Vehicle, () => PlayerInput>();
  const drive = (v: Vehicle) => {
    let d = seats.get(v);
    if (!d) seats.set(v, (d = seat(v)));
    return d();
  };

  let err = 0;
  let errAt = -1;
  let f = 0;
  return () => {
    f++;
    const p = sim.playerPos();
    const q = target();
    const v = sim.player.vehicle;
    const d = q ? Math.hypot(q.pos.x - p.x, q.pos.z - p.z) : Infinity;
    const see = !!q && d < SHOOT && sim.world.lineOfSight(p.x, p.y + 1.2, p.z, q.pos.x, q.pos.y + 1, q.pos.z);
    let inp = input();
    if (v) inp = v.burning || !v.drivable ? input({ enterExit: f % 2 === 0 }) : drive(v);
    else if (q && !see) {
      // On foot: after another car if there is one near, else after him.
      const o = benny.vehicle && sim.nearestVehicle(p.x, p.z, JACK_RANGE, (c) => c !== car && c !== ride && c.drivable && !c.burning && c.spec.class === 'car' && c.owner !== 'police');
      const to = o || q;
      const td = Math.hypot(to.pos.x - p.x, to.pos.z - p.z);
      inp = input({ cameraYaw: Math.atan2(to.pos.x - p.x, to.pos.z - p.z), moveZ: o && td < 2 ? 0 : 1, sprint: true, enterExit: !!o && td < 3.8 && f % 2 === 0 });
    }
    if (see) {
      if (sim.time > errAt) {
        errAt = sim.time + 0.5;
        err = aim.range(-1, 1) * (v ? AIM_DRIVING : AIM_ON_FOOT);
      }
      const dx = q.pos.x - p.x;
      const dz = q.pos.z - p.z;
      const c = Math.cos(err);
      const n = Math.sin(err);
      const fire = f % 20 === 0;
      sim.player.inventory.current = 'pistol';
      const a = aimAt(sim, { x: p.x + dx * c + dz * n, y: q.pos.y + (benny.vehicle ? 0.8 : 1.1), z: p.z - dx * n + dz * c }, { aim: true, fire, firePressed: fire });
      inp = { ...inp, aim: true, fire, firePressed: fire, aimOrigin: a.aimOrigin, aimDir: a.aimDir, cameraYaw: v ? inp.cameraYaw : a.cameraYaw };
    }
    return inp;
  };
}

export function looseRun(seed: number, kind: VehicleKind, max = 300): LooseRun {
  const sim = gameSim('loose_lips', seed);
  const roads = sim.roads;
  const mk = sim.interactions.markers.find((m) => m.kind === 'mission' && m.ref === 'loose_lips')!;
  // His car stands on the kerb lane by Dex's door.
  const near = roads.nearestLane(mk.x, mk.z);
  const kerb = roads.lanesBetween(near.lane.from, near.lane.to).reduce((k, l) => (l.index > k.index ? l : k), near.lane);
  const s = Math.min(kerb.length - 10, Math.max(10, near.s + 6));
  const car = sim.spawnVehicle(kind, kerb.sx + kerb.dx * s, kerb.sz + kerb.dz * s, kerb.heading);
  car.usedByPlayer = true;
  teleport(sim, mk.x, mk.z);
  // The streets fill up as he walks in.
  for (let f = 0; f < 5 * 60; f++) sim.update(DT, input());
  sim.player.inventory.give('pistol', 72);
  teleport(sim, mk.x, mk.z);
  sim.update(DT, input());
  sim.update(DT, input({ interact: true }));
  const m = sim.missions.active!;
  for (let f = 0; f < 40 * 60 && m.objectiveText !== 'Take out Benny'; f++) sim.update(DT, input());
  const t0 = sim.time;
  const ride = m.vehicles[0]!;
  // The run to his car at 6 m/s.
  const p0 = sim.playerPos();
  const run = Math.hypot(car.pos.x - p0.x, car.pos.z - p0.z) / 6 + 0.7;
  for (let t = 0; t < run && sim.missions.active === m; t += DT) sim.update(DT, input());
  if (sim.missions.active === m) boardCar(sim, car);

  const play = loosePlayer(sim, m, car, seed);
  let ended = '';
  let down = '';
  sim.events.on('missionEnded', (e) => (ended = e.passed ? 'passed' : 'failed'));
  sim.events.on('wasted', () => (down ||= 'wasted'));
  sim.events.on('busted', () => (down ||= 'busted'));
  let spotted = -1;
  const caught = () => /^Benny has given up/.test(m.objectiveText);
  while (sim.time - t0 < max && !m.won && !ended && !caught()) {
    if (spotted < 0 && ride.ai?.policy === 'flee') spotted = sim.time - t0;
    sim.update(DT, play());
  }
  return { seed, outcome: m.won || caught() || ended === 'passed' ? 'passed' : down || m.failedReason || 'timeout', seconds: sim.time - t0, spotted };
}
