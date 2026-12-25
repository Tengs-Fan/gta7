// Types and helpers shared by the city builders.

import type * as THREE from 'three';
import type { Frame } from '../../world/frame';
import type { FacadeStyle, Side } from '../../world/layout';
import type { GeoBuilder } from '../geo';

export interface CityMaterials {
  facades: Map<FacadeStyle, THREE.MeshStandardMaterial>;
  /** The street kit's further walls of a style (city/streetFacade.ts): `facades` holds each style's first. */
  facadeWalls: THREE.MeshStandardMaterial[];
  signs: THREE.MeshStandardMaterial[];
  /** The rooftop billboards' ads (one batch). */
  prints: THREE.MeshStandardMaterial | null;
  /** Ground floors (shops, lobbies, doors, loading bays) from the storefront atlas. */
  storefront: THREE.MeshStandardMaterial | null;
  /** Awnings, lobby canopies, porches and steps (vertex coloured). */
  decor: THREE.MeshStandardMaterial | null;
}

export interface NightUniforms {
  /** How dark it is, 0 by day to 1 at night (the scene's night factor). */
  night: { value: number };
  occupancy: { value: number };
  /** The time of day (0 to 24 h), which the shops, the bank and the lamps before them open and shut by. */
  hour: { value: number };
  time: { value: number };
  rain: { value: number };
}

/** A sign on a wall (city/buildings.ts addSign): its centre, 8 cm out from the wall, its size and what it says, in the plan of `frame`. */
export interface BuildingSign {
  frame: Frame;
  /** Raised bronze letters on the building's own stone (the bank's), not a lit panel. */
  letters?: true;
  building: number;
  text: string;
  color: string;
  side: Side;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
}

/** The drawn main door of a building: the wall it is in and its centre at the foot of that wall, in the building's plan. */
export interface Entrance {
  side: Side;
  x: number;
  z: number;
}

/** Where a shrub stands in a street planter (city/buildings.ts), drawn as leaf cards by PropsView: its foot, the unit vector along the planter's front, and a hash for its size and green. */
export interface PlanterSpot {
  x: number;
  y: number;
  z: number;
  ux: number;
  uz: number;
  hash: number;
}

/** Thin strip between two points, with an optional grade for markings on a slope. */
export function quadLine(g: GeoBuilder, ax: number, az: number, bx: number, bz: number, width: number, y: number, endY = y): void {
  const dx = bx - ax;
  const dz = bz - az;
  const l = Math.hypot(dx, dz) || 1;
  // Right-hand normal so the quad faces up with CCW winding.
  const nx = (-dz / l) * (width / 2);
  const nz = (dx / l) * (width / 2);
  const ux = dx / l;
  const uz = dz / l;
  // Order: left-start, right-start... choose winding facing +Y.
  const p0 = [ax - nx, az - nz];
  const p1 = [ax + nx, az + nz];
  const p2 = [bx + nx, bz + nz];
  const p3 = [bx - nx, bz - nz];
  // Check orientation: cross((p1-p0),(p2-p0)).y must be > 0.
  const cy = (p1[1]! - p0[1]!) * (p2[0]! - p0[0]!) - (p1[0]! - p0[0]!) * (p2[1]! - p0[1]!);
  void ux;
  void uz;
  if (cy > 0) g.quad(p0[0]!, y, p0[1]!, p1[0]!, y, p1[1]!, p2[0]!, endY, p2[1]!, p3[0]!, endY, p3[1]!, [0, 0, 1, 0, 1, 1, 0, 1]);
  else g.quad(p3[0]!, endY, p3[1]!, p2[0]!, endY, p2[1]!, p1[0]!, y, p1[1]!, p0[0]!, y, p0[1]!, [0, 0, 1, 0, 1, 1, 0, 1]);
}
