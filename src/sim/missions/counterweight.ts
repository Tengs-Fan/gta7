// Counterweight: up Mount Kestrel on the Sky Tram with the weighmaster, until it stands still over the pines and a friendly
// voice tells Kai who wrote the word that put him away. At the top her people wait. Then there is one car, a long way down,
// and a man at the lodge the player may take along, or leave there.

import { TRAM_STOPS } from '../../world/country/kestrelLift';
import { LIFT_ANGLE, TRACK } from '../../world/country/kestrelVenues';
import { KESTREL_LENGTH, kestrelPoint } from '../../world/country/kestrelRoute';
import { tramPoint } from '../../world/country/kestrelLift';
import type { Character, Vehicle } from '../entities';
import type { Sim } from '../sim';
import { aims, atHour, behindBlack, bonus, foes, rouse, standHim, standing, sturdy, uniform, warden, weigh, WHITE } from './cedar';
import { cedarSpots, tramBase } from './cedarSpots';
import { clearLeftovers } from './helpers';
import { downTheRoad, gunner, HAIRPINS, hunt, upTheRoad, type Hunt } from './hunt';
import { crashed, onTheWay, type Line } from './onTheWay';
import { contactLook } from './people';
import { clearPlaced, putSomebody } from './placed';
import { letOut } from './rider';
import type { MissionCtx, MissionDef, Script } from './runner';
import { stopWalk, walkTo } from './walk';

const WHITLOCK = 'Ansel Whitlock';
const WHITLOCK_PHONE = 'Ansel Whitlock (phone)';
const FINCH = 'Isolde Finch';
const FINCH_PHONE = 'Isolde Finch (phone)';

/** At the top with her people before him; and with none of them left. */
const TOP = 1;
const DOWN = 2;

/** Here on its way up (0..1) the tram stands still. */
const HALFWAY = 0.47;
/** Whitlock gets in with the car standing this near (m). */
const PICKS_UP = 11;
/** So far down the road (m from its top) without him, and he is left behind. */
const LEFT_AT = 150;

const PACE_NOTES: readonly Line[] = [
  [WHITLOCK, 'Hairpin left in one hundred metres. The sign says twenty. I have never seen it exceeded.'],
  [WHITLOCK, 'Hairpin right. A lorry of turnips went over here in nineteen eighty-four. I weighed what was left.'],
  [WHITLOCK, 'Last hairpin, to the left. Then the bridge. Brake now. Now would be the time.'],
];

/** In the cabin with him: Whitlock on the bench by the lower window, his back to the view. Stays there while the tram runs. */
function aboard(m: MissionCtx, who: Character): number {
  const { sim } = m;
  const [s, c] = [Math.sin(LIFT_ANGLE), Math.cos(LIFT_ANGLE)];
  return m.watch(() => {
    const job = sim.activities.job;
    if (job?.kind !== 'skyTram') return;
    const side = sim.activities.tram?.up ?? 1;
    const p = tramPoint(job.t, side * TRACK);
    const [lx, lz] = [-1.14 * side, 1.13];
    who.state = 'inFlight';
    who.onGround = true;
    who.sit = 1;
    who.pos.x = p.x + lx * c + lz * s;
    who.pos.y = p.y - 7 + 0.22;
    who.pos.z = p.z - lx * s + lz * c;
    who.vel.x = who.vel.y = who.vel.z = 0;
    who.heading = LIFT_ANGLE + (Math.PI / 2) * side;
  });
}

function* theTram(m: MissionCtx, who: Character): Script {
  const { sim } = m;
  const spots = cedarSpots(sim.world);
  m.tram = 'rides';
  m.objective('Board the Sky Tram with Whitlock');
  const mk = m.mark(spots.board, 'Sky Tram', 0xffd23d, 2);
  walkTo(sim, who, spots.board.x + 1.1, spots.board.z + 2.2, 1.7);
  m.offer = { label: 'Press E to ride the Sky Tram to Kestrel Lodge with Whitlock', ...spots.board, r: 3.2, accept: () => void sim.activities.boardTram('0') };
  yield m.until(() => sim.activities.job?.kind === 'skyTram');
  m.offer = null;
  m.unmark(mk);
  m.objective('');
  stopWalk(sim, who);
  const stays = aboard(m, who);
  const t = () => (sim.activities.job?.kind === 'skyTram' ? sim.activities.job.t : 1);
  yield* m.wait(3.5);
  yield* m.say(WHITLOCK, 'One does not lean out. One does not rock. Fifty-eight seconds to the top, and I have never known it late.');
  yield* m.say(WHITLOCK, 'I went back through my books. Six years ago, in March, there is a page in my hand that I do not remember writing.');
  yield m.until(() => t() > HALFWAY);
  m.tram = 'stands';
  sim.events.emit('message', { text: 'The Sky Tram has stopped.', duration: 3 });
  yield* m.wait(1.6);
  yield* m.say(WHITLOCK, 'This is not in the timetable.');
  yield* m.say(FINCH, 'Good evening, Mr Navarro. Good evening, Ansel. This is Isolde. Please do not rock the cabin, it upsets the air.');
  yield* m.say(FINCH, 'Six years ago a young man drove a van off my dock. The police asked the weighmaster what was in it. Tell him what you wrote, Ansel.');
  yield* m.say(WHITLOCK, 'Empty.');
  yield* m.say(FINCH, 'Empty. So you had stolen nothing, Kai, and would not say where you had taken it. They gave you six years for being rude about nothing.');
  yield* m.say(WHITLOCK, 'It is true. They told me it was a clerical matter. I have not slept on my left side since.');
  yield* m.say(FINCH, 'I do like honesty. Six of my people are at the top, and I am sending you up to them now. Breathe out, both of you.');
  m.tram = 'rides';
  yield* m.wait(1.2);
  yield* m.say(WHITLOCK, 'I took this out of one of her cans. It is not registered. I am handing it to you. That is the second thing I have done wrong in my life.');
  m.givePlayer('smg', 150);
  sim.player.armor = Math.max(sim.player.armor, 70);
  sim.events.emit('message', { text: 'Whitlock gives you a submachine gun.', duration: 3 });
  yield m.until(() => sim.activities.job?.kind !== 'skyTram');
  m.unwatch(stays);
  m.tram = null;
  ashore(sim, who);
}

/** Out of the cabin and down behind its rail. */
function ashore(sim: Sim, who: Character): void {
  const { exit } = cedarSpots(sim.world);
  const at = sim.world.findFreeSpot(exit.x + 2.6, exit.z + 1.2, 0.4, 4) ?? exit;
  who.state = 'normal';
  who.sit = 0;
  who.onGround = true;
  who.pos.x = at.x;
  who.pos.z = at.z;
  who.pos.y = TRAM_STOPS[1].y;
  who.heading = LIFT_ANGLE;
}

function* theLodge(m: MissionCtx, who: Character): Script {
  const { sim } = m;
  const { top } = cedarSpots(sim.world);
  const people = top.people.map(([x, z], i) => warden(m, x, z, 1.5, i % 3 === 1 ? 'smg' : 'pistol'));
  const clear = foes(m, people);
  rouse(m, people.slice(0, 4));
  const left = () => standing(people).length;
  // Two hold back until the others are down, and come round the far side of the cars.
  const later = m.watch(() => {
    if (left() <= 3) rouse(m, people.slice(4));
  });
  const say = aims(m, () => `Get rid of Finch's people at the lodge`);
  const count = m.watch(() => {
    m.counter = `${left()} LEFT`;
  });
  m.call(...DUCK);
  // He keeps his head down where he is.
  const hides = m.watch(() => {
    who.crouching = true;
    who.moveSpeed = 0;
  });
  yield m.until(() => left() === 0);
  for (const id of [later, count, hides]) m.unwatch(id);
  who.crouching = false;
  clear();
  say();
  m.counter = null;
}
const DUCK: Line = [WHITLOCK, 'I shall be behind this rail. It is rated for forty people. I have read the plate.'];

/** Down the mountain, with him or without. */
function* theRoad(m: MissionCtx, who: Character, car: Vehicle): Script {
  const { sim } = m;
  m.call(...ONE_CAR);
  let choice: 'with' | 'without' | null = null;
  const mk = [m.mark(car, "Finch's car", 0xffd23d, 0), m.mark(who, 'Whitlock: take him along', 0x3dd9ff, 0)];
  const s = () => upTheRoad(sim.playerPos().x, sim.playerPos().z);
  const driving = () => sim.player.vehicle?.driver === sim.player;
  let stood = 0;
  let asked = false;
  const waits = m.watch((dt) => {
    if (who.vehicle) return;
    const v = sim.player.vehicle;
    const d = v ? Math.hypot(v.pos.x - who.pos.x, v.pos.z - who.pos.z) : Infinity;
    stood = v && v.speed < 1.5 && d < PICKS_UP && v.passengers[0] === null ? stood + dt : 0;
    if (v && stood > 0.5) {
      const [dx, dz] = [Math.cos(v.heading) * -(v.halfW + 0.5), Math.sin(v.heading) * (v.halfW + 0.5)];
      if (d < v.halfL + 1.2) {
        stopWalk(sim, who);
        sim.seat(who, v, 1);
      } else walkTo(sim, who, v.pos.x + dx, v.pos.z + dz, 2.6);
    } else if (!v && Math.hypot(who.pos.x - car.pos.x, who.pos.z - car.pos.z) > 7) walkTo(sim, who, car.pos.x + 4, car.pos.z + 4, 2.2);
    else {
      stopWalk(sim, who);
      asked = true;
      who.heading = Math.atan2(sim.playerPos().x - who.pos.x, sim.playerPos().z - who.pos.z);
    }
  });
  const say = aims(m, () => (who.vehicle ? 'Drive down the mountain' : !driving() ? "Take Finch's car. Stop beside Whitlock to take him along, or leave him" : 'Stop beside Whitlock to take him along, or drive down without him'));
  const talk = onTheWay(m, { when: [[() => asked && m.time > 6, [WHITLOCK, 'I would understand it if you left me here. I have looked up the tram. It runs again at nine.']]] });
  yield m.until(() => {
    if (who.vehicle) choice = 'with';
    else if (driving() && s() < KESTREL_LENGTH - LEFT_AT) choice = 'without';
    return !!choice;
  });
  say();
  for (const id of [waits, talk]) m.unwatch(id);
  for (const k of mk) m.unmark(k);
  const along = choice === 'with';
  weigh(sim, { down: along ? 'with' : 'without' });
  if (!along) m.call(...LEFT);
  yield* descent(m, who, along);
}
const ONE_CAR: Line = [WHITLOCK, 'There is one car. I wrote that word, Mr Navarro. It is for you to say who sits in it.'];
const LEFT: Line = [WHITLOCK_PHONE, 'I see you have gone. No. Quite right. I should have done the same, with a form.'];

function* descent(m: MissionCtx, who: Character, along: boolean): Script {
  const { sim } = m;
  const { top } = cedarSpots(sim.world);
  const s = () => upTheRoad(sim.playerPos().x, sim.playerPos().z);
  const chase: Hunt = hunt(m);
  const from = s();
  let sent = 0;
  let worst = 0;
  m.watch(() => {
    // Two come after him from the lodge once he is round the first bend, and one waits across the road below.
    if (sent < 2 && from - s() > 40 + sent * 45) {
      const at = kestrelPoint(Math.min(KESTREL_LENGTH, s() + 62));
      const v = m.spawnVehicle(sent ? 'pickup' : 'sedan', at.x, at.z, at.heading + Math.PI, WHITE);
      crewed(m, v);
      chase.join(v);
      downTheRoad(m, v, sent ? 1.9 : -0.4);
      sent++;
    }
    if (sim.player.vehicle) worst = Math.max(worst, 1 - sim.player.vehicle.condition);
  });
  const block = kestrelPoint(430);
  const across = m.spawnVehicle('van', block.x + Math.cos(block.heading) * 1.9, block.z - Math.sin(block.heading) * 1.9, block.heading + Math.PI / 2 + 0.25, WHITE);
  const men = [-1, 1].map((k) => warden(m, across.pos.x + 2.4 * k, across.pos.z - 3, 0, 'smg'));
  const clear = foes(m, men);
  const wakes = m.watch(() => {
    if (sim.distToPlayer(across.pos.x, across.pos.z) < 75) rouse(m, men);
  });
  const said = HAIRPINS.map(([, b], i) => [() => s() < b + 125 && s() > b, PACE_NOTES[HAIRPINS.length - 1 - i]!] as const);
  const talk = onTheWay(m, {
    when: along
      ? [
          ...said,
          [() => chase.near(40), [WHITLOCK, 'Behind us. White, two up, no indicator. Shameful.']],
          [() => sim.distToPlayer(across.pos.x, across.pos.z) < 140, [WHITLOCK, 'There is a van across the road. There is room on the inside. I paced this road once. There is room.']],
          [crashed(sim), [WHITLOCK, 'I am quite all right. That was my good knee.']],
          [() => s() < 620, [WHITLOCK, 'I kept a second slip, you know. The true one. One always keeps a second slip. I put it where no one would look. Under the seat of your van.']],
        ]
      : [
          [() => chase.near(40), [FINCH_PHONE, 'You left him behind. I did wonder. People do get lighter, don\'t they, when they let go?']],
          [() => sim.distToPlayer(across.pos.x, across.pos.z) < 140, [FINCH_PHONE, 'There is a van across the road. I am telling you because I believe in kindness.']],
          [() => s() < 620, [WHITLOCK_PHONE, 'One thing, before they find me. I kept a second slip, with the true weight. It is under the seat of your van. The one you took.']],
        ],
  });
  const say = aims(m, () => (sim.player.vehicle ? 'Drive down the mountain and across Kestrel Bridge' : 'Get a car down the mountain, or walk'));
  yield* m.goTo(top.over.x, top.over.z, { radius: 9, label: 'Raven Head', maxSpeed: 20 });
  say();
  for (const id of [talk, wakes]) m.unwatch(id);
  clear();
  chase.stop();
  if (sim.player.vehicle && worst < 0.25) bonus(m, 'twenty, as the sign says', 1500);
  m.objective('');
  // The last of them does not follow over the bridge.
  for (const v of m.vehicles) if (v !== sim.player.vehicle && v.driver) v.controls.brake = 1;
  m.complete();
  if (along) {
    yield* behindBlack(m, () => {
      letOut(sim, who);
      standHim(sim, { x: top.over.x - 4, z: top.over.z + 7, heading: Math.PI / 2 });
      who.pos.x = top.over.x - 1.6;
      who.pos.z = top.over.z + 7;
      who.heading = -Math.PI / 2;
    });
    yield* m.inPerson(
      [
        [WHITLOCK, 'You might have left me there. I had already thought of what I would say to the barman.'],
        [WHITLOCK, 'Your van was never sold. She never sells a thing, she only stores it. It is on her ship, the Salt Finch, out beyond the lighthouse.'],
        [WHITLOCK, 'Three thousand one hundred kilos, Kai. With that slip I can say what I should have said. Come after dark. I am going to need a boat, and a lie down.'],
      ],
      { at: { who, x: who.pos.x, z: who.pos.z, heading: who.heading }, fought: true, max: 26 },
    );
  } else {
    yield* m.say(WHITLOCK_PHONE, 'They have let me go. I told them the lodge had no fire certificate, and they became quite nervous.');
    yield* m.say(WHITLOCK_PHONE, 'Your van was never sold. It is on her ship, the Salt Finch, out beyond the lighthouse. So is the slip. I shall wait by the clock, if you want it from me.');
  }
}

/** A driver and somebody with a gun. */
function crewed(m: MissionCtx, v: Vehicle): void {
  uniform(m.addDriver(v, 'gang', 'chase'));
  gunner(m, v);
}

export const counterweight: MissionDef = {
  id: 'counterweight',
  title: 'Counterweight',
  giver: 'whitlock',
  reward: 12000,
  requires: ['gross_weight'],
  needs: 'tower',
  at: tramBase,
  blurb: 'Ride the Sky Tram up Mount Kestrel with the weighmaster, and ask for the delivery notes.',
  retryAt: (world, resume) => (resume >= TOP ? cedarSpots(world).exit : undefined),
  *run(m) {
    const { sim } = m;
    const spots = cedarSpots(sim.world);
    clearLeftovers(m);
    clearPlaced(m);
    sturdy(m);
    yield* atHour(m, 16.5, 18.2, 17.2);
    yield* m.meet([
      [WHITLOCK, 'Punctual. Good. The lodge up there sells her air over the counter, and a counter has a drawer, and a drawer has delivery notes.'],
      [WHITLOCK, 'I shall simply ask for them. People are so rarely ready for a man who asks for the delivery notes.'],
    ]);
    m.away.add('whitlock');
    const { woman, look } = contactLook('whitlock');
    const who = putSomebody(m, 'whitlock', look, m.resume < TOP ? spots.base : spots.exit, woman);
    if (m.resume < TOP) {
      yield* theTram(m, who);
      m.checkpoint(TOP);
    } else {
      ashore(sim, who);
      m.givePlayer('smg', 150);
      sim.player.armor = Math.max(sim.player.armor, 70);
    }
    const car = m.spawnVehicle('sedan', spots.top.car.x, spots.top.car.z, spots.top.car.heading, WHITE);
    m.spawnVehicle('van', spots.top.cover.x, spots.top.cover.z, spots.top.cover.heading, WHITE);
    if (m.resume < DOWN) {
      yield* theLodge(m, who);
      m.checkpoint(DOWN);
    }
    yield* theRoad(m, who, car);
  },
};
