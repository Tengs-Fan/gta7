// Rush Hour's three runners, each with an envelope and in some trouble: Teo has two Requins on him on the pavement,
// Marisol cannot pay for her pie, and Pepe has missed his stop on a bus that does not stop for anybody. Kai sorts it out
// and they put the envelope in his hand, or through the window of his car. No harm comes to any of them (putSomebody).

import type { StaticWorld } from '../../world/staticWorld';
import { seatExit } from '../combat';
import type { Appearance, Character, Vehicle } from '../entities';
import { reserveSeat, shopsOf, speakFor } from '../shops';
import type { Sim } from '../sim';
import type { Line } from './onTheWay';
import { putSomebody } from './placed';
import { letOut } from './rider';
import type { MissionCtx, Script } from './runner';
import { besideLane, laneAt, type LaneSpot } from './spots';
import { standing, stopWalk, walkTo } from './walk';

const TEO = 'Teo';
const MARISOL = 'Marisol';
const PEPE = 'Pepe';

const HELP: Line = [TEO, 'Kai! A little help! They want the envelope and my good shoes!'];
const NO_WALLET: Line = [MARISOL, 'Kai! I ordered a pie to look normal, and I have no wallet.'];
const NO_STOP: Line = [PEPE, 'Kai! It does not stop! I have pulled the cord nine times!'];

const LOOKS = {
  teo: { skin: 0xc68642, shirt: 0x8a8f94, pants: 0x2b3340, hair: 0x1a1a1a, hat: 0, height: 0.99, build: 0.95 },
  marisol: { skin: 0xe0ac69, shirt: 0xb0503c, pants: 0x2b3340, hair: 0x2a1a12, hat: 0, height: 0.97, build: 0.95 },
  pepe: { skin: 0xf1c27d, shirt: 0x4a6b52, pants: 0x4b4033, hair: 0x7a7570, hat: 0, height: 0.98, build: 1.1 },
} satisfies Record<string, Appearance>;

/** Beyond the drive (m.setTimer), seconds the clock allows for what each of them needs. */
export const TROUBLE = { fight: 25, diner: 30, bus: 20 } as const;
export const PIE = 19;
/** They are put out once the player is this near (m). */
const OUT_AT = 150;
/** The player on foot this near (m) to the two on Teo, and they turn on him; while he stays in his car they do not mind him. */
const STEPS_IN = 6.5;
/** A gun shown this near (m) is enough. */
const GUN_SHOWN = 18;
/** The bus pulls out once the player is this near (m); beside it within this many (m) for so long (s), or with a touch of the horn, its driver pulls up. */
const BUS_LEAVES = 170;
const BESIDE_BUS = 12;
const BESIDE_FOR = 2;

const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** The diner on Midtown's avenue, and the kerb by its door. */
export function dinerStop(world: StaticWorld): LaneSpot {
  const { outside } = world.places.list.find((p) => p.spec.id === 'diner_mid')!;
  return laneAt(world, outside.x, outside.z);
}

/** The window of `v` for `c` to come to: the passenger's, or the driver's where something stands beside the other (the bus he stopped). */
function windowOf(sim: Sim, v: Vehicle): { x: number; z: number } {
  const [far, own] = [1, 0].map((seat) => seatExit(v, seat, v.halfW + 0.55)) as [{ x: number; z: number }, { x: number; z: number }];
  return standing(sim, far.x, far.z) || !standing(sim, own.x, own.z) ? far : own;
}

/** He has come this close (m) and got no closer for so long (s): it goes over by a long arm. */
const LONG_ARM = 4.5;
const TRIED = 8;
/** No nearer for this long (s), he is held up by something he does not get round. */
const HEDGED = 3;
/** The envelope handed over, he walks off to the pavement after this long (s). */
const OFF_AGAIN = 1.9;

/** `who` comes up to the player, or to the window of his car once it stands, and hands the envelope over. */
function* handOver(m: MissionCtx, c: Character, line: Line): Script {
  const { sim } = m;
  const [name] = line;
  const say = (text: string) => m.objectiveText !== text && m.objective(text);
  say(`Wait for ${name}`);
  const mk = m.mark(c, name, 0x3dd9ff, 0);
  let tried = 0;
  /** The nearest he has got to where he is wanted, and since when (s) he gets no nearer. */
  let best = Infinity;
  let held = 0;
  yield m.until((dt) => {
    if (c.state !== 'normal') return false;
    const v = sim.player.vehicle;
    const p = sim.playerPos();
    const to = v ? windowOf(sim, v) : p;
    walkTo(sim, c, to.x, to.z, 4.2);
    const off = flat(c.pos, to);
    // Behind a hedge or a wall from him: it is the player who has to come round.
    if (off < best - 0.3 || off > best + 2) {
      best = off;
      held = 0;
      say(`Wait for ${name}`);
    } else if ((held += dt) > HEDGED && flat(c.pos, p) >= LONG_ARM) say(`Go to ${name}`);
    if ((v?.speed ?? 0) >= 2) return false;
    tried = flat(c.pos, p) < LONG_ARM ? tried + dt : 0;
    return flat(c.pos, to) < (v ? 0.7 : 1.25) || tried > TRIED;
  });
  stopWalk(sim, c);
  m.unmark(mk);
  let t = 0;
  let off = false;
  // Seen from beside the two of them while it goes from hand to hand (not with the police about: he has his eyes on them).
  if (flat(c.pos, sim.playerPos()) < 2.6 && sim.missions.people.watch(c, sim.player, OFF_AGAIN) && !sim.player.vehicle) sim.player.heading = Math.atan2(c.pos.x - sim.player.pos.x, c.pos.z - sim.player.pos.z);
  const hand = m.watch((dt) => {
    t += dt;
    const p = sim.playerPos();
    if (t < OFF_AGAIN) c.heading = Math.atan2(p.x - c.pos.x, p.z - c.pos.z);
    // Off the road again, out of the way of his car.
    else if (!off) {
      off = true;
      const node = sim.world.walk.nodes[sim.world.walk.nearestNode(c.pos.x, c.pos.z)]!;
      walkTo(sim, c, node.x, node.z, 1.8);
    }
    c.talk = t < 4 ? { speaks: true, to: sim.player, gives: t > 0.2 && t < 1.7 ? 'envelope' : null } : null;
    if (t >= 4) m.unwatch(hand);
  });
  m.call(...line);
  yield* m.wait(1.5);
}

/** Two Requins have Teo between them. They let go of him for whoever steps in; one of them floored, or a gun, and both have had enough. */
export function* teosFight(m: MissionCtx, at: LaneSpot): Script {
  const { sim } = m;
  m.objective('Find Teo');
  const way = m.mark(at, TEO, 0x3dd9ff, 0);
  yield m.until(() => sim.distToPlayer(at.x, at.z) < OUT_AT);
  m.unmark(way);
  const spot = besideLane(sim.world, at, 5.5);
  const teo = putSomebody(m, 'teo', LOOKS.teo, spot);
  const [ax, az] = [Math.sin(spot.heading), Math.cos(spot.heading)];
  const two = [1, -1].map((k) => {
    const free = sim.world.findFreeSpot(spot.x + ax * 1.2 * k, spot.z + az * 1.2 * k, 0.4, 3) ?? spot;
    const c = m.spawnCharacter('gang', free.x, free.z, 'fight');
    c.health = c.maxHealth = 60;
    return c;
  });
  const marks = two.map((c) => m.markEnemy(c, 'Requins'));
  let over = false;
  let turned = false;
  const brawl = m.watch(() => {
    const p = sim.player;
    // (Every blow drives him back a step: not all the way down the street.)
    const [ox, oz] = [teo.pos.x - spot.x, teo.pos.z - spot.z];
    if (Math.hypot(ox, oz) > 1.5 && teo.vel.x * ox + teo.vel.z * oz > 0) teo.vel.x = teo.vel.z = 0;
    turned ||= !p.vehicle && sim.distToPlayer(teo.pos.x, teo.pos.z) < STEPS_IN;
    for (const c of two) {
      if (!c.alive || c.removed) over = true;
      else if (c.lastHitBy === p) {
        turned = true;
        if (c.state === 'knocked') over = true;
      }
      if (p.aiming && !p.vehicle && sim.distToPlayer(c.pos.x, c.pos.z) < GUN_SHOWN) over = true;
    }
    for (const c of two) if (c.alive && c.brain!.mode !== 'fight') sim.peds.fight(c, teo);
    for (const c of two) if (c.alive) c.brain!.target = turned && !p.vehicle ? p : teo;
  });
  m.objective('Get those two off Teo');
  let called = false;
  const shout = m.watch(() => {
    if (called || sim.distToPlayer(teo.pos.x, teo.pos.z) > 26) return;
    called = true;
    m.call(...HELP);
  });
  yield m.until(() => over);
  m.unwatch(brawl);
  m.unwatch(shout);
  for (const mk of marks) m.unmark(mk);
  for (const c of two) {
    if (!c.alive) continue;
    c.brain!.hostile = c.brain!.brave = false;
    sim.peds.flee(c, teo.pos.x, teo.pos.z, sim.player);
    c.persistent = false;
    c.owner = 'ped';
  }
  yield* handOver(m, teo, [TEO, 'I was winning. Tell her I was winning.']);
}

/** Marisol sits at the counter of the Midtown Diner until somebody pays for her pie. */
export function* marisolsPie(m: MissionCtx): Script {
  const { sim } = m;
  const shop = shopsOf(sim).find((s) => s.place.spec.id === 'diner_mid')!;
  const { place } = shop;
  // (Robbed by him an hour ago, it has opened again: there is a job to do in it.)
  shop.shut = 0;
  const stool = place.goods.findIndex((g) => g.seat);
  m.objective('Find Marisol in the Midtown Diner');
  const mk = m.mark(place.goods[stool]!, 'Midtown Diner', 0x3dd9ff, 2.4);
  yield m.until(() => sim.distToPlayer(place.door.x, place.door.z) < OUT_AT);
  const free = reserveSeat(sim, place, stool);
  const marisol = putSomebody(m, 'marisol', LOOKS.marisol, { ...place.goods[stool]!, heading: 0 }, true);
  free.sit(marisol);
  try {
    yield m.until(() => !sim.player.vehicle && place.contains(sim.playerPos().x, sim.playerPos().z));
    m.unmark(mk);
    const clerk = () => !!shop.clerk?.alive && !shop.robbery && !shop.closing;
    marisol.talk = { speaks: true, to: sim.player, gives: null };
    m.call(...NO_WALLET);
    const till = m.mark(place.pay, 'Pay for the pie', 0x3dd9ff, 1.3);
    m.objective(`Pay for Marisol's pie at the till ($${PIE})`);
    yield m.until(() => !clerk() || flat(sim.playerPos(), place.pay) < 1.3);
    m.unmark(till);
    if (clerk()) {
      const paid = Math.min(PIE, sim.progress.money);
      if (paid > 0 && sim.progress.spend(paid)) sim.events.emit('money', { amount: -paid });
      speakFor(sim, place, 'thanks', {});
    }
    marisol.talk = null;
  } finally {
    free.up(marisol);
  }
  yield* handOver(m, marisol, [MARISOL, 'Never sit down on a job. That is what I learned today.']);
}

/** Pepe is on a bus across town, `from` one place `to` another. Kai has it stopped, or is there when it gets in. */
export function* pepesBus(m: MissionCtx, from: LaneSpot, to: LaneSpot): Script {
  const { sim } = m;
  const bus = m.spawnDriver('bus', from.lane, from.s, 'civilian', 'route', to);
  const ai = bus.ai!;
  const pepe = putSomebody(m, 'pepe', LOOKS.pepe, { x: from.x, z: from.z, heading: 0 });
  sim.seat(pepe, bus, 1);
  const mk = m.mark(bus, 'Pepe', 0x3dd9ff, 0);
  m.objective('Catch the bus Pepe is on');
  ai.hold = true;
  let beside = 0;
  let near = false;
  const drive = m.watch((dt) => {
    const v = sim.player.vehicle;
    const d = sim.distToPlayer(bus.pos.x, bus.pos.z);
    if (d < BUS_LEAVES) ai.hold = false;
    beside = v && d < BESIDE_BUS ? beside + (v.horn ? BESIDE_FOR : dt) : 0;
    if (!near && d < 40) {
      near = true;
      m.objective('Get beside the bus and sound the horn');
      m.call(...NO_STOP);
    }
  });
  yield m.until(() => bus.destroyed || !bus.drivable || !bus.driver?.alive || beside >= BESIDE_FOR || (ai.arrived && sim.distToPlayer(bus.pos.x, bus.pos.z) < 25));
  m.unwatch(drive);
  const pull = m.watch(() => {
    if (bus.ai) bus.ai.hold = true;
  });
  yield m.until(() => bus.destroyed || bus.speed < 0.8);
  m.unmark(mk);
  // (Between his bus and a row of parked cars he would not get round to him.)
  letOut(sim, pepe, sim.playerPos());
  yield* handOver(m, pepe, [PEPE, 'I have seen the end of the line twice today. There is nothing there.']);
  m.unwatch(pull);
  // (At the end of its line too: it would fill the lane for good.)
  bus.ai?.setPolicy('traffic');
  if (bus.ai) bus.ai.hold = false;
}
