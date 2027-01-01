// Caps, knitted hats, headphones and sunglasses for the crowd: one mesh, of which each instance draws the one it is of
// (carry.ts onlyItsKind), stretched to the head it is on.
import * as THREE from 'three';
import { appearanceHash as hash } from '../../sim/appearance';
import { gathered, strap } from './carry';
import { FACE_AT, HEAD, V, type Rig } from './rig';
import type { PlaceName } from './places';

const WEAR = { cap: 0, beanie: 1, headphones: 2, sunglasses: 3 } as const;
type Wear = keyof typeof WEAR;

/** A head at rest as hats fit it, hair and all (m, about the head's joint): at the brow its half width, back and front, and how high it is; its half width at the ears. */
export interface Skull {
  brow: number;
  wide: number;
  back: number;
  front: number;
  top: number;
  ears: number;
  earsAt: number;
  eyes: number;
  /** The bridge of the nose. */
  nose: number;
}

export function skullOf(geometry: THREE.BufferGeometry, rig: Rig): Skull {
  const p = geometry.getAttribute('position');
  const bone = geometry.getAttribute('_bone') ?? geometry.getAttribute('aBone');
  const at = rig.restP[HEAD]!;
  const eye = rig.restP[FACE_AT]!;
  const eyes = eye.y - at.y;
  const out: Skull = { brow: eyes + 0.05, wide: 0.06, back: -0.06, front: eye.z - at.z, top: eyes + 0.1, ears: 0.06, earsAt: eyes - 0.018, eyes, nose: eye.z - at.z };
  for (let i = 0; i < p.count; i++) {
    if (Math.round(bone.getX(i)) !== HEAD) continue;
    const [x, y, z] = [Math.abs(p.getX(i) - at.x), p.getY(i) - at.y, p.getZ(i) - at.z];
    if (y > out.brow - 0.012) {
      out.wide = Math.max(out.wide, x);
      out.back = Math.min(out.back, z);
      out.front = Math.max(out.front, z);
      out.top = Math.max(out.top, y);
    } else if (Math.abs(y - out.earsAt) < 0.03 && Math.abs(z - (eye.z - at.z) + 0.1) < 0.03) out.ears = Math.max(out.ears, x);
    if (Math.abs(y - eyes) < 0.02 && x < 0.012) out.nose = Math.max(out.nose, z);
  }
  return out;
}

/** The half of a ball drawn out towards its corners by `square`: 1 to every side and to the top, `n` rings of it, its foot `low` under the middle. */
function dome(square: number, low: number, n: number, round = 20): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, round, n, 0, Math.PI * 2, 0, Math.PI / 2);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const r = Math.hypot(p.getX(i), p.getZ(i));
    const k = r > 1e-4 ? (Math.min(1, r) ** (1 - square)) / r : 0;
    p.setXYZ(i, p.getX(i) * k, y > 1e-4 ? y ** (1 - square * 0.35) : -low, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
}

/** The peak of a cap: from the crown's foot ahead and down, its sides lower than its middle. */
function peak(under: number): THREE.BufferGeometry {
  const [pos, index]: [number[], number[]] = [[], []];
  const [A, B] = [12, 4];
  for (let i = 0; i <= A; i++) {
    const a = (i / A - 0.5) * 1.75;
    for (let j = 0; j <= B; j++) {
      const t = j / B;
      const out = Math.cos(a * 0.9) ** 0.55;
      pos.push(Math.sin(a) * (1 + 0.1 * t * out), -under - 0.1 * t - 0.34 * Math.sin(a) ** 2 * (0.25 + 0.75 * t), Math.cos(a) * 0.98 + 0.66 * t * out);
    }
  }
  for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) {
    const o = i * (B + 1) + j;
    const quad = [o, o + 1, o + B + 1, o + 1, o + B + 2, o + B + 1];
    index.push(...(under ? [...quad].reverse() : quad));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export function headwearGeometry(): THREE.BufferGeometry {
  const parts: Array<{ g: THREE.BufferGeometry; kind: number; shade: THREE.Color }> = [];
  const add = (kind: Wear, shade: number, g: THREE.BufferGeometry) => parts.push({ g, kind: WEAR[kind], shade: new THREE.Color(shade, shade, shade) });
  add('cap', 1, dome(0.3, 0.12, 7));
  add('cap', 0.82, peak(0));
  add('cap', 0.4, peak(0.035));
  add('cap', 0.75, new THREE.SphereGeometry(0.07, 6, 4).scale(1, 0.5, 1).translate(0, 1, 0));
  add('beanie', 1, dome(0.16, 0, 8));
  // (Its edge is turned up, twice as thick.)
  const edge = new THREE.CylinderGeometry(1.03, 1.05, 0.5, 20, 2, true);
  const e = edge.getAttribute('position');
  for (let i = 0; i < e.count; i++) if (Math.abs(e.getY(i)) < 0.01) e.setXYZ(i, e.getX(i) * 1.04, e.getY(i), e.getZ(i) * 1.04);
  edge.computeVertexNormals();
  add('beanie', 0.84, edge.translate(0, -0.08, 0));
  add('beanie', 0.5, new THREE.RingGeometry(0.96, 1.04, 20).rotateX(-Math.PI / 2).translate(0, 0.17, 0));
  // Headphones: x to the ears, y from them up to the crown.
  add('headphones', 1, strap(Array.from({ length: 11 }, (_, i) => {
    const a = (i / 10) * Math.PI;
    return [Math.cos(a) * (1.02 + 0.1 * Math.sin(a)), 0.1 + 0.96 * Math.sin(a) ** 0.8, 0] as const;
  }), [0, 0, 1], 0.2, 0.07, 20));
  for (const s of [1, -1]) {
    add('headphones', 0.9, new THREE.CylinderGeometry(0.3, 0.34, 0.2, 14).rotateZ((-s * Math.PI) / 2).translate(s * 1.17, 0, 0));
    add('headphones', 0.35, new THREE.CylinderGeometry(0.34, 0.33, 0.14, 14).rotateZ((-s * Math.PI) / 2).translate(s * 1.02, 0, 0));
  }
  // Sunglasses (m, about the bridge of the nose): two lenses, a bridge, and arms to the ears.
  for (const s of [1, -1]) {
    const lens = new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(0.027, 0.0215, 0.006);
    add('sunglasses', 0.35, lens.rotateY(s * 0.16).translate(s * 0.032, 0, 0.004));
    add('sunglasses', 1, new THREE.TorusGeometry(0.0245, 0.0017, 4, 16).scale(1.12, 0.9, 1).rotateY(s * 0.16).translate(s * 0.032, 0, 0.004));
    add('sunglasses', 1, new THREE.BoxGeometry(0.0025, 0.005, 0.1).translate(s * 0.066, 0.006, -0.05));
  }
  add('sunglasses', 1, new THREE.BoxGeometry(0.016, 0.003, 0.003).translate(0, 0.004, 0.007));
  return gathered(parts);
}

/** Whose hair, hood or helmet leaves no room for a hat; and who has glasses on already. */
const NO_HAT = new Set(['male_adult_12', 'male_adult_04', 'male_adult_15', 'male_adult_17', 'male_adult_18', 'delivery_male_01', 'wood_male_01', 'female_adult_06', 'female_adult_03', 'female_adult_17', 'business_female_03', 'female_party_01', 'female_party_02', 'sports_male_02']);
const CAPS = [0x17181b, 0x1f2836, 0x1f2836, 0x3c3e41, 0x5a5346, 0x7a7466, 0x3c2528, 0x2c3a30, 0xb9b4a8];
const KNITS = [0x17181b, 0x2a2d33, 0x3b3f46, 0x5b2426, 0x67604f, 0x23324a, 0x8f8a80, 0x4b5240];
const PHONES = [0x111214, 0x111214, 0x1b1c20, 0xbdbab3, 0x2b3446];

export interface Headwear {
  /** What is on his head, and by day on his nose. */
  kind: number;
  colour: number;
  shades: boolean;
}

/** What a civilian of this id has on his head, drawn as `body`: one in six or so something, more up in the mountains. */
export function headwearOf(id: number, body: string, woman: boolean, place: PlaceName): Headwear {
  const u = hash(id, 161);
  const out: Headwear = { kind: -1, colour: 0, shades: hash(id, 162) < (place === 'shore' ? 0.3 : 0.15) && body !== 'female_adult_06' };
  const of = (list: readonly number[]) => list[Math.floor(hash(id, 163) * list.length)]!;
  const set = (kind: Wear, list: readonly number[]) => Object.assign(out, { kind: WEAR[kind], colour: of(list) });
  const office = body.startsWith('business');
  const hat = !office && !NO_HAT.has(body) && !/^(construction|police|security|medical|gardener)/.test(body);
  const [caps, knits] = place === 'mountain' ? [0.16, 0.5] : woman ? [0.05, 0.08] : [0.17, 0.25];
  if (hat && u < caps) set('cap', CAPS);
  else if (hat && u < knits) set('beanie', KNITS);
  else if (u > 0.9 && body !== 'female_adult_06' && !/^(construction|police|security)/.test(body)) set('headphones', PHONES);
  return out;
}

const M = { a: new THREE.Matrix4(), at: V(), size: V(), turn: new THREE.Quaternion(), back: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.13) };
const FLAT = new THREE.Quaternion();

/** Where `kind` goes on a head posed at `at`, turned by `turn` from rest, `k` times its size at rest. */
export function onHead(skull: Skull, kind: number, at: THREE.Vector3, turn: THREE.Quaternion, k: number, out: THREE.Matrix4): THREE.Matrix4 {
  const deep = (skull.front - skull.back) / 2;
  const middle = (skull.front + skull.back) / 2;
  if (kind === WEAR.sunglasses) M.a.compose(M.at.set(0, skull.eyes + 0.002, skull.nose + 0.006), FLAT, M.size.setScalar(1));
  else if (kind === WEAR.headphones) M.a.compose(M.at.set(0, skull.earsAt, middle - 0.004), FLAT, M.size.set(skull.ears + 0.004, skull.top - skull.earsAt + 0.006, skull.ears + 0.004));
  else {
    const loose = kind === WEAR.beanie ? 0.006 : 0.008;
    M.a.compose(M.at.set(0, skull.brow, middle), M.back, M.size.set(skull.wide + loose, skull.top - skull.brow + (kind === WEAR.beanie ? 0.018 : 0.012), deep + loose));
  }
  out.makeRotationFromQuaternion(turn).scale(M.size.setScalar(k)).setPosition(at);
  return out.multiply(M.a);
}
