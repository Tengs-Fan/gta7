// What people carry, including the tools and dishes in use on East Elm and in Dry Creek. These are one mesh, of
// which each instance draws the one it is of, so a street of them costs one draw call (and one for their shadows).
import * as THREE from 'three';
import type { PedBrain } from '../../sim/brains';
import type { Appearance } from '../../sim/entities';
import { appearanceHash as hash, streetLoad } from '../../sim/appearance';
import { ARMS, CHEST, CLAVICLES, NECK, SPINE, SPINE1, V, type Rig } from './rig';

export const KIND = { backpack: 0, handbag: 1, shopping: 2, cup: 3, driver: 4, spoon: 5, bowl: 6, ladle: 7, ratchet: 8, briefcase: 9 } as const;
export type Kind = (typeof KIND)[keyof typeof KIND];

/** What somebody is out with: on his back or shoulder, and in a hand. */
export interface Load {
  worn: typeof KIND.backpack | typeof KIND.handbag | null;
  held: typeof KIND.shopping | typeof KIND.briefcase | typeof KIND.cup | null;
  wornColour: number;
  heldColour: number;
  /** Time to take the first sip with the right hand. A bag stays in the left. */
  takeaway?: number;
  /** How far the bag is set down beside him (0..1), once he has been drawn. */
  down?: number;
  /** From gathered to raised, including lifting the still-folded shaft. */
  canopy?: number;
  /** The higher of two umbrellas lifts out of the way in a crowd. */
  raised?: number;
}

const PACKS = [0x24262b, 0x24262b, 0x2b323f, 0x4b4c4b, 0x3b4034, 0x6a5c48, 0x5a2a2c];
const TRAIL_PACKS = [0xa34d32, 0x365a84, 0x326961, 0xa26832, 0x7e3949];
const HANDBAGS = [0x1d1c1d, 0x1d1c1d, 0x7a5a40, 0x4a3528, 0x8d8375, 0x55262b];
/** Kraft paper mostly, white, and one shop's own. */
const SHOPPING = [0xa98660, 0xa98660, 0xd8d5cc, 0xd8d5cc, 0x26282c, 0x7f2b28];

/** What a civilian of this id is out with, at work with nothing: some four in ten have something. */
export function loadOf(id: number, woman: boolean, wear: Appearance['wear'], works = false, mountain?: PedBrain['kestrel']): Load {
  const of = (list: readonly number[], salt: number) => list[Math.floor(hash(id, salt) * list.length)]!;
  if (mountain) return {
    worn: mountain === 'hiker' || mountain === 'photographer' ? KIND.backpack : null,
    held: mountain === 'local' ? KIND.cup : null,
    wornColour: of(TRAIL_PACKS, 93),
    heldColour: 0xfff4dc,
  };
  const load = wear || works ? null : streetLoad(id, woman);
  const worn = load?.worn ? KIND[load.worn] : null;
  const held = load?.held ? KIND[load.held] : null;
  return { worn, held, wornColour: worn === KIND.handbag ? of(HANDBAGS, 93) : of(PACKS, 93), heldColour: held === KIND.cup ? 0xffffff : of(SHOPPING, 94) };
}

/** A trunk as straps lie on it, at rest (m): over the shoulder at `top`, from `back` to `front`, `across` from the middle, its side at `side`. */
export interface Trunk {
  top: number;
  back: number;
  front: number;
  across: number;
  side: number;
}

const ON_TRUNK = new Set<number>([SPINE, SPINE1, CHEST, NECK, ...CLAVICLES, ...ARMS]);

/**
 * Measures a body's trunk on its mesh at rest, without hair and head: where the mesh's edges cross the planes its straps
 * lie in. (Its points alone do not do: the coarsest mesh has none near a strap on some men.)
 */
export function trunkOf(geometry: THREE.BufferGeometry, rig: Rig): Trunk {
  const p = geometry.getAttribute('position');
  const bone = geometry.getAttribute('_bone') ?? geometry.getAttribute('aBone');
  const weight = geometry.getAttribute('_weight') ?? geometry.getAttribute('aWeight');
  const joint = rig.restP[ARMS[0]]!;
  const shoulder = Math.abs(joint.x);
  const across = shoulder * 0.58;
  const out: Trunk = { top: joint.y, back: 0, front: 0, across, side: shoulder * 0.8 };
  const [low, high] = [rig.restP[CHEST]!.y - 0.12, rig.restP[NECK]!.y + 0.02];
  const on = Array.from({ length: p.count }, (_, i) => {
    let main = 0;
    for (let k = 1; k < 4; k++) if (weight.getComponent(i, k) > weight.getComponent(i, main)) main = k;
    return ON_TRUNK.has(Math.round(bone.getComponent(i, main)));
  });
  const { index } = geometry;
  const n = index?.count ?? p.count;
  const at = (i: number) => (index ? index.getX(i) : i);
  for (let i = 0; i < n; i++) {
    const [a, b] = [at(i), at(i % 3 === 2 ? i - 2 : i + 1)];
    if (!on[a] || !on[b]) continue;
    const [xa, xb] = [p.getX(a), p.getX(b)];
    for (const x of [across, -across]) {
      if (xa < x === xb < x) continue;
      const k = (x - xa) / (xb - xa);
      const y = p.getY(a) + (p.getY(b) - p.getY(a)) * k;
      if (y < low || y > high) continue;
      const z = p.getZ(a) + (p.getZ(b) - p.getZ(a)) * k;
      out.back = Math.min(out.back, z);
      out.front = Math.max(out.front, z);
      out.top = Math.max(out.top, y);
    }
    if (p.getY(a) > low && p.getY(a) < rig.restP[CHEST]!.y + 0.05) out.side = Math.max(out.side, Math.min(Math.abs(xa), shoulder));
  }
  return out;
}

type P3 = readonly [number, number, number];

/** A soft box: a ball drawn out towards the corners of w x h x d by `square` (0 a ball, 1 a box), of `n` rings. */
function pouch(w: number, h: number, d: number, at: P3, square: number, n = 8): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, n * 2, n);
  const p = g.getAttribute('position');
  const e = 1 - square;
  const pull = (v: number) => Math.sign(v) * Math.abs(v) ** e;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const r = Math.hypot(p.getX(i), p.getZ(i));
    const k = r > 1e-4 ? 1 / r : 0;
    const ring = pull(Math.min(1, r));
    p.setXYZ(i, at[0] + pull(p.getX(i) * k) * ring * w * 0.5, at[1] + pull(y) * h * 0.5, at[2] + pull(p.getZ(i) * k) * ring * d * 0.5);
  }
  g.computeVertexNormals();
  return g;
}

/** A strap along `path`, `wide` across (towards `side`) and `thick`. */
function strap(path: readonly P3[], side: P3, wide: number, thick: number, n = 14): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(path.map((q) => new THREE.Vector3(...q)));
  const across = new THREE.Vector3(...side).normalize();
  const [pos, index]: [number[], number[]] = [[], []];
  const [t, w, up, c] = [V(), V(), V(), V()];
  for (let i = 0; i <= n; i++) {
    curve.getPoint(i / n, c);
    curve.getTangent(i / n, t);
    w.copy(across).addScaledVector(t, -across.dot(t)).normalize();
    up.crossVectors(t, w).normalize();
    // Four faces with edges of their own.
    for (const [a, b] of [[1, 1], [-1, 1], [-1, 1], [-1, -1], [-1, -1], [1, -1], [1, -1], [1, 1]] as const) {
      pos.push(c.x + (w.x * a * wide + up.x * b * thick) / 2, c.y + (w.y * a * wide + up.y * b * thick) / 2, c.z + (w.z * a * wide + up.z * b * thick) / 2);
    }
    if (i === n) break;
    for (let f = 0; f < 4; f++) {
      const [a, b] = [i * 8 + f * 2, i * 8 + f * 2 + 1];
      index.push(a, b, a + 8, b, b + 8, a + 8);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** The trunk the backpack's and the handbag's straps are modelled on; each instance is stretched to its wearer's (wornAt). */
export const MODEL: Trunk = { top: 0, back: -0.12, front: 0.12, across: 0.1, side: 0.17 };
/** Where the hand on the handbag's strap closes round it, in the model's frame. */
export const STRAP_HELD: P3 = [0.115, -0.135, 0.118];
/** Distance from the grip to the business end of each tool in metres. */
export const LADLE = 0.391;
export const RATCHET = { arm: 0.245, socket: 0.168 } as const;
/** The rim of a cup and the middle of the hand on it, over its foot (m). */
export const CUP = { tall: 0.12, held: 0.055 } as const;

/**
 * Each vertex with the kind it is of (`aKind`) and a shade that is multiplied by the instance's colour. The
 * worn ones have the top of the shoulder at their origin, +z ahead; the shopping bag hangs from it, long in z; the cup is
 * held by its middle there, upright.
 */
export function carriedGeometry(): THREE.BufferGeometry {
  const parts: Array<{ g: THREE.BufferGeometry; kind: Kind; shade: THREE.Color }> = [];
  const add = (kind: Kind, shade: number | readonly [number, number, number], g: THREE.BufferGeometry) =>
    parts.push({ g, kind, shade: typeof shade === 'number' ? new THREE.Color(shade, shade, shade) : new THREE.Color(...shade) });

  // The backpack: a main bag, a pocket on it, a handle, and a strap round each shoulder.
  add(KIND.backpack, 1, pouch(0.29, 0.43, 0.15, [0, -0.235, -0.195], 0.62, 9));
  add(KIND.backpack, 0.52, pouch(0.225, 0.2, 0.07, [0, -0.315, -0.268], 0.6, 7));
  // The pocket's zip follows the crown of the pouch. A leather pull and two strips of webbing below.
  add(KIND.backpack, 0.12, strap([[-0.107, -0.27, -0.289], [-0.078, -0.26, -0.302], [0, -0.255, -0.304], [0.078, -0.26, -0.302], [0.107, -0.27, -0.289]], [0, 1, 0], 0.012, 0.006, 9));
  add(KIND.backpack, [3.4, 2.4, 1.1], new THREE.BoxGeometry(0.01, 0.042, 0.007).rotateZ(-0.26).translate(0.073, -0.275, -0.306));
  for (const y of [-0.314, -0.355]) {
    add(KIND.backpack, 0.16, new THREE.BoxGeometry(0.174, 0.015, 0.005).translate(0, y, -0.302));
    for (const x of [-0.063, 0.063]) add(KIND.backpack, 0.78, new THREE.BoxGeometry(0.012, 0.021, 0.006).translate(x, y, -0.304));
  }
  // A woven summit patch on the top flap. Its layers share the bag's dye, down to the snow line.
  const patch = (shade: number | readonly [number, number, number], layer: number, points: [number, number][]) => {
    const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    add(KIND.backpack, shade, new THREE.ShapeGeometry(shape).rotateY(Math.PI).translate(0, -0.138, -0.27 - layer * 0.001));
  };
  const badge: [number, number][] = [[-0.052, 0.023], [0, 0.039], [0.052, 0.023], [0.052, -0.022], [0, -0.04], [-0.052, -0.022]];
  patch([4.8, 4.1, 2.4], 0, badge);
  patch(0.09, 1, badge.map(([x, y]) => [x * 0.87, y * 0.84]));
  patch([7.4, 3.8, 0.5], 2, [[-0.032, 0.011], [-0.024, 0.019], [-0.016, 0.011], [-0.024, 0.003]]);
  patch(5.3, 2, [[-0.04, -0.015], [-0.016, 0.004], [-0.01, -0.002], [0.007, 0.023], [0.039, -0.015], [0.011, -0.003], [0.002, -0.011], [-0.009, -0.007]]);
  add(KIND.backpack, 0.6, strap([[-0.03, -0.03, -0.17], [-0.02, 0.005, -0.18], [0.02, 0.005, -0.18], [0.03, -0.03, -0.17]], [0, 0, 1], 0.018, 0.006, 6));
  for (const s of [1, -1]) {
    add(KIND.backpack, 0.62, strap([[0.06 * s, -0.04, -0.15], [0.085 * s, 0.002, -0.06], [0.1 * s, 0.006, 0.01], [0.108 * s, -0.035, 0.075], [0.113 * s, -0.11, 0.115], [0.122 * s, -0.21, 0.122], [0.15 * s, -0.3, 0.06], [0.155 * s, -0.36, -0.05], [0.12 * s, -0.4, -0.14]], [1, 0, 0.15 * s], 0.05, 0.009, 18));
  }
  // The handbag under the left arm: two straps, the bag with its flap and a clasp.
  add(KIND.handbag, 1, pouch(0.085, 0.215, 0.29, [0.215, -0.47, 0], 0.66, 8));
  add(KIND.handbag, 0.82, pouch(0.094, 0.1, 0.275, [0.217, -0.415, 0], 0.7, 6));
  add(KIND.handbag, [2.2, 1.8, 1.1], pouch(0.012, 0.022, 0.034, [0.267, -0.455, 0], 0.7, 4));
  add(KIND.handbag, 0.72, strap([[0.215, -0.39, -0.105], [0.185, -0.25, -0.125], [0.125, -0.06, -0.09], [0.115, 0.004, -0.02], [0.115, -0.012, 0.04], [0.115, -0.07, 0.095], [0.115, -0.135, 0.118], [0.15, -0.25, 0.128], [0.205, -0.33, 0.12], [0.215, -0.39, 0.105]], [1, 0, 0], 0.022, 0.006, 22));
  // The shopping bag: paper, stiff, a gusset in its sides, two cords.
  const paper = new THREE.BoxGeometry(0.12, 0.33, 0.27, 2, 1, 1);
  const p = paper.getAttribute('position');
  for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < 0.01 && Math.abs(p.getZ(i)) > 0.1) p.setZ(i, p.getZ(i) * (p.getY(i) > 0 ? 0.8 : 0.9));
  // (Open at the top: the lid is sunk and dark.)
  const bag = paper.toNonIndexed();
  bag.computeVertexNormals();
  bag.translate(0, -0.285, 0);
  add(KIND.shopping, 1, bag);
  add(KIND.shopping, 0.3, new THREE.BoxGeometry(0.108, 0.002, 0.21).translate(0, -0.1185, 0));
  add(KIND.shopping, 0.86, new THREE.BoxGeometry(0.122, 0.03, 0.272).translate(0, -0.136, 0));
  for (const s of [1, -1]) add(KIND.shopping, 0.7, strap([[0.061 * s, -0.15, -0.06], [0.035 * s, -0.05, -0.045], [0.006 * s, 0, -0.02], [0.006 * s, 0, 0.02], [0.035 * s, -0.05, 0.045], [0.061 * s, -0.15, 0.06]], [1, 0, 0], 0.006, 0.006, 12));
  // A case of ribbed metal, as long as a bag is high: corners, a seam round it, two catches and its handle on top.
  add(KIND.briefcase, 1, new THREE.BoxGeometry(0.115, 0.3, 0.43).translate(0, -0.215, 0));
  for (const x of [-0.028, 0.028]) for (const y of [-0.3, -0.245, -0.19, -0.135]) add(KIND.briefcase, 0.72, new THREE.BoxGeometry(0.066, 0.007, 0.41).translate(x, y, 0));
  add(KIND.briefcase, 0.22, new THREE.BoxGeometry(0.008, 0.306, 0.436).translate(0, -0.215, 0));
  for (const y of [-0.075, -0.355]) for (const z of [-0.2, 0.2]) add(KIND.briefcase, 0.4, new THREE.BoxGeometry(0.123, 0.034, 0.042).translate(0, y, z));
  for (const z of [-0.12, 0.12]) add(KIND.briefcase, 0.3, new THREE.BoxGeometry(0.03, 0.03, 0.035).translate(0, -0.058, z));
  add(KIND.briefcase, 0.08, strap([[0, -0.064, -0.075], [0, -0.012, -0.062], [0, 0, 0], [0, -0.012, 0.062], [0, -0.064, 0.075]], [1, 0, 0], 0.026, 0.016, 10));
  // The cup: white, a sleeve of brown card, a black lid with a rim.
  const y = -CUP.held;
  add(KIND.cup, 0.86, new THREE.CylinderGeometry(0.041, 0.03, 0.105, 16).translate(0, y + 0.0525, 0));
  add(KIND.cup, [0.33, 0.2, 0.11], new THREE.CylinderGeometry(0.0405, 0.0345, 0.055, 16, 1, true).translate(0, y + 0.055, 0));
  add(KIND.cup, 0.03, new THREE.CylinderGeometry(0.037, 0.044, 0.012, 16).translate(0, y + 0.111, 0));

  // The tips reach the same physical points used by the hand solver.
  add(KIND.ladle, [0.36, 0.112, 0.032], new THREE.CylinderGeometry(0.019, 0.014, 0.207, 7).translate(0, -0.016, 0));
  add(KIND.ladle, 0.71, new THREE.CylinderGeometry(0.01, 0.008, LADLE - 0.11, 6, 1, true).translate(0, -(LADLE + 0.11) / 2, 0));
  add(KIND.ladle, 0.62, new THREE.SphereGeometry(0.057, 8, 3, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).translate(0, -LADLE + 0.02, 0));
  add(KIND.driver, [0.94, 0.174, 0.022], new THREE.CylinderGeometry(0.025, 0.023, 0.124, 6));
  add(KIND.driver, 0.68, new THREE.CylinderGeometry(0.006, 0.005, 0.115, 5, 1, true).translate(0, -0.1195, 0));
  // Red rubber grip, steel shank and a six-sided socket pointing along +z.
  add(KIND.ratchet, [0.677, 0.038, 0.006], new THREE.CylinderGeometry(0.026, 0.022, 0.17, 6));
  add(KIND.ratchet, 0.024, new THREE.CylinderGeometry(0.027, 0.027, 0.019, 6, 1, true).translate(0, 0.074, 0));
  add(KIND.ratchet, [0.29, 0.316, 0.342], new THREE.BoxGeometry(0.027, RATCHET.arm - 0.08, 0.021).translate(0, -(RATCHET.arm + 0.08) / 2, 0));
  add(KIND.ratchet, [0.087, 0.099, 0.128], new THREE.CylinderGeometry(0.041, 0.041, 0.031, 8).rotateX(Math.PI / 2).translate(0, -RATCHET.arm, 0));
  add(KIND.ratchet, [0.19, 0.221, 0.255], new THREE.CylinderGeometry(0.024, 0.02, RATCHET.socket, 6, 1, true).rotateX(Math.PI / 2).translate(0, -RATCHET.arm, RATCHET.socket / 2));
  add(KIND.spoon, 0.69, new THREE.BoxGeometry(0.012, 0.168, 0.009).translate(0, -0.015, 0));
  add(KIND.spoon, 0.83, new THREE.SphereGeometry(1, 7, 4).scale(0.021, 0.032, 0.011).translate(0, -0.122, 0));
  add(KIND.bowl, 0.81, new THREE.CylinderGeometry(0.104, 0.061, 0.084, 12));
  add(KIND.bowl, [0.032, 0.223, 0.18], new THREE.CylinderGeometry(0.098, 0.093, 0.012, 12, 1, true).translate(0, 0.022, 0));
  add(KIND.bowl, [0.72, 0.155, 0.03], new THREE.CircleGeometry(0.093, 12).rotateX(-Math.PI / 2).translate(0, 0.043, 0));

  // Retain the parts' indices. Every load draws this whole batch, and the
  // vertex shader still runs for the kinds it folds away.
  const pos: number[] = [], normal: number[] = [], colour: number[] = [], kinds: number[] = [], index: number[] = [];
  for (const { g, kind, shade } of parts) {
    const first = kinds.length;
    const p = g.getAttribute('position');
    pos.push(...p.array);
    normal.push(...g.getAttribute('normal').array);
    for (let i = 0; i < p.count; i++) {
      colour.push(shade.r, shade.g, shade.b);
      kinds.push(kind);
    }
    if (g.index) for (const i of g.index.array) index.push(first + i);
    else for (let i = 0; i < p.count; i++) index.push(first + i);
  }
  const out = new THREE.BufferGeometry();
  out.setIndex(index);
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  out.setAttribute('aKind', new THREE.Float32BufferAttribute(kinds, 1));
  return out;
}

/** The middles of a backpack and a shopping bag in their own frames, and how far down their undersides are from there: what stands on the ground. */
export const PACK_MIDDLE = new THREE.Vector3(0, -0.235, -0.195);
export const PACK_LOW = 0.215;
export const SHOPPING_MIDDLE = new THREE.Vector3(0, -0.285, 0);
export const SHOPPING_LOW = 0.165;
/** Added to a backpack's `instanceKind`, its straps lie flat against it. */
export const STRAPS_FLAT = 0.4;

/** Only the object selected by `instanceKind` has any size. */
export function onlyItsKind(shader: { vertexShader: string }): void {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float aKind;\nattribute float instanceKind;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>\nif ( abs( aKind - instanceKind ) > 0.5 ) transformed = vec3( 0.0 );\nelse if ( aKind < 0.5 && position.z > -0.125 ) transformed.z = mix( position.z, -0.115, instanceKind * ${1 / STRAPS_FLAT} );`);
}

const M = { fit: new THREE.Matrix4(), at: V(), size: V(), flat: new THREE.Quaternion() };

/** Where what is worn goes, into `out`: the model stretched from MODEL to `trunk`, on the chest of a body posed (its chest at `chest` turned by `turn`, `k` times its size at rest). */
export function wornAt(rig: Rig, trunk: Trunk, chest: THREE.Vector3, turn: THREE.Quaternion, k: number, out: THREE.Matrix4): THREE.Matrix4 {
  const rest = rig.restP[CHEST]!;
  const deep = (trunk.front - trunk.back) / (MODEL.front - MODEL.back);
  M.size.set(trunk.across / MODEL.across, 1, deep);
  M.at.set(-rest.x, trunk.top + 0.006 - rest.y, (trunk.front + trunk.back) / 2 - rest.z);
  M.fit.compose(M.at, M.flat, M.size);
  out.makeRotationFromQuaternion(turn).scale(M.size.setScalar(k)).setPosition(chest);
  return out.multiply(M.fit);
}
