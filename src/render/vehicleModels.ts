// What a car's model gives the vehicle view: its body in parts the view draws with its own materials (paint, livery, trim,
// glass), at three levels of detail, and the places of its lamps, wheels and windows. The models are the game's own
// (carBodies; built by scripts/assets/cars). The view stays procedural wherever a model is missing (Node tests, a failed
// load).
import type * as THREE from 'three';
import type { VehicleKind } from '../sim/specs';
import { carBody, carFile } from './carBodies';
import type { DoorLines } from './carDoors';
import type { PanelLines } from './carPanels';
import { LAMP_ID, type Pt } from './vehicleGeometry';

/**
 * A lamp lens where the model has a lamp: the centre of the lamp's face, its outward normal, the across direction in
 * its plane (level), and its size along that and up the face.
 */
export interface ModelLamp {
  readonly at: THREE.Vector3;
  readonly size: readonly [number, number];
  readonly normal: THREE.Vector3;
  readonly across: THREE.Vector3;
}

/** The near parts of a car at one level of detail (see CarModel's). */
export interface CarParts {
  readonly paint: THREE.BufferGeometry;
  readonly livery: THREE.BufferGeometry | null;
  readonly trim: THREE.BufferGeometry;
  readonly glass: THREE.BufferGeometry;
  readonly liner: THREE.BufferGeometry;
  readonly lens: THREE.BufferGeometry;
  /** The cabin's seats, dashboard and door cards (the steering wheel is the view's). */
  readonly interior: THREE.BufferGeometry;
}

export interface CarModel {
  readonly kind: VehicleKind;
  readonly interior: THREE.BufferGeometry;
  /** The closest level's parts (the player's own car, and on High the ones beside the camera). */
  readonly fine: CarParts;
  readonly id: string;
  /** Distinguishes one load of the model from another (caches key on it). */
  readonly key: string;
  /** Non-indexed parts in the view's frame (+x left, +y up from the contact, +z forward). */
  readonly paint: THREE.BufferGeometry;
  readonly livery: THREE.BufferGeometry | null;
  /** Trim with texture coordinates in the exterior atlas (dark rubber and satin metal cells). */
  readonly trim: THREE.BufferGeometry;
  readonly glass: THREE.BufferGeometry;
  /**
   * The inside of the cabin's shell: the body and trim round the windows again, facing in and dark. A model's panels
   * are single surfaces facing out, so from outside, through a window, the far door's and the roof's insides were culled
   * and the street showed through them.
   */
  readonly liner: THREE.BufferGeometry;
  /** The far level's parts (its paint with the cabin's lining merged in). */
  readonly farPaint: THREE.BufferGeometry;
  readonly farTrim: THREE.BufferGeometry;
  readonly farGlass: THREE.BufferGeometry;
  /**
   * The lamps' lenses, with the `lamp` attribute (LAMP_ID, across, up) the fittings' material lights them by; drawn near, in the fittings' draw.
   */
  readonly lens: THREE.BufferGeometry;
  /** Lamps: left (+x) then right. */
  readonly head: readonly ModelLamp[];
  readonly tail: readonly ModelLamp[];
  /** The fitted model's wheel radius (the drawn tyres are this big and spin by it) and wheel x (outer track). */
  readonly wheelR: number;
  /** The rear wheels' radius when bigger than the front ones' (a tractor's). */
  readonly rearR?: number;
  readonly wheelX: number;
  /** Where its bonnet, boot lid and bumpers part from the body, for a crash to loosen them. */
  readonly panels: PanelLines | null;
  /** Side outline of the windows: front-bottom, front-top, rear-top, rear-bottom (z, y). */
  readonly cabin: readonly Pt[];
  /** Half width of the glass at the beltline, the beltline (bottom of the side windows), the inner roof and the roof top. */
  readonly cabinHalf: number;
  readonly beltY: number;
  readonly roofY: number;
  readonly roofTopY: number;
  /** Lowest point of the body (ground clearance). */
  readonly bottom: number;
  /** The hinged doors' shut lines (carDoors.ts); a bus's are the two leaves of its front door. */
  readonly doors: DoorLines | null;
  /** The rear window's foot: its rearmost z and its lowest y (null without one behind the side windows). */
  readonly rearWindow: { readonly z: number; readonly y: number } | null;
}

/** The plate's cell of the fittings atlas (u0, u1, v0, v1). */
export const PLATE_UV = [0.015, 0.485, 0.515, 0.985] as const;

/** Atlas texture coordinates of each lens's colour in the fittings atlas (for the software tier's plain stand-ins). */
export const LENS_UV: Readonly<Record<number, readonly [number, number]>> = {
  [LAMP_ID.headLeft]: [0.578, 0.922],
  [LAMP_ID.headRight]: [0.578, 0.922],
  [LAMP_ID.tailLeft]: [0.922, 0.922],
  [LAMP_ID.tailRight]: [0.922, 0.922],
  [LAMP_ID.reverse]: [0.922, 0.578],
  [LAMP_ID.sideLeft]: [0.578, 0.578],
  [LAMP_ID.sideRight]: [0.578, 0.578],
};

/** The kind's model, or null (not loaded): draw it procedurally. */
export const carModel: (kind: VehicleKind) => CarModel | null = carBody;

/** The model id each kind is drawn with when loaded (for tools and tests). */
export const modelIdFor: (kind: VehicleKind) => string | null = carFile;
