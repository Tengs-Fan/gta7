// Walt, whose car is the first the player steals: he pulls up at the kerb a few steps from him, gets out with his back
// turned and rings a door bell. He runs after his car, shouts and gives up, and then he rings it: he wants it back, then
// only the cake on the back seat, and then he has a word to say about the driving. No harm comes to him, and he calls
// nobody but his own car.

import type { Appearance, Character, Vehicle } from '../entities';
import { kerbRoom } from '../buses';
import type { Sim } from '../sim';
import { type Lane, laneAlong, laneDX, laneDZ, laneRight, laneX, laneZ } from '../../world/roads';
import { crashed, type Line } from './onTheWay';
import { place } from './placed';
import { letOut } from './rider';
import type { MissionCtx } from './runner';
import { standing, stopWalk, walkTo } from './walk';

const WALT = 'Walt';
const WALT_PHONE = 'Walt (phone)';

const LOOK: Appearance = { skin: 0xe3a58a, shirt: 0x6d7f8f, pants: 0x4a443c, hair: 0xb9b6b0, hat: 0, height: 0.99, build: 1.1 };
const CREAM = 0xe6dcc0;

const AT_THE_DOOR: Line = [WALT, 'Peg! I have got the cake! They even spelled my name right this time!'];
const STOLEN: Line = [WALT, 'Hey! That is my car! I only turned my back for a minute!'];
const GIVES_UP: Line = [WALT, 'Oh, my knees. At least leave me the cake!'];
const WANTS_IT_BACK: Line = [WALT_PHONE, 'Hello, this is Walt. You are sitting in my car, and I would like it back, please.'];
const THE_CAKE: Line = [WALT_PHONE, 'All right, keep the car. But that is my birthday cake on the back seat, so no sharp corners.'];
const DRIVES_WELL: Line = [WALT_PHONE, 'You know, you drive very nicely for a thief. I have not heard that cake move once.'];
const HEARD_THAT: Line = [WALT_PHONE, 'I heard that! Was that the car, or was that the cake?'];

/** The car stands this far (m) ahead of the player, the first of these with room. */
const AHEAD = [11, 14, 17, 8] as const;
/** It turns up this far (m) behind him, out of his sight. */
const BEHIND = { from: 45, to: 17 } as const;
const SPEED = 8;
/** Not found a place, or not seen to arrive, after this long (s): there is no Walt. */
const GIVE_IT = 20;
/** How hard (m/s²) he brakes for his place, over how many metres he draws in to the kerb, and how near it. */
const BRAKE = 2.2;
const DRAW_IN = 16;
const KERB = 0.3;
/** He runs after it for this long (s), at this pace (m/s), and is out of breath at the end of it. */
const RUNS_FOR = 6.5;
const RUNS_AT = 5;
/** A line of his on the street is for a player this near (m). */
const EARSHOT = 60;
/** ...and one on the phone for a player further from him than this (m). */
const FACE_TO_FACE = 35;
/** Seconds from the theft to his first call and to his second at the latest, which comes sooner this near (m) Lou's garage; his last word is due from there on. */
const RINGS_AT = 11;
const CAKE_AT = 29;
const CAKE_WITHIN = 480;
const LAST_WITHIN = 300;
/** The car is as it was: this share of its condition left. */
export const UNSCRATCHED = 0.95;

export interface Walts {
  /** Walt's car, once it is there. */
  readonly car: Vehicle | null;
  readonly man: Character | null;
  /** The player is at its wheel. */
  driven(): boolean;
  /** His calls, for onTheWay. */
  readonly calls: ReadonlyArray<readonly [() => boolean, Line]>;
}

interface Place {
  lane: Lane;
  /** Where the car's middle comes to stand along the lane. */
  s: number;
  /** Where it sets out from. */
  from: number;
  /** Nothing is parked at the kerb there: he draws in to it. */
  open: boolean;
}

/** A place at the kerb a little ahead of the player with a clear, unseen stretch of the same lane behind him, or null. */
function placeAhead(sim: Sim): Place | null {
  const p = sim.player;
  const { lane, s, dist } = sim.roads.nearestLane(p.pos.x, p.pos.z);
  if (dist > 9 || laneRight(lane, p.pos.x, p.pos.z) < 0 || lane.index !== lane.lanesInDir - 1) return null;
  const at = AHEAD.map((a) => s + a).find((a) => lane.length - a > 13 && sim.traffic.isClear(laneX(lane, a), laneZ(lane, a), 5));
  if (at === undefined) return null;
  for (let back = BEHIND.from; back >= BEHIND.to; back -= 4) {
    const from = s - back;
    const [x, z] = [laneX(lane, from), laneZ(lane, from)];
    if (from >= 3 && !sim.isVisible(x, 1, z) && sim.traffic.isClear(x, z, 8)) return { lane, s: at, from, open: !sim.vehicles.some((v) => !v.removed && v.atKerb && Math.abs(laneAlong(lane, v.pos.x, v.pos.z) - at + 5) < 14 && laneRight(lane, v.pos.x, v.pos.z) < 5) };
  }
  return null;
}

/** The end of the pavement beside the car, on its right, where a door would be: he stands facing it. */
function door(sim: Sim, v: Vehicle): { x: number; z: number; heading: number } {
  const [fx, fz] = [Math.sin(v.heading), Math.cos(v.heading)];
  const [kx, kz] = [-fz, fx];
  const at = (d: number) => ({ x: v.pos.x + kx * d - fx * 0.6, z: v.pos.z + kz * d - fz * 0.6 });
  let d = v.halfW + 1.2;
  while (d < 9 && standing(sim, at(d + 0.25).x, at(d + 0.25).z)) d += 0.25;
  return { ...at(d < 9 ? d : v.halfW + 2.4), heading: Math.atan2(kx, kz) };
}

/** Sends Walt to the kerb by the player as soon as his opening is over; `to` is where the car will go. */
export function waltsCar(m: MissionCtx, to: { x: number; z: number }): Walts {
  const { sim } = m;
  let car: Vehicle | null = null;
  let man: Character | null = null;
  let at: Place | null = null;
  let bell: { x: number; z: number; heading: number } | null = null;
  let there = false;
  let stolenAt = -1;
  let shouted = 0;
  let cakeAt = -1;
  /** What his last word is about: the driving since he spoke of the cake. */
  let verdict: 'crash' | 'well' | null = null;
  const since = m.time;
  const driven = () => !!car && sim.player.vehicle === car;
  const heard = () => !!man && sim.distToPlayer(man.pos.x, man.pos.z) < EARSHOT;
  /** He could as well say it to his face. */
  const nearby = () => !!man && !man.removed && sim.distToPlayer(man.pos.x, man.pos.z) < FACE_TO_FACE;
  const crash = crashed(sim);
  const away = () => sim.distToPlayer(to.x, to.z);

  const arrive = (): void => {
    if (sim.missions.opening || sim.player.vehicle || m.time - since > GIVE_IT) return;
    at = placeAhead(sim);
    if (!at) return;
    car = m.spawnDriver('sedan', at.lane, at.from, 'civilian', 'traffic');
    car.color = CREAM;
    car.vel.x = laneDX(at.lane, at.from) * SPEED;
    car.vel.z = laneDZ(at.lane, at.from) * SPEED;
    man = car.driver!;
    man.contact = 'walt';
    man.woman = false;
    man.appearance = { ...LOOK };
    place(m, man);
  };

  /** Nobody else comes up the lane behind him and waits there: the one car within the player's reach would be one with somebody in it. */
  const keepClear = (p: Place): void => {
    for (const v of sim.vehicles) {
      if (v === car || v.removed || v.owner !== 'traffic' || v.spec.class !== 'car' || v.driver?.isPlayer || v.ai?.currentLane() !== p.lane) continue;
      if (laneAlong(p.lane, v.pos.x, v.pos.z) < p.s && !sim.isVisible(v.pos.x, 1, v.pos.z)) sim.removeVehicle(v);
    }
  };

  const drawUp = (v: Vehicle, c: Character, p: Place): void => {
    const left = v.ai?.currentLane() === p.lane ? (v.ai.wayTo(p.lane, p.s) ?? 0) : 0;
    if (v.ai) v.ai.ease = { cap: left < 0.4 ? 0 : Math.sqrt(2 * BRAKE * left), shift: Math.min(1, Math.max(0, 1 - left / DRAW_IN)) * Math.max(0, p.open ? kerbRoom(p.lane, v) - KERB : p.lane.width / 2 - v.halfW) };
    // (Out at once with a hand on the door: nobody is pulled from his seat.)
    if (!(left < 0.8 && v.speed < 0.2) && sim.player.enterTarget !== v) return;
    v.ai = null;
    v.controls.throttle = 0;
    v.controls.handbrake = true;
    letOut(sim, c);
    c.brain!.mode = 'stand';
    bell = door(sim, v);
    walkTo(sim, c, bell.x, bell.z, 1.5);
  };

  m.watch(() => {
    if (!car) {
      arrive();
      return;
    }
    if (!man || !at) return;
    if (stolenAt < 0 && !driven()) keepClear(at);
    if (man.vehicle === car) drawUp(car, man, at);
    else if (stolenAt < 0 && driven()) stolenAt = sim.time;
    else if (man.removed && stolenAt < 0) return;
    else if (stolenAt < 0 && bell && !there && Math.hypot(bell.x - man.pos.x, bell.z - man.pos.z) < 0.5) {
      there = true;
      stopWalk(sim, man);
      man.heading = bell.heading;
    } else if (there && shouted === 0 && !m.speaking && !sim.player.vehicle && heard()) {
      shouted = 1;
      m.call(...AT_THE_DOOR);
    }
    if (stolenAt < 0) return;
    const t = sim.time - stolenAt;
    const hit = crash();
    if (cakeAt < 0 && (t > CAKE_AT || (t > RINGS_AT + 6 && away() < CAKE_WITHIN))) cakeAt = sim.time;
    if (cakeAt >= 0 && !verdict) {
      if (hit && sim.time - cakeAt > 9) verdict = 'crash';
      else if (sim.time - cakeAt > 14 && away() < LAST_WITHIN && car.condition >= UNSCRATCHED) verdict = 'well';
    }
    // (Far behind by now, and gone in: his calls go on.)
    if (man.removed) return;
    if (t < RUNS_FOR && !car.removed && !car.destroyed) {
      if (shouted < 2 && t > 0.4) {
        shouted = 2;
        if (heard()) m.call(...STOLEN);
      }
      if (t > 0.5) walkTo(sim, man, car.pos.x, car.pos.z, RUNS_AT);
      man.talk = null;
    } else if (shouted < 3) {
      shouted = 3;
      stopWalk(sim, man);
      if (heard()) m.call(...GIVES_UP);
    } else man.talk = t < RUNS_FOR + 4 ? { speaks: true, to: sim.player, gives: null } : null;
  });

  const called = (so: () => boolean) => () => stolenAt >= 0 && driven() && so();
  return {
    get car() {
      return car;
    },
    get man() {
      return man;
    },
    driven,
    calls: [
      [called(() => sim.time - stolenAt > RINGS_AT && !nearby()), WANTS_IT_BACK],
      [called(() => cakeAt >= 0 && !nearby()), THE_CAKE],
      [called(() => verdict === 'crash'), HEARD_THAT],
      [called(() => verdict === 'well'), DRIVES_WELL],
    ],
  };
}
