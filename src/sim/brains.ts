// AI state for on-foot NPCs (civilians, gangs, cops). Behaviour lives in peds.ts / police.ts.

import type { V2 } from '../core/math';
import type { WindowCook } from './nightTide';
import type { Character, CharacterAct, Vehicle } from './entities';
import type { SouthbankDuty } from './southbankLife';

export type PedMode =
  | 'wander' // follow the sidewalk graph
  | 'cross' // waiting to use a crosswalk
  | 'idle'
  | 'flee'
  | 'cower'
  | 'fight' // melee / shoot a target
  | 'guard' // stand around a post, attack the player when provoked or close
  | 'chase' // cops: run to the player
  | 'return' // cops: walk back to their car
  | 'stand' // mission characters waiting for something
  | 'phone' // a witness on the phone to the police (see witnesses.ts)
  | 'sit' // on a bench, or on his way to one or back from it (streetLife.ts)
  | 'chat' // stopped on the pavement with one or two others (streetLife.ts)
  | 'browse' // looking in a shop window, his back to a wall, or at a bus stop (streetLife.ts)
  | 'watch' // stopped for something going on: staring, filming, ringing for help, helping (crowd.ts)
  | 'shop'; // the clerk or a customer of a shop with a room (shops.ts moves them)

export interface PedBrain {
  mode: PedMode;
  /** Sidewalk graph edge being walked. */
  fromNode: number;
  toNode: number;
  /** Sideways offset from the sidewalk centre line. */
  lateral: number;
  waitTimer: number;
  modeTimer: number;
  threat: Character | null;
  threatX: number;
  threatZ: number;
  target: Character | null;
  /** Fights back instead of fleeing. */
  brave: boolean;
  /** Always hostile to the player (gang members on a mission, rampage targets). */
  hostile: boolean;
  speedMul: number;
  car: Vehicle | null;
  homeX: number;
  homeZ: number;
  /** Cops: the spot being checked while searching for a player who got away. */
  searchX: number;
  searchZ: number;
  /** Shooting accuracy 0..1. */
  accuracy: number;
  burst: number;
  stuckTimer: number;
  lastX: number;
  lastZ: number;
  /**
   * Gunmen on foot: the way (1 or -1; 0 before the first) they last side-stepped for a clear line of fire, and whether
   * they have turned back since they last had one or went after the target (see PedSystem.stepSide).
   */
  stepSide: number;
  stepTurned: boolean;
  /** A shop's (shops.ts): what is going on in the street is not theirs to run from. */
  indoors: boolean;
  /**
   * Gang members (gangs.ts): when they turned on the player for coming armed into their turf (-Infinity: not so), and
   * whether he attacked them or their crew (then leaving the turf does not calm them).
   */
  turfAggroAt: number;
  provoked: boolean;
  /** A driver who got out of his car angry after the player hit it (angryDrivers.ts), and the car he left. */
  angryCar: Vehicle | null;
  /** Out of the way of a car bearing down on him (PedSystem.dodge): seconds of the dash left, and its unit direction. */
  dodge: number;
  dodgeX: number;
  dodgeZ: number;
  /**
   * Stopped somewhere on his walk (streetLife.ts, and waiting at a crossing): the step he is at (-1: at a crossing with
   * no place at the kerb yet), the bench (by StreetLife's index) and seat he has, the group he stands with, and the
   * place he makes for and the way he faces there.
   */
  phase: number;
  bench: number;
  seat: number;
  group: number;
  spotX: number;
  spotZ: number;
  spotYaw: number;
  /** What he does there (Character.act, once he stands there): 'none' at a shop window. */
  spotAct: CharacterAct;
  /** Along the pavement to here first, where something stands on the straight way to the spot. */
  way?: { x: number; z: number };
  /** Out walking, round what stands between him and his pavement, by here first (PedSystem.wayRound); given up at `until`. */
  round?: { x: number; z: number; until: number };
  /** A particular street stop in East Elm, while browsing. */
  elm?: 'reader' | 'coffee' | 'vinyl' | 'club' | 'wall';
  /** Shared by Jo and the customer while the cup passes between them. */
  coffee?: { cook: Character; guest: Character; elapsed: number };
  takeaway?: boolean;
  /** East Elm's staffed counters and shared supper. Phase 1 once in place, 0 while walking over. */
  elmJob?: 'cook' | 'tech' | 'diner' | 'neighbour';
  /** At the evening window, the same ladle and service gesture as East Elm. */
  windowCook?: WindowCook;
  /** First get out from between the counter and the wall, including after taking cover. */
  elmExit?: { walk: V2; run: V2; left: number };
  /** Tess at Gas & Grits. Seconds using the wrench, zero between cars. */
  mechanic?: { elapsed: number; target?: { car: Vehicle; index: number } };
  southbank?: SouthbankDuty;
  /** Local cast on Mount Kestrel, including the walkers on the summit trail. */
  kestrel?: 'host' | 'barista' | 'local' | 'photographer' | 'friend' | 'hiker';
  /** Hurrying over a crossing to be off it before its traffic's green (PedSystem.pace), until the far side. */
  hurry: boolean;
  /**
   * Round people in his way (crowd.ts): the angle (rad, to his left) he goes off his line now and the one he makes for,
   * till when he looks no further, whom he is passing on which side and until when, whether he waits for the way to clear;
   * and the seconds left of a step out of a running player's way.
   */
  aside: number;
  asideTo: number;
  glance: number;
  passing: number;
  side: number;
  sideUntil: number;
  waits: boolean;
  step: number;
  /** Out with somebody (peds.ts, `along`): that one's id, whom he walks beside on this side (1 left, -1 right); 0 alone. */
  mate: number;
  mateSide: number;
  /** He works at the docks: he keeps to their pavements, and strollers keep off them. */
  docker: boolean;
}

export function makeBrain(mode: PedMode): PedBrain {
  return {
    mode,
    fromNode: -1,
    toNode: -1,
    lateral: 0,
    waitTimer: 0,
    modeTimer: 0,
    threat: null,
    threatX: 0,
    threatZ: 0,
    target: null,
    brave: false,
    hostile: false,
    speedMul: 1,
    car: null,
    homeX: 0,
    homeZ: 0,
    searchX: 0,
    searchZ: 0,
    accuracy: 0.5,
    burst: 0,
    stuckTimer: 0,
    lastX: 0,
    lastZ: 0,
    stepSide: 0,
    stepTurned: false,
    indoors: false,
    turfAggroAt: -Infinity,
    provoked: false,
    angryCar: null,
    dodge: 0,
    dodgeX: 0,
    dodgeZ: 0,
    phase: -1,
    bench: -1,
    seat: 0,
    group: -1,
    spotX: 0,
    spotZ: 0,
    spotYaw: 0,
    spotAct: 'none',
    hurry: false,
    aside: 0,
    asideTo: 0,
    glance: 0,
    passing: -1,
    side: 0,
    sideUntil: 0,
    waits: false,
    step: 0,
    mate: 0,
    mateSide: 1,
    docker: false,
  };
}
