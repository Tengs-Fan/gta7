// Kai's own old truck. It has stood under a sheet beside Mama Lou's garage for the six years he was away, and nobody
// gets into it there; she gives him the keys once Wheels is done (missions/lou.ts). From then on it stands by the
// safehouse, with its paint and mods, and is back there when he has left it far behind or wrecked it.
//
// It takes neither one of sim.newId's nor a draw of sim.rng: a run without him near it goes as it did before there was one.

import { Vehicle } from './entities';
import { savedEnergy } from './energy';
import { MAX_MOD_LEVEL, setMods, type ModLevels } from './mods';
import { registerSaveCodec } from './saveExt';
import { type Frame, localX, localZ, worldHeading, worldX, worldZ } from '../world/frame';
import type { Sim } from './sim';
import { VEHICLE_SPECS } from './specs';
import { registerSystem } from './systems';

/** The entity's id: far past any the sim hands out, as the contacts' are (missions/people.ts). */
export const OWN_CAR_ID = 900010;
export const OWN_CAR_KEY = 'truck';
const KIND = 'pickup';
/** A blue that has seen some sun. */
const PAINT = 0x6d8f8c;

/** Where it stands, nose to the street: beside Lou's garage, and beside the safehouse. */
export type PlaceId = 'yard' | 'home';
/** In the yard its middle is this far (m) off the garage's wall, between the tyres and Lou, and this far behind the garage's front. */
const OFF_WALL = 3.7;
const BEHIND_FRONT = 8;
/** At home its nose is this far back from the pavement on its drive (layout.sites). */
const FROM_PAVEMENT = 0.7;
/** On the old grid, where the safehouse has a forecourt: this far to the left of its mark, and back from it. */
const FORECOURT = { left: 7.5, back: 3.4 } as const;

/** It is put out within NEAR m of the player, where he does not see it come, and taken away past LEFT m, on a job past LEFT_ON_JOB. */
const NEAR = 150;
const LEFT = 240;
const LEFT_ON_JOB = 420;
/** The first moment (s) of a game: nobody has seen yet what stands where. */
const FIRST = 0.5;
/** The sheet comes off in this long (s). */
const PULL = 1.8;

interface Own {
  car: Vehicle | null;
  since: number;
  /** The sheet is being pulled off. */
  pulled: boolean;
  color: number;
  energy: number;
  mods: ModLevels;
}
const own = new WeakMap<Sim, Own>();
const waiting = new WeakSet<Vehicle>();

/** Leave the truck where Kai parked it for a return trip on foot or by boat.
 * Its ordinary persistent flag already excludes it from traffic streaming. */
export function holdOwnCar(v: Vehicle, hold: boolean): void {
  if (hold) waiting.add(v);
  else waiting.delete(v);
}

function stateOf(sim: Sim): Own {
  let o = own.get(sim);
  if (!o) own.set(sim, (o = { car: null, since: sim.time, pulled: false, color: PAINT, energy: 1, mods: { engine: 0, brakes: 0, tyres: 0 } }));
  return o;
}

export const isOwnCar = (v: Vehicle): boolean => v.id === OWN_CAR_ID;

/** His truck, while it stands (or drives) anywhere near him. */
export function ownCar(sim: Sim): Vehicle | null {
  const v = own.get(sim)?.car;
  return v && !v.removed ? v : null;
}

/** Whether Lou has given him the keys. */
export const hasOwnCar = (sim: Sim): boolean => !sim.multiplayer && sim.progress.hasDone('wheels');

/** Where it stands at one of its places. */
export function spotOf(sim: Sim, id: PlaceId): { x: number; z: number; heading: number } {
  const { garages, pois, sites } = sim.world.layout;
  const at = (f: Frame, x: number, z: number, heading: number) => ({ x: worldX(f, x, z), z: worldZ(f, x, z), heading: worldHeading(f, heading) });
  if (id === 'yard') {
    const { frame, rect } = garages.find((g) => g.poi === 'lou')!;
    return at(frame, rect.maxX + OFF_WALL, rect.minZ + BEHIND_FRONT, Math.PI);
  }
  const drive = sites?.truck;
  if (drive) return at(drive.frame, (drive.minX + drive.maxX) / 2, drive.maxZ - VEHICLE_SPECS[KIND].length / 2 - FROM_PAVEMENT, 0);
  const { frame, x, z } = pois.find((p) => p.id === 'safehouse')!;
  return at(frame, localX(frame, x, z) + FORECOURT.left, localZ(frame, x, z) - FORECOURT.back, 0);
}

/** What stands where it is to stand leaves no room for it. */
function taken(sim: Sim, at: { x: number; z: number }): boolean {
  const r = VEHICLE_SPECS[KIND].length / 2;
  return sim.vehicles.some((v) => !v.removed && Math.hypot(v.pos.x - at.x, v.pos.z - at.z) < r + v.halfL) || sim.characters.some((c) => !c.removed && Math.hypot(c.pos.x - at.x, c.pos.z - at.z) < r + 0.5);
}

function putOut(sim: Sim, o: Own, id: PlaceId): Vehicle {
  const at = spotOf(sim, id);
  const v = new Vehicle(OWN_CAR_ID, KIND, at.x, sim.world.groundHeight(at.x, at.z), at.z, at.heading, o.color);
  v.isElectric = false;
  v.energy = o.energy;
  setMods(v, o.mods);
  v.spawnTime = sim.time;
  v.persistent = true;
  // (His: getting in steals nothing.)
  v.usedByPlayer = true;
  v.cover = id === 'yard' ? 1 : 0;
  v.controls.handbrake = true;
  sim.vehicles.push(v);
  o.car = v;
  o.pulled = false;
  return v;
}

/** The truck under its sheet beside the garage, for the scene that gives it to him (behind a black screen); null when something else stands there. */
export function truckInTheYard(sim: Sim): Vehicle | null {
  if (sim.multiplayer) return null;
  const o = stateOf(sim);
  const v = ownCar(sim);
  if (v) return v;
  return taken(sim, spotOf(sim, 'yard')) ? null : putOut(sim, o, 'yard');
}

/** Lou pulls the sheet off. */
export function pullSheet(sim: Sim): void {
  const o = own.get(sim);
  if (o?.car) o.pulled = true;
}

registerSystem({
  id: 'ownCar',
  slot: 'afterMissions',
  reset: (sim) => {
    own.delete(sim);
  },
  update(sim, dt) {
    if (sim.multiplayer) return;
    const o = stateOf(sim);
    const his = hasOwnCar(sim);
    const v = o.car;
    if (!v || v.removed) {
      o.car = null;
      const id = his ? 'home' : 'yard';
      const at = spotOf(sim, id);
      const seen = () => sim.time - o.since > FIRST && sim.isVisible(at.x, sim.world.groundHeight(at.x, at.z) + 0.5, at.z);
      if (sim.distToPlayer(at.x, at.z) < NEAR && !sim.missions.scene && !seen() && !taken(sim, at)) putOut(sim, o, id);
      return;
    }
    if (v.cover > 0) {
      // Nothing gets through the sheet.
      v.health = v.spec.health;
      v.burning = false;
      if (his && !sim.missions.scene && !sim.missions.active) o.pulled = true;
      if (o.pulled) v.cover = Math.max(0, v.cover - dt / PULL);
    } else {
      o.color = v.color;
      o.energy = v.energy;
      o.mods = { ...v.mods };
    }
    if (v.driver || v.passengers.some(Boolean)) return;
    // A wreck is a wreck like any other, and goes as they go.
    if (!v.drivable) {
      v.persistent = false;
      return;
    }
    if (sim.distToPlayer(v.pos.x, v.pos.z) > (sim.missions.active ? LEFT_ON_JOB : LEFT) &&
        !waiting.has(v) && !sim.isVisible(v.pos.x, v.pos.y + 0.5, v.pos.z)) sim.removeVehicle(v);
  },
});

interface OwnSave extends ModLevels {
  color: number;
  energy: number;
}

const level = (n: unknown): number => (typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= MAX_MOD_LEVEL ? n : 0);

registerSaveCodec<OwnSave>({
  key: OWN_CAR_KEY,
  serialize: (sim) => {
    const o = own.get(sim);
    if (!o) return undefined;
    const energy = o.car?.energy ?? o.energy;
    if (energy === 1 && o.color === PAINT && !o.mods.engine && !o.mods.brakes && !o.mods.tyres) return undefined;
    return { color: o.color, energy, ...o.mods };
  },
  parse: (raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
    const e = raw as Record<string, unknown>;
    const color = typeof e.color === 'number' && Number.isInteger(e.color) && e.color >= 0 && e.color <= 0xffffff ? e.color : PAINT;
    return { color, energy: savedEnergy(e.energy), engine: level(e.engine), brakes: level(e.brakes), tyres: level(e.tyres) };
  },
  apply: (sim, { color, energy, ...mods }) => {
    Object.assign(stateOf(sim), { color, energy: savedEnergy(energy), mods });
  },
});
