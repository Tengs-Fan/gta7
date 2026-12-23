// Last Call, the finale: out of the impound lot with the sergeant's ledger and three stars that will not go away, over the
// causeway, where Lou closes the road behind him with a bus, past Dex's crate, which wants the helicopter over it, through
// the sheriff's roadblock into Las Lomas Valley, and, with nobody left behind him, down to the lake in the last of the light.

import type { Character, Vehicle } from '../entities';
import type { Sim } from '../sim';
import { SHERIFF_COLOR, type VehicleKind } from '../specs';
import { COUNTY_JUNCTIONS, inValley, PASS_Z } from '../../world/country';
import type { Lane } from '../../world/roads';
import { makeBrain } from '../brains';
import { ROADBLOCK_LEVEL, ROADBLOCK_REMOVE_FAR, type Roadblock } from '../roadblocks';
import { registerSystem } from '../systems';
import { bennySpared } from './benny';
import type { ContactId } from './contacts';
import { crateUp, ROCKET } from './fireworks';
import { clearLeftovers, curbCar, getIn, guideOnFoot, pinWanted, secureCar } from './helpers';
import { onTheWay, type Line } from './onTheWay';
import { contactLook } from './people';
import type { MissionCtx, MissionDef, Script, Wait } from './runner';
import { chapter2Spots } from './spots';

const VERA = 'Vera Salgado';
const VERA_PHONE = 'Vera Salgado (phone)';
const LOU = 'Mama Lou';
const LOU_PHONE = 'Mama Lou (phone)';
const DEX = 'Dex Moreau';
const DEX_PHONE = 'Dex Moreau (phone)';
const BENNY_PHONE = 'Benny Two-Tone (phone)';

/** The stars the impound alarm pins the player at, until he is in Las Lomas Valley. */
export const LAST_CALL_STARS = 3;
/**
 * Vera's getaway car, a Thunderhoof (it takes a ram at 0.95 of the damage a car of its health does, the Nightjar GT at
 * 1.3: the getaway bot came through the pinned drive in 11 runs of 16 in the one, 10 in the other).
 */
const GETAWAY: VehicleKind = 'muscle';
/** A helicopter farther than this (m) from the player as he comes through the pass is replaced by one over the valley. */
const HELI_LEFT_BEHIND = 400;
/** West of this he is out of the city, whichever bridge he took. */
const COUNTY_EAST = -860;

/** What a retry starts from: the getaway car, the highway past the causeway, the valley with the police behind him, and without. */
const OUT = 1;
const OVER = 2;
const VALLEY = 3;
const QUIET = 4;

// --- the light -----------------------------------------------------------------

/** The job starts in the afternoon and gets to the lake in the evening, however long he takes over it. */
const STARTS_AT = 14.6;
const RETRY_AT: readonly number[] = [STARTS_AT, 16.6, 17.3, 18.1, 18.3];
const ALARM_BY = 16.8;
const BREAK_OUT_BY = 18.1;
const LAKE_BY = 18.65;

/** Lets the day run on to `by` and no further, `hurry` or in its own time; faster the farther off it is. */
function dusk(m: MissionCtx, by: number, hurry = true): number {
  const { clock } = m.sim;
  return m.watch((dt) => clock.set(Math.min(by, clock.hours + (hurry ? (Math.max(0, by - clock.hours) * dt) / 45 : 0))));
}

// --- the people who are out there ----------------------------------------------

/** Those the job put somewhere (at the wheel, by the crate, at the lake): they stay as they are until nobody sees them go. */
interface Placed {
  c: Character;
  m: MissionCtx;
}
const placed = new WeakMap<Sim, Placed[]>();
const GONE_BEYOND = 90;

/** One of the three, away from their own place: no harm comes to them there either (their `contact` is set). */
function place(m: MissionCtx, who: ContactId, at: { x: number; z: number; heading: number }): Character {
  const { sim } = m;
  const { woman, look } = contactLook(who);
  const c = sim.spawnCharacter('mission', at.x, at.z, look);
  c.contact = who;
  c.woman = woman;
  c.heading = at.heading;
  c.owner = 'mission';
  c.persistent = true;
  c.brain = makeBrain('stand');
  c.brain.homeX = at.x;
  c.brain.homeZ = at.z;
  let all = placed.get(sim);
  if (!all) placed.set(sim, (all = []));
  all.push({ c, m });
  return c;
}

registerSystem({
  id: 'lastCall',
  slot: 'afterMissions',
  update(sim) {
    const all = placed.get(sim);
    if (!all) return;
    for (let i = all.length - 1; i >= 0; i--) {
      const { c, m } = all[i]!;
      // Their part is over with the job, or, in it, once he is on his way from them.
      const over = sim.missions.active !== m;
      if (!c.removed && sim.distToPlayer(c.pos.x, c.pos.z) > (over ? GONE_BEYOND : 380) && !sim.isVisible(c.pos.x, c.pos.y + 1, c.pos.z)) sim.removeCharacter(c);
      if (c.removed) all.splice(i, 1);
      else if (!c.vehicle && c.brain && c.state === 'normal') {
        c.brain.mode = 'stand';
        c.moveSpeed = 0;
      }
    }
  },
});

// --- Lou's bus -----------------------------------------------------------------

/** It is there once he is this near (m) on the causeway, and swings once he is this far past its front. */
const BUS_WITHIN = 260;
const BUS_LETS_BY = 5;
/** Across the road in this long (s). */
const BUS_SWING = 1.5;
/** No police car comes round by another way for this long (s) at most; sooner once he is past Dex's crate. */
const SHUT_FOR = 75;

const THERE_YOU_ARE: Line = [LOU_PHONE, 'There you are! I see you, baby. Go on, go past me, go past me!'];
const NOBODY_BEHIND: Line = [LOU_PHONE, 'Nobody behind you? I am closing it anyway, baby. I got dressed for this.'];
const BUS_STOPS_THEM: Line = [LOU_PHONE, 'Oh no! My bus! Officer, it just died, right across the whole bridge!'];
const ONE_GOT_BY: Line = [LOU_PHONE, 'Oh no, my bus! It just died, officer! Kai, baby, one of them got past me. That one is yours.'];

/**
 * Mama Lou stands with a city bus by the kerb at the causeway's far end, two vans of hers already on the pavements.
 * When he is past her she pulls it across all four lanes, and whoever is behind him stays behind it.
 */
function lousBus(m: MissionCtx): (dt: number) => void {
  const { sim } = m;
  const at = chapter2Spots(sim.world).causeway;
  const kerb = at.z + 6;
  let bus: Vehicle | null = null;
  let across = -1;
  let done = false;
  let stopped = 0;
  let called = false;
  let wrongWay = false;
  let after: Line[] = [];
  let quiet = 0;
  for (const side of [-1, 1]) m.spawnVehicle('van', at.x + 1.5, at.z + side * 11.2, side > 0 ? 0 : Math.PI, 0xe8e4da);
  const put = (v: Vehicle, t: number) => {
    // From the kerb a quarter turn to the left: the curve's ends are the lane's way and straight across the road.
    const u = t * t * (3 - 2 * t);
    const [x0, z0, x1, z1] = [at.x - 9, kerb, at.x, at.z - 0.2];
    const a = 1 - u;
    v.pos.x = a * a * x0 + 2 * u * a * x1 + u * u * x1;
    v.pos.z = a * a * z0 + 2 * u * a * z0 + u * u * z1;
    v.heading = Math.PI / 2 + (Math.PI / 2) * Math.min(1, u * 1.1);
  };
  return (dt) => {
    const pp = sim.playerPos();
    quiet = m.speaking ? 0 : quiet + dt;
    if (quiet > 0.4 && after.length > 0) m.call(...after.shift()!);
    if (!bus) {
      const onBridge = pp.x < at.x + BUS_WITHIN && pp.x > at.x && Math.abs(pp.z - at.z) < 15;
      if (!onBridge) {
        // Over the Southgate Bridge, or across the water.
        if (!wrongWay && pp.x < COUNTY_EAST) {
          wrongWay = true;
          after = [[LOU_PHONE, 'You took the other bridge? I am sitting across four lanes for nobody, baby!']];
        }
        return;
      }
      bus = m.spawnVehicle('bus', at.x - 9, kerb, Math.PI / 2, 0x86211c);
      const lou = place(m, 'lou', { x: bus.pos.x, z: bus.pos.z, heading: 0 });
      sim.seat(lou, bus, 0);
      return;
    }
    if (bus.removed) return;
    // (It is to stand there, whatever runs into it.)
    bus.health = bus.spec.health;
    bus.burning = false;
    bus.controls.handbrake = across !== 0;
    if (!called && pp.x < at.x + 170) {
      called = true;
      m.call(...THERE_YOU_ARE);
    }
    if (across < 0) {
      if (pp.x > at.x - 9 - bus.halfL - BUS_LETS_BY || pp.x < at.x - 200) return;
      across = 0;
      bus.hornTimer = 1.2;
      // Whoever has the road to stop stops; the ones on his bumper are through before it is shut.
      sim.police.shutUntil = sim.time + SHUT_FOR;
    }
    if (across < BUS_SWING) {
      across = Math.min(BUS_SWING, across + dt);
      const { x, z } = bus.pos;
      const h = bus.heading;
      put(bus, across / BUS_SWING);
      bus.vel.x = (bus.pos.x - x) / dt;
      bus.vel.z = (bus.pos.z - z) / dt;
      bus.angVel = (bus.heading - h) / dt;
      if (across >= BUS_SWING) bus.vel.x = bus.vel.z = bus.angVel = 0;
    } else {
      put(bus, 1);
      bus.vel.x = bus.vel.z = bus.angVel = 0;
    }
    let past = 0;
    for (const v of sim.police.chasers()) {
      if (v.pos.x < at.x - 1) {
        if (sim.distToPlayer(v.pos.x, v.pos.z) < 160) past++;
        continue;
      }
      if (across < BUS_SWING && v.pos.x - at.x < Math.max(0, -v.vel.x) * 0.5) continue;
      // Up to the bus, side by side and one behind the other.
      const n = stopped++;
      sim.police.standDown(v, at.x + 7 + 7 * Math.floor(n / 3), at.z + ((n % 3) - 1) * 4);
    }
    if (across < BUS_SWING || done) return;
    done = true;
    sim.events.emit('message', { text: 'Lou has closed the causeway. Nobody is coming after you that way.', duration: 4 });
    after = past > 0 && stopped > 0 ? [ONE_GOT_BY] : stopped > 0 ? [BUS_STOPS_THEM] : [NOBODY_BEHIND];
  };
}

// --- Dex's crate ---------------------------------------------------------------

/** The helicopter counts as over it this close (m) to it, and it goes up after so long (s) of that. */
const CRATE_OVER = 45;
const CRATE_HOLD = 4;
/** What is left of the helicopter's 1600 HP: it flies, trailing smoke, and has had enough. */
const HELI_LEFT = 420;

const BY_THE_BEND: Line = [DEX_PHONE, 'Do you see me by the bend? Keep that helicopter over my crate. Four seconds. I am a man of precision.'];
const NO_HELICOPTER: Line = [DEX_PHONE, 'No helicopter? Then I have carried a crate of gunpowder up a road for the exercise.'];
const DROVE_PAST: Line = [DEX_PHONE, 'You drove past it. I am looking at the crate. The crate is looking at me.'];
const HAPPY_NEW_YEAR: Line = [DEX_PHONE, 'Happy New Year, officers! It is not even December!'];

const COLORS = [ROCKET.gold, ROCKET.red, ROCKET.green, ROCKET.pink, ROCKET.blue, ROCKET.violet];

/**
 * Dex waits by the highway's last bend with a crate of the Tiburones' fireworks on a pickup. He lights it once the police
 * helicopter, which is wherever the player is, has been over it for CRATE_HOLD s; it turns for home and none comes back.
 * `pass` is the mark of the way out, which gives the ring its place on the GPS until then.
 */
function dexsCrate(m: MissionCtx, onward: () => void): (dt: number) => void {
  const { sim } = m;
  const at = chapter2Spots(sim.world).crate;
  let truck: Vehicle | null = null;
  let ring: ReturnType<MissionCtx['mark']> | null = null;
  let held = 0;
  let lit = false;
  let told = false;
  let near = false;
  let missed = false;
  let quiet = 0;
  const over = () => {
    if (ring) m.unmark(ring);
    ring = null;
    m.counter = null;
    // The sheriff's deputies come round by the other road from here on.
    sim.police.shutUntil = Math.min(sim.police.shutUntil, sim.time + 3);
    onward();
  };
  return (dt) => {
    const pp = sim.playerPos();
    if (lit) return;
    quiet = m.speaking ? 0 : quiet + dt;
    if (!truck) {
      if (pp.x > COUNTY_EAST) return;
      truck = m.spawnVehicle('pickup', at.x, at.z, at.heading, 0x1f4e79);
      place(m, 'dex', { x: at.x - 1.5, z: at.z - 3.4, heading: at.heading });
      ring = m.mark(at, "Dex's crate", 0xff4fc3, CRATE_OVER * 0.8);
      // First on the GPS.
      m.markers.splice(m.markers.indexOf(ring), 1);
      m.markers.unshift(ring);
      m.objective(`Keep the helicopter over Dex's crate for ${CRATE_HOLD} seconds, or drive on to Coyote Pass`);
      return;
    }
    if (truck.removed || truck.destroyed) {
      if (ring) over();
      return;
    }
    const heli = sim.helis.find((h) => !h.destroyed && !h.removed);
    const d = Math.hypot(pp.x - at.x, pp.z - at.z);
    if (!told && d < 420 && (quiet > 1.2 || d < 90)) {
      told = true;
      if (heli) m.call(...BY_THE_BEND);
      else m.call(...NO_HELICOPTER);
    }
    near ||= d < 70;
    if (near && !missed && d > 150) {
      missed = true;
      if (!m.speaking) m.call(...DROVE_PAST);
      over();
    }
    const above = !!heli && Math.hypot(heli.pos.x - at.x, heli.pos.z - at.z) < CRATE_OVER;
    held = above ? held + dt : Math.max(0, held - dt * 0.5);
    if (held > 0 || (d < 90 && heli)) m.counter = `HELICOPTER OVER THE CRATE ${Math.floor(held)}/${CRATE_HOLD}`;
    else if (!missed) m.counter = null;
    if (!heli || held < CRATE_HOLD) return;
    lit = true;
    over();
    crateUp(m, { x: truck.pos.x + 1.2, y: truck.pos.y + 1.4, z: truck.pos.z }, heli, COLORS, () => {
      heli.health = Math.min(heli.health, HELI_LEFT);
      sim.police.heliOrder = 'gone';
      sim.events.emit('message', { text: 'The helicopter has had enough. It is not coming back.', duration: 4 });
    });
    m.call(...HAPPY_NEW_YEAR);
  };
}

// --- the pass ------------------------------------------------------------------

/**
 * The sheriff's roadblock goes up on a spot in Coyote Pass once the player is this close (m) to it, out of his sight
 * (320 m off, see Sim.isVisible): farther off than ROADBLOCK_REMOVE_FAR it would be taken down again at once.
 */
const PASS_BLOCK_NEAR = ROADBLOCK_REMOVE_FAR - 20;
/** The stretch of the Pass Road's way in (m along it from the Coyote T) the roadblock stands on: inside the cut. */
const PASS_BLOCK_FROM = 90;
const PASS_BLOCK_TO = 200;

/**
 * The county's part of the way: the sheriff's deputies joining once he is out of the city and there is a way round to him
 * (the county's units are theirs, see PoliceSystem.placeUnit), and their roadblock across the Pass Road inside the cut,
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
    if (!county && pp.x < COUNTY_EAST && sim.time >= sim.police.shutUntil) {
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

// --- the script ----------------------------------------------------------------

/** The box out of the impound lot, the alarm, and into a car. */
function* theBox(m: MissionCtx): Script {
  const sim = m.sim;
  const spots = chapter2Spots(sim.world);
  const ev = spots.evidence;
  const box = m.spawnParcel(ev.x, ev.z);
  const car = m.spawnVehicle(GETAWAY, spots.getaway.x, spots.getaway.z, spots.getaway.heading, 0x1c1c1c);
  const mk = m.mark(ev, 'Evidence box', 0x3dd9ff, 1.5);
  const guide = guideOnFoot(m, ev, 'Steal the evidence box from the SAPD impound lot', 'Get out of the car and grab the evidence box');
  const began = sim.time;
  const day = dusk(m, ALARM_BY, false);
  // The alarm goes as he walks into the lot: the stars come before the box does, and stay while he is there.
  let alarm = false;
  const calls = onTheWay(m, {
    when: [
      [() => !alarm && sim.time - began > 8, [LOU_PHONE, 'Kai, baby. When you come out of there, come over the causeway. You will see a bus. Do not ask whose.']],
      [() => !alarm && sim.time - began > 30, [DEX_PHONE, 'There is one crate the Tiburones never found. I will be on the highway with it, before the pass. Bring me something to point it at.']],
      [() => !alarm && sim.time - began > 60, [VERA_PHONE, 'The sergeant reads that ledger every night before he sleeps. Tonight he will have to count sheep.']],
    ],
  });
  const alarmWatch = m.watch(() => {
    if (alarm || sim.distToPlayer(ev.x, ev.z) > 30) return;
    alarm = true;
    pinWanted(sim, LAST_CALL_STARS);
    sim.events.emit('message', { text: 'The impound alarm is ringing!', duration: 3 });
  });
  yield m.until(() => !box.active || box.removed);
  for (const w of [guide, alarmWatch, calls, day]) m.unwatch(w);
  m.unmark(mk);
  if (!alarm) pinWanted(sim, LAST_CALL_STARS);
  yield* getIn(m, car, 'Thunderhoof', "Get to Vera's Thunderhoof outside the lot (or any car)");
  m.checkpoint(OUT);
}

/** Out to the valley. The alarm holds the stars until he is there, whichever way he gets there (the pass, or over the ridge). */
function* breakOut(m: MissionCtx): Script {
  const sim = m.sim;
  const { police } = sim;
  const mk = m.mark(chapter2Spots(sim.world).passMouth, 'Coyote Pass', 0xffd23d, 6);
  const objective = () => m.objective(`Break out to Las Lomas Valley through Coyote Pass (the alarm keeps ${LAST_CALL_STARS} stars on you until then)`);
  objective();
  if (m.resume < OVER) sim.events.emit('message', { text: 'Head west over the Magnolia Causeway and out through Coyote Pass. Past the pass they cannot hold you.', duration: 5 });
  const watches = [
    dusk(m, BREAK_OUT_BY),
    ...(m.resume < OVER ? [m.watch(lousBus(m))] : []),
    m.watch(dexsCrate(m, objective)),
    m.watch(passBeats(m)),
    m.watch(() => {
      if (sim.playerPos().x > COUNTY_EAST - 40) return;
      m.checkpoint(OVER);
      // Out here there is nothing to hide him from the helicopter, but for Dex.
      if (police.heliOrder === 'free') police.heliOrder = 'up';
    }),
  ];
  yield m.until(() => {
    const pp = sim.playerPos();
    return inValley(pp.x, pp.z);
  });
  for (const w of watches) m.unwatch(w);
  m.markers.length = 0;
  m.unmark(mk);
  m.counter = null;
  m.checkpoint(VALLEY);
  police.shutUntil = -Infinity;
  sim.wanted.floor = 0;
  // Seen going through: the time he spent out of their sight under the alarm does not count towards losing them.
  sim.wanted.setLevel(Math.max(sim.wanted.level, LAST_CALL_STARS));
  // The helicopter that chased him out of the city is left far behind by any fast car (it cruises at 30 m/s): it goes,
  // and the police send one up over the valley in its place (PoliceSystem, 150 m from where he is). After Dex's crate
  // there is none to send.
  if (police.heliOrder === 'up') police.heliOrder = 'free';
  const heli = police.heliOrder === 'free' && sim.helis.some((h) => !h.destroyed && !h.removed);
  for (const h of sim.helis) if (!h.destroyed && !h.removed && sim.distToPlayer(h.pos.x, h.pos.z) > HELI_LEFT_BEHIND && !sim.isVisible(h.pos.x, h.pos.y, h.pos.z)) h.removed = true;
  sim.events.emit('message', { text: `Through the pass: the alarm cannot hold them now${heli ? ', but a helicopter is up over the valley' : ''}. The Pass Road is the only way in or out. Lose them.`, duration: 6 });
}

/** Nobody behind him any more: down to the lake in the last of the light, the radio on, where the three of them wait. */
function* toTheLake(m: MissionCtx): Generator<Wait, { vera: Character; lou: Character; dex: Character }, undefined> {
  const sim = m.sim;
  const { lake, lakeside } = chapter2Spots(sim.world);
  const [fx, fz] = [Math.sin(lakeside.heading), Math.cos(lakeside.heading)];
  const beside = (k: number) => ({ x: lakeside.x + fz * k, z: lakeside.z - fx * k, heading: lakeside.heading });
  m.spawnVehicle('van', -1851, -267.5, 1.9, 0xe8e4da);
  m.spawnVehicle('sedan', -1845, -283, -1.2, 0x17191c);
  const people = { vera: place(m, 'vera', lakeside), lou: place(m, 'lou', beside(1.2)), dex: place(m, 'dex', beside(-1.2)) };
  const began = sim.time;
  const calls = onTheWay(m, {
    when: [
      [() => sim.time - began > 3, [VERA_PHONE, 'There is nobody behind you. Come down to the lake, Kai. Take your time.']],
      ...(bennySpared(sim)
        ? ([
            [() => sim.time - began > 16, [BENNY_PHONE, 'Kai? It is Benny. I drive a school bus now, up north. Nobody asks me anything. They are all eight.']],
            [() => sim.time - began > 18, [BENNY_PHONE, 'She will open that book tonight. When you get to my name, I want you to know I am sorry. That is all.']],
          ] as const)
        : []),
    ],
  });
  const text = () => (sim.wanted.level > 0 ? 'Lose the cops first' : 'Drive down to the dock on Lake Lomas');
  const show = m.watch(() => {
    if (m.objectiveText !== text()) m.objective(text());
  });
  m.objective(text());
  yield* m.goTo(lake.x, lake.z, { radius: 9, label: 'Lake Lomas', maxSpeed: 5, hold: () => sim.wanted.level > 0 });
  m.unwatch(show);
  m.unwatch(calls);
  return people;
}

/** The last scene: three people he worked for, a book, and the one page of it that is about him. */
function* thePage(m: MissionCtx, { vera, lou, dex }: { vera: Character; lou: Character; dex: Character }): Script {
  const sim = m.sim;
  const { lakeside } = chapter2Spots(sim.world);
  secureCar(sim.player.vehicle);
  sim.controlLock = 1.2;
  sim.events.emit('fade', { duration: 1.2 });
  yield* m.wait(0.6);
  if (sim.playerDown) return;
  if (sim.player.vehicle) sim.playerCtl.ejectPlayer(true);
  const p = sim.player;
  p.pos.x = lakeside.x + Math.sin(lakeside.heading) * 1.6;
  p.pos.z = lakeside.z + Math.cos(lakeside.heading) * 1.6;
  p.pos.y = sim.world.groundHeight(p.pos.x, p.pos.z);
  p.heading = lakeside.heading + Math.PI;
  yield* m.inPerson(
    [
      [LOU, 'Look at him. Not a scratch on you, baby. My bus has a police car in it.'],
      [DEX, 'My crate is gone as well. It was the most beautiful money I ever burned.'],
      [VERA, 'Eleven years of names. The sergeant wrote down everyone he ever bought, and what they cost him.'],
      [VERA, 'Page forty-one. Navarro, six years. Somebody sold you to him, Kai. For four hundred dollars.'],
      bennySpared(sim)
        ? [VERA, 'Benny Two-Tone. And you put him on a bus. I have been in this business a long time, and I did not see that coming.']
        : [VERA, 'Benny Two-Tone. There is a line through his name now. I will not ask you about it, and nobody else will either.'],
      [VERA, 'The rest of this book belongs to me. This page was never in it.'],
    ],
    { at: { who: vera, ...lakeside }, guests: [{ c: lou, name: LOU }, { c: dex, name: DEX }], gift: 'page', max: 50 },
  );
  yield* m.say(LOU, 'Come on, baby. The coffee is getting cold.');
}

function* finale(m: MissionCtx): Script {
  const sim = m.sim;
  const spots = chapter2Spots(sim.world);
  clearLeftovers(m);
  for (const { c, m: of } of placed.get(sim) ?? []) if (of !== m && !c.removed) sim.removeCharacter(c);
  if (!m.retrying) {
    // It is an afternoon's work, and ends in the evening.
    sim.controlLock = 1.2;
    sim.events.emit('fade', { duration: 1.2 });
    yield* m.wait(0.6);
  }
  sim.clock.set(RETRY_AT[m.resume] ?? STARTS_AT);
  yield* m.meet(
    [
      [VERA, 'The sergeant keeps a ledger: every payment, every name. Mine too. It sits in an evidence box in the impound lot by SAPD Central.'],
      [VERA, 'The moment you touch it the whole station comes out. Take the rifle, grab the box, and lose them.'],
    ],
    { gift: 'gun' },
  );
  m.givePlayer('rifle', 180);
  sim.player.armor = 100;
  if (m.resume < OUT) yield* theBox(m);
  else {
    // With the ledger, and the alarm still ringing: a car at the hotel door, or out on the highway, the causeway shut
    // behind him. In the valley, one on the Pass Road, with the police on their way in after him or gone.
    const at = m.resume === OUT ? undefined : m.resume === OVER ? spots.overCauseway : spots.passMouth;
    const car = curbCar(m, GETAWAY, 0x1c1c1c, at);
    if (m.resume <= OVER) pinWanted(sim, LAST_CALL_STARS);
    else if (m.resume === VALLEY) sim.wanted.setLevel(LAST_CALL_STARS);
    if (m.resume === OVER) sim.police.shutUntil = sim.time + SHUT_FOR;
    yield* getIn(m, car, 'Thunderhoof', 'Get in the Thunderhoof');
  }
  if (m.resume < VALLEY) yield* breakOut(m);
  dusk(m, LAKE_BY);
  if (m.resume < QUIET) {
    m.objective('Lose the cops in Las Lomas Valley');
    yield m.until(() => sim.wanted.level === 0);
    m.checkpoint(QUIET);
    // "You lost the cops." first.
    yield* m.wait(2);
  }
  const people = yield* toTheLake(m);
  m.complete();
  yield* thePage(m, people);
}

export const lastCall: MissionDef = {
  id: 'last_call',
  title: 'Last Call',
  giver: 'vera',
  reward: 15000,
  requires: ['big_score', 'rush_hour'],
  blurb: "Steal the sergeant's ledger from the SAPD impound lot, break out through Coyote Pass and lose the police in Las Lomas Valley.",
  // Beside the car a retry starts with; from the beginning and the getaway, at Vera's door.
  retryAt(world, resume) {
    return resume >= VALLEY ? chapter2Spots(world).passResume : resume === OVER ? chapter2Spots(world).overResume : undefined;
  },
  outro: { text: 'THE END', sub: 'San Azura answers to Vera Salgado, and to you', duration: 6 },
  *run(m) {
    const { police } = m.sim;
    // However it ends (passed, failed or abandoned: the runner returns the script), the police are their own again.
    police.passOnly = true;
    try {
      yield* finale(m);
    } finally {
      police.passOnly = false;
      police.shutUntil = -Infinity;
      police.heliOrder = 'free';
    }
  },
};
