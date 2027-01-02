// Light Goods: the first of Ansel Whitlock's missions. A woman in white walks out of the Capstan Hotel with a silver case
// and through the public market with it. She looks back wherever she stops, and a man who stands still is nobody. At the
// end of her walk the case changes hands, and its second owner has a scooter.

import { atHour, behindBlack, bonus, standHim } from './cedar';
import { cedarSpots } from './cedarSpots';
import type { Character, Vehicle } from '../entities';
import { clearLeftovers } from './helpers';
import { hunted, onTheWay, type Line } from './onTheWay';
import { inSight } from './eyes';
import { clearPlaced, putSomebody } from './placed';
import type { MissionCtx, MissionDef, Script } from './runner';
import { stopWalk, walkTo } from './walk';

const WHITLOCK = 'Ansel Whitlock';
const WHITLOCK_PHONE = 'Ansel Whitlock (phone)';
const COURIER = 'Courier';

/** With the case on the scooter: a retry starts beside one of his own. */
const HANDED = 1;

const STROLL = 1.75;
/** She stands this long (s) where she stops, and has her head round from LOOKS_AT on for LOOKS_FOR. */
const STOPS_FOR = 6.5;
const LOOKS_AT = 1.3;
const LOOKS_FOR = 3.6;
/** She makes somebody out this far off (m), if they move; standing still, only from CLOSE. */
const REACH = 32;
const CLOSE = 6;
const TAKES = 0.9;
/** Out of her sight and hers out of his for LOST_FOR (s), or this far off (m), and she is gone. */
const LOST_AT = 60;
const LOST_FOR = 7;
/** What she says on the telephone is heard this near (m). */
const EARSHOT = 17;

/** The rider: his pace (m/s), how near (m) and how long (s) beside him it takes to have the case, and when he is gone. */
const RIDES = 16.5;
/** For this long (s) he rides as he was told to, and that is faster. */
const FRESH = 22;
const FLEES = 21;
/** From this far (m) ahead on he looks round for the player, and goes no faster than this (m/s). */
const LOOKS_ROUND = 65;
const EASES = 11;
const ARM = 4.2;
const GRAB = 1.8;
const GONE_AT = 170;
const GONE_FOR = 5;

const OVERHEARD: readonly Line[] = [
  [COURIER, 'No. The ship stays where she is. Nobody weighs a ship.'],
  [COURIER, 'Of course it is heavy. Tell him to lift with his knees and breathe with his soul.'],
  [COURIER, 'Isolde wants the Saint-Azur order doubled. They had a bad year down there.'],
];

const COAT = { skin: 0xe6c2a0, shirt: 0xf3f2ee, pants: 0xe9e7e0, hair: 0x3a2618, hat: 0, height: 0.99, build: 0.95 } as const;

/** Her walk through the market with the case, and the player some way behind her. Ends with her at the kerb. */
function* theWalk(m: MissionCtx, courier: Character): Generator<(dt: number) => boolean, number, undefined> {
  const { sim } = m;
  const { walk } = cedarSpots(sim.world);
  const mk = m.mark(courier, 'Courier', 0xffd23d, 0);
  let leg = 1;
  let rest = 0;
  let looks = false;
  let back = 0;
  let notice = 0;
  let most = 0;
  let away = 0;
  let heard = 0;
  let quiet = 0;
  let there = false;
  const dist = () => sim.distToPlayer(courier.pos.x, courier.pos.z);
  const struck = m.failIf(() => !courier.alive || courier.removed || courier.state === 'knocked', 'You were to follow her, not to knock her down.');
  const spotted = m.failIf(() => notice >= 1, 'The courier saw you.');
  const gone = m.failIf((dt) => {
    const d = dist();
    const p = sim.playerPos();
    const lost = d > LOST_AT || (d > 26 && !sim.world.lineOfSight(p.x, p.y + 1.6, p.z, courier.pos.x, courier.pos.y + 1.3, courier.pos.z));
    away = lost ? away + dt : Math.max(0, away - dt * 2);
    return away > LOST_FOR;
  }, 'You lost the courier.');
  let still = 0;
  const w = m.watch((dt) => {
    const d = dist();
    const p = sim.player;
    still = p.speed < 0.4 && !p.vehicle ? still + dt : 0;
    if (rest > 0) {
      const t = STOPS_FOR - (rest -= dt);
      looks = t > LOOKS_AT && t < LOOKS_AT + LOOKS_FOR;
      // Round over her shoulder, and on.
      courier.heading += Math.atan2(Math.sin(back + (looks ? Math.PI : 0) - courier.heading), Math.cos(back + (looks ? Math.PI : 0) - courier.heading)) * Math.min(1, 6 * dt);
      if (rest <= 0) {
        looks = false;
        leg++;
      }
    } else if (leg < walk.length) {
      const { x, z, stop } = walk[leg]!;
      if (Math.hypot(x - courier.pos.x, z - courier.pos.z) < 0.6) {
        if (stop) {
          stopWalk(sim, courier);
          rest = STOPS_FOR;
          back = courier.heading;
        } else leg++;
      } else walkTo(sim, courier, x, z, STROLL);
    } else {
      stopWalk(sim, courier);
      there = true;
    }
    // A man who stands still is part of the street. One in a car at walking pace behind a woman is not.
    const plain = (still > 0.45 && d > CLOSE) || p.vehicle?.speed === 0;
    const sees = looks && !plain && inSight(sim, courier, REACH);
    notice = sees ? notice + (dt / TAKES) * (1.5 - d / REACH) : d < 2.4 ? notice + dt / 2.5 : Math.max(0, notice - dt / 5);
    most = Math.max(most, notice);
    m.counter = looks ? (sees ? `SHE SEES YOU ${Math.min(100, Math.round(notice * 100))}%` : 'SHE LOOKS BACK') : `COURIER ${Math.round(d)} m${away > 1 ? ' - OUT OF SIGHT' : ''}`;
    const text = rest > 0 && !there ? 'She has stopped: stand still, or get out of her sight' : 'Follow the courier on foot';
    if (m.objectiveText !== text) m.objective(text);
    // What she says to somebody else about it.
    quiet = m.speaking ? 0 : quiet + dt;
    if (d < EARSHOT && quiet > 5 && rest <= 0 && heard < OVERHEARD.length) m.call(...OVERHEARD[heard++]!);
  });
  const calls = onTheWay(m, {
    when: [
      [() => leg > 1, [WHITLOCK_PHONE, 'When she stops she looks behind her. People who are up to nothing stand about, Mr Navarro. Stand about.']],
      [() => notice > 0.5, [WHITLOCK_PHONE, 'She looked straight at you. Do study a fish.']],
      [() => !!sim.player.vehicle, [WHITLOCK_PHONE, 'On foot, please. It is a market.']],
      [hunted(sim), [WHITLOCK_PHONE, 'Police. I have never met you.']],
    ],
  });
  yield m.until(() => there);
  for (const id of [struck, spotted, gone, w, calls]) m.unwatch(id);
  m.unmark(mk);
  m.counter = null;
  return most;
}

/** The case goes from her hand to his, while the player looks on. */
function* handedOver(m: MissionCtx, courier: Character, rider: Character): Script {
  const { sim } = m;
  m.objective('');
  const turn = () => {
    courier.heading = Math.atan2(rider.pos.x - courier.pos.x, rider.pos.z - courier.pos.z);
    courier.moveSpeed = 0;
  };
  turn();
  const scene = sim.player.vehicle ? null : sim.missions.people.watch(courier, rider, 9);
  let t = 0;
  const hands = m.watch((dt) => {
    t += dt;
    turn();
    courier.talk = { speaks: t > 0.3 && t < 4, to: rider, gives: null };
  });
  yield* m.say(COURIER, 'Straight to the yard. And do not breathe on it.');
  yield* m.wait(1.2);
  m.unwatch(hands);
  courier.talk = null;
  courier.hasCase = false;
  if (scene) sim.missions.people.end(scene);
}

/** After the man who has it now. True with the case in hand. */
function* theRide(m: MissionCtx, bike: Vehicle, rider: Character, own: Vehicle): Script {
  const { sim } = m;
  const { rideTo } = cedarSpots(sim.world);
  const ai = bike.ai!;
  ai.hold = false;
  ai.setDestination(rideTo.x, rideTo.z);
  ai.obeyLights = false;
  ai.speedMul = 2.4;
  ai.cornering = 8;
  ai.maxSpeed = RIDES;
  const mk = m.mark(bike, 'The case', 0xffd23d, 0);
  const mine = m.mark(own, 'Zippa', 0x3dd9ff);
  m.objective('Take the scooter, and get the case back');
  m.call(...RUN);
  let arm = 0;
  let ridden = 0;
  let far = 0;
  const off = () => rider.vehicle !== bike || !rider.alive || bike.destroyed || bike.removed;
  const gone = m.failIf((dt) => {
    far = sim.distToPlayer(bike.pos.x, bike.pos.z) > GONE_AT ? far + dt : 0;
    return !off() && (far > GONE_FOR || ai.arrived);
  }, 'The rider got away with the case.');
  const calls = onTheWay(m, {
    when: [
      [() => !!sim.player.vehicle && sim.distToPlayer(bike.pos.x, bike.pos.z) < 30, [WHITLOCK_PHONE, 'Come up beside him and take it. I am told one does it with the arm.']],
      [hunted(sim), [WHITLOCK_PHONE, 'That is a siren. I should like it noted that I advised against the speed.']],
    ],
    chat: [
      [WHITLOCK_PHONE, 'I can see you from the clock. You have gone through a red light. That is forty dollars.'],
      [WHITLOCK_PHONE, 'That machine is rated for one person and a small bag. You are overloading it with intent.'],
    ],
  });
  yield m.until((dt) => {
    const v = sim.player.vehicle;
    if (v) m.unmark(mine);
    const d = sim.distToPlayer(bike.pos.x, bike.pos.z);
    if (v) ridden += dt;
    ai.maxSpeed = d > LOOKS_ROUND ? EASES : ridden < FRESH ? FLEES : RIDES;
    arm = v && d < ARM + v.halfW ? arm + dt : Math.max(0, arm - dt * 0.6);
    m.counter = arm > 0 ? `REACHING FOR THE CASE ${Math.min(100, Math.round((arm / GRAB) * 100))}%` : `RIDER ${Math.round(d)} m`;
    if (v && m.objectiveText.startsWith('Take')) m.objective('Ride beside him and take the case');
    return arm >= GRAB || off();
  });
  m.clearFail(gone);
  m.unwatch(calls);
  m.unmark(mk);
  m.unmark(mine);
  m.counter = null;
  if (arm < GRAB) {
    // He has come off it, and the case lies where he does.
    const at = sim.world.findFreeSpot(rider.pos.x, rider.pos.z, 0.5, 6) ?? rider.pos;
    const parcel = m.spawnParcel(at.x, at.z);
    const lies = m.mark(at, 'The case', 0xffd23d, 2);
    m.objective('Pick up the case');
    yield m.until(() => parcel.removed);
    m.unmark(lies);
  } else sim.events.emit('message', { text: 'You have the case.', duration: 3 });
}
const RUN: Line = [WHITLOCK_PHONE, 'He has a scooter. There is another by the kerb. I did not say that you should take it, and I have not seen you take it.'];

export const lightGoods: MissionDef = {
  id: 'light_goods',
  title: 'Light Goods',
  giver: 'whitlock',
  reward: 9000,
  requires: ['last_call'],
  needs: 'tower',
  blurb: 'Follow a silver case through Cedar Public Market without being seen, and bring it to the weighmaster.',
  retryAt: (world, resume) => (resume >= HANDED ? cedarSpots(world).rideResume : undefined),
  *run(m) {
    const { sim } = m;
    const spots = cedarSpots(sim.world);
    clearLeftovers(m);
    clearPlaced(m);
    yield* atHour(m, 8.5, 17, 11.2);
    let unseen = false;
    const walkers = () => {
      const from = m.resume < HANDED ? spots.walk[0]! : spots.walk.at(-1)!;
      const c = putSomebody(m, 'courier', { ...COAT }, { x: from.x, z: from.z, heading: Math.PI }, true);
      c.hasCase = m.resume < HANDED;
      const bike = m.spawnVehicle('scooter', spots.rider.x, spots.rider.z, spots.rider.heading, 0x1c1c1c);
      const r = m.addDriver(bike, 'mission', 'route');
      bike.ai!.setLane(spots.rider.lane, spots.rider.s);
      bike.ai!.setDestination(spots.rider.x, spots.rider.z);
      const own = m.spawnVehicle('scooter', spots.ownRide.x, spots.ownRide.z, spots.ownRide.heading, 0xa9cce3);
      return { c, bike, r, own };
    };
    if (m.resume < HANDED) {
      yield* m.meet(
        [
          [WHITLOCK, 'Kai Navarro. You are four minutes late. I have written it down.'],
          [WHITLOCK, 'Ansel Whitlock, harbour weighmaster. Nothing leaves this port until I have signed for what it weighs. For six years I have been signing for air.'],
          [WHITLOCK, 'Finch Mountain Air, eleven dollars a can. Air weighs nothing. Her cans weigh a great deal, and your friend the sergeant was paid to find that normal.'],
          [WHITLOCK, 'In a moment a lady in white leaves the Capstan with a silver case. I should like to know what it weighs.'],
        ],
        { max: 26 },
      );
      const { c, bike, r, own } = walkers();
      const wait = m.watch(() => {
        bike.ai!.hold = true;
      });
      const most = yield* theWalk(m, c);
      unseen = most < 0.35;
      yield* handedOver(m, c, r);
      m.unwatch(wait);
      m.checkpoint(HANDED);
      // She goes back the way she came, and is no longer his business.
      walkTo(sim, c, spots.walk.at(-3)!.x, spots.walk.at(-3)!.z, STROLL);
      if (unseen) bonus(m, 'she never looked twice', 1000);
      yield* theRide(m, bike, r, own);
    } else {
      const { bike, r, own } = walkers();
      yield* theRide(m, bike, r, own);
    }
    const back = m.watch(() => {
      const text = sim.wanted.level > 0 ? 'Lose the cops first' : 'Take the case to Whitlock at the steam clock';
      if (!m.won && m.objectiveText !== text) m.objective(text);
    });
    const calls = onTheWay(m, {
      chat: [
        [WHITLOCK_PHONE, 'Do not open it. If you must open it, count what falls out.'],
        [WHITLOCK_PHONE, 'I have polished the scales. I mention it only because I have been looking forward to this.'],
      ],
    });
    yield* m.goTo(spots.clock.x, spots.clock.z, { radius: 6, label: 'Ansel Whitlock', maxSpeed: 4, hold: () => sim.wanted.level > 0 });
    m.unwatch(back);
    m.unwatch(calls);
    m.complete();
    yield* behindBlack(m, () => standHim(sim, spots.clock));
    yield* m.inPerson(
      [
        [WHITLOCK, 'Twelve cans. Eleven of them are empty, as advertised. The twelfth weighs six hundred and forty grams.'],
        [WHITLOCK, 'That is the slide of a pistol, Mr Navarro. Every Requin in your city has one in his trousers, and it came through here as a breath of fresh air.'],
        [WHITLOCK, 'One can is an accident. I need a lorry. Come back when I have finished being angry. It will be about twenty minutes.'],
      ],
      { gift: 'cash', fought: true },
    );
  },
};
