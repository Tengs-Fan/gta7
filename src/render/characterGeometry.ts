// Low-poly, rounded people built once and shared by the crowd's instanced batches.
// Pivots and envelopes follow sim/pose: silhouette changes must never move an IK joint.
//
// Every limb ends in a dome centred on its joint, the same size as the dome of the limb it meets there: bent or
// straight, an elbow or a knee is one rounded surface, with no gap and no band to mark it. (The limbs were tubes with
// a darkened ring at each end, which read as a doll's joints from any distance, on shoulders 71 cm across.)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SKELETON } from '../sim/pose';

export type CharacterPartName =
  | 'torso' | 'hips' | 'head' | 'face' | 'hair' | 'hairSweep' | 'hat' | 'neck' | 'upperArm' | 'forearm' | 'hand' | 'thigh' | 'shin' | 'shoe'
  | 'badge' | 'glasses' | 'sleeve' | 'shortLeg' | 'collar' | 'hem'
  | 'hairLong' | 'hairTail' | 'hairFull' | 'hood' | 'skirt' | 'bag';

/** A woman's shoulders, arms and legs against a man's (CrowdView): the drawn spread of the shoulders and the limbs' girth. */
export const WOMAN = { shoulders: 0.9, arm: 0.88, leg: 0.94, badge: { x: 0.975, z: 0.95 } } as const;

/**
 * Where the arms are drawn from, in the torso's own frame (CrowdView.shoulders): nearer the spine and lower than the
 * joints sim/pose aims guns from (SKELETON.shoulderX, shoulderY), which stand 57 cm apart at the height of the collar.
 * Hands still go where the simulation puts them: an arm drawn from here reaches the same grip, wheel or phone.
 */
export const DRAWN_SHOULDER = { x: 0.185, pad: 0.045, drop: 0.05 } as const;
/** The close-cropped hair's hairline: its height on the head (m, over the neck's pivot) every 22.5 degrees from the front round to the back. */
export const HAIRLINE = [.234, .229, .214, .195, .186, .168, .146, .132, .127] as const;

/**
 * A skirt (CrowdView.putSkirt): its hem's half-depth at a standing woman's hips (m), and the girth of a thigh in front
 * of the line between the knees it must cover besides (the skirt is drawn deeper as the knees go apart).
 */
export const SKIRT = { hem: .2, thigh: .1 } as const;

/** A fist: the knuckles' height on the hand (m, from its centre), the radius the fingers roll round, and how far (rad). */
const FIST = { knuckle: -.02, r: .016, roll: 2.9 } as const;

/** How much slimmer than its sleeve or trouser leg a bare arm or leg is drawn (CrowdView.bone's girth). */
export const BARE_ARM = 0.86;
export const BARE_LEG = 0.84;

/** Height, half width, half depth (in front), depth offset, linear colour multiplier, and half depth behind (else the same). */
type Ring = readonly [number, number, number, number?, number?, number?];

/** How far the neckline drops at the front of the throat (m). */
const NECKLINE = .024;

/** The torso's cross-section: a superellipse, a little squarer than round. */
const TORSO_ROUND = 0.84;
// Waist to collar: it ends inside the trousers' waistband (the hips, below). The shoulders slope from the collar down
// to the arms (drawn 5 cm under the simulation's joints), and the chest is deeper than the waist: seen from behind,
// where a player sees his own most, it tapers.
const TORSO: readonly Ring[] = [
  [.02, .157, .109, 0, .8], [.06, .16, .113, 0, .9], [.1, .158, .113],
  [.17, .156, .112], [.28, .166, .121, .004], [.40, .184, .131, .006],
  [.48, .2, .130, .004], [.535, .214, .122, .001], [.575, .214, .109, -.003],
  [.606, .184, .093, -.006], [.630, .108, .076, -.006], [.648, .064, .062, -.004, .66],
];

// A woman's: narrower across the shoulders and at the waist, fuller at the chest and the hip.
const TORSO_F: readonly Ring[] = [
  [.02, .152, .106, 0, .8], [.06, .154, .109, 0, .9], [.1, .148, .107],
  [.17, .136, .102], [.28, .146, .112, .006], [.385, .164, .128, .016],
  [.46, .174, .123, .008], [.525, .19, .113, .001], [.568, .19, .101, -.003],
  [.602, .162, .088, -.006], [.630, .096, .07, -.006], [.648, .058, .058, -.004, .66],
];

/** How far from the middle the thighs' axes stand under the seat (m). */
const THIGH_X = .095;

/** Narrows the seat's front to the fly under the hip joints, and its back into the backs of the legs (the hips' positions). */
function crotch(q: THREE.BufferAttribute): void {
  for (let i = 0; i < q.count; i++) {
    const k = 1 - THREE.MathUtils.smoothstep(q.getY(i), -.06, .03);
    const front = Math.max(0, q.getZ(i)) / .1;
    // Behind, the seat's lower curve runs into the backs of the legs a little lower down.
    const seat = 1 - THREE.MathUtils.smoothstep(q.getY(i), -.085, -.015);
    const back = Math.max(0, -q.getZ(i)) / .1;
    q.setX(i, q.getX(i) * (1 - .72 * k * Math.min(1, front) - .5 * seat * Math.min(1, back)));
  }
}

/** A ring at height y between the two of `rings` round it (clamped to the ends). */
function ringAt(rings: readonly Ring[], y: number): Ring {
  let j = 1;
  while (j < rings.length - 1 && rings[j]![0] < y) j++;
  const a = rings[j - 1]!;
  const b = rings[j]!;
  const t = THREE.MathUtils.clamp((y - a[0]) / (b[0] - a[0]), 0, 1);
  const l = (u: number | undefined, v: number | undefined, d: number) => THREE.MathUtils.lerp(u ?? d, v ?? d, t);
  return [y, l(a[1], b[1], 0), l(a[2], b[2], 0), l(a[3], b[3], 0), l(a[4], b[4], 1), l(a[5] ?? a[2], b[5] ?? b[2], 0)];
}

/** The collar's steps round the neck, the half-angle of its opening in front (rad), and how far its fold's edge stands clear of the torso (m). */
const COLLAR_STEPS = 14;
const COLLAR_OPEN = .36;
export const EDGE_PROUD = .002;

/** Where the torso's surface (a man's, or the rings given) is at height y, x across it: its front (or its back) z. */
function torsoZ(x: number, y: number, back = false, rings: readonly Ring[] = TORSO): number {
  let j = 1;
  while (j < rings.length - 1 && rings[j]![0] < y) j++;
  const a = rings[j - 1]!;
  const b = rings[j]!;
  const t = THREE.MathUtils.clamp((y - a[0]) / (b[0] - a[0]), 0, 1);
  const w = THREE.MathUtils.lerp(a[1], b[1], t);
  const d = THREE.MathUtils.lerp(a[2], b[2], t);
  const z = THREE.MathUtils.lerp(a[3] ?? 0, b[3] ?? 0, t);
  const side = Math.min(1, Math.abs(x) / w) ** (1 / TORSO_ROUND);
  return z + (back ? -1 : 1) * d * Math.sqrt(1 - side * side) ** TORSO_ROUND;
}

/**
 * The middle of a backpack 11 cm deep, its front a few millimetres into a man's back (behind the pack, so it never
 * shows). On a woman's flatter back CrowdView draws it PACK_IN nearer: a strip of the street showed between.
 */
const PACK_Z = torsoZ(0, .42, true) - .048;
export const PACK_IN = .01;

/**
 * A capped elliptical/superelliptical profile, with smooth normals round each ring. A roundness under 1 squares the
 * ring by raising sine and cosine to it, which leaves a cusp where either is zero (a ridge down each side); one of 2 or
 * more is the exponent of a squircle, |x|^n + |z|^n = 1, which is as square and smooth all round.
 */
function profile(rings: readonly Ring[], segments = 12, roundness = 1, openBottom = false): THREE.BufferGeometry {
  const p: number[] = [];
  const uv: number[] = [];
  const color: number[] = [];
  const indices: number[] = [];
  for (let j = 0; j < rings.length; j++) {
    const [y, width, depth, z = 0, shade = 1, back = depth] = rings[j]!;
    for (let i = 0; i <= segments; i++) {
      const a = i / segments * Math.PI * 2;
      let sx = Math.sin(a);
      let cz = Math.cos(a);
      if (roundness >= 2) {
        const k = (Math.abs(sx) ** roundness + Math.abs(cz) ** roundness) ** (-1 / roundness);
        sx *= k;
        cz *= k;
      } else {
        sx = Math.sign(sx) * Math.abs(sx) ** roundness;
        cz = Math.sign(cz) * Math.abs(cz) ** roundness;
      }
      p.push(sx * width, y, cz * (cz < 0 ? back : depth) + z);
      uv.push(i / segments, j / (rings.length - 1));
      color.push(shade, shade, shade);
      if (j && i) {
        const a0 = j * (segments + 1) + i;
        indices.push(a0 - 1, a0 - segments - 2, a0, a0, a0 - segments - 2, a0 - segments - 1);
      }
    }
  }
  for (const end of [0, rings.length - 1]) {
    if (!end && openBottom) continue;
    const [y, , , z = 0, shade = 1] = rings[end]!;
    const centre = p.length / 3;
    p.push(0, y, z); uv.push(.5, end ? 1 : 0); color.push(shade, shade, shade);
    for (let i = 0; i < segments; i++) {
      const a = end * (segments + 1) + i;
      if (end) indices.push(centre, a, a + 1);
      else indices.push(centre, a + 1, a);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  // The seam is duplicated for UVs; share its normal so it cannot appear as a vertical crease.
  const normals = g.getAttribute('normal');
  const n = new THREE.Vector3();
  for (let j = 0; j < rings.length; j++) {
    const a = j * (segments + 1);
    const b = a + segments;
    n.set(normals.getX(a) + normals.getX(b), normals.getY(a) + normals.getY(b), normals.getZ(a) + normals.getZ(b)).normalize();
    normals.setXYZ(a, n.x, n.y, n.z); normals.setXYZ(b, n.x, n.y, n.z);
  }
  return g;
}

/** How far up a limb's rounded end its rings stand (of its height), and a shoulder's: one more, near its top, which shows. */
const DOME = [.55, .9];
const SHOULDER = [.45, .78, .96];

/**
 * A limb: rings in ascending y, its ends rounded off by a dome `bottom` and `top` high (0: capped flat). A dome as
 * high as the end ring is wide is a ball on that ring's centre, which is how two limbs share a joint.
 */
function limb(rings: readonly Ring[], segments: number, roundness: number, bottom: number, top: number, crown: readonly number[] = DOME): THREE.BufferGeometry {
  const dome = (r: Ring, h: number, sign: number, steps: readonly number[]): Ring[] =>
    steps.map((t) => {
      const k = Math.sqrt(1 - t * t);
      return [r[0] + sign * h * t, r[1] * k, r[2] * k, r[3] ?? 0, r[4] ?? 1, (r[5] ?? r[2]) * k] as const;
    });
  const out: Ring[] = [];
  if (bottom > 0) out.push(...dome(rings[0]!, bottom, -1, DOME).reverse());
  out.push(...rings);
  if (top > 0) out.push(...dome(rings[rings.length - 1]!, top, 1, crown));
  return profile(out, segments, roundness);
}

/** Baked colour multiplies the instance tint, allowing seams and soles without more material draws. */
function paint(g: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const c = new THREE.Color(hex);
  const a = new Float32Array(g.getAttribute('position').count * 3);
  for (let i = 0; i < a.length; i += 3) { a[i] = c.r; a[i + 1] = c.g; a[i + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

function ellipsoid(w: number, h: number, d: number, x: number, y: number, z: number, hex = 0xffffff, around = 8, down = 5): THREE.BufferGeometry {
  return paint(new THREE.SphereGeometry(1, around, down).scale(w, h, d).translate(x, y, z), hex);
}

function box(w: number, h: number, d: number, x: number, y: number, z: number, hex = 0xffffff): THREE.BufferGeometry {
  return paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
}

/**
 * Gives every set of vertices at one place one normal (`normal`, and `normalB` against `positionB` where a part has a
 * second shape): the sum of theirs, normalised. A ring's seam is two vertices for its two UVs, and a recompute after
 * the rings are moved gives each its own side's normal, which lit as a hard vertical line down the chest, the fly and
 * the middle of a woman's face (10 to 22 degrees apart, 42 to 110 at the crotch: a fifth of the brightness in a side
 * light). Places whose normals cancel (opposite faces of a thin shell) keep their own.
 */
export function weldNormals(g: THREE.BufferGeometry): THREE.BufferGeometry {
  for (const [pa, na] of [['position', 'normal'], ['positionB', 'normalB']] as const) {
    const p = g.getAttribute(pa);
    const n = g.getAttribute(na);
    if (!p || !n) continue;
    const key = (i: number): string => `${Math.round(p.getX(i) * 1e5)},${Math.round(p.getY(i) * 1e5)},${Math.round(p.getZ(i) * 1e5)}`;
    const sums = new Map<string, THREE.Vector3>();
    for (let i = 0; i < p.count; i++) {
      const k = key(i);
      const s = sums.get(k) ?? sums.set(k, new THREE.Vector3()).get(k)!;
      s.x += n.getX(i);
      s.y += n.getY(i);
      s.z += n.getZ(i);
    }
    for (let i = 0; i < p.count; i++) {
      const s = sums.get(key(i))!;
      const l = s.length();
      if (l > 1e-6) n.setXYZ(i, s.x / l, s.y / l, s.z / l);
    }
    n.needsUpdate = true;
  }
  return g;
}

/** An ear on side `side` (1 the left, -1 the right) of the head. */
function ear(side: number): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 8, 6);
  const q = g.getAttribute('position');
  const shade = new Float32Array(q.count * 3);
  for (let i = 0; i < q.count; i++) {
    const x = q.getX(i);
    const y = q.getY(i);
    const z = q.getZ(i);
    const rim = Math.hypot(y, z);
    // The outer face (+x) pressed in towards the middle; the lobe (low) a little fuller.
    const out = x > 0 ? x * (0.35 + 0.65 * rim) : x;
    q.setXYZ(i, out, y, z * (y < -0.3 ? 1.08 : 1));
    const k = x > 0 ? THREE.MathUtils.lerp(0.84, 1, THREE.MathUtils.smoothstep(rim, 0.45, 0.9)) : 0.95;
    shade[i * 3] = shade[i * 3 + 1] = shade[i * 3 + 2] = k * 0.95;
  }
  g.computeVertexNormals();
  g.setAttribute('color', new THREE.BufferAttribute(shade, 3));
  // (The right ear is the left turned round, not mirrored: a mirrored shell would face inwards.)
  if (side < 0) g.rotateY(Math.PI);
  return g.scale(.013, .034, .022).rotateY(.45 * side).translate(.112 * side, .15, -.008);
}

function merge(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(gs, false);
  if (!g) throw new Error('Character geometry attributes must match');
  for (const part of gs) part.dispose();
  return g;
}

export function characterGeometries(): Record<CharacterPartName, THREE.BufferGeometry> {
  const K = SKELETON;
  // The torso and the hips each carry a second shape, a woman's, ring for ring: CrowdView blends to it per person
  // (the `positionB` and `normalB` attributes), so men and women share one batch of each.
  const second = (g: THREE.BufferGeometry, b: THREE.BufferGeometry): THREE.BufferGeometry => {
    if (b.getAttribute('position').count !== g.getAttribute('position').count) throw new Error('The two shapes of a part must match vertex for vertex');
    g.setAttribute('positionB', b.getAttribute('position').clone());
    g.setAttribute('normalB', b.getAttribute('normal').clone());
    b.dispose();
    return g;
  };
  const torso = second(profile(TORSO, 14, TORSO_ROUND), profile(TORSO_F, 14, .88));
  // The neckline dips in front, so the throat shows between the collar and the jaw: with the collar level at 64.8 cm
  // over the hips the chin, 2.5 cm above it, hid the neck from the front.
  {
    for (const name of ['position', 'positionB'] as const) {
      const q = torso.getAttribute(name);
      for (let i = 0; i < q.count; i++) {
        if (q.getY(i) > .6 && q.getZ(i) > 0) q.setY(i, q.getY(i) - NECKLINE * Math.min(1, q.getZ(i) / .06) * (q.getY(i) - .6) / .048);
      }
    }
    torso.computeVertexNormals();
    const b = new THREE.BufferGeometry();
    b.setAttribute('position', torso.getAttribute('positionB'));
    b.setIndex(torso.getIndex());
    b.computeVertexNormals();
    torso.setAttribute('normalB', b.getAttribute('normal'));
  }
  // The seat and the waistband. Below the hip joints the seat tucks in behind the trouser legs in front (its front is
  // 2 to 3 cm behind theirs), so only the crotch shows between them, and stands out behind them as a seat does: drawn
  // round and as wide as the thighs in front, it read from the street as briefs worn over the trousers. The belt is the
  // band from 6.8 to 9.4 cm, a few millimetres proud of the cloth (its colour is the shader's: CrowdView clothShader).
  const hips = second(
    profile([
      [-.1, .03, .1, 0, 1, .05], [-.075, .085, .106, 0, 1, .068], [-.045, .15, .11, 0, 1, .084],
      [-.01, .182, .112, 0, 1, .1], [.03, .181, .116, 0, 1, .119], [.064, .174, .12],
      [.068, .177, .125], [.094, .175, .124], [.098, .166, .117],
    ], 12, .84),
    profile([
      [-.1, .03, .1, 0, 1, .052], [-.075, .09, .106, 0, 1, .07], [-.045, .158, .11, 0, 1, .087],
      [-.01, .19, .11, 0, 1, .104], [.03, .184, .112, 0, 1, .121], [.064, .168, .114, 0, 1, .116],
      [.068, .171, .118], [.094, .165, .117], [.098, .157, .11],
    ], 12, .88),
  );
  // Under the hip joints the front of the trousers narrows to the fly between the legs, and the legs take over: a full
  // seat in front, as wide as both thighs, read from the street as a pair of briefs worn over the trousers (round 9).
  for (const name of ['position', 'positionB'] as const) crotch(hips.getAttribute(name) as THREE.BufferAttribute);
  hips.computeVertexNormals();
  {
    const b = new THREE.BufferGeometry();
    b.setAttribute('position', hips.getAttribute('positionB'));
    b.setIndex(hips.getIndex());
    b.computeVertexNormals();
    hips.setAttribute('normalB', b.getAttribute('normal'));
  }
  // Under the hip joints the seat's surface turns down to the crotch while the trouser legs it meets face out: lit as
  // modelled, it is a dark U between bright thighs, a pair of briefs worn over the trousers, and lit as one round it
  // still broke from the two rounds of the thighs along that U. Its normals there face out from the nearer leg's axis
  // (THIGH_X either side), as the legs' do, so the cloth reads as one.
  for (const name of ['normal', 'normalB'] as const) {
    const n = hips.getAttribute(name);
    const y = hips.getAttribute('position');
    for (let i = 0; i < n.count; i++) {
      const k = THREE.MathUtils.smoothstep(y.getY(i), -.02, .07);
      const w = 1 - THREE.MathUtils.smoothstep(y.getY(i), -.03, .06);
      const nx = n.getX(i);
      const flat = Math.hypot(nx, n.getZ(i));
      if (flat > 1e-6) {
        const x = y.getX(i);
        const lx = (x - THREE.MathUtils.clamp(x, -THIGH_X, THIGH_X)) / THIGH_X;
        const lz = Math.sign(n.getZ(i)) * Math.sqrt(Math.max(.04, 1 - lx * lx));
        n.setX(i, THREE.MathUtils.lerp(nx / flat, lx, w) * flat);
        n.setZ(i, THREE.MathUtils.lerp(n.getZ(i) / flat, lz, w) * flat);
      }
      const h = Math.hypot(n.getX(i), n.getZ(i));
      // The pole under the crotch faces straight down and has no side to turn to, so it keeps its normal: turned, it is
      // a normal of no length, the triangles round it shade as NaN, and High's bloom spreads one such pixel over a
      // rectangle of the frame (black from whichever side the crotch shows).
      if (h < 1e-6) continue;
      const ny = n.getY(i) * k;
      const out = Math.sqrt(Math.max(0, 1 - ny * ny)) / h;
      n.setXYZ(i, n.getX(i) * out, ny, n.getZ(i) * out);
    }
  }
  // The head, inside the envelope of the squared skull it replaces (which the caps, the longer hair and the roof
  // clearances are fitted to): a cranium rounded as a squircle (the squared rings left a box from behind and a ridge
  // down each side), the back of it fuller than the face, and the cheeks narrowing to a jaw and a chin forward
  // of the neck. Height, half width, half depth in front, offset, shade, half depth behind.
  const cranium: readonly Ring[] = [
    [.03, .03, .022, .05, .9, .02], [.045, .054, .05, .036, .95, .05], [.065, .072, .074, .022, 1, .07],
    [.09, .087, .092, .012, 1, .088], [.12, .099, .1, .004, 1, .1], [.15, .106, .108, 0, 1, .108],
    [.185, .108, .109, -.003, 1, .11], [.215, .106, .106, -.005, 1, .108], [.245, .099, .095, -.008, 1, .1],
    [.268, .084, .078, -.01, 1, .085], [.285, .06, .054, -.01, 1, .062], [.295, .028, .025, -.01, 1, .03],
  ];
  const head = merge([
    profile(cranium, 14, 2.3),
    // Ears standing off the side of the head, turned to face forward: a shell, its outer face pressed into a hollow a
    // shade darker than its rim, fuller at the lobe.
    ear(-1),
    ear(1),
    // The nose: a wedge from the bridge between the eyes to its tip, its wings either side of the base.
    profile([[.118, .013, .01, .104, .86], [.124, .02, .016, .111], [.135, .015, .02, .119], [.15, .01, .016, .117], [.17, .008, .012, .11], [.19, .007, .006, .103]], 6),
    ellipsoid(.029, .006, .007, 0, .083, .101, 0xc7aaa0, 8, 4),
  ]);
  // A woman's head, vertex for vertex: a narrower jaw and a smaller chin, a nose standing less far out.
  {
    const b = head.clone();
    const q = b.getAttribute('position');
    for (let i = 0; i < q.count; i++) {
      const y = q.getY(i);
      const jaw = THREE.MathUtils.lerp(.88, 1, THREE.MathUtils.smoothstep(y, .04, .15));
      let z = q.getZ(i);
      if (z > .104 && Math.abs(q.getX(i)) < .025 && y > .112 && y < .2) z = .104 + (z - .104) * .78;
      q.setXYZ(i, q.getX(i) * jaw, y, z * THREE.MathUtils.lerp(.95, 1, THREE.MathUtils.smoothstep(y, .04, .12)));
    }
    b.computeVertexNormals();
    // (A sphere's poles touch no triangle: they keep the man's normal rather than one of no length.)
    const nb = b.getAttribute('normal');
    const na = head.getAttribute('normal');
    for (let i = 0; i < nb.count; i++) if (Math.hypot(nb.getX(i), nb.getY(i), nb.getZ(i)) < .5) nb.setXYZ(i, na.getX(i), na.getY(i), na.getZ(i));
    head.setAttribute('positionB', q);
    head.setAttribute('normalB', nb);
  }
  const face = merge([
    // Small, recessed eyes with lids; whites are intentionally subtle rather than toy-like disks.
    ellipsoid(.022, .009, .006, -.046, .177, .102, 0xd4cabb, 6, 4),
    ellipsoid(.022, .009, .006, .046, .177, .102, 0xd4cabb, 6, 4),
    ellipsoid(.008, .008, .004, -.046, .177, .108, 0x201e1b, 6, 3),
    ellipsoid(.008, .008, .004, .046, .177, .108, 0x201e1b, 6, 3),
    // Upper lids, a dark line of lashes over each eye (brows and lips are painted: characterPaint's FACE).
    box(.044, .0045, .007, -.046, .1855, .104, 0x2a221e),
    box(.044, .0045, .007, .046, .1855, .104, 0x2a221e),
  ]);
  // The hair worn close, a cap lying on the cranium at its edge and standing 16 mm off it at the crown: its hairline
  // across the forehead and back at the temples, over the tops of the ears, up behind them and across the nape above
  // the neck (the hairline's heights every 22.5 degrees from the front, round to the back: HAIRLINE). Its edge has no
  // thickness, and the head's paint fades the hair's colour out below it (characterPaint's FACE): standing 6 mm off the
  // skull all round the edge, down to the neck behind, it read from the camera behind the player as a beanie.

  const crSurface = (a: number, y: number): [number, number, number] => {
    let j = 1;
    while (j < cranium.length - 1 && cranium[j]![0] < y) j++;
    const r0 = cranium[j - 1]!;
    const r1 = cranium[j]!;
    const t = THREE.MathUtils.clamp((y - r0[0]) / (r1[0] - r0[0]), 0, 1);
    const w = THREE.MathUtils.lerp(r0[1], r1[1], t);
    const f = THREE.MathUtils.lerp(r0[2], r1[2], t);
    const bk = THREE.MathUtils.lerp(r0[5] ?? r0[2], r1[5] ?? r1[2], t);
    const z0 = THREE.MathUtils.lerp(r0[3] ?? 0, r1[3] ?? 0, t);
    const sx = Math.sin(a);
    const cz = Math.cos(a);
    const k = (Math.abs(sx) ** 2.3 + Math.abs(cz) ** 2.3) ** (-1 / 2.3);
    return [sx * k * w, cz * k * (cz < 0 ? bk : f) + z0, z0];
  };
  const HAIR_ROWS = 7;
  // (The cranium's fourteen sides, so the cap's chords lie parallel to the head's and its thin edge stays outside it.)
  const HAIR_SEGS = 14;
  const hair = profile(Array.from({ length: HAIR_ROWS }, (_, r): Ring => [.2 + r * .01, .1, .1]), HAIR_SEGS, 1, true);
  {
    const hp = hair.getAttribute('position');
    const top = cranium[cranium.length - 1]![0];
    for (let row = 0; row < HAIR_ROWS; row++) for (let i = 0; i <= HAIR_SEGS; i++) {
      const a = i / HAIR_SEGS * Math.PI * 2;
      const u = Math.min(a, Math.PI * 2 - a) / (Math.PI / 8);
      const edge = THREE.MathUtils.lerp(HAIRLINE[Math.floor(u)]!, HAIRLINE[Math.min(8, Math.floor(u) + 1)]!, u - Math.floor(u));
      const r = row / (HAIR_ROWS - 1);
      const y = THREE.MathUtils.lerp(edge, top, Math.sin(r * Math.PI / 2));
      const [x, z, z0] = crSurface(a, y);
      const thick = .002 + .014 * THREE.MathUtils.smoothstep(r, 0, .4);
      const up = THREE.MathUtils.smoothstep(y, .22, top);
      const h = Math.hypot(x, z - z0) || 1;
      const out = thick * (1 - up * .6) / h;
      hp.setXYZ(row * (HAIR_SEGS + 1) + i, x + x * out, y + thick * up, z + (z - z0) * out);
    }
    // Its crown, closing the cap over the top of the head.
    const c = hp.count - 1;
    hp.setXYZ(c, 0, top + .016, cranium[cranium.length - 1]![3] ?? 0);
    hair.computeVertexNormals();
  }
  const hairSweep = merge([
    profile([[.242, .106, .105, -.005], [.282, .107, .106, -.005], [.32, .081, .085], [.335, .035, .044]], 12),
    ellipsoid(.028, .072, .055, -.091, .21, -.033),
  ]);
  // Worn over the cap of hair every bare head has: what falls from it behind the ears to the shoulders, one mass
  // turning with the head; a tail tied back from the crown down the nape; or a full head of it, standing off the skull
  // all round (and under the roof a rider's head is fitted to).
  const hairLong = profile([[-.075, .094, .058, -.056, .78], [-.02, .11, .07, -.05, .9], [.06, .124, .082, -.04], [.15, .134, .09, -.03], [.225, .118, .103, -.018], [.27, .094, .093, -.012]], 12, .9);
  const hairTail = merge([
    paint(new THREE.SphereGeometry(1, 8, 5).scale(.03, .105, .036).rotateX(-.3).translate(0, .14, -.128), 0xffffff),
    ellipsoid(.034, .03, .034, 0, .245, -.112),
  ]);
  const hairFull = profile([[.168, .121, .116, -.012, .82], [.205, .129, .126, -.008], [.25, .127, .124, -.006], [.295, .108, .106, -.006], [.325, .07, .07, -.006], [.337, .02, .022, -.006]], 12, .95, true);
  {
    // Open over the face: the front of its lower rings lifts to the hairline, as the cap's does.
    const q = hairFull.getAttribute('position');
    for (let i = 0; i < q.count; i++) {
      const front = q.getZ(i) / .126;
      if (front > .25 && q.getY(i) < .245) q.setY(i, THREE.MathUtils.lerp(q.getY(i), .245, THREE.MathUtils.smoothstep(front, .25, .7)));
    }
    hairFull.computeVertexNormals();
  }
  const hat = merge([
    profile([[.267, .123, .128, 0, .62], [.285, .124, .129], [.323, .116, .122], [.35, .083, .091], [.36, .032, .036]], 12),
    // A thin curved bill remains below the roof-clearance envelope used by seated riders.
    ellipsoid(.12, .012, .102, 0, .274, .129, 0xd0d0d0, 8, 4),
    box(.055, .028, .006, 0, .316, .123, 0xc9c9c9),
  ]);
  const neck = profile([[.585, .06, .058, 0, .8], [.64, .054, .053], [.69, .052, .052]], 10);
  // Arms: the shoulder's ball and the elbow's on the upper arm, the elbow's and the wrist's on the forearm, tapering all
  // the way from the shoulder to the wrist with no swell either side of the elbow (a forearm fuller below the elbow than
  // the elbow read as a break in a hanging arm). The top of the upper arm is a whole ball, held to the shoulder as the
  // arm turns (CrowdView's heldToShoulder): its flat end turned with the arm and stood above the shoulder line like a
  // robot's joint. It rounds over in a half ball that carries on the torso's own slope: domed in two steps its top was
  // flat, and the two arms were a pair of square pads with a notch beside each from the camera behind the player.
  // Drawn as a sleeve; bare, CrowdView draws them slimmer.
  const ELBOW = .042;
  const upperArm = limb([
    [-K.upperArm, ELBOW, ELBOW + .002], [-.24, .045, .048, .002], [-.16, .049, .053, .003],
    [-.05, .0535, .0575, .003], [0, .05, .055, .001],
  ], 8, 1, ELBOW, .042, SHOULDER);
  const forearm = limb([
    [-K.forearm - .014, .0265, .0285], [-K.forearm, .028, .03], [-.2, .032, .034, -.001], [-.13, .037, .04, -.002],
    [-.06, .041, .043, -.002], [0, ELBOW, ELBOW + .002],
  ], 8, 1, 0, ELBOW);
  // A sleeve to above the elbow, worn over a bare arm: its hem a shade darker, its top a ball over the arm's, held to the
  // shoulder with it.
  const sleeve = limb([
    [-.135, .06, .064, .003, .7], [-.118, .061, .066, .003], [-.05, .06, .065, .003], [0, .055, .06, .002],
  ], 8, 1, 0, .046, SHOULDER);
  // The hand hangs with its palm to the thigh: thin across the body, broad fore and aft, the thumb in front.
  // The left hand, its palm to the body (-x): the fingers a row curled towards the palm below the knuckles (the grooves
  // between them are painted: characterPaint's HAND), the thumb on its own in front. Built along y with the curl as a
  // depth offset, then turned so the depth is across the hand. CrowdView draws the right hand mirrored.
  // Its second shape is a fist, for a hand that holds something (a grip, a bat, a wheel, handlebars: CrowdView's
  // gripping): the fingers rolled into the palm round a bar across it below the knuckles, the thumb laid over them.
  const palm = (): THREE.BufferGeometry => limb([
    [-.072, .033, .009, .016], [-.056, .037, .011, .008], [-.035, .04, .014, .002], [-.018, .04, .017, .001],
    [.02, .034, .019, 0], [.034, .025, .018, 0], [.054, .024, .019, 0],
  ], 6, .85, .008, 0);
  const thumb = (): THREE.BufferGeometry => paint(limb([[-.045, .0085, .0095], [0, .012, .013]], 4, 1, .008, 0), 0xf2e7dd);
  const hand = second(
    merge([palm().rotateY(-Math.PI / 2), thumb().rotateX(-.55).rotateZ(-.25).translate(-.004, .014, .03)]),
    (() => {
      const f = palm();
      const q = f.getAttribute('position');
      for (let i = 0; i < q.count; i++) {
        const d = FIST.knuckle - q.getY(i);
        if (d <= 0) continue;
        // Rolled about a bar across the palm FIST.r in front of the knuckles: a point t in front of the fingers' line
        // goes round at r - t.
        const a = Math.min(d / FIST.r, FIST.roll);
        const rest = d - a * FIST.r;
        const t = q.getZ(i);
        const ry = -Math.sin(a);
        const rz = -Math.cos(a);
        q.setXYZ(i, q.getX(i), FIST.knuckle + (FIST.r - t) * ry - rest * Math.cos(a), FIST.r + (FIST.r - t) * rz + rest * Math.sin(a));
      }
      f.computeVertexNormals();
      // The thumb from its root across the front of the rolled fingers, towards the little finger.
      const across = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), new THREE.Vector3(-.45, -.35, -.82).normalize()));
      return merge([f.rotateY(-Math.PI / 2), thumb().applyMatrix4(across).translate(-.014, .01, .028)]);
    })(),
  );
  // Legs, as trouser legs: the hip's ball and the knee's on the thigh, the knee's on the shin, the calf behind it.
  const KNEE = .064;
  // (Narrower across than it is deep where it leaves the seat, so two of them side by side are no wider than the hips.)
  const thigh = limb([
    [-K.thigh, KNEE, KNEE + .003, .002], [-.36, .07, .075, .004], [-.24, .081, .09, .006],
    [-.1, .085, .104, .008, 1, .1], [0, .083, .108, .006, 1, .1],
  ], 10, .9, KNEE, .06);
  const shin = limb([
    [-K.shin - .02, .053, .056, 0, .6], [-K.shin + .012, .054, .058, 0, .82], [-.3, .056, .06, -.003],
    [-.19, .061, .067, -.008], [-.09, .064, .07, -.006], [0, KNEE, KNEE + .003, .002],
  ], 10, .9, 0, KNEE);
  // Shorts' leg, to above the knee, over a bare thigh.
  const shortLeg = limb([
    [-.285, .095, .105, .006, .7], [-.262, .096, .106, .006], [-.1, .092, .106, .006], [0, .086, .102, .004],
  ], 10, .9, 0, .06);
  // The sole in the second colour (CrowdView's sole), the upper in the first: `trimMask` says which.
  const sole = (g: THREE.BufferGeometry, k: number): THREE.BufferGeometry => {
    g.setAttribute('trimMask', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(k), 1));
    return g;
  };
  const shoe = merge([
    // Flat sole obeys exactly the gait's heel/toe envelope; the uppers taper away from it.
    sole(paint(profile([[-K.ankleY, .075, (K.heel + K.toe) / 2, (K.toe - K.heel) / 2], [-.055, .075, .13, .06], [-.047, .071, .126, .06]], 12, .6), 0xe4e4e2), 1),
    sole(profile([[-.047, .068, .122, .058, .9], [-.04, .068, .122, .058], [-.013, .066, .116, .056], [.011, .06, .102, .04], [.024, .049, .07, .005, .92]], 12, .75), 0),
    sole(box(.058, .005, .009, 0, .014, .072, 0x8a8f94), 0),
    sole(box(.054, .005, .009, 0, .02, .052, 0x8a8f94), 0),
    sole(box(.048, .005, .009, 0, .026, .032, 0x8a8f94), 0),
  ]);
  // An untucked top's hem, hanging over the waistband: on the torso's frame, a man's and a woman's shape. It is cut on
  // the torso's own fourteen sides and squareness, and goes into it a little above its last ring, so the two cross along
  // one even line: with twelve sides of its own it crossed the torso's fourteen in a sawtooth all round the waist.
  const hemOf = (rings: readonly Ring[], round: number, belt: readonly [number, number]): THREE.BufferGeometry => {
    const at = (y: number, out: number, shade = 1): Ring => {
      const r = ringAt(rings, y);
      return [y, r[1] + out, r[2] + out, r[3], shade, (r[5] ?? r[2]) + out];
    };
    const low = (y: number, shade = 1): Ring => [y, belt[0], belt[1], 0, shade, belt[1]];
    return profile([low(.035, .7), low(.045), [.1, belt[0] - .004, belt[1] - .002], at(.15, .009), at(.205, -.003)], 14, round, true);
  };
  const hem = second(hemOf(TORSO, TORSO_ROUND, [.187, .132]), hemOf(TORSO_F, .88, [.183, .128]));
  // A shirt's or a jacket's collar: a band standing round the neck, folded down over itself, open in front where its
  // points lie on the chest. Its cross-section, as it goes round, from the inside foot to the outside edge. Where the
  // fold comes down onto the torso it lies on it, its outer edge EDGE_PROUD clear of the torso's polygon (2 mm more off
  // the curve the torso is drawn from, whose 14-sided chords sag up to 3 mm inside it): placed by its curve alone, the points sank 9 mm
  // into the chest and only a band showed.
  const collarOf = (rings: readonly Ring[], round: number, sx: number, sz: number): number[] => {
    const p: number[] = [];
    for (let i = 0; i <= COLLAR_STEPS; i++) {
      const a = COLLAR_OPEN + (Math.PI * 2 - 2 * COLLAR_OPEN) * i / COLLAR_STEPS;
      const tip = Math.max(0, 1 - Math.min(i, COLLAR_STEPS - i) / 2.5) ** 1.5;
      const r = .062;
      const section: Array<[number, number, number]> = [
        [r, .628, 0], [r - .003, .668, 0], [r + .004, .676, 0],
        [r + .022 + .022 * tip, .64 - .07 * tip, EDGE_PROUD + .003], [r + .032 + .03 * tip, .626 - .078 * tip, EDGE_PROUD + .002],
      ];
      const s0 = Math.sin(a);
      const c0 = Math.cos(a);
      for (const [rr, yy, proud] of section) {
        const y = yy - NECKLINE * .8 * Math.max(0, c0);
        let x = s0 * rr * sx;
        let z = c0 * rr * .95 * sz;
        if (proud > 0) {
          // The torso's radius along this direction at this height, and the fold kept that far and `proud` out.
          const ring = ringAt(rings, y);
          const back = c0 < 0 ? (ring[5] ?? ring[2]) : ring[2];
          const zo = ring[3] ?? 0;
          const dx = x;
          const dz = z - zo;
          const len = Math.hypot(dx, dz);
          const k = ((Math.abs(dx / len) / ring[1]) ** (2 / round) + (Math.abs(dz / len) / back) ** (2 / round)) ** (-round / 2);
          const need = k + proud;
          if (len < need) {
            x = dx / len * need;
            z = zo + dz / len * need;
          }
        }
        p.push(x, y, z);
      }
    }
    return p;
  };
  const collar = (() => {
    const n = 5;
    const idx: number[] = [];
    for (let i = 1; i <= COLLAR_STEPS; i++) {
      for (let k = 0; k < n; k++) {
        const a0 = (i - 1) * n + k;
        const a1 = (i - 1) * n + (k + 1) % n;
        // (Facing out of the band: turned the other way the fold and its points were culled, and the inside of the band
        // stood round the neck in their place.)
        idx.push(a0, a1, a0 + n, a1, a1 + n, a0 + n);
      }
    }
    const make = (rings: readonly Ring[], round: number, sx: number, sz: number): THREE.BufferGeometry => {
      const g = new THREE.BufferGeometry();
      const p = collarOf(rings, round, sx, sz);
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(p.length / 3 * 2), 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    };
    return second(paint(make(TORSO, TORSO_ROUND, 1, 1), 0xffffff), make(TORSO_F, .88, .9, .92));
  })();
  const badge = merge([
    ellipsoid(.026, .033, .007, .1, .455, torsoZ(.1, .455) + .003, 0xd5b564),
    box(.061, .014, .009, -.1, .455, torsoZ(.1, .455) + .003, 0xb2bfca),
    box(.044, .084, .017, -.1, .37, torsoZ(.1, .37) + .006, 0x1e2933),
    // The duty belt over the trousers' own: its buckle, a holster on the right hip with the grip showing, two
    // magazine pouches on the left of the buckle and a cuff case behind.
    paint(profile([[.062, .184, .132], [.1, .183, .131]], 14, .84), 0x1d2025),
    box(.04, .03, .012, 0, .081, .136, 0xb8bcb8),
    paint(profile([[-.12, .02, .028], [-.1, .025, .034], [.06, .027, .037], [.09, .028, .038]], 6, .8).translate(-.196, 0, .012), 0x17191c),
    box(.026, .052, .03, -.196, .108, .004, 0x2b2c2e),
    box(.028, .042, .022, .062, .074, .142, 0x1d2025),
    box(.028, .042, .022, .098, .074, .136, 0x1d2025),
    box(.052, .036, .026, .07, .078, -.142, 0x1d2025),
  ]);
  // A pair of glasses: a thin frame round each lens, a bridge and the arms back to the ears, in the frame's colour (the
  // instance's); the lenses (`trimMask` 1) are clear (not drawn: the eyes show through) or a pair of sunglasses' dark
  // ones (characterPaint's GLASSES, by CrowdView's style). Every pair was a pair of wrap-round sunglasses.
  const glasses = merge([
    ...[-1, 1].flatMap((side) => [
      sole(paint(new THREE.TorusGeometry(1, .16, 3, 12).scale(.026, .018, .03).translate(side * .047, .18, .118), 0xffffff), 0),
      sole(paint(new THREE.CircleGeometry(1, 10).scale(.025, .017, 1).translate(side * .047, .18, .117), 0xffffff), 1),
      sole(box(.005, .006, .1, side * .104, .185, .07, 0xffffff), 0),
    ]),
    sole(box(.03, .004, .005, 0, .186, .12, 0xffffff), 0),
  ]);
  // A hoodie's hood lying down behind the neck: a roll round the back of the collar, the hood's bag flat on the upper
  // back below it, clear of the torso (a man's and a woman's).
  const hoodOf = (rings: readonly Ring[], k: number): THREE.BufferGeometry => {
    const back = (y: number) => torsoZ(0, y, true, rings);
    const roll = new THREE.TorusGeometry(1, .38, 6, 10, Math.PI * 1.25).rotateZ(-Math.PI * .125).rotateX(Math.PI / 2)
      .scale(.094 * k, .034, .085).translate(0, .64, -.01);
    // (The arc runs round the back: its half-turn and a quarter is turned to face behind.)
    roll.rotateY(Math.PI);
    const bag = new THREE.SphereGeometry(1, 8, 5).scale(.11 * k, .095, .02).translate(0, .54, back(.54) - .012);
    return paint(merge([roll, bag]), 0xffffff);
  };
  const hood = second(hoodOf(TORSO, 1), hoodOf(TORSO_F, .92));
  // A skirt from its waistband over the trousers' (and into the torso above them: crossing steeply, in one clean line)
  // to above the knee, flaring, a shade darker at its hem; a woman's shape alone.
  const skirt = profile([
    [-.3, .215, .19, 0, .72], [-.285, .214, .188], [-.17, .204, .168], [-.05, .193, .145, 0, 1, .135], [.03, .189, .124, 0, 1, .132],
    [.085, .174, .125, 0, .85, .124], [.1, .152, .111, 0, .85],
  ], 14, .88, true);
  // A backpack on the upper back, and (its second shape) a bag at the left hip, the same rounded box placed and sized for
  // each, clear of the torso and the hips.
  const pack = (y0: number, y1: number, w: number, d: number, x: number, z: number): THREE.BufferGeometry =>
    profile([[y0, w * .8, d * .8, z], [y0 + .015, w, d, z], [y1 - .015, w, d, z], [y1, w * .8, d * .8, z]], 10, 3).translate(x, 0, 0);
  const bag = second(pack(.27, .55, .125, .055, 0, PACK_Z), pack(-.02, .17, .04, .11, .23, .02));
  const parts = { torso, hips, head, face, hair, hairSweep, hat, neck, upperArm, forearm, hand, thigh, shin, shoe, badge, glasses, sleeve, shortLeg, hairLong, hairTail, hairFull, collar, hem, hood, skirt, bag };
  // Smooth parts only: the boxes on a shoe, a badge, a cap and a pair of glasses keep their edges.
  for (const name of SMOOTH) weldNormals(parts[name]);
  // An untucked hem widens over the belt, and lit as that slope it was a pale band round the waist, a piece of its own:
  // its normals keep a quarter of their tilt, so the top's shade runs on down it.
  for (const name of ['normal', 'normalB'] as const) {
    const n = hem.getAttribute(name);
    for (let i = 0; i < n.count; i++) {
      const h = Math.hypot(n.getX(i), n.getZ(i));
      // (A pole, closing its first or last ring, faces straight up or down and has no side to turn to.)
      if (h < 1e-3) continue;
      const ny = n.getY(i) * LIMB_TILT;
      const out = Math.sqrt(1 - ny * ny) / h;
      n.setXYZ(i, n.getX(i) * out, ny, n.getZ(i) * out);
    }
  }
  // A limb is lit as the round it is, not as the slope of its taper: two limbs' balls meet at a knee or an elbow, one
  // facing down and the other up, and a thigh narrowing to the knee faced down while the calf under it faced up, so a
  // trouser leg was a shade darker above the knee than below it and the joint showed as a seam. Their normals keep a
  // quarter of their tilt along the limb.
  for (const name of LIMBS) {
    const n = parts[name].getAttribute('normal');
    for (let i = 0; i < n.count; i++) {
      const x = n.getX(i);
      const y = n.getY(i) * LIMB_TILT;
      const z = n.getZ(i);
      const l = Math.hypot(x, y, z);
      // (The very tip of a ball has no round to face: it keeps its normal.)
      if (Math.hypot(x, z) > 1e-3) n.setXYZ(i, x / l, y / l, z / l);
    }
  }
  return parts;
}

/** The limbs, lit as rounds (LIMB_TILT: the share of their normals' tilt along the limb they keep). */
export const LIMBS: readonly CharacterPartName[] = ['upperArm', 'forearm', 'thigh', 'shin', 'sleeve', 'shortLeg'];
export const LIMB_TILT = 0.25;

/** The parts that are one smooth surface (weldNormals), against those that carry boxes with edges meant to show. */
export const SMOOTH: readonly CharacterPartName[] = [
  'torso', 'hips', 'head', 'hair', 'hairSweep', 'neck', 'upperArm', 'forearm', 'hand', 'thigh', 'shin', 'sleeve', 'shortLeg',
  'hairLong', 'hairTail', 'hairFull', 'collar', 'hem', 'hood', 'skirt', 'bag',
];

/**
 * The far figure's bones (farFigure): each piece of it is drawn in one of these frames, the part the near figure
 * draws there (CrowdView puts a far person's parts' frames into them, the second of a pair after the first).
 */
export const FAR_BONE = {
  torso: 0, hips: 1, head: 2, upperArm: 3, forearm: 5, hand: 7, thigh: 9, shin: 11, shoe: 13,
} as const;
export const FAR_BONES = 15;

/**
 * The far figure's colours (farFigure): each vertex takes one, which CrowdView fills per person from the near figure's
 * parts and paint: the top, the trousers, the skin, the crown of the head (the cap's or the hair's), the hair, the jaw (a
 * beard's share in it), the opening of a V neck or a jacket (the skin or the shirt under it), the belt or waistband, the
 * waist (an untucked top's hem, else the trousers), the upper arm (a sleeve's or the skin), its top (a short sleeve's),
 * the forearm, the hand, the thigh, its top (shorts' or a skirt's), the shin, the shoe and its sole, the shade of the
 * eyes and brows across the face, and a bag's.
 */
export const FAR_SLOT = {
  top: 0, pants: 1, skin: 2, crown: 3, hair: 4, jaw: 5, inner: 6, belt: 7, waist: 8, arm: 9, sleeve: 10, forearm: 11,
  hand: 12, thigh: 13, shorts: 14, shin: 15, shoe: 16, sole: 17, eyes: 18, bag: 19,
} as const;
export const FAR_SLOTS = 20;
/**
 * The far figure's pieces drawn only on someone who wears them (`farShow`, CrowdView's flags for the person): long hair
 * (or a full head of it), a backpack, a bag at the hip, a skirt.
 */
export const FAR_SHOW = { hair: 1, backpack: 2, bag: 3, skirt: 4 } as const;

/**
 * The far figure: the whole person in one geometry of under 900 triangles, drawn for someone too far off to show the
 * near figure's detail (CrowdView's far figure, under FAR_PIXELS tall), in one batch for the whole crowd. Each piece is a
 * part of the near figure cut on few sides (eight round the trunk, six round the head, five round a limb), with the near part's
 * frame (`farBone`), its colour from the person's (`farSlot`, a shade of it in `color`), and the woman's shape for the
 * trunk (`positionB`, `normalB`); long hair (`farShow` 1) is drawn only on someone who wears it. Seams, buttons and the
 * face are not drawn: at 60 pixels tall a pixel is three centimetres of him.
 */
export function farFigure(): THREE.BufferGeometry {
  const S = FAR_SLOT;
  const B = FAR_BONE;
  const K = SKELETON;
  const pieces: THREE.BufferGeometry[] = [];
  const add = (a: THREE.BufferGeometry, b: THREE.BufferGeometry | null, bone: number, slot: (x: number, y: number, z: number, ring: number) => number, show = 0): void => {
    const q = a.getAttribute('position');
    const n = q.count;
    const ring = (i: number) => Math.floor(i / Math.max(1, (a.userData.segs ?? 0) + 1));
    a.deleteAttribute('uv');
    a.setAttribute('positionB', (b ?? a).getAttribute('position').clone());
    a.setAttribute('normalB', (b ?? a).getAttribute('normal').clone());
    a.setAttribute('farBone', new THREE.Float32BufferAttribute(new Float32Array(n).fill(bone), 1));
    a.setAttribute('farSlot', new THREE.Float32BufferAttribute(Float32Array.from({ length: n }, (_, i) => slot(q.getX(i), q.getY(i), q.getZ(i), ring(i))), 1));
    a.setAttribute('farShow', new THREE.Float32BufferAttribute(new Float32Array(n).fill(show), 1));
    if (!a.hasAttribute('color')) paint(a, 0xffffff);
    pieces.push(weldNormals(a));
  };
  const cut = (rings: readonly Ring[], segs: number, round: number): THREE.BufferGeometry => {
    const g = profile(rings, segs, round);
    g.userData.segs = segs;
    return g;
  };
  // A limb's end rounded off by one ring three quarters of the way out to its ball and a flat cap.
  const ends = (rings: readonly Ring[], bottom: number, top: number): Ring[] => {
    const end = (r: Ring, h: number, sign: number): Ring => [r[0] + sign * h * .75, r[1] * .66, r[2] * .66, r[3] ?? 0, r[4] ?? 1, (r[5] ?? r[2]) * .66];
    return [...(bottom ? [end(rings[0]!, bottom, -1)] : []), ...rings, ...(top ? [end(rings[rings.length - 1]!, top, 1)] : [])];
  };

  // The trunk to the neck: the torso's rings at six heights, and the neck above in the skin's colour.
  const trunk = (rings: readonly Ring[]): Ring[] => [
    ...[.02, .42, .56, .61, .648].map((y) => ringAt(rings, y)), [.668, .05, .05], [.7, .046, .047],
  ];
  add(cut(trunk(TORSO), 8, TORSO_ROUND), cut(trunk(TORSO_F), 8, .88), B.torso, (x, y, z, r) => {
    if (y > .66) return S.skin;
    // The opening of a V neck or a jacket: the middle of the collar's ring and of the shoulders' below it.
    if ((r === 3 || r === 4) && z > 0 && Math.abs(x) < 1e-6) return S.inner;
    return S.top;
  });
  // The seat and the waistband, the belt in the middle of it; the trousers narrow to the fly in front as the near
  // figure's do.
  const hipsOf = (rings: readonly Ring[], round: number): THREE.BufferGeometry => {
    const g = cut(rings, 8, round);
    crotch(g.getAttribute('position') as THREE.BufferAttribute);
    g.computeVertexNormals();
    return g;
  };
  add(
    hipsOf([[-.075, .085, .106, 0, 1, .09], [-.01, .182, .112, 0, 1, .124], [.064, .174, .12], [.081, .177, .125], [.098, .166, .117]], .84),
    hipsOf([[-.075, .09, .106, 0, 1, .096], [-.01, .19, .11, 0, 1, .128], [.064, .168, .114, 0, 1, .116], [.081, .171, .118], [.098, .157, .11]], .88),
    B.hips, (_x, y) => (y < .03 ? S.pants : y > .07 && y < .09 ? S.belt : S.waist),
  );
  // The head with the hair close on it: the crown in the cap's or the hair's colour, the back of the head the hair's
  // down to the nape's hairline, the jaw with a beard's share of the hair's.
  add(cut([
    [.03, .03, .022, .05, .9, .02], [.08, .08, .084, .017, 1, .08], [.18, .11, .11, -.003, 1, .114],
    [.245, .107, .1, -.008, 1, .11], [.285, .07, .062, -.01, 1, .072], [.31, .03, .028, -.01, 1, .032],
  ], 6, 2.3), null, B.head, (x, y, z) => (y > .24 ? S.crown : y > .17 && z < -.02 ? S.hair : y > .17 && z > .05 && Math.abs(x) < 1e-6 ? S.eyes : y < .1 && z > .02 ? S.jaw : S.skin));
  // Long hair, on whoever wears it (or a full head of it).
  add(cut([[-.075, .094, .058, -.056, .85], [.06, .124, .082, -.04], [.225, .118, .103, -.018], [.27, .094, .093, -.012]], 5, .9), null, B.head, () => S.hair, FAR_SHOW.hair);
  // A backpack, a bag at the left hip and a skirt, on whoever wears them.
  add(cut([[.28, .125, .055, PACK_Z], [.54, .125, .055, PACK_Z]], 4, 1), null, B.torso, () => S.bag, FAR_SHOW.backpack);
  add(cut([[0, .04, .11, .02], [.16, .04, .11, .02]], 4, 1).translate(.23, 0, 0), null, B.torso, () => S.bag, FAR_SHOW.bag);
  {
    const skirt = profile([[-.3, .215, .2, 0, .75], [.03, .189, .13], [.1, .152, .111]], 8, .88, true);
    skirt.userData.segs = 8;
    add(skirt, null, B.hips, () => S.shorts, FAR_SHOW.skirt);
  }
  // The limbs, a pair of each: their tops in a short sleeve's or a pair of shorts' colour where those are worn.
  for (let k = 0; k < 2; k++) {
    add(cut(ends([[-K.upperArm, .042, .044], [-.15, .05, .054, .003], [-.12, .051, .055, .003], [0, .055, .058]], .042, .04), 5, 1), null,
      B.upperArm + k, (_x, y) => (y > -.135 ? S.sleeve : S.arm));
    add(cut(ends([[-K.forearm, .028, .03], [0, .042, .044]], .02, .03), 5, 1), null, B.forearm + k, () => S.forearm);
    const hand = paint(new THREE.SphereGeometry(1, 4, 3).scale(.02, .06, .036).translate(-.002, -.012, .01), 0xffffff);
    hand.userData.segs = 4;
    add(hand, null, B.hand + k, () => S.hand);
    add(cut(ends([[-K.thigh, .064, .067, .002], [-.3, .075, .082, .005], [-.27, .077, .085, .005], [0, .083, .108, .006, 1, .1]], .05, .05), 5, .9), null,
      B.thigh + k, (_x, y) => (y > -.285 ? S.shorts : S.thigh));
    add(cut(ends([[-K.shin - .02, .053, .056, 0, .6], [-.19, .061, .067, -.008], [0, .064, .067, .002]], 0, .05), 5, .9), null, B.shin + k, () => S.shin);
    add(cut([[-K.ankleY, .072, (K.heel + K.toe) / 2, (K.toe - K.heel) / 2], [-.047, .07, .126, .06], [0, .062, .105, .045], [.024, .049, .07, .005, .92]], 5, .7), null,
      B.shoe + k, (_x, y) => (y < -.04 ? S.sole : S.shoe));
  }
  const g = mergeGeometries(pieces, false);
  if (!g) throw new Error('The far figure\'s pieces must match');
  for (const p of pieces) p.dispose();
  return g;
}
