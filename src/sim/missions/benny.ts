// Loose Lips' end: his car done for, Benny Two-Tone gives up, and Kai shoots him or puts him on a bus out of town. Which
// is kept in the save: Last Call comes back to it. A save without a word on it is one in which he did not let him go:
// until this was kept, nobody could.

import { seatExit } from '../combat';
import type { Character, Vehicle } from '../entities';
import type { Sim } from '../sim';
import type { DriverAI } from '../driver';
import { registerSaveCodec } from '../saveExt';
import { busStops, type BusStop } from '../../world/busStops';
import { onTheWay } from './onTheWay';
import { letOut } from './rider';
import type { MissionCtx, Wait } from './runner';
import { stopWalk, walkTo } from './walk';
import { laneDX, laneDZ, laneHeading, laneX, laneZ } from '../../world/roads';

const spared = new WeakSet<Sim>();

export const bennySpared = (sim: Sim) => spared.has(sim);

export function setBennySpared(sim: Sim, yes: boolean): void {
  if (yes) spared.add(sim);
  else spared.delete(sim);
}

registerSaveCodec<true>({
  key: 'bennySpared',
  serialize: (sim) => (spared.has(sim) ? true : undefined),
  parse: (raw) => (raw === true ? true : undefined),
  apply: (sim) => setBennySpared(sim, true),
});

const BENNY = 'Benny Two-Tone';
/** His car stops for good at this share of its condition, and he is out of it. */
const CAR_QUITS = 0.24;
/** On foot he runs, until the player is this near (m) and sees him. */
const CORNERED = 13;
/** He gets into a car that has stopped this near (m), and is in it at this distance from its door. */
const PICKS_UP = 9;
const AT_THE_DOOR = 1.3;
/** ...and has stood there this long (s), nobody aiming at him: whoever only stops to get out and shoot is not taken for a taxi. */
const WAITS = 1.1;
/** The bus he takes stands at a stop about this far (m) from where he gave up, and not on the station's doorstep. */
const BUS_RIDE = 380;
const POLICE_CLEAR = 220;
/** The player is there within this (m) of the bus. */
const AT_THE_BUS = 16;
const BUS_L = 11.5;

/** His car gives up before he does: from CAR_QUITS on it only rolls, and once it is slow enough he is out of it and off. */
export function carGivesUp(m: MissionCtx, benny: Character, car: Vehicle): void {
  const id = m.watch(() => {
    if (benny.vehicle !== car || car.destroyed || !benny.alive) return m.unwatch(id);
    if (car.condition > CAR_QUITS || !car.ai) return;
    car.ai.hold = true;
    if (car.speed < 3) letOut(m.sim, benny);
  });
}

/** Whether the player has him: out of his car, on his feet, near and in sight. */
export function cornered(sim: Sim, benny: Character): () => boolean {
  return () => {
    if (!benny.alive || benny.vehicle || benny.state !== 'normal') return false;
    const p = sim.playerPos();
    const v = sim.player.vehicle;
    if ((v && v.speed > 8) || Math.hypot(p.x - benny.pos.x, p.z - benny.pos.z) > CORNERED) return false;
    if (sim.vehicles.some((o) => o.burning && Math.hypot(o.pos.x - benny.pos.x, o.pos.z - benny.pos.z) < 10)) return false;
    return sim.world.lineOfSight(p.x, p.y + 1.4, p.z, benny.pos.x, benny.pos.y + 1.4, benny.pos.z);
  };
}

function busOutOfTown(sim: Sim, from: { x: number; z: number }): { stop: BusStop; index: number } {
  const police = sim.world.layout.pois.find((p) => p.id === 'police')!;
  const all = busStops(sim.world).map((stop, index) => ({ stop, index }));
  const off = ({ stop }: { stop: BusStop }) => Math.abs(Math.hypot(stop.x - from.x, stop.z - from.z) - BUS_RIDE);
  // (Room for the whole bus on the stop's lane.)
  const fit = all.filter(({ stop }) => !stop.streetcarOnly && Math.hypot(stop.x - police.x, stop.z - police.z) > POLICE_CLEAR && stop.s > BUS_L + 4 && stop.lane.length - stop.s > 6);
  return fit.reduce((a, b) => (off(b) < off(a) ? b : a));
}

/**
 * From where he puts his hands up to his end: 'spared' once he is on his bus, 'dead' as soon as he is, whoever saw to it.
 * The mission's other checks (he is left behind) run on.
 */
export function* bennysChoice(m: MissionCtx, benny: Character): Generator<Wait, 'spared' | 'dead', undefined> {
  const { sim } = m;
  const down = () => !benny.alive || benny.removed;
  const { stop, index } = busOutOfTown(sim, benny.pos);
  const at = { x: laneX(stop.lane, stop.s - BUS_L / 2), z: laneZ(stop.lane, stop.s - BUS_L / 2) };
  const mk = m.mark(at, 'Bus out of town', 0x3dd9ff, 6);

  // On his knees or on his way to the car that stops for him.
  let stood = 0;
  const mercy = m.watch((dt) => {
    if (benny.vehicle || down() || benny.state !== 'normal') return;
    const b = benny.brain!;
    const v = sim.player.vehicle;
    const seat = v ? v.passengers.indexOf(null) : -1;
    const d = v ? Math.hypot(v.pos.x - benny.pos.x, v.pos.z - benny.pos.z) : Infinity;
    stood = v && v.speed < 1.5 && d < PICKS_UP && !sim.player.aiming ? stood + dt : 0;
    if (v && seat >= 0 && v.drivable && !v.burning && stood > WAITS) {
      benny.surrendered = false;
      b.mode = 'stand';
      b.threat = null;
      const door = seatExit(v, seat + 1, v.halfW + 0.5);
      if (Math.hypot(door.x - benny.pos.x, door.z - benny.pos.z) < AT_THE_DOOR || d < v.halfL + 0.4) sim.seat(benny, v, seat + 1);
      else walkTo(sim, benny, door.x, door.z, 3.6);
      return;
    }
    stopWalk(sim, benny);
    benny.surrendered = true;
    b.mode = 'cower';
    b.modeTimer = 9;
    b.threat = sim.player;
    benny.moveSpeed = 0;
    const p = sim.playerPos();
    benny.heading = Math.atan2(p.x - benny.pos.x, p.z - benny.pos.z);
  });
  const begged = sim.time;
  let ride = Infinity;
  const calls = onTheWay(m, {
    when: [
      [() => !benny.vehicle && !down(), [BENNY, 'Okay! Okay! Do not shoot! I only wrote down the small things!']],
      [() => !benny.vehicle && !down() && sim.time - begged > 4, [BENNY, 'Put me on a bus, Kai. Any bus. You will never hear my name again.']],
      [() => sim.time - ride > 1, [BENNY, 'Thank you. Thank you. I have a sister up north. She hates me, but quietly.']],
      [() => sim.time - ride > 10, [BENNY, 'You did six years and never said a name. Everybody knows that. I think about it a lot, actually.']],
      [() => sim.time - ride > 20, [BENNY, 'I needed four hundred dollars back then, Kai. Just four hundred. Forget I said that. Watch the road.']],
    ],
  });

  let bus: Vehicle | null = null;
  let driver: DriverAI | null = null;
  const arrive = m.watch(() => {
    if (benny.vehicle && ride === Infinity) ride = sim.time;
    const want = benny.vehicle ? (sim.wanted.level > 0 ? 'Lose the cops first' : 'Put Benny on the bus out of town') : 'Benny has given up: shoot him, or stop a car beside him and put him on a bus out of town';
    if (!down() && m.objectiveText !== want) m.objective(want);
    if (bus || !benny.vehicle || sim.distToPlayer(at.x, at.z) > 210) return;
    bus = m.spawnVehicle('bus', at.x, at.z, laneHeading(stop.lane, stop.s - BUS_L / 2));
    m.addDriver(bus, 'civilian', 'traffic');
    driver = bus.ai;
    driver?.setLane(stop.lane, stop.s - BUS_L / 2);
    // (It waits with its doors open: nobody at the wheel's pedals until he is in.)
    bus.ai = null;
    bus.controls.handbrake = true;
    bus.atStop = index;
  });
  const end = (how: 'spared' | 'dead') => {
    for (const w of [mercy, calls, arrive]) m.unwatch(w);
    m.unmark(mk);
    if (bus && !bus.removed) {
      bus.atStop = -1;
      if (driver && bus.driver) bus.ai = driver;
      bus.controls.handbrake = false;
    }
    return how;
  };
  yield m.until(() => down() || (!!bus && !!benny.vehicle && sim.wanted.level === 0 && benny.vehicle.speed < 1.5 && sim.distToPlayer(at.x, at.z) < AT_THE_BUS));
  if (down()) return end('dead');
  // Out, and across to the front door.
  m.unwatch(mercy);
  m.unwatch(calls);
  letOut(sim, benny);
  benny.brain!.mode = 'stand';
  benny.brain!.threat = null;
  const b = bus!;
  const door = seatExit(b, 1, b.halfW + 0.7);
  const [dx, dz] = [laneDX(stop.lane, stop.s - BUS_L / 2), laneDZ(stop.lane, stop.s - BUS_L / 2)];
  door.x = at.x + dx * (BUS_L / 2 - 1.3) - dz * (b.halfW + 0.7);
  door.z = at.z + dz * (BUS_L / 2 - 1.3) + dx * (b.halfW + 0.7);
  walkTo(sim, benny, door.x, door.z, 2.4);
  m.call(...GOODBYE);
  let t = 0;
  yield m.until((dt) => {
    t += dt;
    if (down()) return true;
    return Math.hypot(door.x - benny.pos.x, door.z - benny.pos.z) < 0.7 || t > 14;
  });
  if (down()) return end('dead');
  sim.removeCharacter(benny);
  return end('spared');
}
const GOODBYE = [BENNY, 'If you ever see your name in somebody\'s book, Kai, remember that I said thank you.'] as const;
