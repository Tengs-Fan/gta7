// Witnesses: a crime the police did not see (WantedSystem.crime, a 'cop' witness crime) that a civilian did is phoned
// in by him a few seconds later, and then counts as if the police had seen it. Stopping him first (killing or knocking
// him down) loses the call, though killing him is a murder, which is always reported; running away from the scene, or
// scaring him into running, does not. One call per incident, however many saw it. A caller is marked (callers) on the
// radar and over his head, and a hint says what he is doing. With sim.streetCrime.crowd he first gets himself away, behind
// something or SAFE m off, turns round and only then takes out the phone. Runs only while sim.streetCrime.witnesses is on, from its
// own random generator.

import { moveAngleTowards } from '../core/math';
import { Rng } from '../core/rng';
import type { Objective } from './activities/types';
import type { PedBrain } from './brains';
import type { Character } from './entities';
import type { PlayerSlot } from './playerSlot';
import type { Sim } from './sim';
import type { SimSystem } from './systems';
import { CRIMES, type CrimeType } from './wanted';

/** A civilian this close (m) with a clear line of sight sees the crime. */
export const WITNESS_RANGE = 32;
/** The call gets through this long (s) after he takes out the phone: CALL_MIN to CALL_MAX; and LATEST after the crime. */
export const CALL_MIN = 3.5;
export const CALL_MAX = 7.5;
export const LATEST = 9.8;
/** Further crimes by the same player this soon (s) and this close (m) to a call under way are the same incident. */
const INCIDENT_TIME = 12;
const INCIDENT_DIST = 30;

/** With the crowd: he phones from this far (m) off, or from out of the culprit's sight no nearer than COVER m to him. */
export const SAFE = 25;
export const COVER = 9;
/** He is after a place to phone from for this long (s) at most, and moves at this speed (m/s) to it. */
const AWAY_TIME = LATEST - CALL_MIN;
const AWAY_SPEED = 5.4;
/** On the phone, the culprit in sight this near (m) sets him running again, the phone at his ear: with a gun out or in a car, or on foot with his fists (who can so get to him and stop him). */
const TOO_NEAR = 12;
const TOO_NEAR_FISTS = 2.5;
/** The ways out he looks at, off the straight one away (rad), and how far down each (m). */
const WAYS = [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6] as const;
const WAY_STEP = 3;
const WAY_REACH = 30;

/** A caller's mark: the arrow over his head and his blip on the radar (amber, apart from the objectives' yellow). */
export const CALLER_COLOR = 0xffa31a;

/**
 * The civilians on the phone to the police right now (Character.phoneTimer), whom the player can still stop: the one
 * accessor the radar, the arrow and the hint read. A multiplayer client marks everyone in its snapshot who is phoning,
 * whichever player the call is about.
 */
export function callers(view: { readonly characters: readonly Character[] }): Character[] {
  return view.characters.filter((c) => c.phoneTimer > 0 && c.alive && !c.removed && !c.isPlayer);
}

/** The callers as objective markers, which the renderer draws as an arrow over each one's head. */
export function callerMarks(view: { readonly characters: readonly Character[] }): Objective[] {
  return callers(view).map((c) => ({ x: c.pos.x, z: c.pos.z, label: '', color: CALLER_COLOR, radius: 0, character: c }));
}

export interface WitnessCall {
  id: number;
  slot: PlayerSlot;
  caller: Character;
  /** The gravest crime of the incident so far, and where it happened. */
  type: CrimeType;
  x: number;
  z: number;
  at: number;
  /** When the call gets through; Infinity until he is on the phone. */
  due: number;
  /** Where he makes for before he rings, and until when (null: he rings where he is, or is on the phone). */
  spot: { x: number; z: number } | null;
  giveUp: number;
  /** 'calling', 'reported' (the stars came), or 'lost' (the caller was stopped). */
  state: 'calling' | 'reported' | 'lost';
  endedAt: number;
}

export class WitnessSystem implements SimSystem {
  readonly id = 'witnesses';
  readonly slot = 'afterCombat' as const;
  readonly calls: WitnessCall[] = [];
  /** Every call made (also those over), for tests and telemetry. */
  readonly log: WitnessCall[] = [];
  private readonly rng: Rng;
  private ids = 0;

  constructor(private readonly sim: Sim) {
    this.rng = new Rng(((sim.seed * 1597334677) ^ 0x77697473) >>> 0);
  }

  reset(): void {
    this.calls.length = 0;
  }

  /** A crime by `slot`'s player at (x, z) that no officer saw: the nearest civilian who did takes out his phone. */
  witnessed(type: CrimeType, x: number, z: number, slot: PlayerSlot): void {
    const sim = this.sim;
    const open = this.calls.find((c) => c.state === 'calling' && c.slot === slot && sim.time - c.at < INCIDENT_TIME && Math.hypot(c.x - x, c.z - z) < INCIDENT_DIST);
    if (open) {
      if (CRIMES[type].heat > CRIMES[open.type].heat) open.type = type;
      return;
    }
    const culprit = slot.character;
    let best: Character | null = null;
    let bd = WITNESS_RANGE;
    const y = sim.world.groundHeight(x, z) + 1.2;
    for (const c of sim.characters) {
      if (c.removed || !c.alive || c.role !== 'civilian' || !c.brain || c.state !== 'normal' || c.brain.mode === 'stand') continue;
      const d = Math.hypot(c.pos.x - x, c.pos.z - z);
      // The one he is beating up (the crime is where he stands) is in no state to call.
      if (c.lastHitBy === culprit && d < 1.5) continue;
      if (d >= bd) continue;
      if (!sim.world.lineOfSight(c.pos.x, c.pos.y + 1.6, c.pos.z, x, y, z)) continue;
      bd = d;
      best = c;
    }
    if (!best) return;
    const call: WitnessCall = { id: ++this.ids, slot, caller: best, type, x, z, at: sim.time, due: Infinity, spot: null, giveUp: sim.time + AWAY_TIME, state: 'calling', endedAt: -1 };
    this.calls.push(call);
    this.log.push(call);
    const b = best.brain!;
    if (sim.crowd.on && b.mode !== 'fight' && !this.safe(best, culprit)) {
      call.spot = this.refuge(best, culprit);
      best.crouching = false;
      if (call.spot) b.mode = 'phone';
      else if (b.mode !== 'flee') sim.peds.flee(best, culprit.pos.x, culprit.pos.z, culprit);
      return;
    }
    this.ring(call);
  }

  /** He takes out the phone. */
  private ring(call: WitnessCall): void {
    const { sim } = this;
    const c = call.caller;
    call.spot = null;
    call.due = Math.min(sim.time + this.rng.range(CALL_MIN, CALL_MAX), Math.max(call.at + LATEST, sim.time + CALL_MIN));
    c.phoneTimer = call.due - sim.time;
    const b = c.brain!;
    // Standing about, he stops to call; already running, he calls as he runs, unless he has got away.
    if (b.mode !== 'fight' && (b.mode !== 'flee' || (sim.crowd.on && this.safe(c, call.slot.character)))) {
      b.mode = 'phone';
      b.modeTimer = call.due - sim.time + 1;
      if (!sim.crowd.on) c.heading = Math.atan2(call.x - c.pos.x, call.z - c.pos.z);
    }
    sim.events.emit('witnessCall', { caller: c, x: call.x, z: call.z, started: true });
  }

  /** Whether `c` is far enough from `from`, or out of his sight. */
  private safe(c: Character, from: Character): boolean {
    const d = Math.hypot(c.pos.x - from.pos.x, c.pos.z - from.pos.z);
    return d >= SAFE || (d >= COVER && this.hidden(c.pos.x, c.pos.z, from));
  }

  private hidden(x: number, z: number, from: Character): boolean {
    const world = this.sim.world;
    return !world.lineOfSight(x, world.groundHeight(x, z) + 1.5, z, from.pos.x, from.pos.y + 1.6, from.pos.z);
  }

  /** The nearest place he can run straight to where he is safe from `from`; null if there is none. */
  private refuge(c: Character, from: Character): { x: number; z: number } | null {
    const world = this.sim.world;
    const away = Math.atan2(c.pos.x - from.pos.x, c.pos.z - from.pos.z);
    let best: { x: number; z: number } | null = null;
    let least = Infinity;
    for (const way of WAYS) {
      const sx = Math.sin(away + way);
      const sz = Math.cos(away + way);
      for (let s = WAY_STEP; s <= WAY_REACH && s + Math.abs(way) * 3 < least; s += WAY_STEP) {
        const x = c.pos.x + sx * s;
        const z = c.pos.z + sz * s;
        if (!world.isFree(x, z, 0.4) || !world.isFree(x - sx * 1.5, z - sz * 1.5, 0.4) || world.waterDepth(x, z) > -0.2) break;
        if (world.isOnRoad(x, z)) continue;
        const d = Math.hypot(x - from.pos.x, z - from.pos.z);
        if (d < SAFE && !(d >= COVER && this.hidden(x, z, from))) continue;
        least = s + Math.abs(way) * 3;
        best = { x, z };
        break;
      }
    }
    return best;
  }

  /** The caller on his feet (PedSystem.think, mode 'phone'): to his place, then turned round to where it happened. */
  think(c: Character, b: PedBrain, dt: number): void {
    const call = this.calls.find((k) => k.state === 'calling' && k.caller === c);
    if (!call) {
      b.mode = 'wander';
      return;
    }
    if (call.spot) {
      if (this.sim.peds.steerTo(c, call.spot.x, call.spot.z, AWAY_SPEED * b.speedMul, dt) < 0.6) this.ring(call);
      return;
    }
    c.moveSpeed = 0;
    c.heading = moveAngleTowards(c.heading, Math.atan2(call.x - c.pos.x, call.z - c.pos.z), 6 * dt);
    const p = call.slot.character;
    if (Math.hypot(p.pos.x - c.pos.x, p.pos.z - c.pos.z) < (p.vehicle || p.inventory.current !== 'fists' ? TOO_NEAR : TOO_NEAR_FISTS) && !this.hidden(c.pos.x, c.pos.z, p)) this.sim.peds.flee(c, p.pos.x, p.pos.z, p);
  }

  /**
   * The player of `slot` left the world (multiplayer): his calls under way are lost. Slot 0 is reused by the next player
   * to join, who must not get the stars for what the last one did.
   */
  forget(slot: PlayerSlot): void {
    for (const call of this.calls) {
      if (call.state !== 'calling' || call.slot !== slot) continue;
      call.state = 'lost';
      call.endedAt = this.sim.time;
      call.caller.phoneTimer = 0;
      this.sim.events.emit('witnessCall', { caller: call.caller, x: call.x, z: call.z, started: false });
    }
    for (let i = this.calls.length - 1; i >= 0; i--) if (this.calls[i]!.state !== 'calling') this.calls.splice(i, 1);
  }

  update(sim: Sim, _dt: number): void {
    for (const call of this.calls) {
      if (call.state !== 'calling') continue;
      const c = call.caller;
      // Killed or knocked down, the call is lost; gone off out of sight (despawned far away), it still goes through.
      if ((!c.removed && (!c.alive || c.state === 'knocked' || c.state === 'dead')) || call.slot.down) {
        call.state = 'lost';
        call.endedAt = sim.time;
        c.phoneTimer = 0;
        sim.events.emit('witnessCall', { caller: c, x: call.x, z: call.z, started: false });
        continue;
      }
      if (call.due === Infinity) {
        // On his way to a place to phone from: got there, run far enough, or out of time.
        if (!c.removed && c.brain && c.brain.mode !== 'phone') call.spot = null;
        if (c.removed || !c.brain) call.due = sim.time;
        else if (sim.time > call.giveUp || (!call.spot && this.safe(c, call.slot.character))) this.ring(call);
        else continue;
      }
      c.phoneTimer = Math.max(0, call.due - sim.time);
      if (sim.time < call.due) continue;
      call.state = 'reported';
      call.endedAt = sim.time;
      c.phoneTimer = 0;
      call.slot.wanted.reported(call.type, call.x, call.z);
      if (!c.removed && c.brain?.mode === 'phone') sim.peds.flee(c, call.x, call.z, call.slot.character);
      sim.events.emit('witnessCall', { caller: c, x: call.x, z: call.z, started: false });
    }
    for (let i = this.calls.length - 1; i >= 0; i--) if (this.calls[i]!.state !== 'calling') this.calls.splice(i, 1);
  }
}
