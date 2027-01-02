// Dead Weight: out to the ship at night. Past a patrol with a lamp, up the ladder of the SALT FINCH and along her deck behind
// the backs of her watch, to a van Kai has met before. Under its seat is a slip of paper with a number on it. Then the ship
// wakes up, and the quickest way off a deck is over the rail.

import { WATER_Y } from '../../world/constants';
import type { Character, Vehicle } from '../entities';
import type { Sim } from '../sim';
import { aims, atHour, behindBlack, bonus, foes, rouse, scales, standHim, sturdy, warden, WHITE } from './cedar';
import { cedarSpots } from './cedarSpots';
import { keepWatch } from './eyes';
import { clearLeftovers } from './helpers';
import { onTheWay } from './onTheWay';
import { harbourPatrol } from './patrol';
import { contactLook } from './people';
import { clearPlaced, putSomebody } from './placed';
import type { MissionCtx, MissionDef, Script } from './runner';
import { CEDAR_LANDING } from '../../world/country/harbour';

const WHITLOCK = 'Ansel Whitlock';
const WHITLOCK_PHONE = 'Ansel Whitlock (phone)';
const FINCH = 'Isolde Finch';
const PATROL = 'Harbour patrol';
const WATCH = 'Deckhand';

/** On her deck; and with the slip in his pocket. */
const ABOARD = 1;
const SLIP = 2;

/** So near (m) the foot of the ladder a boat can lie. */
const ALONGSIDE = 9;
/** How long (s) he looks under the seat. */
const LOOKS = 2.2;
/** On deck, over the water (m). */
const ON_DECK = 3;
/** The boats that come after him: no faster than this (m/s), and they shoot from so near (m). */
const THEIRS = 27;
const SHOOTS = 34;

const onDeck = (sim: Sim) => !sim.player.vehicle && sim.player.state === 'normal' && sim.player.pos.y > ON_DECK && sim.world.waterDepth(sim.player.pos.x, sim.player.pos.z) < 0;
const afloat = (sim: Sim) => sim.player.vehicle?.spec.class === 'boat';

/** From the pier to the foot of the ladder. */
function* over(m: MissionCtx): Script {
  const { sim } = m;
  const { ship } = cedarSpots(sim.world);
  const dock = { x: CEDAR_LANDING.x, z: CEDAR_LANDING.z };
  const patrol = harbourPatrol(m, ship.course, 0.55, dock);
  const boat = m.spawnVehicle('dinghy', dock.x - 2.9, dock.z + 9, Math.PI);
  const mk = m.mark(boat, 'Puffin: slow and quiet', 0x3dd9ff, 0);
  const foot = m.mark(ship.ladder, 'The ladder of the Salt Finch', 0xffd23d, 6);
  let hailed = 0;
  const say = aims(m, () =>
    !afloat(sim) ? 'Take a boat from Cedar Pier'
      : patrol.sees !== null ? 'Get out of their light: put the ship or the rock between you'
        : patrol.hears ? 'They hear your engine: stay out of the light'
          : 'Cross to the Salt Finch. The ladder is on her far side');
  const w = m.watch(() => {
    if (afloat(sim)) m.unmark(mk);
    m.counter = !afloat(sim) ? null : patrol.sees !== null ? `PATROL SEES YOU ${Math.ceil(patrol.sees)} s` : `PATROL ${Math.round(sim.distToPlayer(patrol.boat.pos.x, patrol.boat.pos.z) / 10) * 10} m`;
    if (patrol.noticed > hailed) {
      hailed = patrol.noticed;
      m.call(...HAIL);
    }
  });
  m.failIf(() => patrol.reported, 'The patrol has told the ship that you are coming.');
  const calls = onTheWay(m, {
    when: [
      [() => afloat(sim), [WHITLOCK_PHONE, 'Keep to the south of the lighthouse. The patrol goes round the ship, clockwise. I have asked them why. They said orders.']],
      [() => patrol.slipped > 0, [WHITLOCK_PHONE, 'They have gone back to their round. I am breathing again. In, and out. Oh, now I am doing it.']],
      [() => sim.distToPlayer(ship.ladder.x, ship.ladder.z) < 190, [WHITLOCK_PHONE, 'That is her. Eleven thousand tonnes, and she pays harbour dues as a yacht. I have written letters.']],
    ],
  });
  const there = () => sim.distToPlayer(ship.ladder.x, ship.ladder.z) < ALONGSIDE && (afloat(sim) ? sim.player.vehicle!.speed < 3.5 : sim.player.state === 'swimming');
  let up = false;
  const ladder = m.watch(() => {
    m.offer = there() ? { label: 'Press E to climb the ladder', x: sim.player.pos.x, z: sim.player.pos.z, r: 3, accept: () => (up = true) } : null;
  });
  yield m.until(() => up);
  m.offer = null;
  say();
  m.objective('');
  for (const id of [w, calls, ladder]) m.unwatch(id);
  m.counter = null;
  m.unmark(foot);
  m.unmark(mk);
  const own = sim.player.vehicle;
  yield* behindBlack(m, () => {
    standHim(sim, ship.head);
    if (own) own.vel.x = own.vel.z = 0;
    // The patrol stays on its round, and has nothing more to do with him.
    patrol.reported = false;
  }, 1.6);
  if (patrol.noticed === 0) bonus(m, 'the patrol never saw you', 1000);
  m.lamp = null;
  sim.removeCharacter(patrol.boat.driver!);
  sim.removeVehicle(patrol.boat);
}
const HAIL = [PATROL, 'You there, in the small boat! Stop your engine!'] as const;

/** Along the deck, and what is in the van. */
function* theDeck(m: MissionCtx, crew: Character[], van: Vehicle): Generator<(dt: number) => boolean, boolean, undefined> {
  const { sim } = m;
  const { ship } = cedarSpots(sim.world);
  const eyes = keepWatch(m, crew.map((c, i) => ({ c, round: ship.rounds[i]! })), { reach: 24, takes: 1, label: 'THE WATCH NOTICES YOU' });
  const over = m.failIf(() => !onDeck(sim) && sim.player.pos.y < 1, 'You went overboard without the slip.');
  const mk = m.mark(van, 'The van', 0xffd23d, 0);
  let up: (() => void) | null = null;
  const alarm = m.watch(() => {
    if (!eyes.seen || up) return;
    eyes.stop();
    rouse(m, crew);
    up = foes(m, crew);
  });
  const say = aims(m, () => (eyes.seen ? 'They have seen you: get to the van on the foredeck' : 'Go forward to the van, along either side of the containers. Stay behind the watch'));
  const calls = onTheWay(m, {
    when: [
      [() => m.time > 2, [WHITLOCK_PHONE, 'You are on. She has a walk down each side and a watch on each walk. When one turns his back, Mr Navarro, use it.']],
      [() => eyes.notice > 0.45 && !eyes.seen, [WATCH, 'Hello? Is that the cook?']],
      [() => eyes.seen, [WATCH, 'That is not the cook! Somebody on deck!']],
      [() => !eyes.seen && sim.distToPlayer(van.pos.x, van.pos.z) < 30, [WHITLOCK_PHONE, 'Forward of the boxes there is a clear space. What stands in it?']],
    ],
  });
  let looked = false;
  const seat = m.watch(() => {
    m.offer = sim.distToPlayer(ship.slip.x, ship.slip.z) < 3.4 && !sim.player.vehicle ? { label: 'Press E to look under the seat', ...ship.slip, r: 3.4, accept: () => (looked = true) } : null;
  });
  yield m.until(() => looked);
  m.offer = null;
  sim.controlLock = Math.max(sim.controlLock, LOOKS);
  const p = sim.player;
  p.heading = Math.atan2(van.pos.x - p.pos.x, van.pos.z - p.pos.z);
  p.act = 'help';
  yield* m.wait(LOOKS);
  p.act = 'none';
  for (const id of [alarm, calls, seat]) m.unwatch(id);
  m.clearFail(over);
  m.unmark(mk);
  say();
  const unseen = !eyes.seen;
  eyes.stop();
  (up as (() => void) | null)?.();
  return unseen;
}

/** Over the rail and into the boat below, and to the lighthouse with two others behind. */
function* away(m: MissionCtx, crew: Character[]): Script {
  const { sim } = m;
  const { ship, lighthouse } = cedarSpots(sim.world);
  rouse(m, crew);
  const clear = foes(m, crew);
  const more = ship.house.map((at) => warden(m, at.x, at.z, at.heading, 'smg'));
  const clear2 = foes(m, more);
  rouse(m, more);
  const boat = m.spawnVehicle('speedboat', ship.below.x, ship.below.z, ship.below.heading);
  const rail = m.mark(ship.rail, 'Over the rail', 0xffd23d, 2.5);
  const mk = m.mark(boat, 'Muskie', 0x3dd9ff, 0);
  m.call(...JUMP);
  const say = aims(m, () => (afloat(sim) ? 'Get to the lighthouse on Pilot Rock' : onDeck(sim) ? 'Jump over the rail, into the water' : 'Swim to the speedboat'));
  yield m.until(() => afloat(sim) || (!onDeck(sim) && sim.player.pos.y < 2));
  m.unmark(rail);
  yield m.until(() => afloat(sim));
  m.unmark(mk);
  clear();
  clear2();
  const boats = [0, 1].map((i) => {
    const at = ship.course[i ? 6 : 1]!;
    return chaser(m, at[0], at[1], i);
  });
  const calls = onTheWay(m, {
    when: [
      [() => m.time > 1, [FINCH, 'This is the captain\'s microphone, Mr Navarro, and this is Isolde. That slip is mine. So was the van. So, in a way, were the six years.']],
      [() => boats.some(({ v }) => near(sim, v, 60)), [WHITLOCK_PHONE, 'Two boats behind you. I am by the landing with a lantern. It is a very small lantern.']],
    ],
  });
  const close = () => boats.some(({ v }) => near(sim, v, 36) && v.drivable && !!v.driver?.alive);
  const aim = m.watch(() => {
    m.counter = close() ? 'LOSE THEM' : null;
  });
  yield* m.goTo(lighthouse.x, lighthouse.z, { radius: 16, label: 'Pilot Rock', maxSpeed: 9 });
  say();
  for (const id of [aim, calls]) m.unwatch(id);
  for (const b of boats) b.stop();
  m.counter = null;
}
const JUMP = [WHITLOCK_PHONE, 'I can hear that from here. Do not go back to the ladder. There is a speedboat under the rail, on the side towards the town. I borrowed it from the customs. Jump.'] as const;

const near = (sim: Sim, v: Vehicle, r: number) => !v.removed && sim.distToPlayer(v.pos.x, v.pos.z) < r;

/** A boat of hers, after the player's: it keeps off the land, and somebody in it shoots. */
function chaser(m: MissionCtx, x: number, z: number, side: number): { v: Vehicle; stop(): void } {
  const { sim } = m;
  const { lighthouse } = cedarSpots(sim.world);
  const p0 = sim.playerPos();
  const v = m.spawnVehicle('speedboat', x, z, Math.atan2(p0.x - x, p0.z - z), WHITE);
  v.pos.y = WATER_Y;
  const driver = m.addDriver(v, 'gang', 'traffic');
  v.ai = null;
  const gun = m.spawnCharacter('gang', x, z, 'stand', 'smg');
  sim.seat(gun, v, 1);
  const mk = m.markEnemy(v, "Finch's boat");
  const id = m.watch(() => {
    const c = v.controls;
    if (v.removed || !v.drivable || !driver.alive || v.driver !== driver) {
      m.unmark(mk);
      return;
    }
    const p = sim.playerPos();
    const d = Math.hypot(p.x - v.pos.x, p.z - v.pos.z);
    // Abreast of him, one on each side; off the rocks, whatever he does.
    const h = sim.player.vehicle?.heading ?? 0;
    const k = (side ? 1 : -1) * 9;
    let [gx, gz] = [p.x + Math.cos(h) * k, p.z - Math.sin(h) * k];
    const ahead = { x: v.pos.x + Math.sin(v.heading) * 26, z: v.pos.z + Math.cos(v.heading) * 26 };
    const shoal = sim.world.waterDepth(ahead.x, ahead.z) < 1.2;
    if (shoal) {
      const clearOn = [1, -1].map((q) => sim.world.waterDepth(v.pos.x + Math.sin(v.heading + q * 0.8) * 26, v.pos.z + Math.cos(v.heading + q * 0.8) * 26));
      const turn = clearOn[0]! >= clearOn[1]! ? 1 : -1;
      [gx, gz] = [v.pos.x + Math.sin(v.heading + turn) * 20, v.pos.z + Math.cos(v.heading + turn) * 20];
    }
    const home = Math.hypot(v.pos.x - lighthouse.x, v.pos.z - lighthouse.z) < 46;
    const off = Math.atan2(gx - v.pos.x, gz - v.pos.z) - v.heading;
    const turn = Math.atan2(Math.sin(off), Math.cos(off));
    const pace = home ? 0 : shoal ? 9 : Math.min(THEIRS, d < 16 ? (sim.player.vehicle?.speed ?? 0) + 1 : THEIRS);
    c.steer = Math.max(-1, Math.min(1, -2 * turn));
    c.throttle = v.speed < pace ? 1 : 0;
    c.brake = v.speed > pace + 2 ? 0.5 : 0;
    c.handbrake = false;
    if (gun.alive && d < SHOOTS && d > 4 && !sim.playerDown && (sim.time * 0.4 + side * 0.5) % 1 < 0.35) {
      const from = sim.combat.muzzle(gun, true);
      if (sim.world.lineOfSight(from.x, from.y, from.z, p.x, p.y + 0.8, p.z)) sim.combat.npcFire(gun, sim.player, 0.1, true);
    }
  });
  return {
    v,
    stop() {
      m.unwatch(id);
      m.unmark(mk);
      v.controls.throttle = 0;
      v.controls.brake = 1;
    },
  };
}

export const deadWeight: MissionDef = {
  id: 'dead_weight',
  title: 'Dead Weight',
  giver: 'whitlock',
  reward: 14000,
  requires: ['counterweight'],
  needs: 'tower',
  blurb: 'Board the Salt Finch by night, find the van Kai went to prison for, and get the true slip off the ship.',
  retryAt: (world, resume) => (resume === ABOARD ? cedarSpots(world).ship.head : resume >= SLIP ? cedarSpots(world).ship.slip : undefined),
  *run(m) {
    const { sim } = m;
    const { ship, lighthouse } = cedarSpots(sim.world);
    clearLeftovers(m);
    clearPlaced(m);
    sturdy(m);
    yield* atHour(m, 21, 4, 22);
    if (!m.retrying) {
      if (scales(sim).down === 'with') yield* m.meet(WITH, { max: 26 });
      else yield* m.meet(WITHOUT, { max: 26 });
    }
    m.away.add('whitlock');
    if (m.resume < ABOARD) {
      yield* over(m);
      m.checkpoint(ABOARD);
    } else standHim(sim, m.resume >= SLIP ? ship.slip : ship.head);
    const crew = ship.rounds.map((round) => warden(m, round[0]![0], round[0]![1], 0));
    const van = m.spawnVehicle('van', ship.van.x, ship.van.z, ship.van.heading, 0x6d4c2f);
    van.controls.handbrake = true;
    if (m.resume < SLIP) {
      const unseen = yield* theDeck(m, crew, van);
      yield* m.say(WHITLOCK_PHONE, 'Three thousand one hundred. In my hand. Look at the plate, Kai. That is the van. That is yours.');
      if (unseen) bonus(m, 'not even the cook', 1500);
      m.checkpoint(SLIP);
    }
    yield* away(m, crew);
    m.complete();
    const { woman, look } = contactLook('whitlock');
    const at = { x: lighthouse.x - 2.4, z: lighthouse.z, heading: Math.PI / 2 };
    const who = putSomebody(m, 'whitlock', look, at, woman);
    yield* behindBlack(m, () => standHim(sim, { x: at.x + 1.6, z: at.z, heading: -Math.PI / 2 }));
    yield* m.inPerson(
      [
        [WHITLOCK, 'Three thousand one hundred kilos, and my initials. I had forgotten how neat I was.'],
        [WHITLOCK, 'They were guns, Kai. You did not know that. You thought it was televisions. You never told anybody, and nobody ever told you.'],
        [WHITLOCK, 'I shall put this with the others. Six years of true slips, somewhere she would never look. Go to bed. I have a clock to see to.'],
      ],
      { at: { who, ...at }, gift: 'note', giftLine: 0, fought: true, max: 26 },
    );
  },
};
const WITH = [
  [WHITLOCK, 'You came. I have been on time for everything since nineteen seventy-nine, and last night I lay awake hoping somebody else would be.'],
  [WHITLOCK, 'The Salt Finch, beyond the lighthouse. There is a small boat at the end of Cedar Pier. The ladder is on the side you cannot see from here.'],
  [WHITLOCK, 'Your van stands on the foredeck, I am told, like a stuffed bear. The slip is under the seat. I shall be on the rock with a lantern.'],
] as const;
const WITHOUT = [
  [WHITLOCK, 'You left me at the lodge, and it was fair. I had cocoa with two men who had orders to push me off something. They were very young.'],
  [WHITLOCK, 'The Salt Finch, beyond the lighthouse. There is a small boat at the end of Cedar Pier. The ladder is on the side you cannot see from here.'],
  [WHITLOCK, 'Your van stands on the foredeck. The slip is under the seat. Bring it to the rock, and you need never speak to me again.'],
] as const;
