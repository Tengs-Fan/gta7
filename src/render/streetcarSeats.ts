// Where people are in a streetcar as its model has it (scripts/assets/cars/streetcar.py): its floor, its doors and its
// seats, in the frame of the section they are in (+x left, +y up from the rails, +z ahead).

import { STREETCAR_DOORS } from '../sim/specs';
import type { VehicleKind } from '../sim/specs';

/** The low floor over the rails, and somebody's hips over it on a seat (m). */
export const STREETCAR_FLOOR = 0.36;
export const STREETCAR_SIT = 0.565;

export interface StreetcarSeat {
  readonly x: number;
  readonly z: number;
  /** Facing ahead or back. */
  readonly way: 1 | -1;
}

const rows = (list: ReadonlyArray<readonly [number, 1 | -1]>): StreetcarSeat[] =>
  // (The seats by the windows first, the kerb's side before the other: a player looks out on the pavement.)
  [-0.98, 0.98, -0.56, 0.56].flatMap((x) => list.map(([z, way]) => ({ x, z, way })));
const FRONT_ROWS = [[-0.98, 1], [-2.42, 1], [-1.72, -1], [-3.12, 1]] as const;

export const STREETCAR_SEATS: Readonly<Partial<Record<VehicleKind, readonly StreetcarSeat[]>>> = {
  streetcar: rows(FRONT_ROWS),
  streetcarmid: rows([[1.62, -1], [-1.62, 1], [2.28, -1], [-2.28, 1]]),
  streetcarrear: rows(FRONT_ROWS.map(([z, way]) => [-z, -way as 1 | -1] as const)),
};

export const inStreetcar = (v: { kind: VehicleKind }): boolean => STREETCAR_DOORS[v.kind] !== undefined;

/** The seat of `v` that its passenger in seat `seat` (1 ..) of the simulation has. */
export const seatOf = (kind: VehicleKind, seat: number): StreetcarSeat | null => STREETCAR_SEATS[kind]?.[seat - 1] ?? null;
