// Kestrel's two cars share one haul rope. Their positions are complementary, whether
// the player rides the lift or is racing it up the road.
import { clamp, formatTime } from '../../core/math';
import { tramPoint } from '../../world/country/kestrelLift';
import { LIFT_ANGLE, PLATFORMS, TRACK } from '../../world/country/kestrelVenues';
import type { Sim } from '../sim';
import type { PlayerView } from '../viewState';
import { RideGuide } from './rideGuide';
import { OPERATOR, TRAM_LINES } from './tramGuide';
import type { ActivityDef } from './types';

export const TRAM_TIME = 58;
export const TRAM_INK = 0xe35621;
export const DWELL = 2.3;
const EASE = 4;
const JOURNEY = TRAM_TIME + DWELL * 2;

declare module './types' {
  interface JobKinds {
    skyTram: SkyTramJob;
  }
}

export interface SkyTramJob {
  kind: 'skyTram';
  from: number;
  elapsed: number;
  t: number;
  guide: RideGuide;
}

/** Metres per second along the map ramp up and down equally. Use the same clock as the race. */
export function liftFraction(seconds: number): number {
  const t = clamp(seconds, 0, TRAM_TIME);
  const left = Math.min(t, TRAM_TIME - t);
  const u = (left < EASE ? left * left / (2 * EASE) : left - EASE / 2) / (TRAM_TIME - EASE);
  return t < TRAM_TIME / 2 ? u : 1 - u;
}

export function openDoors(j: SkyTramJob): number {
  return clamp((DWELL - Math.min(j.elapsed, JOURNEY - j.elapsed) - 0.25) / 1.24, 0, 1);
}

export function tramTo(from: number): string {
  return from ? 'Kestrel Base' : 'Kestrel Lodge';
}

export function tramStatus(j: SkyTramJob): string {
  return `${tramTo(j.from).toUpperCase()} · ${formatTime(JOURNEY - j.elapsed)}`;
}

function refusal(sim: Sim, slot: PlayerView): string | null {
  if (sim.activities.tram && sim.time < sim.activities.tram.arrival) return 'Sky Tram arriving • wait for the doors.';
  if (sim.multiplayer || sim.world.layout.plan.name !== 'lakefront' || slot.id !== 0) return 'Kestrel Sky Tram is single-player only.';
  if (slot.wanted.level) return 'Lose the cops before boarding.';
  if ((sim.missions.active && !sim.missions.active.tram) || sim.activities.busy) return 'Finish your job before boarding.';
  return null;
}

export function tramPrompt(sim: Sim, slot: PlayerView, from: number): string {
  return refusal(sim, slot) ?? `Press E to ride the Sky Tram to ${tramTo(from)} • Free`;
}

export const skyTramActivity: ActivityDef<SkyTramJob> = {
  kind: 'skyTram',
  priority: -2,
  onFoot: true,
  canStart: () => false,
  prompt: () => null,
  start(host, p, _vehicle, arg) {
    const { slot, sim } = host;
    const from = Number(arg);
    if (p.state !== 'normal' || slot.down || slot.controlLock > 0 || !PLATFORMS[from]) return false;
    const why = refusal(sim, slot);
    if (why) {
      host.say(why);
      return false;
    }
    p.state = 'inFlight';
    p.onGround = false;
    p.vel.x = p.vel.y = p.vel.z = 0;
    p.crouching = p.wantJump = false;
    p.crouch = p.moveSpeed = 0;
    slot.controlLock = JOURNEY + 1;
    const guide = new RideGuide(sim.events, OPERATOR, sim.missions.active ? [] : TRAM_LINES[from]!);
    const j: SkyTramJob = { kind: 'skyTram', from, elapsed: 0, t: 0, guide };
    host.job = j;
    host.say(`Kestrel Sky Tram • Next stop, ${tramTo(from)}`, 4);
    return true;
  },
  update(host, j, dt) {
    const { slot } = host;
    const { active } = host.sim.missions;
    if (active?.tram === 'stands') {
      // (The hands stay off the door until it goes again.)
      slot.controlLock = JOURNEY - j.elapsed + 1;
      return;
    }
    j.elapsed += dt;
    if (j.elapsed >= JOURNEY || (slot.input.enterExit && !active?.tram) || slot.wanted.level) {
      host.end(`Kestrel Sky Tram • ${tramTo(j.from)}`);
      return;
    }
    j.guide.update(j.elapsed);
    j.t = liftFraction(j.elapsed - DWELL);
    const up = host.sim.activities.tram?.up ?? 1;
    const point = tramPoint(j.from ? 1 - j.t : j.t, up * (j.from ? -TRACK : TRACK));
    const p = slot.character;
    p.pos.x = point.x;
    p.pos.y = point.y - 7 + 0.22;
    p.pos.z = point.z;
    p.heading = LIFT_ANGLE + (j.from ? 0 : Math.PI);
  },
  end(host, j) {
    j.guide.end();
    const { sim } = host;
    sim.activities.tram = { up: -(sim.activities.tram?.up ?? 1), arrival: sim.time - DWELL };
    const p = host.slot.character;
    const destination = PLATFORMS[1 - j.from]!;
    Object.assign(p.pos, destination.exit, { y: destination.y });
    // Face the lodge or the bridge when stepping onto the apron.
    p.heading = j.from ? -0.6 : -1.32;
    if (p.state === 'inFlight') p.state = 'normal';
    p.onGround = true;
    host.slot.controlLock = 0;
  },
  objectives: () => [],
  status: j => `SKY TRAM · ${tramStatus(j)}`,
  abortText: () => '',
};
