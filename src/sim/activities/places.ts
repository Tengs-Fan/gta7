// Fixed places of the wave-1 activities and properties, laid out against the city's points of interest so that they
// move with them: service vehicle depots, the hospital drop-off, the courier office, Lou's export board and the crane,
// the garage across the street from the safehouse, the Pier Arcade and Azur Customs.

import { frameAt, inPlanRect, localX, localZ, planRect, toWorld, worldHeading, type Frame, type PlanRect } from '../../world/frame';
import { mkRect } from '../../world/layout';
import type { StaticWorld } from '../../world/staticWorld';
import type { VehicleKind } from '../specs';

export interface Spot {
  x: number;
  z: number;
  heading: number;
}

export interface Places {
  /** Where the activity vehicles stand ready (see serviceVehicles.ts), and a depot's sign (its width and the height of its lower edge) if not the one beside its vehicle. */
  depots: Array<Spot & { kind: VehicleKind; name: string; sign?: Spot & { width: number; bottom: number } }>;
  /** Saint-Azur General's ambulance bay, on the road at its door. */
  hospitalDrop: Spot & { radius: number };
  /** Azur Express: a car or bike stopped here is offered a courier run. */
  courier: Spot & { radius: number };
  /** Lou's export board (on foot) and the docks crane drop-off (in the car). */
  exportBoard: Spot;
  crane: PlanRect;
  /** The garage's four bays across the street from the safehouse, its walk-up marker and the area that counts as inside. */
  garageBays: Spot[];
  garageMarker: Spot;
  garageArea: PlanRect;
  /** The Pier Arcade's marker on Azur Pier. */
  arcade: Spot;
  /** Azur Customs: the drive-in bay. */
  customsBay: PlanRect;
  customsSign: Spot;
}

const cache = new WeakMap<StaticWorld, Places>();

function poi(world: StaticWorld, id: string): { x: number; z: number; heading: number; frame: Frame } {
  const p = world.layout.pois.find((q) => q.id === id);
  if (!p) throw new Error(`no POI ${id}`);
  return p;
}

/** The spot `dx`, `dz` from a point of interest in its block's plan, turned `heading` there. */
function by(p: { x: number; z: number; frame: Frame }, dx: number, dz: number, heading: number): Spot {
  const f = p.frame;
  return { x: p.x + (f.cos * dx + f.sin * dz), z: p.z + (f.cos * dz - f.sin * dx), heading: worldHeading(f, heading) };
}

/** The spot (x, z) of a site's plan. */
function at(site: PlanRect, x: number, z: number, heading: number): Spot {
  return { ...toWorld(site.frame, x, z), heading: worldHeading(site.frame, heading) };
}

/** The rectangle from (x0, z0) to (x1, z1) off a point of interest, in its block's plan. */
function area(p: { x: number; z: number; frame: Frame }, x0: number, z0: number, x1: number, z1: number): PlanRect {
  const f = p.frame;
  const x = localX(f, p.x, p.z);
  const z = localZ(f, p.x, p.z);
  return planRect(f, mkRect(x + x0, z + z0, x + x1, z + z1));
}

export function places(world: StaticWorld): Places {
  let p = cache.get(world);
  if (p) return p;
  const home = poi(world, 'safehouse');
  const hospital = poi(world, 'hospital');
  const police = poi(world, 'police');
  const lou = poi(world, 'lou');
  const bank = poi(world, 'bank');
  const pier = world.layout.decks.find((d) => d.name === 'Azur Pier')!;
  // Lou ships from Port Azur, across town from the crane on Glass Inlet.
  const cranes = world.layout.props.filter((q) => q.kind === 'crane' && q.x >= world.bounds.landMinX).sort((a, b) => a.x - b.x);
  const crane = cranes[Math.floor(cranes.length / 2)] ?? { x: lou.x - 137, z: lou.z + 131, rot: 0 };
  // The parking lot across the street from the safehouse door: four bays along its east side, facing the wall.
  const bays = { x: 1.4, z: 25.2 };
  p = {
    depots: [
      { kind: 'ambulance', name: 'Saint-Azur General', ...by(hospital, -22.5, -7.8, 0) },
      // In the passage between SAPD Central and the building west of it, nose out to Central Ave and back from the
      // pavement's walking line; nearer the west wall, so there is room to walk past and to get in on the driver's side.
      {
        kind: 'firetruck', name: 'SAFD Station 1', ...by(police, -5, -6, 0),
        // Over the way out, its posts by the walls.
        sign: { ...by(police, -4.55, -3, 0), width: 4.1, bottom: 3.35 },
      },
    ],
    hospitalDrop: { ...by(hospital, 0, 6.5, -Math.PI / 2), radius: 8 },
    courier: { ...by(bank, -4.2, -9, Math.PI), radius: 7 },
    exportBoard: { ...by(lou, 6, 0, 0), heading: lou.heading },
    crane: planRect(frameAt(crane.x, crane.z, crane.x, crane.z, crane.rot), mkRect(crane.x - 12, crane.z - 22, crane.x + 12, crane.z - 8)),
    garageBays: [0, 1, 2, 3].map((k) => by(home, bays.x, bays.z + k * 3.4, Math.PI / 2)),
    garageMarker: by(home, -4.5, 20.6, 0),
    garageArea: area(home, bays.x - 3.4, bays.z - 2.2, bays.x + 3.4, bays.z + 3 * 3.4 + 2.2),
    arcade: at({ ...pier.rect, frame: pier.frame }, pier.rect.minX + 135, (pier.rect.minZ + pier.rect.maxZ) / 2 - 2.5, Math.PI),
    customsBay: area(hospital, -10.5, 147, -2.5, 159),
    customsSign: by(hospital, -6.5, 146.5, 0),
  };
  // Where the streets bend, those that stand across a street or beside a building have lots of their own.
  const { garage, customs, ambulance, firetruck } = world.layout.sites ?? {};
  if (garage) {
    const [x, z] = [garage.maxX - 3.6, garage.minZ + 2.2];
    p.garageBays = [0, 1, 2, 3].map((k) => at(garage, x, z + k * 3.4, Math.PI / 2));
    p.garageMarker = at(garage, x - 5.9, z - 4.6, 0);
    p.garageArea = planRect(garage.frame, mkRect(x - 3.4, z - 2.2, x + 3.4, z + 3 * 3.4 + 2.2));
  }
  if (ambulance) Object.assign(p.depots[0]!, at(ambulance, (ambulance.minX + ambulance.maxX) / 2, ambulance.maxZ - 5, 0));
  if (firetruck) {
    // Between the walls: SAPD Central's stands 1.2 m in from its parcel's edge.
    const x = (firetruck.minX + firetruck.maxX + 1.2) / 2;
    Object.assign(p.depots[1]!, at(firetruck, x - 0.3, firetruck.maxZ - 4.5, 0), { sign: { ...at(firetruck, x, firetruck.maxZ - 1.5, 0), width: 4.1, bottom: 3.35 } });
  }
  if (customs) {
    const x = (customs.minX + customs.maxX) / 2;
    p.customsBay = planRect(customs.frame, mkRect(x - 4, customs.maxZ - 13, x + 4, customs.maxZ - 1));
    p.customsSign = at(customs, x, customs.maxZ - 13.5, 0);
  }
  if (world.layout.plan.name === 'lakefront') {
    // Beside the trailhead sign, aimed straight at the start line 15 m north and 7 m west.
    p.depots.push({ kind: 'sportbike', name: 'Seawall Sprint', x: -2733, z: -50, heading: Math.atan2(-7, -15) });
  }
  cache.set(world, p);
  return p;
}

export function inRect(r: PlanRect, x: number, z: number): boolean {
  return inPlanRect(r.frame, r, x, z);
}
