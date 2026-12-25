// A scenic crossing on demand at either end. The passenger follows
// the real path. The streets passing beneath him stream in, the map follows,
// and only the places he actually flies over clear in the mist.
import { formatTime } from '../../core/math';
import { FLIGHT_TIME, GANGWAY, WESTWIND, flightAt, hasWestwind } from '../../world/westwind';
import type { Sim } from '../sim';
import type { PlayerView } from '../viewState';
import type { ActivityDef } from './types';
import { WestwindPilot } from './westwindPilot';

export const AIR_FARE = 45;
export const AIR_INK = 0xed6b40;

declare module './types' {
  interface JobKinds {
    westwind: WestwindJob;
  }
}

export interface WestwindJob {
  kind: 'westwind';
  from: number;
  pilot: WestwindPilot;
  elapsed: number;
  pose: ReturnType<typeof flightAt>;
}

export function airportOpen(sim: Sim): boolean {
  return !sim.multiplayer && hasWestwind(sim.world.layout);
}

/** On the pier just south of the floats. */
export function boardingPoint(i: number) {
  const p = WESTWIND[i]!;
  return { x: p.x + GANGWAY.x, y: p.deck, z: p.z + GANGWAY.apron + 2.1 };
}

function refusal(sim: Sim, slot: PlayerView): string | null {
  if (!airportOpen(sim) || slot.id !== 0) return 'Westwind Air is single-player only.';
  if (slot.wanted.level) return 'Westwind Air • Lose the cops before boarding.';
  if (sim.missions.active || sim.activities.busy) return 'Westwind Air • Finish your job first.';
  if (slot.progress.money < AIR_FARE) return `Westwind Air • You need $${AIR_FARE} for a ticket.`;
  return null;
}

export function flightPrompt(sim: Sim, slot: PlayerView, from: number): string {
  return refusal(sim, slot) ?? `Press E to fly to ${WESTWIND[1 - from]!.name} ($${AIR_FARE})`;
}

export function flightStatus(j: WestwindJob): string {
  return `${WESTWIND[1 - j.from]!.name.toUpperCase()} · ${formatTime(FLIGHT_TIME - j.elapsed)}`;
}

export const westwindActivity: ActivityDef<WestwindJob> = {
  kind: 'westwind',
  priority: -2,
  onFoot: true,
  canStart: () => false,
  prompt: () => null,

  start(host, p, _vehicle, arg) {
    const { slot, sim } = host;
    const from = Number(arg);
    if (p.state !== 'normal' || slot.down || slot.controlLock > 0 || !WESTWIND[from]) return false;
    const why = refusal(sim, slot);
    if (why) {
      host.say(why);
      return false;
    }
    slot.progress.spend(AIR_FARE);
    sim.events.emit('money', { amount: -AIR_FARE });
    p.state = 'inFlight';
    p.onGround = false;
    p.vel.x = p.vel.y = p.vel.z = 0;
    p.crouching = p.wantJump = false;
    p.crouch = p.moveSpeed = 0;
    slot.controlLock = FLIGHT_TIME + 1;
    const j: WestwindJob = { kind: 'westwind', from, elapsed: 0, pose: flightAt(from, 0), pilot: new WestwindPilot(sim.events, from) };
    host.job = j;
    host.say(`Westwind Air • Nonstop to ${WESTWIND[1 - from]!.name}`, 4);
    return true;
  },

  update(host, j, dt) {
    const { slot } = host;
    j.elapsed += dt;
    if (j.elapsed >= FLIGHT_TIME || slot.input.enterExit || slot.wanted.level) {
      host.end(`Westwind Air • Welcome to ${WESTWIND[1 - j.from]!.name}`);
      return;
    }
    j.pilot.update(j.elapsed);
    const s = j.pose = flightAt(j.from, j.elapsed);
    const p = slot.character;
    p.pos.x = s.x;
    p.pos.y = s.y + 1.38;
    p.pos.z = s.z;
    p.heading = s.heading;
  },

  end(host, j) {
    j.pilot.end();
    const p = host.slot.character;
    const to = 1 - j.from;
    const dock = boardingPoint(to);
    Object.assign(p.pos, dock);
    // Step clear of the boarding area, facing down the pier toward town.
    p.pos.z += 2.65;
    p.heading = to ? Math.PI / 2 : -Math.PI / 2;
    if (p.state === 'inFlight') p.state = 'normal';
    p.onGround = true;
    host.slot.controlLock = 0;
  },

  objectives: () => [],
  status: j => `WESTWIND · ${flightStatus(j)}`,
  abortText: () => '',
};
