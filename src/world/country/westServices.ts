// The three named services have centred doors on the west pavement. Keep the
// signs, spawn points and map pins on the same doors as the street is built.
import type { WestParcel } from './southParcels';
import { westFrontage } from './westBlocks';

function entrance(block: WestParcel, index: number, name: string) {
  const { minX, minZ, maxZ, id: building } = westFrontage(block, 'W')[index]!;
  return { building, name, x: minX - 1.3, z: (minZ + maxZ) / 2, heading: -Math.PI / 2 };
}

export const SUNWARD_REACH = 1.65;
export const BLUE_HOUR = entrance('wren', 3, 'Blue Hour Vintage');
export const SOUTH_CLINIC = entrance('mural', 1, 'Southbank Clinic');
export const HARBOUR_POLICE = entrance('civic', 5, 'Harbour Police');
