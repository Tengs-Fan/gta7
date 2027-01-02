// The boats one finds at the larger moorings (scripts/assets/boats: cruiser, sloop, lobster, jetski, rowboat, policeboat):
// where their seats, helms, lamps and waterlines are on the built bodies, a plain stand-in body for when those are not
// loaded, which is also what throws their shadow, and the parts that move: the sailing boat's boom and sails and the
// rowing boat's oars, drawn by BoatView.

import * as THREE from 'three';
import { VEHICLE_SPECS, type VehicleKind } from '../sim/specs';
import type { BoatModel } from './boatModels';
import type { HullSpec } from './hullGeometry';
import type { RiderSeatLayout } from './riders';
import { assemble, assemblePainted, assembleShape, block, rod, V, type PartList } from './shapeKit';

const P = (x: number, y: number, z: number) => ({ x, y, z });
const SIDE = Math.PI / 2;

type Box = readonly [w: number, h: number, l: number, x: number, y: number, z: number];

interface Built {
  /** Half the hull's breadth on the water, stern to stem (build.py prints them). */
  line: ReadonlyArray<readonly [z: number, x: number]>;
  /** The gunwale's half breadth and height where one climbs over it, and how far along; the sole's height. */
  board: { x: number; y: number; z: number };
  floor: number;
  /** What stands on the hull, for the shadow and the stand-in. */
  boxes: readonly Box[];
  sheer: readonly [aft: number, bow: number];
  seats: RiderSeatLayout[];
  /** Where the driver holds on. */
  helm: readonly [left: readonly [number, number, number], right: readonly [number, number, number]];
  seatTop: number;
  bow: readonly [number, number, number];
  stern: readonly [number, number, number];
  headLamp: boolean;
  beacons?: ReadonlyArray<readonly [number, number, number]>;
  /** A white light over the deck or at the masthead, lit at night at her mooring too. */
  deck?: readonly [number, number, number];
  /** How much of a speedboat's lift at the bow she has, and which way she leans in a turn and how much (a jet ski into it). */
  trim: readonly [lift: number, lean: number];
}

/** Somebody sitting with his hips at (x, y, z), his hands in his lap. */
function sitting(x: number, y: number, z: number, floor: number, yaw = 0, recline = 0.12): RiderSeatLayout {
  const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
  const at = (left: number, up: number, ahead: number) => P(x + c * left + s * ahead, up, z - s * left + c * ahead);
  return { hip: P(x, y, z), recline, yaw, hands: [at(0.16, y + 0.1, 0.3), at(-0.16, y + 0.1, 0.3)], feet: [at(0.13, floor, 0.46), at(-0.13, floor, 0.46)] };
}

/** Somebody on his feet at (x, z), his hands on a wheel. */
function standing(x: number, z: number, floor: number, hands: Built['helm']): RiderSeatLayout {
  return { hip: P(x, floor + 0.9, z), recline: -0.06, hands: [P(...hands[0]), P(...hands[1])], feet: [P(x + 0.14, floor, z + 0.03), P(x - 0.13, floor, z - 0.05)] };
}

const BUILT: Partial<Record<VehicleKind, Built>> = {
  cruiser: {
    line: [[-6.00, 1.526], [-5.40, 1.550], [-4.80, 1.571], [-4.20, 1.589], [-3.60, 1.605], [-3.00, 1.617], [-2.40, 1.626], [-1.80, 1.631], [-1.20, 1.624], [-0.60, 1.600], [0.00, 1.555], [0.60, 1.481], [1.20, 1.379], [1.80, 1.249], [2.40, 1.091], [3.00, 0.902], [3.60, 0.553], [4.20, 0.043], [4.80, 0.000], [5.40, 0.000], [6.00, 0.000]],
    board: { x: 1.72, y: 1.16, z: -1.9 },
    floor: 0.5,
    boxes: [[2.9, 0.1, 3.6, 0, 2.63, -1.65], [2.5, 0.75, 3.2, 0, 1.45, 2.0], [3.0, 0.5, 1.6, 0, 0.9, -5.1], [0.12, 1.4, 0.5, 1.45, 1.9, -2.3], [0.12, 1.4, 0.5, -1.45, 1.9, -2.3]],
    sheer: [1.12, 1.52],
    seats: [
      { hip: P(0.72, 1.105, -0.42), recline: 0.04, hands: [P(0.893, 1.42, 0.107), P(0.547, 1.42, 0.107)], feet: [P(0.85, 0.505, 0.08), P(0.6, 0.505, 0.08)] },
      sitting(-0.55, 1.12, -0.52, 0.505),
      sitting(-1.2, 0.96, -2.1, 0.5, SIDE),
      sitting(-1.2, 0.96, -2.95, 0.5, SIDE),
    ],
    helm: [[0.91, 1.42, 0.06], [0.53, 1.42, 0.06]],
    seatTop: 1.06,
    bow: [0, 1.53, 5.82],
    stern: [0, 3.26, -3.05],
    headLamp: true,
    deck: [0, 2.66, -1.93],
    trim: [0.7, 0.8],
  },
  sloop: {
    line: [[-5.10, 0.658], [-4.59, 0.754], [-4.08, 0.908], [-3.57, 1.041], [-3.06, 1.129], [-2.55, 1.177], [-2.04, 1.197], [-1.53, 1.204], [-1.02, 1.198], [-0.51, 1.173], [0.00, 1.124], [0.51, 1.046], [1.02, 0.934], [1.53, 0.784], [2.04, 0.581], [2.55, 0.273], [3.06, 0.000], [3.57, 0.000], [4.08, 0.000], [4.59, 0.000], [5.10, 0.000]],
    board: { x: 1.42, y: 1.1, z: -2.9 },
    floor: 0.42,
    boxes: [[1.8, 0.5, 3.9, 0, 1.3, 0.4], [0.14, 11, 0.2, 0, 7.1, 0.75], [1.5, 0.6, 1.1, 0, 1.8, -1.2]],
    sheer: [1.0, 1.22],
    seats: [
      standing(0, -3.67, 0.42, [[0.265, 1.33, -3.365], [-0.265, 1.33, -3.365]]),
      sitting(0.72, 0.92, -2.2, 0.42, -SIDE),
      sitting(-0.72, 0.92, -2.2, 0.42, SIDE),
      sitting(-0.72, 0.92, -2.9, 0.42, SIDE),
    ],
    helm: [[0.27, 1.34, -3.405], [-0.27, 1.34, -3.405]],
    seatTop: 0.86,
    bow: [0, 1.86, 5.05],
    stern: [0.33, 1.57, -5.1],
    headLamp: false,
    deck: [0, 12.64, 0.74],
    trim: [0, 0.3],
  },
  lobster: {
    line: [[-5.20, 1.377], [-4.68, 1.419], [-4.16, 1.455], [-3.64, 1.485], [-3.12, 1.510], [-2.60, 1.528], [-2.08, 1.541], [-1.56, 1.545], [-1.04, 1.535], [-0.52, 1.506], [0.00, 1.451], [0.52, 1.366], [1.04, 1.256], [1.56, 1.122], [2.08, 0.969], [2.60, 0.794], [3.12, 0.557], [3.64, 0.158], [4.16, 0.000], [4.68, 0.000], [5.20, 0.000]],
    board: { x: 1.66, y: 1.06, z: -2.0 },
    floor: 0.42,
    boxes: [[3.2, 0.14, 4.0, 0, 2.76, 0.2], [0.1, 1.9, 2.5, 1.5, 1.8, 0.7], [0.1, 1.9, 2.5, -1.5, 1.8, 0.7], [2.0, 0.6, 1.9, 0, 1.5, 2.6], [0.6, 1.0, 2.0, -1.15, 1.0, -3.0], [1.8, 0.5, 0.6, 0, 0.8, -4.4]],
    sheer: [0.86, 1.86],
    seats: [
      standing(0.72, 0.93, 0.42, [[0.929, 1.439, 1.297], [0.511, 1.439, 1.297]]),
      sitting(-1.1, 1.04, 0.05, 0.42, SIDE),
      standing(0.1, -0.5, 0.42, [[0.3, 1.25, -0.3], [-0.1, 1.25, -0.3]]),
    ],
    helm: [[0.95, 1.455, 1.255], [0.49, 1.455, 1.255]],
    seatTop: 0.98,
    bow: [0, 2.85, 2.2],
    stern: [0, 4.4, 0.18],
    headLamp: true,
    deck: [0, 2.66, -1.67],
    trim: [0.5, 0.7],
  },
  jetski: {
    line: [[-1.55, 0.497], [-1.40, 0.501], [-1.24, 0.505], [-1.08, 0.508], [-0.93, 0.511], [-0.78, 0.513], [-0.62, 0.514], [-0.47, 0.514], [-0.31, 0.511], [-0.16, 0.503], [0.00, 0.487], [0.16, 0.462], [0.31, 0.427], [0.47, 0.381], [0.62, 0.326], [0.78, 0.250], [0.93, 0.133], [1.08, 0.025], [1.24, 0.000], [1.39, 0.000], [1.55, 0.000]],
    board: { x: 0.52, y: 0.4, z: -0.5 },
    floor: 0.24,
    boxes: [[0.45, 0.4, 2.2, 0, 0.55, -0.2], [0.5, 0.3, 0.5, 0, 0.9, 0.4]],
    sheer: [0.34, 0.52],
    seats: [
      { hip: P(0, 0.73, -0.38), recline: -0.3, hands: [P(0.235, 1.038, 0.267), P(-0.235, 1.038, 0.267)], feet: [P(0.37, 0.24, 0.06), P(-0.37, 0.24, 0.06)] },
      { hip: P(0, 0.81, -0.96), recline: -0.14, hands: [P(0.18, 1.0, -0.5), P(-0.18, 1.0, -0.5)], feet: [P(0.37, 0.24, -0.58), P(-0.37, 0.24, -0.58)] },
    ],
    helm: [[0.25, 1.03, 0.22], [-0.25, 1.03, 0.22]],
    seatTop: 0.69,
    bow: [0, 0.55, 1.5],
    stern: [0, 0.69, -1.48],
    headLamp: true,
    trim: [1.5, -4.5],
  },
  rowboat: {
    line: [[-2.10, 0.394], [-1.89, 0.420], [-1.68, 0.443], [-1.47, 0.463], [-1.26, 0.480], [-1.05, 0.494], [-0.84, 0.504], [-0.63, 0.510], [-0.42, 0.512], [-0.21, 0.507], [0.00, 0.496], [0.21, 0.475], [0.42, 0.442], [0.63, 0.394], [0.84, 0.327], [1.05, 0.232], [1.26, 0.064], [1.47, 0.000], [1.68, 0.000], [1.89, 0.000], [2.10, 0.000]],
    board: { x: 0.72, y: 0.48, z: -0.62 },
    floor: 0.065,
    boxes: [[1.1, 0.05, 0.25, 0, 0.27, -0.1]],
    sheer: [0.44, 0.66],
    seats: [
      // (His hands follow the oars, which BoatView moves.)
      { hip: P(0, 0.34, -0.13), recline: 0.05, yaw: Math.PI, hands: [P(-0.2, 0.72, -0.6), P(0.2, 0.72, -0.6)], feet: [P(-0.14, 0.065, -0.86), P(0.14, 0.065, -0.86)] },
      sitting(0, 0.325, -1.58, 0.065),
      sitting(0, 0.385, 1.05, 0.065, Math.PI),
    ],
    helm: [[0.2, 0.72, -0.6], [-0.2, 0.72, -0.6]],
    seatTop: 0.285,
    bow: [0, 0.68, 2.04],
    stern: [0.3, 0.42, -2.1],
    headLamp: false,
    trim: [0, 0],
  },
  policeboat: {
    line: [[-4.20, 1.085], [-3.78, 1.097], [-3.36, 1.108], [-2.94, 1.118], [-2.52, 1.125], [-2.10, 1.131], [-1.68, 1.135], [-1.26, 1.136], [-0.84, 1.128], [-0.42, 1.107], [0.00, 1.069], [0.42, 1.010], [0.84, 0.931], [1.26, 0.832], [1.68, 0.713], [2.10, 0.485], [2.52, 0.242], [2.94, 0.014], [3.36, 0.000], [3.78, 0.000], [4.20, 0.000]],
    board: { x: 1.27, y: 0.94, z: -1.7 },
    floor: 0.34,
    boxes: [[2.4, 0.14, 2.3, 0, 2.46, 0.05], [0.08, 1.5, 2.1, 1.1, 1.6, 0.35], [0.08, 1.5, 2.1, -1.1, 1.6, 0.35], [0.5, 0.7, 0.6, 0.42, 1.0, -4.5], [0.5, 0.7, 0.6, -0.42, 1.0, -4.5]],
    sheer: [0.86, 1.28],
    seats: [
      { hip: P(0.52, 1.025, 0.34), recline: 0.04, hands: [P(0.683, 1.19, 0.777), P(0.357, 1.19, 0.777)], feet: [P(0.64, 0.34, 0.78), P(0.4, 0.34, 0.78)] },
      sitting(-0.52, 1.04, 0.34, 0.34),
      sitting(0, 0.87, -1.75, 0.34, 0),
    ],
    helm: [[0.7, 1.19, 0.73], [0.34, 1.19, 0.73]],
    seatTop: 0.98,
    bow: [0, 2.69, 0.68],
    stern: [0, 3.4, -0.94],
    headLamp: true,
    deck: [0, 2.37, -0.5],
    trim: [1, 1],
    beacons: [[0.385, 2.6, 0.04], [-0.385, 2.6, 0.04]],
  },
};

export const isFleet = (kind: VehicleKind): boolean => BUILT[kind] !== undefined;

/** The line round the hull on the water, closed, `n` points evenly spaced. */
function around(line: Built['line'], n: number): THREE.Vector2[] {
  const half = line.filter(([, x]) => x > 0.01).map(([z, x]) => new THREE.Vector2(x, z));
  const tip = half[half.length - 1]!;
  const pts = [new THREE.Vector2(0, half[0]!.y), ...half, new THREE.Vector2(0, tip.y + 0.35 * tip.x)];
  const loop = [...pts, ...pts.slice(1, -1).reverse().map((p) => new THREE.Vector2(-p.x, p.y))];
  const length = loop.map((p, i) => p.distanceTo(loop[(i + 1) % loop.length]!));
  const total = length.reduce((a, b) => a + b, 0);
  const out: THREE.Vector2[] = [];
  let [i, run] = [0, 0];
  for (let k = 0; k < n; k++) {
    const want = (total * k) / n;
    while (run + length[i]! < want) run += length[i++]!;
    out.push(loop[i]!.clone().lerp(loop[(i + 1) % loop.length]!, (want - run) / length[i]!));
  }
  return out;
}

/** A hull's walls and deck from its waterline up to the sheer, drawn out a little, as one closed body. */
function prism(ring: readonly THREE.Vector2[], L: number, y0: number, aft: number, bow: number, flare: number): THREE.BufferGeometry {
  const n = ring.length;
  const pos: number[] = [];
  const idx: number[] = [];
  for (const top of [0, 1]) {
    for (const p of ring) {
      const t = p.y / L + 0.5;
      pos.push(p.x * (top ? flare : 1), top ? aft + (bow - aft) * t * t : y0, p.y * (top ? 1.04 : 1));
    }
  }
  pos.push(0, (aft + bow) / 2, 0, 0, y0, 0);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    idx.push(i, i + n, j, j, i + n, j + n, i + n, 2 * n, j + n, i, j, 2 * n + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  // (Outwards whichever way the ring runs.)
  let area = 0;
  for (let i = 0; i < n; i++) area += ring[i]!.x * ring[(i + 1) % n]!.y - ring[(i + 1) % n]!.x * ring[i]!.y;
  if (area < 0) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2]!, idx[i + 1]!];
  g.setIndex(idx);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}

export function fleetModel(kind: VehicleKind): BoatModel {
  const b = BUILT[kind]!;
  const s = VEHICLE_SPECS[kind];
  const L = s.length;
  const draft = s.boat!.draft;
  const hull: HullSpec = { length: L, beam: 2 * b.board.x, draft, deadrise: 0.3, sheerAft: b.sheer[0], sheerBow: b.sheer[1], chine: 0.84, shoulder: 0.42, entry: 1.8, keelRise: 0.5, transom: 0.9 };
  const ring = around(b.line, 64);
  const body = () => prism(ring, L, -0.1, b.sheer[0], b.sheer[1], 1.1);
  const parts: PartList = b.boxes.map((q, i) => [`box${i}`, block(...q, 10, 16), 'gelcoat']);
  const lamp = (at: readonly [number, number, number], facing: 1 | -1, size: number) => ({ at: V(...at), size: V(size, size * 0.8, size), facing });
  return {
    style: 'fleet',
    hull,
    length: L,
    width: s.width,
    gunwale: b.board.y,
    floor: b.floor,
    keel: -draft,
    board: b.board,
    painted: assemblePainted([['topsides', body(), 0xffffff]]),
    fittings: assemble(parts),
    glass: null,
    shadow: assembleShape([body(), ...b.boxes.map((q) => block(...q, 10, 16))]),
    waterline: ring,
    bowLamp: lamp(b.bow, 1, b.headLamp ? 0.09 : 0.06),
    sternLamp: lamp(b.stern, -1, 0.06),
    headLamp: b.headLamp,
    beacons: b.beacons?.map((at) => V(...at)),
    deckLamp: b.deck && lamp(b.deck, -1, 0.07),
    trim: { lift: b.trim[0], lean: b.trim[1] },
    seats: b.seats,
    helm: { points: b.helm.map((q) => V(...q)), hands: [0, 1] },
    seatTop: b.seatTop,
    outboard: [],
  };
}

// ---- the sailing boat's rig ------------------------------------------------------------------------------------------------

/** The mast's place along the boat, the boom's height on it and its length, and the heads and the tack of the sails (m). */
const MAST_Z = 0.62;
const BOOM_Y = 2.35;
const BOOM = 4.2;
const MAIN_HEAD = 12.3;
const TACK = { y: 1.45, z: 4.86 };
const JIB_HEAD = { y: 11.3, z: 0.98 };
const CLEW = { y: 2.05, z: 1.05 };
/** The forestay's foot, and its lean as a turn of the upright. */
export const JIB_FOOT = V(0, TACK.y, TACK.z);
export const JIB_STAY = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), V(0, JIB_HEAD.y - TACK.y, JIB_HEAD.z - TACK.z).normalize());

/** A sail as a two-faced skin through `at(u, v)`, u across from its leading edge and v up, both 0..1. */
function sailSkin(at: (u: number, v: number) => THREE.Vector3, nu: number, nv: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pos.push(...at(i / nu, j / nv).toArray());
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      idx.push(a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const back = g.clone();
  const n = back.getAttribute('normal');
  const p = back.getAttribute('position');
  for (let i = 0; i < n.count; i++) {
    n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
    p.setX(i, p.getX(i) - 0.012);
  }
  const ix = back.getIndex()!;
  for (let i = 0; i < ix.count; i += 3) {
    const t = ix.getX(i + 1);
    ix.setX(i + 1, ix.getX(i + 2));
    ix.setX(i + 2, t);
  }
  return assembleShape([g, back]);
}

export interface SailParts {
  /** In the boom's own frame: the gooseneck at the origin, the boom along -z. */
  boom: THREE.BufferGeometry;
  cover: THREE.BufferGeometry;
  main: THREE.BufferGeometry;
  /** In the forestay's frame (JIB_FOOT, JIB_STAY). */
  jib: THREE.BufferGeometry;
  /** In the boat's frame. */
  rolled: THREE.BufferGeometry;
}

/**
 * The sails full of a wind from the right (bellied out to the left, +x; BoatView mirrors them), the sail stowed on the boom
 * under its cover, and the jib rolled on its stay.
 */
export function sailParts(): SailParts {
  const main = sailSkin((u, v) => {
    const chord = (BOOM - 0.25) * (1 - v) ** 0.82 * (1 + 0.16 * Math.sin(Math.PI * v)) + 0.12;
    const belly = 0.105 * chord * Math.sin(Math.PI * u ** 0.72) * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, v + 0.3)));
    // (Its head twists off a little to leeward.)
    return V(belly + 0.055 * v * v * chord * u * 3, 0.14 + v * (MAIN_HEAD - BOOM_Y - 0.14), -0.06 - u * chord);
  }, 10, 16);
  // In the stay's own frame: its foot at the origin, y up the stay and z square to it, ahead.
  const clew = V(0.95, CLEW.y, CLEW.z).sub(JIB_FOOT).applyQuaternion(JIB_STAY.clone().invert());
  const luffed = Math.hypot(JIB_HEAD.y - TACK.y, JIB_HEAD.z - TACK.z);
  const jib = sailSkin((u, v) => {
    const luff = V(0, luffed * v, 0);
    const leech = V(clew.x * (1 - v), clew.y + (luffed - clew.y) * v, clew.z * (1 - v) + 0.1 * Math.sin(Math.PI * v));
    const chord = luff.distanceTo(leech);
    return luff.lerp(leech, u).add(V(0.13 * chord * Math.sin(Math.PI * u ** 0.75), 0, 0));
  }, 9, 14);
  return {
    boom: assemble([
      ['boom', rod(V(0, 0, -0.02), V(0, 0, -BOOM), 0.055, 10), 'alloy'],
      ['vang', rod(V(0, -0.02, -1.15), V(0, -0.72, 0.02), 0.02, 6), 'steel'],
      ['sheet', rod(V(0, -0.02, -BOOM + 0.5), V(0, -1.2, -BOOM + 0.55), 0.008, 5), 'rope'],
    ]),
    cover: assemble([['cover', stowed(), 'navy']]),
    main: assemble([['main', main, 'sail'], ...[0.22, 0.42, 0.62, 0.8].map((v, i): PartList[number] => [`batten${i}`, sailSkin((u, w) => {
      const chord = (BOOM - 0.25) * (1 - v) ** 0.82 * (1 + 0.16 * Math.sin(Math.PI * v)) + 0.12;
      const q = 0.45 + 0.55 * u;
      const belly = 0.105 * chord * Math.sin(Math.PI * q ** 0.72) * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, v + 0.3)));
      return V(belly + 0.055 * v * v * chord * q * 3 + 0.008, 0.14 + v * (MAIN_HEAD - BOOM_Y - 0.14) + (w - 0.5) * 0.06, -0.06 - q * chord);
    }, 5, 1), 'nonSkid'])]),
    jib: assemble([['jib', jib, 'sail']]),
    rolled: assemble([['rolled', rod(V(0, TACK.y + 0.05, TACK.z), V(0, JIB_HEAD.y - 0.3, JIB_HEAD.z + 0.1), 0.055, 8), 'sail']]),
  };
}

/** The mainsail flaked along the boom under its canvas: a long bundle, highest by the mast. */
function stowed(): THREE.BufferGeometry {
  const rings = 18;
  const n = 14;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= rings; j++) {
    const t = j / rings;
    // (Drawn in where its ties go round it.)
    const r = j === 0 || j === rings ? 0.03 : 0.2 - 0.1 * t - (j % 4 === 0 ? 0.018 : 0);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      pos.push(Math.cos(a) * r * 0.72, 0.09 + 0.1 * (1 - t) + Math.sin(a) * r * (Math.sin(a) > 0 ? 1.45 : 0.95), -0.02 - t * (BOOM - 0.25));
    }
  }
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < n; i++) {
      const k = (i + 1) % n;
      idx.push(j * n + i, j * n + k, (j + 1) * n + i, j * n + k, (j + 1) * n + k, (j + 1) * n + i);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export const GOOSENECK = V(0, BOOM_Y, MAST_Z);

// ---- the rowing boat's oars ------------------------------------------------------------------------------------------------

/** The left rowlock, and how far the handle and the blade's tip stand from it along the oar (m). */
export const ROWLOCK = V(0.72, 0.54, -0.38);
export const OAR_IN = 0.6;
const OAR_OUT = 1.72;

/** An oar in its rowlock's frame, its blade out along +x. */
export function oarGeometry(): THREE.BufferGeometry {
  const blade = sailSkin((u, v) => V(OAR_OUT - 0.52 + 0.52 * u, 0.006 + 0.01 * (1 - u), (v - 0.5) * (0.07 + 0.09 * Math.sin(Math.PI * Math.min(1, u * 0.62 + 0.18)))), 6, 2);
  return assemble([
    ['shaft', rod(V(-OAR_IN + 0.14, 0, 0), V(OAR_OUT - 0.45, 0, 0), 0.021, 8), 'wood'],
    ['handle', rod(V(-OAR_IN - 0.05, 0, 0), V(-OAR_IN + 0.15, 0, 0), 0.016, 8), 'rope'],
    ['collar', rod(V(-0.05, 0, 0), V(0.07, 0, 0), 0.027, 8), 'leather'],
    ['blade', blade.translate(0, 0.01, 0), 'wood'],
    ['under', blade.clone().rotateX(Math.PI).translate(0, 0.004, 0), 'wood'],
  ]);
}
