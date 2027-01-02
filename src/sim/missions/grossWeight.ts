// Gross Weight: a lorry-load of Isolde Finch's air, out of Hull No. 6 on Kiln Point and on to the harbour's own scales. In by
// the gate in a white van, with papers the weighmaster has signed, and out with as much as he dares wait for; or over the
// water in the dark, past the guards, to the van that is loaded already.

import { rectContains } from '../../world/layout';
import type { Character, Vehicle } from '../entities';
import type { Sim } from '../sim';
import { aims, atHour, behindBlack, bonus, foes, rouse, standHim, sturdy, warden, WHITE } from './cedar';
import { cedarSpots } from './cedarSpots';
import { keepWatch, type Watcher } from './eyes';
import { clearLeftovers } from './helpers';
import { hunt } from './hunt';
import { crashed, hunted, onTheWay, type Line } from './onTheWay';
import { contactLook } from './people';
import { clearPlaced, putSomebody } from './placed';
import type { MissionCtx, MissionDef, Script } from './runner';

const WHITLOCK = 'Ansel Whitlock';
const WHITLOCK_PHONE = 'Ansel Whitlock (phone)';
const FINCH_PHONE = 'Isolde Finch (phone)';
const GATE = 'Gatekeeper';

/** Inside by the gate; and out of it with the van. */
const INSIDE = 1;
const AWAY = 2;

/** A pallet goes in in this long (s). So many at least, and for each one more there is money. */
const PALLET = 6.5;
const ENOUGH = 3;
const ROOM = 7;
const EACH = 600;
/** The van they expected is at the gate this long (s) after his was let in and stood at the doors, and they have put two and two together so long after that. */
const OTHER_VAN = 24;
const ADDS_UP = 9;
/** What the van weighs empty, and a pallet of air (kg). */
const TARE = 1860;
const AIR = 310;
/** The van the guards have loaded. */
const LOADED = 4;
/** He holds still on the scales for this long (s). */
const WEIGHS = 5;

/** The works, from the gate to the water. */
const WORKS = { minX: -3722, minZ: 336, maxX: -3634, maxZ: 430 };
const inside = (sim: Sim) => rectContains(WORKS, sim.playerPos().x, sim.playerPos().z);

/** With how many pallets he got away, for a retry from the gate. */
const got = new WeakMap<Sim, number>();

const NUMBER_SIX: Line = [GATE, 'Number Six? I have a Finch van at the gate. Another one. With the same papers.'];
const SHUT: Line = [GATE, 'That is not our driver! Stop that van!'];

/** Everybody who works there tonight. */
function crew(m: MissionCtx): { guards: Character[]; watchers: Watcher[]; gateman: Character } {
  const { kiln } = cedarSpots(m.sim.world);
  const guards: Character[] = [];
  const watchers: Watcher[] = [];
  for (const round of kiln.rounds) {
    const c = warden(m, round[0]![0], round[0]![1], 0);
    guards.push(c);
    watchers.push({ c, round });
  }
  for (const at of kiln.posts) {
    const c = warden(m, at.x, at.z, at.heading);
    guards.push(c);
    watchers.push({ c, faces: at.heading, sweep: 0.8 });
  }
  const gateman = warden(m, kiln.gateman.x, kiln.gateman.z, kiln.gateman.heading);
  guards.push(gateman);
  return { guards, watchers, gateman };
}

/** In by the gate, with the papers, and as many pallets as he likes. True once they know. */
function* byTheGate(m: MissionCtx, van: Vehicle): Generator<(dt: number) => boolean, { pallets: number; known: boolean }, undefined> {
  const { sim } = m;
  const { kiln } = cedarSpots(sim.world);
  const { guards, gateman } = crew(m);
  const own = () => sim.player.vehicle === van;
  const wreck = m.failIf(() => !van.drivable || van.destroyed, 'The delivery van is wrecked.');
  // (A gun out in the yard, or one of them run over, and the papers are worth nothing.)
  let known = false;
  const shown = m.watch(() => {
    if (!known && ((sim.player.shotTimer > 0 && inside(sim)) || guards.some((c) => !c.alive || c.state === 'knocked'))) known = true;
  });
  if (m.resume < INSIDE) {
    let calls = onTheWay(m, {
      when: [
        [crashed(sim), [WHITLOCK_PHONE, 'The van is white, Mr Navarro. It shows everything.']],
        [hunted(sim), [WHITLOCK_PHONE, 'You cannot arrive at a gate with police behind you. It looks over-prepared.']],
      ],
      chat: [[WHITLOCK_PHONE, 'The papers say you are collecting for the spa on Alder Beach. If anybody asks, you are very relaxed.']],
    });
    const say = aims(m, () => (!own() ? 'Get back in the delivery van' : sim.wanted.level > 0 ? 'Lose the cops first' : 'Drive the delivery van to the gate on Kiln Point'));
    yield* m.goTo(kiln.gate.x, kiln.gate.z, { radius: 5.5, label: 'Gate', vehicle: van, maxSpeed: 3, hold: () => sim.wanted.level > 0 });
    say();
    m.unwatch(calls);
    m.objective('Wait for the gatekeeper');
    gateman.heading = Math.atan2(van.pos.x - gateman.pos.x, van.pos.z - gateman.pos.z);
    yield* m.say(GATE, 'Finch Mountain Air? You are early. And you are not Derek.');
    yield* m.say(GATE, 'Signed by Whitlock himself. Nobody argues with Whitlock. Doors of Number Six. No smoking near the air.');
    m.checkpoint(INSIDE);
    calls = onTheWay(m, { when: [[() => true, [WHITLOCK_PHONE, 'He said nobody argues with me? He said that? Carry on.']]] });
  }
  const there = aims(m, () => (own() ? 'Stop at the doors of Hull No. 6' : 'Get back in the delivery van'));
  yield* m.goTo(kiln.doors.x, kiln.doors.z, { radius: 4.5, label: 'Hull No. 6', vehicle: van, maxSpeed: 1.2, abortIf: () => known });
  there();
  let pallets = 0;
  let t = 0;
  let at = 0;
  let out = false;
  const marked = m.mark({ x: kiln.gate.x, z: kiln.gate.z }, 'Gate', 0xffd23d, 5.5);
  const loads = m.watch((dt) => {
    t += dt;
    const home = Math.hypot(van.pos.x - kiln.doors.x, van.pos.z - kiln.doors.z) < 9 && van.speed < 1;
    if (home && !known && pallets < ROOM) {
      at += dt;
      if (at > PALLET) {
        at = 0;
        pallets++;
        // (She sinks on her springs.)
        sim.events.emit('message', { text: `Pallet ${pallets} on board`, duration: 2 });
      }
    }
    m.counter = `${pallets} PALLETS  ${(TARE + pallets * AIR).toLocaleString('en-US')} kg`;
    if (t > OTHER_VAN + ADDS_UP) known = true;
    const text = known ? 'They know! Get the van out of the gate' : !own() ? 'Get back in the delivery van' : pallets < ENOUGH ? 'Wait while they load the van' : pallets >= ROOM ? 'The van is full: drive out of the gate' : `Wait for more at $${EACH} a pallet, or drive out of the gate`;
    if (m.objectiveText !== text) m.objective(text);
    out = own() && van.pos.x > kiln.gate.x + 3 && (pallets >= ENOUGH || known);
  });
  const said = onTheWay(m, {
    when: [
      [() => t > 4, [FINCH_PHONE, 'Good evening, Number Six. This is Isolde. Lift with the knees, everybody. We are carrying a feeling.']],
      [() => t > OTHER_VAN, NUMBER_SIX],
      [() => t > OTHER_VAN + 4, [WHITLOCK_PHONE, 'Ah. That will be Derek. I advise you to stop being relaxed.']],
      [() => known, SHUT],
    ],
  });
  let up: (() => void) | null = null;
  const alarm = m.watch(() => {
    if (!known || up) return;
    rouse(m, guards);
    up = foes(m, guards);
  });
  yield m.until(() => out);
  for (const id of [loads, said, alarm, shown, wreck]) m.unwatch(id);
  (up as (() => void) | null)?.();
  m.counter = null;
  m.unmark(marked);
  return { pallets: Math.max(pallets, 1), known };
}

/** Over the water and through the yard, to the van by the doors. */
function* byTheWater(m: MissionCtx): Generator<(dt: number) => boolean, { van: Vehicle; known: boolean }, undefined> {
  const { sim } = m;
  const { kiln } = cedarSpots(sim.world);
  const { guards, watchers } = crew(m);
  const van = m.spawnVehicle('van', kiln.loaded.x, kiln.loaded.z, kiln.loaded.heading, WHITE);
  const wreck = m.failIf(() => !van.drivable || van.destroyed, 'The van with the air is wrecked.');
  const eyes = keepWatch(m, watchers, { reach: 27, takes: 1.1, label: 'THEY NOTICE YOU' });
  const mk = m.mark(van, 'The loaded van', 0xffd23d, 0);
  const afloat = () => sim.player.vehicle?.spec.class === 'boat' || sim.player.state === 'swimming';
  let up: (() => void) | null = null;
  const alarm = m.watch(() => {
    if (!eyes.seen || up) return;
    eyes.stop();
    rouse(m, guards);
    up = foes(m, guards);
  });
  const say = aims(m, () => (eyes.seen ? 'They have seen you: get to the loaded van' : afloat() || !inside(sim) ? 'Land on Kiln Point, west of the hull shop' : 'Get to the loaded van unseen: crouch, and keep behind them'));
  const calls = onTheWay(m, {
    when: [
      [() => inside(sim) && !afloat(), [WHITLOCK_PHONE, 'They walk up and down. I timed them from the bridge for three evenings. They are not as regular as I would like.']],
      [() => eyes.notice > 0.45 && !eyes.seen, [WHITLOCK_PHONE, 'One of them has stopped chewing. Get down.']],
      [() => eyes.seen, [GATE, 'Somebody is at the van! By the water!']],
    ],
  });
  yield m.until(() => sim.player.vehicle === van);
  m.unmark(mk);
  say();
  const unseen = !eyes.seen;
  eyes.stop();
  m.objective('Drive the van out of the gate');
  if (unseen) bonus(m, 'nobody saw you', 1500);
  const gate = m.mark({ x: kiln.gate.x, z: kiln.gate.z }, 'Gate', 0xffd23d, 5.5);
  // The engine gives him away.
  if (!up) {
    yield* m.wait(1.5);
    rouse(m, guards);
    up = foes(m, guards);
    m.call(...SHUT);
  }
  yield m.until(() => sim.player.vehicle === van && van.pos.x > kiln.gate.x + 3);
  m.unmark(gate);
  for (const id of [alarm, calls, wreck]) m.unwatch(id);
  up();
  return { van, known: true };
}

/** To the weighbridge, with white cars behind him. */
function* toTheScales(m: MissionCtx, van: Vehicle, pallets: number, known: boolean): Script {
  const { sim } = m;
  const { scales } = cedarSpots(sim.world);
  m.failIf(() => !van.drivable || van.destroyed, 'The van with the air is wrecked.');
  const whole = van.condition;
  const chase = hunt(m);
  let t = 0;
  let sent = 0;
  m.watch((dt) => {
    t += dt;
    // Left standing while he sees to them, it takes no more than it can.
    if (sim.player.vehicle !== van && !van.destroyed) {
      van.health = Math.max(van.health, van.spec.health * 0.2);
      van.burning = false;
    }
    // At once where they know, and a little later where they have to count first; one more when he thinks it is over.
    if (sent < 2 && t > (known ? 2 : 9) + sent * 4 && chase.send(sent ? 'sedan' : 'muscle')) sent++;
    if (sent === 2 && t > 45 && chase.left() < 2 && chase.send('pickup')) sent++;
  });
  const way = () => (sim.player.vehicle !== van ? 'Get back in the van' : sim.wanted.level > 0 ? 'Lose the cops first' : chase.near(45) ? "Shake off Finch's people" : 'Take the van to the weighbridge on Breaker Point');
  const calls = onTheWay(m, {
    when: [
      [() => chase.left() > 0, [WHITLOCK_PHONE, 'Two white cars have left the Point after you. Both speeding. I am writing it down.']],
      [() => chase.left() > 0 && t > 14, [FINCH_PHONE, 'Mr Navarro. We have not met. You are breathing very fast. Shall we do it together? In.']],
      [crashed(sim), [WHITLOCK_PHONE, 'Every pallet you lose is evidence on the road. Do use the corners.']],
      [() => t > 32, [FINCH_PHONE, 'And out. That van is not worth your time. Name a number, and I will have somebody say it back to you slowly.']],
      [() => sent === 3, [WHITLOCK_PHONE, 'A third. She must be very fond of this air.']],
    ],
    chat: [[WHITLOCK_PHONE, 'I have swept the weighbridge. I have also zeroed it twice. I am a little excited.']],
  });
  const say = aims(m, way);
  yield* m.goTo(scales.x, scales.z, { radius: 4.5, label: 'Weighbridge', vehicle: van, maxSpeed: 1.5, hold: () => sim.wanted.level > 0 || chase.near(45) });
  say();
  // The needle settles while he stands, and starts again when he does not.
  const weight = TARE + pallets * AIR;
  let held = 0;
  const on = aims(m, () => (sim.player.vehicle !== van ? 'Get back in the van' : Math.hypot(van.pos.x - scales.x, van.pos.z - scales.z) > 7 ? 'Back onto the scales' : 'Hold still on the scales'));
  yield m.until((dt) => {
    const still = sim.player.vehicle === van && van.speed < 1 && Math.hypot(van.pos.x - scales.x, van.pos.z - scales.z) < 7;
    held = still ? held + dt : 0;
    m.counter = `${Math.round(weight * Math.min(1, held / (WEIGHS - 1.2))).toLocaleString('en-US')} kg`;
    return held > WEIGHS;
  });
  on();
  m.counter = null;
  m.unwatch(calls);
  chase.stop();
  if (van.condition > whole - 0.08) bonus(m, 'handled with care', 1500);
  m.reward += Math.max(0, pallets - ENOUGH) * EACH;
}

export const grossWeight: MissionDef = {
  id: 'gross_weight',
  title: 'Gross Weight',
  giver: 'whitlock',
  reward: 12000,
  requires: ['light_goods'],
  needs: 'tower',
  blurb: 'Take a vanload of mountain air from Kiln Point, by the gate or by the water, and put it on the scales.',
  retryAt: (world, resume) => (resume === INSIDE ? { ...cedarSpots(world).kiln.gate, z: cedarSpots(world).kiln.gate.z + 3.6 } : resume === AWAY ? { x: -3612, z: 417, heading: 0 } : undefined),
  *run(m) {
    const { sim } = m;
    const { kiln, scales } = cedarSpots(sim.world);
    clearLeftovers(m);
    clearPlaced(m);
    sturdy(m);
    yield* m.meet([
      [WHITLOCK, 'Twelve cans prove a joke. A van proves a business. She loads at Hull Number Six, on Kiln Point, from nine in the evening.'],
      [WHITLOCK, 'You may drive in at the gate in a white van. I have filled in the papers, and they are in perfect order. That is the worst thing I have ever done.'],
      [WHITLOCK, 'Or there is a little boat, and a van that is loaded already. I would not know about boats. I have underlined the boat.'],
      [WHITLOCK, 'Either way: my scales, on Breaker Point. I shall be there before you. I always am.'],
    ], { gift: 'envelope', max: 26 });
    yield* atHour(m, 20.5, 4, 21);
    m.away.add('whitlock');
    let van: Vehicle;
    let pallets = LOADED;
    let known = true;
    if (m.resume < AWAY) {
      const papers = m.spawnVehicle('van', m.resume === INSIDE ? kiln.gate.x : kiln.papers.x, m.resume === INSIDE ? kiln.gate.z : kiln.papers.z, m.resume === INSIDE ? kiln.gate.heading : kiln.papers.heading, WHITE);
      if (m.resume < INSIDE) {
        const boat = m.spawnVehicle('dinghy', kiln.puffin.x, kiln.puffin.z, kiln.puffin.heading);
        const marks = [m.mark(papers, 'Delivery van: in by the gate', 0xffd23d, 0), m.mark(boat, 'Puffin: in by the water', 0x3dd9ff, 0)];
        const text = 'Take the delivery van with the papers, or the dinghy on the inlet';
        m.objective(text);
        const calls = onTheWay(m, { when: [[() => m.time > 20, [WHITLOCK_PHONE, 'With the van you will have to talk to people. With the boat you will have to avoid them. I know which I prefer.']]] });
        yield m.until(() => sim.player.vehicle === papers || sim.player.vehicle === boat || (inside(sim) && !sim.player.vehicle));
        m.unwatch(calls);
        for (const mk of marks) m.unmark(mk);
      } else {
        m.objective('Get in the delivery van');
        yield m.until(() => sim.player.vehicle === papers);
      }
      if (sim.player.vehicle === papers) {
        van = papers;
        ({ pallets, known } = yield* byTheGate(m, papers));
        if (!known) bonus(m, 'gone before they could count', 1500);
      } else ({ van, known } = yield* byTheWater(m));
      got.set(sim, pallets);
      m.checkpoint(AWAY);
    } else {
      van = m.spawnVehicle('van', -3606, 424, 0, WHITE);
      pallets = got.get(sim) ?? LOADED;
      m.objective('Get in the van');
      const mk = m.mark(van, 'The loaded van', 0xffd23d, 0);
      yield m.until(() => sim.player.vehicle === van);
      m.unmark(mk);
    }
    const { woman, look } = contactLook('whitlock');
    const beside = sim.world.findFreeSpot(scales.x, scales.z + 7, 0.4, 6) ?? scales;
    const who = putSomebody(m, 'whitlock', look, { ...beside, heading: Math.PI }, woman);
    yield* toTheScales(m, van, pallets, known);
    m.complete();
    yield* behindBlack(m, () => standHim(sim, { x: who.pos.x, z: who.pos.z - 2, heading: 0 }));
    yield* m.inPerson(
      [
        [WHITLOCK, 'A little over three tonnes. Of air. Do you know what I have on my form here, in my own hand? Empty.'],
        [WHITLOCK, 'Somebody has been copying my signature. Or I have been signing what I was told to. I should prefer the first. I shall look into it.'],
        [WHITLOCK, 'She sells it up on Mount Kestrel, at the lodge. Meet me at the tram, and we shall ask for the delivery notes.'],
      ],
      { at: { who, x: who.pos.x, z: who.pos.z, heading: who.heading }, car: van, gift: 'cash', fought: true },
    );
  },
};
