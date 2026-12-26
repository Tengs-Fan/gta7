// The Four O'Clock Van. Jo pins a photograph outside the kitchen. Across the ridge
// Kit is waiting in the passenger seat under a work light the Requins have commandeered.

import { FOUR_OCLOCK_ID, LANE, NOTICE_X } from '../../world/country/lanternLane';
import { CUTOFF, GENERATOR, MAST } from '../../world/country/passWatch';
import { toWorld } from '../../world/frame';
import type { StaticWorld } from '../../world/staticWorld';
import type { Objective } from '../activities';
import type { Vehicle } from '../entities';
import { KIT_LOOK } from '../nightTide';
import { NIGHT_TIDE_RED } from '../specs';
import type { Sim } from '../sim';
import type { PlayerView } from '../viewState';
import { clearLeftovers, secureCar, TIBURONES } from './helpers';
import { chasing, driveTail, markChasers } from './lou';
import { onTheWay, type Line } from './onTheWay';
import { LAMP_CIRCLE } from './patrol';
import { critic, letOut, rider } from './rider';
import type { MissionCtx, MissionDef, Script } from './runner';

const JO = 'Jo';
const PHONE = 'Jo (phone)';
const KIT = 'Kit';
const RADIO = 'Requins lookout';

export const VAN = { x: MAST.x, z: 78.2, heading: -Math.PI / 2 };
export const LAYBY = { x: -1360, z: 75, heading: -Math.PI / 2 };
export const DROP = { x: LANE.pacific.x, z: 113 };
// The second checkpoint is the last straight before Valley Loop. Keep the outcome
// in the runner's existing resume code so a late wreck never changes the quiet bonus.
export const PASS_EXIT = { x: -1736, z: 78.2, heading: VAN.heading };
const PASS = 1;
const DARK = 2;
const SLIPPED = 3;
const PURSUIT = 4;
const CLEAR = 5;
const SEEN = 0.55;
const DETECTED: Line = [RADIO, 'Someone at the red van. Get a car down there!'];
const POWER_OUT: Line = [PHONE, "The light's out. Go on, get in the van."];
const QUIET_BONUS = 500;
const INTACT_BONUS = 300;

/** Two choices still open in the cut, the way it ended thereafter. */
export type WatchState = 'sweeping' | 'dark' | 'alert' | 'slipped';
interface Rescue {
  state: WatchState;
  /** Local clock when the player threw the switch. Absent on a checkpoint restart. */
  cutAt?: number;
  van: Vehicle;
  lookout: Vehicle | null;
}
const attempts = new WeakMap<MissionCtx, Rescue>();
export const rescueOf = (m: MissionCtx | null) => m && attempts.get(m);

function notice(world: StaticWorld) {
  const { frame } = world.eastElm.get('358:N:1')!;
  return { ...toWorld(frame, NOTICE_X, 1.48), heading: frame.rot + Math.PI };
}

/** The switch and the photograph are used at arm's length. No permanent marker on the map. */
export function rescueOffer(sim: Sim, slot: PlayerView) {
  if (sim.multiplayer || slot.id !== 0 || slot.down || slot.controlLock || slot.character.state !== 'normal') return;
  const m = sim.missions.active;
  if (m) {
    const attempt = attempts.get(m);
    if (attempt?.state !== 'sweeping' || sim.distToPlayer(CUTOFF.x, CUTOFF.z) > 1.65) return;
    return { label: 'Press E to cut the power', accept() {
      attempt.state = 'dark';
      attempt.cutAt = sim.time;
      m.lamp = null;
      const { x, z } = GENERATOR;
      sim.events.emit('generatorCut', { x, y: sim.world.groundHeight(x, z) + 1.1, z });
    } };
  }
  if (sim.missions.opening || sim.missions.retryOffer() || slot.progress.hasDone(FOUR_OCLOCK.id)) return;
  if (!sim.world.eastElm.has('358:N:1')) return;
  const p = notice(sim.world);
  if (sim.distToPlayer(p.x, p.z) > 1.18) return;
  if (slot.wanted.level > 0) return { label: 'Lose the cops before helping Jo.' };
  if (sim.activities.busy) return { label: 'Finish your current job before helping Jo.' };
  return { label: "Press E to help Jo • The Four O'Clock Van", accept: () => sim.missions.start(FOUR_OCLOCK.id) };
}

/** Seven seconds between crossings leaves time to run in from the bank, open
 * the door and pull away. The circle on the ground is the one the lookout tests. */
function sweep(m: MissionCtx, rescue: Rescue, dt: number, height: number, began: number, exposure: number) {
  const { sim } = m;
  const p = sim.playerPos();
  const phase = (m.time - began) * Math.PI * 2 / 14;
  const x = VAN.x + 23 * Math.sin(phase);
  const z = VAN.z + 3 + 2 * Math.cos(phase);
  m.lamp = { x: MAST.x, z: MAST.z, y: height, atX: x, atY: 0.035, atZ: z };
  if (Math.hypot(p.x - x, p.z - z) < LAMP_CIRCLE) {
    exposure += dt;
  } else {
    exposure = Math.max(0, exposure - dt * 2);
  }
  const gunshot = sim.player.shotTimer > 0 && sim.distToPlayer(VAN.x, VAN.z) < 55;
  if (exposure >= SEEN || gunshot) {
    rescue.state = 'alert';
    m.lamp = null;
  }
  return exposure;
}

function* takeVan(m: MissionCtx, attempt: Rescue): Script {
  const { sim } = m;
  const { van } = attempt;
  const began = m.time;
  const height = sim.world.groundHeight(MAST.x, MAST.z) + MAST.height;
  let exposure = 0;
  let called = false;
  let aim: Objective | undefined;
  let optional: Objective | undefined;

  // The first pin is the GPS destination. Once aboard, never route a driver back up to
  // the switch. If they get out before clearing the beam, offer both choices again.
  function guide() {
    if (aim) m.unmark(aim);
    if (optional) m.unmark(optional);
    if (van.driver === sim.player) {
      aim = m.mark({ x: VAN.x - 70, z: 82 }, 'West to the valley', 0xffcd5a);
      m.objective('Clear the light • drive west out of the cut');
    } else {
      aim = m.mark(van, "Kit's van", 0xffcd5a);
      if (attempt.state === 'sweeping') {
        optional = m.mark(CUTOFF, 'Power switch • optional', 0x57e8d1, 1.3);
        m.objective("Cut the power on the north ridge or dodge the light. Take Kit's red van");
      } else {
        m.objective(attempt.state === 'alert' ? "They saw you! Get Kit's van out of the pass" : "Take the wheel of Kit's van");
      }
    }
  }
  guide();
  yield (dt) => {
    const driving = van.driver === sim.player;
    if (attempt.state === 'sweeping') {
      exposure = sweep(m, attempt, dt, height, began, exposure);
      m.counter = exposure ? 'IN THE LIGHT' : null;
      if (attempt.state === 'sweeping' && driving && sim.distToPlayer(VAN.x, VAN.z) > 32) {
        attempt.state = 'slipped';
        m.lamp = null;
      }
    }
    if (attempt.state !== 'sweeping' && !called) {
      called = true;
      m.counter = null;
      if (attempt.state === 'alert') m.call(...DETECTED);
      if (attempt.state === 'dark') m.call(...POWER_OUT);
      if (!driving) guide();
    }
    if (driving && called) return true;
    const routingToVan = !!aim?.vehicle;
    if (driving === routingToVan) guide();
    return false;
  };
  if (aim) m.unmark(aim);
  if (optional) m.unmark(optional);
  m.counter = null;
}

/** The lookout is parked on the shoulder before the player arrives. If the player takes
 * his car or puts it out of commission, no replacement materializes behind the van. */
function watchCar(m: MissionCtx, van: Vehicle): Vehicle {
  const car = m.spawnVehicle('muscle', van.pos.x + 46, 76, -1.43, TIBURONES);
  m.addDriver(car, 'gang', 'route');
  car.ai!.setDestination(car.pos.x, car.pos.z);
  return car;
}

function* bringHerHome(m: MissionCtx, attempt: Rescue): Script {
  const { van, state } = attempt;
  const { sim } = m;
  const car = state === 'alert' ? attempt.lookout : null;
  const crew = car?.driver?.role === 'gang' ? car.driver : null;
  const tailed = () => chasing(car, crew);
  if (car?.ai && tailed()) {
    car.ai.dest = null;
    car.ai.setPolicy('chase');
    car.ai.target = sim.player;
    // The lookout presses close in the hairpins but can't keep up with the Breadbox
    // at full throttle on the two long straights. Pulling over lets him sail by too.
    driveTail(m, car, 15, 23);
    markChasers(m, [car]);
  }
  const driving = () => van.driver === sim.player;
  let last = '';
  const update = () => {
    if (m.checkpointReached < DARK && driving() && van.pos.x <= PASS_EXIT.x) {
      m.checkpoint(state === 'dark' ? DARK : state === 'slipped' ? SLIPPED : tailed() ? PURSUIT : CLEAR);
    }
    const text = !driving() ? "Get back into Kit's van" : sim.wanted.level ? 'Lose the police'
      : tailed() ? (sim.distToPlayer(DROP.x, DROP.z) < 60 ? 'Stop under the lanterns • let the tail pass' : 'Lose the Requins • open up on the straights or pull over')
      : 'Pull over at Lantern Lane • Cedar Public Market';
    if (text !== last) {
      last = text;
      m.objective(text);
    }
    const lead = car && tailed() ? '   TAIL ' + Math.floor(sim.distToPlayer(car.pos.x, car.pos.z)) + ' m' : '';
    m.counter = 'VAN ' + Math.ceil(van.condition * 100) + '%' + lead;
  };
  const drive = m.watch(update);
  const kit = van.occupants().find((c) => c.contact === 'kit')!;
  critic(m, van, kit, {
    first: [
      tailed() ? [KIT, "See that green car? Give it some gas on the straight. Or pull over and I'll duck."]
        : state === 'alert' ? [KIT, "No sign of their driver. Go, while we've got the road to ourselves."]
        : state === 'slipped' ? [KIT, 'You timed that? I was counting along under the seat.']
        : [KIT, 'I heard the motor cut out and thought, that has to be somebody Jo sent.'],
      [KIT, "I turned my ankle on the bank. Take me to Lantern Lane, by the market."],
    ],
    when: [
      [() => sim.playerPos().x < -3048, [KIT, "West over the green bridge. Last block on the right. Look for the lanterns."]],
      [() => !!crew && !tailed() && sim.distToPlayer(DROP.x, DROP.z) > 80, [KIT, "I can't see them any more. You can let go of the wheel a little."]],
    ],
    knock: [[KIT, "That's a whole tray of eggs."]],
    crash: [[KIT, "Jo likes her tomatoes in a soup. I guess we're halfway there."]],
    steady: [[KIT, 'My sister kept every drawing I made her. I painted that fish on the van when I was eleven.']],
  });
  // Follow the van if the driver bails. On reboarding, keep the route to
  // the market even while the player is getting rid of the tail.
  for (;;) {
    if (!driving()) {
      const mark = m.mark(van, "Kit's van", 0xffcd5a);
      yield m.until(driving);
      m.unmark(mark);
    }
    const home = yield* m.goTo(DROP.x, DROP.z, {
      label: 'Lantern Lane', radius: 5, vehicle: van, maxSpeed: 1.8,
      abortIf: () => !driving(), hold: () => tailed() || sim.wanted.level > 0,
    });
    if (home) break;
  }
  m.unwatch(drive);
  secureCar(van);
  const intact = van.condition >= 0.8;
  if (state !== 'alert') m.reward += QUIET_BONUS;
  if (intact) m.reward += INTACT_BONUS;
  m.complete();
  // She steps out while the van is still stopped. The driver is free to leave
  // during the last exchange. The riders system hands her over to the night shift.
  letOut(sim, kit);
  kit.heading = Math.atan2(van.pos.x - kit.pos.x, van.pos.z - kit.pos.z);
  kit.regard = sim.player;
  m.counter = null;
  m.outro = { text: 'NIGHT TIDE NOODLES', sub: 'On the house • Lantern Lane, 7 PM to 3 AM', duration: 4 };
  yield* m.say(KIT, intact ? "Even the fish is still smiling. Tell my sister I'll be there at four." : "I'll get her there tomorrow, even if I have to take the bus.");
  yield* m.say(KIT, "Look for the lanterns after seven. You eat free here, all right?");
}

function* job(m: MissionCtx): Script {
  const { sim } = m;
  clearLeftovers(m);
  // The photograph on the noticeboard is there all day. Start the search after the missed pickup.
  if (sim.clock.hours < 19.5 && sim.clock.hours >= 3) {
    if (!m.retrying) {
      sim.events.emit('fade', { duration: 1.2 });
      sim.controlLock = 1.2;
      yield* m.wait(0.6);
    }
    sim.clock.set(19.5);
  }
  if (!m.resume) {
    m.objective('Find the red van in Coyote Pass');
    const story: Line[] = [
      [JO, "Kit drives in from Cedar Market with the leftovers. Four o'clock, every day."],
      [JO, "The Requins stopped her in Coyote Pass. Last thing I heard was her climbing over to the passenger side."],
      [JO, "I don't care about the food. Bring my little sister home."],
    ];
    if (!m.retrying) {
      for (const [speaker, line] of story) {
        const cook = sim.peds.elm?.cook;
        const near = cook && sim.distToPlayer(cook.pos.x, cook.pos.z) < 12;
        yield* m.say(near ? speaker : PHONE, line);
      }
    }
    const calls = onTheWay(m, {
      chat: [[PHONE, "It's an old red Breadbox. White stripe down the side, big fish on the door."]],
      when: [[() => sim.distToPlayer(VAN.x, VAN.z) < 520,
        [PHONE, 'Watch for their light. Follow the dirt road up the north bank to cut the power.']]],
    });
    const gate = m.mark(VAN, 'Coyote Pass', 0xffcd5a, 3);
    yield () => sim.distToPlayer(VAN.x, VAN.z) < 170;
    m.unmark(gate);
    m.unwatch(calls);
    m.checkpoint(PASS);
  }
  const driving = m.resume >= DARK;
  const at = driving ? PASS_EXIT : VAN;
  const van = m.spawnVehicle('van', at.x, at.z, at.heading, NIGHT_TIDE_RED);
  const kit = rider(m, van, 'kit', { ...KIT_LOOK });
  kit.height = KIT_LOOK.height * 1.8;
  kit.woman = true;
  kit.man = false;
  const state = !driving ? 'sweeping' : m.resume === DARK ? 'dark' : m.resume === SLIPPED ? 'slipped' : 'alert';
  const lookout = !driving || m.resume === PURSUIT ? watchCar(m, van) : null;
  const attempt: Rescue = { state, van, lookout };
  attempts.set(m, attempt);
  m.failIf(() => !van.drivable || van.removed || van.flipped || van.burning, "Kit's van is wrecked.");
  if (driving) {
    sim.seat(sim.player, van, 0);
    van.usedByPlayer = true;
  } else yield* takeVan(m, attempt);
  yield* bringHerHome(m, attempt);
}

export const FOUR_OCLOCK: MissionDef = {
  id: FOUR_OCLOCK_ID,
  title: "The Four O'Clock Van",
  giver: 'jo',
  byline: 'East Elm Kitchen',
  reward: 1200,
  requires: [],
  blurb: 'Find Kit under the lights of Coyote Pass and get her back to Cedar Harbour.',
  at: notice,
  retryAt: (_world, resume) => resume >= DARK ? PASS_EXIT : resume ? LAYBY : undefined,
  *run(m) {
    try {
      yield* job(m);
    } finally {
      m.lamp = null;
      m.counter = null;
    }
  },
};
