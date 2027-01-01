// What moves on a boat besides its hull: the sailing boat's boom and sails, hoisted once it is under way and trimmed to the
// wind (the sim's own push from it is in sim/boatPhysics.ts), and the rowing boat's oars with the rower's hands and back
// following them. Drawn in the palette's finishes like the rest of the boat (boatFleet.ts has the shapes).

import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep } from '../core/math';
import type { Vehicle } from '../sim/entities';
import { GOOSENECK, JIB_FOOT, JIB_STAY, OAR_IN, oarGeometry, ROWLOCK, sailParts } from './boatFleet';
import type { RiderSeatLayout } from './riders';
import { paletteMaterial } from './shapeKit';

/** The wind over the water (m/s, the way it blows), from the weather each frame (GameRenderer). */
export const seaWind = { x: 0, z: 0 };

/** How long the sails take to go up or come down (s), and how far they lean her over in a fresh wind (rad). */
const HOIST = 5;
const HEEL = 0.26;

const part = (name: string, geometry: THREE.BufferGeometry): THREE.Mesh => {
  const m = new THREE.Mesh(geometry, paletteMaterial());
  m.name = name;
  m.receiveShadow = true;
  return m;
};

let sails: ReturnType<typeof sailParts> | null = null;
let oar: THREE.BufferGeometry | null = null;

/** The boom, the mainsail and the jib of a sailing boat. */
export class SailRig {
  readonly group = new THREE.Group();
  private readonly boom = new THREE.Group();
  private readonly cover: THREE.Mesh;
  private readonly main: THREE.Mesh;
  private readonly jib = new THREE.Group();
  private readonly rolled: THREE.Mesh;
  private up = 0;
  private swing = 0;
  private belly = 0.05;
  /** How far she leans over under the press of sail (rad, positive to her left). */
  heel = 0;

  constructor() {
    sails ??= sailParts();
    this.cover = part('cover', sails.cover);
    this.main = part('main', sails.main);
    this.rolled = part('rolled', sails.rolled);
    this.main.castShadow = true;
    this.boom.position.copy(GOOSENECK);
    this.boom.add(part('boom', sails.boom), this.cover, this.main);
    const jib = part('jib', sails.jib);
    jib.castShadow = true;
    this.jib.add(jib);
    this.jib.position.copy(JIB_FOOT);
    this.jib.quaternion.copy(JIB_STAY);
    this.group.add(this.boom, this.jib, this.rolled);
  }

  reset(): void {
    this.up = this.swing = this.heel = 0;
  }

  sync(v: Vehicle, dt: number, time: number): void {
    const sailing = v.driver !== null && !v.destroyed && !v.inWater;
    this.up = clamp(this.up + (sailing && (this.up > 0 || v.speed > 0.6) ? dt : -dt) / HOIST, 0, 1);
    // The wind as it is felt aboard, across her (to her left) and along her.
    const wx = seaWind.x - v.vel.x;
    const wz = seaWind.z - v.vel.z;
    const c = Math.cos(v.heading);
    const s = Math.sin(v.heading);
    const across = wx * c - wz * s;
    const along = wx * s + wz * c;
    const wind = Math.hypot(wx, wz);
    const lee = wind < 0.5 ? 0 : clamp((across / wind) * 4, -1, 1);
    // Hauled in close to the wind, let out as it comes round behind.
    const off = wind < 0.5 ? 0 : Math.acos(clamp(-along / wind, -1, 1));
    const out = lerp(0.16, 1.25, smoothstep(0.6, 2.7, off));
    this.swing = damp(this.swing, lee * out * smoothstep(0.1, 0.9, this.up), 1.6, dt);
    const raised = smoothstep(0.05, 0.9, this.up);
    const full = smoothstep(1, 5, wind) * (off < 0.5 ? 0.35 : 1);
    this.belly = damp(this.belly, lee * lerp(0.25, 1, full), 2.5, dt);
    // Within the wind's eye, or while they go up, they shake.
    const shake = (1 - smoothstep(0.45, 0.75, off)) * raised * Math.min(1, wind / 4);
    const flog = shake * Math.sin(time * 17) * 0.3;
    const full1 = this.belly + flog;
    this.boom.rotation.y = -this.swing + shake * 0.03 * Math.sin(time * 9);
    this.main.visible = this.up > 0.04;
    this.main.scale.set(Math.abs(full1) < 0.04 ? 0.04 : full1, Math.max(0.02, raised), 1);
    this.cover.visible = this.up <= 0.04;
    const jib = smoothstep(0.55, 1, this.up);
    this.jib.visible = jib > 0.02;
    this.jib.scale.set(Math.abs(full1) < 0.04 ? 0.04 : full1, 1, Math.max(0.03, jib));
    this.rolled.visible = jib < 0.98;
    const press = (across / Math.max(0.5, wind)) * Math.min(1, (wind / 7) ** 2) * Math.sin(Math.min(Math.PI / 2, off));
    this.heel = damp(this.heel, press * HEEL * raised, 1.2, dt);
  }
}

/** A stroke takes this long (s) at full effort. */
const STROKE = 1.9;
/** The blades' sweep either side of square (rad, ahead and aft), and how deep they go and how high they come back (rad). */
const AHEAD = 0.72;
const AFT = 0.34;
const DIG = -0.33;
const CLEAR = -0.19;

/** A rowing boat's two oars. */
export class Oars {
  readonly group = new THREE.Group();
  private readonly pivots: THREE.Group[] = [];
  private phase = 0;
  private work = 0;
  /** The rower's place, his hands and back with the oars. */
  readonly seat: RiderSeatLayout & { recline: number; hands: [{ x: number; y: number; z: number }, { x: number; y: number; z: number }] };

  constructor(seat: RiderSeatLayout) {
    oar ??= oarGeometry();
    for (const side of [1, -1]) {
      const half = new THREE.Group();
      half.scale.x = side;
      const pivot = new THREE.Group();
      pivot.position.copy(ROWLOCK);
      pivot.rotation.order = 'YZX';
      const mesh = part('oar', oar);
      mesh.castShadow = true;
      pivot.add(mesh);
      half.add(pivot);
      this.group.add(half);
      this.pivots.push(pivot);
    }
    this.seat = { ...seat, hands: [{ ...seat.hands[0] }, { ...seat.hands[1] }] };
  }

  reset(): void {
    this.phase = this.work = 0;
  }

  sync(v: Vehicle, dt: number): void {
    const rowed = v.driver !== null && !v.destroyed && !v.inWater;
    const { throttle, brake, steer } = v.controls;
    const pull = clamp(throttle - brake, -1, 1);
    const effort = rowed ? Math.max(Math.abs(pull), Math.abs(steer) * 0.7) : 0;
    this.work = damp(this.work, effort, 4, dt);
    if (this.work > 0.05) this.phase = (this.phase + (dt / STROKE) * (0.45 + 0.55 * this.work)) % 1;
    let lean = 0;
    for (const [i, side] of [1, -1].entries()) {
      // Turning on the spot one side pulls and the other backs.
      const own = pull !== 0 ? Math.sign(pull) : steer * side < 0 ? -1 : 1;
      const share = pull !== 0 ? 1 - 0.45 * Math.max(0, -steer * side) : 1;
      const p = own > 0 ? this.phase : 1 - this.phase;
      // Ahead to aft through the water in the first half of a stroke, back over it in the second.
      const drive = p < 0.45;
      const t = drive ? p / 0.45 : (p - 0.45) / 0.55;
      const at = (1 - Math.cos(Math.PI * t)) / 2;
      const sweep = lerp(-AHEAD, AFT, drive ? at : 1 - at);
      // (Run backwards, the same stroke backs her.)
      const wet = drive ? smoothstep(0, 0.14, t) * (1 - smoothstep(0.88, 1, t)) : 0;
      const k = this.work * share;
      const pivot = this.pivots[i]!;
      // Without a rower they lie trailing along the gunwales.
      pivot.rotation.y = rowed ? sweep * lerp(0.25, 1, k) : 1.42;
      pivot.rotation.z = rowed ? lerp(CLEAR, DIG, wet * Math.min(1, this.work * 2)) : 0.02;
      const inboard = OAR_IN * Math.cos(pivot.rotation.z);
      const hand = this.seat.hands[1 - i]!;
      hand.x = side * (ROWLOCK.x - inboard * Math.cos(pivot.rotation.y));
      hand.y = ROWLOCK.y - OAR_IN * Math.sin(pivot.rotation.z);
      hand.z = ROWLOCK.z + inboard * Math.sin(pivot.rotation.y);
      lean += sweep * lerp(0.25, 1, k) * 0.5;
    }
    this.seat.recline = clamp(lean * 0.62, -0.42, 0.24);
  }
}
