// The public lift has just one call button at each landing. The same E marker works at both heights.
import { smoothstep } from '../../core/math';
import { CURB_H } from '../../world/constants';
import { atMeridianDoor, LIFT, MERIDIAN, MERIDIAN_DOOR } from '../../world/country/meridian';
import type { Marker } from '../interactions';
import type { Sim } from '../sim';
import type { PlayerView } from '../viewState';
import type { ActivityDef } from './types';

declare module './types' {
  interface JobKinds {
    meridian: MeridianJob;
  }
}

export interface MeridianJob {
  kind: 'meridian';
  down: boolean;
  elapsed: number;
}

export const LIFT_TIME = 14;
export const MERIDIAN_MARKER: Marker = {
  id: 'meridian', kind: 'meridian', ref: 'meridian', blip: 'meridian',
  ...MERIDIAN_DOOR, radius: LIFT.reach, label: '', color: 0xf6b45c, indoors: true,
};

export function liftHeight(j: MeridianJob): number {
  const t = smoothstep(0.45, LIFT_TIME - 0.45, j.elapsed);
  return CURB_H + (MERIDIAN.y - CURB_H) * (j.down ? 1 - t : t);
}

function refusal(sim: Sim, slot: PlayerView): string | null {
  if (sim.multiplayer || slot.id !== 0 || sim.world.layout.plan.name !== 'lakefront') return 'Meridian Lookout is single-player only.';
  if (sim.activities.busy || sim.missions.active) return 'Finish your job before boarding.';
  // The public exit always runs. A wanted passenger can still come down.
  if (slot.wanted.level && slot.character.pos.y < 1) return 'Lose the cops before boarding.';
  return null;
}

export function meridianPrompt(sim: Sim, slot: PlayerView): string {
  return refusal(sim, slot) ?? (slot.character.pos.y > 1 ? 'Press E to return to Pacific Way' : 'Press E to ride up to Meridian Lookout • Free');
}

export const meridianActivity: ActivityDef<MeridianJob> = {
  kind: 'meridian',
  priority: -2,
  onFoot: true,
  canStart: () => false,
  prompt: () => null,
  start(host, p) {
    const { slot, sim } = host;
    if (p.state !== 'normal' || slot.down || slot.controlLock > 0 || !atMeridianDoor(p.pos)) return false;
    const why = refusal(sim, slot);
    if (why) {
      host.say(why);
      return false;
    }
    const down = p.pos.y > 1;
    p.state = 'inFlight';
    p.onGround = false;
    p.crouching = p.wantJump = false;
    p.crouch = p.moveSpeed = p.vel.x = p.vel.y = p.vel.z = 0;
    p.heading = -Math.PI / 2;
    Object.assign(p.pos, { x: MERIDIAN.x, z: LIFT.centre, y: down ? MERIDIAN.y : CURB_H });
    slot.controlLock = LIFT_TIME + 1;
    const job: MeridianJob = { kind: 'meridian', down, elapsed: 0 };
    host.job = job;
    return true;
  },
  update(host, j, dt) {
    j.elapsed += dt;
    if (j.elapsed >= LIFT_TIME || host.slot.input.enterExit) {
      host.end(j.down ? 'Pacific Way' : 'Meridian Lookout • 148 m above Cedar Harbour');
      return;
    }
    host.slot.character.pos.y = liftHeight(j);
  },
  end(host, j) {
    const p = host.slot.character;
    Object.assign(p.pos, MERIDIAN_DOOR, { y: j.down ? CURB_H : MERIDIAN.y });
    p.heading = j.down ? -1.2 : -0.72;
    if (p.state === 'inFlight') p.state = 'normal';
    p.onGround = true;
    host.slot.controlLock = 0;
  },
  objectives: () => [],
  status: j => `${j.down ? 'PACIFIC WAY' : 'MERIDIAN LOOKOUT'} · ${Math.round(liftHeight(j))} m`,
  abortText: () => '',
};
