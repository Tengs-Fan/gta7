// One scheduled passenger boat. E at the ticket post waits out the gap
// to its next call, F while aboard skips to the end of this passage only.
import { circleVsObb, makeContact, obbVsObb } from '../../core/collision';
import { formatTime } from '../../core/math';
import { CURB_H } from '../../world/constants';
import { toWorld } from '../../world/frame';
import {
  boardingTime, COASTAL_LEGS, COASTAL_STOPS, crossingAt, FERRY_BOW, FERRY_DECK, FERRY_DWELL,
  FERRY_PERIOD, FERRY_RAMP, hasSoundline, soundlineAt, type FerryPose,
} from '../../world/coastalFerry';
import { registerSystem } from '../systems';
import { updateDerived, vehicleObb } from '../vehiclePhysics';
import type { Sim } from '../sim';
import type { PlayerView } from '../viewState';
import type { ActivityDef } from './types';

export const FERRY_FARE = 8;
export const FERRY_INK = 0x31bdd1;
const CUT = 0.45;

declare module './types' {
  interface JobKinds {
    coastalFerry: CoastalFerryJob;
  }
}

export interface CoastalFerryJob {
  kind: 'coastalFerry';
  index: number;
  from: number;
  to: number;
  elapsed: number;
  duration: number;
  pose: FerryPose;
}

export function ferryStatus(j: CoastalFerryJob): string {
  return `${COASTAL_STOPS[j.to]!.name.toUpperCase()} · ${formatTime(j.duration - j.elapsed)}`;
}

function refusal(sim: Sim, slot: PlayerView): string | null {
  if (sim.multiplayer || slot.id !== 0 || !hasSoundline(sim.world.layout)) return 'Soundline is single-player only.';
  if (slot.wanted.level) return 'Soundline • Lose the cops before boarding.';
  if (sim.missions.active || sim.activities.busy) return 'Soundline • Finish your job first.';
  if (slot.progress.money < FERRY_FARE) return `Soundline • You need $${FERRY_FARE} for a ticket.`;
  return null;
}

export function ferryPrompt(sim: Sim, slot: PlayerView, index: number): string {
  const why = refusal(sim, slot);
  if (why) return why;
  const phase = sim.time - (sim.activities.ferryEpoch ?? 0);
  const wait = (boardingTime(index) + FERRY_RAMP - phase % FERRY_PERIOD + FERRY_PERIOD) % FERRY_PERIOD;
  const to = COASTAL_STOPS[COASTAL_LEGS[index]!.to]!;
  const ticket = `${to.name} ferry ($${FERRY_FARE})`;
  return wait <= FERRY_DWELL ? `Press E to board the ${ticket}`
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
    const index = Number(arg), leg = COASTAL_LEGS[index];
    if (!leg || p.state !== 'normal' || slot.down || slot.controlLock > 0) return false;
    const why = refusal(sim, slot);
    if (why) {
      host.say(why);
      return false;
    }
    const { from, to, duration } = leg;
    slot.progress.spend(FERRY_FARE);
    sim.events.emit('money', { amount: -FERRY_FARE });
    sim.events.emit('fade', { duration: 2 * CUT });
    p.state = 'inFlight';
    p.onGround = true;
    p.vel.x = p.vel.y = p.vel.z = 0;
    p.crouching = p.wantJump = false;
    p.crouch = p.speed = p.moveSpeed = 0;
    slot.controlLock = duration + CUT + 1;
    const job: CoastalFerryJob = { kind: 'coastalFerry', index, from, to, elapsed: -CUT, duration, pose: crossingAt(index, 0) };
    host.job = job;
    host.say(`Soundline • Next stop, ${COASTAL_STOPS[to]!.name}`, 4);
    return true;
  },

  update(host, j, dt) {
    const { sim, slot } = host;
    const prev = j.elapsed;
    j.elapsed += dt;
    if (j.elapsed >= j.duration || slot.input.enterExit || slot.wanted.level) {
      host.end(j.to === 1
        ? `Les Collines • Change here for ${COASTAL_STOPS[j.from === 0 ? 2 : 0]!.name} at the other gate.`
        : `Soundline • Welcome to ${COASTAL_STOPS[j.to]!.name}`);
      return;
    }
    if (j.elapsed < 0) return;
    if (prev < 0) sim.activities.ferryEpoch = sim.time - boardingTime(j.index) - j.elapsed;
    if (prev < j.duration - CUT && j.elapsed >= j.duration - CUT) sim.events.emit('fade', { duration: 2 * CUT });

    const pose = j.pose = crossingAt(j.index, j.elapsed);
    const p = slot.character;
    p.pos.x = pose.x + FERRY_BOW * Math.sin(pose.heading);
    p.pos.y = pose.y + FERRY_DECK;
    p.pos.z = pose.z + FERRY_BOW * Math.cos(pose.heading);
    p.heading = pose.heading;
  },

  end(host, j) {
    const { sim, slot } = host;
    sim.activities.ferryEpoch = sim.time - boardingTime(j.index) - j.duration;
    const p = slot.character, wharf = COASTAL_STOPS[j.to]!.frame;
    Object.assign(p.pos, toWorld(wharf, 0, -12), { y: CURB_H });
    p.heading = wharf.rot + Math.PI;
    if (p.state === 'inFlight') p.state = 'normal';
    p.onGround = true;
    slot.controlLock = 0;
  },

  objectives: () => [],
  status: j => `SOUNDLINE · ${ferryStatus(j)}`,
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
    if (pos.z < 278 || pos.x > -174) return;
    const { pose } = soundlineAt(sim.time - sim.activities.ferryEpoch);
    const dx = pos.x - pose.x, dz = pos.z - pose.z;
    if (dx * dx + dz * dz > 20 * 20) return;
    const hull = { x: pose.x, z: pose.z, h: pose.heading, hw: 4, hl: 11.9 };
    const c = makeContact();
    if (boat ? !obbVsObb(vehicleObb(boat, { ...hull }), hull, c) : !circleVsObb(pos.x, pos.z, p.radius, hull, c)) return;
    pos.x += c.nx * c.depth;
    pos.z += c.nz * c.depth;
    const fx = Math.sin(pose.heading), fz = Math.cos(pose.heading);
    if (pose.speed > 1 && c.nx * fx + c.nz * fz > 0.8) {
      // Never sweep a dinghy onto the landing during the final approach.
      const bank = COASTAL_STOPS.find(d => Math.hypot(pos.x - d.x, pos.z - d.z) < 45);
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
