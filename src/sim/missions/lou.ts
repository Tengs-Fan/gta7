// Mama Lou's missions.

import { clamp, pointSegDist, wrapAngle } from '../../core/math';
import type { Objective } from '../activities';
import type { Character, Vehicle } from '../entities';
import type { Sim } from '../sim';
import { planRect } from '../../world/frame';
import { type Lane, laneDX, laneDZ, laneHeading, laneX, laneZ } from '../../world/roads';
import { guideOnFoot, secureCar, TIBURONES } from './helpers';
import { crashed, hunted, met, near, onTheWay, patrol, pileUp, prowler } from './onTheWay';
import { inviteMail } from '../letters/journey';
import { truckInTheYard } from '../ownCar';
import type { Gift, SceneOpts } from './people';
import type { MissionCtx, MissionDef, Script, Wait } from './runner';
import { missionSpots } from './spots';
import { UNSCRATCHED, waltsCar } from './walt';

const MAMA_LOU = 'Mama Lou';
const MAMA_LOU_PHONE = 'Mama Lou (phone)';
const BUYER = 'Buyer';

/** Ends a garage delivery: the player steps out on the sidewalk, Lou keeps the car and tells him what she thinks of it (`lines`), his money in her hand. */
function* handOver(m: MissionCtx, v: Vehicle | null, lines: ReadonlyArray<readonly [speaker: string, text: string]>, opts: SceneOpts = {}): Script {
  const sim = m.sim;
  // Lou's crew kills the fire the moment the car is accepted.
  secureCar(v);
  sim.controlLock = 1.4;
  sim.events.emit('fade', { duration: 1.4 });
  yield* m.wait(0.7);
  const spots = missionSpots(sim.world);
  if (sim.player.vehicle) sim.playerCtl.ejectPlayer(true);
  const p = sim.player;
  p.pos.x = spots.lou.x;
  p.pos.z = spots.lou.z;
  p.pos.y = sim.world.groundHeight(p.pos.x, p.pos.z);
  p.heading = spots.lou.heading;
  if (v && !v.removed) {
    // Park the delivered car neatly inside the garage.
    v.vel.x = 0;
    v.vel.z = 0;
    v.angVel = 0;
    v.pos.x = spots.louBay.x;
    v.pos.z = spots.louBay.z;
    v.heading = spots.lou.heading + Math.PI;
    v.controls.handbrake = true;
  }
  // (The screen is black: the scene is there when the light comes back.)
  yield* m.inPerson(lines, { car: v, gift: 'cash', ...opts });
}

/**
 * Drives a car into Lou's garage (`opts` as for goTo). Lou takes no car with the police after it, which would
 * follow it in and arrest the player during the hand-over: while he is wanted, getting there does not count
 * and the objective says to lose them first. Returns goTo's result.
 */
function* toLouGarage(m: MissionCtx, objective: string, opts: Parameters<MissionCtx['goTo']>[2]): Generator<Wait, boolean, undefined> {
  const sim = m.sim;
  const spots = missionSpots(sim.world);
  const wanted = () => sim.wanted.level > 0;
  let shown = '';
  const show = () => {
    const text = wanted() ? 'Lose the cops first' : objective;
    if (text === shown) return;
    shown = text;
    m.objective(text);
  };
  show();
  const watch = m.watch(show);
  try {
    return yield* m.goTo(spots.louBay.x, spots.louBay.z, { ...opts, area: planRect(spots.lou.frame, spots.lou.bay!), label: "Lou's garage", radius: 4, hold: wanted });
  } finally {
    m.unwatch(watch);
  }
}

/** A Requins car sent after the player from `minD`-`maxD` m away (out of his view when possible). */
export function sendChaser(m: MissionCtx, kind: 'muscle' | 'sedan', minD: number, maxD: number): Vehicle | null {
  const spot = m.laneSpotNear(minD, maxD);
  if (!spot) return null;
  const v = m.spawnDriver(kind, spot.lane, spot.s, 'gang', 'chase');
  v.color = TIBURONES;
  v.ai!.target = m.sim.player;
  return v;
}

/** Cars that gave up on the player (Hot Delivery's tail, lost for good). */
const calledOff = new WeakSet<Vehicle>();

/** The car is still after the player: in one piece, driven by the crew it was sent with, and not called off. */
export function chasing(v: Vehicle | null, crew: Character | null): boolean {
  return !!v && !!crew && !v.removed && v.drivable && v.driver === crew && crew.alive && !calledOff.has(v);
}

/** Red markers on cars sent after the player, each taken off once its car is out of the chase. */
export function markChasers(m: MissionCtx, cars: Vehicle[]): number {
  const crews = cars.map((v) => v.driver);
  const marks: Array<Objective | null> = cars.map((v) => m.markEnemy(v, 'Requins'));
  return m.watch(() => {
    cars.forEach((v, i) => {
      const mk = marks[i];
      if (mk && !chasing(v, crews[i] ?? null)) {
        m.unmark(mk);
        marks[i] = null;
      }
    });
  });
}

/** Hot Delivery's drop: the radius of its marker, and how far from its centre the buyer waits. */
const DROP_RADIUS = 4;
/**
 * Outside the marker by more than a car's reach (the corner of the biggest car but the bus, 3.1 m, plus
 * his own 0.4 m): no car with its centre in the marker, where the delivery counts, can touch him.
 */
const BUYER_FROM_DROP = DROP_RADIUS + 3.5;

/**
 * Where the buyer waits: beside the drop, to one side of the way the GPS leads in (its last leg comes
 * from the junction nearest the drop, see gpsRoute), so that a car driven into the marker that way
 * neither passes through him nor runs on into him. At today's drop, in a park with a road on each side,
 * that puts him on a diagonal: straight in from any of the four roads misses him too.
 */
function buyerSpot(sim: Sim, drop: { x: number; z: number }): { x: number; z: number } {
  const w = sim.world;
  const node = sim.roads.nearestNode(drop.x, drop.z);
  const road = Math.atan2(node.x - drop.x, node.z - drop.z);
  for (const off of [0, 0.35, -0.35, 0.7, -0.7]) {
    for (const side of [1, -1]) {
      const a = road + side * (Math.PI / 2 + off);
      const x = drop.x + Math.sin(a) * BUYER_FROM_DROP;
      const z = drop.z + Math.cos(a) * BUYER_FROM_DROP;
      if (w.isFree(x, z, 0.5) && w.waterDepth(x, z) <= -0.1) return { x, z };
    }
  }
  // Nowhere free at that distance (not so at today's drop): the nearest free spot to the first choice.
  const a = road + Math.PI / 2;
  const x = drop.x + Math.sin(a) * BUYER_FROM_DROP;
  const z = drop.z + Math.cos(a) * BUYER_FROM_DROP;
  return w.findFreeSpot(x, z, 0.5, 4) ?? { x, z };
}

/** Seconds the buyer waits: the drive by road at 10 m/s plus 15 s, kept within 60-100 s. */
function deliveryTime(sim: Sim, from: { x: number; z: number }, to: { x: number; z: number }): number {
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
  return Math.round(clamp(len / 10 + 15, 60, 100));
}

const wheels: MissionDef = {
  id: 'wheels',
  title: 'Wheels',
  giver: 'lou',
  reward: 500,
  requires: [],
  blurb: 'Mama Lou needs a car. Any car.',
  *run(m) {
    const spots = missionSpots(m.sim.world);
    const pp = m.sim.playerPos();
    // Away from her garage (the New Game opening), Lou calls instead, and he first sees her as he brings the car.
    const called = Math.hypot(pp.x - spots.lou.x, pp.z - spots.lou.z) > 15;
    // On the street by himself he need not look far: a man pulls up beside him and turns his back.
    const walt = called && !m.retrying && !m.sim.multiplayer && !m.sim.player.vehicle ? waltsCar(m, spots.louBay) : null;
    if (called) {
      yield* m.intro([
        [MAMA_LOU_PHONE, 'Kai Navarro! Six years inside and not one postcard. Welcome home, baby.'],
        [MAMA_LOU_PHONE, 'You need money, I need cars. Steal one and bring it to my garage in the Docks.'],
      ]);
    } else {
      yield* m.meet([
        [MAMA_LOU, 'Kai Navarro! Six years inside and you still walk like you own the street.'],
        [MAMA_LOU, "You need money, I need cars. Bring me one. Any car. I don't ask whose."],
      ]);
    }
    m.objective('Steal a car');
    let easy: Objective | null = null;
    yield m.until(() => {
      const there = walt?.car?.drivable && !walt.car.removed ? walt.car : null;
      if (there && !easy) easy = m.mark(there, 'An easy one', 0x3dd9ff);
      else if (!there && easy) {
        m.unmark(easy);
        easy = null;
      }
      return !!m.playerVehicle()?.drivable;
    });
    if (easy) m.unmark(easy);
    const walts = () => !!walt?.driven();
    const since = m.time;
    const wreck = pileUp(m, spots.louBay, 10);
    const calls = onTheWay(m, {
      when: [
        [() => !walts() && since < 60 && m.time > since + 2.5, [MAMA_LOU_PHONE, "That was quick. What did you get me? No, don't tell me. I like surprises."]],
        [() => !walts() && since >= 60 && m.time > since + 2.5, [MAMA_LOU_PHONE, 'Finally. I was about to go out and steal one myself.']],
        [hunted(m.sim), [MAMA_LOU_PHONE, "Sirens? Don't you bring sirens to my door. Shake them first."]],
        ...(walt?.calls ?? []),
        [met(m.sim, wreck, 95), [MAMA_LOU_PHONE, 'Two fools just kissed bumpers on your road, it is all over the scanner. Go round them, baby.']],
        [near(m.sim, spots.louBay, 110), [MAMA_LOU_PHONE, "That's you I hear? The door's open. Straight in, and mind my tool chest."]],
      ],
      chat: [
        [MAMA_LOU_PHONE, "I kept your room, you know. It's full of tires now, but I kept it."],
        [MAMA_LOU_PHONE, "They tore down half the old block while you were gone. You won't know the place."],
        [MAMA_LOU_PHONE, "Six years I've had nobody to shout at. You have no idea how quiet it gets."],
        [MAMA_LOU_PHONE, "Are you taking the scenic route? I made coffee when you called. It is soup now."],
      ],
      hush: walts,
    });
    // In the city with the tower, down Azur Ave: no longer, and it has the tower ahead for half the way.
    const { layout } = m.sim.world;
    const by = layout.sights.some((q) => q.id === 'tower') ? m.sim.roads.node(5, 8) : undefined;
    yield* toLouGarage(m, "Drive it into Lou's garage", { vehicle: 'any', maxSpeed: 5, by: by && { x: by.x, z: by.z } });
    m.unwatch(calls);
    m.complete();
    inviteMail(m.sim);
    const v = m.playerVehicle();
    if (v) m.vehicles.push(v);
    // (A moment later nobody would know what is under the sheet.)
    const truck = truckInTheYard(m.sim);
    const lines: Array<readonly [string, string]> = [];
    const gifts: Record<number, Gift> = {};
    if (called) lines.push([MAMA_LOU, 'Look at you. Six years, and still too thin. Come here where I can see you.']);
    if (v && v === walt?.car) {
      gifts[lines.length] = 'cake';
      if (v.condition >= UNSCRATCHED) lines.push([MAMA_LOU, "'Happy sixtieth, Walt.' Not a scratch on the car, and one piece gone from the cake. That was me."]);
      else lines.push([MAMA_LOU, "'Happy sixtieth, Walt.' I had a piece while you parked, baby. The man has taste."]);
    }
    const keys = lines.length;
    if (truck) {
      gifts[keys] = 'keys';
      lines.push([MAMA_LOU, 'And these are yours. Your old truck, six years under that sheet, and I started her up every Sunday.']);
    }
    lines.push([MAMA_LOU, "Not bad, baby. Not bad at all. Come see me again, I'll have real work."]);
    yield* handOver(m, v, lines, { gifts, max: 32, ...(truck ? { reveal: { car: truck, line: keys } } : {}) });
  },
};

/** Hot Delivery's tail starts this far (m) behind the player on his own road, in his mirrors. */
const TAIL_BACK_MIN = 40;
const TAIL_BACK_MAX = 70;
/** Its top speed against the car the player drives: it presses him, and flat out he pulls away. */
const TAIL_TOP = 0.95;
/** The gap (m) it keeps behind him while it sees him: close enough to press, too far to ram. */
const TAIL_GAP = 35;
/** It sees him within this distance (m) along a clear line of sight, and loses him after this long (s) out of it. */
const TAIL_SIGHT = 90;
const TAIL_BLIND = 0.8;
/** How hard (m/s² sideways) it takes a corner. */
const TAIL_CORNERING = 9;
/** Once it has lost him, it picks him up again only this close (m), and gives up after this long (s) without. */
const TAIL_REGAIN = 50;
const TAIL_GIVE_UP = 6;
/**
 * A tail does not sit behind its mark: with him stopped this long (s, under TAIL_STOPPED m/s) it drives on past
 * and is done, as one that will not be made does. Pulling over loses it too, at the clock's cost.
 */
const TAIL_PASS = 5;
const TAIL_STOPPED = 1.5;
/** The tail is on him while within this distance (m): the buyer does not deal with it in tow. */
const TAILED_DIST = 60;
/** With no tail in tow and the player this close (m) to him, the buyer has seen him and the clock stops. */
const BUYER_SEES = 55;
/** ...pulled up at the kerb or on foot: under this speed (m/s), not driving past. */
const BUYER_SLOW = 6;

/** The point `back` m behind `s` along `lane`, back through the lanes that lead straight on into it (null if none). */
function laneBehind(sim: Sim, lane: Lane, s: number, back: number): { lane: Lane; s: number } | null {
  let l = lane;
  let at = s - back;
  for (let hops = 0; at < 6 && hops < 4; hops++) {
    const prev = sim.roads.lanes.find((o) => o.to === l.from && o.turns.some((t) => t.to === l && t.kind === 'straight'));
    if (!prev) return null;
    at += prev.length;
    l = prev;
  }
  return at >= 6 && at <= l.length - 6 ? { lane: l, s: at } : null;
}

/** A Requins muscle car TAIL_BACK_MIN-TAIL_BACK_MAX m behind the player's car on his own road, or null. */
function sendTail(m: MissionCtx): Vehicle | null {
  const sim = m.sim;
  const v = sim.player.vehicle;
  if (!v) return null;
  const near = sim.roads.nearestLane(v.pos.x, v.pos.z, v.heading);
  // Under way down a lane, not pulling out across it: behind him on it is behind him on his road.
  if (near.dist > 3 || Math.abs(wrapAngle(v.heading - laneHeading(near.lane, near.s))) > 0.35) return null;
  for (let back = TAIL_BACK_MIN; back <= TAIL_BACK_MAX; back += 5) {
    const at = laneBehind(sim, near.lane, near.s, back);
    if (!at) continue;
    const x = laneX(at.lane, at.s);
    const z = laneZ(at.lane, at.s);
    // Never out of the air in front of a player who looks back.
    if (sim.isVisible(x, 1, z) || !sim.traffic.isClear(x, z, 9) || !sim.world.lineOfSight(x, v.pos.y + 1.2, z, v.pos.x, v.pos.y + 1.2, v.pos.z)) continue;
    // Nothing between it and him: a car queued in the way would hold it back out of the chase before it starts.
    if (sim.vehicles.some((o) => o !== v && !o.removed && pointSegDist(o.pos.x, o.pos.z, x, z, v.pos.x, v.pos.z) < 3.5)) continue;
    const tail = m.spawnDriver('muscle', at.lane, at.s, 'gang', 'chase');
    tail.color = TIBURONES;
    tail.ai!.target = sim.player;
    // Already rolling at his speed: it has been on his heels since the lot.
    const speed = Math.max(0, v.forwardSpeed);
    tail.vel.x = laneDX(at.lane, at.s) * speed;
    tail.vel.z = laneDZ(at.lane, at.s) * speed;
    return tail;
  }
  return null;
}

/**
 * Drives the tail as one: it keeps a gap behind the player while it sees him, no faster than TAIL_TOP of the
 * car he drives, so it never closes in to ram; out of his sight for TAIL_BLIND s it has lost him, and goes on as
 * its own lanes take it (straight on, or a turn it guesses) until it sees him again within TAIL_REGAIN m.
 */
export function driveTail(m: MissionCtx, tail: Vehicle, gap = TAIL_GAP, limit = Infinity): number {
  const sim = m.sim;
  const ai = tail.ai!;
  // Lane limits off, as a getaway driver takes them, and corners a little slower than he can (9 m/s² sideways
  // where the chase policy's 11 is a police driver's): a sharp turn taken at speed gains on it.
  ai.speedMul = 3;
  ai.cornering = TAIL_CORNERING / 3;
  let top = Math.min(limit, TAIL_TOP * (sim.player.vehicle?.spec.maxSpeed ?? tail.spec.maxSpeed));
  let seen = 0;
  let still = 0;
  let look = 0;
  let sees = true;
  let lost = false;
  // While it sees him it makes for the end of the lane he is on: the turns it takes are his. Out of his sight it goes
  // on along its own lanes, straight on or a turn it guesses, and the turn he took out of its sight is the one it misses.
  const ahead = { x: 0, z: 0 };
  let aheadNode = -1;
  const id = m.watch((dt) => {
    if (tail.ai !== ai || calledOff.has(tail)) return;
    const pv = sim.player.vehicle;
    if (pv) top = Math.min(limit, TAIL_TOP * pv.spec.maxSpeed);
    const p = sim.playerPos();
    const d = Math.hypot(p.x - tail.pos.x, p.z - tail.pos.z);
    look -= dt;
    if (look <= 0) {
      look = 0.25;
      sees = d < (lost ? TAIL_REGAIN : TAIL_SIGHT) && sim.world.lineOfSight(tail.pos.x, tail.pos.y + 1.2, tail.pos.z, p.x, p.y + 1.2, p.z);
    }
    seen = sees ? 0 : seen + dt;
    // The lane he is on, once he is down it: through a junction, where it would have to see which way he turns, it
    // goes on making for the junction, and takes its own way through it unless it sees him on his new road in time.
    const h = pv?.heading ?? sim.player.heading;
    const on = sim.roads.nearestLane(p.x, p.z, h);
    const down = on.dist < 3 && Math.abs(wrapAngle(h - laneHeading(on.lane, on.s))) < 0.35;
    if (sees && (down || lost)) {
      const node = sim.roads.nodes[on.lane.to]!;
      if (lost || node.id !== aheadNode) {
        lost = false;
        aheadNode = node.id;
        ahead.x = node.x;
        ahead.z = node.z;
        ai.target = sim.player;
        ai.dest = ahead;
        ai.resetPath();
      }
    } else if (!sees && !lost && seen > TAIL_BLIND) {
      lost = true;
      aheadNode = -1;
      ai.target = null;
      ai.dest = null;
      ai.resetPath();
    }
    const ps = pv ? Math.max(0, pv.forwardSpeed) : 0;
    still = !lost && (pv?.speed ?? 0) < TAIL_STOPPED ? still + dt : 0;
    if ((lost && seen > TAIL_GIVE_UP) || still > TAIL_PASS) {
      // Lost for good, or driving on past him: the delivery is clear of them. They keep the chase's driving (round
      // whatever stands in the way) on no one's trail.
      calledOff.add(tail);
      ai.target = null;
      ai.dest = null;
      ai.maxSpeed = top;
      ai.resetPath();
      m.unwatch(id);
      sim.events.emit('message', { text: lost ? 'You lost the tail.' : 'The tail drove on past you.', duration: 3 });
      return;
    }
    ai.maxSpeed = lost ? top : clamp(ps + (d - gap) * 0.6, 0, top);
  });
  return id;
}

const delivery: MissionDef = {
  id: 'delivery',
  title: 'Hot Delivery',
  giver: 'lou',
  reward: 1200,
  requires: ['wheels'],
  blurb: 'Pick up a package in Midtown and get it to Hillcrest. Fast.',
  *run(m) {
    const sim = m.sim;
    const spots = missionSpots(sim.world);
    const pick = spots.packagePickup;
    const drop = spots.packageDrop;
    // The parcel waits in the parking lot, the buyer beside the drop, facing it.
    const parcel = m.spawnParcel(pick.x, pick.z);
    const at = buyerSpot(sim, drop);
    const buyer = m.spawnCharacter('mission', at.x, at.z, 'stand');
    buyer.heading = Math.atan2(drop.x - at.x, drop.z - at.z);
    const deal = m.failIf(() => buyer.removed || !buyer.alive, 'The buyer is dead.');
    yield* m.meet(
      [
        [MAMA_LOU, "One of my boys dropped a package in a Midtown parking lot. Don't ask what's in it."],
        [MAMA_LOU, 'Buyer waits in Hillcrest. He gets nervous, he walks. Move it!'],
      ],
      { gift: 'note', insert: 2 },
    );
    const cruiser = patrol(m, pick, 14);
    const there = onTheWay(m, {
      when: [
        [hunted(sim), [MAMA_LOU_PHONE, 'Police? For a package pickup? Lose them before you go near that lot.']],
        [crashed(sim), [MAMA_LOU_PHONE, 'What was that? If you crash before you even have it, baby, I do not want to know.']],
        [met(sim, cruiser, 75), [MAMA_LOU_PHONE, "There's a patrol car sniffing round there. Drive like your grandmother is in the back."]],
        [near(sim, pick, 90), [MAMA_LOU_PHONE, 'That should be the lot. In and out, baby. Nobody saw you, you saw nobody.']],
      ],
      chat: [
        [MAMA_LOU_PHONE, 'My boy ran when he saw a shark tattoo. So keep your eyes open around there.'],
        [MAMA_LOU_PHONE, 'The buyer has no name, and neither do you. That is how everybody stays friends.'],
        [MAMA_LOU_PHONE, 'Midtown used to be all car lots. Now it is coffee. Nobody ever stole a coffee for me.'],
      ],
    });
    const collectGuide = guideOnFoot(m, pick, 'Collect the package', 'Get out of the car and collect the package');
    const mk = m.mark(pick, 'Package', 0x3dd9ff, 1.5);
    yield m.until(() => !parcel.active || parcel.removed);
    m.unwatch(there);
    m.unwatch(collectGuide);
    m.unmark(mk);
    m.setTimer('DELIVERY', deliveryTime(sim, pick, drop), 'The buyer walked.');
    // The Requins saw the pickup: a car comes after the package, on his road behind him once he drives off (a player
    // who runs the 200 m has none: a car sent after a man on foot can only run him down). The buyer won't deal with it
    // in tow.
    let tail: Vehicle | null = null;
    let crew: Character | null = null;
    let marks = -1;
    let drive = -1;
    const tailed = () => chasing(tail, crew) && sim.distToPlayer(tail!.pos.x, tail!.pos.z) < TAILED_DIST;
    const deliver = 'Deliver the package to Hillcrest';
    const handIn = 'Hand the package to the buyer';
    let handing = false;
    m.objective(deliver);
    let losing = false;
    let clear = 0;
    const lose = m.watch((dt) => {
      if (!tail) {
        if ((sim.player.vehicle?.speed ?? 0) > 8) tail = sendTail(m);
        if (tail) {
          crew = tail.driver;
          marks = markChasers(m, [tail]);
          drive = driveTail(m, tail);
        }
      }
      const near = tailed();
      clear = near ? 0 : clear + dt;
      if (near && !losing) {
        losing = true;
        m.objective('Lose the tail');
      } else if (losing && (clear > 1.5 || !chasing(tail, crew))) {
        losing = false;
        m.objective(handing ? handIn : deliver);
      }
      // Within sight of the buyer with no tail in tow: he has seen the car, and waits for the package.
      const slow = (sim.player.vehicle?.speed ?? 0) < BUYER_SLOW;
      if (!handing && !losing && m.timer && slow && sim.distToPlayer(drop.x, drop.z) < BUYER_SEES) {
        handing = true;
        m.clearTimer();
        m.objective(handIn);
      }
    });
    const calls = onTheWay(m, {
      when: [
        [() => losing, [MAMA_LOU_PHONE, "Those are Requins behind you! Lose them. The buyer won't open his door to a parade."]],
        [() => !!tail && !losing, [MAMA_LOU_PHONE, "That's my driver. Now go, he keeps looking at his watch."]],
        [crashed(sim), [MAMA_LOU_PHONE, 'Careful! That package is worth more than the car.']],
        [hunted(sim), [MAMA_LOU_PHONE, 'Now the police too? The clock is still running, baby.']],
        [near(sim, drop, 100), [MAMA_LOU_PHONE, 'He is in the park up there, the nervous one. Be polite.']],
      ],
      chat: [[MAMA_LOU_PHONE, "Up the hill, baby. Where the lawns are, that's where the money is."]],
    });
    yield* m.goTo(drop.x, drop.z, { radius: DROP_RADIUS, label: 'Buyer', hold: tailed });
    m.unwatch(calls);
    m.complete();
    // Delivered: what happens to the buyer now is his own business.
    m.clearFail(deal);
    m.unwatch(lose);
    if (marks >= 0) m.unwatch(marks);
    if (drive >= 0) m.unwatch(drive);
    m.clearTimer();
    // He takes it himself, if he is still in a state to.
    if (buyer.alive && !buyer.removed && buyer.state === 'normal' && buyer.brain?.mode === 'stand') {
      buyer.heading = Math.atan2(sim.playerPos().x - buyer.pos.x, sim.playerPos().z - buyer.pos.z);
      buyer.talk = { speaks: true, to: sim.player, gives: null };
      yield* m.say(BUYER, 'You are late. No, you are early. Even my watch is nervous. Give it here.');
      buyer.talk = null;
    }
    yield* m.say(MAMA_LOU_PHONE, "Buyer's happy, I'm happy. Here's your cut.");
  },
};

/** Repo Man: delivered below this condition, Lou pays REPO_SCRAP_PAY of the reward. */
const REPO_CONDITION = 0.5;
const REPO_SCRAP_PAY = 0.6;

const repo: MissionDef = {
  id: 'repo',
  title: 'Repo Man',
  giver: 'lou',
  reward: 2500,
  requires: ['delivery'],
  blurb: 'Steal a Nightjar GT from the Requins and bring it to Lou.',
  *run(m) {
    const sim = m.sim;
    const spots = missionSpots(sim.world);
    yield* m.meet([
      [MAMA_LOU, 'The Requins owe me a car: a red Nightjar GT, parked in Westside with three of them babysitting it.'],
      [MAMA_LOU, 'Take this. Bring the car back without too many holes in it.'],
    ], { gift: 'gun' });
    m.givePlayer('pistol', 72);
    const car = m.spawnVehicle('sports', spots.repoCar.x, spots.repoCar.z, spots.repoCar.heading, 0xc0392b);
    for (const g of spots.repoGuards) m.spawnCharacter('gang', g.x, g.z, 'guard', 'pistol');
    const wreck = m.failIf(() => car.destroyed || car.removed || car.inWater, 'The Nightjar was wrecked.');
    // The car's condition on the HUD while he drives it, as Showroom Condition shows it, and what it costs in the objective.
    const condition = m.watch(() => {
      m.counter = sim.player.vehicle === car ? `NIGHTJAR CONDITION ${Math.round(car.condition * 100)}%` : null;
    });
    const scrap = Math.round(m.def.reward * REPO_SCRAP_PAY);
    const bring = `Bring the Nightjar to Lou's garage (below ${Math.round(REPO_CONDITION * 100)}% she pays $${scrap.toLocaleString('en-US')})`;
    // Whenever the player is out of the Nightjar, point back at it instead of at the garage.
    let stolen = false;
    let chasers = -1;
    const theirs = prowler(m, spots.repoCar, 14);
    let calls = onTheWay(m, {
      when: [
        [hunted(sim), [MAMA_LOU_PHONE, 'I sent you for a car, not for a parade. Lose the police first.']],
        [met(sim, theirs, 80), [MAMA_LOU_PHONE, "If it's painted teal, it's theirs. They don't know your face yet. Keep it that way."]],
        [near(sim, spots.repoCar, 95), [MAMA_LOU_PHONE, 'You should see the lot by now. Three of them, and none of them went to finishing school.']],
      ],
      chat: [
        [MAMA_LOU_PHONE, 'That Nightjar was my down payment on a quiet life. I want it back.'],
        [MAMA_LOU_PHONE, 'The Requins used to mend fishing nets. Now they mend nothing and break everything.'],
        [MAMA_LOU_PHONE, 'You remember how to use that thing I gave you? Good. Try to remember not to.'],
      ],
    });
    for (;;) {
      if (sim.player.vehicle !== car) {
        const mk = m.mark(car, 'Nightjar GT', stolen ? 0x3dd9ff : 0xff3b3b);
        m.objective(stolen ? 'Get back in the Nightjar' : 'Steal the Nightjar GT');
        yield m.until(() => sim.player.vehicle === car);
        m.unmark(mk);
        stolen = true;
      }
      if (chasers < 0) {
        const taken = m.time;
        // The theft does not go unnoticed: two more Requins cars come for the Nightjar.
        const cars = [sendChaser(m, 'muscle', 100, 160), sendChaser(m, 'sedan', 100, 160)].filter((v): v is Vehicle => !!v);
        chasers = markChasers(m, cars);
        m.unwatch(calls);
        calls = onTheWay(m, {
          when: [
            [() => cars.length > 0 && m.time > taken + 3, [MAMA_LOU_PHONE, "Their whole clubhouse just emptied out. They're coming for you, baby. Don't stop."]],
            [crashed(sim), [MAMA_LOU_PHONE, 'Was that my paint? Tell me that was not my paint.']],
            [hunted(sim), [MAMA_LOU_PHONE, 'Sharks and sirens, all in one evening. Lose the sirens before you come here.']],
            [near(sim, spots.louBay, 120), [MAMA_LOU_PHONE, "I can hear her from here! Bring her in, the door's open."]],
          ],
          chat: [
            [MAMA_LOU_PHONE, "How does she sound? No, don't tell me. Hold the phone up to the engine."],
            [MAMA_LOU_PHONE, 'Second gear sticks when she is cold. Everything good in this town sticks a little.'],
            [MAMA_LOU_PHONE, 'Do you know what they were going to do with her? Paint her teal. Teal, Kai.'],
          ],
        });
      }
      const delivered = yield* toLouGarage(m, bring, { vehicle: car, maxSpeed: 5, abortIf: () => sim.player.vehicle !== car });
      if (delivered) break;
    }
    // Lou pays less for a battered car (set before complete, which pays it).
    const delivered = car.condition;
    if (delivered < REPO_CONDITION) m.reward = scrap;
    m.unwatch(condition);
    m.unwatch(calls);
    m.counter = null;
    m.complete();
    // Lou has the car now: whatever happens to it afterwards is her problem.
    m.clearFail(wreck);
    yield* handOver(m, car, [
      [MAMA_LOU, delivered < REPO_CONDITION ? 'You call this a delivery? I pay for cars, not scrap. Less money.' : "Look at that paint. You're my favorite now."],
      [MAMA_LOU, "A friend of mine, Dex Moreau, wants to meet you. Moreau Tower, downtown. Be nice to him."],
    ]);
  },
};

export const LOU: MissionDef[] = [wheels, delivery, repo];
