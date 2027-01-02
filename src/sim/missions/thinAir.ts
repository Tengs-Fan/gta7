// Thin Air: Isolde Finch runs for the mountains, with two cars round her and a seat booked on a floatplane. Over the Narrows,
// through the bends of the Crown Range and down into the valley after her, while everybody Kai knows closes a road. At the lake
// it turns out that a plane needs papers too. And then there is one woman on a dock, and two people who would like to have her.

import type { Character, Vehicle } from '../entities';
import type { Sim } from '../sim';
import { laneX, laneZ } from '../../world/roads';
import { WATER_Y } from '../../world/constants';
import { aims, behindBlack, foes, rouse, standHim, standing, sturdy, warden, weigh, WHITE } from './cedar';
import { cedarSpots } from './cedarSpots';
import { clearLeftovers } from './helpers';
import { hunt } from './hunt';
import { crashed, hunted, onTheWay, type Line } from './onTheWay';
import { contactLook } from './people';
import { clearPlaced, putSomebody } from './placed';
import type { MissionCtx, MissionDef, Script } from './runner';
import type { LaneSpot } from './spots';
import { stopWalk, walkTo } from './walk';

const WHITLOCK = 'Ansel Whitlock';
const WHITLOCK_PHONE = 'Ansel Whitlock (phone)';
const FINCH = 'Isolde Finch';
const FINCH_PHONE = 'Isolde Finch (phone)';
const VERA = 'Vera Salgado';
const VERA_PHONE = 'Vera Salgado (phone)';
const LOU_PHONE = 'Mama Lou (phone)';
const DEX_PHONE = 'Dex Moreau (phone)';

/** Over the Narrows; down in the valley; and on the shore of the lake. */
const BRIDGE = 1;
const VALLEY = 2;
const SHORE = 3;

/** She keeps about this far (m) ahead of him, between these speeds (m/s). */
const LEAD = 62;
const SLOW = 15;
const FAST = 42;
/** Farther ahead than this (m) for so long (s), and she is gone. */
const GONE_AT = 380;
const GONE_FOR = 9;
/** She leaves her car this near (m) the dock. */
const ARRIVES = 46;
/** What Vera pays for her, and what the harbour does. */
const VERA_PAYS = 30000;
const HARBOUR_PAYS = 15000;

const WHITE_SUIT = { skin: 0xf0cfb0, shirt: 0xf5f4f0, pants: 0xf5f4f0, hair: 0xd9d4c6, hat: 0, height: 1.02, build: 0.92 } as const;

interface Flight {
  car: Vehicle;
  finch: Character;
}

/** Her car, with her in it, at `at`. */
function sheRuns(m: MissionCtx, at: LaneSpot): Flight {
  const { sim } = m;
  const { lake } = cedarSpots(sim.world);
  const car = m.spawnDriver('sports', at.lane, at.s, 'mission', 'route', { x: lake.dock.x + 42, z: lake.dock.z });
  car.color = WHITE;
  const finch = car.driver!;
  finch.contact = 'finch';
  finch.woman = true;
  finch.appearance = { ...WHITE_SUIT };
  const ai = car.ai!;
  ai.obeyLights = false;
  ai.speedMul = 3;
  ai.cornering = 11;
  m.watch(() => {
    // She is to get to the lake, and he is to catch her there: nothing stops that car.
    if (car.removed || !ai || car.ai !== ai) return;
    car.health = Math.max(car.health, car.spec.health * 0.3);
    car.burning = false;
  });
  return { car, finch };
}

/** After her, until `there`. Her escorts are seen to by hunt(). */
function* after(m: MissionCtx, her: Flight, there: () => boolean): Script {
  const { sim } = m;
  const { car } = her;
  const ai = car.ai!;
  const mk = m.mark(car, 'Isolde Finch', 0xffd23d, 0);
  let gone = 0;
  const away = () => sim.distToPlayer(car.pos.x, car.pos.z);
  const lost = m.failIf((dt) => {
    gone = away() > GONE_AT ? gone + dt : 0;
    return gone > GONE_FOR;
  }, 'Isolde Finch got away.');
  let pace = 24;
  const runs = m.watch((dt) => {
    const d = away();
    const his = sim.player.vehicle?.speed ?? 0;
    // She drives as well as he does: nearer than she likes, faster; a long way ahead, no faster than she must.
    const want = d < LEAD * 0.5 ? his + 9 : d < LEAD * 1.4 ? his + 2 : d > 190 ? SLOW : his - 4;
    pace += (Math.max(SLOW, Math.min(FAST, want)) - pace) * Math.min(1, dt * 0.9);
    ai.maxSpeed = pace;
    m.counter = `FINCH ${Math.round(d)} m`;
  });
  yield m.until(there);
  m.unwatch(runs);
  m.clearFail(lost);
  m.unmark(mk);
  m.counter = null;
}

/** The drive in its three parts. */
function* theChase(m: MissionCtx): Generator<(dt: number) => boolean, Flight, undefined> {
  const { sim } = m;
  const spots = cedarSpots(sim.world);
  const from = m.resume >= VALLEY ? spots.inValley : m.resume >= BRIDGE ? spots.overBridge : spots.leaves;
  const ahead = m.resume > 0 ? 55 : 0;
  const s = Math.min(from.lane.length - 6, from.s + ahead);
  const her = sheRuns(m, { ...from, s, x: laneX(from.lane, s), z: laneZ(from.lane, s) });
  const chase = hunt(m);
  const { car } = her;
  let sent = 0;
  const drives = () => (sim.player.vehicle?.speed ?? 0) > 8;
  let t = 0;
  m.watch((dt) => {
    if (drives()) t += dt;
    if (sent < 1 && t > 5 && m.resume < VALLEY && chase.send('sedan')) sent = 1;
    else if (sent < 2 && t > 26 && chase.left() < 2 && chase.send('muscle')) sent = 2;
    else if (sent < 3 && t > 60 && chase.left() < 1 && chase.send('pickup')) sent = 3;
  });
  const calls = onTheWay(m, {
    when: [
      [() => m.resume < BRIDGE && t > 2, [WHITLOCK_PHONE, 'She has a seat on a floatplane from the lake. So have I. I have never flown. I have brought a sandwich.']],
      [() => m.resume < BRIDGE && car.pos.x > -3260, [VERA_PHONE, 'Kai. I hear you are bringing me somebody. My men will shut the Coyote Pass. She will not get past the valley.']],
      [() => m.resume < VALLEY && car.pos.x > -2900, [FINCH_PHONE, 'You are still behind me. That is a holding pattern, Kai. That is something we could work on.']],
      [() => m.resume < VALLEY && car.pos.x > -2640, [LOU_PHONE, 'Baby, it is Lou. I have parked a tow truck across the county road. Nobody tells me to move a tow truck.']],
      [() => car.pos.x > -2400 && m.resume < VALLEY, [DEX_PHONE, 'Kai. I have bought every seat on every flight out of Cedar Harbour. It was surprisingly cheap. Carry on.']],
      [() => car.pos.x > -2150, [FINCH_PHONE, 'He told you they were guns, I suppose. Somebody has to sell them. I only made it pleasant.']],
      [() => sim.distToPlayer(spots.lake.dock.x, spots.lake.dock.z) < 420, [WHITLOCK_PHONE, 'We have landed. It was horrible. The pilot has asked to see the plane\'s weight certificate. I told him it has none. Nobody is going anywhere.']],
      [crashed(sim), [WHITLOCK_PHONE, 'I heard that over an engine, Kai.']],
      [hunted(sim), [VERA_PHONE, 'Leave the police to me. They will be tired in a minute.']],
    ],
  });
  const say = aims(m, () => (!sim.player.vehicle ? 'Get a car, and after her' : chase.near(30) ? 'Stay with Finch. Shake off her escort' : 'Stay with Isolde Finch'));
  if (m.resume < BRIDGE) {
    yield* after(m, her, () => car.pos.x > spots.overBridge.x && sim.playerPos().x > spots.overBridge.x);
    m.checkpoint(BRIDGE);
  }
  if (m.resume < VALLEY) {
    yield* after(m, her, () => car.pos.x > spots.inValley.x && sim.playerPos().x > spots.inValley.x);
    m.checkpoint(VALLEY);
  }
  yield* after(m, her, () => Math.hypot(car.pos.x - spots.lake.dock.x, car.pos.z - spots.lake.dock.z) < ARRIVES || car.ai!.arrived);
  say();
  m.unwatch(calls);
  chase.stop();
  return her;
}

/** The boards from the beach to the head of the dock: where they start and end. */
const BOARDS = { z: -275, shore: -1870, head: -1895 };
/** She walks along the boards and not through the lake, and is back on them if somebody has pushed her in. */
function byTheDock(sim: Sim, finch: Character, x: number, z: number, speed: number): void {
  const { pos } = finch;
  if (finch.state === 'swimming') {
    [pos.x, pos.z] = [Math.max(BOARDS.head, Math.min(BOARDS.shore, pos.x)), BOARDS.z];
    pos.y = sim.world.groundHeight(pos.x, pos.z);
    finch.state = 'normal';
  }
  const zone = (at: number) => (at < BOARDS.head + 2 ? -1 : at > BOARDS.shore ? 1 : 0);
  const [from, to] = [zone(pos.x), zone(x)];
  if (from === to && from !== 0) walkTo(sim, finch, x, z, speed);
  // On to the boards where they begin, and along them.
  else if (from !== 0 && Math.abs(pos.z - BOARDS.z) > 0.9) walkTo(sim, finch, from < 0 ? BOARDS.head : BOARDS.shore + 0.5, BOARDS.z, speed);
  else walkTo(sim, finch, x, BOARDS.z, speed);
}

/** On the shore: the last of her people, and then nobody but her. */
function* theDock(m: MissionCtx, finch: Character): Script {
  const { sim } = m;
  const { lake } = cedarSpots(sim.world);
  const people = ([[-1872, -281], [-1866, -268], [-1878, -272.5]] as const).map(([x, z], i) => warden(m, x, z, Math.PI / 2, i === 2 ? 'smg' : 'pistol'));
  const clear = foes(m, people);
  const walks = m.watch(() => byTheDock(sim, finch, lake.finch.x, lake.finch.z, 4));
  const arrives = m.watch(() => {
    if (sim.distToPlayer(lake.dock.x, lake.dock.z) < 48) rouse(m, people);
  });
  const mk = m.mark(finch, 'Isolde Finch', 0xffd23d, 0);
  const say = aims(m, () => (standing(people).length ? 'Get past the last of her people' : 'Walk out on the dock to Isolde Finch'));
  const calls = onTheWay(m, {
    when: [
      [() => true, [FINCH, 'What do you mean, a certificate? It is a plane! It flew here!']],
      [() => m.time > 6, [WHITLOCK, 'Form eleven, madam. Gross weight, tare, and the signature of a weighmaster. I am afraid I have left my pen at home.']],
    ],
  });
  yield m.until(() => standing(people).length === 0 && !sim.player.vehicle && sim.distToPlayer(finch.pos.x, finch.pos.z) < 4.5);
  for (const id of [arrives, calls, walks]) m.unwatch(id);
  say();
  clear();
  m.unmark(mk);
}

/** She goes with him, to whichever of the two he walks up to. */
function* whoseIsShe(m: MissionCtx, finch: Character, vera: Character, whitlock: Character): Generator<(dt: number) => boolean, 'vera' | 'whitlock', undefined> {
  const { sim } = m;
  m.objective('');
  stopWalk(sim, finch);
  finch.surrendered = true;
  const faces = m.watch(() => {
    finch.heading = Math.atan2(sim.playerPos().x - finch.pos.x, sim.playerPos().z - finch.pos.z);
  });
  yield* m.say(FINCH, 'All right. All right. I am centred. Let us be adults. There is a case in the car with four hundred thousand in it.');
  yield* m.say(WHITLOCK, 'It weighs nine kilos. I checked. It is mostly paper, like the rest of it.');
  yield* m.say(VERA_PHONE, 'I am on the shore, Kai. Walk her to me. Her ships become my ships, thirty thousand is yours, and no court ever has to hear your name again.');
  yield* m.say(WHITLOCK, 'Or she comes with me, to the customs house. Half the money, I am afraid. But I would be allowed to write you down as you were. Three thousand one hundred kilos. Not guilty of empty.');
  m.unwatch(faces);
  finch.surrendered = false;
  const marks = [m.mark(whitlock, 'Whitlock: $15,000, and the truth', 0x9db4ff, 0), m.mark(vera, 'Vera: $30,000', 0xb8e62e, 0)];
  m.objective('Walk Isolde Finch to Whitlock on the dock, or to Vera on the shore');
  const follows = m.watch(() => {
    const d = sim.distToPlayer(finch.pos.x, finch.pos.z);
    const p = sim.player;
    if (d > 2) byTheDock(sim, finch, p.pos.x - Math.sin(p.heading) * 1.3, p.pos.z - Math.cos(p.heading) * 1.3, d > 7 ? 4.4 : 2.4);
    else stopWalk(sim, finch);
  });
  const calls = onTheWay(m, {
    when: [
      [() => sim.distToPlayer(vera.pos.x, vera.pos.z) < 24, [FINCH, 'Not her. Please. She collects people. He only files them.']],
    ],
  });
  let to: 'vera' | 'whitlock' | null = null;
  // (He stands beside her already: it is a choice once he has walked up to him.)
  let left = false;
  yield m.until(() => {
    const dw = sim.distToPlayer(whitlock.pos.x, whitlock.pos.z);
    const dv = sim.distToPlayer(vera.pos.x, vera.pos.z);
    if (dw > 4.5) left = true;
    const along = sim.distToPlayer(finch.pos.x, finch.pos.z) < 7 && !sim.player.vehicle;
    if (along && dv < 3) to = 'vera';
    else if (along && left && dw < 2.6) to = 'whitlock';
    return !!to;
  });
  for (const id of [follows, calls]) m.unwatch(id);
  stopWalk(sim, finch);
  for (const k of marks) m.unmark(k);
  return to!;
}

const START: Line = [WHITLOCK_PHONE, 'White Nightjar, eastbound on Pacific Way. That is her. Yours is by the kerb. I have paid the meter.'];

export const thinAir: MissionDef = {
  id: 'thin_air',
  title: 'Thin Air',
  giver: 'whitlock',
  reward: HARBOUR_PAYS,
  requires: ['pound_for_pound'],
  needs: 'tower',
  blurb: 'Isolde Finch is leaving town. Stay with her over the mountains, and decide who gets her.',
  retryAt: (world, resume) => {
    const { overBridge, inValley, lake } = cedarSpots(world);
    return resume >= SHORE ? { ...lake.dock, x: lake.dock.x + 22 } : resume === VALLEY ? inValley : resume === BRIDGE ? overBridge : undefined;
  },
  *run(m) {
    const { sim } = m;
    const spots = cedarSpots(sim.world);
    const { lake } = spots;
    clearLeftovers(m);
    clearPlaced(m);
    sturdy(m);
    yield* m.meet([
      [WHITLOCK, 'She settled her hotel bill at ten, in cash, and asked for a receipt. Nobody guilty asks for a receipt. She is frightened.'],
      [WHITLOCK, 'There is a floatplane on Lake Collines at noon. She will go by road, over the Narrows and the Crown Range. I shall go by air, and bring a form.'],
      [WHITLOCK, 'Do not wreck her, if you please. I want her weighed.'],
    ], { gift: 'keys', max: 24 });
    m.givePlayer('smg', 120);
    sim.player.armor = Math.max(sim.player.armor, 80);
    m.away.add('whitlock').add('vera');
    let finch: Character;
    if (m.resume < SHORE) {
      const at = m.resume >= VALLEY ? spots.inValley : m.resume >= BRIDGE ? spots.overBridge : spots.hunter;
      const own = m.spawnVehicle('sports', at.x, at.z, at.heading, 0x2874a6);
      if (m.resume === 0) {
        const mk = m.mark(own, 'Nightjar GT', 0x3dd9ff, 0);
        m.objective('Get in the Nightjar');
        yield m.until(() => !!sim.player.vehicle);
        m.unmark(mk);
      } else {
        sim.seat(sim.player, own, 0);
      }
      m.call(...START);
      const her = yield* theChase(m);
      finch = her.finch;
      her.car.ai = null;
      her.car.controls.throttle = 0;
      her.car.controls.brake = 1;
      her.car.controls.handbrake = true;
      yield m.until(() => her.car.speed < 1.5);
      sim.unseat(finch);
      const out = sim.world.findFreeSpot(her.car.pos.x - 2.5, her.car.pos.z, 0.4, 6) ?? lake.dock;
      finch.pos.x = out.x;
      finch.pos.z = out.z;
      finch.pos.y = sim.world.groundHeight(out.x, out.z);
      finch.brain!.mode = 'stand';
    } else finch = putSomebody(m, 'finch', { ...WHITE_SUIT }, lake.finch, true);
    m.plane = { ...lake.plane, y: WATER_Y };
    const { woman, look } = contactLook('whitlock');
    const whitlock = putSomebody(m, 'whitlock', look, lake.whitlock, woman);
    const v = contactLook('vera');
    const vera = putSomebody(m, 'vera', v.look, lake.vera, v.woman);
    m.spawnVehicle('sedan', lake.vera.x + 4.5, lake.vera.z + 1.5, 0, 0x14181c);
    m.checkpoint(SHORE);
    yield* theDock(m, finch);
    const to = yield* whoseIsShe(m, finch, vera, whitlock);
    weigh(sim, { finch: to });
    m.reward = to === 'vera' ? VERA_PAYS : HARBOUR_PAYS;
    if (to === 'vera') m.news = 'thin_air_vera';
    m.outro = to === 'vera' ? { text: 'TRUE WEIGHT', sub: 'Cedar Harbour answers to Vera Salgado now', duration: 7 } : { text: 'TRUE WEIGHT', sub: 'The record says what was in the van', duration: 7 };
    m.complete();
    const host = to === 'vera' ? vera : whitlock;
    yield* behindBlack(m, () => standHim(sim, { x: host.pos.x + Math.sin(host.heading) * 1.6, z: host.pos.z + Math.cos(host.heading) * 1.6 }));
    const scene = { at: { who: host, x: host.pos.x, z: host.pos.z, heading: host.heading }, guests: [{ c: finch, name: FINCH }], fought: true, max: 30 };
    if (to === 'vera') yield* m.inPerson(TO_VERA, { ...scene, gift: 'cash' });
    else yield* m.inPerson(TO_WHITLOCK, { ...scene, gift: 'page' });
  },
};
const TO_VERA: readonly Line[] = [
  [VERA, 'Miss Finch. I have drunk your air. It tasted of nothing. I like that in a product.'],
  [FINCH, 'We could rebrand.'],
  [VERA, 'You will stay at my hotel until I know how your harbour works. And you, Kai, you have stopped asking what is right. You are becoming very good at this.'],
  [VERA, 'The old man may keep his clock. Somebody has to tell the time for us.'],
];
const TO_WHITLOCK: readonly Line[] = [
  [WHITLOCK, 'Isolde Finch, sixty-one kilos. I estimate. I shall be exact at the customs house.'],
  [FINCH, 'Sixty.'],
  [WHITLOCK, 'And this is yours. The sixth of March, one van, three thousand one hundred kilos, contents unknown to the driver. Signed. It does not give you the six years. I did look for a form.'],
  [WHITLOCK, 'I am at the clock most days, Kai. If you are ever early, I should like to see it.'],
];
