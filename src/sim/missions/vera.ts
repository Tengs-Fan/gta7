// Vera Salgado's missions: chapter 2, offered once The Big Score is done.

import type { Character, Vehicle } from '../entities';
import type { Sim } from '../sim';
import type { VehicleKind, WeaponId } from '../specs';
import { COUNTY_JUNCTIONS, inValley, PASS_Z } from '../../world/country';
import { rectContains } from '../../world/layout';
import type { Lane } from '../../world/roads';
import { ROADBLOCK_LEVEL, ROADBLOCK_REMOVE_FAR, type Roadblock } from '../roadblocks';
import { SHERIFF_COLOR } from '../specs';
import { guideOnFoot, secureCar, TIBURONES } from './helpers';
import { hunted, near, onTheWay } from './onTheWay';
import { critic, letOut, rider } from './rider';
import type { MissionCtx, MissionDef, Script, Wait } from './runner';
import { chapter2Spots, type LaneSpot } from './spots';

const VERA = 'Vera Salgado';
// Every mission here requires big_score as well as the one before it, so that no set of done missions without The Big
// Score (a hand-edited save, say) ever offers one of them.
const VERA_PHONE = 'Vera Salgado (phone)';

/** Shadow Play: closer than this to the courier for longer than SPOT_GRACE, and he has seen the tail. */
export const TAIL_SPOT_DIST = 15;
export const TAIL_SPOT_GRACE = 3;
/** Farther than this for longer than LOST_GRACE, and he is gone. */
export const TAIL_LOST_DIST = 110;
export const TAIL_LOST_GRACE = 4;
/** The courier keeps to this speed (m/s), so that a car can follow him through town. */
const COURIER_SPEED = 11;

/** Room Service: the hotel entrance falls once attackers have stood in this radius for HOTEL_FALLS seconds. */
export const HOTEL_RADIUS = 8;
export const HOTEL_FALLS = 6;
/** Attackers per wave. */
export const WAVES = [3, 4, 5];

/** Showroom Condition: delivered below this condition, the collector pays half. */
export const SHOWROOM_CONDITION = 0.7;

/**
 * Off the Road: a target at or below this condition is off the road. Once it has seen the player (within RAM_SEEN m),
 * farther than RAM_ESCAPE_DIST for RAM_ESCAPE_GRACE s, it got away: on the county's open road it stays in sight much
 * farther than it would in the city's streets.
 */
export const RAM_DISABLED = 0.5;
export const RAM_ESCAPE_DIST = 400;
export const RAM_ESCAPE_GRACE = 5;
export const RAM_TARGETS = 2;
export const RAM_SEEN = 60;
/** Off the Road: a target starts this far (m) down the highway from the player, nearest RAM_SPAWN_AT: beyond his sight. */
export const RAM_SPAWN_NEAR = 330;
export const RAM_SPAWN_FAR = 440;
export const RAM_SPAWN_AT = 360;

/** The county's east shore (x, m): west of it, off the causeway, the police are the sheriff's. */
const COUNTY_EAST = -700;

/** Last Call: the stars the impound alarm pins the player at, until he is in Las Lomas Valley. */
export const LAST_CALL_STARS = 3;

/** The attempt of each mission that last ran in a Sim: its entities are cleared when it is started again. */
const lastAttempt = new WeakMap<Sim, Map<string, MissionCtx>>();

/**
 * Removes what the previous attempt of this mission left in the world (cleanup only releases it): on a retry, behind
 * its fade, everything, so the step starts with fresh entities and no duplicates; on a fresh start, what the player
 * cannot see, and never a car he has driven since.
 */
function clearLeftovers(m: MissionCtx): void {
  const sim = m.sim;
  let per = lastAttempt.get(sim);
  if (!per) lastAttempt.set(sim, (per = new Map()));
  const prev = per.get(m.def.id);
  per.set(m.def.id, m);
  if (!prev || prev === m) return;
  const unseen = (x: number, z: number) => !sim.isVisible(x, 1, z);
  for (const v of prev.vehicles) {
    if (v.removed || v.occupants().some((c) => c.isPlayer)) continue;
    if (m.retrying || (!v.usedByPlayer && unseen(v.pos.x, v.pos.z))) sim.removeVehicle(v);
  }
  for (const c of prev.characters) {
    if (c.removed || c.isPlayer || c.vehicle) continue;
    if (m.retrying || unseen(c.pos.x, c.pos.z)) sim.removeCharacter(c);
  }
}

/** The wanted level rises to `n` stars and is held there (see The Big Score's alarm). */
function pinWanted(sim: Sim, n: number): void {
  const w = sim.wanted;
  w.floor = n;
  const heat = w.heat;
  w.setLevel(Math.max(w.level, n));
  w.heat = Math.max(w.heat, heat);
}

/** The car Vera leaves on the lane in front of the hotel (or at `at`) for a job. */
function curbCar(m: MissionCtx, kind: VehicleKind, color: number, at?: LaneSpot): Vehicle {
  const p = at ?? chapter2Spots(m.sim.world).curb;
  return m.spawnVehicle(kind, p.x, p.z, p.heading, color);
}

/** Waits until the player drives a car (Vera's `car` or any other), pointing at hers meanwhile. */
function* getIn(m: MissionCtx, car: Vehicle, name: string, objective = `Get in the ${name}`): Script {
  const sim = m.sim;
  const driving = () => !!sim.player.vehicle && sim.player.vehicle.drivable && sim.player.vehicle.driver === sim.player;
  if (driving()) return;
  const mk = m.mark(car, name, 0x3dd9ff);
  m.objective(objective);
  yield m.until(driving);
  m.unmark(mk);
}

/**
 * Drives to a point, but while the police are after the player it does not count (nobody takes a delivery with
 * the cops in tow) and the objective says to lose them first. Returns goTo's result.
 */
function* deliverClean(m: MissionCtx, objective: string, x: number, z: number, opts: Parameters<MissionCtx['goTo']>[2]): Generator<Wait, boolean, undefined> {
  const sim = m.sim;
  const wanted = () => sim.wanted.level > 0;
  let shown = '';
  const show = () => {
    const text = wanted() ? 'Lose the cops first' : objective;
    if (text === shown) return;
    shown = text;
    m.objective(text);
  };
  show();
  const w = m.watch(show);
  try {
    return yield* m.goTo(x, z, { ...opts, hold: wanted });
  } finally {
    m.unwatch(w);
  }
}

/** The driving distance by road between two points (straight to and from the nearest nodes). */
function roadDistance(sim: Sim, from: { x: number; z: number }, to: { x: number; z: number }): number {
  const roads = sim.roads;
  const a = roads.nearestNode(from.x, from.z);
  const b = roads.nearestNode(to.x, to.z);
  const route = roads.findRoute(a.id, b.id) ?? [a.id, b.id];
  let len = Math.hypot(a.x - from.x, a.z - from.z) + Math.hypot(b.x - to.x, b.z - to.z);
  for (let i = 1; i < route.length; i++) {
    const p = roads.nodes[route[i - 1]!]!;
    const q = roads.nodes[route[i]!]!;
    len += Math.hypot(q.x - p.x, q.z - p.z);
  }
  return len;
}

/** Rush Hour's clock for driving from `from` through `stops`: the road distance at 12 m/s plus 10 s a stop. */
export function rushTime(sim: Sim, from: { x: number; z: number }, stops: ReadonlyArray<{ x: number; z: number }>): number {
  let len = 0;
  let at = from;
  for (const s of stops) {
    len += roadDistance(sim, at, s);
    at = s;
  }
  return Math.round(len / 12 + 10 * stops.length);
}

// --- 1. Shadow Play: tail a courier without being seen ------------------------

const shadowPlay: MissionDef = {
  id: 'shadow_play',
  title: 'Shadow Play',
  giver: 'vera',
  reward: 7000,
  requires: ['big_score'],
  blurb: 'Tail a Tiburones courier to his buyer without being seen.',
  // Must match run()'s choice of setup: before the meeting the Pipsqueak and the courier are back at the hotel.
  retryAt(world, resume) {
    return resume >= 1 ? chapter2Spots(world).tailResume : undefined;
  },
  outro: { text: 'THE COURIER TALKED', sub: 'Vera knows who buys from the Tiburones', duration: 4 },
  *run(m) {
    const sim = m.sim;
    const spots = chapter2Spots(sim.world);
    clearLeftovers(m);
    yield* m.meet([
      [VERA, 'So you are the one who emptied the First Azura. Dex talks too much, but he was right about you.'],
      [VERA, 'A Tiburones courier leaves from up the street. Follow him to his buyer. Close enough to see, never close enough to be seen.'],
    ]);
    const resumed = m.resume >= 1;
    const car = curbCar(m, 'compact', 0x2e4053, resumed ? spots.tailResumeCar : undefined);
    const from = resumed ? spots.tailMeet : spots.tailStart;
    const courier = m.spawnDriver('sedan', from.lane, from.s, 'mission', 'route', resumed ? spots.tailEnd : spots.tailMeet);
    courier.color = TIBURONES;
    const ai = courier.ai!;
    ai.maxSpeed = COURIER_SPEED;
    const driver = courier.driver!;
    // On the radar from the start, but behind the car's marker: the GPS leads to the Pipsqueak first.
    let mk = m.markEnemy(courier, 'Courier');
    const dist = () => {
      const p = sim.playerPos();
      return Math.hypot(p.x - courier.pos.x, p.z - courier.pos.z);
    };
    m.failIf(() => courier.destroyed || courier.removed || !driver.alive || driver.vehicle !== courier, 'You blew your cover.');
    let close = 0;
    m.failIf((dt) => {
      close = dist() < TAIL_SPOT_DIST ? close + dt : 0;
      return close > TAIL_SPOT_GRACE;
    }, 'The courier spotted you.');
    let moving = false;
    let far = 0;
    m.failIf((dt) => {
      far = moving && dist() > TAIL_LOST_DIST ? far + dt : 0;
      return far > TAIL_LOST_GRACE;
    }, 'You lost the courier.');
    // He waits at the kerb until the player has a car.
    const wait = m.watch(() => {
      if (!moving) ai.hold = true;
    });
    const counter = m.watch(() => {
      const d = dist();
      m.counter = `COURIER ${Math.round(d)} m${d < TAIL_SPOT_DIST + 5 ? ' - TOO CLOSE' : d > TAIL_LOST_DIST - 20 ? ' - FALLING BEHIND' : ''}`;
    });
    yield* getIn(m, car, 'Pipsqueak', 'Tail the courier: take the Pipsqueak first');
    moving = true;
    ai.hold = false;
    m.unwatch(wait);
    m.unmark(mk);
    mk = m.mark(courier, 'Courier');
    const tail = `Tail the courier (stay ${TAIL_SPOT_DIST}-${TAIL_LOST_DIST} m back)`;
    m.objective(tail);
    if (!resumed) {
      yield m.until(() => ai.arrived);
      sim.events.emit('message', { text: 'The courier is meeting someone. Keep your distance.', duration: 3 });
      yield* m.wait(5);
      m.checkpoint(1);
      ai.setDestination(spots.tailEnd.x, spots.tailEnd.z);
      ai.maxSpeed = COURIER_SPEED;
      m.objective(tail);
    }
    yield m.until(() => ai.arrived);
    m.unwatch(counter);
    m.counter = null;
    m.unmark(mk);
    m.complete();
    yield* m.say(VERA_PHONE, 'An SAPD sergeant buying from the Tiburones. That is worth more than money. Come by the hotel.');
  },
};

// --- 2. Room Service: hold the hotel against waves ----------------------------

/** A wave of Tiburones at free sidewalk spots 30-45 m from the hotel, out of the player's view when possible. */
function spawnWave(m: MissionCtx, n: number, wave: number): Character[] {
  const sim = m.sim;
  const hotel = chapter2Spots(sim.world).vera;
  const out: Character[] = [];
  for (let tries = 0; tries < n * 12 && out.length < n; tries++) {
    const pt = sim.world.walk.randomPointNear(sim.rng, hotel.x, hotel.z, 30, 45);
    const spot = pt && sim.world.findFreeSpot(pt.x, pt.z, 0.4, 4);
    if (!spot || sim.world.waterDepth(spot.x, spot.z) > -0.1) continue;
    const d = Math.hypot(spot.x - hotel.x, spot.z - hotel.z);
    if (d < 28 || d > 47 || (tries < n * 8 && sim.isVisible(spot.x, 1, spot.z))) continue;
    const weapon: WeaponId = wave > 0 && out.length % 2 === 1 ? 'smg' : 'pistol';
    const c = m.spawnCharacter('gang', spot.x, spot.z, 'guard', weapon);
    // They march on the entrance (guard mode walks to its post), and fight whoever stands in their way.
    c.brain!.homeX = hotel.x + ((out.length % 3) - 1) * 2;
    c.brain!.homeZ = hotel.z + (Math.floor(out.length / 3) - 0.5) * 2;
    c.heading = Math.atan2(hotel.x - spot.x, hotel.z - spot.z);
    out.push(c);
  }
  return out;
}

const roomService: MissionDef = {
  id: 'room_service',
  title: 'Room Service',
  giver: 'vera',
  reward: 8000,
  requires: ['big_score', 'shadow_play'],
  blurb: 'The Tiburones come for Hotel Salgado. Hold the entrance.',
  outro: { text: 'HOTEL SALGADO STANDS', sub: 'The Tiburones will think twice', duration: 4 },
  *run(m) {
    const sim = m.sim;
    const hotel = chapter2Spots(sim.world).vera;
    clearLeftovers(m);
    yield* m.meet([
      [VERA, 'The sergeant told the Tiburones who was watching. Now they are coming here. To my hotel.'],
      [VERA, 'Take this and hold the door. Nobody walks into Hotel Salgado without a reservation.'],
    ], { gift: 'gun' });
    m.givePlayer('smg', 300);
    sim.player.armor = 100;
    // She has gone in, and comes back out when it is over.
    sim.missions.people.setIndoors('vera', true);
    let attackers: Character[] = [];
    const up = (c: Character) => !c.removed && c.alive;
    let held = 0;
    m.failIf((dt) => {
      const inside = attackers.some((c) => up(c) && Math.hypot(c.pos.x - hotel.x, c.pos.z - hotel.z) < HOTEL_RADIUS);
      held = inside ? held + dt : Math.max(0, held - dt * 0.5);
      return held >= HOTEL_FALLS;
    }, 'The Tiburones took the hotel.');
    // Near the hotel they go for the player; with him gone, back to the entrance.
    const tactics = m.watch(() => {
      const p = sim.player;
      const pp = sim.playerPos();
      const near = p.alive && Math.hypot(pp.x - hotel.x, pp.z - hotel.z) < 35;
      for (const c of attackers) {
        const b = c.brain;
        if (!up(c) || !b) continue;
        if (near && b.mode === 'guard' && Math.hypot(c.pos.x - pp.x, c.pos.z - pp.z) < 30) sim.peds.fight(c, p);
        else if (!near && b.mode === 'fight') {
          b.mode = 'guard';
          b.target = null;
          c.aiming = false;
        }
      }
    });
    for (let w = m.resume; w < WAVES.length; w++) {
      attackers = spawnWave(m, WAVES[w]!, w);
      const marks = attackers.map((c) => m.markEnemy(c, 'Tiburones'));
      const label = `Defend the hotel entrance (wave ${w + 1}/${WAVES.length})`;
      m.objective(label);
      const counter = m.watch(() => {
        const left = attackers.filter(up).length;
        attackers.forEach((c, i) => {
          if (!up(c)) m.unmark(marks[i]!);
        });
        m.counter = `WAVE ${w + 1}/${WAVES.length} - ${left} LEFT${held > 0 ? ` - ENTRANCE ${Math.round((held / HOTEL_FALLS) * 100)}%` : ''}`;
      });
      yield m.until(() => !attackers.some(up));
      m.unwatch(counter);
      if (w + 1 < WAVES.length) {
        m.checkpoint(w + 1);
        m.counter = `WAVE ${w + 2}/${WAVES.length} INCOMING`;
        sim.events.emit('message', { text: 'Wave cleared. More are coming.', duration: 3 });
        yield* m.wait(4);
      }
    }
    m.unwatch(tactics);
    m.counter = null;
    m.complete();
    sim.missions.people.setIndoors('vera', false);
    yield* m.inPerson([[VERA, 'Not one of them got through the door. I like you, Kai. I have a buyer who will like you too.']], { gift: 'cash' });
  },
};

// --- 3. Showroom Condition: steal a specific car, deliver it undamaged -------

/** The yellow of the Nightjar the collector wants. */
const SHOWROOM_YELLOW = 0xf1c40f;

const OWNER = 'The Owner';

/** The owner of the Nightjar, who sleeps in it: aboard when it is stolen, and from then on the harshest judge of how it is driven. */
function nightjarOwner(m: MissionCtx, car: Vehicle, curb: { x: number; z: number }): Character {
  const { sim } = m;
  const c = rider(m, car, 'owner', { skin: 0xe8b894, shirt: 0x31456b, pants: 0x2b2b30, hair: 0x9a958c, hat: 0, height: 0.97, build: 1.05 });
  let out = 0;
  m.watch((dt) => (out = sim.player.vehicle === car ? 0 : out + dt));
  critic(m, car, c, {
    first: m.resume >= 1
      ? [[OWNER, 'You again. Fine. Mind the door, it closes with two fingers.']]
      : [
          [OWNER, 'Mm? Who are you? Why is my car moving? Why am I in it?'],
          [OWNER, 'Yes, I sleep in it. Some men have a dog.'],
          [OWNER, 'You are stealing her. I see. Then you will do it properly. Both hands.'],
        ],
    knock: [
      [OWNER, 'I felt that in my teeth.'],
      [OWNER, 'Do you know how long one waits for this yellow? Eleven months!'],
      [OWNER, 'Somewhere, a mechanic just sat down and wept.'],
      [OWNER, 'It was standing still! You had all the time in the world!'],
      [OWNER, 'I had a cousin who parked like that. We do not speak of him.'],
    ],
    crash: [
      [OWNER, 'That panel was perfect! I used to say good night to it!'],
      [OWNER, 'Stop. Stop helping. Just stop.'],
      [OWNER, 'I have seen cars come out of the sea in better shape.'],
    ],
    steady: [
      [OWNER, 'You braked early there. Smoothly, too. I say nothing.'],
      [OWNER, 'My own chauffeur is rougher than that. This is not praise. It is an insult to him.'],
      [OWNER, 'If I close my eyes, it is almost as if I were driving. Almost.'],
      [OWNER, 'Not one mark on her. I find that very annoying.'],
    ],
    when: [
      [() => car.condition < SHOWROOM_CONDITION, [OWNER, 'Well, that is not showroom condition any more. That is a used car.']],
      [() => out > 1.5, [OWNER, 'You cannot leave her here! There are pigeons!']],
      [() => sim.wanted.level > 0 && sim.player.vehicle === car, [OWNER, 'The police! At last! No, wait, drive on. They will scratch her.']],
      [() => car.speed > 40, [OWNER, 'She likes that. Do not tell anyone I said so.']],
      [near(sim, curb, 130), [OWNER, 'The Salgado? Vera is behind this? She could have asked. I would have said no.']],
    ],
  });
  return c;
}

const showroom: MissionDef = {
  id: 'showroom',
  title: 'Showroom Condition',
  giver: 'vera',
  reward: 9000,
  requires: ['big_score', 'room_service'],
  blurb: 'Steal a yellow Nightjar GT across town and bring it in without a scratch.',
  retryAt(world, resume) {
    return resume >= 1 ? chapter2Spots(world).stealResume : undefined;
  },
  outro: { text: 'SOLD', sub: 'One yellow Nightjar GT, one happy collector', duration: 4 },
  *run(m) {
    const sim = m.sim;
    const spots = chapter2Spots(sim.world);
    clearLeftovers(m);
    yield* m.meet([
      [VERA, `A collector wants a yellow Nightjar GT. One is parked in ${sim.world.zoneName(spots.stealCar.x, spots.stealCar.z)}, with two Tiburones minding it.`],
      [VERA, `He pays for showroom condition. Below ${Math.round(SHOWROOM_CONDITION * 100)} percent, he pays half. Drive like it is your mother's.`],
    ]);
    const car = m.spawnVehicle('sports', spots.stealCar.x, spots.stealCar.z, spots.stealCar.heading, SHOWROOM_YELLOW);
    if (m.resume < 1) for (const g of spots.stealGuards) m.spawnCharacter('gang', g.x, g.z, 'guard', 'pistol');
    const wreck = m.failIf(() => car.destroyed || car.removed || car.inWater, 'The Nightjar was destroyed.');
    let stolen = m.resume >= 1;
    const owner = nightjarOwner(m, car, spots.curb);
    let took = Infinity;
    const began = sim.time;
    onTheWay(m, {
      when: [
        // On the drive there.
        [() => !stolen && !!sim.player.vehicle && sim.time - began > 18, [VERA_PHONE, 'They made eleven of them in that yellow. Ten live in locked garages. This one, he drives to the bakery.']],
        [() => !stolen && !!sim.player.vehicle && sim.time - began > 42, [VERA_PHONE, 'I am told the owner never lets that car out of his sight. Find a moment when he does.']],
        [() => !stolen && !!sim.player.vehicle && sim.time - began > 68, [VERA_PHONE, 'Two Tiburones are minding it. I doubt they have looked inside. They never look inside anything.']],
        // And back.
        [() => sim.time - took > 30, [VERA_PHONE, 'Kai, there is a man shouting behind you. Tell me that is the radio.']],
        [() => sim.time - took > 55, [VERA_PHONE, 'The owner was in it? Then bring him along. The collector asked for the original interior.']],
      ],
      chat: [[VERA_PHONE, 'The collector rang again. He is choosing which wall to park it in front of.']],
    });
    const condition = m.watch(() => {
      m.counter = sim.player.vehicle === car ? `NIGHTJAR CONDITION ${Math.round(car.condition * 100)}%` : null;
    });
    for (;;) {
      if (sim.player.vehicle !== car) {
        const mk = m.mark(car, 'Yellow Nightjar GT', stolen ? 0x3dd9ff : 0xff3b3b);
        m.objective(stolen ? 'Get back in the Nightjar' : 'Steal the yellow Nightjar GT');
        yield m.until(() => sim.player.vehicle === car);
        m.unmark(mk);
      }
      if (!stolen) {
        stolen = true;
        took = sim.time;
        m.checkpoint(1);
      }
      const delivered = yield* deliverClean(
        m,
        `Deliver the yellow Nightjar GT to Hotel Salgado (below ${Math.round(SHOWROOM_CONDITION * 100)}% the buyer pays half)`,
        spots.curb.x,
        spots.curb.z,
        { radius: 5, label: 'Hotel Salgado', vehicle: car, maxSpeed: 6, abortIf: () => sim.player.vehicle !== car },
      );
      if (delivered) break;
    }
    const delivered = car.condition;
    if (delivered < SHOWROOM_CONDITION) m.reward = Math.round(m.def.reward / 2);
    m.unwatch(condition);
    m.counter = null;
    m.complete();
    m.clearFail(wreck);
    // The collector's driver takes the car: the player steps out at the hotel door.
    secureCar(car);
    sim.controlLock = 1.2;
    sim.events.emit('fade', { duration: 1.2 });
    yield* m.wait(0.6);
    if (sim.player.vehicle) sim.playerCtl.ejectPlayer(true);
    letOut(sim, owner);
    const p = sim.player;
    p.pos.x = spots.vera.x;
    p.pos.z = spots.vera.z;
    p.pos.y = sim.world.groundHeight(p.pos.x, p.pos.z);
    p.heading = spots.vera.heading + Math.PI;
    owner.heading = Math.atan2(p.pos.x - owner.pos.x, p.pos.z - owner.pos.z);
    // (The screen is black: the scene is there when the light comes back.)
    yield* m.inPerson(
      [
        [VERA, 'Kai. There is a man in my car.'],
        delivered < SHOWROOM_CONDITION ? [OWNER, 'Look at her! Look what he did to her!'] : [OWNER, 'Her car, she says. He drove it beautifully, and I will deny I ever said that.'],
        [VERA, delivered < SHOWROOM_CONDITION ? 'He looked at the dents and paid half. Half, Kai.' : 'Not a scratch. The collector cried a little. Here is your money.'],
      ],
      { car, gift: 'cash', guest: { c: owner, name: OWNER } },
    );
  },
};

// --- 4. Off the Road: intercept two cars on the Lomas Highway and ram them off it ---

/** A target is off the road: wrecked, flipped or sunk, battered down to RAM_DISABLED, or its driver gone. */
export function rammedOff(v: Vehicle, driver: Character): boolean {
  return v.removed || !v.drivable || v.condition <= RAM_DISABLED || !driver.alive || driver.vehicle !== v;
}

/** The Lomas Highway's name on its lanes (and the Magnolia Causeway's, its way into the city). */
const HIGHWAY = 'Lomas Highway';

/**
 * Where a Tiburones car comes down the Lomas Highway at the player: on a highway lane heading his way, RAM_SPAWN_NEAR
 * to RAM_SPAWN_FAR m off, ahead of him when he is on the move and out of his sight (Sim.isVisible looks 320 m), the
 * spot nearest RAM_SPAWN_AT. Scanned every 10 m along every lane, in order: nothing is drawn. Null when none will do.
 */
function highwaySpot(m: MissionCtx): { lane: Lane; s: number } | null {
  const sim = m.sim;
  const pp = sim.playerPos();
  const v = sim.player.vehicle;
  const moving = !!v && v.speed > 5;
  let best: { lane: Lane; s: number } | null = null;
  let bd = Infinity;
  for (const ahead of moving ? [true, false] : [false]) {
    for (const lane of sim.roads.lanes) {
      if (lane.line.name !== HIGHWAY || lane.line.index >= 0) continue;
      for (let s = 8; s < lane.length - 8; s += 10) {
        const x = lane.sx + lane.dx * s;
        const z = lane.sz + lane.dz * s;
        const d = Math.hypot(x - pp.x, z - pp.z);
        if (d < RAM_SPAWN_NEAR || d > RAM_SPAWN_FAR || Math.abs(d - RAM_SPAWN_AT) >= bd) continue;
        // Coming his way, and with him on the move in front of him.
        if ((pp.x - x) * lane.dx + (pp.z - z) * lane.dz < 0) continue;
        if (ahead && v && ((x - pp.x) * v.vel.x + (z - pp.z) * v.vel.z) / (d * v.speed) < 0.5) continue;
        if (sim.isVisible(x, 1, z) || !sim.traffic.isClear(x, z, 9)) continue;
        best = { lane, s };
        bd = Math.abs(d - RAM_SPAWN_AT);
      }
    }
    if (best) return best;
  }
  return null;
}

/** On the Lomas Highway outside Dry Creek (its town's streets are no place to meet a car head on), in a vehicle. */
function onOpenHighway(m: MissionCtx): boolean {
  const sim = m.sim;
  const v = sim.player.vehicle;
  if (!v) return false;
  const near = sim.roads.nearestLane(v.pos.x, v.pos.z);
  const town = sim.world.layout.country.plots.find((p) => p.id === 'drycreek')!.rect;
  return near.dist < 10 && near.lane.line.name === HIGHWAY && !rectContains(town, v.pos.x, v.pos.z);
}

const SERGEANT = 'The Sergeant';

/**
 * Off the Road's turn: the sergeant himself is in the back of the second car, come for his money. Notes fly out of it at
 * every blow; once it is off the road he is out of it with his hands up while the rest blows across the highway.
 */
function sergeantAboard(m: MissionCtx, car: Vehicle): Character {
  const c = rider(m, car, 'sergeant', { skin: 0xd9a878, shirt: 0x24303f, pants: 0x1d2733, hair: 0x3a2f28, hat: 0, height: 1.02, build: 1.12 }, 2);
  let whole = car.condition;
  m.watch(() => {
    if (car.condition < whole - 0.02 && !car.inWater) m.sim.events.emit('cash', { x: car.pos.x, y: car.pos.y + 1.2, z: car.pos.z, notes: 9 });
    whole = car.condition;
  });
  return c;
}

/** He gets out and gives up. Nothing hangs on it: the job is done, and he comes to no harm whatever the player does to him. */
function* sergeantGivesUp(m: MissionCtx, car: Vehicle, c: Character): Script {
  const { sim } = m;
  const here = () => sim.distToPlayer(c.pos.x, c.pos.z) < 60 && !sim.playerDown;
  if (car.removed || car.inWater || c.removed) return;
  let rolling = 0;
  yield m.until((dt) => (rolling += dt) > 3 || car.speed < 2.5);
  letOut(sim, c);
  c.surrendered = true;
  let blow = 0;
  let blown = 0;
  m.watch((dt) => {
    if (c.vehicle || c.state !== 'normal') return;
    const b = c.brain!;
    b.mode = 'cower';
    b.modeTimer = 9;
    b.threat = sim.player;
    c.moveSpeed = 0;
    c.heading = Math.atan2(sim.player.pos.x - c.pos.x, sim.player.pos.z - c.pos.z);
    if ((blow -= dt) > 0 || blown >= 14 || car.removed) return;
    blow = 0.4;
    sim.events.emit('cash', { x: car.pos.x, y: car.pos.y + 1.1, z: car.pos.z, notes: blown++ < 2 ? 22 : 7 });
  });
  if (!here()) return;
  yield* m.say(SERGEANT, 'Do not shoot! I am a police officer! No. Wait. Forget I said that.');
  if (!here()) return;
  yield* m.say(VERA_PHONE, 'Kai, I know that voice. He came to fetch it himself? Oh, this is better than the money.');
  if (!here()) return;
  if (!m.struck.has(c)) {
    yield* m.say(SERGEANT, 'That is my pension! That is my pension, blowing into a field!');
    // He gets out to have a closer look at him?
    let idle = 0;
    yield m.until((dt) => m.struck.has(c) || (idle += dt) > 6 || !!sim.player.vehicle || sim.distToPlayer(c.pos.x, c.pos.z) > 25);
  }
  if (m.struck.has(c)) {
    yield* m.say(SERGEANT, 'You hit a man with his hands up! There are rules! I sell them!');
    yield* m.say(VERA_PHONE, 'Leave him in one piece, Kai. I need a hand that can still sign things.');
  }
}

const offTheRoad: MissionDef = {
  id: 'off_the_road',
  title: 'Off the Road',
  giver: 'vera',
  reward: 10000,
  requires: ['big_score', 'showroom'],
  blurb: "Intercept two Tiburones cars carrying the sergeant's money on the Lomas Highway and run them off the road.",
  // Out on the highway already: the player beside the Dustrunner past the Creek T.
  retryAt(world, resume) {
    return resume >= 1 ? chapter2Spots(world).highwayResume : undefined;
  },
  outro: { text: 'SPECIAL DELIVERY', sub: "The sergeant's money is Vera's now", duration: 4 },
  *run(m) {
    const sim = m.sim;
    const spots = chapter2Spots(sim.world);
    clearLeftovers(m);
    yield* m.meet([
      [VERA, 'The Tiburones pay the sergeant tonight. Two cars, one envelope of cash in each.'],
      [VERA, 'The Dustrunner outside is heavier than anything they drive. Push them off the road.'],
    ]);
    const meet = spots.highwayMeet;
    const truck = m.resume < 1 ? curbCar(m, 'pickup', 0x7d6608) : m.spawnVehicle('pickup', meet.x, meet.z, meet.heading, 0x7d6608);
    let second: Vehicle | null = null;
    let sergeant: Character | null = null;
    let oneDown = Infinity;
    const calls = onTheWay(m, {
      when: [
        [hunted(sim), [VERA_PHONE, 'The police, already? Shake them off or bring them along. The sergeant will be embarrassed either way.']],
        [() => sim.time - oneDown > 5, [VERA_PHONE, 'One. Now the second car. It is always the second car that matters, Kai.']],
        [() => !!second && second.ai?.policy === 'flee', [VERA_PHONE, 'My man says somebody is lying down in the back of that one. Do not lose it.']],
      ],
      chat: [
        [VERA_PHONE, 'That highway is as straight as a ruler. Nobody ever leaves it by accident. Until tonight.'],
        [VERA_PHONE, 'The sergeant never collects in person. He says it would be beneath him.'],
        [VERA_PHONE, "He stayed at my hotel once. He took the towels, the lamp, and a waiter's statement."],
        [VERA_PHONE, 'He asked for his whole share tonight. A man only does that when he has bought a ticket.'],
      ],
    });
    yield* getIn(m, truck, 'Dustrunner');
    if (m.resume < 1) {
      m.objective("Drive out to the Lomas Highway: the Tiburones' cars come in across Las Lomas County");
      yield* m.goTo(meet.x, meet.z, { radius: 25, label: 'Lomas Highway', vehicle: 'any' });
      m.checkpoint(1);
    }
    for (let i = Math.max(0, m.resume - 1); i < RAM_TARGETS; i++) {
      if (!onOpenHighway(m)) {
        // Pulled up beside the road, or the first chase ended in Dry Creek or off it: the car comes down the open highway.
        m.objective(i === 0 ? 'Get on the Lomas Highway: the first car is coming' : 'Get back out on the Lomas Highway: the second car is coming');
        const mk = m.mark(meet, 'Lomas Highway', 0xffd23d, 25);
        yield m.until(() => onOpenHighway(m));
        m.unmark(mk);
      }
      const spot = highwaySpot(m) ?? m.laneSpotNear(110, 170);
      // Into the city over the Southgate Bridge, the way the sergeant's money goes.
      const target = spot ? m.spawnDriver('sedan', spot.lane, spot.s, 'gang', 'route', { x: COUNTY_EAST + 230, z: COUNTY_JUNCTIONS.creek[1] }) : null;
      if (!target) {
        // Nowhere clear to put one (never so far): the mission cannot go on.
        m.failIf(() => true, 'The Tiburones changed their plans.');
        yield m.until(() => false);
        return;
      }
      target.color = TIBURONES;
      const driver = target.driver!;
      // "He has seen you! Do not let him get away."
      driver.man = true;
      if (i === RAM_TARGETS - 1) {
        second = target;
        sergeant = sergeantAboard(m, target);
      }
      const mk = m.mark(target, 'Tiburones car');
      m.objective(i === 0 ? `Intercept the Tiburones car coming down the highway and ram it off the road (${i + 1}/${RAM_TARGETS})` : `Ram the Tiburones car off the road (${i + 1}/${RAM_TARGETS})`);
      const dist = () => {
        const p = sim.playerPos();
        return Math.hypot(p.x - target.pos.x, p.z - target.pos.z);
      };
      let far = 0;
      let fleeing = false;
      // Gone once it has seen him and run, or driven on past where it started from him without ever meeting him.
      const reach = () => (fleeing ? RAM_ESCAPE_DIST : RAM_SPAWN_FAR + 60);
      const escape = m.failIf((dt) => {
        far = dist() > reach() ? far + dt : 0;
        return far > RAM_ESCAPE_GRACE;
      }, 'The Tiburones car escaped.');
      const chase = m.watch(() => {
        const d = dist();
        m.counter = `TARGET ${Math.round(target.condition * 100)}% - ${Math.round(d)} m${d > reach() - (fleeing ? 80 : 30) ? ' - GETTING AWAY' : ''}`;
        if (!fleeing && d < RAM_SEEN && target.ai) {
          fleeing = true;
          target.ai.setPolicy('flee');
          target.ai.target = sim.player;
          sim.events.emit('message', { text: 'He has seen you! Do not let him get away.', duration: 3 });
        }
      });
      yield m.until(() => rammedOff(target, driver));
      m.unwatch(chase);
      m.clearFail(escape);
      m.unmark(mk);
      m.counter = null;
      // Off the road, he stays put until the mission is over.
      m.watch(() => {
        if (target.ai && !target.removed) target.ai.hold = true;
      });
      if (i + 1 < RAM_TARGETS) {
        sim.events.emit('message', { text: 'One down. The second car is coming down the highway.', duration: 3 });
        m.checkpoint(i + 2);
        oneDown = sim.time;
      }
    }
    m.unwatch(calls);
    m.complete();
    if (second && sergeant) yield* sergeantGivesUp(m, second, sergeant);
    yield* m.say(VERA_PHONE, 'Both envelopes, and the sergeant has nothing to pay his debts with. Beautiful work.');
  },
};

// --- 5. Rush Hour: a timed run of pickups ---------------------------------------

const rushHour: MissionDef = {
  id: 'rush_hour',
  title: 'Rush Hour',
  giver: 'vera',
  reward: 12000,
  requires: ['big_score', 'off_the_road'],
  blurb: 'Collect three envelopes across town and bring them back before the clock runs out.',
  outro: { text: 'BANKED', sub: 'Every envelope home before the banks closed', duration: 4 },
  *run(m) {
    const sim = m.sim;
    const spots = chapter2Spots(sim.world);
    clearLeftovers(m);
    yield* m.intro([
      [VERA, 'Three of my runners hold envelopes for me across town. The banks close soon, and the envelopes must be here first.'],
      [VERA, 'Take the Thunderhoof. Do not stop to admire the view.'],
    ]);
    const car = curbCar(m, 'muscle', 0x1a5276);
    yield* getIn(m, car, 'Thunderhoof');
    const stops = [...spots.pickupStops, spots.curb];
    const total = stops.length;
    const first = m.resume >= 1 ? 2 : 0;
    m.setTimer('RUSH HOUR', rushTime(sim, sim.playerPos(), stops.slice(first)), 'Out of time: the banks closed.');
    for (let i = first; i < total; i++) {
      const s = stops[i]!;
      const last = i === total - 1;
      m.objective(last ? `Bring the envelopes back to Vera (stop ${i + 1}/${total})` : `Collect the envelope (stop ${i + 1}/${total})`);
      yield* m.goTo(s.x, s.z, { radius: 5, label: last ? 'Hotel Salgado' : `Stop ${i + 1}`, vehicle: 'any', maxSpeed: 9 });
      if (!last) sim.events.emit('message', { text: `Envelope ${i + 1}/${total - 1} collected`, duration: 2 });
      if (i === 1) m.checkpoint(1);
    }
    m.clearTimer();
    m.complete();
    yield* m.say(VERA, 'With time to spare. Now, Kai, the real job. The sergeant keeps his ledger in the SAPD impound.');
  },
};

// --- 6. Last Call: the finale, a getaway pinned at 3 stars out to Las Lomas Valley ---

/**
 * Last Call: Vera's getaway car, a Thunderhoof (it takes a ram at 0.95 of the damage a car of its health does, the
 * Nightjar GT at 1.3: the getaway bot came through the pinned drive in 11 runs of 16 in the one, 10 in the other).
 */
const GETAWAY: VehicleKind = 'muscle';
/** Last Call: a helicopter farther than this (m) from the player as he comes through the pass is replaced by one over the valley. */
const HELI_LEFT_BEHIND = 400;
/**
 * Last Call: the sheriff's roadblock goes up on a spot in Coyote Pass once the player is this close (m) to it, out of
 * his sight (320 m off, see Sim.isVisible): farther off than ROADBLOCK_REMOVE_FAR it would be taken down again at once.
 */
const PASS_BLOCK_NEAR = ROADBLOCK_REMOVE_FAR - 20;
/** The stretch of the Pass Road's way in (m along it from the Coyote T) the roadblock stands on: inside the cut. */
const PASS_BLOCK_FROM = 90;
const PASS_BLOCK_TO = 200;

/**
 * The break-out's beats on the way to the pass: the sheriff's deputies joining once he is over the causeway (the
 * county's units are theirs, see PoliceSystem.placeUnit), and their roadblock across the Pass Road inside the cut,
 * placed out of his sight as he comes down the highway's west leg: two cruisers and a strip, with the cut's flat floor
 * either side of the road to go round them on.
 */
function passBeats(m: MissionCtx): (dt: number) => void {
  const sim = m.sim;
  const [tx] = COUNTY_JUNCTIONS.coyote;
  const lane = sim.roads.nearestLane(tx - PASS_BLOCK_FROM, PASS_Z, -Math.PI / 2).lane;
  const spots: Array<{ lane: Lane; s: number; ahead: number }> = [];
  for (let s = PASS_BLOCK_FROM; s <= PASS_BLOCK_TO; s += 10) spots.push({ lane, s, ahead: s });
  let county = false;
  let block: Roadblock | null = null;
  let told = false;
  let wait = 0;
  return (dt) => {
    const pp = sim.playerPos();
    if (!county && pp.x < COUNTY_EAST) {
      county = true;
      sim.events.emit('message', { text: "The Las Lomas County Sheriff's deputies are joining the chase.", duration: 4 });
    }
    wait -= dt;
    // Once: again only if it was taken down behind him as he drove off some other way.
    if ((block && block.removedAt < 0) || wait > 0 || sim.wanted.level < ROADBLOCK_LEVEL || pp.x < tx - 10) return;
    wait = 0.25;
    const near = spots.filter((s) => Math.hypot(s.lane.sx + s.lane.dx * s.s - pp.x, s.lane.sz + s.lane.dz * s.s - pp.z) < PASS_BLOCK_NEAR);
    if (near.length === 0) return;
    block = sim.roadblocks.place(sim.wanted.level, near);
    if (!block) return;
    for (const v of block.cars) if (v.kind === 'police') v.color = SHERIFF_COLOR;
    if (told) return;
    told = true;
    sim.events.emit('message', { text: 'The sheriff has closed Coyote Pass! Run the roadblock, or go round it.', duration: 4 });
  };
}

/** Last Call's script. */
function* finale(m: MissionCtx): Script {
  const sim = m.sim;
  const spots = chapter2Spots(sim.world);
  clearLeftovers(m);
  yield* m.intro([
    [VERA, 'The sergeant keeps a ledger: every payment, every name. Mine too. It sits in an evidence box in the impound lot by SAPD Central.'],
    [VERA, 'The moment you touch it the whole station comes out. Take the rifle, grab the box, and lose them.'],
  ]);
  m.givePlayer('rifle', 180);
  sim.player.armor = 100;
  if (m.resume < 1) {
    const ev = spots.evidence;
    const box = m.spawnParcel(ev.x, ev.z);
    const car = m.spawnVehicle(GETAWAY, spots.getaway.x, spots.getaway.z, spots.getaway.heading, 0x1c1c1c);
    const mk = m.mark(ev, 'Evidence box', 0x3dd9ff, 1.5);
    const guide = guideOnFoot(m, ev, 'Steal the evidence box from the SAPD impound lot', 'Get out of the car and grab the evidence box');
    // The alarm goes as he walks into the lot: the stars come before the box does, and stay while he is there.
    let alarm = false;
    const alarmWatch = m.watch(() => {
      if (alarm || sim.distToPlayer(ev.x, ev.z) > 30) return;
      alarm = true;
      pinWanted(sim, LAST_CALL_STARS);
      sim.events.emit('message', { text: 'The impound alarm is ringing!', duration: 3 });
    });
    yield m.until(() => !box.active || box.removed);
    m.unwatch(guide);
    m.unwatch(alarmWatch);
    m.unmark(mk);
    if (!alarm) pinWanted(sim, LAST_CALL_STARS);
    yield* getIn(m, car, 'Thunderhoof', "Get to Vera's Thunderhoof outside the lot (or any car)");
    m.checkpoint(1);
  } else if (m.resume < 2) {
    // Back with the ledger and the alarm still ringing: a car at the hotel door.
    const car = curbCar(m, GETAWAY, 0x1c1c1c);
    pinWanted(sim, LAST_CALL_STARS);
    yield* getIn(m, car, 'Thunderhoof', 'Get in the Thunderhoof');
  } else {
    // Through the pass already: a car on the Pass Road in the valley, and the police on their way in behind him.
    const p = spots.passMouth;
    const car = m.spawnVehicle(GETAWAY, p.x, p.z, p.heading, 0x1c1c1c);
    sim.wanted.setLevel(LAST_CALL_STARS);
    yield* getIn(m, car, 'Thunderhoof', 'Get in the Thunderhoof');
  }
  if (m.resume < 2) {
    // The alarm holds the stars until he is in the valley, whichever way he gets there (the pass, or over the ridge).
    const mouth = spots.passMouth;
    const mk = m.mark(mouth, 'Coyote Pass', 0xffd23d, 6);
    m.objective(`Break out to Las Lomas Valley through Coyote Pass (the alarm keeps ${LAST_CALL_STARS} stars on you until then)`);
    sim.events.emit('message', { text: 'Head west over the Magnolia Causeway and out through Coyote Pass. Past the pass they cannot hold you.', duration: 5 });
    const beats = m.watch(passBeats(m));
    yield m.until(() => {
      const pp = sim.playerPos();
      return inValley(pp.x, pp.z);
    });
    m.unwatch(beats);
    m.unmark(mk);
    m.checkpoint(2);
    sim.wanted.floor = 0;
    // Seen going through: the time he spent out of their sight under the alarm does not count towards losing them.
    sim.wanted.setLevel(Math.max(sim.wanted.level, LAST_CALL_STARS));
    // The helicopter that chased him out of the city is left far behind by any fast car (it cruises at 30 m/s): it
    // goes, and the police send one up over the valley in its place (PoliceSystem, 150 m from where he is).
    const heli = sim.helis.some((h) => !h.destroyed && !h.removed);
    for (const h of sim.helis) if (!h.destroyed && !h.removed && sim.distToPlayer(h.pos.x, h.pos.z) > HELI_LEFT_BEHIND && !sim.isVisible(h.pos.x, h.pos.y, h.pos.z)) h.removed = true;
    sim.events.emit('message', { text: `Through the pass: the alarm cannot hold them now${heli ? ', but a helicopter is up over the valley' : ''}. The Pass Road is the only way in or out. Lose them.`, duration: 6 });
  }
  m.objective('Lose the cops in Las Lomas Valley');
  yield m.until(() => sim.wanted.level === 0);
  m.complete();
  // "You lost the cops." first.
  yield* m.wait(2);
  m.objective('The story ends here: San Azura is yours');
  sim.events.emit('message', { text: "Vera's people meet you on the road and take the box.", duration: 4 });
  yield* m.wait(2);
  yield* m.say(VERA_PHONE, 'The ledger is in my safe and the sergeant is on a plane. San Azura is ours, Kai.');
}

const lastCall: MissionDef = {
  id: 'last_call',
  title: 'Last Call',
  giver: 'vera',
  reward: 15000,
  requires: ['big_score', 'rush_hour'],
  blurb: "Steal the sergeant's ledger from the SAPD impound lot, break out through Coyote Pass and lose the police in Las Lomas Valley.",
  // From the pass, the player stands beside a car on the Pass Road in the valley; before it, at Vera's door.
  retryAt(world, resume) {
    return resume >= 2 ? chapter2Spots(world).passResume : undefined;
  },
  outro: { text: 'THE END', sub: 'San Azura answers to Vera Salgado, and to you', duration: 6 },
  *run(m) {
    // However it ends (passed, failed or abandoned: the runner returns the script), the police are their own again.
    m.sim.police.passOnly = true;
    try {
      yield* finale(m);
    } finally {
      m.sim.police.passOnly = false;
    }
  },
};

export const VERA_MISSIONS: MissionDef[] = [shadowPlay, roomService, showroom, offTheRoad, rushHour, lastCall];
