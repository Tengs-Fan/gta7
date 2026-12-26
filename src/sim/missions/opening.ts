// The first seconds of a new game: a city bus lets Kai off outside the safehouse and drives away down the street, his
// phone rings, and Lou's call (the first lines of Wheels, which the game starts then) goes on into play. Any of the keys
// that skip a scene end it at once. The simulation walks him and drives the bus; the camera is render/sceneCamera.ts's.

import type { Character, Vehicle } from '../entities';
import { neutralInput } from '../input';
import { VEHICLE_SPECS } from '../specs';
import { BUS_DOOR } from '../streetLife';
import type { Sim } from '../sim';
import type { DriverAI } from '../driver';
import { registerSystem } from '../systems';
import { laneDX, laneDZ, laneHeading, laneRight, laneX, laneZ } from '../../world/roads';

/** 'bus': he gets off it. 'street': over his shoulder, the bus going off down the street. 'phone': his face as Lou calls. */
export type OpeningShot = 'bus' | 'street' | 'phone';

export interface Opening {
  readonly player: Character;
  readonly bus: Vehicle;
  /** Kerb point at the open entrance, fixed as the bus pulls away. */
  readonly kerb: { x: number; z: number };
  /** The way the bus goes (unit vector): the camera's down the street. */
  readonly dx: number;
  readonly dz: number;
  shot: OpeningShot;
  /** Sim time the shot began. */
  shotAt: number;
  readonly start: number;
}

/** The shots begin this long (s) into it, and it is over at the last. */
const STREET_AT = 3.8;
const PHONE_AT = 8.2;
const END_AT = 11.4;
/** The bus pulls away this long (s) in. */
const LEAVES_AT = 2.4;
/** Both feet are down before he sets off along the pavement. */
export const STEP_DOWN = 1.32;
const BUS_L = VEHICLE_SPECS.bus.length;
/** No stroller starts a shot within this far (m) of him on the side the lens is: at a walk, none reaches it before the cut. */
const LENS_CLEAR = 16;

interface State {
  o: Opening;
  /** The bus's driver, held back until it leaves. */
  ai: DriverAI | null;
  /** Where he walks to. */
  to: { x: number; z: number };
  jumpWas: boolean;
}

const running = new WeakMap<Sim, State>();

/** The opening being played, or null. */
export function openingOf(sim: Sim): Opening | null {
  return running.get(sim)?.o ?? null;
}

/** Whether the opening has come to Lou's call. */
export function openingRings(sim: Sim): boolean {
  return running.get(sim)?.o.shot === 'phone';
}

/** Begins the opening with the player where a new game puts him; false (and nothing changed) when the street there has no room for the bus. */
export function beginOpening(sim: Sim): boolean {
  const p = sim.player;
  if (sim.multiplayer || p.vehicle || running.has(sim)) return false;
  const { lane, s, dist } = sim.roads.nearestLane(p.pos.x, p.pos.z);
  // Stop the door a couple of paces before home. The lane position is the bus centre,
  // so the front entrance is ahead of it. The kerb must be on the entrance side.
  const along = s - BUS_DOOR.z - 2.15;
  const [dx, dz] = [laneDX(lane, along - BUS_L / 2), laneDZ(lane, along - BUS_L / 2)];
  const ahead = lane.length - along;
  const kerb = laneRight(lane, p.pos.x, p.pos.z);
  if (dist > 7 || kerb < 2.4 || along < BUS_L || ahead < BUS_L) return false;
  const x = laneX(lane, along - BUS_L / 2);
  const z = laneZ(lane, along - BUS_L / 2);
  const mid = { x: x + dx * (BUS_L / 2), z: z + dz * (BUS_L / 2) };
  for (const v of sim.vehicles) if (!v.removed && Math.hypot(v.pos.x - mid.x, v.pos.z - mid.z) < 22) v.removed = true;
  const bus = sim.spawnVehicle('bus', mid.x, mid.z, laneHeading(lane, along - BUS_L / 2));
  bus.owner = 'traffic';
  sim.addDriver(bus, 'civilian', 'traffic');
  bus.doorOpen = true;
  const ai = bus.ai;
  ai?.setLane(lane, along);
  bus.ai = null;
  const to = { x: p.pos.x, z: p.pos.z };
  // On the pavement by the open door.
  const off = bus.halfW + 0.81;
  p.pos.x = mid.x + dx * BUS_DOOR.z - dz * off;
  p.pos.z = mid.z + dz * BUS_DOOR.z + dx * off;
  p.pos.y = sim.world.groundHeight(p.pos.x, p.pos.z);
  p.heading = Math.atan2(to.x - p.pos.x, to.z - p.pos.z);
  const o: Opening = { player: p, bus, kerb: { x: p.pos.x, z: p.pos.z }, dx, dz, shot: 'bus', shotAt: sim.time, start: sim.time };
  const st: State = { o, ai, to, jumpWas: true };
  running.set(sim, st);
  clearPavement(sim, st, -LENS_CLEAR, LENS_CLEAR);
  return true;
}

/** Ends the opening at once: he stands where a new game puts him, the bus on its way. */
export function endOpening(sim: Sim): void {
  const st = running.get(sim);
  if (!st) return;
  running.delete(sim);
  leave(st);
  clearPavement(sim, st, -LENS_CLEAR, 0);
  const p = st.o.player;
  p.phoneTimer = 0;
  if (p.vehicle || !p.alive) return;
  p.pos.x = st.to.x;
  p.pos.z = st.to.z;
  p.pos.y = sim.world.groundHeight(p.pos.x, p.pos.z);
  p.vel.x = p.vel.z = 0;
  p.heading = Math.atan2(st.o.dx, st.o.dz);
}

/** Takes the strollers off his pavement between `from` and `until` metres down the street from him. */
function clearPavement(sim: Sim, st: State, from: number, until: number): void {
  const { dx, dz } = st.o;
  for (const c of sim.characters) {
    if (c.owner !== 'ped' || c.role !== 'civilian' || c.persistent || c.missionTag !== '' || c.vehicle) continue;
    const [x, z] = [c.pos.x - st.to.x, c.pos.z - st.to.z];
    const along = x * dx + z * dz;
    if (along > from && along < until && Math.abs(x * -dz + z * dx) < 5) c.removed = true;
  }
}

function leave(st: State): void {
  st.o.bus.doorOpen = false;
  if (st.ai && !st.o.bus.ai) st.o.bus.ai = st.ai;
  st.ai = null;
}

registerSystem({
  id: 'opening',
  slot: 'preInput',
  update(sim) {
    const st = running.get(sim);
    if (!st) return;
    const { o, to } = st;
    const p = o.player;
    const slot = sim.players[0]!;
    const inp = slot.input;
    const jump = inp.jump || inp.interact || inp.enterExit || inp.firePressed;
    const pressed = jump && !st.jumpWas;
    st.jumpWas = jump;
    const t = sim.time - o.start;
    if (pressed || t >= END_AT || !p.alive || sim.playerDown || sim.wanted.level > 0 || p.state !== 'normal') {
      slot.input = neutralInput();
      endOpening(sim);
      return;
    }
    const shot: OpeningShot = t < STREET_AT ? 'bus' : t < PHONE_AT ? 'street' : 'phone';
    if (shot !== o.shot) {
      o.shot = shot;
      o.shotAt = sim.time;
      // The lens turns round with the cut: whoever would walk into the shot goes while it cannot see them.
      clearPavement(sim, st, shot === 'street' ? -LENS_CLEAR : 0, shot === 'street' ? 0 : LENS_CLEAR);
      if (shot === 'street') sim.events.emit('big', { text: 'SAINT-AZUR', sub: 'First day out', style: 'title', duration: 3.2 });
    }
    if (t >= LEAVES_AT - 0.44) o.bus.doorOpen = false;
    if (t >= LEAVES_AT) leave(st);
    if (shot === 'phone') p.phoneTimer = 1;
    // He walks to the middle of the pavement, then turns after the bus.
    const walk = { ...neutralInput(), aimOrigin: inp.aimOrigin, aimDir: inp.aimDir };
    const far = Math.hypot(to.x - p.pos.x, to.z - p.pos.z);
    if (t > STEP_DOWN && far > 0.14 && shot === 'bus') {
      walk.moveZ = 0.5;
      walk.cameraYaw = Math.atan2(to.x - p.pos.x, to.z - p.pos.z);
    } else if (t > LEAVES_AT) {
      const want = Math.atan2(o.dx, o.dz);
      const by = Math.atan2(Math.sin(want - p.heading), Math.cos(want - p.heading));
      p.heading += Math.max(-0.05, Math.min(0.05, by * 0.12));
      walk.cameraYaw = p.heading;
    }
    slot.input = walk;
  },
});
