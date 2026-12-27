// The three named services have centred doors on the west pavement. Keep the
// signs, spawn points and map pins on the same doors as the street is built.
import { WEST_BUILDINGS } from './westBlocks';

function entrance(building: number, name: string) {
  const { minX, minZ, maxZ } = WEST_BUILDINGS[building]!;
  return { building, name, x: minX - 1.3, z: (minZ + maxZ) / 2, heading: -Math.PI / 2 };
}

export const SUNWARD_REACH = 1.65;
export const BLUE_HOUR = entrance(91, 'Blue Hour Vintage');
export const SOUTH_CLINIC = entrance(79, 'Southbank Clinic');
export const HARBOUR_POLICE = entrance(33, 'Harbour Police');
