// Two short jobs taken up inside a shop (shops.ts), with E on foot. The dinner run: a diner's counter hands out
// DINNERS plates to carry, one door at a time, each to whoever ordered it, waiting on the pavement; what a customer pays
// falls as the plate cools. The tip: a gun shop's seller names a shop whose till is full; hold it up before the money is
// collected, lose the police, and he pays the bag's worth again when it is shown to him. Single player only, as the
// other jobs with a counter of their own are.

import { formatMoney } from '../../core/math';
import type { Place } from '../../world/shops';
import { makeBrain } from '../brains';
import type { Character } from '../entities';
import type { Marker } from '../interactions';
import { robbable, serving, speakFor } from '../shops';
import type { Sim } from '../sim';
import type { StaticWorld } from '../../world/staticWorld';
import { activityRecords } from './records';
import { releaseCharacter } from './shared';
import type { ActivityDef, ActivityHost, Objective } from './types';

export const MP_NO_PLACE_JOB = 'This work is single-player only.';
export const DINNERS = 3;
/** A plate pays this much ($) stone cold, and up to DINNER_TIP more hot; the whole run DINNER_BONUS on top. */
export const DINNER_BASE = 40;
export const DINNER_TIP = 80;
export const DINNER_BONUS = 100;
/** How near the player must come to hand it over (m): on foot, or from a car (or a bike) at a stop. */
const HAND = 2.2;
const HAND_CAR = 5.5;
/** The seller's shops are at least and at most this far off (m), and the money is there for this long: seconds, and seconds a metre. */
const TIP_FROM = 120;
const TIP_TIME = 90;
const TIP_PACE = 1 / 7;

export interface DinnerJob {
  kind: 'dinner';
  /** Whose plate is next, and how many have been handed over. */
  who: Character | null;
  name: string;
  index: number;
  /** Seconds until it is stone cold, of how many. */
  timer: number;
  full: number;
  earned: number;
}

export interface TipJob {
  kind: 'tip';
  shop: Place;
  /** The gun shop of the seller who named it. */
  from: Place;
  timer: number;
  /** Dollars out of the till, 0 until it is robbed. */
  take: number;
  /** The police are still about: he will not have the player in. */
  hot: boolean;
  /** He is in the shop he has to go to. */
  there: boolean;
}

declare module './types' {
  interface JobKinds {
    dinner: DinnerJob;
    tip: TipJob;
  }
}

/** Where the two jobs are taken up: at each diner's till, and by the shelf in each gun shop. */
export function jobMarkers(world: StaticWorld, label?: string): Marker[] {
  return world.places.list.flatMap((p): Marker[] => {
    const base = { radius: 0.75, color: 0xf2c94c, ref: String(p.index), indoors: true, kind: 'placeJob' as const };
    if (p.spec.kind === 'diner') return [{ ...base, id: `${p.spec.id}:dinner`, x: p.pay.x, z: p.pay.z, label: label ?? 'Press E to carry out the dinner orders' }];
    if (p.spec.kind === 'guns') return [{ ...base, id: `${p.spec.id}:tip`, x: p.goods[3]!.x, z: p.goods[3]!.z, label: label ?? 'Press E to ask the seller about work' }];
    return [];
  });
}

/** Whether the job at a shop's marker is to be had now. */
export function placeJobOpen(sim: Sim, place: Place): boolean {
  return !sim.multiplayer && !sim.activities.busy && !sim.missions.active && serving(sim, place);
}

const heat = (j: DinnerJob): number => Math.max(0, j.timer / j.full);

function nextDinner(host: ActivityHost, j: DinnerJob): boolean {
  const { sim } = host;
  const at = sim.playerPos();
  const pt = sim.world.walk.randomPointNear(sim.rng, at.x, at.z, 120, 300);
  if (!pt) return false;
  const c = sim.spawnCharacter('civilian', pt.x, pt.z);
  c.owner = 'mission';
  c.persistent = true;
  c.missionTag = 'dinner';
  c.brain = makeBrain('stand');
  j.who = c;
  j.name = sim.world.zoneName(pt.x, pt.z);
  j.timer = j.full = Math.round(45 + Math.hypot(pt.x - at.x, pt.z - at.z) / 6);
  return true;
}

export const dinnerActivity: ActivityDef<DinnerJob> = {
  kind: 'dinner',
  onFoot: true,
  toggleEndText: 'Dinner run called off.',
  canStart: () => false,
  prompt: () => null,

  start(host, _slot, _vehicle, arg) {
    const place = host.sim.world.places.list[Number(arg)];
    if (!place || !placeJobOpen(host.sim, place)) return false;
    const j: DinnerJob = { kind: 'dinner', who: null, name: '', index: 0, timer: 0, full: 1, earned: 0 };
    if (!nextDinner(host, j)) return false;
    host.job = j;
    speakFor(host.sim, place, 'orders', host.slot.tag);
    host.sim.events.emit('big', { text: 'DINNER RUN', sub: `${DINNERS} plates: the hotter, the bigger the tip`, style: 'title', duration: 3 });
    host.say(`Plate 1 of ${DINNERS}: someone hungry in ${j.name}. Any ride will do.`, 4);
    return true;
  },

  update(host, j, dt) {
    const { sim } = host;
    j.timer -= dt;
    const c = j.who!;
    let said = '';
    if (c.removed || !c.alive || c.brain?.mode !== 'stand') {
      // Dead, or running from something: nobody pays for that one.
      said = 'That customer has lost their appetite.';
      if (!c.removed) releaseCharacter(c);
    } else {
      const p = sim.player;
      const at = sim.playerPos();
      const d = Math.hypot(at.x - c.pos.x, at.z - c.pos.z);
      c.hailTimer = d < 40 ? 1 : 0;
      if (d < 40) c.heading = Math.atan2(at.x - c.pos.x, at.z - c.pos.z);
      if (p.vehicle ? p.vehicle.speed > 1.5 || d > HAND_CAR : !p.onFoot || d > HAND) return;
      const pay = DINNER_BASE + Math.round(DINNER_TIP * heat(j));
      sim.progress.addMoney(pay);
      sim.events.emit('money', { amount: pay });
      j.earned += pay;
      said = heat(j) > 0.6 ? `Still steaming. ${formatMoney(pay)}.` : heat(j) > 0 ? `Lukewarm will do. ${formatMoney(pay)}.` : `Stone cold: no tip. ${formatMoney(pay)}.`;
      activityRecords(sim.progress).dinnersServed++;
      c.hailTimer = 0;
      releaseCharacter(c);
    }
    j.who = null;
    j.index++;
    if (j.index < DINNERS) {
      if (nextDinner(host, j)) host.say(`${said} Plate ${j.index + 1} of ${DINNERS}: ${j.name}.`, 4);
      else host.end(said);
      return;
    }
    if (j.earned > 0) {
      sim.progress.addMoney(DINNER_BONUS);
      sim.events.emit('money', { amount: DINNER_BONUS });
      sim.events.emit('big', { text: 'EVERYBODY FED', sub: formatMoney(j.earned + DINNER_BONUS), style: 'passed', duration: 3 });
    }
    host.end(said);
    if (j.earned > 0) sim.events.emit('activityMilestone', { kind: 'dinner', reward: j.earned + DINNER_BONUS });
  },

  end(_host, j) {
    if (!j.who || j.who.removed) return;
    j.who.hailTimer = 0;
    releaseCharacter(j.who);
  },

  objectives(j): Objective[] {
    return j.who ? [{ x: j.who.pos.x, z: j.who.pos.z, label: `Dinner for ${j.name}`, color: 0xffd23d, radius: HAND, character: j.who }] : [];
  },

  status: (j) => `DINNER ${j.index + 1}/${DINNERS}  ·  ${heat(j) > 0 ? `HOT ${Math.ceil(heat(j) * 100)}%` : 'COLD'}`,
};

const clock = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export const tipActivity: ActivityDef<TipJob> = {
  kind: 'tip',
  onFoot: true,
  toggleEndText: 'You let the tip go.',
  canStart: () => false,
  prompt: () => null,

  start(host, _slot, _vehicle, arg) {
    const { sim } = host;
    const from = sim.world.places.list[Number(arg)];
    if (!from || !placeJobOpen(sim, from)) return false;
    if (host.slot.wanted.level > 0) {
      host.say('He is not talking to you with the police outside.', 3);
      return false;
    }
    const away = (p: Place) => Math.hypot(p.door.x - from.door.x, p.door.z - from.door.z);
    // One of the three nearest that can be robbed.
    const near = sim.world.places.list.filter((p) => p.spec.kind !== 'guns' && robbable(sim, p) && away(p) > TIP_FROM).sort((a, b) => away(a) - away(b)).slice(0, 3);
    if (!near.length) {
      host.say('Nothing doing today. Every till in town has been emptied.', 3);
      return false;
    }
    const shop = sim.rng.pick(near);
    const j: TipJob = { kind: 'tip', shop, from, timer: Math.round(TIP_TIME + away(shop) * TIP_PACE), take: 0, hot: false, there: false };
    host.job = j;
    speakFor(sim, from, 'tip', host.slot.tag);
    sim.events.emit('big', { text: 'A FULL TILL', sub: `${shop.spec.name}, ${sim.world.zoneName(shop.door.x, shop.door.z)}`, style: 'title', duration: 3 });
    host.say('Hold the shop up before its takings are collected. Point a gun at the clerk.', 5);
    return true;
  },

  attach(host) {
    host.sim.events.on('tillTaken', (e) => {
      const j = host.job;
      if (j?.kind !== 'tip' || (e.playerId ?? 0) !== host.slot.id) return;
      const t = j as TipJob;
      if (t.take > 0 || t.shop.index !== e.shop) return;
      t.take = e.amount;
      t.hot = true;
      host.say('Now lose the police, then show the seller what you made.', 5);
    });
  },

  update(host, j, dt) {
    const { sim } = host;
    const at = sim.player.pos;
    j.there = (j.take ? j.from : j.shop).contains(at.x, at.z);
    if (!j.take) {
      // The clock stands while he is at it.
      if (robbable(sim, j.shop, true)) {
        if (!robbable(sim, j.shop)) return;
        j.timer -= dt;
        if (j.timer <= 0) host.end('Too late: the takings have been collected.');
      } else host.end('That till is out of reach now. So much for the tip.');
      return;
    }
    const was = j.hot;
    j.hot = host.slot.wanted.level > 0;
    if (was && !j.hot) host.say('Clear. Back to the seller at Bang Bang Guns.', 4);
    if (j.hot) return;
    if (!serving(sim, j.from)) {
      host.end('The seller has shut up shop. You keep what you took.');
      return;
    }
    const p = sim.player;
    if (!p.onFoot || !j.from.contains(p.pos.x, p.pos.z) || p.pos.y > j.from.ceiling) return;
    sim.progress.addMoney(j.take);
    sim.events.emit('money', { amount: j.take });
    activityRecords(sim.progress).tipsTaken++;
    speakFor(sim, j.from, 'tipPaid', host.slot.tag);
    sim.events.emit('big', { text: 'TILL EMPTIED', sub: `${formatMoney(j.take)} on top`, style: 'passed', duration: 3 });
    host.end('');
    sim.events.emit('activityMilestone', { kind: 'tip', reward: j.take });
  },

  end() {},

  objectives(j): Objective[] {
    if (j.hot) return [];
    const at = j.take ? j.from : j.shop;
    // (No beam in the room he is already in.)
    if (j.there) return [];
    return [{ x: at.inside.x, z: at.inside.z, label: j.take ? 'The seller' : at.spec.name, color: 0xffd23d, radius: 1.2 }];
  },

  status: (j) => (!j.take ? `FULL TILL  ·  ${clock(Math.max(0, Math.ceil(j.timer)))}` : j.hot ? 'LOSE THE POLICE' : `BAG  ·  ${formatMoney(j.take)}`),
};
