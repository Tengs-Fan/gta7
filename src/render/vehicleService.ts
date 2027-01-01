// The working vehicles' own detail and the kinds of wheel rim. The bus, fire engine, ambulance, riot van and tractor
// draw, on High and near, a second fittings kit over their bodies (doors, frames, lockers, pump panel, grilles, linkage),
// a few painted parts in their bodies (the bus's roof pod, the crew cab, the riot van's hatch lid, the tractor's
// mudguards and roof) and roof gear through the shared part batches (light bars, beacons, the bus's lit destination
// signs, the fire engine's chevrons, the ambulance's emblem). Medium, Low and every far version draw main's bodies,
// fittings and gear (VehicleView.ensureDetail picks), so their triangles and draws do not change.
//
// Every vehicle-local frame here is the view's: +x left, +y up from the wheels' contact point, +z forward.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { likeOf, GUN_PORT, VEHICLE_SPECS, type VehicleBodyProfile, type VehicleKind } from '../sim/specs';
import { canvas, toTexture } from './textures/misc';
import { alloyGeometry, TYRE_CAP } from './vehicleDetails';
import { addPanel, type GeoBuilder, type Pt, topAt } from './vehicleGeometry';

// ---------------------------------------------------------------------------------------------------------------------
// Wheel rims

/**
 * The kinds of rim: the common cars' dished alloy (vehicleDetails.alloyGeometry), the sports car's twin-spoke and the
 * muscle car's slotted mag (so two sporty cars side by side differ), a full hubcap over a steel wheel (taxi and cruiser),
 * a painted steel wheel with a hub and lug nuts (the commercial and heavy vehicles) and a tractor's deep dished rim.
 */
export type RimKind = 'alloy' | 'twin' | 'mag' | 'hubcap' | 'steel' | 'tractor';

export function rimKindOf(kind: VehicleKind): RimKind {
  switch (likeOf(kind)) {
    case 'sports':
      return 'twin';
    case 'muscle':
      return 'mag';
    case 'taxi':
    case 'police':
      return 'hubcap';
    case 'pickup':
    case 'van':
    case 'bus':
    case 'swat':
    case 'ambulance':
    case 'firetruck':
    case 'streetcar':
    case 'streetcarmid':
    case 'streetcarrear':
      return 'steel';
    case 'tractor':
      return 'tractor';
    default:
      return 'alloy';
  }
}

/** Painted steel (the steel and tractor rims) rather than the bright alloy and hubcaps. */
export function paintedRim(kind: VehicleKind): boolean {
  const r = rimKindOf(kind);
  return r === 'steel' || r === 'tractor';
}

/** The kinds whose rear wheels are twinned (duals) on High: the heavy vehicles. */
export const DUAL_REAR: ReadonlySet<VehicleKind> = new Set(['bus', 'firetruck', 'ambulance', 'swat', 'boxtruck']);
/** How far inboard of the outer rear tyre a dual's inner one turns (m): a tyre's breadth and a 3 cm gap. */
export const DUAL_OFFSET = 0.26;

/** Sets every vertex of `g` to the tone (r, g, b) (times the rim material's colour). */
function tone(g: THREE.BufferGeometry, r: number, gg = r, b = r): THREE.BufferGeometry {
  const n = g.getAttribute('position').count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.set([r, gg, b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

/**
 * A face of revolution about the axle: `pts` are [radius, distance out along the axle (+x)] from the rim's edge in to
 * its middle, so its faces look out of the wheel.
 */
function rimLathe(pts: ReadonlyArray<readonly [number, number]>, segments: number): THREE.BufferGeometry {
  // LatheGeometry turns its points about +y (the height), each face looking along (dh, -dr) of its step: inwards and
  // at a near-constant height, that is +y, which the turn takes to +x.
  const g = new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), segments);
  g.rotateZ(-Math.PI / 2);
  return g;
}

/** A ring of `count` copies of `piece` (made at angle 0, +y up) round the axle, starting at `phase` (rad). */
function ring(piece: () => THREE.BufferGeometry, count: number, phase = 0): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  for (let k = 0; k < count; k++) out.push(piece().rotateX(phase + (k / count) * Math.PI * 2));
  return out;
}

/** A hexagonal nut at radius `r` on the face at `x` (m out along the axle). */
function nut(x: number, r: number, size = 0.013): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(size, size, 0.022, 6).rotateZ(Math.PI / 2).translate(x + 0.011, r, 0);
}

function mergeRim(pieces: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = pieces.map((p) => {
    if (!p.getAttribute('color')) tone(p, 1);
    p.deleteAttribute('uv');
    return p.index ? p.toNonIndexed() : p;
  });
  const g = mergeGeometries(flat)!;
  for (const p of [...pieces, ...flat]) p.dispose();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/**
 * Presses a rim's dish, modelled from its `deepest` face out to its `lip` (x), into what shows past the tyre's disc:
 * behind TYRE_CAP the tyre hides it, and the whole wheel read as a black disc in a ring.
 */
function proud(g: THREE.BufferGeometry, deepest: number, lip: number): THREE.BufferGeometry {
  const s = (lip - TYRE_CAP - 0.001) / (lip - deepest);
  g.translate(-lip, 0, 0).scale(s, 1, 1).translate(lip, 0, 0);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/**
 * A painted steel wheel `radius` across its tyre: a rolled lip, a disc dished in to a flat hub plate with ventilation
 * holes round it, eight lug nuts on the plate and the hub's boss in the middle. Deep enough that a dual's outer wheel
 * reads as one. (No more triangles than the alloy it replaces: 720 against 768.)
 */
function steelGeometry(radius: number): THREE.BufferGeometry {
  const R = radius * 0.64;
  const pieces: THREE.BufferGeometry[] = [];
  pieces.push(tone(new THREE.TorusGeometry(R - 0.008, 0.014, 4, 20).rotateY(Math.PI / 2).translate(0.116, 0, 0), 0.9));
  pieces.push(tone(rimLathe([[R, 0.112], [R * 0.93, 0.104], [R * 0.78, 0.07], [R * 0.5, 0.058], [R * 0.31, 0.058], [R * 0.3, 0.078], [R * 0.17, 0.092], [R * 0.16, 0.1], [0, 0.1]], 20), 0.82));
  // The ventilation holes: dark ovals on the dished face.
  const slope = Math.atan2(0.07 - 0.058, R * 0.28);
  pieces.push(...ring(() => tone(new THREE.CircleGeometry(R * 0.085, 6).scale(1, 1.35, 1).rotateY(Math.PI / 2).rotateZ(-slope).translate(0.0665, R * 0.64, 0), 0.06), 8, Math.PI / 8));
  pieces.push(...ring(() => tone(nut(0.058, R * 0.4), 0.95), 8));
  return proud(mergeRim(pieces), 0.058, 0.128);
}

/** A full hubcap over a black steel wheel: domed, with ten dark vents round it and a badge in the middle (532 triangles). */
function hubcapGeometry(radius: number): THREE.BufferGeometry {
  const R = radius * 0.64;
  const pieces: THREE.BufferGeometry[] = [];
  // The steel rim's black edge round the cap.
  pieces.push(tone(new THREE.TorusGeometry(R - 0.008, 0.014, 4, 20).rotateY(Math.PI / 2).translate(0.114, 0, 0), 0.05));
  pieces.push(tone(rimLathe([[R * 0.97, 0.115], [R * 0.93, 0.124], [R * 0.84, 0.121], [R * 0.6, 0.113], [R * 0.36, 0.117], [R * 0.2, 0.124], [0, 0.127]], 20), 0.92));
  pieces.push(...ring(() => tone(new THREE.BoxGeometry(0.006, R * 0.22, R * 0.07).translate(0.1185, R * 0.71, 0), 0.08), 10));
  pieces.push(tone(new THREE.CircleGeometry(R * 0.13, 12).rotateY(Math.PI / 2).translate(0.1275, 0, 0), 0.35));
  return proud(mergeRim(pieces), 0.113, 0.128);
}

/**
 * The sports car's twin-spoke alloy: five pairs of slim spokes from the hub out to a polished lip, over the barrel, a
 * rotor and a red caliper (692 triangles; the five-spoke alloy drew 696).
 */
function twinSpokeGeometry(radius: number): THREE.BufferGeometry {
  const rim = radius * 0.74;
  const lip = 0.128;
  const hubX = 0.113;
  const pieces: THREE.BufferGeometry[] = [];
  pieces.push(tone(new THREE.TorusGeometry(rim - 0.012, 0.018, 5, 24).rotateY(Math.PI / 2).translate(lip, 0, 0), 1));
  pieces.push(tone(new THREE.CylinderGeometry(rim * 0.2, rim * 0.22, 0.027, 12).rotateZ(Math.PI / 2).translate(hubX + 0.004, 0, 0), 0.9));
  const r0 = rim * 0.18;
  const r1 = rim * 0.95;
  const lean = Math.atan2(lip - 0.005 - hubX, r1 - r0);
  for (let k = 0; k < 5; k++) {
    for (const split of [-0.13, 0.13]) {
      const spoke = new THREE.BoxGeometry(0.02, Math.hypot(r1 - r0, lip - 0.005 - hubX), 0.022);
      spoke.rotateZ(-lean);
      spoke.translate((hubX + lip - 0.005) / 2, (r0 + r1) / 2, 0);
      // The pair splay apart towards the lip.
      spoke.rotateX(((k / 5) * Math.PI * 2) + split);
      pieces.push(tone(spoke, 1));
    }
    pieces.push(tone(nut(hubX, rim * 0.12, 0.011).rotateX(((k + 0.5) / 5) * Math.PI * 2), 0.6));
  }
  const barrel = new THREE.CylinderGeometry(rim - 0.02, rim - 0.02, lip - 0.07, 24, 1, true);
  (barrel.getIndex()!.array as Uint16Array).reverse();
  const bn = barrel.getAttribute('normal');
  for (let i = 0; i < bn.count; i++) bn.setXYZ(i, -bn.getX(i), -bn.getY(i), -bn.getZ(i));
  pieces.push(tone(barrel.rotateZ(Math.PI / 2).translate((lip + 0.07) / 2, 0, 0), 0.5));
  pieces.push(tone(new THREE.CylinderGeometry(rim * 0.83, rim * 0.83, 0.008, 24).rotateZ(Math.PI / 2).translate(0.117, 0, 0), 0.24));
  pieces.push(tone(new THREE.BoxGeometry(0.03, rim * 0.34, rim * 0.22).translate(0.105, rim * 0.55, -rim * 0.32), 0.75, 0.05, 0.03));
  return mergeRim(pieces);
}

/**
 * The muscle car's slotted mag: a polished lip round a closed face dished to the hub, five dark slots through it, a
 * chrome cap and five nuts (660 triangles).
 */
function magGeometry(radius: number): THREE.BufferGeometry {
  const R = radius * 0.74;
  const pieces: THREE.BufferGeometry[] = [];
  pieces.push(tone(new THREE.TorusGeometry(R - 0.012, 0.018, 4, 24).rotateY(Math.PI / 2).translate(0.124, 0, 0), 1));
  pieces.push(tone(rimLathe([[R - 0.02, 0.118], [R * 0.86, 0.105], [R * 0.6, 0.096], [R * 0.34, 0.104], [R * 0.24, 0.112], [0, 0.112]], 24), 0.72));
  // Slots, angled with the face, between the spokes they leave.
  const slope = Math.atan2(0.105 - 0.096, R * 0.26);
  pieces.push(...ring(() => tone(new THREE.BoxGeometry(0.004, R * 0.3, R * 0.2).rotateZ(-slope).translate(0.1025, R * 0.63, 0), 0.04), 5));
  pieces.push(tone(new THREE.CylinderGeometry(R * 0.16, R * 0.2, 0.024, 12).rotateZ(Math.PI / 2).translate(0.122, 0, 0), 1.1));
  pieces.push(...ring(() => tone(nut(0.104, R * 0.3, 0.011), 0.9), 5, Math.PI / 5));
  return proud(mergeRim(pieces), 0.096, 0.142);
}

/**
 * A tractor's deep dished rim: a cream-painted well dropping to a centre disc bolted to it by six bolts (the disc moves
 * in or out to set the track), six nuts on the hub (728 triangles).
 */
function tractorRimGeometry(radius: number): THREE.BufferGeometry {
  const R = radius * 0.66;
  const pieces: THREE.BufferGeometry[] = [];
  const cream: [number, number, number] = [0.95, 0.83, 0.5];
  pieces.push(tone(new THREE.TorusGeometry(R - 0.008, 0.015, 4, 20).rotateY(Math.PI / 2).translate(0.118, 0, 0), ...cream));
  pieces.push(tone(rimLathe([[R, 0.112], [R * 0.95, 0.1], [R * 0.9, 0.05], [R * 0.58, 0.04], [R * 0.3, 0.04], [R * 0.29, 0.056], [R * 0.15, 0.072], [0, 0.072]], 20), ...cream));
  pieces.push(...ring(() => tone(nut(0.04, R * 0.74, 0.016), 0.35), 6, Math.PI / 6));
  pieces.push(...ring(() => tone(nut(0.04, R * 0.21, 0.013), 0.55), 6));
  return proud(mergeRim(pieces), 0.04, 0.133);
}

/** The rim of a vehicle `kind`, its tyre `radius` across. */
export function rimGeometry(radius: number, kind: VehicleKind): THREE.BufferGeometry {
  switch (rimKindOf(kind)) {
    case 'steel':
      return steelGeometry(radius);
    case 'hubcap':
      return hubcapGeometry(radius);
    case 'twin':
      return twinSpokeGeometry(radius);
    case 'mag':
      return magGeometry(radius);
    case 'tractor':
      return tractorRimGeometry(radius);
    default:
      return alloyGeometry(radius, kind);
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Which kinds have detail, and the bodies they are drawn on

/** The working vehicles drawn with near detail on High. */
const DETAIL_KINDS: ReadonlySet<VehicleKind> = new Set(['bus', 'firetruck', 'ambulance', 'swat', 'tractor']);

export function hasDetail(kind: VehicleKind): boolean {
  return DETAIL_KINDS.has(kind);
}

/**
 * The fire engine with a crew cab: its cab carries on back over a second row of doors to 0.15 of its length behind the
 * middle, and the equipment body starts behind it (the pump panel, then the lockers). The nose, windscreen, roof
 * height and wheels are the base profile's (vehicleView FIRE_ENGINE), so the seat frame is the same.
 */
const FIRE_CREW: VehicleBodyProfile = {
  body: [[-0.5, 0.15], [0.5, 0.15], [0.5, 0.44], [0.48, 0.5], [0.3, 0.515], [0.2, 0.52], [-0.16, 0.52], [-0.175, 0.8], [-0.5, 0.8]],
  cabin: [[0.19, 0.52], [0.15, 0.86], [-0.145, 0.86], [-0.15, 0.52]],
  cabinInset: 0.1,
  wheelR: 0.5,
  wheelFront: 0.31,
  wheelRear: -0.31,
  lightY: 0.3,
  straightSides: true,
};

/**
 * The ambulance with its box body distinct from the cab: the box's front face carries on forward over the back of the
 * cab's roof (2 cm clear of it) as a cab-over lip, as a module built on a van chassis does. Otherwise the spec's.
 */
const AMBULANCE_BOX: VehicleBodyProfile = {
  ...VEHICLE_SPECS.ambulance.bodyProfile!,
  body: [[-0.5, 0.15], [0.5, 0.15], [0.5, 0.36], [0.45, 0.43], [0.27, 0.47], [-0.07, 0.47], [-0.078, 0.875], [0.012, 0.88], [0.022, 0.97], [-0.5, 0.97]],
};

/** A detailed kind's own body profile where it reshapes the base one (vehicleView.detailProfile fits it). */
export function serviceProfile(kind: VehicleKind): VehicleBodyProfile | null {
  return kind === 'firetruck' ? FIRE_CREW : kind === 'ambulance' ? AMBULANCE_BOX : null;
}

/** A fitted drawn profile (vehicleView's), with what the kits need of the view: in metres. */
export interface ServiceProfile {
  readonly body: readonly Pt[];
  readonly cabin: readonly Pt[];
  readonly cabinInset: number;
  readonly wheelR: number;
  readonly wheelFront: number;
  readonly wheelRear: number;
  readonly lightY: number;
  readonly panes: ReadonlyArray<{ readonly a: Pt; readonly b: Pt; readonly x0: number; readonly x1: number }>;
  readonly bodyW?: number;
  /** The rear wheels' radius when bigger than the front ones'. */
  readonly rearR?: number;
  /** How far the body may come down onto a wheel as it leans (vehicleView.leanRoom). */
  readonly leanRoom?: number;
  /** How far a pane's glass stands off its segment of the profile. */
  readonly paneOut?: number;
}

/** The bus's doors on the kerb side (-x): front (by the driver) and middle (round the sim's entry point, 0.35 m ahead). */
const BUS_DOORS: ReadonlyArray<readonly [number, number]> = [[4.05, 5.15], [-0.42, 0.68]];
/** The vertical shade of interior parts merged into a body (vehicleView DARK). */
const DARK = 0.08;

/** A box from (x0, y0, z0) to (x1, y1, z1) merged into a body, split along its length like the body so dents bend it. */
function paintedBox(b: GeoBuilder, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, shade: number, cell: number): void {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0, Math.max(1, Math.ceil((x1 - x0) / cell)), 1, Math.max(1, Math.ceil((z1 - z0) / cell)));
  b.geometry(g, new THREE.Matrix4().makeTranslation((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), shade);
  g.dispose();
}

/**
 * The painted parts a detailed kind adds to its body (so they dent, respray and char with it): the bus's air-
 * conditioning pod on its roof; the fire engine's B pillar between its cab's two rows of windows and the crew's bench
 * seen through the back ones; the riot van's roof hatch lid; the tractor's curved rear mudguards and its cab's roof cap.
 */
export function serviceBody(b: GeoBuilder, kind: VehicleKind, p: ServiceProfile): void {
  const s = VEHICLE_SPECS[kind];
  const L = s.length;
  const H = s.height;
  const hw = s.width / 2;
  if (kind === 'bus') {
    // (Within VAL-CAR-002's 3 % of the spec height: 6.5 cm over the roof's top, at the spec height.)
    paintedBox(b, -0.82, H - 0.01, 0.3, 0.82, H + 0.065, 2.8, 1, 0.45);
    // Its rounded ends, a step down to the roof.
    for (const [z0, z1] of [[0.12, 0.3], [2.8, 2.98]] as const) paintedBox(b, -0.74, H - 0.01, z0, 0.74, H + 0.035, z1, 1, 0.45);
  }
  if (kind === 'firetruck') {
    const [fb, ft] = p.cabin as [Pt, Pt, Pt, Pt];
    const half = hw - p.cabinInset;
    const top = ft[1] + 0.05;
    const z = 0.17;
    for (const side of [-1, 1]) {
      const x0 = side < 0 ? -(half + 0.012) : half - 0.05;
      const x1 = side < 0 ? -(half - 0.05) : half + 0.012;
      b.box(x0, fb[1] - 0.02, z - 0.05, x1, top, z + 0.05, 1);
    }
    // The crew's bench back, dark, behind the second row of windows.
    b.box(-(half - 0.08), fb[1] + 0.02, -0.98, half - 0.08, fb[1] + 0.62, -0.86, DARK, 0.18);
  }
  if (kind === 'swat') {
    const roof = topAt(p.body, -0.6) + 0.07;
    paintedBox(b, -0.42, roof - 0.01, -1.0, 0.42, roof + 0.035, -0.25, 1, 0.45);
  }
  if (kind === 'tractor') {
    // Curved mudguards over the big rear wheels: a plate round the tyre from behind its axle to ahead of it, out from the
    // body to the spec's width, clear of the tyre's top as the body leans.
    const wz = p.wheelRear * L;
    const r = p.rearR ?? p.wheelR;
    const R = Math.max(r + 0.12, r + (p.leanRoom ?? 0) + 0.06);
    const steps = 6;
    const a0 = Math.acos(Math.min(1, (wz + L / 2 - 0.05) / R));
    const a1 = Math.PI - 0.5;
    const bw = (p.bodyW ?? s.width) / 2;
    for (let k = 0; k < steps; k++) {
      const t0 = a0 + ((a1 - a0) * k) / steps;
      const t1 = a0 + ((a1 - a0) * (k + 1)) / steps;
      const tm = (t0 + t1) / 2;
      const len = 2 * (R + 0.03) * Math.sin((t1 - t0) / 2) + 0.012;
      for (const side of [-1, 1]) {
        const g = new THREE.BoxGeometry(hw - bw + 0.02, 0.05, len);
        // Tangent to the arc at its middle: the plate's length along the arc, its thickness across it.
        g.rotateX(-(Math.PI / 2 - tm));
        const x = side * (bw - 0.02 + (hw - bw + 0.02) / 2);
        b.geometry(g, new THREE.Matrix4().makeTranslation(x, r + (R + 0.025) * Math.sin(tm), wz - (R + 0.025) * Math.cos(tm)), 1);
        g.dispose();
      }
    }
    // The cab's roof cap, a little broader and longer than the cab.
    const [, ft, rt] = p.cabin as [Pt, Pt, Pt, Pt];
    const top = Math.max(ft[1], rt[1]) + 0.05 + 0.047;
    paintedBox(b, -(bw + 0.08), top - 0.02, rt[0] - 0.12, bw + 0.08, top + 0.045, ft[0] + 0.1, 1, 0.9);
  }
}

/** Glass a detailed kind adds: the bus's lower door panes, the ambulance's back-door windows. */
export function serviceGlass(gb: GeoBuilder, kind: VehicleKind, p: ServiceProfile): void {
  const s = VEHICLE_SPECS[kind];
  const hw = s.width / 2;
  if (kind === 'bus') {
    for (const [za, zb] of BUS_DOORS) {
      // Facing out of the kerb side (-x): u along +z, v up; 2 mm in from the window glass's plane (its own pane, over
      // the dark backing).
      addPanel(gb, new THREE.Vector3(-(hw + 0.013), 0.64, za + 0.05), new THREE.Vector3(0, 0, zb - za - 0.1), new THREE.Vector3(0, p.cabin[0]![1] - 0.08 - 0.64, 0), 2, 1, 1);
    }
  }
  if (kind === 'ambulance') {
    const back = -s.length / 2 - 0.012;
    for (const side of [-1, 1]) {
      const [x0, x1] = side > 0 ? [0.12, hw - 0.22] : [-(hw - 0.22), -0.12];
      // Facing back (-z): u along -x... v up.
      addPanel(gb, new THREE.Vector3(x1, 1.55, back), new THREE.Vector3(x0 - x1, 0, 0), new THREE.Vector3(0, 0.55, 0), 1, 1, 1);
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Fittings kits (the exterior atlas: rubber, satin metal, the plate's enamel, mirror)

type Finish = 0 | 1 | 2 | 3;
const RUBBER: Finish = 0;
const SATIN: Finish = 1;
const MIRROR: Finish = 3;
type V3 = readonly [number, number, number];

/** Collects fittings in vehicleDetails.exteriorGeometry's attributes and atlas cells, subdivided at `cell` m for dents. */
class Kit {
  readonly pieces: THREE.BufferGeometry[] = [];
  constructor(readonly cell: number) {}

  add(geo: THREE.BufferGeometry, finish: Finish, x = 0, y = 0, z = 0): void {
    geo.translate(x, y, z);
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    const uv = g.getAttribute('uv');
    const cellX = finish % 2;
    const cellY = Math.floor(finish / 2);
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (cellX + 0.03 + uv.getX(i) * 0.94) / 2, (cellY + 0.03 + uv.getY(i) * 0.94) / 2);
    this.pieces.push(g);
  }

  /** A box of sides w x h x d centred at (x, y, z), turned by (rx, ry, rz) (rad, XYZ) about its centre. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, finish: Finish = RUBBER, rx = 0, ry = 0, rz = 0): void {
    const c = this.cell;
    const g = new THREE.BoxGeometry(w, h, d, Math.max(1, Math.ceil(w / c)), Math.max(1, Math.ceil(h / c)), Math.max(1, Math.ceil(d / c)));
    if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
    this.add(g, finish, x, y, z);
  }

  /** A round bar of `radius` from a to b; `open`: without its end caps (where nothing sees them). */
  line(a: V3, b: V3, radius: number, finish: Finish = RUBBER, sides = 6, open = false): void {
    const va = new THREE.Vector3(...a);
    const d = new THREE.Vector3(...b).sub(va);
    const len = d.length();
    const g = new THREE.CylinderGeometry(radius, radius, len, sides, Math.max(1, Math.ceil(len / this.cell)), open);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    const m = va.addScaledVector(d, len / 2);
    this.add(g, finish, m.x, m.y, m.z);
  }

  /** A flat disc of `radius` at `at`, facing along the axis 'x', 'y' or 'z' (signed). */
  disc(at: V3, radius: number, facing: '+x' | '-x' | '+y' | '-y' | '+z' | '-z', finish: Finish, segments = 10): void {
    const g = new THREE.CircleGeometry(radius, segments);
    const turn: Record<typeof facing, [number, number]> = { '+z': [0, 0], '-z': [0, Math.PI], '+x': [0, Math.PI / 2], '-x': [0, -Math.PI / 2], '+y': [-Math.PI / 2, 0], '-y': [Math.PI / 2, 0] };
    const [rx, ry] = turn[facing];
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, 0)));
    this.add(g, finish, ...at);
  }

  /**
   * A flat strip on a flank, facing out of it (`side` +1: +x), h tall and d long, centred at (x, y, z): a seal or pillar
   * standing on glass, where a box's sides and back would never be seen.
   */
  strip(side: number, x: number, y: number, z: number, h: number, d: number, finish: Finish = RUBBER): void {
    const g = new THREE.PlaneGeometry(d, h, Math.max(1, Math.ceil(d / this.cell)), Math.max(1, Math.ceil(h / this.cell)));
    g.rotateY(side > 0 ? Math.PI / 2 : -Math.PI / 2);
    this.add(g, finish, x, y, z);
  }

  /** A flat bar `width` wide from a to b, its face looking along `normal` (square to a -> b): a grille's bar, a seam. */
  flat(a: V3, b: V3, width: number, normal: V3, finish: Finish = RUBBER): void {
    const va = new THREE.Vector3(...a);
    const along = new THREE.Vector3(...b).sub(va);
    const len = along.length();
    const g = new THREE.PlaneGeometry(width, len, 1, Math.max(1, Math.ceil(len / this.cell)));
    // The plane's +y along the bar, its +z (its face) along the normal.
    const y = along.normalize();
    const z = new THREE.Vector3(...normal).normalize();
    const x = new THREE.Vector3().crossVectors(y, z).normalize();
    g.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y)));
    const m = va.addScaledVector(y, len / 2);
    this.add(g, finish, m.x, m.y, m.z);
  }

  /** A ring of a round bar of `tube` round a circle of `radius` at `at`, its axis along x. */
  hoop(at: V3, radius: number, tube: number, finish: Finish, segments = 16): void {
    this.add(new THREE.TorusGeometry(radius, tube, 4, segments).rotateY(Math.PI / 2), finish, ...at);
  }

  build(): THREE.BufferGeometry {
    if (this.pieces.length === 0) {
      const g = new THREE.BufferGeometry();
      for (const name of ['position', 'normal', 'uv']) g.setAttribute(name, new THREE.Float32BufferAttribute([], name === 'uv' ? 2 : 3));
      return g;
    }
    const g = mergeGeometries(this.pieces)!;
    for (const p of this.pieces) p.dispose();
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

/** The fittings a detailed kind adds to its base ones (vehicleDetails.exteriorGeometry, without the kind's own kit). */
export function serviceKit(kind: VehicleKind, p: ServiceProfile, cell: number): THREE.BufferGeometry {
  const k = new Kit(cell);
  if (kind === 'bus') busKit(k, p);
  else if (kind === 'firetruck') fireKit(k, p);
  else if (kind === 'ambulance') ambulanceKit(k, p);
  else if (kind === 'swat') riotKit(k, p);
  else if (kind === 'tractor') tractorKit(k, p);
  return k.build();
}

/**
 * The bus: rubber-sealed windows between pillars, a sliding vent in every other one, satin rails framing the band;
 * folding doors on the kerb side (four glazed leaves in a satin frame, a kick plate and a step); its saloon seen through
 * the glass (seat backs with grab handles, a grab rail, stanchions and a pale ceiling); mirrors on long arms hanging in
 * front of the windscreen's corners (inside the sim's box); roof hatches and the fans on its air-conditioning pod; and
 * on its back the engine's louvred grille in its door, and a seal round the rear window.
 */
function busKit(k: Kit, p: ServiceProfile): void {
  const s = VEHICLE_SPECS.bus;
  const L = s.length;
  const H = s.height;
  const hw = s.width / 2;
  const [fb, ft, rt] = p.cabin as [Pt, Pt, Pt, Pt];
  const y0 = fb[1];
  const y1 = ft[1];
  const z0 = rt[0];
  const z1 = fb[0];
  const out = hw + 0.024;
  /** On the glass (GLASS_LIFT off the flank) by 7 mm. */
  const seal = hw + 0.022;
  const inDoor = (z: number, pad = 0): boolean => BUS_DOORS.some(([a, b]) => z > a - pad && z < b + pad);
  for (const side of [-1, 1]) {
    // The windows of this side: between z0 and z1, broken by the doors on the kerb side.
    const spans: Array<[number, number]> = [];
    const cuts = side < 0 ? [...BUS_DOORS].sort((a, b) => a[0] - b[0]) : [];
    let from = z0;
    for (const [a, b] of [...cuts, [z1, z1] as const]) {
      if (a - from > 0.5) {
        const n = Math.max(1, Math.round((a - from) / 1.2));
        for (let i = 0; i < n; i++) spans.push([from + ((a - from) * i) / n, from + ((a - from) * (i + 1)) / n]);
      }
      from = b;
    }
    spans.forEach(([a, b], i) => {
      // Pillars at each end (rubber), the seal along the top and foot, on the glass.
      for (const z of [a, b]) k.strip(side, side * seal, (y0 + y1) / 2, z, y1 - y0, 0.09);
      k.strip(side, side * seal, y1 - 0.02, (a + b) / 2, 0.04, b - a - 0.09);
      k.strip(side, side * seal, y0 + 0.02, (a + b) / 2, 0.04, b - a - 0.09);
      // (Not in the window by the driver's seat: his shots leave through its middle, sim/combat.ts muzzle.)
      if (i % 2 === 1) {
        // A sliding vent in the top of the pane: its satin frame and the bar between its two halves.
        const yv = y0 + 0.72 * (y1 - y0);
        k.box(side * (out + 0.004), yv, (a + b) / 2, 0.016, 0.03, b - a - 0.08, SATIN);
        k.box(side * (out + 0.004), (yv + y1) / 2, (a + b) / 2, 0.016, y1 - yv, 0.025, SATIN);
      }
    });
    // Satin rails under and over the window band (broken by the doors).
    for (const [y, h] of [[y0 - 0.05, 0.06], [y1 + 0.05, 0.05]] as const) {
      let at = -L / 2 + 0.12;
      for (const [a, b] of [...cuts.map(([a, b]) => [a - 0.06, b + 0.06] as const), [L / 2 - 0.12, L / 2] as const]) {
        if (a - at > 0.1) k.box(side * (hw + 0.012), y, (at + a) / 2, 0.016, h, a - at, SATIN);
        at = b;
      }
    }
    // The livery: a dark skirt between the wheel arches, and a broad satin band with a pin line under it at the waist.
    const foot = p.body[0]![1];
    const arch = p.wheelR + 0.14;
    const runs = [[-L / 2 + 0.14, p.wheelRear * L - arch], [p.wheelRear * L + arch, p.wheelFront * L - arch], [p.wheelFront * L + arch, L / 2 - 0.14]] as const;
    for (const [a, b] of runs) k.box(side * (hw + 0.002), foot + 0.19, (a + b) / 2, 0.008, 0.36, b - a);
    let start = -L / 2 + 0.14;
    for (const [a, b] of [...cuts, [L / 2 - 0.14, L / 2] as const]) {
      if (a - start > 0.1) for (const [y, h] of [[y0 - 0.24, 0.12], [y0 - 0.34, 0.025]] as const) k.box(side * (hw + 0.003), y, (start + a) / 2, 0.008, h, a - start, SATIN);
      start = b;
    }
    // The saloon behind the glass (in the window's recess, vehicleView BUS_SALOON deep): a pale ceiling, a grab rail
    // under it, seat backs with handles, and stanchions by the seats and doors.
    const inner = hw - 0.6;
    const ceiling = new THREE.PlaneGeometry(hw - inner, z1 - z0, 1, Math.ceil((z1 - z0) / 1.2));
    ceiling.rotateX(Math.PI / 2);
    k.add(ceiling, SATIN, side * (inner + hw) / 2, y1 - 0.006, 0);
    k.line([side * (inner + 0.2), y1 - 0.26, z0 + 0.1], [side * (inner + 0.2), y1 - 0.26, z1 - 0.1], 0.016, SATIN, 4, true);
    for (let z = z0 + 0.45; z < z1 - 0.5; z += 0.78) {
      if (side < 0 && inDoor(z, 0.35)) continue;
      k.box(side * (inner + 0.31), y0 + 0.13, z, 0.5, 0.36, 0.08, RUBBER, 0.12, 0, 0);
      k.line([side * (inner + 0.1), y0 + 0.33, z + 0.03], [side * (inner + 0.52), y0 + 0.33, z + 0.03], 0.014, SATIN, 4, true);
    }
    for (let z = z0 + 0.84; z < z1 - 0.5; z += 1.56) if (!(side < 0 && inDoor(z, 0.2))) k.line([side * (inner + 0.08), y0 - 0.01, z], [side * (inner + 0.08), y1 - 0.02, z], 0.017, SATIN, 4, true);
  }
  // The folding doors on the kerb side.
  for (const [za, zb] of BUS_DOORS) {
    const x = -(hw + 0.014);
    const top = y1 + 0.08;
    const foot = p.body[0]![1] + 0.03;
    for (const z of [za, zb]) k.box(x, (foot + top) / 2, z, 0.024, top - foot, 0.05, SATIN);
    k.box(x, top, (za + zb) / 2, 0.024, 0.05, zb - za + 0.05, SATIN);
    // The leaves' seams (rubber), the fold of each leaf and the meeting edge in the middle.
    for (let i = 1; i < 4; i++) k.box(x - 0.002, (foot + top) / 2, za + ((zb - za) * i) / 4, 0.024, top - foot - 0.04, i === 2 ? 0.035 : 0.022);
    // A satin rail across the leaves under the window band, the dark backing of the lower panes, a kick plate.
    k.box(x, y0 - 0.06, (za + zb) / 2, 0.022, 0.05, zb - za, SATIN);
    k.box(-(hw + 0.005), (0.64 + y0 - 0.08) / 2, (za + zb) / 2, 0.008, y0 - 0.08 - 0.64, zb - za - 0.06);
    k.box(x, (foot + 0.6) / 2, (za + zb) / 2, 0.02, 0.6 - foot, zb - za - 0.04, SATIN);
    // A grab handle down each leaf's leading edge.
    for (const z of [za + 0.1, zb - 0.1]) k.line([x - 0.02, 0.75, z], [x - 0.02, y0 - 0.12, z], 0.012, SATIN);
    // The step: a satin tread just proud of the flank at the door's foot, with a dark nosing.
    k.box(-(hw + 0.012), foot - 0.02, (za + zb) / 2, 0.026, 0.03, zb - za - 0.06, SATIN);
    k.box(-(hw + 0.014), foot - 0.05, (za + zb) / 2, 0.022, 0.03, zb - za - 0.06);
  }
  // Mirrors on long arms from the front corners of the roof, hanging in front of the windscreen's upper corners: within
  // the sim's width and 3 cm of its length (VAL-CAR-002).
  for (const side of [-1, 1]) {
    const x = side * (hw - 0.07);
    const a: V3 = [side * (hw - 0.14), H - 0.1, L / 2 - 0.42];
    const b: V3 = [x, H - 0.16, L / 2 - 0.03];
    const c: V3 = [x, H - 0.62, L / 2 - 0.03];
    k.line(a, b, 0.016, SATIN);
    k.line(b, c, 0.016, SATIN);
    k.box(x, H - 0.8, L / 2 - 0.03, 0.17, 0.34, 0.05);
    const glass = new THREE.PlaneGeometry(0.14, 0.3);
    glass.rotateY(Math.PI);
    k.add(glass, MIRROR, x, H - 0.8, L / 2 - 0.056);
  }
  // Two hatches on the roof behind the pod, and the pod's two fans and its louvred sides.
  for (const z of [-1.6, -3.9]) {
    k.box(0, H + 0.006, z, 0.78, 0.012, 0.78);
    k.box(0, H + 0.018, z, 0.68, 0.016, 0.68, SATIN);
  }
  for (const z of [0.95, 2.15]) {
    k.disc([0, H + 0.067, z], 0.27, '+y', RUBBER, 14);
    k.disc([0, H + 0.069, z], 0.07, '+y', SATIN, 8);
    k.box(0, H + 0.068, z, 0.5, 0.004, 0.02, SATIN);
  }
  for (const side of [-1, 1]) for (let z = 0.5; z < 2.7; z += 0.2) k.strip(side, side * 0.822, H + 0.03, z, 0.04, 0.1);
  // The back: the engine's door (a seam round it, two hinges), its louvred grille, and the rear window's seal.
  const back = -L / 2 - 0.004;
  const g0 = H * 0.3;
  const g1 = H * 0.48;
  k.box(0, (g0 + g1) / 2, back, s.width * 0.62, g1 - g0, 0.02);
  for (let y = g0 + 0.05; y < g1 - 0.02; y += 0.065) k.box(0, y, back - 0.012, s.width * 0.58, 0.018, 0.012, SATIN);
  const d0 = g0 - 0.12;
  const d1 = g1 + 0.12;
  for (const x of [-0.98, 0.98]) k.box(x, (d0 + d1) / 2, back, 0.012, d1 - d0, 0.012);
  for (const y of [d0, d1]) k.box(0, y, back, 1.97, 0.012, 0.012);
  for (const x of [-0.6, 0.6]) k.box(x, d1 + 0.01, back - 0.008, 0.1, 0.035, 0.02, SATIN);
  const rw = p.panes[2];
  if (rw) {
    const ya = Math.min(rw.a[1], rw.b[1]);
    const yb = Math.max(rw.a[1], rw.b[1]);
    // (On the glass, which stands GLASS_LIFT off the bevelled tail.)
    for (const y of [ya, yb]) k.box(0, y, back - 0.022, rw.x1 - rw.x0 + 0.08, 0.04, 0.02);
    for (const x of [rw.x0, rw.x1]) k.box(x, (ya + yb) / 2, back - 0.022, 0.04, yb - ya, 0.02);
  }
}

/**
 * The fire engine: its crew cab's second door (the seam, a handle) and the treads under both doors; the pump panel
 * behind the cab (gauges, capped outlets, valve handles) with a hose reel over it; roller-shutter lockers in rubber
 * frames with grooved slats, a lift bar and a handle; a satin rail along the top; a ladder on the roof on brackets; a
 * ladder up its back and a step across its foot; the chrome grille and bumper on its nose. Everything on the flanks
 * stands within 3 % of the sim's width (VAL-CAR-002).
 */
function fireKit(k: Kit, p: ServiceProfile): void {
  const s = VEHICLE_SPECS.firetruck;
  const L = s.length;
  const H = s.height;
  const hw = s.width / 2;
  const [fb] = p.cabin as [Pt, Pt, Pt, Pt];
  const waist = fb[1];
  const at = (side: number, d: number): number => side * (hw + d);
  const archGap = 0.11;
  const rearArch0 = p.wheelRear * L - p.wheelR - archGap;
  const rearArch1 = p.wheelRear * L + p.wheelR + archGap;
  const top = 0.78 * H;
  const low = p.body[0]![1] + 0.12;
  const bodyFront = p.body[6]![0];
  for (const side of [-1, 1]) {
    // The crew door's front seam (the B pillar) and the front door's handle by it.
    k.box(at(side, 0.006), (0.82 + waist - 0.02) / 2, 0.17, 0.012, waist - 0.02 - 0.82, 0.014);
    k.box(at(side, 0.012), waist - 0.08, 0.35, 0.026, 0.06, 0.22);
    k.box(at(side, 0.028), waist - 0.074, 0.35, 0.02, 0.025, 0.16, SATIN);
    // Treads under the doors, a dark riser under each.
    for (const [z0, z1] of [[0.26, 1.42], [-1.05, 0.08]] as const) {
      k.box(at(side, 0.014), 0.66, (z0 + z1) / 2, 0.028, 0.03, z1 - z0, SATIN);
      k.box(at(side, 0.01), 0.6, (z0 + z1) / 2, 0.02, 0.09, z1 - z0 - 0.04);
    }
    // The pump panel, between the crew cab and the rear arch.
    const pz0 = bodyFront - 0.04;
    const pz1 = rearArch1 + 0.03;
    const pz = (pz0 + pz1) / 2;
    const pw = pz0 - pz1;
    k.box(at(side, 0.009), 1.27, pz, 0.018, 1.1, pw, SATIN);
    k.box(at(side, 0.02), 1.42, pz, 0.006, 0.07, pw - 0.06);
    for (const dz of [-0.11, 0.11]) {
      // Gauges: a dark face in a satin bezel.
      k.disc([at(side, 0.02), 1.62, pz + dz], 0.058, side > 0 ? '+x' : '-x', RUBBER, 12);
      k.add(new THREE.TorusGeometry(0.062, 0.007, 4, 14).rotateY(Math.PI / 2), SATIN, at(side, 0.021), 1.62, pz + dz);
      // Discharge outlets: a dark cap in a satin collar.
      k.disc([at(side, 0.021), 0.98, pz + dz], 0.05, side > 0 ? '+x' : '-x', RUBBER, 10);
      k.add(new THREE.TorusGeometry(0.055, 0.009, 4, 12).rotateY(Math.PI / 2), SATIN, at(side, 0.021), 0.98, pz + dz);
    }
    for (let i = 0; i < 4; i++) k.box(at(side, 0.022), 1.25, pz - 0.15 + i * 0.1, 0.008, 0.08, 0.025, SATIN);
    // A hose reel over the panel: its satin flange, the coil of hose on it and its hub.
    k.disc([at(side, 0.004), 2.02, pz], 0.21, side > 0 ? '+x' : '-x', SATIN, 16);
    k.add(new THREE.TorusGeometry(0.15, 0.013, 4, 18).rotateY(Math.PI / 2), RUBBER, at(side, 0.018), 2.02, pz);
    k.add(new THREE.TorusGeometry(0.115, 0.012, 4, 16).rotateY(Math.PI / 2), RUBBER, at(side, 0.016), 2.02, pz);
    k.disc([at(side, 0.01), 2.02, pz], 0.05, side > 0 ? '+x' : '-x', RUBBER, 8);
    // Roller-shutter lockers: over the rear arch and behind it.
    const lockers: Array<[number, number, number]> = [
      [rearArch0 + 0.05, rearArch1 - 0.05, 2 * p.wheelR + archGap + 0.08],
      [-L / 2 + 0.12, rearArch0 - 0.08, low],
    ];
    for (const [z0, z1, y0] of lockers) {
      const zc = (z0 + z1) / 2;
      const w = z1 - z0;
      k.box(at(side, 0.006), (y0 + top) / 2, zc, 0.012, top - y0, w, SATIN);
      for (const z of [z0, z1]) k.box(at(side, 0.008), (y0 + top) / 2, z, 0.016, top - y0 + 0.05, 0.035);
      for (const y of [y0, top]) k.box(at(side, 0.008), y, zc, 0.016, 0.035, w + 0.03);
      for (let y = y0 + 0.08; y < top - 0.04; y += 0.07) k.strip(side, at(side, 0.0125), y, zc, 0.008, w - 0.05);
      k.box(at(side, 0.016), y0 + 0.07, zc, 0.012, 0.035, w * 0.7, SATIN);
      k.box(at(side, 0.022), y0 + 0.12, zc, 0.012, 0.08, 0.035, SATIN);
    }
    // The satin rail along the top of the equipment body.
    k.box(at(side, 0.01), top + 0.04, (bodyFront - L / 2) / 2, 0.02, 0.025, bodyFront + L / 2 - 0.2, SATIN);
  }
  // The ladder on the roof, on three brackets.
  const roof = 0.8 * H;
  const lz0 = bodyFront - 0.25;
  const lz1 = -L / 2 + 0.15;
  for (const x of [-0.42, 0.42]) {
    k.box(x, roof + 0.13, (lz0 + lz1) / 2, 0.035, 0.05, lz0 - lz1, SATIN);
    for (const z of [lz0 - 0.15, (lz0 + lz1) / 2, lz1 + 0.15]) k.box(x, roof + 0.06, z, 0.05, 0.1, 0.06);
  }
  for (let z = lz1 + 0.15; z < lz0; z += 0.3) k.line([-0.42, roof + 0.13, z], [0.42, roof + 0.13, z], 0.014, SATIN);
  // The back: a ladder up it beside the middle and a step across its foot.
  const back = -L / 2 - 0.004;
  const ly = p.lightY * H;
  for (const x of [0.12, 0.5]) k.box(x, (H * 0.3 + top + 0.1) / 2, back - 0.012, 0.03, top + 0.1 - H * 0.3, 0.024, SATIN);
  for (let y = H * 0.36; y < top + 0.05; y += 0.26) k.box(0.31, y, back - 0.016, 0.38, 0.022, 0.02, SATIN);
  k.box(0, ly - 0.3, back - 0.012, s.width * 0.86, 0.05, 0.03, SATIN);
  // The nose: a broad chrome grille and bumper.
  k.box(0, ly + 0.28, L / 2 + 0.005, s.width * 0.56, 0.42, 0.024, SATIN);
  for (let i = 0; i < 6; i++) k.box(0, ly + 0.11 + i * 0.07, L / 2 + 0.022, s.width * 0.54, 0.018, 0.012);
  k.box(0, ly - 0.22, L / 2 + 0.012, s.width * 0.98, 0.16, 0.05, SATIN);
}

/**
 * The ambulance's box body: a seam where it meets the cab, satin corner trims and roof edges, a rub rail, the outlines
 * of its compartment doors, the seals and dark backing of its back-door windows, and a ribbed step over its bumper.
 */
function ambulanceKit(k: Kit, p: ServiceProfile): void {
  const s = VEHICLE_SPECS.ambulance;
  const L = s.length;
  const H = s.height;
  const hw = s.width / 2;
  const waist = p.cabin[0]![1];
  const roof = 0.97 * H;
  const front = p.body[6]![0] - 0.03;
  const rear = -L / 2 + 0.08;
  for (const side of [-1, 1]) {
    const x = side * (hw + 0.006);
    // The seam between the cab and the box, up the box's front edge.
    k.strip(side, side * (hw + 0.004), (waist + 2.18) / 2, front, 2.18 - waist, 0.03);
    // Satin corner trims up the box's corners and along its roof edge; the rub rail.
    for (const z of [front - 0.04, rear]) k.box(x, (0.95 + roof) / 2, z, 0.014, roof - 0.95, 0.045, SATIN);
    k.box(x, roof - 0.02, (front + rear) / 2, 0.014, 0.04, front - rear, SATIN);
    k.box(x, 0.98, (front - 0.1 + rear) / 2, 0.014, 0.035, front - 0.1 - rear, SATIN);
    // Compartment doors: their seams and handles (the kerb side's own door is the base fittings').
    const doors: Array<[number, number]> = side > 0 ? [[-0.75, -1.3], [-1.95, -2.45]] : [[-1.85, -2.4]];
    for (const [z0, z1] of doors) {
      for (const z of [z0, z1]) k.strip(side, side * (hw + 0.004), 1.6, z, 1.1, 0.012);
      for (const y of [1.05, 2.15]) k.strip(side, side * (hw + 0.004), y, (z0 + z1) / 2, 0.012, z0 - z1);
      k.box(side * (hw + 0.012), 1.6, z1 + 0.12, 0.02, 0.025, 0.14, SATIN);
    }
  }
  // The back-door windows: a dark backing behind each pane and a rubber seal round it.
  const back = -L / 2 - 0.004;
  for (const side of [-1, 1]) {
    const x0 = 0.12;
    const x1 = hw - 0.22;
    const xc = side * (x0 + x1) / 2;
    k.flat([xc, 1.55, back - 0.004], [xc, 2.1, back - 0.004], x1 - x0, [0, 0, -1]);
    for (const y of [1.55, 2.1]) k.flat([side * (x0 - 0.02), y, back - 0.016], [side * (x1 + 0.02), y, back - 0.016], 0.035, [0, 0, -1]);
    for (const x of [x0, x1]) k.flat([side * x, 1.53, back - 0.016], [side * x, 2.12, back - 0.016], 0.035, [0, 0, -1]);
  }
  // A ribbed satin step over the bumper (within 4 cm of the back).
  const sill = p.body[0]![1] + 0.035;
  const bumperY = Math.max(sill + 0.06, p.lightY * H - 0.19);
  k.box(0, bumperY + 0.065, back - 0.016, s.width * 0.7, 0.025, 0.032, SATIN);
  for (let x = -0.6; x <= 0.61; x += 0.2) k.box(x, bumperY + 0.08, back - 0.016, 0.12, 0.008, 0.03);
}

/**
 * The riot van: steel grilles over its windscreen and back-door windows, frames round its cab windows (its crew fire from
 * them) and satin ones round its gun ports, a ram bumper on its nose, the frame, hinges and handle of its roof hatch, and
 * dark steps behind its front wheels.
 */
function riotKit(k: Kit, p: ServiceProfile): void {
  const s = VEHICLE_SPECS.swat;
  const L = s.length;
  const hw = s.width / 2;
  const w = p.panes[0];
  if (w && p.paneOut !== undefined) {
    // The windscreen's grille: bars up the glass, 3 cm off it, in a frame, hinged at the top.
    const dz = w.b[0] - w.a[0];
    const dy = w.b[1] - w.a[1];
    const len = Math.hypot(dz, dy);
    const off = p.paneOut + 0.03;
    const pt = (x: number, t: number): V3 => [x, w.a[1] + dy * t - (dz / len) * off, w.a[0] + dz * t + (dy / len) * off];
    const n: V3 = [0, -dz / len, dy / len];
    for (let x = w.x0 + 0.06; x < w.x1 - 0.02; x += 0.12) k.flat(pt(x, 0.03), pt(x, 0.97), 0.018, n);
    for (const t of [0.03, 0.5, 0.97]) k.flat(pt(w.x0 - 0.01, t), pt(w.x1 + 0.01, t), 0.03, n);
    for (const x of [w.x0, w.x1]) k.flat(pt(x, 0.03), pt(x, 0.97), 0.03, n);
    for (const x of [w.x0 + 0.25, w.x1 - 0.25]) k.line(pt(x, 0.97), pt(x, 1.06), 0.02, SATIN, 6);
  }
  // The back doors' windows: grilles over them, 2 cm off the glass.
  const back = -L / 2 - 0.03;
  for (const pane of p.panes.slice(1)) {
    const y0 = Math.min(pane.a[1], pane.b[1]);
    const y1 = Math.max(pane.a[1], pane.b[1]);
    const n: V3 = [0, 0, -1];
    for (let x = pane.x0 + 0.05; x < pane.x1 - 0.02; x += 0.07) k.flat([x, y0 + 0.01, back], [x, y1 - 0.01, back], 0.014, n);
    for (const y of [y0, (y0 + y1) / 2, y1]) k.flat([pane.x0 - 0.01, y, back], [pane.x1 + 0.01, y, back], 0.025, n);
  }
  const [cf, ct, , cr] = p.cabin as [Pt, Pt, Pt, Pt];
  const yTop = ct[1];
  const yLow = cf[1];
  for (const side of [-1, 1]) {
    const x = side * (hw + 0.026);
    // The cab window's frame (no grille: the crew fire from it, sim/pose.ts).
    const n: V3 = [side, 0, 0];
    k.flat([x, yLow + 0.01, cr[0]], [x, yLow + 0.01, cf[0]], 0.03, n);
    k.flat([x, yTop - 0.01, cr[0]], [x, yTop - 0.01, ct[0]], 0.03, n);
    k.flat([x, yLow, cr[0]], [x, yTop, cr[0]], 0.03, n);
    // The gun port's satin frame and the rail its armoured shutter slides back along.
    const z0 = GUN_PORT.z0 * (L - 0.14);
    const z1 = GUN_PORT.z1 * (L - 0.14);
    const y0 = GUN_PORT.y0 * s.height;
    const y1 = GUN_PORT.y1 * s.height;
    // (Clear of the opening by 4 cm: shots leave through it on a slope too.)
    for (const y of [y0 - 0.06, y1 + 0.06]) k.strip(side, side * (hw + 0.024), y, (z0 + z1) / 2, 0.04, z1 - z0 + 0.16, SATIN);
    for (const z of [z0 - 0.06, z1 + 0.06]) k.strip(side, side * (hw + 0.024), (y0 + y1) / 2, z, y1 - y0 + 0.08, 0.04, SATIN);
    k.box(side * (hw + 0.018), y1 + 0.12, (z0 + z1) / 2 - 0.3, 0.02, 0.03, z1 - z0 + 0.7);
    // A dark step behind the front wheel's arch, up to the cab, with a satin nosing.
    const s0 = p.wheelFront * L - p.wheelR - 0.68;
    const s1 = p.wheelFront * L - p.wheelR - 0.14;
    k.box(side * (hw + 0.006), 0.5, (s0 + s1) / 2, 0.05, 0.06, s1 - s0);
    k.flat([side * (hw + 0.03), 0.533, s0], [side * (hw + 0.03), 0.533, s1], 0.012, [side, 0, 0], SATIN);
  }
  // The ram bumper: a heavy beam across the nose, two uprights and a bar between them over the grille.
  const nose = L / 2 + 0.02;
  k.box(0, 0.56, nose, 2.0, 0.24, 0.03);
  for (const x of [-0.52, 0.52]) k.box(x, 0.8, nose, 0.09, 0.7, 0.03);
  k.box(0, 1.12, nose, 1.13, 0.06, 0.03);
  // The roof hatch: its frame round the painted lid, hinges along its front and a handle.
  const roof = topAt(p.body, -0.6) + 0.07;
  for (const z of [-1.02, -0.23]) k.flat([-0.45, roof + 0.016, z], [0.45, roof + 0.016, z], 0.04, [0, 1, 0]);
  for (const x of [-0.44, 0.44]) k.flat([x, roof + 0.016, -1.04], [x, roof + 0.016, -0.21], 0.04, [0, 1, 0]);
  for (const x of [-0.25, 0.25]) k.box(x, roof + 0.04, -0.27, 0.1, 0.025, 0.05, SATIN);
  k.line([-0.12, roof + 0.05, -0.85], [0.12, roof + 0.05, -0.85], 0.012, SATIN, 4);
}

/**
 * The tractor: a satin frame and dark bars on its grille, a stack of weights on its nose, louvres down the bonnet's
 * sides, a heat shield and rain cap on the exhaust stack, its cab's door post, handle and grab rail, and the three-point
 * linkage and power take-off on its back.
 */
function tractorKit(k: Kit, p: ServiceProfile): void {
  const s = VEHICLE_SPECS.tractor;
  const L = s.length;
  const H = s.height;
  const bw = (p.bodyW ?? s.width) / 2;
  const end = L / 2 + 0.004;
  const sill = p.body[0]![1];
  const g0 = sill + 0.2;
  const g1 = p.lightY * H - 0.12;
  const gw = bw * 2 * 0.72;
  // The grille's frame and its dark upright bars.
  for (const y of [g0, g1]) k.box(0, y, end + 0.008, gw + 0.04, 0.035, 0.03, SATIN);
  for (const x of [-gw / 2, gw / 2]) k.box(x, (g0 + g1) / 2, end + 0.008, 0.035, g1 - g0, 0.03, SATIN);
  for (let x = -gw / 2 + 0.06; x < gw / 2 - 0.03; x += 0.06) k.flat([x, g0 + 0.015, end + 0.004], [x, g1 - 0.015, end + 0.004], 0.014, [0, 0, 1]);
  // Weights on the nose under the grille, and their lifting bar.
  for (let x = -0.33; x <= 0.34; x += 0.11) k.box(x, sill + 0.24, end + 0.012, 0.1, 0.2, 0.026);
  k.line([-0.34, sill + 0.37, end + 0.012], [0.34, sill + 0.37, end + 0.012], 0.016, SATIN);
  // Louvres down the bonnet's sides.
  for (const side of [-1, 1]) for (let y = 0.95; y < 1.27; y += 0.06) k.strip(side, side * (bw + 0.004), y, 1.45, 0.022, 0.55);
  // The exhaust's satin heat shield and its rain cap.
  const cb = p.cabin[0]!;
  const ft = p.cabin[1]!;
  const ex: V3 = [-bw + 0.12, 0, cb[0] + 0.3];
  k.line([ex[0], 1.75, ex[2]], [ex[0], 2.25, ex[2]], 0.072, SATIN, 8, true);
  k.box(ex[0], ft[1] - 0.06, ex[2] - 0.03, 0.12, 0.012, 0.15, SATIN, 0.45, 0, 0);
  // The cab: its door's handle and a grab rail up its front post (on the left, over the step).
  const rb = p.cabin[3]!;
  const zm = (cb[0] + rb[0]) / 2 - 0.1;
  k.box(bw + 0.03, cb[1] + 0.5, zm + 0.12, 0.02, 0.025, 0.12, SATIN);
  k.line([bw + 0.07, cb[1] + 0.05, cb[0] - 0.08], [bw + 0.07, cb[1] + 0.85, cb[0] - 0.12], 0.016, SATIN, 4, true);
  // The three-point linkage (two lower arms, the top link) and the power take-off's shaft under its guard.
  const back = -L / 2;
  for (const side of [-1, 1]) k.line([side * 0.3, 0.78, back + 0.55], [side * 0.38, 0.52, back + 0.035], 0.035, RUBBER, 4);
  k.line([0, 1.28, back + 0.35], [0, 1.02, back + 0.03], 0.03, RUBBER, 4);
  k.line([0, 0.66, back + 0.3], [0, 0.66, back + 0.0], 0.035, SATIN, 6);
}

// ---------------------------------------------------------------------------------------------------------------------
// Roof gear and livery drawn through the part batches (VehicleView keeps them as box or shaped parts)

/**
 * What a gear piece is drawn as (VehicleView gives each its material): the light bars' dark housing; the cruisers' and
 * riot van's red and blue lenses (lit as the sim's siren pattern drives); the fire engine's and ambulance's red and
 * white lenses, flashing in two phases while powered; an unlit clear lens; the bus's saloon lights and its lit
 * destination signs; and the livery colours.
 */
export type GearRole = 'housing' | 'sirenRed' | 'sirenBlue' | 'flashRedA' | 'flashRedB' | 'flashWhite' | 'clear' | 'cabinLight' | 'sign' | 'stripeRed' | 'stripeBlue' | 'stripeWhite' | 'chevronRed' | 'chevronLime' | 'emblemBlue' | 'emblemWhite';

export interface GearPiece {
  /** A box of `size`, the lamp lens shape (LAMP_LENS) scaled by `size`, or a shape of its own (at scale 1). */
  readonly shape: 'box' | 'lens' | THREE.BufferGeometry;
  readonly size: V3;
  readonly at: V3;
  /** Euler angles (rad, XYZ). */
  readonly turn?: V3;
  readonly role: GearRole;
}

/**
 * A low, wide light bar standing on a roof at height `y`, `z` along the car: a dark housing the bar's whole width and
 * a row of lenses along it, one per role in `lenses` from right (-x) to left.
 */
function lightBar(out: GearPiece[], width: number, y: number, z: number, lenses: readonly GearRole[]): void {
  out.push({ shape: 'lens', size: [width, 0.05, 0.3], at: [0, y + 0.025, z], role: 'housing' });
  const span = width - 0.05;
  const mw = span / lenses.length;
  lenses.forEach((role, i) => out.push({ shape: 'lens', size: [mw - 0.01, 0.068, 0.255], at: [-span / 2 + mw * (i + 0.5), y + 0.082, z], role }));
}

/** A row of thin boxes from z0 to z1 at height y0..y1 standing `out` m off the flank at x (signed), split into lengths of about `piece` m so each follows the dents under it. */
function band(out: GearPiece[], x: number, y0: number, y1: number, z0: number, z1: number, role: GearRole, piece = 0.55): void {
  const n = Math.max(1, Math.round(Math.abs(z1 - z0) / piece));
  for (let i = 0; i < n; i++) {
    const za = z0 + ((z1 - z0) * i) / n;
    const zb = z0 + ((z1 - z0) * (i + 1)) / n;
    out.push({ shape: 'box', size: [0.008, y1 - y0, Math.abs(zb - za) + 0.002], at: [x, (y0 + y1) / 2, (za + zb) / 2], role });
  }
}

/** Keeps the part of the convex polygon `poly` where a x + b y >= c (Sutherland-Hodgman, one plane). */
function clip(poly: readonly Pt[], a: number, b: number, c: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    const fp = a * p[0] + b * p[1] - c;
    const fq = a * q[0] + b * q[1] - c;
    if (fp >= 0) out.push(p);
    if (fp >= 0 !== fq >= 0) {
      const t = fp / (fp - fq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

/** Triangles of convex polygons in the x-y plane (fans), facing +z or (`back`) -z, as one geometry. */
function flatShapes(polys: ReadonlyArray<readonly Pt[]>, back: boolean): THREE.BufferGeometry {
  const pos: number[] = [];
  for (const poly of polys) {
    for (let i = 1; i < poly.length - 1; i++) {
      const tri = [poly[0]!, poly[i]!, poly[i + 1]!];
      if (back) tri.reverse();
      for (const [x, y] of tri) pos.push(x, y, 0);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const n = new Float32Array(pos.length);
  for (let i = 0; i < n.length; i += 3) n[i + 2] = back ? -1 : 1;
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/**
 * The fire engine's rear chevrons, red and lime stripes rising to a point over its ladder, on two panels either side of
 * it (centred on the origin: the part stands at their middle). Built once: [red, lime].
 */
let chevronShapes: [THREE.BufferGeometry, THREE.BufferGeometry] | null = null;
const CHEVRON = { y0: -0.36, y1: 0.36, apex: 0.31, stripe: 0.15, panels: [[-1.08, 0.04], [0.58, 1.08]] as const };
function chevrons(): [THREE.BufferGeometry, THREE.BufferGeometry] {
  if (chevronShapes) return chevronShapes;
  const sets: [Pt[][], Pt[][]] = [[], []];
  for (const [xa, xb] of CHEVRON.panels) {
    const s = xa >= CHEVRON.apex ? 1 : -1;
    const rect: Pt[] = [[xa, CHEVRON.y0], [xb, CHEVRON.y0], [xb, CHEVRON.y1], [xa, CHEVRON.y1]];
    // u = y + |x - apex|: stripes of constant u slope down away from the apex.
    for (let k = -12; k < 20; k++) {
      const u0 = k * CHEVRON.stripe;
      const u1 = u0 + CHEVRON.stripe;
      const poly = clip(clip(rect, s, 1, u0 + s * CHEVRON.apex), -s, -1, -u1 - s * CHEVRON.apex);
      if (poly.length >= 3) sets[((k % 2) + 2) % 2 as 0 | 1].push(poly);
    }
  }
  // Facing back (-z), drawn as seen from behind.
  chevronShapes = [flatShapes(sets[0], true), flatShapes(sets[1], true)];
  return chevronShapes;
}

/**
 * The ambulance service's emblem (an invented mark, no real medical or national symbol): a white heart on a blue
 * hexagon, facing +x, centred on the origin. Built once: [hexagon, heart].
 */
let emblemShapes: [THREE.BufferGeometry, THREE.BufferGeometry] | null = null;
function emblem(): [THREE.BufferGeometry, THREE.BufferGeometry] {
  if (emblemShapes) return emblemShapes;
  const hex = new THREE.Shape();
  for (let k = 0; k <= 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    if (k === 0) hex.moveTo(Math.sin(a) * 0.3, Math.cos(a) * 0.3);
    else hex.lineTo(Math.sin(a) * 0.3, Math.cos(a) * 0.3);
  }
  const heart = new THREE.Shape();
  heart.moveTo(0, -0.15);
  heart.bezierCurveTo(-0.06, -0.09, -0.17, -0.02, -0.16, 0.06);
  heart.bezierCurveTo(-0.15, 0.15, -0.04, 0.16, 0, 0.08);
  heart.bezierCurveTo(0.04, 0.16, 0.15, 0.15, 0.16, 0.06);
  heart.bezierCurveTo(0.17, -0.02, 0.06, -0.09, 0, -0.15);
  const make = (shape: THREE.Shape, out: number): THREE.BufferGeometry => {
    const g = new THREE.ShapeGeometry(shape, 8).toNonIndexed();
    g.deleteAttribute('uv');
    // Turned to face +x (the shape's x along -z, as seen from the left), and stood off by `out`.
    g.rotateY(Math.PI / 2).translate(out, 0, 0);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  };
  emblemShapes = [make(hex, 0), make(heart, 0.004)];
  return emblemShapes;
}

/** The bus routes' destination signs: number and destination, amber on black (invented routes). */
export const BUS_ROUTES: readonly (readonly [string, string])[] = [['12', 'HARBOUR LOOP'], ['27', 'AZUR CENTRAL'], ['5', 'BEACH VIA MARKET']];
/** The streetcar's, after the buses' (it has one line, and goes round it). */
const STREETCAR_ROUTE: readonly [string, string] = ['8', 'CITY HALL LOOP'];
export const STREETCAR_SIGN = BUS_ROUTES.length;
// Outside the pool of random Saint-Azur destination boards.
export const CEDAR_SIGN = STREETCAR_SIGN + 1;

/** The route a bus shows, from its id (the same every run). */
export function routeOf(id: number): number {
  return (Math.imul(id, 0x2c1b3c6d) >>> 24) % BUS_ROUTES.length;
}

/** A destination sign's texture: the route's number in a box and its destination, as an amber dot-matrix shows them. */
export function routeTexture(route: number): THREE.Texture {
  const [num, name] = route === CEDAR_SIGN ? ['99', 'CEDAR LOOP'] as const : BUS_ROUTES[route] ?? STREETCAR_ROUTE;
  const [c, ctx] = canvas(512, 56);
  ctx.fillStyle = '#080706';
  ctx.fillRect(0, 0, 512, 56);
  ctx.fillStyle = '#ffb21a';
  ctx.strokeStyle = '#ffb21a';
  ctx.lineWidth = 3;
  ctx.strokeRect(6, 6, 76, 44);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.font = '700 38px Rajdhani, Anton, sans-serif';
  ctx.fillText(num, 44, 30);
  if (route === CEDAR_SIGN) {
    ctx.font = 'bold 44px sans-serif';
    ctx.letterSpacing = '3px';
  }
  ctx.fillText(name, 296, 30);
  return toTexture(c, true, false);
}

/**
 * A detailed kind's gear (drawn on High near, in place of the spec's gear boxes there): `prof` its drawn profile, `roof`
 * the top of the roof its light bar stands on.
 */
export function gearPieces(kind: VehicleKind, prof: ServiceProfile, roof: number): GearPiece[] {
  const s = VEHICLE_SPECS[kind];
  const L = s.length;
  const H = s.height;
  const hw = s.width / 2;
  const out: GearPiece[] = [];
  if (kind === 'police') lightBar(out, s.width * 0.78, roof, -0.1 * L, ['sirenBlue', 'sirenBlue', 'sirenBlue', 'clear', 'sirenRed', 'sirenRed', 'sirenRed']);
  if (kind === 'swat') lightBar(out, s.width * 0.78, roof, 0.3 * L, ['sirenBlue', 'sirenBlue', 'sirenBlue', 'clear', 'sirenRed', 'sirenRed', 'sirenRed']);
  if (kind === 'firetruck') {
    lightBar(out, 1.7, roof, 0.95, ['flashRedA', 'flashWhite', 'flashRedB', 'flashRedA', 'flashWhite', 'flashRedB']);
    // Beacons on the back's top corners, and the chevrons below them.
    for (const side of [-1, 1]) out.push({ shape: 'lens', size: [0.14, 0.12, 0.1], at: [side * (hw - 0.14), 0.8 * H + 0.07, -L / 2 + 0.12], role: side > 0 ? 'flashRedA' : 'flashRedB' });
    const [red, lime] = chevrons();
    out.push({ shape: red, size: [1, 1, 1], at: [0, 1.82, -L / 2 - 0.012], role: 'chevronRed' }, { shape: lime, size: [1, 1, 1], at: [0, 1.82, -L / 2 - 0.012], role: 'chevronLime' });
    // A white stripe along the cab's doors.
    for (const side of [-1, 1]) band(out, side * (hw + 0.006), 1.04, 1.14, -1.2, 1.5, 'stripeWhite');
  }
  if (kind === 'ambulance') {
    // Warning lenses across the box's front over the cab (AMBULANCE_BOX), turned with its face and standing on it.
    const foot = prof.body[7]!;
    const head = prof.body[8]!;
    const dz = head[0] - foot[0];
    const dy = head[1] - foot[1];
    const len = Math.hypot(dz, dy);
    const off = 0.07 + 0.022;
    const zf = (foot[0] + head[0]) / 2 + (dy / len) * off;
    const yf = (foot[1] + head[1]) / 2 - (dz / len) * off;
    const roles: GearRole[] = ['flashRedA', 'flashWhite', 'flashRedB', 'flashRedA', 'flashWhite', 'flashRedB'];
    roles.forEach((role, i) => out.push({ shape: 'lens', size: [0.24, 0.1, 0.045], at: [-0.75 + i * 0.3, yf, zf], turn: [Math.atan2(dz, dy), 0, 0], role }));
    // Beacons at the box's upper corners: on its flanks, front and rear, and on its back.
    for (const side of [-1, 1]) {
      for (const [z, role] of [[foot[0] - 0.1, 'flashRedA'], [-L / 2 + 0.22, 'flashRedB']] as const) out.push({ shape: 'lens', size: [0.2, 0.11, 0.05], at: [side * (hw + 0.012), 0.97 * H - 0.12, z], turn: [0, side * Math.PI / 2, 0], role });
      out.push({ shape: 'lens', size: [0.2, 0.11, 0.05], at: [side * (hw - 0.2), 0.97 * H - 0.12, -L / 2 - 0.012], turn: [0, Math.PI, 0], role: side > 0 ? 'flashRedA' : 'flashRedB' });
      // White scene lights high on the flanks, unlit.
      out.push({ shape: 'lens', size: [0.18, 0.08, 0.04], at: [side * (hw + 0.012), 0.97 * H - 0.12, -1.6], turn: [0, side * Math.PI / 2, 0], role: 'clear' });
      // A red band along the flanks under a blue line, and the emblem on the box.
      band(out, side * (hw + 0.006), 0.96, 1.12, -L / 2 + 0.1, 1.32, 'stripeRed');
      band(out, side * (hw + 0.006), 1.125, 1.155, -L / 2 + 0.1, 1.32, 'stripeBlue');
      const [hex, heart] = emblem();
      out.push({ shape: hex, size: [1, 1, 1], at: [side * (hw + 0.012), 1.72, -1.62], turn: [0, side > 0 ? 0 : Math.PI, 0], role: 'emblemBlue' });
      out.push({ shape: heart, size: [1, 1, 1], at: [side * (hw + 0.012), 1.72, -1.62], turn: [0, side > 0 ? 0 : Math.PI, 0], role: 'emblemWhite' });
    }
    // The band across the back doors.
    for (const [x0, x1] of [[-hw + 0.1, -0.02], [0.02, hw - 0.1]] as const) {
      for (const [y0, y1, role] of [[0.96, 1.12, 'stripeRed'], [1.125, 1.155, 'stripeBlue']] as const) out.push({ shape: 'box', size: [x1 - x0, y1 - y0, 0.008], at: [(x0 + x1) / 2, (y0 + y1) / 2, -L / 2 - 0.01], role });
    }
  }
  if (kind === 'bus') {
    // The destination sign over the windscreen (just outside its glass, so the tint does not dim it), one on the kerb
    // side behind the front door and one at the top of the rear window.
    const w = prof.panes[1]!;
    const dz = w.b[0] - w.a[0];
    const dy = w.b[1] - w.a[1];
    const len = Math.hypot(dz, dy);
    const off = (prof.paneOut ?? 0.085) + 0.006;
    out.push({ shape: 'box', size: [w.x1 - w.x0 - 0.06, len * 0.94, 0.004], at: [0, (w.a[1] + w.b[1]) / 2 - (dz / len) * off, (w.a[0] + w.b[0]) / 2 + (dy / len) * off], turn: [Math.atan2(dz, dy), 0, 0], role: 'sign' });
    out.push({ shape: 'box', size: [1.2, 0.125, 0.004], at: [-(hw + 0.022), prof.cabin[1]![1] - 0.14, 3.3], turn: [0, -Math.PI / 2, 0], role: 'sign' });
    const r = prof.panes[2]!;
    out.push({ shape: 'box', size: [0.9, 0.094, 0.004], at: [0, Math.max(r.a[1], r.b[1]) - 0.08, -L / 2 - 0.022], turn: [0, Math.PI, 0], role: 'sign' });
    // The saloon's ceiling lights, lit after dark while it runs.
    for (const side of [-1, 1]) out.push({ shape: 'box', size: [0.07, 0.012, prof.cabin[0]![0] - prof.cabin[2]![0] - 0.4], at: [side * (hw - 0.42), prof.cabin[1]![1] - 0.025, 0], role: 'cabinLight' });
  }
  return out;
}

/**
 * The gear of an authored working vehicle (carBodies; its stripes, lockers, ladder and doors are in the model), where that
 * body's faces are (scripts/assets/cars/service.py). Null for a kind that keeps gearPieces'.
 */
export function ownGear(kind: VehicleKind): GearPiece[] | null {
  const s = VEHICLE_SPECS[kind];
  const L = s.length;
  const hw = s.width / 2;
  const out: GearPiece[] = [];
  const row: GearRole[] = ['flashRedA', 'flashWhite', 'flashRedB', 'flashRedA', 'flashWhite', 'flashRedB'];
  if (kind === 'swat') {
    lightBar(out, 1.6, SWAT_BAR.y, SWAT_BAR.z, ['sirenBlue', 'sirenBlue', 'sirenBlue', 'clear', 'sirenRed', 'sirenRed', 'sirenRed']);
    return out;
  }
  if (kind === 'firetruck') {
    lightBar(out, 1.9, 2.565, 3.53, row);
    for (const side of [-1, 1]) out.push({ shape: 'lens', size: [0.14, 0.12, 0.1], at: [side * (hw - 0.14), 2.39, -L / 2 + 0.14], role: side > 0 ? 'flashRedA' : 'flashRedB' });
    return out;
  }
  if (kind === 'ambulance') {
    // Warning lenses across the box's front over the cab, beacons at its upper corners, scene lights and the emblem.
    row.forEach((role, i) => out.push({ shape: 'lens', size: [0.24, 0.1, 0.045], at: [-0.75 + i * 0.3, 2.31, 0.03], role }));
    for (const side of [-1, 1]) {
      const turn: V3 = [0, side * Math.PI / 2, 0];
      for (const [z, role] of [[-0.18, 'flashRedA'], [-L / 2 + 0.2, 'flashRedB']] as const) out.push({ shape: 'lens', size: [0.2, 0.09, 0.05], at: [side * hw, 2.28, z], turn, role });
      out.push({ shape: 'lens', size: [0.18, 0.08, 0.04], at: [side * hw, 2.28, -1.35], turn, role: 'clear' });
      out.push({ shape: 'lens', size: [0.2, 0.09, 0.05], at: [side * (hw - 0.2), 2.29, -L / 2 - 0.008], turn: [0, Math.PI, 0], role: side > 0 ? 'flashRedA' : 'flashRedB' });
      const [hex, heart] = emblem();
      for (const [shape, role] of [[hex, 'emblemBlue'], [heart, 'emblemWhite']] as const) out.push({ shape, size: [1, 1, 1], at: [side * (hw + 0.003), 1.72, -1.35], turn: [0, side > 0 ? 0 : Math.PI, 0], role });
    }
    return out;
  }
  if (kind === 'bus') {
    out.push({ shape: 'box', size: [1.7, 0.2, 0.004], at: [0, 2.62, 5.715], turn: [-0.054, 0, 0], role: 'sign' });
    out.push({ shape: 'box', size: [1.2, 0.13, 0.004], at: [-(hw - 0.03), 2.36, 3.45], turn: [0, -Math.PI / 2, 0], role: 'sign' });
    out.push({ shape: 'box', size: [1.0, 0.11, 0.004], at: [0, 2.42, -5.722], turn: [0, Math.PI, 0], role: 'sign' });
    for (const side of [-1, 1]) out.push({ shape: 'box', size: [0.09, 0.012, 9.6], at: [side * 0.8, 2.8, 0], role: 'cabinLight' });
    return out;
  }
  if (kind === 'streetcar' || kind === 'streetcarrear') {
    // The number and destination behind the glass at the top of its end, and in the window by the door.
    const way = kind === 'streetcar' ? 1 : -1;
    out.push({ shape: 'box', size: [1.76, 0.193, 0.0003], at: [0, 2.68, way * 2.93], turn: way > 0 ? [-0.2, 0, 0] : [0.2, Math.PI, 0], role: 'sign' });
    out.push({ shape: 'box', size: [1.1, 0.12, 0.0003], at: [-(hw - 0.09), 2.4, way * -0.56], turn: [0, -Math.PI / 2, 0], role: 'sign' });
    for (const side of [-1, 1]) out.push({ shape: 'box', size: [0.1, 0.012, 5.4], at: [side * 0.62, 2.712, way * -0.95], role: 'cabinLight' });
    return out;
  }
  if (kind === 'streetcarmid') {
    for (const side of [-1, 1]) out.push({ shape: 'box', size: [0.1, 0.012, 4.7], at: [side * 0.62, 2.712, 0], role: 'cabinLight' });
    return out;
  }
  return null;
}

/** Where the authored riot van's light bar stands on its roof. */
export const SWAT_BAR = { y: 2.47, z: 1.24 } as const;

/** Kinds whose roof gear (light bars) is redrawn on High near even where their body is not (the cruiser's). */
export function hasGearDetail(kind: VehicleKind): boolean {
  return kind === 'police' || kind.startsWith('streetcar') || DETAIL_KINDS.has(kind);
}

/**
 * Whether a spec gear box (sim/specs.ts gear) gives way to the detailed gear on High near: all of the ambulance's (its
 * stripe and lamps) and the fire engine's but its water cannon (its ladder, light bar and stripe).
 */
export function gearReplaced(kind: VehicleKind, gear: { readonly at: V3; readonly emissive?: number }): boolean {
  return kind === 'ambulance' || (kind === 'firetruck' && (gear.emissive !== undefined || gear.at[1] < 2.5));
}
