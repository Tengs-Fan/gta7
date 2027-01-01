// Petrol and battery range are measured in real road metres, independent of
// the city clock. An ordinary commute barely moves the gauge.
import { Rng } from '../core/rng';
import { energyStationAt, marineStationAt, type EnergyStation } from '../world/energy';
import type { StaticWorld } from '../world/staticWorld';
import type { Vehicle } from './entities';
import type { Sim } from './sim';
import { STREETCAR_DOORS, VEHICLE_SPECS, type VehicleKind } from './specs';
import type { PlayerView } from './viewState';

/** The same model can have a combustion or battery drivetrain. */
const ELECTRIC_SHARE: Partial<Record<VehicleKind, number>> = {
  compact: 0.32, sedan: 0.2, taxi: 0.15, sports: 0.14, pickup: 0.07, van: 0.08,
};
export const LOW_ENERGY = 0.15;
export const SERVICE_SPEED = 0.45;

export function usesEnergy(kind: VehicleKind): boolean {
  return !VEHICLE_SPECS[kind].boat?.oars && STREETCAR_DOORS[kind] === undefined;
}

export function canBeElectric(kind: VehicleKind): boolean {
  return ELECTRIC_SHARE[kind] !== undefined;
}

/** Repainting and garage upgrades do not change the tank or battery. */
export function fullRange(v: Vehicle): number {
  if (v.spec.class === 'boat') return v.spec.boat?.sails ? 90_000 : 45_000;
  if (v.spec.class === 'bike') return 78_000;
  if (v.kind === 'compact') return v.isElectric ? 93_000 : 101_000;
  if (v.kind === 'sports') return v.isElectric ? 85_000 : 80_000;
  if (v.spec.mass >= 1800) return v.isElectric ? 81_000 : 86_000;
  return v.isElectric ? 96_000 : 92_000;
}

/** A separate stream keeps the traffic, paint and damage rolls unchanged.
 * Six in a hundred second-hand vehicles start low, with at least 6.5 km left. */
export function initialEnergy(v: Vehicle): void {
  if (!usesEnergy(v.kind)) return;
  const rng = new Rng(Math.imul(v.id, 0x9e3779b1) ^ 0x6d4f01);
  v.isElectric = rng.chance(ELECTRIC_SHARE[v.kind] ?? 0);
  // (A boat at a berth has been filled at the dock.)
  v.energy = rng.chance(0.06) && v.spec.class !== 'boat' ? rng.range(6500 / fullRange(v), 0.14) : rng.range(0.5, 0.95);
}

/** A single percentage point is the smallest unit the gauge and checkout
 * use, including in a multiplayer snapshot. Zero is reserved for empty. */
export function energyPercent(level: number): number {
  return level <= 0 ? 0 : Math.max(1, Math.round(level * 100));
}

/** Show the last kilometre in metres so the gauge never promises zero
 * range before the reserve takes over. */
export function rangeLabel(v: Vehicle): string {
  const metres = v.energy * fullRange(v);
  if (!metres) return 'RESERVE';
  if (metres < 1000) return Math.ceil(metres) + ' m';
  return (metres < 10_000 ? (metres / 1000).toFixed(1) : Math.round(metres / 1000)) + ' km';
}

/** Cars parked in a save from before fuel was introduced start full. */
export function savedEnergy(raw: unknown): number {
  return typeof raw === 'number' && raw >= 0 && raw <= 1 ? raw : 1;
}

/** What the reserve supply still does (m/s): a boat creeps home on it. */
const RESERVE = 12;
const RESERVE_AFLOAT = 4;

/** Released throttle at 12 m/s on the reserve supply. The driver keeps the
 * brakes and reverse, can climb away from a stop, and can coast downhill. */
export function driveEnergy(v: Vehicle, dt: number, sim: Sim, slot: PlayerView): void {
  if (v.driver !== slot.character || !usesEnergy(v.kind) || !v.drivable) return;
  if (v.speed > 0.1 && !v.airborne) v.energy = Math.max(0, v.energy - v.speed * dt / fullRange(v));
  if (v.energy > 0 || sim.missions.active || sim.activities.jobOf(slot.id)) return;
  if (v.forwardSpeed >= 0) v.controls.throttle *= Math.max(0, Math.min(0.6, ((v.spec.class === 'boat' ? RESERVE_AFLOAT : RESERVE) - v.forwardSpeed) / 5));
}

export function gritsClosed(world: StaticWorld): boolean {
  return world.layout.country.places.town.pumps.some(i => world.grid.colliders[world.propColliders[i]!]!.broken);
}

/** The same test gates the key, prompt and server-side payment. */
export function serviceStation(world: StaticWorld, slot: PlayerView): EnergyStation | undefined {
  const p = slot.character;
  const v = p.vehicle;
  if (!v || p.state !== 'inVehicle' || v.driver !== p || slot.down || slot.controlLock > 0 ||
      !v.drivable || !usesEnergy(v.kind) || v.removed || v.burning || v.airborne || v.speed > SERVICE_SPEED) return;
  const station = v.spec.class === 'boat' ? marineStationAt(v.pos.x, v.pos.z, v.halfW, world.layout.plan.name) : energyStationAt(v.pos.x, v.pos.z, world.layout.plan.name);
  return station?.id === 'grits' && gritsClosed(world) ? undefined : station;
}

/** A tap buys the missing amount, or just what the driver can afford.
 * An empty wallet still buys a short courtesy top-up when the gauge is red. */
export function energyOffer(v: Vehicle, money: number): { price: number; level: number; label: string } {
  const percent = energyPercent(v.energy);
  if (percent >= 100) return { price: 0, level: v.energy, label: v.isElectric ? 'Battery full' : 'Tank full' };
  const cost = v.isElectric ? 28 : v.spec.class === 'bike' || v.kind === 'jetski' ? 18 : v.spec.mass >= 1800 ? 72 : 52;
  const full = Math.ceil((100 - percent) * cost / 100);
  const price = Math.min(full, money);
  if (price === 0) {
    const level = percent < 10 ? 0.1 : v.energy;
    const label = level > v.energy ? 'Press E for a free top-up to 10%' : 'You need $1 to top up';
    return { price, level, label };
  }
  const level = price === full ? 1 : Math.min(1, v.energy + price / cost);
  const action = price < full ? 'top up' : v.isElectric ? 'charge' : 'refuel';
  return { price, level, label: `Press E to ${action} • $${price}` };
}

export function servicePrompt(world: StaticWorld, slot: PlayerView): string | null {
  if (!serviceStation(world, slot)) return null;
  return energyOffer(slot.character.vehicle!, slot.progress.money).label;
}

/** True when E belongs to the pumps, even when the customer is already full. */
export function serviceVehicle(sim: Sim, slot: PlayerView): boolean {
  if (!serviceStation(sim.world, slot)) return false;
  const v = slot.character.vehicle!;
  const { price, level } = energyOffer(v, slot.progress.money);
  if (level <= v.energy || !slot.progress.spend(price)) return true;
  v.energy = level;
  if (price) sim.events.emit('money', { amount: -price, ...slot.tag });
  const text = `${v.isElectric ? 'Battery' : 'Fuel'} ${energyPercent(v.energy)}% • ${rangeLabel(v)} range`;
  sim.events.emit('message', { text, duration: 2.6, ...slot.tag });
  return true;
}
