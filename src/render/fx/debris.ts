// Debris: modelled pieces (bent body panels, bumpers, wheels, crumpled chunks, struts, mirrors) thrown by explosions and
// hard crashes. They fly, tumble, bounce off walls, fall under gravity and settle flat on the ground with their lowest
// point on it, then shrink away. All pieces are one InstancedMesh: its geometry holds every shape, and a per-instance
// shape index collapses the others in the vertex shader, so any mix of pieces is one draw (and one shadow draw).

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hash01 } from './noise';
import type { PuffLayer } from './puffs';
import { uploadLive } from './upload';

export const DEBRIS_SHAPES = ['panel', 'bumper', 'wheel', 'chunk', 'strut', 'mirror', 'splinter'] as const;
export type DebrisShape = (typeof DEBRIS_SHAPES)[number];

export const DEBRIS_GRAVITY = 12;
/** A piece in flight leaves a puff of its smoke trail every this many metres, for its first DEBRIS_TRAIL_TIME s. */
export const DEBRIS_TRAIL = 0.9;
const DEBRIS_TRAIL_TIME = 1.6;

/** The ground and walls a piece moves among (StaticWorld has both). */
export interface DebrisWorld {
  groundHeight(x: number, z: number): number;
  /** Positive where the point is that deep under water: pieces sink out of sight there instead of lying on the seabed. */
  waterDepth?(x: number, z: number): number;
  lineOfSight?(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean;
}

interface ShapeInfo {
  /** Vertices (local), for the exact lowest point of a turned piece. */
  verts: Float32Array;
  /** Local half extents (bounding box), for laying it on its largest face and its reach. */
  half: THREE.Vector3;
}

function tint(g: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const ni = g.index ? g.toNonIndexed() : g;
  for (const name of Object.keys(ni.attributes)) if (name !== 'position' && name !== 'normal') ni.deleteAttribute(name);
  const c = new THREE.Color(hex);
  const n = ni.getAttribute('position').count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  ni.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return ni;
}

/** Pushes the vertices of a geometry about by a seeded amount (crumpled metal), keeping faces flat-shaded. */
function crumple(g: THREE.BufferGeometry, amount: number, seed: number): THREE.BufferGeometry {
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    // The same displacement for the same corner wherever it repeats (non-indexed), so no cracks open.
    const k = Math.round(p.getX(i) * 997) * 31 + Math.round(p.getY(i) * 991) * 17 + Math.round(p.getZ(i) * 983) + seed;
    p.setXYZ(i, p.getX(i) + (hash01(k) - 0.5) * amount, p.getY(i) + (hash01(k + 1) - 0.5) * amount, p.getZ(i) + (hash01(k + 2) - 0.5) * amount);
  }
  g.computeVertexNormals();
  return g;
}

/** Paints a sheet's outside white (the instance's colour shows) and its inside, the vertices from `inner` on, dark. */
function twoFaced(g: THREE.BufferGeometry, inner: (i: number, n: THREE.Vector3) => boolean, dark: number): THREE.BufferGeometry {
  const out = tint(g, 0xffffff);
  const c = out.getAttribute('color') as THREE.BufferAttribute;
  const normals = out.getAttribute('normal');
  const n = new THREE.Vector3();
  for (let i = 0; i < c.count; i++) if (inner(i, n.fromBufferAttribute(normals, i))) c.setXYZ(i, dark, dark, dark);
  return out;
}

function panel(): THREE.BufferGeometry {
  // A bonnet or door skin: thin sheet, bowed across, buckled along a crease and turned up at one corner; dark underneath.
  // (Indexed while it is bent: each face shades smooth, its edges stay sharp.)
  const g = new THREE.BoxGeometry(1.0, 0.014, 0.72, 8, 1, 6);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const crease = Math.max(0, 1 - Math.abs(z + 0.05 + 0.12 * x) / 0.26);
    p.setXYZ(i, x, p.getY(i) + 0.05 * Math.cos(x * Math.PI) + 0.085 * crease + 0.16 * Math.max(0, x + z - 0.45), z * (1 - 0.06 * crease));
  }
  crumple(g, 0.014, 3);
  return twoFaced(g, (_, n) => n.y < 0.2, 0.05);
}

function bumper(): THREE.BufferGeometry {
  // A moulded skin, a shallow C from above to below, swept back at the ends; one end is torn down.
  const section = [[0, 0.15], [0.09, 0.14], [0.13, 0.05], [0.12, -0.08], [0.07, -0.15], [-0.02, -0.16]] as const;
  const along = 12;
  const at: number[] = [];
  const index: number[] = [];
  for (const [side, inset] of [[1, 0], [-1, 0.012]] as const) {
    const base = at.length / 3;
    for (let i = 0; i <= along; i++) {
      const x = (i / along - 0.5) * 1.4;
      const back = 0.3 * Math.abs(x / 0.7) ** 3;
      for (const [z, y] of section) at.push(x, y * (1 - 0.25 * Math.abs(x / 0.7) ** 4) - 0.1 * Math.max(0, x - 0.25) + 0.02 * Math.sin(x * 9), z - inset - back);
    }
    const w = section.length;
    for (let i = 0; i < along; i++) {
      for (let k = 0; k + 1 < w; k++) {
        const [a, b, c, d] = [base + i * w + k, base + (i + 1) * w + k, base + i * w + k + 1, base + (i + 1) * w + k + 1];
        if (side > 0) index.push(a, c, b, b, c, d);
        else index.push(a, b, c, b, d, c);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return twoFaced(g, (i) => i >= index.length / 2, 0.04);
}

function wheel(): THREE.BufferGeometry {
  // A burnt tyre round a bare rim, lying flat (axis up).
  const tyre = new THREE.CylinderGeometry(0.33, 0.33, 0.2, 14, 1, true);
  const wall = new THREE.RingGeometry(0.2, 0.33, 14, 1).rotateX(-Math.PI / 2).translate(0, 0.1, 0);
  const wall2 = new THREE.RingGeometry(0.2, 0.33, 14, 1).rotateX(Math.PI / 2).translate(0, -0.1, 0);
  const rim = new THREE.CylinderGeometry(0.2, 0.2, 0.16, 10);
  const hub = new THREE.CylinderGeometry(0.07, 0.07, 0.19, 8);
  const m = mergeGeometries([tint(tyre, 0x1a1816), tint(wall, 0x221f1c), tint(wall2, 0x221f1c), tint(rim, 0x6a655e), tint(hub, 0x3a3632)], false)!;
  return m;
}

function chunk(): THREE.BufferGeometry {
  // Polyhedra are non-indexed already.
  const g = new THREE.IcosahedronGeometry(0.22, 0).scale(1.2, 0.55, 0.9);
  return tint(crumple(g, 0.09, 7), 0xffffff);
}

function strut(): THREE.BufferGeometry {
  // A bent exhaust pipe or axle: two tubes at an angle.
  const a = new THREE.CylinderGeometry(0.035, 0.035, 0.55, 7).rotateZ(Math.PI / 2 - 0.35).translate(-0.24, 0.05, 0);
  const b = new THREE.CylinderGeometry(0.035, 0.035, 0.45, 7).rotateZ(Math.PI / 2 + 0.3).translate(0.24, 0.04, 0);
  return mergeGeometries([tint(a, 0x8a857c), tint(b, 0x8a857c)], false)!;
}

function mirror(): THREE.BufferGeometry {
  const shell = new THREE.BoxGeometry(0.2, 0.11, 0.07, 2, 1, 1);
  const glass = new THREE.PlaneGeometry(0.17, 0.08).translate(0, 0, 0.0355);
  return mergeGeometries([tint(crumple(shell.toNonIndexed(), 0.012, 9), 0xffffff), tint(glass, 0x8fa0aa)], false)!;
}

/** A long split of sapwood, tapered and twisted, a dark strip of bark still on one face. */
function splinter(): THREE.BufferGeometry {
  const wood = new THREE.CylinderGeometry(0.009, 0.064, 0.58, 5).rotateZ(Math.PI / 2).scale(1, 0.45, 1);
  return twoFaced(crumple(wood.toNonIndexed(), 0.016, 33), (_, n) => n.y < -0.48, 0.17);
}

const BUILD: Record<DebrisShape, () => THREE.BufferGeometry> = { panel, bumper, wheel, chunk, strut, mirror, splinter };

let shared: { geometry: THREE.BufferGeometry; info: ShapeInfo[] } | null = null;

/** Every debris shape in one geometry, each vertex tagged with its shape index (aShape). */
export function debrisGeometry(): { geometry: THREE.BufferGeometry; info: ShapeInfo[] } {
  if (shared) return shared;
  const parts: THREE.BufferGeometry[] = [];
  const info: ShapeInfo[] = [];
  DEBRIS_SHAPES.forEach((name, k) => {
    const g = BUILD[name]();
    const n = g.getAttribute('position').count;
    g.setAttribute('aShape', new THREE.BufferAttribute(new Float32Array(n).fill(k), 1));
    g.computeBoundingBox();
    const b = g.boundingBox!;
    const half = new THREE.Vector3().subVectors(b.max, b.min).multiplyScalar(0.5);
    const c = b.getCenter(new THREE.Vector3());
    // Centred on its box, so it turns about its middle.
    g.translate(-c.x, -c.y, -c.z);
    info.push({ verts: (g.getAttribute('position') as THREE.BufferAttribute).array.slice() as Float32Array, half });
    parts.push(g);
  });
  const geometry = mergeGeometries(parts, false)!;
  geometry.computeBoundingSphere();
  shared = { geometry, info };
  return shared;
}

const SHAPE_PATCH = {
  vertex(shader: THREE.WebGLProgramParametersWithUniforms): void {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aShape;\nattribute float iShape;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  if (abs(aShape - iShape) > 0.5) transformed = vec3(0.0);');
  },
};

interface Piece {
  shape: number;
  /** A part of its own shape, a car's real panel, drawn by its own mesh (see throwOwn). */
  own: OwnPart | null;
  /** Seconds until a wheel can throw it again. */
  struck: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  quat: THREE.Quaternion;
  spin: THREE.Vector3;
  scale: number;
  color: THREE.Color;
  age: number;
  life: number;
  fade: number;
  resting: boolean;
  /** Distance flown since its trail's last puff (m). */
  trail: number;
  /** Whether it trails smoke as it flies (every other piece a blast throws; not a part knocked off in a crash). */
  smokes: boolean;
  ground: (x: number, z: number) => number;
  world: DebrisWorld | null;
}

interface OwnPart {
  readonly mesh: THREE.InstancedMesh;
  readonly info: ShapeInfo;
}

/** A vehicle the pieces on the road can be run over by. */
export interface RollsOver {
  readonly pos: { readonly x: number; readonly y: number; readonly z: number };
  readonly vel: { readonly x: number; readonly z: number };
  readonly heading: number;
  readonly halfW: number;
  readonly halfL: number;
  readonly speed: number;
  readonly airborne: boolean;
}

/** Real panels lying about at once; an older one shrinks away for a new one. */
const OWN_MAX = 14;
/** The lowest point of a panel is found among this many of its corners. */
const OWN_CORNERS = 90;

const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);

export class Debris {
  readonly mesh: THREE.InstancedMesh;
  /** Its shadow-pass material (the same shape patch on a depth material). */
  readonly depth: THREE.MeshDepthMaterial;
  private readonly pieces: Piece[] = [];
  private readonly free: Piece[] = [];
  private readonly info: ShapeInfo[];
  private readonly iShape: THREE.InstancedBufferAttribute;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly axis = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly e = new THREE.Vector3();
  private cap: number;
  /** A piece met the road or a wheel at `speed` m/s: `sheet` metal or plastic (for its sound). */
  onKnock: ((x: number, y: number, z: number, speed: number, sheet: boolean) => void) | null = null;

  constructor(readonly max: number) {
    const { geometry, info } = debrisGeometry();
    this.info = info;
    const geo = geometry.clone();
    this.iShape = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iShape', this.iShape);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0.35, vertexColors: true });
    mat.name = 'fx-debris';
    mat.onBeforeCompile = SHAPE_PATCH.vertex;
    mat.customProgramCacheKey = () => 'fx-debris-shape';
    this.depth = new THREE.MeshDepthMaterial();
    this.depth.name = 'fx-debris-depth';
    this.depth.onBeforeCompile = SHAPE_PATCH.vertex;
    this.depth.customProgramCacheKey = () => 'fx-debris-shape';
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.customDepthMaterial = this.depth;
    // Creates the colour attribute up front, so the shader compiled at warm-up is the one used later.
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.mesh.count = 0;
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.name = 'fx-debris';
    this.cap = max;
    for (let i = 0; i < max; i++) {
      this.free.push({ shape: 0, own: null, struck: 0, pos: new THREE.Vector3(), vel: new THREE.Vector3(), quat: new THREE.Quaternion(), spin: new THREE.Vector3(), scale: 1, color: new THREE.Color(), age: 0, life: 0, fade: 1, resting: false, trail: 0, smokes: false, ground: () => 0, world: null });
    }
  }

  setCap(cap: number, shadows: boolean): void {
    this.cap = Math.max(1, Math.min(this.max, cap));
    while (this.pieces.length > this.cap) this.letGo(this.pieces.shift()!);
    this.mesh.castShadow = shadows;
  }

  get capacity(): number {
    return this.cap;
  }

  get active(): number {
    return this.pieces.length;
  }

  /** Pieces thrown so far that have come to rest. */
  get resting(): number {
    let n = 0;
    for (const p of this.pieces) if (p.resting) n++;
    return n;
  }

  /**
   * Throws a piece of `shape` from (x, y, z) at velocity v, tumbling at `spin` (rad/s per axis), scaled by `scale`,
   * coloured `color` (linear, multiplied into the shape's own tones), for `life` s then a `fade` s shrink. A full pool
   * recycles its oldest piece.
   */
  spawn(shape: DebrisShape, x: number, y: number, z: number, vx: number, vy: number, vz: number, spin: THREE.Vector3, scale: number, color: THREE.Color, life: number, fade: number, world: DebrisWorld | ((x: number, z: number) => number), smokes = false): void {
    const p = this.fresh();
    p.shape = DEBRIS_SHAPES.indexOf(shape);
    p.pos.set(x, y, z);
    p.vel.set(vx, vy, vz);
    p.quat.setFromAxisAngle(this.axis.set(spin.x, spin.y + 1e-3, spin.z).normalize(), (spin.x + spin.z) * 0.37);
    p.spin.copy(spin);
    p.scale = scale;
    p.color.copy(color);
    p.age = 0;
    p.life = life;
    p.fade = fade;
    p.resting = false;
    p.trail = 0;
    p.smokes = smokes;
    if (typeof world === 'function') {
      p.ground = world;
      p.world = null;
    } else {
      p.world = world;
      p.ground = (gx, gz) => {
        const h = world.groundHeight(gx, gz);
        const d = world.waterDepth?.(gx, gz) ?? -1;
        // Over water a piece goes down to just under the surface and lies there, out of sight, until it fades.
        return d > 0.6 ? h + d - 0.6 : h;
      };
    }
    this.pieces.push(p);
  }

  private fresh(): Piece {
    if (this.pieces.length >= this.cap || !this.free.length) this.letGo(this.pieces.shift()!);
    return this.free.pop()!;
  }

  private letGo(p: Piece): void {
    if (p.own) {
      this.mesh.remove(p.own.mesh);
      p.own.mesh.geometry.dispose();
      p.own.mesh.dispose();
      p.own = null;
    }
    this.free.push(p);
  }

  /**
   * As spawn, for a part of its own shape `geometry` (position, normal and colour; the piece disposes of it), turned `quat` to
   * begin with. `sheet`: thin metal, which rings. Drawn with the pieces' material and program.
   */
  throwOwn(geometry: THREE.BufferGeometry, quat: THREE.Quaternion, x: number, y: number, z: number, vx: number, vy: number, vz: number, spin: THREE.Vector3, color: THREE.Color, sheet: boolean, life: number, fade: number, world: DebrisWorld | ((x: number, z: number) => number)): void {
    const mine = this.pieces.filter((p) => p.own && p.age < p.life);
    if (mine.length >= OWN_MAX) mine[0]!.age = mine[0]!.life;
    this.spawn(sheet ? 'panel' : 'bumper', x, y, z, vx, vy, vz, spin, 1, color, life, fade, world);
    const p = this.pieces[this.pieces.length - 1]!;
    p.quat.copy(quat);
    const at = geometry.getAttribute('position');
    geometry.setAttribute('aShape', new THREE.BufferAttribute(new Float32Array(at.count), 1));
    geometry.setAttribute('iShape', new THREE.InstancedBufferAttribute(new Float32Array(1), 1));
    geometry.computeBoundingBox();
    const verts: number[] = [];
    const step = Math.max(1, Math.floor(at.count / OWN_CORNERS));
    for (let i = 0; i < at.count; i += step) verts.push(at.getX(i), at.getY(i), at.getZ(i));
    const half = geometry.boundingBox!.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    const mesh = new THREE.InstancedMesh(geometry, this.mesh.material, 1);
    mesh.customDepthMaterial = this.depth;
    mesh.castShadow = this.mesh.castShadow;
    mesh.receiveShadow = this.mesh.receiveShadow;
    mesh.frustumCulled = false;
    mesh.name = 'fx-panel';
    mesh.setColorAt(0, color);
    p.own = { mesh, info: { verts: Float32Array.from(verts), half } };
    this.mesh.add(mesh);
  }

  /**
   * Wheels and bumpers meet the pieces that lie in their way: a wheel flicks one up and back, a nose at speed shoves it along.
   */
  rollOver(cars: readonly RollsOver[]): void {
    for (const p of this.pieces) {
      if (!p.resting || p.struck > 0) continue;
      const half = this.infoOf(p).half;
      if (Math.max(half.x, half.z) * p.scale < 0.2) continue;
      for (const v of cars) {
        if (v.airborne || v.speed < 2 || Math.abs(v.pos.y - p.pos.y) > 0.7) continue;
        const dx = p.pos.x - v.pos.x;
        const dz = p.pos.z - v.pos.z;
        const s = Math.sin(v.heading);
        const c = Math.cos(v.heading);
        const along = dx * s + dz * c;
        const across = dx * c - dz * s;
        if (Math.abs(across) > v.halfW + 0.2 || Math.abs(along) > v.halfL) continue;
        const wheel = Math.abs(across) > v.halfW * 0.45;
        const k = wheel ? 0.18 : 0.5;
        p.resting = false;
        p.struck = 0.7;
        p.vel.set(v.vel.x * k + c * Math.sign(across) * 0.9, Math.min(2.6, 0.6 + 0.09 * v.speed), v.vel.z * k - s * Math.sign(across) * 0.9);
        p.spin.set(c * v.speed * 0.25, across * 1.5, -s * v.speed * 0.25);
        this.onKnock?.(p.pos.x, p.pos.y, p.pos.z, Math.min(9, 2 + v.speed * 0.3), p.shape !== 1);
        break;
      }
    }
  }

  private infoOf(p: { shape: number; own?: OwnPart | null }): ShapeInfo {
    return p.own?.info ?? this.info[p.shape]!;
  }

  /** How far the lowest vertex of a piece is below its centre, as it is turned and scaled now. */
  lowest(p: { shape: number; own?: OwnPart | null; quat: THREE.Quaternion; scale: number }): number {
    this.m.makeRotationFromQuaternion(p.quat);
    const e = this.m.elements;
    const v = this.infoOf(p).verts;
    let min = Infinity;
    for (let i = 0; i < v.length; i += 3) {
      const y = e[1]! * v[i]! + e[5]! * v[i + 1]! + e[9]! * v[i + 2]!;
      if (y < min) min = y;
    }
    return -min * p.scale;
  }

  /** The ground under a piece: the highest of its centre and four points round it (it rests on a kerb's lip, not in it). */
  private floorUnder(p: Piece): number {
    const h = this.infoOf(p).half;
    const r = Math.max(h.x, h.z) * p.scale * 0.7;
    const { x, z } = p.pos;
    return Math.max(p.ground(x, z), p.ground(x + r, z), p.ground(x - r, z), p.ground(x, z + r), p.ground(x, z - r));
  }

  /** Rotation that lays a piece on its largest face: its thinnest local axis turned straight up or down. */
  private flatten(p: Piece): THREE.Quaternion {
    this.m.makeRotationFromQuaternion(p.quat);
    const e = this.m.elements;
    const h = this.infoOf(p).half;
    const size = [h.x, h.y, h.z];
    let k = 0;
    for (let i = 1; i < 3; i++) if (size[i]! < size[k]!) k = i;
    this.axis.set(e[k * 4]!, e[k * 4 + 1]!, e[k * 4 + 2]!).normalize();
    return this.q.setFromUnitVectors(this.axis, e[k * 4 + 1]! >= 0 ? UP : DOWN).multiply(p.quat);
  }

  /** Moves and settles the pieces; given `trails`, the pieces in flight leave smoke there (PuffLayer.debrisTrail). */
  update(dt: number, trails: PuffLayer | null = null): void {
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const p = this.pieces[i]!;
      p.age += dt;
      p.struck = Math.max(0, p.struck - dt);
      if (p.age >= p.life + p.fade) {
        this.pieces.splice(i, 1);
        this.letGo(p);
        continue;
      }
      if (dt <= 0) continue;
      if (!p.resting) {
        p.vel.y -= DEBRIS_GRAVITY * dt;
        const nx = p.pos.x + p.vel.x * dt;
        const ny = p.pos.y + p.vel.y * dt;
        const nz = p.pos.z + p.vel.z * dt;
        // Walls: a piece that would pass into one bounces back off it instead.
        if (p.world?.lineOfSight && !p.world.lineOfSight(p.pos.x, p.pos.y, p.pos.z, nx, ny, nz)) {
          p.vel.x *= -0.35;
          p.vel.z *= -0.35;
          p.pos.y = ny;
        } else {
          if (trails && p.smokes && p.age < DEBRIS_TRAIL_TIME) {
            // Puffs every DEBRIS_TRAIL m along the way it flew this frame, so the trail is even at any frame rate.
            const step = Math.hypot(nx - p.pos.x, ny - p.pos.y, nz - p.pos.z);
            let d = DEBRIS_TRAIL - p.trail;
            for (; d <= step; d += DEBRIS_TRAIL) {
              const k = d / step;
              const tx = p.pos.x + (nx - p.pos.x) * k;
              const tz = p.pos.z + (nz - p.pos.z) * k;
              trails.debrisTrail(tx, p.pos.y + (ny - p.pos.y) * k, tz, (nx - p.pos.x) / step, (ny - p.pos.y) / step, (nz - p.pos.z) / step, p.age, p.ground(tx, tz));
            }
            p.trail = step - (d - DEBRIS_TRAIL);
          }
          p.pos.set(nx, ny, nz);
        }
        const w = p.spin.length();
        if (w > 1e-6) p.quat.premultiply(this.q.setFromAxisAngle(this.axis.copy(p.spin).divideScalar(w), w * dt));
      } else {
        // Settle flat on the ground.
        p.quat.slerp(this.flatten(p), 1 - Math.exp(-12 * dt));
      }
      const floor = this.floorUnder(p) + this.lowest(p);
      if (p.pos.y < floor || p.resting) {
        p.pos.y = floor;
        if (!p.resting) {
          if (p.vel.y < -1.5 && p.own) this.onKnock?.(p.pos.x, p.pos.y, p.pos.z, -p.vel.y, p.shape !== 1);
          if (p.vel.y < 0) p.vel.y = -p.vel.y * 0.3;
          p.vel.x *= 0.6;
          p.vel.z *= 0.6;
          p.spin.multiplyScalar(0.5);
          if (Math.hypot(p.vel.x, p.vel.z) < 0.8 && p.vel.y < 1.4) {
            p.resting = true;
            p.vel.set(0, 0, 0);
            p.spin.set(0, 0, 0);
          }
        }
      }
    }
    let n = 0;
    for (const p of this.pieces) {
      const k = p.age > p.life ? Math.max(0, 1 - (p.age - p.life) / p.fade) : 1;
      const sc = Math.max(1e-4, k) * p.scale;
      this.m.compose(p.pos, p.quat, this.s.set(sc, sc, sc));
      // A shrinking resting piece keeps its lowest point on the ground.
      if (k < 1 && p.resting) this.m.elements[13] = p.pos.y - this.lowest(p) * (1 - k);
      if (p.own) {
        p.own.mesh.setMatrixAt(0, this.m);
        p.own.mesh.instanceMatrix.needsUpdate = true;
        continue;
      }
      this.mesh.setMatrixAt(n, this.m);
      this.mesh.setColorAt(n, p.color);
      this.iShape.setX(n, p.shape);
      n++;
    }
    this.mesh.count = n;
    // Only the live pieces go up to the GPU, and nothing while there are none.
    if (n > 0) {
      uploadLive(this.mesh.instanceMatrix, n);
      if (this.mesh.instanceColor) uploadLive(this.mesh.instanceColor, n);
      uploadLive(this.iShape, n);
    }
  }

  /** World lowest point, centre and ground height of each live piece (tests and the debug hook). */
  probe(): Array<{ shape: DebrisShape; x: number; y: number; z: number; low: number; ground: number; resting: boolean; age: number }> {
    return this.pieces.map((p) => ({ shape: DEBRIS_SHAPES[p.shape]!, x: p.pos.x, y: p.pos.y, z: p.pos.z, low: p.pos.y - this.lowest(p), ground: p.ground(p.pos.x, p.pos.z), resting: p.resting, age: p.age }));
  }

  clear(): void {
    while (this.pieces.length) this.letGo(this.pieces.pop()!);
    this.mesh.count = 0;
  }

  /** Scratch for callers building spin vectors without allocating. */
  get scratch(): THREE.Vector3 {
    return this.e;
  }
}
