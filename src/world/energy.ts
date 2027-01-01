// The pin and the driving route end on the clear lane between the two pump islands.
// Both sides of an island have hoses and charging leads.
export interface EnergyStation {
  id: string;
  name: string;
  x: number;
  z: number;
  yaw: number;
}

const GRITS: EnergyStation = { id: 'grits', name: 'Gas & Grits', x: -790, z: -290, yaw: Math.PI };
export const CORDAGE_STATION: EnergyStation = { id: 'cordage', name: 'Cordage Service', x: -3192, z: 831.5, yaw: Math.PI };
export const PASS_STATION: EnergyStation = { id: 'pass', name: 'Valley Cross', x: -1863, z: 84, yaw: -Math.PI / 2 };
// Local +Z points into the forecourt. The street approach points to the clear centre lane.
export const ENERGY_STATIONS: readonly EnergyStation[] = [
  GRITS,
  CORDAGE_STATION,
  { id: 'shore', name: 'Northshore Fuel', x: 555, z: -441, yaw: 1.853 },
  { id: 'harbor', name: 'Harbor Service', x: -437, z: 294, yaw: 0 },
  { id: 'fir', name: 'Fir Street Fuel', x: -3285, z: 76, yaw: Math.PI / 2 },
  PASS_STATION,
];
export const PASS_APRON = {
  minX: PASS_STATION.x - 12, minZ: PASS_STATION.z - 14,
  maxX: PASS_STATION.x + 18.6, maxZ: PASS_STATION.z + 14,
};
const LEGACY_STATIONS = [GRITS, PASS_STATION];
export const ISLAND_X = 5.6;
export const CANOPY_Y = 4.85;
export const CANOPY = { minX: -11.6, minZ: -6.8, maxX: 11.6, maxZ: 6.8 };
export const PUMP_ISLANDS = [-ISLAND_X, ISLAND_X].map(x => ({ minX: x - 0.74, minZ: -4.95, maxX: x + 0.74, maxZ: 4.95 }));
export const STATION_SIGN = { minX: 10.5, minZ: -9.8, maxX: 12.3, maxZ: -9.24 };

export function energyStations(planName = 'lakefront'): readonly EnergyStation[] {
  return planName === 'lakefront' ? ENERGY_STATIONS : LEGACY_STATIONS;
}

/** Where boats fuel: a pump on a pier (its place, `yaw` its face, the water at its back) with room to lie alongside. Lakefront only. */
export const MARINE_STATIONS: readonly EnergyStation[] = [
  { id: 'marinaDock', name: 'Marina fuel dock', x: 628.2, z: 446, yaw: -Math.PI / 2 },
  { id: 'cedarDock', name: 'Cedar Pier fuel dock', x: -3932, z: 64.8, yaw: Math.PI },
  { id: 'jettyDock', name: 'Harbourfront fuel dock', x: 18, z: 675.2, yaw: 0 },
  { id: 'lakeDock', name: 'Lake Collines fuel dock', x: -1897, z: -265.2, yaw: Math.PI },
];
/** The hose reaches a hull this near the pump (m). */
const HOSE = 5.5;

export function marineStations(planName = 'lakefront'): readonly EnergyStation[] {
  return planName === 'lakefront' ? MARINE_STATIONS : [];
}

/** The fuel dock a boat at (x, z), `halfW` to its side, lies at. */
export function marineStationAt(x: number, z: number, halfW: number, planName = 'lakefront'): EnergyStation | undefined {
  return marineStations(planName).find((s) => Math.hypot(x - s.x, z - s.z) < HOSE + halfW);
}

export function energyStationAt(x: number, z: number, planName = 'lakefront'): EnergyStation | undefined {
  for (const s of energyStations(planName)) {
    const dx = x - s.x, dz = z - s.z;
    if (Math.abs(dx) > 13 || Math.abs(dz) > 13) continue;
    const c = Math.cos(s.yaw), a = Math.sin(s.yaw);
    if (Math.abs(dx * c - dz * a) <= 11 && Math.abs(dz * c + dx * a) <= 6.5) return s;
  }
  return undefined;
}

export function nearestEnergy(x: number, z: number, planName = 'lakefront', gritsClosed = false, afloat = false): EnergyStation {
  const list = afloat ? marineStations(planName) : energyStations(planName);
  let closest = list[0] ?? GRITS, best = Infinity;
  for (const s of list) {
    if (gritsClosed && s === GRITS) continue;
    const d = (x - s.x) ** 2 + (z - s.z) ** 2;
    if (d < best) {
      closest = s;
      best = d;
    }
  }
  return closest;
}
