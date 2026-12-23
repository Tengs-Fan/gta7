// The people as scanned bodies (Microsoft Rocketbox, MIT; packed by scripts/assets/people): one batch a person and level
// of detail, skinned from a texture of bone matrices a row an instance.
//
// Two things turn the bones. Out walking, running or standing about with empty hands, motion capture does. In every
// other pose (aiming, driving, on a bench, down, swimming) they follow the joints CrowdView works out from the
// simulation: the spine and head as it turns them, hands and feet brought exactly to its hands and ankles by two-bone
// IK on the body's own limbs. The two blend, bone by bone.
import * as THREE from 'three';
import { clamp, damp, wrapAngle } from '../core/math';
import type { Character } from '../sim/entities';
import { isWoman } from '../sim/appearance';
import { SKELETON } from '../sim/pose';
import MOVES_RAW from '../assets/people/moves.json';

export const BONES = [
  'Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
  'L Clavicle', 'L UpperArm', 'L Forearm', 'L Hand', 'R Clavicle', 'R UpperArm', 'R Forearm', 'R Hand',
  'L Thigh', 'L Calf', 'L Foot', 'L Toe0', 'R Thigh', 'R Calf', 'R Foot', 'R Toe0',
] as const;
const N = BONES.length;
const PELVIS = 0;
const NECK = 4;
const HEAD = 5;
const ARMS = [7, 11] as const;
const LEGS = [14, 18] as const;
const LOD_COUNT = 3;
/** Drawn at the first level of detail he is at least this tall for (pixels). */
const LOD_PIXELS = [170, 60, 0] as const;
const MAX = 240;
const MAX_EACH = 64;
const TEXELS = N * 3;
const PER_ROW = 8;
const WIDTH = TEXELS * PER_ROW;
/** Wrist to the middle of the palm of a Rocketbox hand (m). */
const PALM = 0.085;
/** How fast motion capture takes over from the simulation's joints and gives way to them (1/s). */
const TAKE_OVER = 9;
/** Someone standing looks round once in this long (s). */
const LOOK_EVERY = 24;

interface Clip {
  frames: number;
  seconds: number;
  /** Metres a cycle covers; 0 standing still. */
  stride: number;
  p: number[];
  q: Float32Array;
}

function decodeClip(raw: { frames: number; seconds: number; stride: number; p: number[]; q: string }): Clip {
  const bytes = Uint8Array.from(atob(raw.q), (c) => c.charCodeAt(0));
  const ints = new Int16Array(bytes.buffer);
  return { frames: raw.frames, seconds: raw.seconds, stride: raw.stride, p: raw.p, q: Float32Array.from(ints, (v) => v / 32767) };
}

interface Moves {
  idle: Clip[];
  walk: Clip;
  brisk: Clip;
  run: Clip;
  sprint: Clip;
}

let moves: { m: Moves; f: Moves } | null = null;
function motions(): { m: Moves; f: Moves } {
  if (moves) return moves;
  const raw = MOVES_RAW as Record<string, { frames: number; seconds: number; stride: number; p: number[]; q: string }>;
  const c = (n: string) => decodeClip(raw[n]!);
  const brisk = c('m_walk_fast_01');
  moves = {
    m: { idle: [c('m_idle_neutral_01'), c('m_idle_look_around_01')], walk: c('m_walk_neutral_01'), brisk, run: c('m_run_neutral_01'), sprint: c('m_run_fast_01') },
    f: { idle: [c('f_idle_neutral_01'), c('f_idle_look_around_01')], walk: c('f_walk_neutral_01'), brisk: c('f_walk_neutral_01'), run: c('f_run_neutral_01'), sprint: c('f_run_fast_01') },
  };
  return moves;
}

/** One body: its rest pose worked out for posing, and its batches. */
interface Person {
  name: string;
  woman: boolean;
  parent: number[];
  /** Each bone's turn and place at rest, its inverse turn, and its place in its parent's frame. */
  restQ: THREE.Quaternion[];
  restInv: THREE.Quaternion[];
  restP: THREE.Vector3[];
  offset: THREE.Vector3[];
  /** For a limb's bone: its turn at rest seen from the limb's own frame (limbFrame at rest). */
  limb: Map<number, THREE.Quaternion>;
  length: Map<number, number>;
  hip: number;
  ankle: number;
  lods: Batch[];
}

interface Batch {
  mesh: THREE.Mesh;
  geometry: THREE.InstancedBufferGeometry;
  row: Float32Array;
  fade: Float32Array;
  n: number;
}

/** What is kept of a character from frame to frame. */
interface State {
  person: Person;
  /** Share of motion capture (0 the simulation's joints). */
  mocap: number;
  walk: number;
  /** How long he has stood (s). */
  still: number;
  phase: number;
  x: number;
  z: number;
  speed: number;
  frame: number;
}

export const CAST = {
  player: ['male_adult_12'],
  cop: { m: ['security_male_01'], f: ['security_female_01'] },
  swat: ['police_male_02'],
  gang: { m: ['male_adult_10', 'male_adult_17', 'male_adult_18', 'male_adult_04', 'male_adult_20'], f: ['female_adult_13', 'female_adult_08'] },
  mission: ['male_adult_03', 'male_adult_06', 'business_male_02', 'male_adult_11', 'male_adult_13'],
  civilian: {
    m: ['male_adult_01', 'male_adult_02', 'male_adult_03', 'male_adult_04', 'male_adult_06', 'male_adult_07', 'male_adult_08', 'male_adult_09', 'male_adult_11', 'male_adult_13', 'male_adult_14', 'male_adult_16', 'male_adult_20', 'business_male_02'],
    f: ['female_adult_01', 'female_adult_02', 'female_adult_03', 'female_adult_05', 'female_adult_07', 'female_adult_08', 'female_adult_11', 'female_adult_13', 'female_adult_14', 'female_adult_15', 'female_adult_17', 'business_female_01'],
  },
} as const;

const V = () => new THREE.Vector3();
const Q = () => new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);
const T = {
  a: V(), b: V(), c: V(), d: V(), x: V(), y: V(), z: V(), q: Q(), r: Q(), yaw: Q(), m: new THREE.Matrix4(), s: V(),
  target: V(), pole: V(), mid: V(), side: V(),
};

/** The frame of a limb from `a` to `b`: its -y along it, its x towards `side` (CrowdView.bone). */
function limbFrame(a: THREE.Vector3, b: THREE.Vector3, side: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  const y = T.y.subVectors(a, b).normalize();
  const x = T.x.copy(side).addScaledVector(y, -side.dot(y));
  if (x.lengthSq() < 1e-8) x.set(0, 0, 1).addScaledVector(y, -y.z);
  x.normalize();
  T.z.crossVectors(x, y);
  return out.setFromRotationMatrix(T.m.makeBasis(x, y, T.z));
}

/** Where the middle joint of a two-bone limb from `a` towards `t` goes, bent towards `pole`; `t` is drawn in to its reach. */
function middle(a: THREE.Vector3, t: THREE.Vector3, pole: THREE.Vector3, l1: number, l2: number, out: THREE.Vector3): void {
  const d = T.a.subVectors(t, a);
  const reach = clamp(d.length(), Math.abs(l1 - l2) + 1e-3, (l1 + l2) * 0.999);
  d.normalize();
  t.copy(a).addScaledVector(d, reach);
  const along = (l1 * l1 - l2 * l2 + reach * reach) / (2 * reach);
  const off = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const p = T.b.subVectors(pole, a);
  p.addScaledVector(d, -p.dot(d));
  if (p.lengthSq() < 1e-8) p.set(0, 0, 1).addScaledVector(d, -d.z);
  out.copy(a).addScaledVector(d, along).addScaledVector(p.normalize(), off);
}

function hash(id: number, salt: number): number {
  let h = Math.imul(id ^ (salt * 0x9e3779b1), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export type MaterialPatch = (shader: THREE.WebGLProgramParametersWithUniforms) => void;

export class AvatarCrowd {
  readonly group = new THREE.Group();
  private readonly people = new Map<string, Person>();
  private readonly states = new Map<Character, State>();
  private readonly data: Float32Array;
  private readonly bones: THREE.DataTexture;
  /** Where each row's head turns. */
  private readonly heads = new Float32Array(MAX * 3);
  private rows = 0;
  private frame = 0;
  private time = 0;
  /** The character being posed, and the simulation's joints put for him so far (CrowdView.put). */
  private now: State | null = null;
  private readonly body = new THREE.Matrix4();
  private readonly head = new THREE.Matrix4();
  private hasBody = false;
  private hasHead = false;
  private readonly limbs = Array.from({ length: 4 }, () => ({ on: false, mid: V(), end: V(), side: V(), q: Q() }));
  private readonly pending = { root: V(), mid: V(), side: V() };
  private readonly q: THREE.Quaternion[] = BONES.map(Q);
  private readonly p: THREE.Vector3[] = BONES.map(V);
  private readonly mq: THREE.Quaternion[] = BONES.map(Q);
  private readonly mp = V();

  constructor(private readonly patch: MaterialPatch, private readonly depthPatch: MaterialPatch) {
    this.group.name = 'people';
    const rows = Math.ceil(MAX / PER_ROW);
    this.data = new Float32Array(WIDTH * rows * 4);
    this.bones = new THREE.DataTexture(this.data, WIDTH, rows, THREE.RGBAFormat, THREE.FloatType);
    this.bones.minFilter = this.bones.magFilter = THREE.NearestFilter;
    this.bones.needsUpdate = true;
  }

  get ready(): boolean {
    return this.people.size > 0;
  }

  get drawn(): number {
    return this.rows;
  }

  /** Where every head drawn last frame turns. */
  drawnHeads(): THREE.Vector3[] {
    return Array.from({ length: this.rows }, (_, i) => new THREE.Vector3().fromArray(this.heads, i * 3));
  }

  /** Adds a body from its decoded GLB (scripts/assets/people/build.mjs). */
  add(name: string, scene: THREE.Object3D): void {
    const rest = (scene.userData.rest ?? scene.children[0]?.userData.rest) as Array<{ name: string; parent: number; q: number[]; p: number[] }>;
    const restQ = rest.map((r) => new THREE.Quaternion().fromArray(r.q).normalize());
    const restP = rest.map((r) => new THREE.Vector3().fromArray(r.p));
    const restInv = restQ.map((q) => q.clone().invert());
    const parent = rest.map((r) => r.parent);
    const offset = rest.map((r, i) => (r.parent < 0 ? V() : restP[i]!.clone().sub(restP[r.parent]!).applyQuaternion(restInv[r.parent]!)));
    const limb = new Map<number, THREE.Quaternion>();
    const length = new Map<number, number>();
    for (const root of [...ARMS, ...LEGS]) {
      for (const b of [root, root + 1]) {
        limb.set(b, limbFrame(restP[b]!, restP[b + 1]!, X, new THREE.Quaternion()).invert().multiply(restQ[b]!));
        length.set(b, restP[b]!.distanceTo(restP[b + 1]!));
      }
    }
    // A hand goes on along its forearm.
    for (const root of ARMS) limb.set(root + 2, limbFrame(restP[root + 1]!, restP[root + 2]!, X, new THREE.Quaternion()).invert().multiply(restQ[root + 2]!));
    const lods: Batch[] = [];
    let material: THREE.MeshStandardMaterial | null = null;
    const depth = new THREE.MeshDepthMaterial();
    depth.onBeforeCompile = (shader) => {
      this.depthPatch(shader);
      this.skin(shader, false);
    };
    depth.customProgramCacheKey = () => 'people-depth';
    for (let i = 0; i < LOD_COUNT; i++) {
      const src = scene.getObjectByName(`lod${i}`) as THREE.Mesh | undefined;
      if (!src) continue;
      if (!material) {
        material = src.material as THREE.MeshStandardMaterial;
        material.transparent = false;
        material.alphaTest = 0.4;
        material.side = THREE.DoubleSide;
        if (material.map) material.map.anisotropy = 4;
        material.onBeforeCompile = (shader) => {
          this.patch(shader);
          this.skin(shader, true);
        };
        material.customProgramCacheKey = () => 'people';
        material.userData.contactShadow = false;
      }
      const geometry = new THREE.InstancedBufferGeometry();
      geometry.setIndex(src.geometry.index);
      for (const [from, to] of [['position', 'position'], ['normal', 'normal'], ['uv', 'uv'], ['_bone', 'aBone'], ['_weight', 'aWeight']] as const) geometry.setAttribute(to, src.geometry.getAttribute(from));
      const row = new Float32Array(MAX_EACH);
      const fade = new Float32Array(MAX_EACH);
      geometry.setAttribute('aRow', new THREE.InstancedBufferAttribute(row, 1).setUsage(THREE.DynamicDrawUsage));
      geometry.setAttribute('instanceFade', new THREE.InstancedBufferAttribute(fade, 1).setUsage(THREE.DynamicDrawUsage));
      geometry.instanceCount = 0;
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = `person-${name}-${i}`;
      mesh.customDepthMaterial = depth;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.group.add(mesh);
      lods.push({ mesh, geometry, row, fade, n: 0 });
    }
    if (!lods.length) return;
    this.people.set(name, { name, woman: name.includes('female'), parent, restQ, restInv, restP, offset, limb, length, hip: restP[LEGS[0]]!.y, ankle: restP[LEGS[0] + 2]!.y, lods });
  }

  private skin(shader: THREE.WebGLProgramParametersWithUniforms, lit: boolean): void {
    shader.uniforms.boneRows = { value: this.bones };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform highp sampler2D boneRows;
attribute vec4 aBone;
attribute vec4 aWeight;
attribute float aRow;
vec4 boneTexel( int i ) {
  int t = int( aRow + 0.5 ) * ${TEXELS} + i;
  return texelFetch( boneRows, ivec2( t % ${WIDTH}, t / ${WIDTH} ), 0 );
}`,
      )
      .replace(
        'void main() {',
        `void main() {
	vec4 bone0 = vec4( 0.0 );
	vec4 bone1 = vec4( 0.0 );
	vec4 bone2 = vec4( 0.0 );
	for ( int i = 0; i < 4; i ++ ) {
		if ( aWeight[ i ] <= 0.0 ) continue;
		int b = int( aBone[ i ] + 0.5 ) * 3;
		bone0 += aWeight[ i ] * boneTexel( b );
		bone1 += aWeight[ i ] * boneTexel( b + 1 );
		bone2 += aWeight[ i ] * boneTexel( b + 2 );
	}
	// (Weights rounded to bytes do not add up to 1, and a 250th short moves a point a metre a few hundred metres out.)
	float bones = 1.0 / dot( aWeight, vec4( 1.0 ) );
	bone0 *= bones;
	bone1 *= bones;
	bone2 *= bones;`,
      )
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  vec4 p = vec4( transformed, 1.0 );
  transformed = vec3( dot( bone0, p ), dot( bone1, p ), dot( bone2, p ) );
}`);
    if (lit) shader.vertexShader = shader.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
objectNormal = normalize( vec3( dot( bone0.xyz, objectNormal ), dot( bone1.xyz, objectNormal ), dot( bone2.xyz, objectNormal ) ) + vec3( 0.0, 1e-5, 0.0 ) );`);
  }

  /** Who `c` is drawn as: by role and id, his for as long as he is in the world. Null until a body for him is loaded. */
  private castOf(c: Character, local: boolean): Person | null {
    let list: readonly string[];
    const sex = isWoman(c) ? 'f' : 'm';
    if (local) list = CAST.player;
    else if (c.role === 'player') list = CAST.civilian.m;
    else if (c.role === 'cop' || c.role === 'gang') list = CAST[c.role][sex];
    else if (c.role === 'swat') list = CAST.swat;
    else if (c.role === 'mission') list = CAST.mission;
    else list = CAST.civilian[sex];
    const at = Math.floor(hash(c.id, 7) * list.length);
    for (let i = 0; i < list.length; i++) {
      const p = this.people.get(list[(at + i) % list.length]!);
      if (p) return p;
    }
    return null;
  }

  begin(dt: number): void {
    this.frame++;
    this.time += dt;
    this.rows = 0;
    this.now = null;
    for (const p of this.people.values()) for (const b of p.lods) b.n = 0;
  }

  /** Starts `c`; false when he has no body here and CrowdView must draw its own figure. */
  start(c: Character, local: boolean): boolean {
    this.now = null;
    if (!this.people.size || this.rows >= MAX) return false;
    let s = this.states.get(c);
    if (!s) {
      const person = this.castOf(c, local);
      if (!person) return false;
      s = { person, mocap: 1, walk: 0, still: hash(c.id, 5) * LOOK_EVERY, phase: hash(c.id, 3), x: c.pos.x, z: c.pos.z, speed: 0, frame: this.frame };
      this.states.set(c, s);
    }
    this.now = s;
    this.hasBody = this.hasHead = false;
    for (const l of this.limbs) l.on = false;
    return true;
  }

  get posing(): boolean {
    return this.now !== null;
  }

  /** A body part CrowdView has put at `m`: the joints it stands for. */
  part(name: string, m: THREE.Matrix4): void {
    const w = this.pending;
    switch (name) {
      case 'torso':
        this.body.copy(m);
        this.hasBody = true;
        break;
      case 'head':
        this.head.copy(m);
        this.hasHead = true;
        break;
      case 'upperArm':
      case 'thigh':
        w.root.setFromMatrixPosition(m);
        w.side.setFromMatrixColumn(m, 0).normalize();
        break;
      case 'forearm':
      case 'shin':
        w.mid.setFromMatrixPosition(m);
        break;
      case 'hand': {
        const l = this.limbs[m.determinant() < 0 ? 1 : 0]!;
        l.on = true;
        l.mid.copy(w.mid);
        l.end.setFromMatrixPosition(m);
        l.side.copy(w.side);
        break;
      }
      case 'shoe': {
        // Which leg: the side of the trunk its hip is on.
        T.a.setFromMatrixPosition(this.body);
        const l = this.limbs[T.b.setFromMatrixColumn(this.body, 0).dot(T.c.subVectors(w.root, T.a)) >= 0 ? 2 : 3]!;
        l.on = true;
        l.mid.copy(w.mid);
        l.end.setFromMatrixPosition(m);
        l.side.copy(w.side);
        m.decompose(T.a, l.q, T.s);
        break;
      }
    }
  }

  /**
   * Finishes the character begun: `free` when nothing but his own gait moves him (motion capture), `tall` his height on
   * screen in pixels, `fade` his share of the screen's pixels.
   */
  finish(c: Character, free: boolean, tall: number, fade: number, dt: number): void {
    const s = this.now;
    this.now = null;
    if (!s || !this.hasBody) return;
    const P = s.person;
    const k = c.appearance.height;
    const fresh = s.frame < this.frame - 1;
    s.frame = this.frame;
    // Walking backwards or sideways (a fight, an aim just dropped) is not in the motions.
    const dx = c.pos.x - s.x;
    const dz = c.pos.z - s.z;
    if (free && c.speed > 0.5 && dx * dx + dz * dz > 1e-6 && Math.abs(wrapAngle(Math.atan2(dx, dz) - c.heading)) > 1.2) free = false;
    s.x = c.pos.x;
    s.z = c.pos.z;
    s.mocap = fresh ? (free ? 1 : 0) : clamp(s.mocap + (free ? dt : -dt) * TAKE_OVER, 0, 1);
    s.speed = fresh ? c.speed : damp(s.speed, c.speed, 10, dt);
    s.walk = fresh ? (c.speed > 0.3 ? 1 : 0) : damp(s.walk, c.speed > 0.3 ? 1 : 0, 9, dt);
    s.still = c.speed > 0.3 ? 0 : s.still + dt;
    if (s.mocap < 1) this.fromJoints(P, k);
    if (s.mocap > 0) {
      this.fromMotion(P, c, s, k, dt);
      const w = s.mocap * s.mocap * (3 - 2 * s.mocap);
      if (s.mocap >= 1) {
        for (let b = 0; b < N; b++) this.q[b]!.copy(this.mq[b]!);
        this.p[PELVIS]!.copy(this.mp);
      } else {
        for (let b = 0; b < N; b++) this.q[b]!.slerp(this.mq[b]!, w);
        this.p[PELVIS]!.lerp(this.mp, w);
      }
    }
    this.chain(P, k, 1);
    const row = this.rows++;
    this.write(P, k, row);
    this.p[HEAD]!.toArray(this.heads, row * 3);
    let level = 0;
    while (level < P.lods.length - 1 && tall < LOD_PIXELS[level]!) level++;
    const b = P.lods[level]!;
    if (b.n >= MAX_EACH) return;
    b.row[b.n] = row;
    b.fade[b.n] = fade;
    b.n++;
  }

  end(): void {
    for (const p of this.people.values()) {
      for (const b of p.lods) {
        b.mesh.visible = b.n > 0;
        b.geometry.instanceCount = b.n;
        if (!b.n) continue;
        for (const name of ['aRow', 'instanceFade']) {
          const a = b.geometry.getAttribute(name) as THREE.BufferAttribute;
          a.clearUpdateRanges();
          a.addUpdateRange(0, b.n);
          a.needsUpdate = true;
        }
      }
    }
    for (const [c, s] of this.states) if (s.frame < this.frame - 120 || c.removed) if (s.frame < this.frame) this.states.delete(c);
    if (this.rows) {
      const end = this.rows * TEXELS * 4;
      this.bones.clearUpdateRanges();
      for (let at = 0; at < end; at += WIDTH * 4) this.bones.addUpdateRange(at, Math.min(WIDTH * 4, end - at));
      this.bones.needsUpdate = true;
    }
  }

  reset(): void {
    this.states.clear();
  }

  /** Every bone's place from the pelvis's and their turns, from bone `from` on. */
  private chain(P: Person, k: number, from: number): void {
    for (let b = from; b < N; b++) {
      const at = P.parent[b]!;
      this.p[b]!.copy(P.offset[b]!).multiplyScalar(k).applyQuaternion(this.q[at]!).add(this.p[at]!);
    }
  }

  private write(P: Person, k: number, row: number): void {
    const d = this.data;
    let o = row * TEXELS * 4;
    for (let b = 0; b < N; b++) {
      const q = T.q.copy(this.q[b]!).multiply(P.restInv[b]!);
      const e = T.m.makeRotationFromQuaternion(q).elements;
      const at = this.p[b]!;
      const r = P.restP[b]!;
      const t = [at.x, at.y, at.z];
      for (let i = 0; i < 3; i++) {
        const x = e[i]! * k;
        const y = e[4 + i]! * k;
        const z = e[8 + i]! * k;
        d[o++] = x;
        d[o++] = y;
        d[o++] = z;
        d[o++] = t[i]! - (x * r.x + y * r.y + z * r.z);
      }
    }
  }

  /** The bones as the simulation's joints have them. */
  private fromJoints(P: Person, k: number): void {
    const { q, p } = this;
    const m = T.m;
    const body = T.r;
    this.body.decompose(p[PELVIS]!, body, T.s);
    const up = T.d.set(0, 1, 0).applyQuaternion(body);
    // His own hips, a little higher or lower than the simulation's.
    p[PELVIS]!.addScaledVector(up, (P.restP[PELVIS]!.y - SKELETON.hipY) * k);
    for (let b = 0; b < NECK; b++) q[b]!.copy(body).multiply(P.restQ[b]!);
    if (this.hasHead) this.head.decompose(T.a, T.q, T.s);
    else T.q.copy(body);
    q[HEAD]!.copy(T.q).multiply(P.restQ[HEAD]!);
    q[NECK]!.copy(body).slerp(T.q, 0.4).multiply(P.restQ[NECK]!);
    for (const c of [6, 10]) q[c]!.copy(body).multiply(P.restQ[c]!);
    // Limbs nobody put hang as they rest.
    for (const root of [...ARMS, ...LEGS]) for (let b = root; b < root + (root < 14 ? 3 : 4); b++) q[b]!.copy(body).multiply(P.restQ[b]!);
    this.chain(P, k, 1);
    void m;
    ARMS.forEach((root, i) => {
      const l = this.limbs[i]!;
      if (!l.on) return;
      const l1 = P.length.get(root)! * k;
      const l2 = P.length.get(root + 1)! * k;
      // The wrist, the palm's middle on the simulation's hand.
      T.target.subVectors(l.mid, l.end).normalize().multiplyScalar(PALM * k).add(l.end);
      middle(p[root]!, T.target, l.mid, l1, l2, T.mid);
      limbFrame(p[root]!, T.mid, l.side, q[root]!).multiply(P.limb.get(root)!);
      const f = limbFrame(T.mid, T.target, l.side, T.q);
      q[root + 1]!.copy(f).multiply(P.limb.get(root + 1)!);
      q[root + 2]!.copy(f).multiply(P.limb.get(root + 2)!);
    });
    LEGS.forEach((root, i) => {
      const l = this.limbs[i + 2]!;
      if (!l.on) return;
      const l1 = P.length.get(root)! * k;
      const l2 = P.length.get(root + 1)! * k;
      T.target.set(0, (P.ankle - SKELETON.ankleY) * k, 0).applyQuaternion(l.q).add(l.end);
      middle(p[root]!, T.target, l.mid, l1, l2, T.mid);
      limbFrame(p[root]!, T.mid, l.side, q[root]!).multiply(P.limb.get(root)!);
      limbFrame(T.mid, T.target, l.side, q[root + 1]!).multiply(P.limb.get(root + 1)!);
      q[root + 2]!.copy(l.q).multiply(P.restQ[root + 2]!);
      q[root + 3]!.copy(l.q).multiply(P.restQ[root + 3]!);
    });
  }

  /** The bones as motion capture has them at his pace, into mq and mp. */
  private fromMotion(P: Person, c: Character, s: State, k: number, dt: number): void {
    const M = P.woman ? motions().f : motions().m;
    const v = s.speed / k;
    const own = hash(c.id, 11);
    for (const q of this.mq) q.set(0, 0, 0, 0);
    this.mp.set(0, 0, 0);
    if (s.walk < 0.999) {
      // Standing, and every so often a long look up and down the street.
      const [idle, look] = [M.idle[0]!, M.idle[1]!];
      const at = (s.still % LOOK_EVERY) - (LOOK_EVERY - look.seconds);
      const l = clamp(Math.min(at, look.seconds - at) / 0.5, 0, 1);
      if (l < 1) this.sample(idle, ((this.time + own * 37) / idle.seconds) % 1, (1 - s.walk) * (1 - l));
      if (l > 0) this.sample(look, clamp(at / look.seconds, 0, 0.999), (1 - s.walk) * l);
    }
    if (s.walk > 0.001) {
      const pace = (clip: Clip) => clip.stride / clip.seconds;
      const run = clamp((v - 1.9) / 0.6, 0, 1);
      const brisk = clamp((v - pace(M.walk)) / Math.max(0.1, pace(M.brisk) - pace(M.walk)), 0, 1);
      const sprint = clamp((v - pace(M.run)) / (pace(M.sprint) - pace(M.run)), 0, 1);
      const w = [(1 - run) * (1 - brisk), (1 - run) * brisk, run * (1 - sprint), run * sprint];
      const clips = [M.walk, M.brisk, M.run, M.sprint];
      let stride = 0;
      for (let i = 0; i < 4; i++) stride += w[i]! * clips[i]!.stride;
      // Below a stroll he takes shorter steps rather than slower ones.
      stride *= v < 1 ? 0.55 + 0.45 * v : 1;
      s.phase = (s.phase + (v * dt) / stride) % 1;
      for (let i = 0; i < 4; i++) if (w[i]! > 0.001) this.sample(clips[i]!, s.phase, w[i]! * s.walk);
    }
    const yaw = T.yaw.setFromAxisAngle(UP, c.heading);
    for (const q of this.mq) q.normalize().premultiply(yaw);
    this.mp.multiplyScalar(k).applyQuaternion(yaw);
    this.mp.x += c.pos.x;
    this.mp.y += c.pos.y;
    this.mp.z += c.pos.z;
  }

  /** Adds `w` of `clip` at `u` of its cycle to mq and mp. */
  private sample(clip: Clip, u: number, w: number): void {
    const f = u * clip.frames;
    const a = Math.floor(f) % clip.frames;
    const b = (a + 1) % clip.frames;
    const t = f - Math.floor(f);
    const src = clip.q;
    for (let i = 0; i < N; i++) {
      const o = (a * N + i) * 4;
      const n = (b * N + i) * 4;
      const q = this.mq[i]!;
      const flip = src[o]! * src[n]! + src[o + 1]! * src[n + 1]! + src[o + 2]! * src[n + 2]! + src[o + 3]! * src[n + 3]! < 0 ? -1 : 1;
      const x = src[o]! * (1 - t) + src[n]! * t * flip;
      const y = src[o + 1]! * (1 - t) + src[n + 1]! * t * flip;
      const z = src[o + 2]! * (1 - t) + src[n + 2]! * t * flip;
      const ww = src[o + 3]! * (1 - t) + src[n + 3]! * t * flip;
      const sgn = q.x * x + q.y * y + q.z * z + q.w * ww < 0 ? -w : w;
      q.set(q.x + sgn * x, q.y + sgn * y, q.z + sgn * z, q.w + sgn * ww);
    }
    this.mp.x += w * (clip.p[a * 3]! * (1 - t) + clip.p[b * 3]! * t);
    this.mp.y += w * (clip.p[a * 3 + 1]! * (1 - t) + clip.p[b * 3 + 1]! * t);
    this.mp.z += w * (clip.p[a * 3 + 2]! * (1 - t) + clip.p[b * 3 + 2]! * t);
  }
}
