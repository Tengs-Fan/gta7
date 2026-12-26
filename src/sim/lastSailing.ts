// The ticket office clock at South Cove stopped at the time of the last
// crossing. The bell still carries over the water.
import { clamp01, lerp } from '../core/math';
import { FERRY_BELL, FERRY_SLIP } from '../world/country/southCove';
import type { Sim } from './sim';
import type { PlayerView } from './viewState';

export const LAST_DEPARTURE = 19 + 50 / 60;
export const CROSSING_SEC = 36;

/** A broad turn through the deep part of the cove. The ship passes the slip
 * broadside on its way west. Both ends of the 42 m hull clear the shallows. */
export function ferryPose(seconds: number) {
  // The line between the two moving points is tangent to this quadratic.
  const t = clamp01(seconds / CROSSING_SEC);
  const ax = lerp(-1966, -2000, t), az = lerp(611, 501, t);
  const bx = lerp(-2000, -2116, t), bz = lerp(501, 639, t);
  return {
    x: lerp(ax, bx, t), z: lerp(az, bz, t),
    yaw: Math.atan2(bx - ax, bz - az),
    speed: 2 * Math.hypot(bx - ax, bz - az) / CROSSING_SEC,
  };
}

export function bellSwing(seconds?: number): number {
  if (seconds === undefined || seconds < 0 || seconds > 6) return 0;
  return 0.35 * Math.sin(7.3 * seconds) * Math.exp(-0.94 * seconds);
}

export class LastSailing {
  private waitUntil = 0;
  private ringAt = 0;
  private started?: number;
  private nextHorn = 0;
  watching = false;
  private walkingIn = false;

  constructor(private readonly sim: Sim) {}

  get elapsed(): number | undefined {
    return this.started === undefined ? undefined : this.sim.time - this.started;
  }

  private atGate(slot: PlayerView): boolean {
    const { pos, state } = slot.character;
    const dz = FERRY_SLIP.gateZ - pos.z;
    return state === 'normal' && Math.abs(pos.x - FERRY_SLIP.x) < 4.9 && dz > 0 && dz < 5 && pos.y < 1 &&
      !slot.down && !slot.controlLock && !slot.wanted.level && !this.sim.missions.active && !this.sim.activities.busy;
  }

  offer(slot: PlayerView) {
    const { sim } = this;
    if (this.started !== undefined) {
      if (this.watching) return { label: 'Press E to step back', accept: () => { this.watching = false; } };
      if (!this.atGate(slot) || slot.character.aiming || sim.lastInput.fire || sim.lastInput.aim ||
          sim.time - this.started > CROSSING_SEC - 4) return;
      return { label: 'Press E to watch the crossing', accept: () => {
        this.watching = true;
        // Let the player press E on the way to the rail, with a stick still held.
        this.walkingIn = true;
      } };
    }
    const p = slot.character;
    if (p.state !== 'normal' || Math.abs(p.pos.x - FERRY_BELL.x) > 1.6 ||
        Math.hypot(p.pos.x - FERRY_BELL.x, p.pos.z - FERRY_BELL.z) > 1.6 || p.pos.y > 1 ||
        slot.down || slot.controlLock || p.aiming || sim.lastInput.fire || sim.lastInput.aim ||
        sim.missions.active || sim.missions.opening || sim.missions.retryOffer() || this.waitUntil || this.ringAt) return;
    if (slot.wanted.level) return { label: 'Lose the cops before ringing the bell.' };
    if (sim.activities.busy) return { label: 'Finish your current job before ringing the bell.' };
    const hour = sim.clock.hours;
    const wait = hour >= 6.5 && hour < LAST_DEPARTURE;
    return {
      label: wait ? 'Press E to wait until 7:50 PM and ring the ferry bell' : 'Press E to ring the ferry bell',
      accept: () => {
        if (wait) {
          sim.events.emit('fade', { duration: 1.6 });
          sim.controlLock = 1.6;
          this.waitUntil = sim.time + 0.8;
        } else this.ring();
      },
    };
  }

  private ring(): void {
    const { sim } = this;
    this.started = sim.time;
    this.nextHorn = 3.25;
    sim.events.emit('ferrySignal', { kind: 'bell', ...FERRY_BELL });
    sim.events.emit('message', { text: 'MV Juniper • Last sailing, 14 Oct 1984. Look out from the old ramp.', duration: 6 });
  }

  update(): void {
    const { sim } = this;
    if (this.waitUntil && sim.time >= this.waitUntil) {
      this.waitUntil = 0;
      if (sim.wanted.level || sim.missions.active || sim.distToPlayer(FERRY_BELL.x, FERRY_BELL.z) > 2) return;
      // Land inside the minute: the clock floors 19:49:59.999… to 19:49.
      sim.clock.set(LAST_DEPARTURE + 1 / 3600);
      // Let the screen fade back in before the hand reaches for the pull.
      this.ringAt = sim.time + 0.75;
    }
    if (this.ringAt && sim.time >= this.ringAt) {
      this.ringAt = 0;
      this.ring();
    }
    const t = this.elapsed;
    if (t === undefined) return;
    if (this.watching) {
      const i = sim.lastInput;
      const walking = Math.hypot(i.moveX, i.moveZ) > 0.2;
      if (!walking) this.walkingIn = false;
      if (t >= CROSSING_SEC || !this.atGate(sim.players[0]!) || i.aim || i.fire || i.enterExit || i.jump ||
          (walking && !this.walkingIn)) this.watching = false;
    }
    if (t >= CROSSING_SEC) this.started = undefined;
    else if (this.nextHorn && t >= this.nextHorn) {
      const { x, z } = ferryPose(t);
      sim.events.emit('ferrySignal', { kind: 'horn', x, y: 7, z });
      this.nextHorn = this.nextHorn < 10 ? 20 : 0;
    }
  }
}
