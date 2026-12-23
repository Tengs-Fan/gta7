// Dex Moreau's missions.

import type { Character, Vehicle } from '../entities';
import { makeBrain } from '../brains';
import { DriverAI } from '../driver';
import type { Sim } from '../sim';
import type { Lane } from '../../world/roads';
import { guideOnFoot, secureCar, TIBURONES } from './helpers';
import type { MissionCtx, MissionDef } from './runner';
import { missionSpots } from './spots';
import { bennysChoice, carGivesUp, cornered, setBennySpared } from './benny';
import { goUp, outOfTheBack, ROCKET } from './fireworks';
import { near, onTheWay } from './onTheWay';

const DEX_NAME = 'Dex Moreau';
const DEX_PHONE = 'Dex Moreau (phone)';
/** Police officers on foot the bank alarm keeps around the bank at most (see The Big Score). */
const MAX_RESPONDERS = 6;

/**
 * The bank's alarm: the wanted level rises to `n` stars and is pinned there, never lowered, nor the heat behind it,
 * and the police learn where the player is (setLevel's sighting), even when he already has `n` stars or more.
 */
function pinWanted(sim: Sim, n: number): void {
  const w = sim.wanted;
  w.floor = n;
  const heat = w.heat;
  w.setLevel(Math.max(w.level, n));
  w.heat = Math.max(w.heat, heat);
}

/** A van's crew, those still by it, piles in and drives off away from the player (a new driver if none is). */
function makeRun(m: MissionCtx, v: Vehicle, crew: Character[]): void {
  const sim = m.sim;
  const free = crew.filter((c) => !c.removed && c.alive && c.state === 'normal' && Math.hypot(c.pos.x - v.pos.x, c.pos.z - v.pos.z) < 15);
  const driver = free.shift();
  if (driver) {
    driver.aiming = false;
    sim.seat(driver, v, 0);
    v.ai = new DriverAI(sim, v, 'flee');
  } else {
    m.addDriver(v, 'gang', 'flee');
  }
  const mate = free.shift();
  if (mate && v.passengers.includes(null)) {
    mate.aiming = false;
    sim.seat(mate, v, v.passengers.indexOf(null) + 1);
  }
  v.ai!.target = sim.player;
}

/** Loose Lips: Benny starts at least this far (m by road) from the station: some 40 s of driving to catch him in. */
const BENNY_START = 450;
/**
 * Once he has seen the player, Benny drives for his life, but like an informant, not a getaway driver: a tenth over the
 * lane limits (a fleeing driver goes at 1.45 times them), slower through corners (DriverAI.cornering, 11 for a fleeing
 * driver), and no faster than 0.88 of what the player's car does. A bot that drives, rams and shoots
 * (tests/unit/loose_lips_bot.ts) catches him in 80% of 648 runs from three cars, on a stick or through the keys; from
 * 300 m off, in a sound car and driven like a getaway driver's, in 72%.
 */
const BENNY_LANES = 1.1;
const BENNY_CORNERING = 7;
const BENNY_TOP = 0.88;
/** The state Benny's car is in: he has not looked after it, and it is a wreck after a few good hits and a clip of the pistol. */
const BENNY_CONDITION = 0.7;
/**
 * On the run, farther than this (m) from the player for BENNY_GRACE s, he is gone. Before he has seen the player only
 * the station decides: a player still looking for him has not lost him.
 */
const BENNY_AWAY = 330;
const BENNY_GRACE = 15;

const looseLips: MissionDef = {
  id: 'loose_lips',
  title: 'Loose Lips',
  giver: 'dex',
  reward: 4000,
  requires: ['repo'],
  blurb: 'Stop an informant before he reaches the police.',
  *run(m) {
    const sim = m.sim;
    yield* m.meet([
      [DEX_NAME, "So you are Lou's miracle worker. Charming. I have a problem with a mouth."],
      [DEX_NAME, 'Benny Two-Tone is driving to the police with my name in his notebook. Make sure he never arrives.'],
    ]);
    const police = sim.world.layout.pois.find((p) => p.id === 'police')!;
    // Benny starts a good drive away from the station, so there is time to catch him: by road, to
    // the end of his lane (no U-turns) and on to either end of the station's block.
    const roads = sim.roads;
    const street = roads.nearestLane(police.x, police.z).lane;
    const ends = [street.from, street.to].map((id) => ({ field: roads.distanceField(id), rest: Math.hypot(roads.nodes[id]!.x - police.x, roads.nodes[id]!.z - police.z) }));
    const byRoad = (v: Vehicle) => {
      const { lane, s } = roads.nearestLane(v.pos.x, v.pos.z, v.heading);
      return lane.length - s + Math.min(...ends.map((e) => e.field[lane.to]! + e.rest));
    };
    let target: Vehicle | null = null;
    let spare: Vehicle | null = null;
    for (let tries = 0; tries < 12 && !target; tries++) {
      const v = sim.traffic.trySpawnTraffic(90, 170, 'sedan');
      // The one kept is traffic like any other while the search waits: recycled, or its driver gone, it is no use.
      if (spare && (spare.removed || !spare.driver)) spare = null;
      if (!v) {
        yield* m.wait(0.4);
      } else if (byRoad(v) >= BENNY_START) {
        target = v;
      } else if (!spare || byRoad(v) > byRoad(spare)) {
        // Too close to the station: keep the farthest one in case nothing better turns up.
        if (spare) sim.removeVehicle(spare);
        spare = v;
      } else {
        sim.removeVehicle(v);
      }
    }
    if (spare && (spare.removed || !spare.driver)) spare = null;
    if (target && spare) sim.removeVehicle(spare);
    // Fallback: any clear lane point in range, even if the player can see it.
    target = target ?? spare ?? sim.traffic.spawnTrafficAnywhere(60, 260, 'sedan');
    if (!target) {
      yield* m.say(DEX_NAME, 'Benny slipped through my fingers today. Come back later.');
      m.failIf(() => true, 'Benny never showed up.');
      yield m.until(() => false);
      return;
    }
    const benny = target.driver!;
    // "Make sure he never arrives."
    benny.man = true;
    target.owner = 'mission';
    target.persistent = true;
    target.missionTag = m.def.id;
    target.color = 0x6c3483;
    target.health = target.spec.health * BENNY_CONDITION;
    benny.owner = 'mission';
    benny.persistent = true;
    benny.missionTag = m.def.id;
    // Traffic drivers spawn without a brain: give Benny one so he can run once he is out of his car.
    benny.brain = makeBrain('wander');
    m.vehicles.push(target);
    m.characters.push(benny);
    const t = target;
    t.ai?.setDestination(police.x, police.z);
    // Track Benny himself, in his car or on foot (carjacked, bailed out).
    const bennyPos = () => benny.vehicle?.pos ?? benny.pos;
    // Removed: gone from the world some other way (a sinking car's occupants now swim out or drown, see sinking.ts).
    const bennyDown = () => !benny.alive || benny.removed;
    const mk = m.mark(benny, 'Benny');
    m.objective('Take out Benny');
    let farFor = 0;
    let running = false;
    const escape = m.failIf((dt) => {
      const p = bennyPos();
      farFor = running && !bennyDown() && sim.distToPlayer(p.x, p.z) > BENNY_AWAY ? farFor + dt : 0;
      return farFor > BENNY_GRACE;
    }, 'Benny got away.');
    const singing = m.failIf(() => {
      const p = bennyPos();
      return !bennyDown() && Math.hypot(p.x - police.x, p.z - police.z) < 25;
    }, 'Benny is singing to the SAPD.');
    const showDistance = () => {
      const left = t.ai && benny.vehicle === t ? t.ai.routeRemaining() : Infinity;
      m.counter = Number.isFinite(left) ? `BENNY TO SAPD ${Math.round(left / 10) * 10} m` : null;
    };
    showDistance();
    const counter = m.watch(showDistance);
    // He panics and flees once he notices you, and forgets about the police.
    yield m.until(() => {
      const p = bennyPos();
      return sim.distToPlayer(p.x, p.z) < 60 || bennyDown();
    });
    m.unwatch(counter);
    m.counter = null;
    m.clearFail(singing);
    running = true;
    if (t.ai && !bennyDown() && benny.vehicle === t) {
      t.ai.setPolicy('flee');
      t.ai.dest = null;
      t.ai.target = sim.player;
      t.ai.speedMul = BENNY_LANES;
      t.ai.cornering = BENNY_CORNERING;
      sim.events.emit('message', { text: "Benny spotted you! Don't let him escape.", duration: 3 });
    }
    const own = t.spec.maxSpeed * BENNY_TOP;
    const flight = m.watch(() => {
      if (t.ai?.policy === 'flee') t.ai.maxSpeed = Math.min(own, (sim.player.vehicle?.spec.maxSpeed ?? t.spec.maxSpeed) * BENNY_TOP);
      const p = bennyPos();
      const d = sim.distToPlayer(p.x, p.z);
      m.counter = bennyDown() ? null : `BENNY ${Math.round(d / 10) * 10} m${d > BENNY_AWAY - 80 ? ' - GETTING AWAY' : ''}`;
    });
    // He is no hero: once his car is done for he runs, and once he is caught up with he gives up.
    carGivesUp(m, benny, t);
    const caught = cornered(sim, benny);
    yield m.until(() => bennyDown() || caught());
    m.unwatch(flight);
    m.counter = null;
    const spared = !bennyDown() && (yield* bennysChoice(m, benny)) === 'spared';
    setBennySpared(sim, spared);
    if (spared) m.news = 'loose_lips_spared';
    m.complete();
    m.clearFail(escape);
    m.unmark(mk);
    if (spared) {
      yield* m.wait(1.5);
      yield* m.say(DEX_PHONE, 'A bus. I ask you to close a mouth, and you buy it a ticket. Well. Gone is gone. Come and see me.');
    } else yield* m.say(DEX_NAME, 'Benny will be very quiet from now on. Come see me, there is more.');
  },
};

/**
 * Heatwave's vans. Each burnt van is a checkpoint (1 and 2: so many burnt, 3: all of them, lose the cops), and a retry
 * from one spawns only the vans still standing, with their crews. The vans burn in any order: which ones the attempt
 * that reached its checkpoint burnt, in order, is kept here per sim (a retry is never saved, nor is this).
 */
const HEATWAVE_VANS = 3;
const vansBurnt = new WeakMap<Sim, number[]>();
/** The attempt before this one, whose crews and vans still standing a retry takes off the streets. */
const lastHeatwave = new WeakMap<Sim, MissionCtx>();

/**
 * Rounds of SMG ammunition Dex hands out, and what the player is topped up to at each checkpoint (a retry from it
 * hands out the same). A van takes 1,400 HP, 67 hits at 21 (the player's SMG round on a vehicle) and each guard
 * 7 body hits: a van and its crew are 81 hits. A player who misses a third of his shots spends 122 rounds on that,
 * so the 240 were enough for the first van and its crew, short by the second and gone long before the third (all
 * three take 365); the top-up at each van gives the next one as much again whatever he spent, and no van is ever
 * out of reach of what he carries.
 */
const SMG_ROUNDS = 240;
/** A retry from a van checkpoint starts this far (m, by road) short of the next van, beside a car. */
const VAN_RETRY_BACK = 110;

/** Two guards with SMGs by a van, one by either side. */
function vanCrew(m: MissionCtx, v: Vehicle): Character[] {
  const sim = m.sim;
  const fx = Math.sin(v.heading);
  const fz = Math.cos(v.heading);
  const sx = Math.cos(v.heading);
  const sz = -Math.sin(v.heading);
  const crew: Character[] = [];
  for (const side of [1, -1]) {
    const x = v.pos.x + sx * side * (v.halfW + 1.4) + fx * side * 1.5;
    const z = v.pos.z + sz * side * (v.halfW + 1.4) + fz * side * 1.5;
    const g = sim.world.findFreeSpot(x, z, 0.5, 5);
    if (g) crew.push(m.spawnCharacter('gang', g.x, g.z, 'guard', 'smg'));
  }
  return crew;
}

/**
 * Where a retry from a van checkpoint starts: on the road VAN_RETRY_BACK m short of van `to` on the way from
 * `from` (the van burnt last, or Dex's tower), the car on the kerb lane heading for the van and the player on the
 * sidewalk beside it.
 */
function vanRetrySpot(sim: Sim, from: { x: number; z: number }, to: { x: number; z: number }): { car: { x: number; z: number; heading: number }; foot: { x: number; z: number; heading: number } } {
  const roads = sim.roads;
  const kerbOf = (a: number, b: number) => roads.lanesBetween(a, b).reduce<Lane | null>((k, l) => (!k || l.index > k.index ? l : k), null);
  const a = roads.nearestNode(from.x, from.z).id;
  const near = roads.nearestLane(to.x, to.z);
  // The van's street in the direction that reaches it without passing it first.
  const ways = [near.lane, kerbOf(near.lane.to, near.lane.from)].filter((l): l is Lane => !!l);
  let lane = near.lane;
  let route: number[] = [a, lane.from];
  for (const w of ways) {
    const r = roads.findRoute(a, w.from) ?? [a, w.from];
    lane = w;
    route = r;
    if (r.length < 2 || r[r.length - 2] !== w.to) break;
  }
  const at = Math.max(0, Math.min(lane.length, (to.x - lane.sx) * lane.dx + (to.z - lane.sz) * lane.dz));
  let s = at - VAN_RETRY_BACK;
  let left = VAN_RETRY_BACK - at;
  for (let i = route.length - 1; i > 0 && left > 0; i--) {
    const kerb = kerbOf(route[i - 1]!, route[i]!);
    if (!kerb) break;
    lane = kerb;
    s = kerb.length - left;
    left -= kerb.length;
  }
  s = Math.min(Math.max(s, 8), lane.length - 8);
  const car = { x: lane.sx + lane.dx * s, z: lane.sz + lane.dz * s, heading: lane.heading };
  // The kerb side: of the two sides, the one farther from any lane.
  const sides = [1, -1].map((k) => ({ x: car.x + lane.dz * 4 * k, z: car.z - lane.dx * 4 * k }));
  const off = (q: { x: number; z: number }) => roads.nearestLane(q.x, q.z).dist;
  const side = off(sides[0]!) >= off(sides[1]!) ? sides[0]! : sides[1]!;
  const foot = sim.world.findFreeSpot(side.x, side.z, 0.5, 6) ?? side;
  return { car, foot: { x: foot.x, z: foot.z, heading: lane.heading } };
}

/** A retry takes the failed attempt's crews and the vans still standing off the streets: the fresh ones take over. */
function clearHeatwaveLeftovers(m: MissionCtx): void {
  const sim = m.sim;
  const prev = lastHeatwave.get(sim);
  lastHeatwave.set(sim, m);
  if (!prev || prev === m || !m.retrying) return;
  for (const v of prev.vehicles) {
    if (!v.removed && !v.destroyed && !v.occupants().some((c) => c.isPlayer)) sim.removeVehicle(v);
  }
  for (const c of prev.characters) {
    if (!c.removed && !c.isPlayer && !c.vehicle) sim.removeCharacter(c);
  }
}

/** Rockets in each van, and their colours: Dex paid extra for the gold ones. */
const VAN_LOADS: ReadonlyArray<readonly [rockets: number, colors: readonly number[]]> = [
  [22, [ROCKET.green, ROCKET.red, ROCKET.blue, ROCKET.green, ROCKET.pink]],
  [22, [ROCKET.gold]],
  [32, [ROCKET.red, ROCKET.gold, ROCKET.blue, ROCKET.pink, ROCKET.green, ROCKET.violet]],
];

/** Heatwave's turn: what the Tiburones stole is a birthday's worth of fireworks. The show, and what Dex has to say about it on the phone. */
function heatwaveCalls(m: MissionCtx, vans: readonly Vehicle[]): { burnt(v: Vehicle, n: number): void; running(v: Vehicle): void } {
  const { sim } = m;
  /** When the last van burnt in this attempt, and how many have by now in all. */
  let at = Infinity;
  let gone = 0;
  let fired = () => false;
  let runAt = Infinity;
  const began = m.resume > 0 ? Infinity : sim.time;
  const after = (n: number, s: number) => () => gone === n && sim.time - at > s;
  onTheWay(m, {
    when: [
      [() => gone === 0 && !!sim.player.vehicle && sim.time - began > 16, [DEX_PHONE, 'Three vans, all in teal. A gang with a colour scheme. I would respect it, if they paid for things.']],
      [() => gone === 0 && !!sim.player.vehicle && sim.time - began > 42, [DEX_PHONE, 'People ask what is in the vans. You did not. That is why I like you, Kai. It is also a mistake.']],
      [() => gone === 0 && vans.some((v) => near(sim, v.pos, 95)()), [DEX_PHONE, 'Teal van, two men, no manners. When it burns, stand well back. Further than you think.']],
      [after(1, 3.5), [DEX_PHONE, 'Yes. Those are fireworks. Everybody always assumes it is drugs.']],
      [after(1, 5), [DEX_PHONE, 'Nine thousand Portuguese rockets, for my birthday. I was going to be surprised.']],
      [() => fired(), [DEX_PHONE, 'They are shooting my own birthday at you? Kai, that is personal now.']],
      [after(2, 3), [DEX_PHONE, 'The gold ones! I paid extra for the gold ones. Look up, somebody should enjoy it.']],
      [after(1, 32), [DEX_PHONE, 'My neighbours are out on their terraces, applauding. They think it is the city council.']],
      [() => sim.time - runAt > 24, [DEX_PHONE, 'Do not let that last van get away. It has the finale in it.']],
      [after(3, 4), [DEX_PHONE, 'And that was the finale. I am not crying. It is the smoke.']],
    ],
    chat: [
      [DEX_PHONE, 'The Tiburones just rang me. They would like to talk about this like adults. I hung up on them.'],
      [DEX_PHONE, 'My mother rang. She can see it from her window. She says happy birthday.'],
    ],
  });
  return {
    burnt(v, n) {
      at = sim.time;
      gone = n;
      const [rockets, colors] = VAN_LOADS[n - 1]!;
      if (v.destroyed) goUp(m, v, rockets, colors);
    },
    running(v) {
      runAt = sim.time;
      fired = outOfTheBack(m, v, VAN_LOADS[2]![1]);
    },
  };
}

const heatwave: MissionDef = {
  id: 'heatwave',
  title: 'Heatwave',
  giver: 'dex',
  reward: 6000,
  requires: ['loose_lips'],
  blurb: 'Destroy three Tiburones vans spread across the city, then lose the heat.',
  *run(m) {
    const sim = m.sim;
    const spots = missionSpots(sim.world);
    clearHeatwaveLeftovers(m);
    if (m.resume < 1) {
      vansBurnt.delete(sim);
      yield* m.meet([
        [DEX_NAME, 'The Tiburones keep three vans full of my merchandise. They stole it. I want it gone.'],
        [DEX_NAME, 'Burn every van. A gift for the job.'],
      ], { gift: 'gun' });
    }
    m.givePlayer('smg', SMG_ROUNDS);
    if (m.resume < HEATWAVE_VANS) {
      // The vans burnt before this attempt's checkpoint, in order (a start straight from a checkpoint: the first ones).
      const kept = vansBurnt.get(sim);
      const burnt = kept && kept.length === m.resume ? [...kept] : spots.vans.map((_, i) => i).slice(0, m.resume);
      const standing = spots.vans.map((_, i) => i).filter((i) => !burnt.includes(i));
      if (m.resume >= 1) {
        // Back on the road short of the next van with a car, as the police found him after the last one.
        const last = burnt[burnt.length - 1]!;
        const from = spots.vans[last]!;
        const next = standing.reduce((a, b) => (Math.hypot(spots.vans[b]!.x - from.x, spots.vans[b]!.z - from.z) < Math.hypot(spots.vans[a]!.x - from.x, spots.vans[a]!.z - from.z) ? b : a));
        const at = vanRetrySpot(sim, from, spots.vans[next]!);
        m.spawnVehicle('sedan', at.car.x, at.car.z, at.car.heading);
        const p = sim.player;
        p.pos.x = at.foot.x;
        p.pos.z = at.foot.z;
        p.pos.y = sim.world.groundHeight(at.foot.x, at.foot.z);
        p.heading = at.foot.heading;
        if (sim.wanted.level < 2) sim.wanted.setLevel(2);
      }
      const vans = standing.map((i) => {
        const s = spots.vans[i]!;
        return m.spawnVehicle('van', s.x, s.z, s.heading, TIBURONES);
      });
      const show = heatwaveCalls(m, vans);
      const crews = new Map<Vehicle, Character[]>();
      for (const v of vans) crews.set(v, vanCrew(m, v));
      const marks = vans.map((v) => m.mark(v, 'Van'));
      const gone = (v: Vehicle) => v.destroyed || v.removed || v.inWater;
      const order = [...burnt];
      let last = order.length;
      m.objective(`Destroy the vans (${last}/${HEATWAVE_VANS})`);
      const runFor = (d: number) => {
        // The last crew makes a run for it.
        const runner = d === HEATWAVE_VANS - 1 ? vans.find((v) => !gone(v)) : undefined;
        if (runner && runner.drivable && !runner.driver) {
          makeRun(m, runner, crews.get(runner) ?? []);
          show.running(runner);
          sim.events.emit('message', { text: 'The last van is making a run for it!', duration: 3 });
        }
      };
      // From the second van's checkpoint the last one is off at once, as it was when the second one burnt.
      runFor(last);
      yield m.until(() => {
        vans.forEach((v, i) => {
          if (gone(v) && !order.includes(standing[i]!)) {
            order.push(standing[i]!);
            m.unmark(marks[i]!);
            show.burnt(v, order.length);
          }
        });
        const d = order.length;
        if (d !== last) {
          last = d;
          m.objective(`Destroy the vans (${d}/${HEATWAVE_VANS})`);
          if (d >= 1 && sim.wanted.level < 2) sim.wanted.setLevel(2);
          vansBurnt.set(sim, [...order]);
          m.checkpoint(d);
          const had = sim.player.inventory.total('smg');
          if (d < HEATWAVE_VANS) m.givePlayer('smg', SMG_ROUNDS);
          if (sim.player.inventory.total('smg') > had) sim.events.emit('message', { text: `Checkpoint reached. SMG topped up to ${SMG_ROUNDS} rounds.`, duration: 3 });
          runFor(d);
        }
        return d >= HEATWAVE_VANS;
      });
    }
    if (sim.wanted.level < 2) sim.wanted.setLevel(2);
    m.objective('Lose the cops');
    yield m.until(() => sim.wanted.level === 0);
    m.complete();
    yield* m.say(DEX_NAME, 'I can smell it from my balcony. Wonderful. Now, the real job...');
  },
};

const bigScore: MissionDef = {
  id: 'big_score',
  title: 'The Big Score',
  giver: 'dex',
  reward: 25000,
  requires: ['heatwave'],
  blurb: 'Rob the First Azura Bank and escape to the Marina.',
  *run(m) {
    const sim = m.sim;
    const spots = missionSpots(sim.world);
    const bank = spots.bank;
    if (m.resume < 1) {
      // Two armed guards watch the door.
      const fx = Math.sin(bank.heading);
      const fz = Math.cos(bank.heading);
      const sx = Math.cos(bank.heading);
      const sz = -Math.sin(bank.heading);
      for (const side of [1, -1]) {
        const at = sim.world.findFreeSpot(bank.x + sx * side * 3 + fx * 1.5, bank.z + sz * side * 3 + fz * 1.5, 0.4, 4);
        if (!at) continue;
        const g = m.spawnCharacter('mission', at.x, at.z, 'guard', 'pistol');
        g.missionTag = 'enemy';
        g.brain!.hostile = true;
        g.brain!.brave = true;
        g.heading = bank.heading;
        g.appearance = { ...g.appearance, shirt: 0xc9ccd1, pants: 0x26282b, hat: 0x17181a };
      }
      yield* m.intro([
        [DEX_NAME, 'First Azura Bank. The vault opens on a timer: twenty seconds, and the whole city will hear it.'],
        [DEX_NAME, 'Hold the entrance, take the car outside, and my boat waits at the Marina. Do not be late.'],
      ]);
      m.givePlayer('rifle', 180);
      sim.player.armor = 100;
      const bankGuide = guideOnFoot(m, bank, 'Go to the First Azura Bank', 'Get out of the car and reach the bank entrance');
      yield* m.goTo(bank.x, bank.z, { radius: 2.5, label: 'Bank', onFoot: true });
      m.unwatch(bankGuide);
      m.objective('Hold the bank entrance while the vault opens');
      pinWanted(sim, 3);
      let progress = 0;
      let wave = 0;
      let swat: Vehicle | null = null;
      const responders: Character[] = [];
      yield m.until((dt) => {
        const p = sim.player;
        const inside = p.state === 'normal' && Math.hypot(p.pos.x - bank.x, p.pos.z - bank.z) < 9;
        progress = Math.max(0, progress + (inside ? dt : -0.5 * dt));
        m.counter = `VAULT ${Math.floor((progress / 20) * 100)}%`;
        // The alarm brings the police: officers on foot every few seconds, a SWAT team halfway through.
        if (sim.policeEnabled) {
          wave += dt;
          if (wave >= 4) {
            wave -= 4;
            const n = Math.min(2, MAX_RESPONDERS - responders.filter((c) => !c.removed && c.alive).length);
            if (n > 0) responders.push(...m.spawnResponders(bank.x, bank.z, n, 'cop'));
          }
          // Another if the police recycle the first before it gets here (one placed heading away lags and goes).
          if (progress >= 10 && (!swat || swat.removed)) swat = sim.police.spawnUnit('swat', true);
        }
        return progress >= 20;
      });
      m.counter = null;
      m.checkpoint(1);
    } else {
      // Back at the bank's door with the vault open and the alarm still ringing.
      m.givePlayer('rifle', 180);
      sim.player.armor = 100;
      const p = sim.player;
      const at = sim.world.findFreeSpot(bank.x, bank.z, 0.5, 6) ?? bank;
      p.pos.x = at.x;
      p.pos.z = at.z;
      p.pos.y = sim.world.groundHeight(at.x, at.z);
      p.heading = bank.heading;
    }
    pinWanted(sim, 4);
    const g = spots.getaway;
    const free = sim.world.findFreeSpot(g.x, g.z, 2.2, 14) ?? { x: g.x, z: g.z };
    for (const v of sim.vehicles) {
      if (!v.persistent && v.driver !== sim.player && Math.hypot(v.pos.x - free.x, v.pos.z - free.z) < 6) sim.removeVehicle(v);
    }
    const car = m.spawnVehicle('sports', free.x, free.z, g.heading, 0x1c1c1c);
    const mk = m.mark(car, 'Getaway car', 0x3dd9ff);
    m.objective('Get in the getaway car');
    yield m.until(() => sim.player.vehicle === car || car.destroyed || car.removed);
    m.unmark(mk);
    m.objective('Escape to the Marina');
    const marina = spots.marina;
    yield* m.goTo(marina.x, marina.z, { radius: 7, label: 'Marina' });
    m.complete();
    sim.wanted.floor = 0;
    sim.wanted.clear();
    // Dex's people take the car: they stop it dead on the deck (the marker is some 15 m from its open end, which
    // a car arriving at chase speed would run off under the lock) and put out any fire, before the lock keeps
    // the player in it. Until the lock ends, nothing (a pursuer running into it) moves it on.
    const v = m.playerVehicle();
    secureCar(v);
    sim.controlLock = 2.5;
    sim.events.emit('fade', { duration: 2.5 });
    const hold = m.watch(() => {
      if (v && sim.controlLock > 0) secureCar(v);
    });
    yield* m.say(DEX_NAME, 'Twenty-five grand for you, the rest for me. Welcome to the top of San Azura, Kai.');
    m.unwatch(hold);
  },
  // After MISSION PASSED, which the runner shows once the script is over. Chapter 2 (Vera Salgado) opens with it.
  outro: { text: 'CHAPTER 1 COMPLETE', sub: 'Vera Salgado has work: the lime V, Hotel Salgado', duration: 6 },
};

export const DEX: MissionDef[] = [looseLips, heatwave, bigScore];
