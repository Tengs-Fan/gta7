// Headphones and sunglasses for the crowd: one mesh, of which each instance draws the one it is of (carry.ts onlyItsKind),
// stretched to the head it is on. (Hats are the scans' own: a modelled one beside them looks like a bowl.)
import * as THREE from 'three';
import { appearanceHash as hash } from '../../sim/appearance';
import { gathered, strap } from './carry';
import { FACE_AT, HEAD, V, type Rig } from './rig';
import type { PlaceName } from './places';

export const WEAR = { headphones: 0, sunglasses: 1 } as const;
type Wear = keyof typeof WEAR;

/** A head at rest as headphones fit it, hair and all (m, about the head's joint): at the brow its back and front, and how high it is; its half width at the ears. */
export interface Skull {
  brow: number;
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
  const out: Skull = { brow: eyes + 0.05, back: -0.06, front: eye.z - at.z, top: eyes + 0.1, ears: 0.06, earsAt: eyes - 0.018, eyes, nose: eye.z - at.z };
  for (let i = 0; i < p.count; i++) {
    if (Math.round(bone.getX(i)) !== HEAD) continue;
    const [x, y, z] = [Math.abs(p.getX(i) - at.x), p.getY(i) - at.y, p.getZ(i) - at.z];
    if (y > out.brow - 0.012) {
      out.back = Math.min(out.back, z);
      out.front = Math.max(out.front, z);
      out.top = Math.max(out.top, y);
    } else if (Math.abs(y - out.earsAt) < 0.03 && Math.abs(z - (eye.z - at.z) + 0.1) < 0.03) out.ears = Math.max(out.ears, x);
    if (Math.abs(y - eyes) < 0.02 && x < 0.012) out.nose = Math.max(out.nose, z);
  }
  return out;
}

/** A lens of sunglasses (m): flat above, round below, its outer side higher; `grow` larger for the frame. */
function lens(s: number, grow: number, bulge: number): THREE.BufferGeometry {
  const [pos, index]: [number[], number[]] = [[0, -0.002, bulge], []];
  const n = 20;
  for (let r = 1; r <= 2; r++) for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const [c, d] = [Math.cos(a), Math.sin(a)];
    const x = Math.sign(c) * Math.abs(c) ** 0.72 * (0.0265 + grow);
    const y = d > 0 ? d ** 0.55 * (0.0165 + grow) + 0.0035 * c : -(Math.abs(d) ** 0.85) * (0.0215 + grow) + 0.0025 * c;
    pos.push((s * x * r) / 2, (y * r) / 2, bulge * (1 - (r / 2) ** 2));
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const tris = [[0, 1 + i, 1 + j], [1 + i, 1 + n + i, 1 + j], [1 + j, 1 + n + i, 1 + n + j]];
    for (const [p, q, t] of tris as Array<[number, number, number]>) index.push(...(s > 0 ? [p, q, t] : [p, t, q]));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g.rotateY(s * 0.2).translate(s * 0.0335, 0, -0.001);
}

export function headwearGeometry(): THREE.BufferGeometry {
  const parts: Array<{ g: THREE.BufferGeometry; kind: number; shade: THREE.Color }> = [];
  const add = (kind: Wear, shade: number, g: THREE.BufferGeometry) => parts.push({ g, kind: WEAR[kind], shade: new THREE.Color(shade, shade, shade) });
  // Headphones: x to the ears, y from them up to the crown.
  add('headphones', 1, strap(Array.from({ length: 11 }, (_, i) => {
    const a = (i / 10) * Math.PI;
    return [Math.cos(a) * (1.02 + 0.1 * Math.sin(a)), 0.1 + 0.9 * Math.sin(a) ** 0.8, 0] as const;
  }), [0, 0, 1], 0.2, 0.07, 20));
  for (const s of [1, -1]) {
    add('headphones', 0.9, new THREE.CylinderGeometry(0.27, 0.31, 0.18, 16).rotateZ((-s * Math.PI) / 2).translate(s * 1.15, 0, 0));
    add('headphones', 0.35, new THREE.CylinderGeometry(0.31, 0.3, 0.14, 16).rotateZ((-s * Math.PI) / 2).translate(s * 1.02, 0, 0));
  }
  // Sunglasses (m, about the bridge of the nose): two lenses in their frames, a bridge, and arms to the ears.
  for (const s of [1, -1]) {
    add('sunglasses', 1, lens(s, 0.0025, 0.0035));
    add('sunglasses', 0.3, lens(s, 0, 0.005));
    add('sunglasses', 1, strap([[s * 0.0615, 0.011, -0.011], [s * 0.071, 0.01, -0.03], [s * 0.074, 0.006, -0.08], [s * 0.073, -0.004, -0.105]], [0, 1, 0], 0.006, 0.0025, 6));
  }
  add('sunglasses', 1, strap([[-0.01, 0.006, 0.004], [0, 0.009, 0.007], [0.01, 0.006, 0.004]], [0, 1, 0], 0.004, 0.003, 4));
  return gathered(parts);
}

const PHONES = [0x111214, 0x111214, 0x1b1c20, 0xbdbab3, 0x2b3446];

export interface Headwear {
  /** What is on his head, and by day on his nose. */
  kind: number;
  colour: number;
  shades: boolean;
}

/** Who has something over his ears or on his nose already, or is at a work that has him hear and be known. */
const COVERED = /^(construction|police|security|fire|female_adult_06|male_adult_15|male_adult_18|female_party_02|male_adult_04)/;
/** Whose own glasses, goggles or visor leave no room for others. */
const GLASSES = new Set(['business_female_02', 'construction_male_01', 'fire_male_06', 'police_male_02']);

/** What a civilian of this id has over his ears, drawn as `body`, and whether he wears sunglasses by day. */
export function headwearOf(id: number, body: string, place: PlaceName): Headwear {
  const on = hash(id, 161) > 0.9 && !COVERED.test(body);
  return {
    kind: on ? WEAR.headphones : -1,
    colour: PHONES[Math.floor(hash(id, 163) * PHONES.length)]!,
    shades: hash(id, 162) < (place === 'shore' ? 0.26 : 0.12) && body !== 'female_adult_06' && !GLASSES.has(body),
  };
}

const M = { a: new THREE.Matrix4(), at: V(), size: V() };
const FLAT = new THREE.Quaternion();

/** Where `kind` goes on a head posed at `at`, turned by `turn` from rest, `k` times its size at rest. */
export function onHead(skull: Skull, kind: number, at: THREE.Vector3, turn: THREE.Quaternion, k: number, out: THREE.Matrix4): THREE.Matrix4 {
  const middle = (skull.front + skull.back) / 2;
  if (kind === WEAR.sunglasses) M.a.compose(M.at.set(0, skull.eyes + 0.002, skull.nose + 0.006), FLAT, M.size.setScalar(1));
  else M.a.compose(M.at.set(0, skull.earsAt, middle - 0.004), FLAT, M.size.set(skull.ears + 0.002, skull.top - skull.earsAt + 0.004, skull.ears + 0.002));
  out.makeRotationFromQuaternion(turn).scale(M.size.setScalar(k)).setPosition(at);
  return out.multiply(M.a);
}
