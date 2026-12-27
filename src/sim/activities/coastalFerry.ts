// Two independent passenger boats. E at the ticket post waits for the next
// call. F while aboard skips to the end of this passage only.
import { circleVsObb, makeContact, obbVsObb } from '../../core/collision';
import { formatTime } from '../../core/math';
import { CURB_H } from '../../world/constants';
import { toWorld } from '../../world/frame';
import {
  boardingTime, COASTAL_LEGS, COASTAL_STOPS, crossingAt, FERRY_BOW, FERRY_DECK, FERRY_DWELL,
  FERRY_PERIOD, FERRY_RAMP, hasSoundline, soundlineAt, type FerryPose,
} from '../../world/coastalFerry';
import {
  HOP_HALF_WIDTH, HOP_BOW, HOP_DECK, HOP_DWELL, HOP_LEGS, HOP_HALF_LENGTH, HOP_PERIOD, HOP_STOPS,
  hopAt, hopBoarding, hopCrossing,
} from '../../world/harbourHop';
import { registerSystem } from '../systems';
import { updateDerived, vehicleObb } from '../vehiclePhysics';
import type { Sim } from '../sim';
import type { PlayerView } from '../viewState';
import type { ActivityDef } from './types';

export const FERRY_FARE = 8;
export const FERRY_INK = 0x31bdd1;
export const HOP_INK = 0xf18c47;
const CUT = 0.45;

const soundline = {
  name: 'Soundline', fare: FERRY_FARE, stops: COASTAL_STOPS, legs: COASTAL_LEGS,
  bow: FERRY_BOW, deck: FERRY_DECK, dwell: FERRY_DWELL, period: FERRY_PERIOD,
  boarding: boardingTime, crossing: crossingAt, epoch: 'ferryEpoch',
} as const;
const hop = {
  name: 'Harbour Hop', fare: 0, stops: HOP_STOPS, legs: HOP_LEGS,
  bow: HOP_BOW, deck: HOP_DECK, dwell: HOP_DWELL, period: HOP_PERIOD,
  boarding: hopBoarding, crossing: hopCrossing, epoch: 'hopEpoch',
} as const;
const service = (local: boolean) => local ? hop : soundline;

declare module './types' {
  interface JobKinds {
    coastalFerry: CoastalFerryJob;
  }
}

export interface CoastalFerryJob {
  kind: 'coastalFerry';
  hop: boolean;
  index: number;
  from: number;
  to: number;
  elapsed: number;
  duration: number;
  pose: FerryPose;
}

export function ferryStatus(j: CoastalFerryJob): string {
  return `${service(j.hop).stops[j.to]!.name.toUpperCase()} · ${formatTime(j.duration - j.elapsed)}`;
}

function refusal(sim: Sim, slot: PlayerView, { name, fare }: typeof soundline | typeof hop): string | null {
  if (sim.multiplayer || slot.id !== 0 || !hasSoundline(sim.world.layout)) return `${name} is single-player only.`;
  if (slot.wanted.level) return `${name} • Lose the cops before boarding.`;
  if (sim.missions.active || sim.activities.busy) return `${name} • Finish your job first.`;
  if (slot.progress.money < fare) return `${name} • You need $${fare} for a ticket.`;
  return null;
}

export function ferryPrompt(sim: Sim, slot: PlayerView, index: number, local = false): string {
  const s = service(local);
  const why = refusal(sim, slot, s);
  if (why) return why;
  const phase = sim.time - (sim.activities[s.epoch] ?? 0);
  const wait = (s.boarding(index) + FERRY_RAMP - phase % s.period + s.period) % s.period;
  const to = s.stops[s.legs[index]!.to]!;
  const ticket = local ? `free Harbour Hop to ${to.name}` : `${to.name} ferry ($${s.fare})`;
  return wait <= s.dwell ? `Press E to board the ${ticket}`
    : `Press E to wait and board the ${ticket} • Departs in ${formatTime(wait)}`;
}

export const coastalFerryActivity: ActivityDef<CoastalFerryJob> = {
  kind: 'coastalFerry',
  priority: -2,
  onFoot: true,
  canStart: () => false,
  prompt: () => null,

  start(host, p, _vehicle, arg) {
    const { slot, sim } = host;
    const local = arg?.startsWith('hop:') ?? false;
    const s = service(local);
    const index = Number(local ? arg!.slice(4) : arg), leg = s.legs[index];
    if (!leg || p.state !== 'normal' || slot.down || slot.controlLock > 0) return false;
    const why = refusal(sim, slot, s);
    if (why) {
      host.say(why);
      return false;
    }
    const { from, to, duration } = leg;
    if (s.fare) {
      slot.progress.spend(s.fare);
      sim.events.emit('money', { amount: -s.fare });
    }
    sim.events.emit('fade', { duration: 2 * CUT });
    p.state = 'inFlight';
    p.onGround = true;
    p.vel.x = p.vel.y = p.vel.z = 0;
    p.crouching = p.wantJump = false;
    p.crouch = p.speed = p.moveSpeed = 0;
    slot.controlLock = duration + CUT + 1;
    const job: CoastalFerryJob = { kind: 'coastalFerry', hop: local, index, from, to, elapsed: -CUT, duration, pose: s.crossing(index, 0) };
    host.job = job;
    host.say(`${s.name} • Next stop, ${s.stops[to]!.name}`, 4);
    return true;
  },

  update(host, j, dt) {
    const { sim, slot } = host;
    const s = service(j.hop);
    const prev = j.elapsed;
    j.elapsed += dt;
    if (j.elapsed >= j.duration || slot.input.enterExit || slot.wanted.level) {
      let arrival = `${s.name} • Welcome to ${s.stops[j.to]!.name}`;
      if (j.hop && j.to === 1) arrival = 'Pilot Rock • The trail map is at the far end of the pier.';
      if (j.hop && j.to === 2) arrival = 'Rivet Yard • Board here again for Cedar Pier.';
      if (!j.hop && j.to === 1) arrival = `Les Collines • Change here for ${COASTAL_STOPS[j.from === 0 ? 2 : 0]!.name} at the other gate.`;
      host.end(arrival);
      return;
    }
    if (j.elapsed < 0) return;
    if (prev < 0) sim.activities[s.epoch] = sim.time - s.boarding(j.index) - j.elapsed;
    if (prev < j.duration - CUT && j.elapsed >= j.duration - CUT) sim.events.emit('fade', { duration: 2 * CUT });

    const pose = j.pose = s.crossing(j.index, j.elapsed);
    const p = slot.character;
    p.pos.x = pose.x + s.bow * Math.sin(pose.heading);
    p.pos.y = pose.y + s.deck;
    p.pos.z = pose.z + s.bow * Math.cos(pose.heading);
    p.heading = pose.heading;
  },

  end(host, j) {
    const { sim, slot } = host;
    const s = service(j.hop);
    sim.activities[s.epoch] = sim.time - s.boarding(j.index) - j.duration;
    const p = slot.character, wharf = s.stops[j.to]!.frame;
    const exit = j.hop ? HOP_STOPS[j.to]!.exit : toWorld(wharf, 0, -12);
    Object.assign(p.pos, exit, { y: j.hop ? sim.world.groundHeight(exit.x, exit.z) : CURB_H });
    p.heading = wharf.rot + Math.PI;
    if (p.state === 'inFlight') p.state = 'normal';
    p.onGround = true;
    slot.controlLock = 0;
  },

  objectives: () => [],
  status: j => `${service(j.hop).name.toUpperCase()} · ${ferryStatus(j)}`,
  abortText: () => '',
};

// The ferry keeps her course. A swimmer or small craft slides along
// the hull without an impact penalty. Let the bow wave part around
// the centreline, so a head-on encounter won't tow a swimmer for miles.
registerSystem({
  id: 'soundline',
  slot: 'afterPhysics',
  update(sim) {
    const p = sim.player, boat = p.vehicle;
    if (sim.activities.ferryEpoch === undefined || (p.state !== 'swimming' && boat?.spec.class !== 'boat')) return;
    const { pos, vel } = boat ?? p;
    const local = pos.x < -3400;
    if (local ? pos.z < 106 || pos.z > 686 || pos.x < -3950 : pos.z < 278 || pos.x > -174) return;
    const { pose } = local ? hopAt(sim.time - sim.activities.hopEpoch!) : soundlineAt(sim.time - sim.activities.ferryEpoch);
    const dx = pos.x - pose.x, dz = pos.z - pose.z;
    if (dx * dx + dz * dz > 20 * 20) return;
    const hull = { x: pose.x, z: pose.z, h: pose.heading, hw: local ? HOP_HALF_WIDTH : 4, hl: local ? HOP_HALF_LENGTH : 11.9 };
    const c = makeContact();
    if (boat ? !obbVsObb(vehicleObb(boat, { ...hull }), hull, c) : !circleVsObb(pos.x, pos.z, p.radius, hull, c)) return;
    pos.x += c.nx * c.depth;
    pos.z += c.nz * c.depth;
    const fx = Math.sin(pose.heading), fz = Math.cos(pose.heading);
    if (pose.speed > 1 && c.nx * fx + c.nz * fz > 0.8) {
      // Never sweep a dinghy onto the landing during the final approach.
      const bank = service(local).stops.find(d => Math.hypot(pos.x - d.x, pos.z - d.z) < 45);
      const across = bank ? bank.frame.sin * fz - bank.frame.cos * fx : dx * fz - dz * fx;
      const side = across >= 0 ? 1 : -1;
      const slide = side * c.depth * (bank ? 1 : 0.5);
      pos.x += c.nz * slide;
      pos.z -= c.nx * slide;
    }
    const inward = Math.min(0, vel.x * c.nx + vel.z * c.nz);
    vel.x -= inward * c.nx;
    vel.z -= inward * c.nz;
    if (boat) {
      updateDerived(boat, 0, 0);
      sim.syncOccupant(p);
    }
  },
});
