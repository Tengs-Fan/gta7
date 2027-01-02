// Pound for Pound: nobody stands under the steam clock, and the telephone in his coat rings. Isolde Finch wants a slip of paper
// for a weighmaster. The yard at Southbank is long and narrow with cranes across it: her people are behind everything in it,
// more of them come in by the lanes on either side, and the van for him has its engine on.

import type { Character, Vehicle } from '../entities';
import { aims, atHour, behindBlack, bonus, foes, rouse, scales, standHim, standing, sturdy, warden, WHITE } from './cedar';
import { cedarSpots } from './cedarSpots';
import { clearLeftovers } from './helpers';
import { hunt } from './hunt';
import { crashed, hunted, onTheWay, type Line } from './onTheWay';
import { contactLook } from './people';
import { clearPlaced, place } from './placed';
import { critic, letOut } from './rider';
import type { MissionCtx, MissionDef, Script } from './runner';
import { stopWalk, walkTo } from './walk';

const WHITLOCK = 'Ansel Whitlock';
const FINCH_PHONE = 'Isolde Finch (phone)';
const GUARD = 'Foreman';

/** In the yard; its first half taken; and with him beside the player. */
const YARD = 1;
const HALF = 2;
const FREE = 3;

/** The van leaves with him this long (s) after the far half of the yard has been reached. */
const LEAVES = 80;
/** In time by this much (s), and there is more in it. */
const EARLY = 35;
/** This near (m) him, with nobody left, the player has him free. */
const REACH = 2.6;

/** He is on his knees by the van until somebody gets to him. */
function captive(m: MissionCtx): Character {
  const { sim } = m;
  const { yard } = cedarSpots(sim.world);
  const { woman, look } = contactLook('whitlock');
  const c = m.spawnCharacter('mission', yard.held.x, yard.held.z, 'stand');
  c.contact = 'whitlock';
  c.woman = woman;
  c.appearance = look;
  c.heading = yard.held.heading;
  return c;
}

const keep = (m: MissionCtx, c: Character) =>
  m.watch(() => {
    const b = c.brain!;
    c.surrendered = true;
    b.mode = 'cower';
    b.modeTimer = 9;
    b.threat = null;
    c.moveSpeed = 0;
  });

/** From one end of the yard to the other. */
function* theYard(m: MissionCtx, who: Character, van: Vehicle): Script {
  const { sim } = m;
  const { yard } = cedarSpots(sim.world);
  const friends = scales(sim).down === 'with';
  const all: Character[] = [];
  const put = (at: ReadonlyArray<readonly [number, number]>, smg: number) => {
    const people = at.map(([x, z], i) => warden(m, x, z, Math.PI, i === smg ? 'smg' : 'pistol'));
    for (const c of people) c.brain!.accuracy = 0.24;
    all.push(...people);
    return people;
  };
  const keeper = warden(m, yard.keeper.x, yard.keeper.z, Math.PI, 'smg');
  const first = m.resume < HALF ? put(yard.first, 1) : [];
  const second = put(yard.second, 0);
  all.push(keeper);
  const clear = foes(m, all);
  let flank = 0;
  /** Two from one side, then two from the other. */
  const comeRound = (side: 0 | 1) => {
    const at = yard.flank[side]!;
    const two = put([[at.x, at.z - 1.2], [at.x, at.z + 1.2]], 0);
    for (const c of two) {
      // In by the lane, as far as its mouth, and then at him.
      c.brain!.homeX = -3496 + (side ? 11 : -11);
      c.brain!.homeZ = at.z;
    }
    rouse(m, two);
    flank++;
    m.call(...(friends ? (side ? RIGHT : LEFT) : side ? SHOUT_RIGHT : SHOUT_LEFT));
  };
  const before = (people: Character[]) => standing(people).length;
  const say = aims(m, () => (m.timer ? 'Stop them driving off with Whitlock' : "Fight your way through the yard. Get behind the vans, or go round by the side lanes"));
  const count = m.watch(() => {
    const n = standing(all).length;
    m.counter = `${n} LEFT`;
  });
  rouse(m, first);
  if (m.resume < HALF) {
    m.call(...OPEN);
    const join = m.watch(() => {
      if (flank === 0 && before(first) <= 2) comeRound(0);
    });
    yield m.until(() => before(first) === 0 && flank > 0 && standing(all).length <= second.length + 1);
    m.unwatch(join);
    m.checkpoint(HALF);
  }
  rouse(m, second);
  m.setTimer('THE VAN LEAVES', LEAVES, 'They drove off with Whitlock.');
  m.call(...ENGINE);
  van.controls.throttle = 0;
  const join = m.watch(() => {
    if (flank < 2 && before(second) <= 2) {
      flank = 1;
      comeRound(1);
      flank = 2;
      rouse(m, [keeper]);
    }
  });
  yield m.until(() => before(second) === 0 && flank === 2 && standing(all).length === 0 && sim.distToPlayer(who.pos.x, who.pos.z) < REACH && !sim.player.vehicle);
  const early = (m.timer?.endsAt ?? sim.time) - sim.time > EARLY;
  m.clearTimer();
  for (const id of [join, count]) m.unwatch(id);
  say();
  clear();
  m.counter = null;
  if (early) bonus(m, 'before the engine was warm', 1500);
}
const OPEN: Line = [GUARD, 'That is him! Nobody hit the envelope!'];
const ENGINE: Line = [GUARD, 'Get the old man into the van! We are leaving!'];
const LEFT: Line = [WHITLOCK, 'Kai! Two of them, in the lane on your right! West! I mean west!'];
const RIGHT: Line = [WHITLOCK, 'East lane! Two more! One of them is overweight!'];
const SHOUT_LEFT: Line = [GUARD, 'Round by Kiln Lane! Get behind him!'];
const SHOUT_RIGHT: Line = [GUARD, 'Keel Street side! Go, go!'];

/** Back to the clock with him. */
function* home(m: MissionCtx, who: Character): Script {
  const { sim } = m;
  const { yard, clock } = cedarSpots(sim.world);
  const car = m.spawnVehicle('sports', yard.car.x, yard.car.z, yard.car.heading, WHITE);
  const mk = m.mark(car, "The foreman's car", 0x3dd9ff, 0);
  const say = aims(m, () => (!sim.player.vehicle ? 'Get in a car with room for Whitlock' : !who.vehicle ? 'Stop for Whitlock' : sim.wanted.level > 0 ? 'Lose the cops first' : 'Take Whitlock to the steam clock'));
  place(m, who);
  const follows = m.watch(() => {
    if (who.vehicle) return;
    const v = sim.player.vehicle;
    const to = v ?? { pos: sim.playerPos(), heading: 0, halfW: 1, halfL: 0, speed: 0, passengers: [null] };
    const d = Math.hypot(to.pos.x - who.pos.x, to.pos.z - who.pos.z);
    if (v && v.passengers[0] === null && v.speed < 1.5 && d < v.halfL + 1.4) {
      stopWalk(sim, who);
      sim.seat(who, v, 1);
      m.unmark(mk);
    } else if (d > 2.6) walkTo(sim, who, to.pos.x - Math.cos(to.heading) * (to.halfW + 0.6), to.pos.z + Math.sin(to.heading) * (to.halfW + 0.6), d > 9 ? 4.6 : 2.6);
    else stopWalk(sim, who);
  });
  const chase = hunt(m);
  let drove = 0;
  let sent = 0;
  m.watch((dt) => {
    if (who.vehicle && who.vehicle.speed > 6) drove += dt;
    if (sent < 2 && drove > 5 + sent * 9 && chase.send(sent ? 'pickup' : 'sedan')) sent++;
  });
  yield m.until(() => !!who.vehicle);
  critic(m, who.vehicle!, who, {
    first: [
      [WHITLOCK, 'They asked me where the other slips are. I told them it was a matter of filing. They did not know what to do with that.'],
      [WHITLOCK, 'There is one for every ship. Six years. I signed what I was told to, and then I weighed it again at night, and wrote down what was so.'],
      [WHITLOCK, 'They are in the clock. Behind the third gear. It has run three minutes slow since March, and nobody in this city said a word.'],
    ],
    knock: [[WHITLOCK, 'That was a bollard. They are numbered, you know. That was forty-one.']],
    crash: [[WHITLOCK, 'I have been in a boot today, Kai. This is not better.']],
    steady: [[WHITLOCK, 'You indicate. I did not expect that you would indicate.']],
    when: [
      [() => chase.near(50), [WHITLOCK, 'White car. That is the one I was in. The heating does not work.']],
      [hunted(sim), [WHITLOCK, 'The police. Should we stop? No. I see that we should not stop.']],
      [crashed(sim), [WHITLOCK, 'I am still here.']],
    ],
  });
  yield* m.goTo(clock.x, clock.z, { radius: 15, label: 'The steam clock', maxSpeed: 3, hold: () => !who.vehicle || sim.wanted.level > 0 || chase.near(40) });
  say();
  m.unwatch(follows);
  chase.stop();
}

export const poundForPound: MissionDef = {
  id: 'pound_for_pound',
  title: 'Pound for Pound',
  giver: 'whitlock',
  reward: 16000,
  requires: ['dead_weight'],
  needs: 'tower',
  absent: true,
  blurb: 'Whitlock is not at his clock, and he is never not at his clock. Find out who has him.',
  retryAt: (world, resume) => (resume >= FREE ? { x: cedarSpots(world).yard.car.x, z: cedarSpots(world).yard.car.z - 4 } : resume === HALF ? { x: -3496, z: 650, heading: 0 } : resume === YARD ? cedarSpots(world).yard.arrive : undefined),
  *run(m) {
    const { sim } = m;
    const { yard, clock, hunter } = cedarSpots(sim.world);
    clearLeftovers(m);
    clearPlaced(m);
    sturdy(m);
    yield* atHour(m, 17, 18.6, 17.7);
    yield* m.intro([
      [FINCH_PHONE, 'Mr Navarro. You are looking at the clock. It is three minutes slow. Ansel would never allow that, so now you know that he is with me.'],
      [FINCH_PHONE, 'You have a slip of paper, and I have a weighmaster. Pound for pound you are getting the better of it. The rivet yard in Southbank. Come as you are.'],
    ]);
    m.givePlayer('smg', 180);
    sim.player.armor = Math.max(sim.player.armor, 80);
    if (m.resume < YARD) {
      sim.events.emit('message', { text: 'In the case of the clock: a submachine gun, a vest, and the keys of a very small car.', duration: 5 });
      // His own car stands round the corner for whoever comes on foot.
      m.spawnVehicle('compact', hunter.x, hunter.z, hunter.heading, 0x6f8f7a);
      const say = aims(m, () => (sim.wanted.level > 0 ? 'Lose the cops first' : 'Go to the rivet yard in Southbank'));
      const calls = onTheWay(m, {
        when: [[hunted(sim), [FINCH_PHONE, 'I can hear sirens. That is not very present of you.']]],
        chat: [
          [FINCH_PHONE, 'People ask me what is in the cans. Hope, Mr Navarro. Hope, and a slide, a barrel and a spring.'],
          [FINCH_PHONE, 'He talks about you. He says you never told a judge what was in the van. I said, darling, he never knew.'],
        ],
      });
      yield* m.goTo(yard.arrive.x, yard.arrive.z, { radius: 9, label: 'The rivet yard', hold: () => sim.wanted.level > 0 });
      say();
      m.unwatch(calls);
      m.checkpoint(YARD);
    }
    const who = captive(m);
    if (m.resume < FREE) {
      const kneels = keep(m, who);
      for (const v of yard.vans) m.spawnVehicle('van', v.x, v.z, v.heading, WHITE).controls.handbrake = true;
      const van = m.spawnVehicle('van', yard.away.x, yard.away.z, yard.away.heading, WHITE);
      yield* theYard(m, who, van);
      m.unwatch(kneels);
      who.surrendered = false;
      who.brain!.mode = 'stand';
      m.checkpoint(FREE);
      if (scales(sim).down === 'with') yield* m.say(WHITLOCK, 'Four minutes and some seconds. I counted. I was fairly sure you would come, and I do not often round up.');
      else yield* m.say(WHITLOCK, 'You came. I left you no reason to. I should like that noted somewhere.');
    }
    yield* home(m, who);
    m.complete();
    yield* behindBlack(m, () => {
      letOut(sim, who);
      standHim(sim, { x: clock.x, z: clock.z + 0.2 });
      who.pos.x = clock.x;
      who.pos.z = clock.z;
      who.heading = clock.heading;
    });
    yield* m.inPerson(
      [
        [WHITLOCK, 'There. Two hundred and eleven slips, one for every ship. It keeps time again. Listen to that.'],
        [WHITLOCK, 'With these she cannot sell a balloon. She will have worked that out by now. She will run, Kai. People who sell air always have a way out.'],
        [WHITLOCK, 'Bring a fast car tomorrow. I shall bring the forms.'],
      ],
      { at: { who, ...clock }, gift: 'envelope', fought: true, max: 26 },
    );
  },
};
