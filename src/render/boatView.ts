// Boats (class 'boat'), drawn by their own view from the bodies in boatBodies.ts on the hulls of boatModels.ts: the paint, one
// palette draw for the rest (bottom, cockpit, seats, console and wheel, rails, outboard), the speedboat's glass
// windscreen, and a foam ring at the waterline; the bow and stern lights go through the shared part batches, and a
// coarse proxy casts the shadow. The sim floats a boat flat at WATER_Y; this view heaves, pitches and rolls the hull on
// the waves the sea draws (render/waves.ts, through the sea's own uniforms: on High and Medium the displaced wave grid,
// elsewhere a gentle bob of a few centimetres), its bow and stern sprung to the sea and falling freely out of it, so at
// speed in rough water it leaves a crest and slams down beyond it; it lifts the bow as it planes and leans it a little
// out of a turn, and lays the foam ring on the drawn sea surface round the hull. All of that is presentation: nothing
// here feeds back into the sim. Riders sit in its frame (riders.ts, posed by CrowdView).

import * as THREE from 'three';
import { damp, smoothstep } from '../core/math';
import type { Vehicle } from '../sim/entities';
import { LAMPS_DARK, lampsLit } from '../sim/lamps';
import { VEHICLE_SPECS, type VehicleKind } from '../sim/specs';
import { WATER_Y } from '../world/constants';
import { boatBody, type BoatLevel } from './boatBodies';
import { boatModel, type BoatLamp, type BoatModel } from './boatModels';
import { Oars, SailRig } from './boatRig';
import { HEAD_COOL, type LampGlow } from './lightSprites';
import { setRiderMount, type RiderMount } from './riders';
import { seaSurface, seaWaveUniforms, type SeaWaveUniforms } from './sea';
import { poolTexture } from './markers';
import { paintMaterial, paletteMaterial } from './shapeKit';
import { PART_LAYER, SHADOW_LAYER, type VehiclePartBatches } from './vehicleBatches';
import { LAMP_LENS, vehicleGlass } from './vehicleView';
import { CALM_SEA, seaHeight, shelterAt, type SeaSurface } from './waves';
import { GroupFade } from './viewFade';
import { burntMaterial } from './fx/burnt';

/** Without the wave grid (Low, software) the hull bobs this much (m) and pitches this much (rad). */
export const GENTLE_BOB = 0.05;
const GENTLE_PITCH = 0.012;
/** Bow lift (rad) at full planing speed, and lean (rad) per rad/s of yaw rate. */
const PLANE_PITCH = 0.07;
const TURN_LEAN = 0.06;
const LEAN_MAX = 0.12;
/** The light bar: blue on the left, red on the right, each lit in turn (linear RGB, as the cruisers' light bars), and its lenses' size (m). */
const BEACONS = [
  { color: 0x0a2a9a, dark: [0, 0.005, 0.1], glow: [0.1, 1.6, 26], flat: [0.015, 0.075, 1.2], sprite: 'sirenBlue', wash: 0x2f62ff },
  { color: 0x9a100c, dark: [0.1, 0, 0], glow: [24, 0.5, 0.2], flat: [1.2, 0.03, 0.015], sprite: 'sirenRed', wash: 0xff2a18 },
] as const;
const BEACON = { x: 0.51, y: 0.085, z: 0.18 };
/** What they throw on the water round the hull: a pool so wide (m), at its brightest by night. */
const WASH = 13;
const WASH_LIGHT = 0.13;
let washMaps: THREE.Texture | null = null;
const washMaterial = (): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ map: (washMaps ??= poolTexture()), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
/** Without the wave grid a hull longer than this (m) bobs the less for it. */
const LIVELY = 7;
/** The foam ring floats this far over the drawn sea (m), from FOAM_IN to FOAM_OUT outside the waterline. */
export const FOAM_LIFT = 0.03;
export const FOAM_IN = 0.02;
export const FOAM_OUT = 0.5;
/**
 * In the water the hull's bow and stern are each pulled to the sea under them by a damped spring (buoyancy and the
 * planing lift: HULL_SPRING per s^2 per m under it, HULL_DAMP per s against the sea's own speed), stiff enough to ride
 * the swell and soft enough to plough through the short chop at speed rather than take its every face; out of it they
 * fall freely (HULL_FALL, m/s^2).
 */
export const HULL_SPRING = 100;
export const HULL_DAMP = 12;
export const HULL_FALL = 9.81;
/** A hull coming down on the water this fast (m/s, against the surface) slams into it (BoatView.slam). */
export const SLAM_SPEED = 1.5;
/**
 * The bow and stern ride the sea this share of the hull's half length out from its middle, each on the mean of the
 * sea at three points HULL_SPREAD of the half length apart along the hull (as the hull spans the short chop's crests and
 * troughs, rather than bobbing on each).
 */
const HULL_REACH = 0.8;
const HULL_SPREAD = 0.3;

/** Soot, char and bare metal (fx/burnt.ts), shared by every wreck. */
const burntMat = burntMaterial();
/** Never drawn by a camera (SHADOW_LAYER): the proxy only writes the shadow map, with three's depth material. */
const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000 });

/** Tiling foam with a thin rim on the larger bubbles. Three reads alpha from G. */
function foamTexture(): THREE.DataTexture {
  const n = 64;
  const data = new Uint8Array(n * n * 4);
  const hash = (x: number, y: number) => {
    const h = Math.sin((x % n) * 127.1 + (y % n) * 311.7) * 43758.5453;
    return h - Math.floor(h);
  };
  const noise = (x: number, y: number, cell: number) => {
    const gx = Math.floor(x / cell);
    const gy = Math.floor(y / cell);
    const fx = x / cell - gx;
    const fy = y / cell - gy;
    const c = n / cell;
    const v = (i: number, j: number) => hash(((gx + i) % c) * cell, ((gy + j) % c) * cell);
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    return (v(0, 0) * (1 - sx) + v(1, 0) * sx) * (1 - sy) + (v(0, 1) * (1 - sx) + v(1, 1) * sx) * sy;
  };
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const swell = noise(x, y, 8);
      const curl = noise(x + swell * 5, y + (1 - swell) * 6, 4);
      const f = 0.44 * swell + 0.34 * curl + 0.22 * noise(x, y, 2);
      const rim = 1 - smoothstep(0.015, 0.072, Math.abs(f - 0.46));
      const a = 0.05 + 0.1 * f + 0.81 * smoothstep(0.45, 0.65, f) + 0.5 * rim;
      data.set([255, Math.round(a * 255), 255, 255], (y * n + x) * 4);
    }
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

let foam: THREE.MeshStandardMaterial | null = null;
/** The foam ring's material: lit white, its alpha from the vertex (dense at the hull, none at the rim) times the bubbles. */
export function foamMaterial(): THREE.MeshStandardMaterial {
  if (foam) return foam;
  foam = new THREE.MeshStandardMaterial({
    color: 0xf3f7f8,
    roughness: 0.9,
    metalness: 0,
    vertexColors: true,
    alphaMap: foamTexture(),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  foam.name = 'boat-foam';
  return foam;
}

/** Profile of each column of the foam ring, from its inner edge to its rim. */
const FOAM_ROWS = [
  { across: 0, alpha: 0.56 },
  { across: 0.13, alpha: 0.92 },
  { across: 0.4, alpha: 0.31 },
  { across: 1, alpha: 0 },
];

/** Ring layout in the boat's frame (x, z and full-speed alpha per vertex). */
function foamRing(m: BoatModel): { base: Float32Array; mask: Float32Array; geometry: THREE.BufferGeometry } {
  const wl = m.waterline;
  const n = wl.length;
  const rows = FOAM_ROWS.length;
  const base = new Float32Array(n * rows * 2);
  const mask = new Float32Array(n * rows);
  const color = new Float32Array(n * rows * 4);
  const uv = new Float32Array(n * rows * 2);
  const normal = new Float32Array(n * rows * 3);
  // Winding: the outline's signed area says which side is out.
  let area = 0;
  for (let i = 0; i < n; i++) area += wl[i]!.x * wl[(i + 1) % n]!.y - wl[(i + 1) % n]!.x * wl[i]!.y;
  const outSign = area > 0 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const p = wl[i]!;
    const a = wl[(i + n - 1) % n]!;
    const b = wl[(i + 1) % n]!;
    // Outward normal of the outline at p (perpendicular to its tangent).
    const tx = b.x - a.x;
    const tz = b.y - a.y;
    const tl = Math.hypot(tx, tz) || 1;
    const nx = (tz / tl) * outSign;
    const nz = (-tx / tl) * outSign;
    // At the rising keel the tip of the bow is clear of the water.
    // Narrow and feather the contact there instead of a broad triangular cap.
    const bow = smoothstep(0.24, 0.42, p.y / m.length);
    const ragged = 0.94 + 0.12 * Math.sin(i * 2.3) * Math.cos(i * 0.7);
    const extent = FOAM_OUT * ragged * (1 - 0.56 * bow);
    for (let r = 0; r < rows; r++) {
      const { across, alpha } = FOAM_ROWS[r]!;
      const k = i * rows + r;
      const dist = FOAM_IN + across * (extent - FOAM_IN);
      base[k * 2] = p.x + nx * dist;
      base[k * 2 + 1] = p.y + nz * dist;
      mask[k] = alpha * (1 - 0.87 * bow);
      color.set([0.87, 0.97, 1, mask[k]!], k * 4);
      // Project from above so bubbles keep their shape around the bends.
      uv[k * 2] = base[k * 2]!;
      normal.set([0, 1, 0], k * 3);
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    for (let r = 0; r < rows - 1; r++) {
      const a = i * rows + r;
      const b = j * rows + r;
      const c = i * rows + r + 1;
      const d = j * rows + r + 1;
      // Faces up whichever way the outline runs (counter-clockwise in x-z is clockwise seen from above).
      if (outSign > 0) idx.push(a, b, c, b, d, c);
      else idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * rows * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setAttribute('color', new THREE.BufferAttribute(color, 4).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2).setUsage(THREE.DynamicDrawUsage));
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), m.length / 2 + FOAM_OUT + 1);
  return { base, mask, geometry: g };
}

/** The sea under a hull: its heave (m, the mean of four points round it), pitch and roll (rad), and its ends' heights (m). */
export interface Swell {
  heave: number;
  pitch: number;
  roll: number;
  bow: number;
  stern: number;
}

/** Scratch for seaSampler and layFoam (they run per boat per frame). */
const SURFACE: SeaSurface = seaSurface(seaWaveUniforms());
const SHELTER = [0, 0, 0, 0];

/** The drawn sea's height over WATER_Y for many points of a frame: the uniforms read once (0 everywhere without the grid). */
function seaSampler(sea: SeaWaveUniforms | null): (x: number, z: number) => number {
  const displace = sea ? sea.uDisplace.value : 0;
  if (!sea || displace <= 0) return () => 0;
  const s = seaSurface(sea, SURFACE);
  return (x, z) => seaHeight(s, x, z) * displace;
}

/** The drawn sea under the boat at time `time`, for the hull's pose: see BoatView.sync. */
export function boatSwell(v: Vehicle, sea: SeaWaveUniforms | null, time: number, out: Swell): Swell {
  const displace = sea ? sea.uDisplace.value : 0;
  const a = v.halfL * HULL_REACH;
  if (sea && displace > 0) {
    const height = seaSampler(sea);
    const fx = Math.sin(v.heading);
    const fz = Math.cos(v.heading);
    const b = v.halfW;
    const d = v.halfL * HULL_SPREAD;
    /** The sea along the hull, `along` m forward of its middle and `side` m to its left (three points d apart). */
    const at = (along: number, side: number) => {
      const x = v.pos.x + fx * along - fz * side;
      const z = v.pos.z + fz * along + fx * side;
      return (height(x - fx * d, z - fz * d) + height(x, z) + height(x + fx * d, z + fz * d)) / 3;
    };
    const bow = at(a, 0);
    const stern = at(-a, 0);
    const left = at(0, b);
    const right = at(0, -b);
    out.heave = (bow + stern + left + right) / 4;
    out.pitch = Math.atan2(bow - stern, 2 * a);
    out.roll = Math.atan2(left - right, 2 * b);
  } else {
    // No wave grid: a gentle bob that grows a little with the sea state, out of step from boat to boat.
    const amp = sea ? Math.max(CALM_SEA, sea.uSeaAmp.value) : CALM_SEA;
    const k = (0.6 + 0.4 * amp) * Math.min(1, LIVELY / (2 * v.halfL));
    const t = time + (v.id % 17) * 0.37;
    out.heave = GENTLE_BOB * k * Math.sin(t * 1.3);
    out.pitch = GENTLE_PITCH * k * Math.sin(t * 1.1 + 0.7);
    out.roll = GENTLE_PITCH * k * Math.sin(t * 0.9 + 1.9);
  }
  out.bow = out.heave + a * Math.tan(out.pitch);
  out.stern = out.heave - a * Math.tan(out.pitch);
  return out;
}

/**
 * One end of the hull over `dt` s as the sea under it goes from where it was to `sea` (HULL_SPRING, HULL_FALL), in steps
 * of at most a 60th of a second: thrown up a wave's face faster than the sea falls away beyond its crest, it leaves the
 * water. Returns how hard (m/s, against the sea's own speed) it came down, or 0.
 */
function ride(end: { y: number; vy: number; sea: number }, sea: number, dt: number): number {
  const n = Math.ceil(dt * 60);
  const h = dt / n;
  const rate = (sea - end.sea) / dt;
  let impact = 0;
  for (let i = 0; i < n; i++) {
    const s = end.sea + rate * h * i;
    const flying = end.y > s;
    end.vy += (flying ? -HULL_FALL : HULL_SPRING * (s - end.y) + HULL_DAMP * (rate - end.vy)) * h;
    end.y += end.vy * h;
    if (flying && end.y <= s + rate * h) impact = Math.max(impact, rate - end.vy);
  }
  end.sea = sea;
  return impact;
}

function lampMesh(l: BoatLamp, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(LAMP_LENS, mat);
  m.name = 'lamp';
  m.position.copy(l.at);
  m.scale.copy(l.size);
  if (l.facing < 0) m.rotation.y = Math.PI;
  m.layers.set(PART_LAYER);
  m.userData.batched = true;
  return m;
}

export class BoatView {
  readonly group = new THREE.Group();
  /** The boat's own frame (+x left, +y up from the waterline, +z forward) as drawn: what riders sit in. */
  private readonly body = new THREE.Group();
  private readonly hull: THREE.Mesh;
  private readonly fittings: THREE.Mesh;
  private readonly glass: THREE.Mesh | null = null;
  private readonly foam: THREE.Mesh;
  private readonly foamBase: Float32Array;
  private readonly foamMask: Float32Array;
  private foamStrength = 1;
  private foamFlow = 0;
  private readonly lampMat = new THREE.MeshStandardMaterial({ color: 0xfffbe8, emissive: 0xfff2c8, emissiveIntensity: 0.2, roughness: 0.2 });
  private readonly sternMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.2, roughness: 0.3 });
  private readonly bowLamp: THREE.Mesh;
  private readonly sternLamp: THREE.Mesh;
  private readonly deckLamp: THREE.Mesh | null = null;
  private readonly deckMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4de, emissiveIntensity: 0.2, roughness: 0.3 });
  private readonly beacons: { at: THREE.Matrix4; mat: THREE.MeshStandardMaterial }[] = [];
  private beacon = -1;
  private readonly wash: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null = null;
  private readonly sails: SailRig | null = null;
  private readonly oars: Oars | null = null;
  private readonly model: BoatModel;
  /** What it draws near and far (the procedural body has no far version). */
  private readonly levels: readonly [BoatLevel, BoatLevel];
  private distant = false;
  private readonly mount: RiderMount;
  private readonly swell: Swell = { heave: 0, pitch: 0, roll: 0, bow: 0, stern: 0 };
  /** The hull's bow and stern as drawn (m over WATER_Y), their speeds (m/s) and the sea under them last frame (ride). */
  private readonly bow = { y: 0, vy: 0, sea: 0 };
  private readonly stern = { y: 0, vy: 0, sea: 0 };
  /** Whether the bow and stern rode the sea last frame (else they start on it). */
  private riding = false;
  /** How hard (m/s) the hull last slammed into the water, for the renderer's spray; it clears it once used. */
  slam = 0;
  private readonly tmp = new THREE.Vector3();
  private readonly partAt = new THREE.Matrix4();
  /** The hull as the sim poses it (flat on WATER_Y), and from it to the hull as drawn: the rider mount's simToDrawn. */
  private readonly simPose = new THREE.Matrix4();
  private readonly simToDrawn = new THREE.Matrix4();
  private plane = 0;
  private lean = 0;
  private burnt = false;
  private lit = false;
  private deckLit = false;
  private color = -1;
  private sea: SeaWaveUniforms | null = null;
  private readonly fade = new GroupFade();
  vehicle: Vehicle | null = null;

  constructor(readonly kind: VehicleKind) {
    const m = boatModel(kind);
    this.model = m;
    this.group.rotation.order = 'YXZ';
    this.body.rotation.order = 'YXZ';
    this.group.add(this.body);
    const plain: BoatLevel = { paint: m.painted, fittings: m.fittings, glass: m.glass };
    this.levels = boatBody(kind) ?? [plain, plain];
    const near = this.levels[0];
    this.hull = this.own(near.paint, paintMaterial(0xffffff), 'body');
    this.fittings = this.own(near.fittings, paletteMaterial(), 'fittings');
    if (near.glass) {
      this.glass = this.own(near.glass, vehicleGlass.intact, 'glass');
      this.glass.receiveShadow = false;
    }
    const shadow = new THREE.Mesh(m.shadow, shadowMat);
    shadow.name = 'shadow';
    shadow.castShadow = true;
    shadow.layers.set(SHADOW_LAYER);
    this.body.add(shadow);
    this.bowLamp = lampMesh(m.bowLamp, this.lampMat);
    this.sternLamp = lampMesh(m.sternLamp, this.sternMat);
    this.body.add(this.bowLamp, this.sternLamp);
    if (m.deckLamp) this.body.add((this.deckLamp = lampMesh(m.deckLamp, this.deckMat)));
    (m.beacons ?? []).forEach((at, i) => this.beacons.push({ at: new THREE.Matrix4().makeTranslation(at), mat: new THREE.MeshStandardMaterial({ color: BEACONS[i]!.color, emissive: 0x000000, roughness: 0.3 }) }));
    if (m.beacons) {
      this.wash = new THREE.Mesh(new THREE.CircleGeometry(WASH, 32).rotateX(-Math.PI / 2), washMaterial());
      this.wash.name = 'wash';
      this.wash.visible = false;
      this.wash.renderOrder = 2;
      this.group.add(this.wash);
    }
    const spec = VEHICLE_SPECS[kind].boat;
    if (spec?.sails) this.body.add((this.sails = new SailRig()).group);
    if (spec?.oars) this.body.add((this.oars = new Oars(m.seats[0]!)).group);
    // The foam ring rides the sea, not the hull: in the outer group, laid on the drawn surface each sync. Until the
    // first sync every vertex sits at the boat's origin (drawing nothing and adding nothing to its bounds).
    const ring = foamRing(m);
    this.foamBase = ring.base;
    this.foamMask = ring.mask;
    this.foam = new THREE.Mesh(ring.geometry, foamMaterial());
    this.foam.name = 'foam';
    this.foam.receiveShadow = true;
    this.foam.renderOrder = 1;
    this.group.add(this.foam);
    const fade = this.fade;
    this.mount = { frame: this.body, seats: this.oars ? [this.oars.seat, ...m.seats.slice(1)] : m.seats, simToDrawn: this.simToDrawn, get level() { return fade.level; } };
  }

  private own(geo: THREE.BufferGeometry, mat: THREE.Material, name: string): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    this.body.add(mesh);
    return mesh;
  }

  /** Shares the sea's wave uniforms, so the hull rides the waves the sea draws. */
  bindSea(u: SeaWaveUniforms | null): void {
    this.sea = u;
  }

  bind(v: Vehicle): void {
    this.vehicle = v;
    this.color = -1;
    this.plane = 0;
    this.lean = 0;
    this.riding = false;
    this.slam = 0;
    this.sails?.reset();
    this.oars?.reset();
    this.setBurnt(false);
    this.group.visible = true;
  }

  release(): void {
    this.vehicle = null;
    this.group.visible = false;
  }

  /** Draws the far version from afar: the same draws with a fifth of the triangles. */
  setDistant(distant: boolean, _coarse = false): void {
    if (this.distant === distant || this.levels[0] === this.levels[1]) return;
    this.distant = distant;
    const l = this.levels[distant ? 1 : 0];
    this.hull.geometry = l.paint;
    this.fittings.geometry = l.fittings;
    if (this.glass && l.glass) this.glass.geometry = l.glass;
  }

  get isDistant(): boolean {
    return this.distant;
  }

  /** Adds the bow and stern lights to the shared part batches, where the last sync (or a warm-up) put them. */
  drawParts(batches: VehiclePartBatches): void {
    if (!this.vehicle) this.group.updateMatrixWorld(true);
    const f = this.fade.level;
    for (const l of [this.bowLamp, this.sternLamp, this.deckLamp]) if (l) batches.addShaped(LAMP_LENS, this.burnt ? burntMat : (l.material as THREE.Material), l.matrixWorld, f);
    if (!this.burnt) for (const b of this.beacons) batches.addBox(b.mat, this.partAt.multiplyMatrices(this.body.matrixWorld, b.at), BEACON.x, BEACON.y, BEACON.z, f);
  }

  hideParts(hidden: boolean): void {
    this.bowLamp.visible = this.sternLamp.visible = !hidden;
    if (this.deckLamp) this.deckLamp.visible = !hidden;
  }

  get fading(): boolean {
    return this.fade.active;
  }

  /** Starts a fade (in, as the vehicle appears, or out where it is, its vehicle removed); setFade sets how much shows. */
  beginFade(): void {
    this.fade.begin(this.group);
  }

  setFade(f: number): void {
    this.fade.set(this.group, f);
  }

  /** How much of the view is drawn (1 unless fading). */
  get fadeLevel(): number {
    return this.fade.level;
  }

  /** Ends a fade; returns the fade materials for the caller to dispose. */
  endFade(): THREE.Material[] {
    return this.fade.end();
  }

  get headLamps(): number {
    return this.model.headLamp && !this.burnt ? 2 : 0;
  }

  get lightsOn(): boolean {
    return this.lit;
  }

  private setBurnt(b: boolean): void {
    if (this.burnt === b) return;
    this.burnt = b;
    this.fade.swap(this.fittings, b ? burntMat : paletteMaterial());
    if (this.glass) this.glass.visible = !b;
    if (b) {
      this.fade.swap(this.hull, burntMat);
      this.color = -1;
    }
  }

  sync(v: Vehicle, dt: number, time: number, night: number, glow = true): void {
    this.vehicle = v;
    if (v.destroyed) this.setBurnt(true);
    else if (!this.burnt && this.color !== v.color) {
      this.fade.swap(this.hull, paintMaterial(v.color));
      this.color = v.color;
    }
    // Waves move a boat afloat, not one sinking, or standing on the sand or on a trailer.
    const afloat = !v.inWater && Math.abs(v.pos.y - WATER_Y) < 0.05;
    const sw = boatSwell(v, this.sea, time, this.swell);
    // The bow and stern ride the sea, leaving it over a crest taken too fast; a fresh boat (or one back in the water, or
    // moved further than it could go in a frame) starts on it.
    const a = v.halfL * HULL_REACH;
    if (!afloat || !this.riding || Math.hypot(this.group.position.x - v.pos.x, this.group.position.z - v.pos.z) > 20) {
      this.bow.y = this.bow.sea = sw.bow;
      this.stern.y = this.stern.sea = sw.stern;
      this.bow.vy = this.stern.vy = 0;
    } else if (dt > 0) {
      const step = Math.min(dt, 0.1);
      this.slam = Math.max(this.slam, ride(this.bow, sw.bow, step), ride(this.stern, sw.stern, step));
    }
    this.riding = afloat;
    const heave = (this.bow.y + this.stern.y) / 2;
    const pitch = Math.atan2(this.bow.y - this.stern.y, 2 * a);
    // Planing lifts the bow with speed (a speedboat more than a dinghy); turning leans it out of the turn.
    const speed01 = Math.min(1, Math.max(0, v.forwardSpeed) / v.spec.maxSpeed);
    this.plane = damp(this.plane, PLANE_PITCH * Math.sin(Math.PI * Math.min(1, speed01 * 1.6)) * (this.model.trim?.lift ?? (this.model.gunwale > 0.6 ? 1 : 0.5)), 2.5, dt);
    const turn = this.model.trim?.lean ?? 1;
    this.lean = damp(this.lean, Math.max(-LEAN_MAX, Math.min(LEAN_MAX, v.angVel * TURN_LEAN * speed01)) * turn, 3, dt);
    this.sails?.sync(v, dt, time);
    this.oars?.sync(v, dt);
    this.group.position.set(v.pos.x, v.pos.y + (afloat ? heave : 0), v.pos.z);
    this.group.rotation.set(-v.pitch, v.heading, v.roll);
    this.body.rotation.set(afloat ? -(pitch + this.plane) : 0, 0, afloat ? sw.roll - this.lean - (this.sails?.heel ?? 0) : 0);
    // No ring of foam round a hull in the air.
    this.layFoam(v, afloat && !v.destroyed && heave - sw.heave < 0.25, dt);
    this.lit = lampsLit(v, night);
    this.lampMat.emissiveIntensity = this.lit ? 0.6 + night * 4 : 0.2;
    this.sternMat.emissiveIntensity = this.lit ? 1.2 : 0.2;
    this.deckLit = !this.burnt && (this.lit || (v.owner === 'moored' && night > LAMPS_DARK));
    this.deckMat.emissiveIntensity = this.deckLit ? 1.6 : 0.2;
    this.beacon = v.siren && !v.destroyed ? Math.floor(time * 7) % 2 : -1;
    this.beacons.forEach((b, i) => b.mat.emissive.setRGB(...((i === this.beacon ? BEACONS[i]![glow ? 'glow' : 'flat'] : BEACONS[i]!.dark) as readonly [number, number, number])));
    if (this.wash) {
      this.wash.visible = this.beacon >= 0 && night > 0.05;
      if (this.wash.visible) {
        this.wash.material.color.set(BEACONS[this.beacon]!.wash);
        this.wash.material.opacity = WASH_LIGHT * night;
        this.wash.position.set((this.beacon ? -1 : 1) * 1.5, WATER_Y + 0.3 - this.group.position.y, 0);
      }
    }
    this.group.updateMatrixWorld(true);
    // The sim's pose is the group's without the heave, and the body's without its drawn pitch and roll.
    this.simPose.makeRotationFromEuler(this.group.rotation).setPosition(v.pos.x, v.pos.y, v.pos.z);
    this.simToDrawn.multiplyMatrices(this.body.matrixWorld, this.simPose.invert());
    setRiderMount(v, this, this.mount);
  }

  /** Lays the foam ring on the drawn sea round the hull (in the outer group's frame: turned by the heading only). */
  private layFoam(v: Vehicle, shown: boolean, dt: number): void {
    this.foam.visible = shown;
    if (!shown) return;
    const pos = this.foam.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    const base = this.foamBase;
    const uv = this.foam.geometry.getAttribute('uv') as THREE.BufferAttribute;
    // At a mooring there is only a little froth where the sea laps the hull.
    // Modulate the per-boat mask, leaving the shared material alone.
    const strength = 0.28 + 0.72 * smoothstep(0, 9, v.speed);
    if (strength !== this.foamStrength) {
      const color = this.foam.geometry.getAttribute('color');
      for (let k = 0; k < this.foamMask.length; k++) color.setW(k, this.foamMask[k]! * strength);
      color.needsUpdate = true;
      this.foamStrength = strength;
    }
    // Foam gathers at the hull and slips towards the trailing end.
    this.foamFlow = (this.foamFlow + dt * (0.06 + THREE.MathUtils.clamp(v.forwardSpeed * 0.12, -1.6, 1.6))) % 1;
    const c = Math.cos(v.heading);
    const s = Math.sin(v.heading);
    const y0 = WATER_Y + FOAM_LIFT - this.group.position.y;
    // Water sheltered to nothing (the Marina's slips, a harbour) is flat: no need to sample it.
    const sea = this.sea;
    const still = !sea || sea.uDisplace.value <= 0 || shelterAt(sea.uSeaShelter.map, v.pos.x, v.pos.z, SHELTER)[0]! < 1e-3;
    const height = seaSampler(still ? null : sea);
    // Each column's inner and outer rows on the sea, the rows between them on the line joining the two (they lie within
    // half a metre, where the storm's shortest chop bends the water by under 4 cm).
    const rows = FOAM_ROWS.length;
    const at = (k: number) => height(v.pos.x + base[k * 2]! * c + base[k * 2 + 1]! * s, v.pos.z - base[k * 2]! * s + base[k * 2 + 1]! * c);
    for (let k0 = 0; k0 < base.length / 2; k0 += rows) {
      const inner = at(k0);
      const outer = at(k0 + rows - 1);
      for (let k = k0; k < k0 + rows; k++) {
        uv.setY(k, base[k * 2 + 1]! + this.foamFlow);
        arr[k * 3] = base[k * 2]!;
        arr[k * 3 + 1] = y0 + inner + (outer - inner) * FOAM_ROWS[k - k0]!.across;
        arr[k * 3 + 2] = base[k * 2 + 1]!;
      }
    }
    uv.needsUpdate = true;
    pos.needsUpdate = true;
  }

  /** The foam ring's vertices in world space, as last laid (for tests and probes). */
  foamWorld(): THREE.Vector3[] {
    const pos = this.foam.geometry.getAttribute('position');
    this.foam.updateMatrixWorld();
    return Array.from({ length: pos.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(this.foam.matrixWorld));
  }

  lampWorldPositions(out: LampGlow[], n = 0): number {
    const v = this.vehicle;
    if (!v || v.destroyed || !(this.lit || this.deckLit || this.beacon >= 0)) return n;
    const e = this.body.matrixWorld.elements;
    const fl = Math.hypot(e[8]!, e[10]!) || 1;
    const add = (lamp: THREE.Mesh, kind: LampGlow['kind'], dir: number): void => glow(lamp.getWorldPosition(this.tmp), kind, dir);
    const glow = (p: THREE.Vector3, kind: LampGlow['kind'], dir: number): void => {
      const g = out[n] ?? (out[n] = { kind, x: 0, y: 0, z: 0, fx: 0, fz: 0 });
      g.kind = kind;
      g.x = p.x;
      g.y = p.y;
      g.z = p.z;
      g.fx = (e[8]! / fl) * dir;
      g.fz = (e[10]! / fl) * dir;
      n++;
    };
    if (this.beacon >= 0) glow(this.tmp.setFromMatrixPosition(this.beacons[this.beacon]!.at).applyMatrix4(this.body.matrixWorld), BEACONS[this.beacon]!.sprite, 0);
    if (this.deckLit && this.deckLamp) add(this.deckLamp, 'reverse', -1);
    if (!this.lit) return n;
    // A speedboat's bow lamp lights the water like a head lamp; a dinghy's is a running light, white like the stern's.
    add(this.bowLamp, this.model.headLamp ? 'head' : 'reverse', 1);
    const bow = out[n - 1]!;
    bow.halfW = this.bowLamp.scale.x / 2;
    bow.halfH = this.bowLamp.scale.y / 2;
    bow.tint = HEAD_COOL;
    add(this.sternLamp, 'reverse', -1);
    return n;
  }
}

/** Every boat kind in the specs. */
export function boatKinds(): VehicleKind[] {
  return Object.values(VEHICLE_SPECS).filter((s) => s.class === 'boat').map((s) => s.kind);
}
