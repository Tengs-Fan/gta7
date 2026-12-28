// Where people are in a streetcar as its model has it (scripts/assets/cars/streetcar.py): its floor, its doors and its
// seats, in the frame of the section they are in (+x left, +y up from the rails, +z ahead).

import { STREETCAR_DOORS } from '../sim/specs';
import { CEDAR_SEAT } from '../world/cedarLoop';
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
  // (The seats by the windows first, the kerb's side before the other and those that face ahead before those that face
  // back: a player looks out on the pavement and up the street, in the middle section with its door before him.)
  [-0.98, 0.98, -0.56, 0.56].flatMap((x) => [...list].sort((a, b) => b[1] - a[1]).map(([z, way]) => ({ x, z, way })));
const FRONT_ROWS = [[-0.98, 1], [-2.42, 1], [-1.72, -1], [-3.12, 1]] as const;

export const STREETCAR_SEATS: Readonly<Partial<Record<VehicleKind, readonly StreetcarSeat[]>>> = {
  streetcar: rows(FRONT_ROWS),
  streetcarmid: rows([[-2.28, 1], [-1.62, 1], [2.28, -1], [1.62, -1]]),
  streetcarrear: rows(FRONT_ROWS.map(([z, way]) => [-z, -way as 1 | -1] as const)),
};

/** Whether `b` is beside `a`, or right before or behind it on the same side of the aisle. */
export const nextTo = (a: StreetcarSeat, b: StreetcarSeat): boolean => Math.abs(a.z - b.z) < 0.75 && a.x * b.x > 0;

export const inStreetcar = (v: { kind: VehicleKind }): boolean => STREETCAR_DOORS[v.kind] !== undefined;

/** The seat of `v` that its passenger in seat `seat` (1 ..) of the simulation has. */
export const seatOf = (kind: VehicleKind, seat: number): StreetcarSeat | null => STREETCAR_SEATS[kind]?.[seat - 1] ?? null;

/** The eyes of a passenger over the rails (m), and how far they are in front of his seat's middle and in from the window. */
const EYE_Y = 1.62;
const EYE_AHEAD = 0.08;
const EYE_IN = 0.08;
/** He looks this far out of the window from straight ahead (rad): along the pavement and up the street. */
const EYE_OUT = 0.6;

/** The eye of whoever rides in seat `seat` of a `kind` section, in its frame, and the way he looks when he sits down; null: no such seat. */
export function passengerEye(kind: VehicleKind, seat: number, cedar = false): { x: number; y: number; z: number; yaw: number } | null {
  if (cedar && seat === 1) return { x: CEDAR_SEAT.x, y: CEDAR_SEAT.floor + 1.29, z: CEDAR_SEAT.z + EYE_AHEAD, yaw: -1.14 };
  const s = seat > 0 ? seatOf(kind, seat) : null;
  if (!s) return null;
  const out = Math.sign(s.x);
  return { x: s.x - out * EYE_IN, y: EYE_Y, z: s.z + s.way * EYE_AHEAD, yaw: s.way > 0 ? out * EYE_OUT : Math.PI - out * EYE_OUT };
}
