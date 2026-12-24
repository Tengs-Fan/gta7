// Procedural street furniture and dressing models. Every model is one non-indexed geometry with a vertex colour per
// part (one material, one instanced draw per cell), its origin at its foot, and `userData.parts` naming what it is made
// of (tests check the parts and the fit against the older, simpler models).
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { AVENUE_W, LANE_W, PROP_INSET, STREET_W } from '../world/constants';
import { sweep } from './shapeKit';

/** A street lamp's luminaire point (props.ts LAMP_HEAD). */
interface Head { readonly y: number; readonly reach: number }

type Rgb = number;

/** Collects parts, each one colour, into a model. */
export class ModelBuilder {
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly spares = new Set<number>();
  readonly parts: string[] = [];

  add(part: string, geo: THREE.BufferGeometry, color: Rgb = 0xffffff, shade = 1): this {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
    const c = new THREE.Color(color).multiplyScalar(shade);
    const n = g.getAttribute('position').count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.geos.push(g);
    this.parts.push(part);
    return this;
  }

  /**
   * Runs `add`, marking the vertices of the parts it adds as spare (`aSpare` 1, 0 everywhere else): a part a shader may
   * collapse for the instances that have no use for it.
   */
  spare(add: () => void): this {
    const from = this.geos.length;
    add();
    for (let i = from; i < this.geos.length; i++) this.spares.add(i);
    return this;
  }

  build(name: string): THREE.BufferGeometry {
    if (this.spares.size > 0) {
      this.geos.forEach((g, i) => g.setAttribute('aSpare', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(this.spares.has(i) ? 1 : 0), 1)));
    }
    const m = mergeGeometries(this.geos, false);
    if (!m) throw new Error(`${name}: mergeGeometries failed`);
    const triangles = this.geos.map((g) => g.getAttribute('position').count / 3);
    for (const g of this.geos) g.dispose();
    m.name = name;
    m.userData.parts = [...this.parts];
    m.userData.partTriangles = triangles;
    m.computeBoundingBox();
    m.computeBoundingSphere();
    return m;
  }
}

/** A cylinder standing on y (its foot), centred at (x, z). */
export function cyl(rt: number, rb: number, h: number, seg: number, x = 0, y = 0, z = 0, open = false): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(rt, rb, h, seg, 1, open).translate(x, y + h / 2, z);
}

/** A box centred at (x, y, z). */
export function box(w: number, h: number, d: number, x = 0, y = 0, z = 0): THREE.BufferGeometry {
  return new THREE.BoxGeometry(w, h, d).translate(x, y, z);
}

/** A round bar from a to b. */
export function bar(a: THREE.Vector3, b: THREE.Vector3, r: number, seg = 6): THREE.BufferGeometry {
  const d = b.clone().sub(a);
  const g = new THREE.CylinderGeometry(r, r, d.length(), seg, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}

/** A square bar from a to b, `w` thick. */
function beam(a: THREE.Vector3, b: THREE.Vector3, w: number, d = w): THREE.BufferGeometry {
  const len = a.distanceTo(b);
  const g = new THREE.BoxGeometry(w, len, d);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
  return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** The same surface seen from its other side (winding and normals reversed), for thin sheets drawn from both sides. */
export function flipped(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const name of ['position', 'normal', 'uv'] as const) {
    const a = g.getAttribute(name);
    if (!a) continue;
    for (let i = 0; i < a.count; i += 3) {
      for (let k = 0; k < a.itemSize; k++) {
        const t = a.getComponent(i + 1, k);
        a.setComponent(i + 1, k, a.getComponent(i + 2, k));
        a.setComponent(i + 2, k, t);
      }
    }
  }
  const n = g.getAttribute('normal');
  if (n) for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  return g;
}

// ---------------------------------------------------------------------------------------------------------------------
// Street furniture

/** A solid of revolution about y: `profile` is [radius, height] from the foot up, `seg` sides, `flute(j)` scales side j. */
function turned(profile: ReadonlyArray<readonly [number, number]>, seg: number, flute: (j: number, k: number) => number = () => 1): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const m = profile.length;
  for (let j = 0; j < seg; j++) {
    const a = (j / seg) * Math.PI * 2;
    profile.forEach(([r, h], k) => {
      const rr = r * flute(j, k);
      pos.push(Math.sin(a) * rr, h, Math.cos(a) * rr);
    });
  }
  for (let j = 0; j < seg; j++) {
    for (let k = 0; k < m - 1; k++) {
      const a = j * m + k, b = j * m + k + 1, c = ((j + 1) % seg) * m + k, d = ((j + 1) % seg) * m + k + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** The lamp's cast base: its height (m), its foot's radius and the pole's radius where it leaves it. */
export const LAMP_BASE = { h: 0.92, r: 0.21, neck: 0.1 } as const;

/** The arm: from the pole's top up and over to the luminaire's clamp (LAMP_HEAD), and its radius along it. */
function lampArm(head: Head): { curve: THREE.QuadraticBezierCurve3; r: (t: number) => number } {
  return { curve: new THREE.QuadraticBezierCurve3(v3(0, 6.25, 0), v3(0, 6.8, 0.3), v3(0, head.y + 0.12, head.reach - 0.42)), r: (t) => 0.062 - 0.018 * t };
}

/**
 * The lamp standard: a cast base in a darker paint (a chamfered foot, a fluted bell with an access door, a moulded
 * ring), a smooth pole tapering from 0.1 to 0.06 m with a collar, and the arm, 12 cm thick at the pole and 9 cm at the
 * head (LAMP_HEAD), over a brace with a ring in its curve: from a car the arm and the luminaire are what reads.
 * `far`: the lamp a far batch draws (PropsView's distance level), a tapered shaft and the arm, 56 triangles.
 */
export function lampPoleGeometry(head: Head, far = false): THREE.BufferGeometry {
  const b = new ModelBuilder();
  const { h, r, neck } = LAMP_BASE;
  const arm = lampArm(head);
  const armPath = Array.from({ length: 9 }, (_, k) => arm.curve.getPoint(k / 8));
  if (far) {
    b.add('base', cyl(0.15, r, h, 6, 0, 0, 0, true), 0xffffff, 0.5);
    b.add('pole', cyl(0.06, neck, 6.36 - h, 6, 0, h, 0, true));
    b.add('arm', sweep(armPath, arm.r, 4, { segments: 4, caps: false }));
    return b.build('lamp-pole-far');
  }
  // Foot, chamfer, the fluted bell (ten flutes on its waist), the moulding, the neck into the pole.
  const profile = [[r, 0], [r, 0.05], [0.165, 0.1], [0.132, 0.68], [0.145, 0.72], [0.145, 0.79], [neck, h]] as const;
  b.add('base', turned(profile, 10, (j, k) => (k >= 2 && k <= 3 && j % 2 === 1 ? 0.9 : 1)), 0xffffff, 0.5);
  // The access door on the pavement side of the bell, a raised panel.
  b.add('door', box(0.1, 0.2, 0.02, 0, 0.36, -0.148).rotateX(-0.06), 0xffffff, 0.44);
  b.add('pole', cyl(0.06, neck, 6.36 - h, 12, 0, h, 0, true));
  b.add('collar', cyl(0.082, 0.082, 0.06, 10, 0, 3.0, 0, true), 0xffffff, 0.8);
  b.add('collar', cyl(0.075, 0.075, 0.05, 10, 0, 5.62, 0, true), 0xffffff, 0.8);
  b.add('cap', new THREE.SphereGeometry(0.066, 8, 2, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 6.36, 0), 0xffffff, 0.85);
  b.add('arm', sweep(armPath, arm.r, 7, { segments: 10, caps: false }));
  // The brace, from the collar under the arm up to it, and a ring standing in its curve.
  const brace = [v3(0, 5.66, 0.06), v3(0, 5.86, 0.38), v3(0, 6.22, 0.6), v3(0, 6.6, 0.72)];
  b.add('arm', sweep(brace, 0.024, 4, { segments: 6, caps: false }), 0xffffff, 0.85);
  b.add('arm', new THREE.TorusGeometry(0.085, 0.017, 4, 10).rotateY(Math.PI / 2).translate(0, 6.08, 0.24), 0xffffff, 0.85);
  return b.build('lamp-pole');
}

/** The luminaire's plan and section along z: [z from the head point, half width, rise above the skirt]. */
const LAMP_SHELL: ReadonlyArray<readonly [number, number, number]> = [[-0.45, 0.09, 0.085], [-0.28, 0.18, 0.185], [0.02, 0.225, 0.2], [0.3, 0.18, 0.13], [0.45, 0.07, 0.05]];

/**
 * The luminaire: a housing that swells from where the arm enters to its widest over the lens and narrows to a rounded
 * nose, a raised spine down its top that catches the light, a light skirt round the lens, the arm's clamp and a
 * photocell on top. `far`: the housing alone on four sides a section and three sections, 24 triangles.
 */
export function lampHeadGeometry(head: Head, far = false): THREE.BufferGeometry {
  const { y, reach } = head;
  const b = new ModelBuilder();
  const shell = far ? [LAMP_SHELL[0]!, LAMP_SHELL[2]!, LAMP_SHELL[4]!] : LAMP_SHELL;
  const seg = far ? 4 : 12;
  const pos: number[] = [];
  const idx: number[] = [];
  for (const [z, w, up] of shell) {
    for (let j = 0; j <= seg; j++) {
      // Half a superellipse over the skirt, from one side round the top to the other, with the spine's crest on top.
      const a = (j / seg) * Math.PI;
      const c = Math.cos(a), s = Math.sin(a);
      pos.push(w * Math.sign(c) * Math.abs(c) ** 0.7, y + 0.045 + up * (0.9 * Math.abs(s) ** 0.8 + 0.1 * Math.abs(s) ** 16), reach + z);
    }
  }
  for (let i = 0; i < shell.length - 1; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * (seg + 1) + j, c = a + seg + 1;
      idx.push(a, a + 1, c, a + 1, c + 1, c);
    }
  }
  // Its two ends closed, each a fan from the middle of its foot.
  for (const [i, back] of [[0, true], [shell.length - 1, false]] as const) {
    const centre = pos.length / 3;
    pos.push(0, y + 0.045, reach + shell[i]![0]);
    for (let j = 0; j < seg; j++) {
      const a = i * (seg + 1) + j;
      if (back) idx.push(centre, a + 1, a);
      else idx.push(centre, a, a + 1);
    }
  }
  const dome = new THREE.BufferGeometry();
  dome.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  dome.setIndex(idx);
  dome.computeVertexNormals();
  b.add('head', dome);
  if (far) return b.build('lamp-head-far');
  // The skirt: a flat band round the lens at the housing's foot, outline in the shell's plan.
  const rim: THREE.Vector2[] = [];
  for (const [z, w] of shell) rim.push(new THREE.Vector2(w, z));
  for (const [z, w] of [...shell].reverse()) rim.push(new THREE.Vector2(-w, z));
  const skirt = new THREE.ExtrudeGeometry(new THREE.Shape(rim), { depth: 0.02, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, y + 0.045, reach);
  b.add('skirt', skirt, 0xd8dcdf, 1);
  b.add('clamp', new THREE.CylinderGeometry(0.062, 0.07, 0.14, 6).rotateX(Math.PI / 2).translate(0, y + 0.12, reach - 0.38), 0xffffff, 0.75);
  b.add('photocell', cyl(0.032, 0.038, 0.05, 6, 0, y + 0.235, reach - 0.1), 0x6a6e72);
  return b.build('lamp-head');
}

/**
 * The lamp's shadow caster (drawn only into the shadow map): the pole, arm and head as a few boxes and a six-sided
 * shaft, about 70 triangles for the drawn lamp's 500, so the 1,345 lamps cost the shadow pass little.
 */
export function lampShadowGeometry(head: Head): THREE.BufferGeometry {
  const { y, reach } = head;
  const b = new ModelBuilder();
  b.add('base', box(0.3, LAMP_BASE.h, 0.3, 0, LAMP_BASE.h / 2, 0));
  b.add('pole', cyl(0.06, LAMP_BASE.neck, 6.36 - LAMP_BASE.h, 6, 0, LAMP_BASE.h, 0, true));
  const { curve } = lampArm(head);
  const pts = [0, 1 / 3, 2 / 3, 1].map((t) => curve.getPoint(t));
  for (let k = 0; k < 3; k++) b.add('arm', beam(pts[k]!, pts[k + 1]!, 0.09));
  b.add('head', box(0.44, 0.19, 0.9, 0, y + 0.125, reach));
  return b.build('shadow-lamp');
}

/** The lens plate set in the head's underside: its underside is the head point. */
export function lampLensGeometry(head: Head): THREE.BufferGeometry {
  const { y, reach } = head;
  const g = box(0.26, 0.025, 0.56, 0, y + 0.0125, reach);
  g.name = 'lamp-lens';
  return g;
}

/** A face of a traffic signal in its frame: its centre and its turn about y (0 faces +z, the traffic the signal serves). */
export interface SignalFace {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly turn: number;
}

/**
 * A vehicle head: its three lenses `lens` m across and `gap` m apart, in a row across (red on the viewer's left) or down
 * (red on top). `back` when it is the back of an arm's head, facing the opposite approach, which shows what its own
 * signal does: the other axis's light is the same one.
 */
export interface SignalHead extends SignalFace {
  readonly across: boolean;
  readonly lens: number;
  readonly gap: number;
  readonly back?: boolean;
}

/**
 * A countdown: two digits `h` m tall and half as wide; `over` when it hangs over the road, from an arm or the span wire,
 * not on the pole. `back` is the face of an arm's countdown to the opposite approach, on the box of the front's.
 */
export interface SignalCount extends SignalFace {
  readonly h: number;
  readonly over?: boolean;
  readonly back?: boolean;
}

/** Where a signal's lit parts are: its vehicle heads, its countdowns and its walk heads. */
export interface SignalLayout {
  readonly heads: readonly SignalHead[];
  readonly counts: readonly SignalCount[];
  readonly walks: readonly SignalFace[];
}

/** A point `u` m to the right of a face as its viewer sees it, `v` m up and `d` m out of it, in the signal's frame. */
export function onFace(f: SignalFace, u: number, v: number, d = 0): [number, number, number] {
  const c = Math.cos(f.turn);
  const s = Math.sin(f.turn);
  return [f.x + u * c + d * s, f.y + v, f.z - u * s + d * c];
}

/** The centre of a head's lens k (0 red, 1 yellow, 2 green). */
export function lensAt(h: SignalHead, k: number): [number, number, number] {
  return h.across ? onFace(h, (k - 1) * h.gap, 0) : onFace(h, 0, (1 - k) * h.gap);
}

/**
 * Where a signal stands: on an avenue's approach a mast arm reaches over both its lanes with a head over each, on a
 * street's a bracket arm puts one over its lane, and at Les Collines County's junction a span wire hangs them (signalHeads.ts
 * signalStyle picks).
 */
export type SignalStyle = 'mast' | 'bracket' | 'span';

/** The head on the pole, facing the traffic it serves, its lenses where d98da7b put its bulbs. */
const NEAR_HEAD: SignalHead = { x: 0, y: 4.55, z: 0.21, turn: 0, across: false, lens: 0.22, gap: 0.33 };
/** Its countdown, under it. */
const NEAR_COUNT: SignalCount = { x: 0, y: 3.74, z: 0.17, turn: 0, h: 0.24 };
/**
 * The walk heads on the pole, 2.55 m up: one facing across the approach's own road (local -x), one across the road to
 * the approach's right (local -z, into the junction), each read by people at the far end of that crosswalk.
 */
const WALKS: readonly SignalFace[] = [{ x: -0.31, y: 2.55, z: 0.15, turn: -Math.PI / 2 }, { x: 0.15, y: 2.55, z: -0.31, turn: Math.PI }];
/**
 * The heads over the road hang with their centre this high in the signal's frame, their backplates' foot 7.07 m over the
 * road (the signal stands on the kerb), their tops 7.7 m over it: clear of the tallest vehicle by 3.9 m, and of every
 * chase camera at rest on its normal or far zoom with the view level (a bus's, the highest, is 6.9 m up at far zoom), so
 * none passes through one. A camera pulled down with orbitPitch can reach one for the moment it takes to ease back.
 */
const OVER_Y = 7.25;
const ARM_Y = 7.67;
const POLE_TOP = 8.25;
/** A head over the road: 30 cm lenses in a row, red on the driver's left; its face 12 cm in front of the arm it hangs from. */
const OVER: Omit<SignalHead, 'x'> = { y: OVER_Y, z: 0.12, turn: 0, across: true, lens: 0.3, gap: 0.38 };
/**
 * A mast arm's heads come back to back: the one for its own traffic faces it from 26 cm in front of the arm, its
 * twin for the opposite approach the other way from 26 cm behind, their backplates meeting over the arm.
 */
const OVER_Z = 0.26;
const overPair = (x: number): [SignalHead, SignalHead] => [{ ...OVER, x, z: OVER_Z }, { ...OVER, x, z: -OVER_Z, turn: Math.PI, back: true }];
/** How far in (local -x) from a city signal's pole the centre of the lane `k` lanes from the kerb lies, on a road `width` wide. */
const laneIn = (width: number, k: number) => -(width / 2 + PROP_INSET - LANE_W * (k + 0.5));

/**
 * Les Collines County's junction at Dry Creek, 16 m across: from each corner's wooden pole a span wire runs to the
 * junction's middle (local -SPAN_MID, -SPAN_MID), the four meeting there, and each approach's head hangs from its corner's
 * wire over the approach's inner lane, under its countdown, the backplate's foot 7.1 m over the road.
 */
const SPAN_MID = 8 + PROP_INSET;
const SPAN_TOP = 9.95;
/** Where the wire leaves the pole and where it meets the others, and how far it sags between. */
const SPAN_FROM = 9.65;
const SPAN_TO = 8.9;
const SPAN_SAG = 0.2;
/** The point the head hangs from: over the inner lane's middle, LANE_W / 2 from the centre line. */
const SPAN_AT = -SPAN_MID + LANE_W / 2;
const SPAN_HEAD: SignalHead = { x: SPAN_AT, y: 7.7, z: SPAN_AT + 0.12, turn: 0, across: false, lens: 0.25, gap: 0.34 };
/** A wooden pole is thicker than a steel one: its walk heads, and the head and countdown on it, stand a little further out. */
const SPAN_WALKS: readonly SignalFace[] = WALKS.map((w) => {
  const [x, y, z] = onFace(w, 0, 0, 0.04);
  return { x, y, z, turn: w.turn };
});
/** The head on the pole serves the lanes on its side of the approach, the outer one of a highway's two; the countdown under it. */
const SPAN_POLE_HEAD: SignalHead = { ...NEAR_HEAD, z: NEAR_HEAD.z + 0.04 };
const SPAN_POLE_COUNT: SignalCount = { ...NEAR_COUNT, z: NEAR_COUNT.z + 0.04 };
/** Its countdown over the inner lane, above the head hanging from the wire. */
const SPAN_COUNT: SignalCount = { x: SPAN_AT, y: 8.45, z: SPAN_AT + 0.08, turn: 0, h: 0.3, over: true };

/** The span wire's height at `s` (0 at the pole, 1 at the junction's middle). */
function spanY(s: number): number {
  return SPAN_FROM + (SPAN_TO - SPAN_FROM) * s - SPAN_SAG * 4 * s * (1 - s);
}

/** A mast arm's heads, over each of its lanes, front and back. */
const MAST_HEADS = [0, 1].map((k) => overPair(laneIn(AVENUE_W, k)));
/** The countdown between a mast arm's two heads, its two faces on one box. */
const MAST_COUNT: Omit<SignalCount, 'z'> = { x: (laneIn(AVENUE_W, 0) + laneIn(AVENUE_W, 1)) / 2, y: OVER_Y + 0.04, turn: 0, h: 0.4, over: true };

const SIGNAL_LAYOUTS: Readonly<Record<SignalStyle, SignalLayout>> = {
  mast: {
    heads: [NEAR_HEAD, ...MAST_HEADS.map(([front]) => front), ...MAST_HEADS.map(([, back]) => back)],
    counts: [NEAR_COUNT, { ...MAST_COUNT, z: 0.08 }, { ...MAST_COUNT, z: -0.08, turn: Math.PI, back: true }],
    walks: WALKS,
  },
  bracket: {
    heads: [NEAR_HEAD, { ...OVER, x: laneIn(STREET_W, 0) }],
    counts: [NEAR_COUNT, { x: laneIn(STREET_W, 0) + 1.05, y: OVER_Y + 0.04, z: 0.08, turn: 0, h: 0.4, over: true }],
    walks: WALKS,
  },
  span: { heads: [SPAN_POLE_HEAD, SPAN_HEAD], counts: [SPAN_POLE_COUNT, SPAN_COUNT], walks: SPAN_WALKS },
};

/** Where a signal of this style has its lit parts. */
export function signalLayout(style: SignalStyle): SignalLayout {
  return SIGNAL_LAYOUTS[style];
}

/** How far each arm's style reaches over the road (local -x) from the pole: out past the middle of its farthest lane, to hang its last head from. */
export const ARM_REACH: Readonly<Record<'mast' | 'bracket', number>> = { mast: -laneIn(AVENUE_W, 0) + 0.7, bracket: -laneIn(STREET_W, 0) + 0.75 };

const POLE = 0x7e807c;
const HOUSING = 0x1b1c1e;
const BACKPLATE = 0x141516;
/** The retroreflective tape round a backplate's edge. */
const BORDER = 0xe0c450;

/** A box `w` wide (to the viewer's right), `h` tall and `d` deep on a face, centred `u` right and `v` up of it, its front `out` m out of it. */
function faceBox(f: SignalFace, w: number, h: number, d: number, u = 0, v = 0, out = 0): THREE.BufferGeometry {
  const [x, y, z] = onFace(f, u, v, out - d / 2);
  return new THREE.BoxGeometry(w, h, d).rotateY(f.turn).translate(x, y, z);
}

/** A backplate `w` by `h` behind a face, `back` m behind it, with a thin reflective border. */
function backplate(b: ModelBuilder, f: SignalFace, w: number, h: number, back: number, u = 0, v = 0): void {
  b.add('backplate', faceBox(f, w, h, 0.02, u, v, -back), BACKPLATE);
  const t = 0.035;
  for (const s of [-1, 1]) {
    b.add('border', faceBox(f, w, t, 0.004, u, v + s * (h - t) / 2, -back + 0.004), BORDER);
    b.add('border', faceBox(f, t, h - 2 * t, 0.004, u + s * (w - t) / 2, v, -back + 0.004), BORDER);
  }
}

/** A vehicle head: housing, backplate, a rimmed lens hole under a tunnel visor (open below) for each lens. */
function vehicleHead(b: ModelBuilder, h: SignalHead): void {
  const long = 3 * h.gap;
  const [w, tall] = h.across ? [long, h.lens + 0.12] : [h.lens + 0.14, long];
  // Three sections bolted end to end, each with its door standing proud of it and the seam open between.
  b.add('head', faceBox(h, w - 0.03, tall - 0.03, 0.22, 0, 0, -0.012), HOUSING, 0.8);
  for (const k of [-1, 0, 1]) {
    const at = k * h.gap;
    const [dw, dh] = h.across ? [h.gap - 0.014, tall] : [w, h.gap - 0.014];
    b.add('door', faceBox(h, dw, dh, 0.13, h.across ? at : 0, h.across ? 0 : at), HOUSING, 1.15);
    // The hinges show on the head at the pole; those over the road hang too high.
    if (!h.across) for (const e of [-1, 1]) b.add('hinge', faceBox(h, 0.03, 0.03, 0.05, w / 2 + 0.008, at + e * h.gap * 0.28, -0.03), HOUSING, 1.4);
  }
  // The head on the pole keeps a narrow plate, as d98da7b's did.
  const [bw, bh] = h.across ? [w + 0.24, tall + 0.24] : [w + 0.06, tall + 0.16];
  backplate(b, h, bw, bh, 0.24);
  const r = h.lens / 2;
  for (let k = 0; k < 3; k++) {
    const [x, y, z] = lensAt(h, k);
    b.add('lens', new THREE.RingGeometry(r, r + 0.02, 16).translate(0, 0, 0.003).rotateY(h.turn).translate(x, y, z), 0x2b2d30);
    const visor = new THREE.CylinderGeometry(r + 0.03, r + 0.03, r * 1.5, 12, 1, true, Math.PI / 4, Math.PI * 1.5).rotateX(Math.PI / 2).translate(0, 0, r * 0.75);
    for (const g of [visor, flipped(visor)]) b.add('visor', g.rotateY(h.turn).translate(x, y, z), HOUSING);
  }
}

/** A countdown's box: its two digits' face under a hood (the back face of a box takes its front's housing, and a hood). */
function countBox(b: ModelBuilder, c: SignalCount): void {
  const [w, h] = [c.h * 1.5, c.h * 1.4];
  if (!c.back) b.add('count', faceBox(c, w, h, 0.16), HOUSING);
  b.add('count', faceBox(c, w, 0.02, c.h * 0.3, 0, h / 2 - 0.01, c.h * 0.3), HOUSING);
}

/**
 * A walk head, a 16 inch one: its box (the figure on the viewer's left, two digits on the right) under a hood, clamped to
 * the pole; the figure on it is 0.30 m tall and the digits 0.23 m (signalHeads.ts signalQuads).
 */
function walkHead(b: ModelBuilder, f: SignalFace): void {
  b.add('walk', faceBox(f, 0.7, 0.42, 0.16), HOUSING);
  b.add('walk', faceBox(f, 0.7, 0.02, 0.1, 0, 0.2, 0.1), HOUSING);
  b.add('clamp', faceBox(f, 0.12, 0.12, 0.06, 0, 0, -0.16), POLE, 0.85);
}

/** The pole every city signal stands on: a cast base and collar, the tapered shaft and its cap. */
function signalPole(b: ModelBuilder): void {
  // A square plate on a bed of grout, held by four anchor bolts with their nuts and washers; the shaft welded to it.
  b.add('grout', cyl(0.3, 0.33, 0.035, 4).rotateY(Math.PI / 4), 0x8d8a82);
  b.add('base', box(0.42, 0.035, 0.42, 0, 0.0525, 0), POLE, 0.85);
  for (const [x, z] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) {
    b.add('bolt', cyl(0.032, 0.032, 0.03, 6, x * 0.165, 0.07, z * 0.165), POLE, 0.6);
    b.add('bolt', cyl(0.014, 0.014, 0.06, 6, x * 0.165, 0.09, z * 0.165), POLE, 0.7);
  }
  b.add('base', cyl(0.166, 0.185, 0.03, 16, 0, 0.07, 0, true), POLE, 0.75);
  b.add('pole', cyl(0.12, 0.16, POLE_TOP - 0.07, 16, 0, 0.07, 0, true), POLE);
  // The hand hole's cover near the foot, on the side away from the traffic, and its screws.
  b.add('cover', box(0.12, 0.22, 0.02, 0, 0.5, -0.155), POLE, 0.88);
  for (const y of [0.42, 0.58]) b.add('bolt', box(0.018, 0.018, 0.01, 0, y, -0.168), POLE, 0.5);
  // The walkers' button under its plate, at the height of a hand, facing the kerb.
  b.add('button', box(0.03, 0.34, 0.2, 0.165, 1.24, 0), 0xe8e6dc);
  b.add('button', box(0.012, 0.09, 0.15, 0.178, 1.33, 0), 0x17191b);
  b.add('button', box(0.07, 0.13, 0.11, 0.18, 1.12, 0), 0xd9a51c);
  b.add('button', new THREE.CylinderGeometry(0.028, 0.028, 0.02, 10).rotateZ(Math.PI / 2).translate(0.222, 1.12, 0), POLE, 1.3);
  b.add('cap', new THREE.SphereGeometry(0.125, 12, 3, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, POLE_TOP, 0), POLE, 0.9);
}

const WOOD_POLE = 0x5e4a36;

/**
 * Dry Creek's corner (SPAN_MID): the wooden pole with its head and countdown, its half of the span wire, and its
 * approach's head and countdown hanging from it.
 */
function spanWire(b: ModelBuilder): void {
  b.add('pole', cyl(0.15, 0.19, SPAN_TOP, 10, 0, 0, 0, true), WOOD_POLE);
  b.add('cap', cyl(0.16, 0.16, 0.04, 10, 0, SPAN_TOP, 0), WOOD_POLE, 0.8);
  b.add('clamp', cyl(0.2, 0.2, 0.12, 10, 0, SPAN_FROM - 0.06, 0), POLE, 0.8);
  const wire = new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, k) => v3((-SPAN_MID * k) / 8, spanY(k / 8), (-SPAN_MID * k) / 8)));
  b.add('wire', new THREE.TubeGeometry(wire, 16, 0.016, 4), 0x26282b);
  b.add('wire', new THREE.SphereGeometry(0.06, 6, 4).translate(-SPAN_MID, SPAN_TO, -SPAN_MID), 0x26282b);
  vehicleHead(b, SPAN_POLE_HEAD);
  countBox(b, SPAN_POLE_COUNT);
  vehicleHead(b, SPAN_HEAD);
  countBox(b, SPAN_COUNT);
  // Under the wire, the countdown box on a hanger and the head under it.
  const count = SPAN_COUNT;
  const top = count.y + count.h * 0.7;
  b.add('hanger', box(0.04, spanY(-SPAN_AT / SPAN_MID) - top, 0.04, SPAN_AT, (spanY(-SPAN_AT / SPAN_MID) + top) / 2, SPAN_AT), HOUSING);
  const head = SPAN_HEAD.y + 1.5 * SPAN_HEAD.gap;
  b.add('hanger', box(0.04, count.y - count.h * 0.7 - head, 0.04, SPAN_AT, (count.y - count.h * 0.7 + head) / 2, SPAN_AT), HOUSING);
}

/**
 * A traffic signal of `style` (SignalStyle): its pole, the head on it with its countdown, its walk heads and, for an arm
 * over the road, the arm with its tie rod, the heads hanging from it and their countdown, all where signalLayout puts
 * their lit parts.
 */
export function signalGeometry(style: SignalStyle): THREE.BufferGeometry {
  const layout = SIGNAL_LAYOUTS[style];
  const b = new ModelBuilder();
  // A pole's second walk head faces the road to its approach's right, which a T junction may not have: the instances
  // there collapse it (props.ts buildSignals).
  const walks = () => layout.walks.forEach((w, k) => (k === 1 ? b.spare(() => walkHead(b, w)) : walkHead(b, w)));
  if (style === 'span') {
    spanWire(b);
    walks();
    return b.build('signal-span');
  }
  signalPole(b);
  const reach = ARM_REACH[style];
  b.add('arm', new THREE.CylinderGeometry(0.055, 0.085, reach, 10).rotateZ(Math.PI / 2).translate(-reach / 2, ARM_Y, 0), POLE);
  b.add('arm', cyl(0.165, 0.165, 0.34, 16, 0, ARM_Y - 0.17, 0), POLE, 0.9);
  // The arm's flange bolted to the pole's, the slip joint half way out and the cap on its end.
  b.add('arm', box(0.03, 0.3, 0.3, -0.185, ARM_Y, 0), POLE, 0.85);
  b.add('arm', box(0.03, 0.3, 0.3, -0.225, ARM_Y, 0), POLE, 0.95);
  for (const [y, z] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) b.add('bolt', new THREE.CylinderGeometry(0.02, 0.02, 0.1, 6).rotateZ(Math.PI / 2).translate(-0.21, ARM_Y + y * 0.115, z * 0.115), POLE, 0.6);
  b.add('arm', new THREE.CylinderGeometry(0.078, 0.078, 0.12, 10).rotateZ(Math.PI / 2).translate(-reach * 0.5, ARM_Y, 0), POLE, 0.85);
  b.add('arm', new THREE.CylinderGeometry(0.062, 0.062, 0.03, 10).rotateZ(Math.PI / 2).translate(-reach, ARM_Y, 0), POLE, 0.7);
  b.add('arm', bar(v3(0, POLE_TOP - 0.08, 0), v3(-reach / 2, ARM_Y + 0.05, 0), 0.025), POLE, 0.9);
  for (const h of layout.heads) {
    vehicleHead(b, h);
    if (h.across && !h.back) for (const u of [-0.4, 0.4]) b.add('hanger', box(0.05, ARM_Y - h.y - 0.2, 0.05, h.x + u, (ARM_Y + h.y + 0.2) / 2, 0), HOUSING);
  }
  for (const c of layout.counts) {
    countBox(b, c);
    if (c.over && !c.back) b.add('hanger', box(0.05, ARM_Y - c.y - c.h * 0.7, 0.05, c.x, (ARM_Y + c.y + c.h * 0.7) / 2, 0), HOUSING);
  }
  walks();
  return b.build(`signal-${style}`);
}

/**
 * The same signal past LOD_FAR: its pole, arm and rod in a few sides, each head one box on its plate and each countdown a
 * box; the lit lenses over them are drawn apart (props.ts buildSignals). A tenth of the triangles or less.
 */
export function signalFarGeometry(style: SignalStyle): THREE.BufferGeometry {
  const layout = SIGNAL_LAYOUTS[style];
  const b = new ModelBuilder();
  if (style === 'span') spanWire(b);
  else {
    const reach = ARM_REACH[style];
    b.add('base', box(0.42, 0.07, 0.42, 0, 0.035, 0), POLE, 0.85);
    b.add('pole', cyl(0.12, 0.16, POLE_TOP - 0.07, 6, 0, 0.07, 0, true), POLE);
    b.add('arm', new THREE.CylinderGeometry(0.055, 0.085, reach, 5, 1, true).rotateZ(Math.PI / 2).translate(-reach / 2, ARM_Y, 0), POLE);
    for (const h of layout.heads) {
      const long = 3 * h.gap;
      const [w, tall] = h.across ? [long, h.lens + 0.12] : [h.lens + 0.14, long];
      b.add('head', faceBox(h, w, tall, 0.24), HOUSING);
      backplate(b, h, w + (h.across ? 0.24 : 0.06), tall + (h.across ? 0.24 : 0.16), 0.24);
    }
    for (const c of layout.counts) if (!c.back) b.add('count', faceBox(c, c.h * 1.5, c.h * 1.4, 0.16), HOUSING);
  }
  layout.walks.forEach((w, k) => {
    const add = () => b.add('walk', faceBox(w, 0.7, 0.42, 0.16), HOUSING);
    if (k === 1) b.spare(add);
    else add();
  });
  return b.build(`signal-${style}-far`);
}

/** A fire hydrant: base flange, barrel, top ring, bonnet with its operating nut, two hose nozzles with caps and a pumper. */
export function hydrantGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  // Red paint; the caps and the nut bare metal, a second tone (the material is white, so these are the colours).
  const red = 0xc0281c;
  b.add('base', cyl(0.19, 0.2, 0.07, 12, 0, 0, 0, true), red, 0.8);
  b.add('body', cyl(0.15, 0.16, 0.5, 12, 0, 0.07, 0, true), red);
  b.add('ring', cyl(0.175, 0.175, 0.045, 12, 0, 0.55, 0), red, 0.85);
  b.add('bonnet', new THREE.SphereGeometry(0.15, 12, 3, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.95, 1).translate(0, 0.58, 0), red);
  b.add('nut', cyl(0.035, 0.04, 0.08, 5, 0, 0.72, 0), 0xb0aea8);
  for (const s of [-1, 1]) {
    b.add('nozzle', new THREE.CylinderGeometry(0.05, 0.055, 0.08, 8, 1, true).rotateZ(Math.PI / 2).translate(s * 0.19, 0.38, 0), red, 0.9);
    b.add('cap', new THREE.CylinderGeometry(0.065, 0.065, 0.04, 6).rotateZ(Math.PI / 2).translate(s * 0.25, 0.38, 0), 0xd8d4c8);
  }
  b.add('nozzle', new THREE.CylinderGeometry(0.06, 0.065, 0.05, 8, 1, true).rotateX(Math.PI / 2).translate(0, 0.33, 0.175), red, 0.9);
  b.add('cap', new THREE.CylinderGeometry(0.075, 0.075, 0.035, 6).rotateX(Math.PI / 2).translate(0, 0.33, 0.215), 0xd8d4c8);
  return b.build('hydrant');
}

const WOOD = 0x9a6a3e;
const IRON = 0x2b2d31;

/** The bench's seat: the top of its slats (m) and their front and back edges (local z), where a sitter's weight goes. */
export const BENCH_SEAT = { top: 0.4625, front: 0.145, back: -0.205 } as const;

/**
 * A park bench: five seat slats and three back slats, each a wooden board with the edges of its face taken off and a
 * tone of its own, on two cast-iron sides (a front leg that curls up into the armrest's support, a back leg that sweeps
 * up the back), joined by the seat rail, with a stretcher between the sides. The seat is where BENCH_SEAT says, as the
 * d98da7b bench's was.
 */
export function benchGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  const { top, front, back } = BENCH_SEAT;
  const t = 0.035;
  const gap = 0.012;
  const n = 5;
  const deep = (front - back - gap * (n - 1)) / n;
  const tones = [0.88, 1.0, 0.93, 1.05, 0.9];
  // A board 1.8 m long, the two edges of its face (+y of the shape) taken off 7 mm.
  const board = (w: number, h: number) => {
    const c = 0.007;
    const shape = new THREE.Shape([new THREE.Vector2(-w / 2, -h / 2), new THREE.Vector2(w / 2, -h / 2), new THREE.Vector2(w / 2, h / 2 - c), new THREE.Vector2(w / 2 - c, h / 2), new THREE.Vector2(-w / 2 + c, h / 2), new THREE.Vector2(-w / 2, h / 2 - c)]);
    return new THREE.ExtrudeGeometry(shape, { depth: 1.8, bevelEnabled: false }).translate(0, 0, -0.9).rotateY(Math.PI / 2);
  };
  for (let k = 0; k < n; k++) b.add('slat', board(deep, t).translate(0, top - t / 2, back + deep / 2 + k * (deep + gap)), WOOD, tones[k]!);
  // The back leans 14 degrees, its slats' faces to the sitter.
  const lean = 0.25;
  [0.6, 0.73, 0.86].forEach((y, i) => b.add('slat', board(0.085, 0.028).rotateX(Math.PI / 2 - 0.24).translate(0, y, -0.19 - (y - 0.5) * lean), WOOD, tones[(i + 2) % n]! * 0.97));
  for (const x of [-0.78, 0.78]) {
    const frontLeg = [v3(x, 0, 0.16), v3(x, 0.3, 0.13), v3(x, 0.52, 0.11), v3(x, 0.66, 0.15)];
    const backLeg = [v3(x, 0, -0.2), v3(x, 0.32, -0.16), v3(x, 0.6, -0.21), v3(x, 0.95, -0.285)];
    for (const path of [frontLeg, backLeg]) b.add('leg', sweep(path, 0.024, 4, { segments: 4, caps: false }), IRON);
    b.add('foot', box(0.06, 0.02, 0.09, x, 0.01, 0.16), IRON);
    b.add('foot', box(0.06, 0.02, 0.09, x, 0.01, -0.2), IRON);
    b.add('frame', box(0.045, 0.04, 0.4, x, 0.415, -0.02), IRON);
    b.add('armrest', box(0.06, 0.035, 0.42, x, 0.665, -0.01), IRON);
  }
  b.add('frame', box(1.56, 0.03, 0.03, 0, 0.12, -0.02), IRON);
  return b.build('bench');
}

/** A litter bin: base ring, ribbed body, rolled rim and a domed lid with its slot. */
export function binGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  // A green body in vertical slats; the base, rim and lid a charcoal casting (the material is white).
  const green = 0x1e4d2b;
  const cast = 0x2a2d31;
  b.add('base', cyl(0.25, 0.26, 0.06, 12, 0, 0, 0, true), cast, 0.9);
  b.add('body', cyl(0.27, 0.25, 0.82, 12, 0, 0.06, 0, true), green, 0.8);
  for (let i = 0; i < 12; i++) {
    const a = ((i + 0.5) / 12) * Math.PI * 2;
    b.add('rib', box(0.07, 0.76, 0.02).rotateY(a).translate(Math.sin(a) * 0.268, 0.47, Math.cos(a) * 0.268), green, 1.05);
  }
  b.add('band', cyl(0.275, 0.275, 0.04, 12, 0, 0.14, 0, true), cast);
  b.add('rim', new THREE.TorusGeometry(0.278, 0.025, 3, 12).rotateX(Math.PI / 2).translate(0, 0.885, 0), cast, 1.1);
  b.add('lid', new THREE.SphereGeometry(0.27, 12, 3, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.4, 1).translate(0, 0.89, 0), cast, 1.2);
  b.add('slot', box(0.24, 0.05, 0.04, 0, 0.93, 0.21), 0x111111);
  return b.build('bin');
}

/** A short street or mooring bollard with a rounded cap and a light band. */
export function bollardGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  b.add('post', cyl(0.13, 0.15, 0.42, 12), 0x3a3d42);
  b.add('band', cyl(0.135, 0.135, 0.05, 12, 0, 0.3, 0), 0xd9c35a);
  b.add('cap', new THREE.SphereGeometry(0.19, 12, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.5, 1).translate(0, 0.42, 0), 0x2e3135);
  return b.build('bollard');
}

/**
 * A site sign's metalwork round its plate (the plate, `w` x `h` and 8 cm thick with its bottom edge at `bottom`, is
 * drawn by SiteView with its printed face to +z and a plain back): two round posts behind it on base flanges with
 * domed caps, clamps, and a rim framing the plate's outer edges, clear of the print.
 */
export function signFrameGeometry(w: number, h: number, bottom: number): THREE.BufferGeometry {
  const b = new ModelBuilder();
  const top = bottom + h;
  const rim = 0.03;
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - 0.1);
    b.add('base', cyl(0.055, 0.06, 0.03, 10, x, 0, -0.06), 0xffffff, 0.8);
    b.add('post', cyl(0.045, 0.045, top, 10, x, 0, -0.06, true));
    b.add('cap', new THREE.SphereGeometry(0.045, 10, 3, 0, Math.PI * 2, 0, Math.PI / 2).translate(x, top, -0.06), 0xffffff, 0.9);
    b.add('clamp', box(0.13, 0.05, 0.03, x, bottom + 0.12, -0.055), 0xffffff, 0.75);
    b.add('clamp', box(0.13, 0.05, 0.03, x, top - 0.12, -0.055), 0xffffff, 0.75);
  }
  b.add('frame', box(w + 2 * rim, rim, 0.1, 0, top + rim / 2, 0), 0xffffff, 0.85);
  b.add('frame', box(w + 2 * rim, rim, 0.1, 0, bottom - rim / 2, 0), 0xffffff, 0.85);
  for (const s of [-1, 1]) b.add('frame', box(rim, h, 0.1, s * (w / 2 + rim / 2), bottom + h / 2, 0), 0xffffff, 0.85);
  return b.build('sign-frame');
}

/** A 2.4 m run of deck railing (centred on its post): a post, a top rail and a mid rail, along local x. */
export const RAIL_RUN = 2.4;
export function railGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  b.add('post', box(0.09, 1.05, 0.09, 0, 0.525, 0), 0xe8e4da, 0.92);
  b.add('post', box(0.12, 0.04, 0.12, 0, 1.07, 0), 0xe8e4da, 0.85);
  b.add('rail', box(RAIL_RUN, 0.06, 0.07, 0, 1.0, 0), 0xe8e4da);
  b.add('rail', box(RAIL_RUN, 0.04, 0.04, 0, 0.55, 0), 0xe8e4da, 0.9);
  return b.build('rail');
}

// ---------------------------------------------------------------------------------------------------------------------
// Beach and yard dressing

/** A beach umbrella: a canopy of eight cloth panels bellied between its ribs, two tones by turns, over a scalloped valance and a wooden pole; `far`, a panel to each rib gap. */
export function umbrellaGeometry(far = false): THREE.BufferGeometry {
  const b = new ModelBuilder();
  b.add('pole', cyl(0.02, 0.024, 2.4, far ? 3 : 8), 0x9a7750);
  const seg = 8;
  const steps = far ? 1 : 4;
  const rings: ReadonlyArray<readonly [number, number]> = far ? [[0.03, 2.4], [0.82, 2.18], [1.14, 1.97]] : [[0.03, 2.4], [0.42, 2.33], [0.82, 2.18], [1.14, 1.97]];
  for (let i = 0; i < seg; i++) {
    const pos: number[] = [];
    const at = (r: number, y: number, t: number): THREE.Vector3 => {
      const a = ((i + t) / seg) * Math.PI * 2;
      // The cloth sags between two ribs, more towards the rim.
      const sag = Math.sin(t * Math.PI) * r;
      return v3(Math.sin(a) * r * (1 - 0.035 * Math.sin(t * Math.PI)), y - 0.045 * sag * sag, Math.cos(a) * r * (1 - 0.035 * Math.sin(t * Math.PI)));
    };
    const quad = (p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3, s: THREE.Vector3): void => {
      for (const v of [p, q, r, p, r, s]) pos.push(v.x, v.y, v.z);
    };
    for (let k = 0; k < steps; k++) {
      const t0 = k / steps, t1 = (k + 1) / steps;
      for (let j = 0; j + 1 < rings.length; j++) {
        const [r1, y1] = rings[j + 1]!;
        const [r0, y0] = rings[j]!;
        quad(at(r1, y1, t0), at(r1, y1, t1), at(r0, y0, t1), at(r0, y0, t0));
      }
      const [r, y] = rings[rings.length - 1]!;
      const hang = (t: number): THREE.Vector3 => at(r, y, t).setY(at(r, y, t).y - 0.09 - 0.05 * Math.sin(t * Math.PI));
      quad(hang(t0), hang(t1), at(r, y, t1), at(r, y, t0));
    }
    const raw = new THREE.BufferGeometry();
    raw.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    // The cloth curves smoothly between its ribs.
    const g = mergeVertices(raw);
    g.computeVertexNormals();
    const tone = i % 2 ? 1 : 0.72;
    b.add('canopy', g.clone(), 0xffffff, tone);
    b.add('canopy', flipped(g), 0xffffff, tone * 0.62);
  }
  if (!far) b.add('finial', new THREE.SphereGeometry(0.028, 8, 5).translate(0, 2.42, 0), 0x9a7750);
  return b.build('umbrella');
}

/** A towel thrown down on the sand: it lies in folds, striped across, paler at its hems; `far`, flat. */
export function towelGeometry(far = false): THREE.BufferGeometry {
  const b = new ModelBuilder();
  const n = 14;
  const lie = (x: number, z: number): number => 0.014 + 0.012 * Math.sin(x * 7 + z * 3.1) + 0.01 * Math.sin(z * 9.3 - x * 4) + 0.012 * Math.max(0, Math.sin(x * 3.1 - z * 5.7)) ** 3;
  for (let k = 0; k < n; k++) {
    const g = new THREE.PlaneGeometry(0.84, 1.72 / n, far ? 1 : 10, 1).rotateX(-Math.PI / 2).translate(0, 0, -0.86 + ((k + 0.5) * 1.72) / n);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      p.setXYZ(i, x + 0.02 * Math.sin(z * 4.1), Math.max(0.004, lie(x, z)), z + 0.02 * Math.sin(x * 5.3));
    }
    g.computeVertexNormals();
    b.add('towel', g, 0xffffff, k === 0 || k === n - 1 ? 1.25 : k % 4 < 2 ? 0.95 : 0.55);
  }
  return b.build('towel');
}

/** Its seat is a bench's height (sim/streetLife.ts BENCH_SIT): people sit on its foot. */
export function loungerGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  const frame = 0xe9e7e2;
  for (const x of [-0.3, 0.3]) {
    b.add('frame', beam(v3(x, 0.42, -0.85), v3(x, 0.42, 0.55), 0.04), frame);
    b.add('frame', beam(v3(x, 0.42, 0.55), v3(x, 0.97, 1.0), 0.04), frame);
    for (const z of [-0.8, 0.45]) b.add('leg', beam(v3(x, 0, z), v3(x, 0.42, z), 0.04), frame);
  }
  for (let k = 0; k < 7; k++) b.add('slat', box(0.56, 0.025, 0.16, 0, 0.45, -0.78 + k * 0.2), 0xffffff, 0.95);
  for (let k = 0; k < 3; k++) {
    const t = (k + 0.5) / 3;
    b.add('slat', box(0.56, 0.025, 0.16, 0, 0.45 + t * 0.53, 0.58 + t * 0.42).rotateX(0), 0xffffff, 0.95);
  }
  return b.build('lounger');
}

export function lifeguardGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  const white = 0xf2efe6;
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) b.add('leg', beam(v3(x * 1.05, 0, z * 1.05), v3(x * 0.9, 2.0, z * 0.9), 0.12), white);
  b.add('brace', beam(v3(-1.0, 0.6, -1.0), v3(1.0, 1.6, -1.0), 0.06), white, 0.9);
  b.add('brace', beam(v3(-1.0, 1.6, 1.0), v3(1.0, 0.6, 1.0), 0.06), white, 0.9);
  b.add('deck', box(2.6, 0.12, 2.6, 0, 2.06, 0), 0xc9b48c);
  b.add('hut', box(1.9, 1.5, 1.7, 0, 2.87, -0.25), 0x8fa8b0);
  // Clapboards: each course's lip throws a line of shade.
  for (let k = 0; k < 9; k++) b.add('hut', box(1.94, 0.02, 1.74, 0, 2.2 + k * 0.165, -0.25), 0xa9bfc5);
  for (const [x, z] of [[-0.95, -1.1], [0.95, -1.1], [-0.95, 0.6], [0.95, 0.6]] as const) b.add('hut', box(0.1, 1.5, 0.1, x, 2.87, z), white);
  b.add('window', box(1.5, 0.55, 0.02, 0, 3.1, 0.61), 0x29384a);
  b.add('roof', new THREE.ConeGeometry(1.75, 0.55, 4).rotateY(Math.PI / 4).translate(0, 3.9, -0.25), 0x6f6c66);
  b.add('rail', box(2.6, 0.06, 0.06, 0, 3.0, 1.27), white);
  for (const x of [-1.27, 1.27]) b.add('rail', box(0.06, 0.06, 2.6, x, 3.0, 0), white);
  for (let k = 0; k < 7; k++) b.add('ramp', box(0.9, 0.05, 0.3, 0, 0.3 * k, 1.5 + (6 - k) * 0.28), 0xc9b48c);
  b.add('ramp', beam(v3(-0.45, 0, 3.3), v3(-0.45, 2.0, 1.3), 0.06), white);
  b.add('ramp', beam(v3(0.45, 0, 3.3), v3(0.45, 2.0, 1.3), 0.06), white);
  return b.build('lifeguard');
}

/** A beach volleyball net, 9 m between its posts along local x. */
export function volleyballGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  for (const x of [-4.6, 4.6]) b.add('post', cyl(0.05, 0.06, 2.55, 8, x, 0, 0), 0xe9e7e2);
  b.add('net', box(9.1, 0.9, 0.012, 0, 2.0, 0), 0x2b2b2b);
  b.add('tape', box(9.1, 0.06, 0.02, 0, 2.43, 0), 0xffffff);
  b.add('ball', new THREE.SphereGeometry(0.11, 10, 6).translate(1.2, 0.11, 1.6), 0xf4e6a8);
  return b.build('volleyball');
}

export function surfboardGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  // Stood up in the sand, leaning back a little.
  b.add('board', new THREE.SphereGeometry(1, 12, 6).scale(0.27, 1.05, 0.045).translate(0, 0.95, 0).rotateX(-0.12), 0xffffff);
  b.add('stripe', new THREE.SphereGeometry(1, 10, 4).scale(0.05, 0.9, 0.05).translate(0, 0.98, 0).rotateX(-0.12), 0x1d2a3a);
  return b.build('surfboard');
}

/** A 2 m run of white picket fence along local x: a post with a capped top, two rails and eight pointed pickets 2 cm thick. */
export const FENCE_RUN = 2;
export function fenceGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  const white = 0xf3f1ea;
  b.add('post', box(0.08, 1.0, 0.08, -FENCE_RUN / 2 + 0.04, 0.5, 0), white, 0.92);
  b.add('post', new THREE.ConeGeometry(0.065, 0.06, 4, 1).rotateY(Math.PI / 4).translate(-FENCE_RUN / 2 + 0.04, 1.03, 0), white, 0.88);
  for (const y of [0.32, 0.78]) b.add('rail', box(FENCE_RUN, 0.07, 0.022, 0, y, -0.03), white, 0.86);
  const picket = new THREE.Shape();
  picket.moveTo(-0.0375, 0);
  picket.lineTo(0.0375, 0);
  picket.lineTo(0.0375, 0.86);
  picket.lineTo(0, 0.95);
  picket.lineTo(-0.0375, 0.86);
  picket.closePath();
  const board = new THREE.ExtrudeGeometry(picket, { depth: 0.02, bevelEnabled: false }).translate(0, 0, -0.01);
  for (let k = 0; k < 8; k++) b.add('picket', board.clone().translate(-FENCE_RUN / 2 + 0.17 + k * 0.235, 0, 0), white, k % 3 === 1 ? 0.96 : 1);
  board.dispose();
  return b.build('fence');
}

/**
 * The fence run a far batch draws (PropsView's distance level): flat boards seen from both sides, a box post, two rails and
 * eight pointed pickets, 68 triangles to the near run's 172. A fence is a few pixels' width past 65 m, and the
 * 835 runs of the yards were 87,000 triangles more than before the boards had thickness on every tier.
 */
export function fenceFarGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  const white = 0xf3f1ea;
  const board = (part: string, g: THREE.BufferGeometry, shade: number) => {
    b.add(part, g.clone(), white, shade);
    b.add(part, flipped(g), white, shade * 0.9);
  };
  b.add('post', box(0.08, 1.0, 0.08, -FENCE_RUN / 2 + 0.04, 0.5, 0), white, 0.92);
  for (const y of [0.32, 0.78]) board('rail', new THREE.PlaneGeometry(FENCE_RUN, 0.07).translate(0, y, -0.025), 0.86);
  const picket = new THREE.Shape();
  picket.moveTo(-0.0375, 0);
  picket.lineTo(0.0375, 0);
  picket.lineTo(0.0375, 0.86);
  picket.lineTo(0, 0.95);
  picket.lineTo(-0.0375, 0.86);
  picket.closePath();
  for (let k = 0; k < 8; k++) board('picket', new THREE.ShapeGeometry(picket).translate(-FENCE_RUN / 2 + 0.17 + k * 0.235, 0, 0), 1);
  return b.build('fence-far');
}

/** A kerbside mailbox: a post on a foot, an arm under the box, the rounded box with its door at the front (+z) and the flag. */
export function mailboxGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  b.add('post', box(0.08, 1.0, 0.08, 0, 0.5, 0), 0x6b4a2b);
  b.add('post', box(0.14, 0.04, 0.14, 0, 0.02, 0), 0x5a3e24);
  b.add('post', box(0.06, 0.05, 0.4, 0, 0.975, 0), 0x6b4a2b, 0.9);
  b.add('box', box(0.2, 0.16, 0.46, 0, 1.08, 0), 0xffffff);
  b.add('box', new THREE.CylinderGeometry(0.1, 0.1, 0.46, 10, 1, false, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2).translate(0, 1.16, 0), 0xffffff);
  // The door, a little proud of the box and darker, with its latch.
  const door = new THREE.Shape();
  door.moveTo(-0.105, 0);
  door.lineTo(0.105, 0);
  door.lineTo(0.105, 0.08);
  door.absarc(0, 0.08, 0.105, 0, Math.PI, false);
  door.closePath();
  b.add('door', new THREE.ExtrudeGeometry(door, { depth: 0.012, bevelEnabled: false, curveSegments: 5 }).translate(0, 0.998, 0.23), 0xffffff, 0.78);
  b.add('door', box(0.03, 0.02, 0.02, 0, 1.14, 0.25), 0x2a2a2a);
  b.add('flag', box(0.015, 0.2, 0.05, 0.11, 1.2, -0.12), 0xd03a2a);
  return b.build('mailbox');
}

/** A clipped garden shrub (the fallback when there is no leaf material to draw the yards' shrubs with): a lumpy low mass. */
export function shrubGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  const lumps: Array<[number, number, number, number]> = [[0, 0.32, 0, 0.42], [0.3, 0.26, 0.08, 0.3], [-0.28, 0.24, -0.06, 0.3], [0.05, 0.5, -0.05, 0.28]];
  lumps.forEach(([x, y, z, r], i) => {
    const g = new THREE.IcosahedronGeometry(r, 0);
    const p = g.getAttribute('position');
    for (let k = 0; k < p.count; k++) {
      const n = 1 + 0.08 * Math.sin(p.getX(k) * 17 + i) * Math.sin(p.getZ(k) * 13 - p.getY(k) * 9);
      p.setXYZ(k, p.getX(k) * n + x, Math.max(0, p.getY(k) * n * 0.85 + y), p.getZ(k) * n + z);
    }
    g.computeVertexNormals();
    b.add('shrub', g, 0x3f6b2c, 0.85 + i * 0.06);
  });
  return b.build('shrub');
}

/**
 * A terracotta planter by the door: a tapered pot with a rolled rim, dark soil, a fan of strap leaves (each a folded blade
 * seen from both sides) and six flower heads, pentagons of colour round a yellow eye.
 */
export function planterGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  b.add('pot', turned([[0.24, 0], [0.29, 0.36], [0.325, 0.38], [0.33, 0.42], [0.3, 0.43]], 12), 0xb4643c);
  b.add('soil', new THREE.CircleGeometry(0.3, 12).rotateX(-Math.PI / 2).translate(0, 0.41, 0), 0x3b2a1d);
  const blade = (a: number, len: number, lean: number): THREE.BufferGeometry => {
    const out = v3(Math.sin(a), 0, Math.cos(a));
    const side = v3(Math.cos(a), 0, -Math.sin(a));
    const root = v3(0, 0.41, 0).addScaledVector(out, 0.04);
    const tip = root.clone().addScaledVector(out, len * lean).add(v3(0, len, 0));
    const mid = root.clone().lerp(tip, 0.5).addScaledVector(out, 0.03);
    const pts = [root, mid.clone().addScaledVector(side, 0.035), tip, mid.clone().addScaledVector(side, -0.035), mid.clone().add(v3(0, 0.012, 0))];
    const pos: number[] = [];
    for (const [i, j, k] of [[0, 1, 4], [4, 1, 2], [0, 4, 3], [4, 2, 3]]) pos.push(...pts[i]!.toArray(), ...pts[j]!.toArray(), ...pts[k]!.toArray());
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  };
  for (let k = 0; k < 9; k++) {
    const g = blade(k * 2.4, 0.2 + (k % 3) * 0.05, 0.5 + (k % 2) * 0.3);
    b.add('leaves', g.clone(), 0x3e6e2e, 0.9 + (k % 3) * 0.08);
    b.add('leaves', flipped(g), 0x3e6e2e, 0.8);
  }
  const colors = [0xe0425b, 0xf2c14e, 0xffffff, 0xd96bd6];
  for (let k = 0; k < 6; k++) {
    const a = k * 2.4;
    const r = 0.05 + (k % 3) * 0.07;
    const flower = new THREE.CircleGeometry(0.055, 5).rotateX(-Math.PI / 2 + 0.3).rotateY(a).translate(Math.sin(a) * r, 0.6 + (k % 2) * 0.05, Math.cos(a) * r);
    b.add('flower', flower.clone(), colors[k % colors.length]!);
    b.add('flower', flipped(flower), colors[k % colors.length]!, 0.7);
    b.add('flower', new THREE.OctahedronGeometry(0.015, 0).translate(Math.sin(a) * r, 0.61 + (k % 2) * 0.05, Math.cos(a) * r), 0xf2c14e);
  }
  return b.build('planter');
}

/** A wheelie bin, its lid hinged at the back (local -z) and its wheels there. */
export function wheelieBinGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  b.add('body', box(0.58, 0.95, 0.68, 0, 0.5, 0), 0xffffff);
  b.add('lid', box(0.62, 0.05, 0.74, 0, 1.0, 0.01), 0xffffff, 0.85);
  b.add('handle', box(0.5, 0.04, 0.05, 0, 0.98, -0.38), 0x222222);
  for (const x of [-0.27, 0.27]) b.add('wheel', new THREE.CylinderGeometry(0.1, 0.1, 0.05, 10).rotateZ(Math.PI / 2).translate(x, 0.1, -0.34), 0x1a1a1a);
  return b.build('wheelie');
}

// ---------------------------------------------------------------------------------------------------------------------
// Garage furnishing (render only: nothing here is solid)

export function workbenchGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  b.add('top', box(2.0, 0.06, 0.7, 0, 0.9, 0), 0x8a6a45);
  for (const x of [-0.94, 0.94]) for (const z of [-0.3, 0.3]) b.add('leg', box(0.06, 0.87, 0.06, x, 0.435, z), 0x4a5560);
  b.add('shelf', box(1.9, 0.03, 0.6, 0, 0.2, 0), 0x6e5536);
  b.add('vice', box(0.16, 0.12, 0.2, 0.75, 0.99, 0.22), 0x2f5d8a);
  b.add('toolbox', box(0.5, 0.22, 0.24, -0.5, 1.04, -0.12), 0xc0392b);
  b.add('can', cyl(0.07, 0.07, 0.2, 8, 0.2, 0.93, -0.2), 0xd9c35a);
  b.add('box', box(0.5, 0.3, 0.4, -0.4, 0.37, 0.02), 0xa8865a);
  return b.build('workbench');
}

/** A pegboard with tools, mounted on a wall (its back at local z = 0, facing +z). */
export function toolWallGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  b.add('board', box(2.0, 1.0, 0.03, 0, 0.5, 0.015), 0xa98d63);
  const tools: Array<[number, number, number, number, number]> = [[-0.8, 0.6, 0.05, 0.42, 0x8a8f96], [-0.6, 0.55, 0.05, 0.32, 0xc0392b], [-0.35, 0.62, 0.22, 0.05, 0x8a8f96], [-0.1, 0.5, 0.04, 0.5, 0x8a8f96], [0.15, 0.6, 0.05, 0.3, 0xf1c40f], [0.4, 0.55, 0.28, 0.06, 0x8a8f96], [0.7, 0.62, 0.06, 0.38, 0x2f5d8a], [0.85, 0.3, 0.12, 0.12, 0x222222]];
  for (const [x, y, w, h, c] of tools) b.add('tool', box(w, h, 0.03, x, y, 0.05), c);
  for (let k = 0; k < 6; k++) b.add('tool', box(0.03, 0.2, 0.03, -0.75 + k * 0.08, 0.2, 0.05), 0x8a8f96);
  return b.build('toolwall');
}

/** Freestanding shelving, 1.6 m long and `depth` deep, with boxes and cans; its back at local z = 0. */
export function shelvingGeometry(depth = 0.5): THREE.BufferGeometry {
  const b = new ModelBuilder();
  const steel = 0x5e6a75;
  for (const x of [-0.78, 0.78]) for (const z of [0.02, depth - 0.02]) b.add('upright', box(0.04, 2.1, 0.04, x, 1.05, z), steel);
  const stuff = [0xa8865a, 0xc0392b, 0x2f5d8a, 0xd9c35a, 0x3a7d44, 0x8a8f96];
  [0.15, 0.65, 1.15, 1.65, 2.05].forEach((y, i) => {
    b.add('shelf', box(1.6, 0.03, depth, 0, y, depth / 2), steel, 0.9);
    if (i === 4) return;
    for (let k = 0; k < 4; k++) {
      const w = 0.22 + ((k + i) % 3) * 0.06;
      const h = 0.18 + ((k * 2 + i) % 3) * 0.08;
      b.add('box', box(w, h, Math.min(depth - 0.06, 0.34), -0.55 + k * 0.37, y + 0.015 + h / 2, depth / 2), stuff[(k + i * 2) % stuff.length]!);
    }
  });
  return b.build(depth < 0.4 ? 'wallshelf' : 'shelving');
}

/** A stack of four tyres lying flat. */
export function tyreStackGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  for (let k = 0; k < 4; k++) {
    b.add('tyre', new THREE.TorusGeometry(0.24, 0.1, 6, 14).rotateX(Math.PI / 2).translate(0.02 * (k % 2), 0.1 + k * 0.2, 0), 0x1c1c1c, 1 + (k % 2) * 0.15);
  }
  return b.build('tyres');
}

/** Four tyres hung flat against the wall on a rack (0.2 m deep, its back at local z = 0). */
export function tyreRackGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  for (const x of [-0.8, 0.8]) b.add('upright', box(0.04, 1.45, 0.03, x, 0.725, 0.015), 0x5e6a75);
  for (const y of [0.37, 1.08]) {
    b.add('rail', box(1.64, 0.035, 0.03, 0, y + 0.3, 0.03), 0x5e6a75);
    for (const x of [-0.4, 0.4]) b.add('tyre', new THREE.TorusGeometry(0.26, 0.085, 6, 16).translate(x, y, 0.1), 0x1c1c1c, 1 + (x > 0 ? 0.15 : 0));
  }
  return b.build('tyrerack');
}

export function drumGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  b.add('drum', cyl(0.29, 0.29, 0.88, 14), 0xffffff);
  for (const y of [0.03, 0.3, 0.6, 0.86]) b.add('hoop', new THREE.TorusGeometry(0.292, 0.012, 4, 14).rotateX(Math.PI / 2).translate(0, y, 0), 0xffffff, 0.75);
  b.add('lid', cyl(0.27, 0.27, 0.01, 14, 0, 0.88, 0), 0xffffff, 0.85);
  b.add('bung', cyl(0.03, 0.03, 0.02, 6, 0.15, 0.885, 0.05), 0x333333);
  return b.build('drum');
}

/** A rolling tool chest: drawers over a cabinet on casters. */
export function toolChestGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  b.add('cabinet', box(0.9, 0.62, 0.48, 0, 0.42, 0), 0xc0392b);
  b.add('chest', box(0.88, 0.42, 0.44, 0, 0.95, 0), 0xc0392b, 0.92);
  for (let k = 0; k < 6; k++) b.add('drawer', box(0.8, 0.012, 0.01, 0, 0.2 + k * 0.13 + (k > 3 ? 0.08 : 0), 0.245), 0x8a8f96);
  for (const x of [-0.38, 0.38]) for (const z of [-0.18, 0.18]) b.add('caster', new THREE.CylinderGeometry(0.05, 0.05, 0.03, 8).rotateZ(Math.PI / 2).translate(x, 0.05, z), 0x1a1a1a);
  b.add('handle', box(0.04, 0.04, 0.4, 0.5, 0.95, 0), 0x8a8f96);
  return b.build('chest');
}

/** A floor jack. */
export function jackGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  b.add('body', box(0.32, 0.14, 0.75, 0, 0.12, 0), 0xc0392b);
  b.add('saddle', cyl(0.07, 0.07, 0.05, 10, 0, 0.19, 0.3), 0x333333);
  b.add('handle', bar(v3(0, 0.15, -0.35), v3(0, 0.75, -1.05), 0.018), 0x333333);
  for (const x of [-0.14, 0.14]) for (const z of [-0.3, 0.3]) b.add('wheel', new THREE.CylinderGeometry(0.05, 0.05, 0.03, 8).rotateZ(Math.PI / 2).translate(x, 0.05, z), 0x1a1a1a);
  return b.build('jack');
}

/** A fluorescent ceiling fixture: the housing (this geometry) hangs from local y = 0 down; its tubes are lampTubeGeometry. */
export function lampHousingGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  b.add('housing', box(1.3, 0.06, 0.26, 0, -0.03, 0), 0xd6d8da);
  for (const x of [-0.55, 0.55]) b.add('chain', box(0.01, 0.3, 0.01, x, 0.15, 0), 0x777777);
  return b.build('lamphousing');
}

export function lampTubeGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder();
  for (const z of [-0.06, 0.06]) b.add('tube', new THREE.CylinderGeometry(0.022, 0.022, 1.2, 6).rotateZ(Math.PI / 2).translate(0, -0.085, z), 0xffffff);
  return b.build('lamptube');
}

/** Two posters side by side on a wall (their back at local z = 0, facing +z), mapped from the posters texture. */
export function posterGeometry(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1.24, 0.86).translate(0, 0.43, 0.012);
  const b = new ModelBuilder();
  b.add('poster', g, 0xffffff);
  return b.build('poster');
}

/** Number of triangles of a geometry (indexed or not). */
export function triangles(g: THREE.BufferGeometry): number {
  return (g.index ? g.index.count : g.getAttribute('position').count) / 3;
}
