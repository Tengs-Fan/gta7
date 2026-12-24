// What joins a streetcar's three sections and moves on them: the bellows between them, which bend with the rail, the doors
// (two leaves each, pushed out and slid along the flank), and at night, seen from far off, the light in its windows. All of
// one streetcar is one skinned mesh, with the sections and the door leaves as its bones, and another of the doors' glass.

import * as THREE from 'three';
import { moveTowards, smoothstep } from '../core/math';
import type { Vehicle } from '../sim/entities';
import { STREETCAR_DOORS, STREETCAR_KINDS, streetcarFront } from '../sim/specs';
import { STREETCAR_FLOOR } from './streetcarSeats';
import { vehicleGlass, type VehicleView } from './vehicleView';

/** The rest pose: the middles of the three sections on a straight rail (m), and where their bodies end. */
const AT = [0, -7.3, -14.6] as const;
const ENDS = [[-3.88, -4.72], [-9.88, -10.72]] as const;
/** A doorway (scripts/assets/cars/streetcar.py DOOR, LINTEL): half its width, its foot and its head (m). */
const HALF = 0.68;
const FOOT = 0.21;
const LINTEL = 2.555;
/** How far out a leaf is pushed and how far along the flank it slides (m), and how long that takes (s). */
const OUT = 0.075;
const SLIDE = 0.64;
const TAKES = 1.1;
const FOLDS = 13;
/** The sections' own coordinates of their windows at night (first and last m). */
const WINDOWS = [[-3.72, 1.9], [-2.42, 2.42], [-1.9, 3.72]] as const;

const RED = new THREE.Color(0x8e1218);
const BLACK = new THREE.Color(0x0d0e10);
/** The bellows' two sides of a fold: worn grey fabric, that shows its pleats in the shade between two sections. */
const FOLD = new THREE.Color(0x3a3d42);
const RUBBER = new THREE.Color(0x64686e);
const FLOORING = new THREE.Color(0x4a4d50);
const YELLOW = new THREE.Color(0xd8a21c);

/** Half its width at a height (streetcar.py width). */
const wide = (y: number): number => 1.25 - 0.055 * THREE.MathUtils.clamp((y - 1) / 2.1, 0, 1) ** 2 - 0.03 * THREE.MathUtils.clamp((0.6 - y) / 0.4, 0, 1);

type P3 = readonly [number, number, number];

/** Triangles with a colour and one or two bones a corner. */
class Skin {
  private readonly p: number[] = [];
  private readonly c: number[] = [];
  private readonly bones: number[] = [];
  private readonly weights: number[] = [];
  private readonly uv: number[] = [];

  /** Faces the side its corners run anticlockwise on. `tie`: the bone, or for each corner the first of two and the share of the second. */
  quad(q: readonly [P3, P3, P3, P3], tie: number | ((i: number) => readonly [number, number]), color: THREE.Color, uv?: ReadonlyArray<readonly [number, number]>): void {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.p.push(...q[i]!);
      this.c.push(color.r, color.g, color.b);
      const [bone, share] = typeof tie === 'number' ? [tie, 0] : tie(i);
      this.bones.push(bone, Math.min(bone + 1, 2), 0, 0);
      this.weights.push(1 - share, share, 0, 0);
      this.uv.push(...(uv?.[i] ?? [q[i]![2] * 0.9, q[i]![1] * 0.9]));
    }
  }

  /** A box between two corners. */
  box(a: P3, b: P3, bone: number, color: THREE.Color): void {
    const [x0, y0, z0] = a;
    const [x1, y1, z1] = b;
    this.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], bone, color);
    this.quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], bone, color);
    this.quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], bone, color);
    this.quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], bone, color);
    this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], bone, color);
    this.quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], bone, color);
  }

  geometry(smooth = false): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.bones, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.weights, 4));
    g.computeVertexNormals();
    if (smooth) g.computeBoundingSphere();
    return g;
  }
}

const LEAF_ROWS = [FOOT, 0.42, 0.56, 1.0, 1.5, 2.0, 2.44, LINTEL] as const;

/** One leaf of the door at `z` (rest pose), on side `side`, from the doorway's middle towards `way`. */
function leaf(solid: Skin, glass: Skin, bone: number, z: number, side: 1 | -1, way: 1 | -1): void {
  const [z0, z1] = way > 0 ? [z + 0.004, z + HALF - 0.006] : [z - HALF + 0.006, z - 0.004];
  const at = (inset: number, y: number, q: number): P3 => [side * (wide(y) - 0.004 - inset), y, q];
  /** A piece of its face, out and in. */
  const face = (skin: Skin, a: number, b: number, q0: number, q1: number, color: THREE.Color, inset = 0): void => {
    const out: [P3, P3, P3, P3] = [at(inset, a, q0), at(inset, b, q0), at(inset, b, q1), at(inset, a, q1)];
    skin.quad(side < 0 ? [out[3], out[2], out[1], out[0]] : out, bone, color);
    if (skin === glass) return;
    const back: [P3, P3, P3, P3] = [at(0.035, a, q1), at(0.035, b, q1), at(0.035, b, q0), at(0.035, a, q0)];
    skin.quad(side < 0 ? [back[3], back[2], back[1], back[0]] : back, bone, color);
  };
  const STILE = 0.065;
  for (let i = 0; i + 1 < LEAF_ROWS.length; i++) {
    const [a, b] = [LEAF_ROWS[i]!, LEAF_ROWS[i + 1]!];
    if (a < 0.4) {
      face(solid, a, b, z0, z1, RED);
      continue;
    }
    if (a < 0.5 || a > 2.4) {
      face(solid, a, b, z0, z1, BLACK);
      continue;
    }
    face(solid, a, b, z0, z0 + STILE, BLACK);
    face(solid, a, b, z1 - STILE, z1, BLACK);
    face(glass, a, b, z0 + STILE, z1 - STILE, WHITE, 0.012);
  }
  // Its two upright edges, a rubber lip where the leaves meet, and a grip on its inside.
  for (const q of [z0, z1]) {
    const n = q === z0 ? -1 : 1;
    for (let i = 0; i + 1 < LEAF_ROWS.length; i++) {
      const [a, b] = [LEAF_ROWS[i]!, LEAF_ROWS[i + 1]!];
      const e: [P3, P3, P3, P3] = [at(0, a, q), at(0, b, q), at(0.035, b, q), at(0.035, a, q)];
      solid.quad(n * side > 0 ? e : [e[3], e[2], e[1], e[0]], bone, BLACK);
    }
  }
  const g = way > 0 ? z0 + 0.12 : z1 - 0.12;
  solid.box([side * 1.17 - 0.012, 0.95, g - 0.012], [side * 1.17 + 0.012, 1.75, g + 0.012], bone, YELLOW);
}
const WHITE = new THREE.Color(1, 1, 1);

/** A bellows between two sections (`k`: the first's place), pleated, with a floor through it. */
function bellows(skin: Skin, k: 0 | 1): void {
  const [z0, z1] = ENDS[k];
  const [w, y0, y1, r] = [1.15, 0.19, 3.1, 0.24];
  const ring: Array<readonly [number, number, number, number]> = [];
  for (const [cx, cy, from] of [[w - r, y1 - r, 0], [-w + r, y1 - r, 1], [-w + r, y0 + r, 2], [w - r, y0 + r, 3]] as const) {
    for (let i = 0; i <= 4; i++) {
      const a = ((from + i / 4) * Math.PI) / 2;
      ring.push([cx + r * Math.cos(a), cy + r * Math.sin(a), Math.cos(a), Math.sin(a)]);
    }
  }
  const n = FOLDS * 2;
  const share = (i: number): number => i / n;
  const p = (i: number, j: number): P3 => {
    const [x, y, nx, ny] = ring[j % ring.length]!;
    const deep = i % 2 ? 0.075 : 0;
    return [x - nx * deep, y - ny * deep, z0 + ((z1 - z0) * i) / n];
  };
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < ring.length; j++) {
      skin.quad([p(i, j), p(i, j + 1), p(i + 1, j + 1), p(i + 1, j)], (c) => [k, share(c === 0 || c === 1 ? i : i + 1)], i % 2 ? RUBBER : FOLD);
    }
  }
  for (let i = 0; i < 6; i++) {
    const [a, b] = [i / 6, (i + 1) / 6];
    const [za, zb] = [z0 + 0.08 + (z1 - z0 - 0.16) * a, z0 + 0.08 + (z1 - z0 - 0.16) * b];
    const y = STREETCAR_FLOOR - 0.006;
    skin.quad([[-0.74, y, za], [0.74, y, za], [0.74, y, zb], [-0.74, y, zb]], (c) => [k, c < 2 ? a : b], FLOORING);
  }
}

let made: { solid: THREE.BufferGeometry; glass: THREE.BufferGeometry; windows: THREE.BufferGeometry } | null = null;
function geometries(): NonNullable<typeof made> {
  if (made) return made;
  const solid = new Skin();
  const glass = new Skin();
  const windows = new Skin();
  bellows(solid, 0);
  bellows(solid, 1);
  STREETCAR_KINDS.forEach((kind, k) => {
    const z = AT[k]! + STREETCAR_DOORS[kind]!;
    for (const side of [-1, 1] as const) {
      // (The doors are on the kerb's side; on the other the same leaves stay shut.)
      leaf(solid, glass, side < 0 ? 3 + k * 2 : k, z, side, 1);
      leaf(solid, glass, side < 0 ? 4 + k * 2 : k, z, side, -1);
      // The doorway's frame, and its sill with a yellow edge.
      const x = (inset: number, y: number): number => side * (wide(y) - inset);
      for (const e of [-1, 1]) {
        const q = z + e * HALF;
        const rows = [FOOT, 0.6, 1.5, 2.2, LINTEL];
        for (let i = 0; i + 1 < rows.length; i++) {
          const [a, b] = [rows[i]!, rows[i + 1]!];
          const f: [P3, P3, P3, P3] = [[x(0.002, a), a, q], [x(0.1, a), a, q], [x(0.1, b), b, q], [x(0.002, b), b, q]];
          solid.quad(f, k, BLACK);
          solid.quad([f[3], f[2], f[1], f[0]], k, BLACK);
        }
      }
      solid.box([Math.min(x(0.002, LINTEL), x(0.12, LINTEL)), LINTEL, z - HALF], [Math.max(x(0.002, LINTEL), x(0.12, LINTEL)), LINTEL + 0.03, z + HALF], k, BLACK);
      const [s0, s1] = [Math.min(side * 1.14, side * 1.215), Math.max(side * 1.14, side * 1.215)];
      solid.box([s0, STREETCAR_FLOOR - 0.1, z - HALF], [s1, STREETCAR_FLOOR + 0.002, z + HALF], k, YELLOW);
      // The windows' light, just off the glass.
      const [w0, w1] = [AT[k]! + WINDOWS[k]![0], AT[k]! + WINDOWS[k]![1]];
      const f = (y: number, q: number): P3 => [side * (wide(y) + 0.012), y, q];
      const [a, b] = [1.04, 2.5];
      const m = 1.8;
      for (const [y0, y1] of [[a, m], [m, b]] as const) {
        const uv = ([[w0, y0], [w0, y1], [w1, y1], [w1, y0]] as const).map(([q, y]) => [(q - w0) / 6 + k * 0.31 + (side > 0 ? 0.13 : 0), (y - a) / (b - a)] as const);
        const q: [P3, P3, P3, P3] = [f(y0, w0), f(y1, w0), f(y1, w1), f(y0, w1)];
        if (side > 0) windows.quad(q, k, WHITE, uv);
        else windows.quad([q[3], q[2], q[1], q[0]], k, WHITE, [uv[3]!, uv[2]!, uv[1]!, uv[0]!]);
      }
    }
  });
  return (made = { solid: solid.geometry(), glass: glass.geometry(), windows: windows.geometry() });
}

/** The lit saloon as one sees it from far off: a warm band, a pillar now and then, heads and shoulders against it. */
function windowsTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, '#ffe9bd');
    g.addColorStop(0.35, '#f2c989');
    g.addColorStop(1, '#8a6238');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 64);
    ctx.fillStyle = '#2c2118';
    for (const x of [40, 92, 150, 238, 262, 330, 421, 470]) {
      ctx.beginPath();
      ctx.arc(x, 34, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(x - 11, 41, 22, 23);
    }
    ctx.fillStyle = '#0b0a09';
    for (const x of [0, 124, 210, 300, 396]) ctx.fillRect(x, 0, 9, 64);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

let mats: { solid: THREE.MeshStandardMaterial; burnt: THREE.MeshStandardMaterial; glass: THREE.Material; windows: THREE.MeshBasicMaterial } | null = null;
function materials(): NonNullable<typeof mats> {
  if (mats) return mats;
  const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05, side: THREE.DoubleSide });
  solid.name = 'streetcar-joints';
  const burnt = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x2a2622, roughness: 1, metalness: 0, side: THREE.DoubleSide });
  burnt.name = 'streetcar-joints-burnt';
  const glass = vehicleGlass.intact.clone();
  const windows = new THREE.MeshBasicMaterial({ map: windowsTexture() });
  windows.name = 'streetcar-windows';
  return (mats = { solid, burnt, glass, windows });
}

/** One streetcar's. */
class Joints {
  readonly group = new THREE.Group();
  readonly bones = Array.from({ length: 9 }, () => new THREE.Bone());
  private readonly solid: THREE.SkinnedMesh;
  private readonly glass: THREE.SkinnedMesh;
  private readonly windows: THREE.SkinnedMesh;
  private readonly ball = new THREE.Sphere(new THREE.Vector3(), 14);
  /** How far each door is open (0 .. 1). */
  readonly open = [0, 0, 0];
  frame = 0;

  constructor() {
    const g = geometries();
    const m = materials();
    const rest = this.bones.map((_, i) => new THREE.Matrix4().makeTranslation(0, 0, -AT[i < 3 ? i : (i - 3) >> 1]!));
    const skeleton = new THREE.Skeleton(this.bones, rest);
    const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material): THREE.SkinnedMesh => {
      const s = new THREE.SkinnedMesh(geo, mat);
      s.bind(skeleton, new THREE.Matrix4());
      s.boundingSphere = this.ball;
      s.matrixAutoUpdate = false;
      this.group.add(s);
      return s;
    };
    this.solid = mesh(g.solid, m.solid);
    this.solid.castShadow = this.solid.receiveShadow = true;
    this.glass = mesh(g.glass, m.glass);
    this.windows = mesh(g.windows, m.windows);
    this.group.name = 'streetcar-joints';
    this.group.matrixAutoUpdate = false;
  }

  dispose(): void {
    this.solid.skeleton.dispose();
  }

  sync(cars: readonly Vehicle[], views: ReadonlyArray<VehicleView | undefined>, dt: number, night: number): void {
    const [front, , rear] = cars;
    const known = views.every((v) => v !== undefined && v.group.visible);
    this.group.visible = known;
    if (!known) return;
    for (let k = 0; k < 3; k++) {
      const view = views[k]!;
      const m = this.bones[k]!.matrixWorld.copy(view.group.matrix);
      const u = (this.open[k] = moveTowards(this.open[k]!, view.doorsWanted ? 1 : 0, dt / TAKES));
      for (const [i, way] of [[0, 1], [1, -1]] as const) {
        this.bones[3 + k * 2 + i]!.matrixWorld.copy(m).multiply(SHIFT.makeTranslation(-OUT * smoothstep(0, 0.22, u), 0, way * SLIDE * smoothstep(0.12, 1, u)));
      }
    }
    this.ball.center.set((front!.pos.x + rear!.pos.x) / 2, front!.pos.y + 1.6, (front!.pos.z + rear!.pos.z) / 2);
    const burnt = cars.some((v) => v.destroyed);
    const m = materials();
    this.solid.material = burnt ? m.burnt : m.solid;
    const far = views[1]!.isDistant;
    this.solid.castShadow = !far;
    this.glass.visible = !far && !burnt;
    this.windows.visible = far && night > 0.05 && !burnt && cars[0]!.driver !== null;
    m.windows.color.setScalar(Math.min(1, night * 1.2));
  }
}
const SHIFT = new THREE.Matrix4();

/** The joints of all streetcars there are. */
export class StreetcarJoints {
  readonly group = new THREE.Group();
  private readonly all = new Map<number, Joints>();
  private frame = 0;
  private readonly cars: Vehicle[] = [];

  constructor() {
    this.group.name = 'streetcars';
  }

  /** The front section of the streetcar `v` is part of, among `cars`; null for a front section and any other vehicle. */
  static lead(cars: readonly Vehicle[], v: Vehicle): Vehicle | null {
    const front = streetcarFront(v);
    return front < 0 || front === v.id ? null : (cars.find((o) => o.id === front) ?? null);
  }

  /** After the vehicles' own views: `view` gives a vehicle's. */
  sync(vehicles: readonly Vehicle[], view: (id: number) => VehicleView | undefined, dt: number, night: number): void {
    this.frame++;
    for (const v of vehicles) {
      if (v.kind !== 'streetcar' || v.removed) continue;
      this.cars.length = 0;
      this.cars.push(v);
      for (const i of [1, 2]) {
        const o = vehicles.find((q) => q.id === v.id + i && !q.removed && q.kind === STREETCAR_KINDS[i]);
        if (o) this.cars.push(o);
      }
      if (this.cars.length < 3) continue;
      let j = this.all.get(v.id);
      if (!j) {
        this.all.set(v.id, (j = new Joints()));
        this.group.add(j.group);
      }
      j.frame = this.frame;
      j.sync(this.cars, this.cars.map((o) => view(o.id)), dt, night);
    }
    for (const [id, j] of this.all) {
      if (j.frame === this.frame) continue;
      this.group.remove(j.group);
      j.dispose();
      this.all.delete(id);
    }
  }

  /** One of them under the city, for the renderer's warm-up to build their programs with. */
  static probe(): THREE.Group {
    const j = new Joints();
    for (const b of j.bones) b.matrixWorld.makeTranslation(0, -50, 0);
    return j.group;
  }
}
