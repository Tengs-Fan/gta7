// A strong lamp far off that throws a hard-edged circle on the city: the police helicopter's searchlight, and whatever
// else is offered here (a mast on the docks, a stage). It is one of three's own spot lights, so the ground, people, cars
// and walls take it as they take a street lamp, and the shared loop passes over it while it is dark (lightLoop.ts).
// High has no light of its own for it: it borrows the first of the street lamps' lights that cast shadows (LampShadows),
// so that it needs no shadow map or texture unit more. Medium has one light that casts none; Low has no spot lights and
// keeps the painted pool (markers.ts).

import * as THREE from 'three';

/** One such lamp for a frame: where it hangs, the middle of its circle and that circle's radius (m), its colour, and its light there. */
export interface Flood {
  id: number;
  from: THREE.Vector3;
  at: THREE.Vector3;
  radius: number;
  color: THREE.Color;
  /** The irradiance in the middle of the circle, in the units of three's lights (a street lamp's is about 1 under it). */
  light: number;
}

/** A searchlight's arc: white, a little to the blue. */
export const SEARCHLIGHT_COLOR = new THREE.Color(0.86, 0.94, 1);
export const SEARCHLIGHT = 6.5;
/**
 * The share of its light a floodlight has where no street lamp shines. The night's exposure is fixed, and an eye's is not:
 * on a dark pavement a good third is as plain a circle as the whole under a lamp, where the whole would double the frame's light.
 */
export const FLOOD_DARK = 0.37;
/** A street lamp counts whole within the first of these distances (m) of the circle's middle, and not at all past the second. */
const LAMP_NEAR = 5;
const LAMP_FAR = 16;
/** The share of the cone's angle over which the edge falls off: a mirror's hard rim, not a lamp shade's. */
export const FLOOD_EDGE = 0.09;
/** A circle farther than this (m) from the camera lights nothing one could see it by. */
const FLOOD_REACH = 220;
/** What the shadow camera sees along the ray, before and behind the circle's middle (m): not the helicopter itself. */
const SHADOW_BEFORE = 22;
const SHADOW_BEHIND = 14;
/** Where a circle is looked at for a roof over it (shares of its radius), and how low (m) one may hang. */
const UNDER: ReadonlyArray<readonly [number, number]> = [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]];
const HEADROOM = 2.2;
const WET_GAIN = 0.9;

/** Makes the spot light `l` that lamp. */
export function aimFlood(l: THREE.SpotLight, f: Flood): void {
  const d = Math.max(2, f.from.distanceTo(f.at));
  l.position.copy(f.from);
  l.target.position.copy(f.at);
  l.updateMatrixWorld();
  l.target.updateMatrixWorld();
  l.color.copy(f.color);
  l.angle = Math.atan(f.radius / d);
  l.penumbra = FLOOD_EDGE;
  l.decay = 2;
  l.distance = 0;
  l.intensity = f.light * d * d;
  const cam = l.shadow.camera as THREE.PerspectiveCamera;
  cam.near = Math.max(0.5, d - SHADOW_BEFORE);
  cam.far = d + SHADOW_BEHIND;
  cam.updateProjectionMatrix();
}

/** The frame's lamps: of those offered, the one whose circle is nearest the camera shines. */
export class Floodlights {
  /** Medium's: always in the scene there, so that no program is built again when a lamp comes on. */
  readonly light = new THREE.SpotLight(0xffffff, 0);
  private readonly best: Flood = { id: -1, from: new THREE.Vector3(), at: new THREE.Vector3(), radius: 1, color: new THREE.Color(), light: 0 };
  private readonly eye = new THREE.Vector3();
  private least = Infinity;
  /** How wet the streets are, 0..1: a wet road swallows much of the light that falls on it, and the lamp makes up for a part. */
  wet = 0;
  /** The top of what stands over a point of the ground (m), if anything (rainCover.ts): a roof keeps the light off what is under it. */
  roofAt: (x: number, z: number) => number = () => -Infinity;

  /** The street lamps' heads (x, y, z) and whether each shines (its first of three numbers), as PropsView.lampLights gives them. */
  lamps: () => { positions: ArrayLike<number>; on: ArrayLike<number> } | null = () => null;

  constructor() {
    this.light.name = 'floodlight';
    this.light.visible = false;
  }

  begin(eye: THREE.Vector3): void {
    this.eye.copy(eye);
    this.least = FLOOD_REACH;
    this.best.id = -1;
  }

  offer(id: number, from: THREE.Vector3, at: THREE.Vector3, radius: number, color: THREE.Color, light: number): void {
    const d = at.distanceTo(this.eye);
    if (d >= this.least || light <= 0) return;
    // The shadow map holds people and cars only, so a circle under a roof goes out, by as much of it as lies under one.
    let open = 0;
    for (const [dx, dz] of UNDER) if (this.roofAt(at.x + dx * radius, at.z + dz * radius) < at.y + HEADROOM) open += 1 / UNDER.length;
    if (open === 0) return;
    const b = this.best;
    this.least = d;
    b.id = id;
    b.from.copy(from);
    b.at.copy(at);
    b.radius = radius;
    b.color.copy(color);
    b.light = light * open * (1 + WET_GAIN * this.wet) * THREE.MathUtils.lerp(FLOOD_DARK, 1, this.lamplight(at));
  }

  /** 0..1: how much the street lamps light the ground at `at`. */
  private lamplight(at: THREE.Vector3): number {
    const l = this.lamps();
    if (!l) return 0;
    let sum = 0;
    for (let i = 0; i < l.positions.length; i += 3) {
      const dx = l.positions[i]! - at.x;
      const dz = l.positions[i + 2]! - at.z;
      const d = dx * dx + dz * dz;
      if (d < LAMP_FAR * LAMP_FAR && l.on[i]! > 0) sum += 1 - THREE.MathUtils.smoothstep(Math.sqrt(d), LAMP_NEAR, LAMP_FAR);
    }
    return Math.min(1, sum);
  }

  /** The lamp that shines, if any. */
  get lit(): Flood | null {
    return this.best.id >= 0 ? this.best : null;
  }

  /** After the last offer: Medium's light takes it. */
  end(): void {
    const f = this.lit;
    if (f && this.light.visible) aimFlood(this.light, f);
    else this.light.intensity = 0;
  }
}
