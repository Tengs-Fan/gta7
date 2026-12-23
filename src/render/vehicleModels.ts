// Imported car bodies: the Quaternius models of src/assets, fitted to VEHICLE_SPECS and split into the parts a
// VehicleView draws with its own materials (paint, livery, trim, glass) and the places of its lamp lenses. The view stays
// procedural wherever a model is missing (Node tests, a failed load) or no model suits the kind.
//
// Fitting: each axis is scaled so the body's bounding box is the spec's length, width and height (VAL-CAR-002 holds by
// construction), the ground stays at the tyres' contact, and the length is warped piecewise so the model's wheel
// centres land on the physics axles (wheelbase = 0.6 x length). The fitted mesh is then refined until no edge is
// longer than MAX_EDGE (conforming: every split edge is split for both triangles sharing it), so dents can bend it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { VEHICLE_SPECS, type VehicleKind } from '../sim/specs';
import { assets } from './assets';
import { carBody, carFile } from './carBodies';
import { LAMP_ID, leanRoomFor, type FollowSurface, type Pt } from './vehicleGeometry';

/** What each triangle of a model becomes. */
type Part = 'paint' | 'livery' | 'dark' | 'metal' | 'plate' | 'glass' | 'head' | 'tail' | 'drop';

/** Model-space box [x0, y0, z0, x1, y1, z1]: triangles whose centroid is inside are dropped. */
type Box = readonly [number, number, number, number, number, number];

interface ModelSpec {
  id: string;
  /** Part by material name. */
  materials: Readonly<Record<string, Part>>;
  /**
   * Atlas-textured models: part by atlas cell ('col,row' of 16-pixel cells of the 512-pixel atlas) at the triangle's
   * texture-coordinate centroid. 'glass' cells are glass only above `glassAbove` (model units), dark trim below (a
   * grille that shares the windows' cell).
   */
  cells?: Readonly<Record<string, Part>>;
  glassAbove?: number;
  /** Parts the view draws itself (a roof sign, a light bar), dropped from the model. */
  drop?: readonly Box[];
  /** Drop boxes standing in an opening of the paint, which closeDrops fills. */
  close?: readonly Box[];
  /** Boxes whose trim (not paint) is dropped too: a dropped part's foot, sunk into the paint. */
  dropTrim?: readonly Box[];
  /** Its doors: a handle goes on each (a coupé's rear side window is a fixed quarter light, with none). */
  doors: 2 | 4;
}

const CARS_PACK = { Windows: 'glass', Black: 'dark', Grey: 'metal', Headlights: 'head', TailLights: 'tail' } as const;

/**
 * The model each kind is drawn with. Quaternius models only: the Kenney car kit's toy proportions (oversized wheels,
 * chunky cabins) clash with the other Quaternius models, and its sedan, taxi, van and fire truck do not fit the specs
 * (VAL-CAR-003, see the cars report). The sedan shares the taxi's body (without its roof sign), as the procedural
 * sedan family did; the box vehicles (van, bus, riot van, ambulance, fire truck) stay procedural. Kenney's ambulance
 * fits within 20 %, but its cab sits 1.0-1.8 m ahead of the centre: the sim seats a front row 0.15 m ahead of it
 * (Sim.syncOccupant, combat seatExit) and fires its drive-bys from there (pose.ts windowMuzzle), so its crew would
 * be drawn a metre and more from where they get out, are hit and shoot from.
 */
const MODELS: Readonly<Partial<Record<VehicleKind, ModelSpec>>> = (() => {
  // The taxi's roof sign: the view draws its own (taxiSignMat), and the sedan none. The model's roof is a ring round the
  // sign's foot (its faces reach 1.305 under the box): the box's floor clears them, and closeDrops fills the ring.
  const sign: Box = [-0.42, 1.315, -0.26, 0.42, 3, 0.15];
  // The sign's dark foot plate sits down in the ring, under the box's floor: it showed as a black rectangle on the roof.
  const signFoot: Box = [-0.42, 1.25, -0.26, 0.42, 3, 0.15];
  const taxi: ModelSpec = { id: 'veh.q.taxi', materials: { ...CARS_PACK, Yellow: 'paint' }, drop: [sign], close: [sign], dropTrim: [signFoot], doors: 4 };
  return {
    compact: { id: 'veh.q.suv', materials: { ...CARS_PACK, White: 'paint' }, doors: 4 },
    sedan: taxi,
    taxi,
    sports: { id: 'veh.q.sports2', materials: { ...CARS_PACK, White: 'paint' }, doors: 2 },
    // The cruiser: black body (paint), white doors (the livery), and the light bar the view draws itself.
    police: { id: 'veh.q.police', materials: { ...CARS_PACK, Black: 'paint', White: 'livery', WhiteLights: 'drop', BlueLights: 'drop' }, drop: [[-0.6, 1.505, -0.72, 0.6, 3, -0.34]], doors: 4 },
    muscle: {
      id: 'veh.q.sports',
      materials: { Headlights: 'head', BrakeLight: 'tail' },
      cells: { '0,28': 'paint', '2,28': 'dark', '3,28': 'metal', '1,28': 'glass' },
      glassAbove: 1.1,
      doors: 4,
    },
    pickup: {
      id: 'veh.q.pickup',
      materials: { Headlights: 'head', BrakeLight: 'tail' },
      // Blue cab and white flanks (both painted), dark bed and underbody, dark windows (and the grille below them).
      cells: { '0,26': 'paint', '3,26': 'paint', '2,26': 'dark', '4,26': 'dark', '1,26': 'glass' },
      glassAbove: 1.15,
      doors: 2,
    },
  };
})();

/**
 * The models whose outline the refinement rounds off (refine's `smooth`): where the chase camera saw facets in their
 * rear decks' corners, roof edges and arches. The sedan's (and the taxi's), the muscle car's and the pickup's read well
 * as they are and keep their own.
 */
const SMOOTHED: ReadonlySet<VehicleKind> = new Set(['compact', 'sports', 'police']);

/** Longest edge of the fitted, refined body (m): dents move vertices this far apart smoothly. */
const MAX_EDGE = 0.22;
/** Drawn wheel centres: the physics' axles, as fractions of the length (as vehicleView's AXLE). */
const AXLE = 0.3;

/**
 * A lamp lens where the model has a lamp: the centre of the lamp's face, its outward normal, the across direction in
 * its plane (level), and its size along that and up the face.
 */
export interface ModelLamp {
  readonly at: THREE.Vector3;
  readonly size: readonly [number, number];
  readonly normal: THREE.Vector3;
  readonly across: THREE.Vector3;
}

/** The near parts of a car at one level of detail (see CarModel's). */
export interface CarParts {
  readonly paint: THREE.BufferGeometry;
  readonly livery: THREE.BufferGeometry | null;
  readonly trim: THREE.BufferGeometry;
  readonly glass: THREE.BufferGeometry;
  readonly liner: THREE.BufferGeometry;
  readonly lens: THREE.BufferGeometry;
  /** The cabin's seats, dashboard and door cards (the steering wheel is the view's). */
  readonly interior?: THREE.BufferGeometry;
}

export interface CarModel {
  readonly kind: VehicleKind;
  /** One of the game's own cars (carBodies), with its closest level's parts; else a fitted pack model. */
  readonly own?: boolean;
  readonly interior?: THREE.BufferGeometry;
  readonly fine?: CarParts;
  readonly id: string;
  /** Distinguishes one load of the model from another (caches key on it). */
  readonly key: string;
  /** Per-axis scale applied before the length warp (for the report). */
  readonly scale: readonly [number, number, number];
  /** Refined, flat-shaded, non-indexed parts in the view's frame (+x left, +y up from the contact, +z forward). */
  readonly paint: THREE.BufferGeometry;
  readonly livery: THREE.BufferGeometry | null;
  /** Trim with texture coordinates in the exterior atlas (dark rubber and satin metal cells). */
  readonly trim: THREE.BufferGeometry;
  readonly glass: THREE.BufferGeometry;
  /**
   * The inside of the cabin's shell: the body and trim round the windows again, facing in and dark. A model's panels
   * are single surfaces facing out, so from outside, through a window, the far door's and the roof's insides were culled
   * and the street showed through them.
   */
  readonly liner: THREE.BufferGeometry;
  /** The same parts unrefined, for the far versions. */
  readonly farPaint: THREE.BufferGeometry;
  readonly farTrim: THREE.BufferGeometry;
  readonly farGlass: THREE.BufferGeometry;
  /**
   * The lamps' lenses, the model's own lamp faces 3 mm proud of where they were, with the
   * `lamp` attribute (LAMP_ID, across, up) the fittings' material lights them by; drawn near, in the fittings' draw.
   */
  readonly lens: THREE.BufferGeometry;
  /** Whether the reverse lamp is the model's own white lamp (in `lens`), or one the view makes up. */
  readonly ownReverse: boolean;
  /** Lamps: left (+x) then right, and one reverse lamp. */
  readonly head: readonly ModelLamp[];
  readonly tail: readonly ModelLamp[];
  readonly reverse: ModelLamp;
  /** The fitted model's wheel radius (the drawn tyres are this big and spin by it) and wheel x (outer track). */
  readonly wheelR: number;
  /** The rear wheels' radius when bigger than the front ones' (a tractor's). */
  readonly rearR?: number;
  readonly wheelX: number;
  /** Side outline of the windows: front-bottom, front-top, rear-top, rear-bottom (z, y). */
  readonly cabin: readonly Pt[];
  /** Half width of the glass at the beltline, the beltline (bottom of the side windows), the inner roof and the roof top. */
  readonly cabinHalf: number;
  readonly beltY: number;
  readonly roofY: number;
  readonly roofTopY: number;
  /** Lowest point of the body (ground clearance). */
  readonly bottom: number;
  /** The rear window's foot: its rearmost z and its lowest y (null without one behind the side windows). */
  readonly rearWindow: { readonly z: number; readonly y: number } | null;
}

const built = new Map<string, CarModel | null>();
/** Models built once per model and size: the sedan and the taxi share one body (the view keys its caches on `key`). */
const shapes = new Map<string, CarModel>();

/** The kind's imported body, fitted and split, or null (no model for the kind, or not loaded): draw it procedurally. */
export function carModel(kind: VehicleKind): CarModel | null {
  const own = carBody(kind);
  if (own) return own;
  const spec = MODELS[kind];
  if (!spec) return null;
  const t = assets.model(spec.id);
  if (!t) return null;
  const key = `${kind}:${t.scene.uuid}`;
  let m = built.get(key);
  if (m === undefined) {
    const s = VEHICLE_SPECS[kind];
    const shape = `${spec.id}:${t.scene.uuid}:${s.length}:${s.width}:${s.height}`;
    let base = shapes.get(shape);
    if (!base) {
      base = buildModel(kind, spec, t.scene, t.entry.sockets ?? {}, t.entry.wheelRadius ?? 0.33, t.entry.wheelNodes ?? {}, key);
      shapes.set(shape, base);
    }
    m = base.kind === kind ? base : { ...base, kind, key };
    built.set(key, m);
  }
  return m;
}

/** The model id each kind is drawn with when loaded (for tools and tests). */
export function modelIdFor(kind: VehicleKind): string | null {
  return carFile(kind) ?? MODELS[kind]?.id ?? null;
}

interface Tri {
  p: [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  part: Part;
}

function inBox(b: Box, x: number, y: number, z: number): boolean {
  return x >= b[0] && x <= b[3] && y >= b[1] && y <= b[4] && z >= b[2] && z <= b[5];
}

/** The model's triangles (model space), each with its part; the wheels left out. */
function collect(spec: ModelSpec, scene: THREE.Object3D, wheelNodes: Readonly<Record<string, string>>): Tri[] {
  const wheels = new Set(Object.values(wheelNodes));
  scene.updateMatrixWorld(true);
  const out: Tri[] = [];
  const inWheel = (o: THREE.Object3D): boolean => {
    for (let p: THREE.Object3D | null = o; p; p = p.parent) if (wheels.has(p.name)) return true;
    return false;
  };
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || inWheel(mesh)) return;
    const g = mesh.geometry;
    const pos = g.getAttribute('position');
    const uv = g.getAttribute('uv');
    const index = g.getIndex();
    const n = index ? index.count : pos.count;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const materialAt = (i: number): THREE.Material => {
      if (!Array.isArray(mesh.material)) return mesh.material;
      for (const gr of g.groups) if (i >= gr.start && i < gr.start + gr.count) return materials[gr.materialIndex ?? 0]!;
      return materials[0]!;
    };
    for (let i = 0; i + 2 < n; i += 3) {
      const ia = index ? index.getX(i) : i;
      const ib = index ? index.getX(i + 1) : i + 1;
      const ic = index ? index.getX(i + 2) : i + 2;
      const p = [ia, ib, ic].map((k) => new THREE.Vector3().fromBufferAttribute(pos, k).applyMatrix4(mesh.matrixWorld)) as Tri['p'];
      const cx = (p[0].x + p[1].x + p[2].x) / 3;
      const cy = (p[0].y + p[1].y + p[2].y) / 3;
      const cz = (p[0].z + p[1].z + p[2].z) / 3;
      let part: Part | undefined = spec.materials[materialAt(i).name];
      if (part === undefined) {
        part = 'paint';
        if (spec.cells && uv) {
          const u = (uv.getX(ia) + uv.getX(ib) + uv.getX(ic)) / 3;
          const v = (uv.getY(ia) + uv.getY(ib) + uv.getY(ic)) / 3;
          part = spec.cells[`${Math.floor((u * 512) / 16)},${Math.floor((v * 512) / 16)}`] ?? 'dark';
          if (part === 'glass' && cy < (spec.glassAbove ?? 0)) part = 'dark';
        }
      }
      if (part !== 'drop' && spec.drop?.some((b) => inBox(b, cx, cy, cz))) part = 'drop';
      if (part !== 'drop' && part !== 'paint' && part !== 'livery' && spec.dropTrim?.some((b) => inBox(b, cx, cy, cz))) part = 'drop';
      if (part !== 'drop') out.push({ p, part });
    }
  });
  return out;
}

/**
 * Closes the openings a drop box leaves in the paint (the taxi's roof is a ring round its sign's foot, the sign standing
 * in the ring): the paint's open edges inside the box's plan, a little under its floor, are fanned to their middle with
 * new paint faces facing up, so the sedan and the taxi have a whole roof.
 */
function closeDrops(tris: Tri[], boxes: readonly Box[]): void {
  const key = (p: THREE.Vector3): string => `${Math.round(p.x * 1e4)},${Math.round(p.y * 1e4)},${Math.round(p.z * 1e4)}`;
  const uses = new Map<string, { a: THREE.Vector3; b: THREE.Vector3; n: number }>();
  for (const t of tris) {
    if (t.part !== 'paint' && t.part !== 'livery') continue;
    for (let k = 0; k < 3; k++) {
      const a = t.p[k]!;
      const b = t.p[(k + 1) % 3]!;
      const ka = key(a);
      const kb = key(b);
      const e = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      const u = uses.get(e);
      if (u) u.n++;
      else uses.set(e, { a, b, n: 1 });
    }
  }
  for (const box of boxes) {
    const edges = [...uses.values()].filter(({ a, b, n }) => n === 1 && [a, b].every((p) => p.x > box[0] && p.x < box[3] && p.z > box[2] && p.z < box[5] && p.y > box[1] - 0.06 && p.y < box[1]));
    if (edges.length < 3) continue;
    const mid = new THREE.Vector3();
    for (const { a, b } of edges) mid.add(a).add(b);
    mid.multiplyScalar(1 / (2 * edges.length));
    for (const { a, b } of edges) {
      const n = new THREE.Vector3().subVectors(a, mid).cross(new THREE.Vector3().subVectors(b, mid));
      tris.push({ p: n.y >= 0 ? [mid.clone(), a.clone(), b.clone()] : [mid.clone(), b.clone(), a.clone()], part: 'paint' });
    }
  }
}

/** Piecewise-linear map along the length: the model's axles (zr, zf) onto the physics' (-a, a), the ends kept. */
function lengthWarp(half: number, zr: number, zf: number, a: number): (z: number) => number {
  return (z) => {
    if (z >= zf) return a + ((z - zf) * (half - a)) / Math.max(1e-6, half - zf);
    if (z <= zr) return -a + ((z - zr) * (half - a)) / Math.max(1e-6, half + zr);
    return -a + ((z - zr) * 2 * a) / (zf - zr);
  };
}

/**
 * Conforming refinement: every edge longer than `maxEdge` is halved (for both its triangles) until none is. `normals`
 * (per triangle corner, 9 per triangle) are carried along: a corner on a split edge takes the normalised mean of the
 * edge's two corner normals in its own triangle, so the refined body shades as the coarse one does, smooth across each
 * of the model's faces. (Normals computed on the refined mesh instead are flat over the middle of every original face
 * and bend only in a band one refined edge wide along its edges, which drew the low-poly facets as wavy blotches.)
 */
function refine(positions: THREE.Vector3[], tris: Array<[number, number, number]>, parts: Part[], normals: Float32Array, maxEdge: number, smooth = false): { positions: THREE.Vector3[]; flat: THREE.Vector3[]; tris: Array<[number, number, number]>; parts: Part[]; normals: Float32Array } {
  let T = tris;
  let P = parts;
  let N: ArrayLike<number> = normals;
  const max2 = maxEdge * maxEdge;
  // Where each vertex would be without the smoothing (the edges are split by these, so the pieces are the same).
  const flat = positions.map((p) => p.clone());
  const nu = new THREE.Vector3();
  const nv = new THREE.Vector3();
  const d = new THREE.Vector3();
  for (let pass = 0; pass < 12; pass++) {
    const mid = new Map<number, number>();
    // (An edge as one number: the lesser vertex index times 2^21 plus the greater; a body has far fewer vertices.)
    const key = (a: number, b: number): number => (a < b ? a * 2097152 + b : b * 2097152 + a);
    const long = (a: number, b: number): boolean => flat[a]!.distanceToSquared(flat[b]!) > max2;
    // A painted edge two painted triangles share with the same corner normals at both its ends (inside the crease
    // angle, cornerNormals) is smooth: its middle goes onto the curve those normals describe.
    const edges = new Map<number, { n: number; ok: boolean; u: number; nu: number[]; nv: number[] }>();
    if (smooth) {
      T.forEach(([a, b, c], t) => {
        const painted = P[t] === 'paint' || P[t] === 'livery';
        const at = (k: number): number[] => [N[t * 9 + k * 3]!, N[t * 9 + k * 3 + 1]!, N[t * 9 + k * 3 + 2]!];
        ([[a, b, 0, 1], [b, c, 1, 2], [c, a, 2, 0]] as const).forEach(([u, v, ku, kv]) => {
          const k = key(u, v);
          const e = edges.get(k);
          const lo = u < v;
          const n0 = lo ? at(ku) : at(kv);
          const n1 = lo ? at(kv) : at(ku);
          if (!e) edges.set(k, { n: 1, ok: painted, u: Math.min(u, v), nu: n0, nv: n1 });
          else {
            e.n++;
            const same = (p: number[], q: number[]): boolean => p[0]! * q[0]! + p[1]! * q[1]! + p[2]! * q[2]! > 0.9995;
            e.ok &&= painted && same(e.nu, n0) && same(e.nv, n1);
          }
        });
      });
    }
    let any = false;
    for (const [a, b, c] of T) {
      for (const [u, v] of [[a, b], [b, c], [c, a]] as const) {
        if (!long(u, v)) continue;
        const k = key(u, v);
        if (!mid.has(k)) {
          mid.set(k, positions.length);
          const m = positions[u]!.clone().add(positions[v]!).multiplyScalar(0.5);
          const e = edges.get(k);
          if (e && e.n === 2 && e.ok) {
            // The cubic (PN triangle) edge's middle: (p0 + p1) / 2 - ((p1 - p0).n0 n0 + (p0 - p1).n1 n1) / 8.
            const [p0, p1] = e.u === u ? [positions[u]!, positions[v]!] : [positions[v]!, positions[u]!];
            nu.fromArray(e.nu);
            nv.fromArray(e.nv);
            d.subVectors(p1, p0);
            m.addScaledVector(nu, -d.dot(nu) / 8).addScaledVector(nv, d.dot(nv) / 8);
          }
          positions.push(m);
          flat.push(flat[u]!.clone().add(flat[v]!).multiplyScalar(0.5));
          any = true;
        }
      }
    }
    if (!any) break;
    const NT: Array<[number, number, number]> = [];
    const NP: Part[] = [];
    const NN: number[] = [];
    const n = new THREE.Vector3();
    // The triangle's corner normals by vertex, with its split edges' middles: up to six, in flat arrays (a map a
    // triangle was most of the refinement's time).
    const ids = [0, 0, 0, -1, -1, -1];
    const cn = new Float64Array(18);
    const at = (k: number): number => {
      for (let i = 0; i < 6; i++) if (ids[i] === k) return i * 3;
      return 0;
    };
    T.forEach(([a, b, c], t) => {
      const part = P[t]!;
      const ab = mid.get(key(a, b));
      const bc = mid.get(key(b, c));
      const ca = mid.get(key(c, a));
      ids[0] = a;
      ids[1] = b;
      ids[2] = c;
      for (let i = 0; i < 9; i++) cn[i] = N[t * 9 + i]!;
      ([[ab, a, b], [bc, b, c], [ca, c, a]] as const).forEach(([m, u, v], e) => {
        ids[3 + e] = m ?? -1;
        if (m === undefined) return;
        const iu = at(u);
        const iv = at(v);
        n.set(cn[iu]! + cn[iv]!, cn[iu + 1]! + cn[iv + 1]!, cn[iu + 2]! + cn[iv + 2]!);
        if (n.lengthSq() < 1e-12) n.set(cn[iu]!, cn[iu + 1]!, cn[iu + 2]!);
        n.normalize();
        cn[9 + e * 3] = n.x;
        cn[10 + e * 3] = n.y;
        cn[11 + e * 3] = n.z;
      });
      const emit = (x: number, y: number, z: number): void => {
        NT.push([x, y, z]);
        NP.push(part);
        for (const k of [x, y, z]) {
          const i = at(k);
          NN.push(cn[i]!, cn[i + 1]!, cn[i + 2]!);
        }
      };
      if (ab !== undefined && bc !== undefined && ca !== undefined) {
        emit(a, ab, ca);
        emit(ab, b, bc);
        emit(ca, bc, c);
        emit(ab, bc, ca);
      } else if (ab !== undefined && bc !== undefined) {
        emit(ab, b, bc);
        emit(a, ab, bc);
        emit(a, bc, c);
      } else if (bc !== undefined && ca !== undefined) {
        emit(bc, c, ca);
        emit(a, b, bc);
        emit(a, bc, ca);
      } else if (ca !== undefined && ab !== undefined) {
        emit(a, ab, ca);
        emit(ab, b, c);
        emit(ab, c, ca);
      } else if (ab !== undefined) {
        emit(a, ab, c);
        emit(ab, b, c);
      } else if (bc !== undefined) {
        emit(a, b, bc);
        emit(a, bc, c);
      } else if (ca !== undefined) {
        emit(a, b, ca);
        emit(ca, b, c);
      } else emit(a, b, c);
    });
    T = NT;
    P = NP;
    N = NN;
  }
  return { positions, flat, tris: T, parts: P, normals: Float32Array.from(N) };
}

/** Welds the triangles by position into an indexed list. */
function weld(tris: Tri[]): { positions: THREE.Vector3[]; tris: Array<[number, number, number]>; parts: Part[] } {
  const positions: THREE.Vector3[] = [];
  const at = new Map<string, number>();
  const id = (v: THREE.Vector3): number => {
    const k = `${Math.round(v.x * 1e4)},${Math.round(v.y * 1e4)},${Math.round(v.z * 1e4)}`;
    let i = at.get(k);
    if (i === undefined) {
      i = positions.length;
      positions.push(v.clone());
      at.set(k, i);
    }
    return i;
  };
  const out: Array<[number, number, number]> = [];
  const parts: Part[] = [];
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  for (const t of tris) {
    // Slivers with no area (the models have a few) would have no normal: a zero normal is NaN in the shaders, and
    // bloom spreads one NaN pixel over the whole frame.
    if (ab.subVectors(t.p[1], t.p[0]).cross(ac.subVectors(t.p[2], t.p[0])).lengthSq() < 1e-12) continue;
    const a = id(t.p[0]);
    const b = id(t.p[1]);
    const c = id(t.p[2]);
    if (a === b || b === c || c === a) continue;
    out.push([a, b, c]);
    parts.push(t.part);
  }
  return { positions, tris: out, parts };
}

/** Atlas cells of the exterior fittings' material (vehicleDetails exteriorGeometry): rubber and satin metal. */
const TRIM_UV: Readonly<Partial<Record<Part, readonly [number, number]>>> = { dark: [0.25, 0.25], metal: [0.75, 0.25] };
/** A fitting's finish: the fittings atlas's rubber, satin metal or mirror cell. */
type Cell = 'dark' | 'metal' | 'mirror';
const MIRROR_UV = [0.75, 0.75] as const;
/** The fittings atlas's number-plate cell (finish 2), inside its gutter. */
const PLATE_U0 = 0.015;
const PLATE_U1 = 0.485;
const PLATE_V0 = 0.515;
const PLATE_V1 = 0.985;
export const PLATE_UV = [PLATE_U0, PLATE_U1, PLATE_V0, PLATE_V1] as const;

/** Surfaces meeting at less than this angle are shaded smooth across their shared edge; sharper edges stay hard. */
const CREASE = Math.cos((38 * Math.PI) / 180);

/**
 * Per-corner normals of a welded mesh: each corner averages (by area) the faces round its vertex of the same part that
 * turn less than the crease angle from its own face, so the model's curved panels shade smooth and its creases stay
 * crisp (as the model was drawn). Computed on the model's own faces; the refinement carries them onto its pieces.
 */
function cornerNormals(positions: readonly THREE.Vector3[], tris: ReadonlyArray<readonly [number, number, number]>, parts: readonly Part[]): Float32Array {
  const face: THREE.Vector3[] = [];
  const around: number[][] = positions.map(() => []);
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  tris.forEach(([a, b, c], t) => {
    ab.subVectors(positions[b]!, positions[a]!);
    ac.subVectors(positions[c]!, positions[a]!);
    face.push(new THREE.Vector3().crossVectors(ab, ac));
    around[a]!.push(t);
    around[b]!.push(t);
    around[c]!.push(t);
  });
  const unit = face.map((n) => n.clone().normalize());
  const out = new Float32Array(tris.length * 9);
  const n = new THREE.Vector3();
  tris.forEach((tri, t) => {
    for (let k = 0; k < 3; k++) {
      n.set(0, 0, 0);
      for (const o of around[tri[k]!]!) if (parts[o] === parts[t] && unit[o]!.dot(unit[t]!) > CREASE) n.add(face[o]!);
      if (n.lengthSq() < 1e-20) n.copy(unit[t]!);
      if (n.lengthSq() < 1e-20) n.set(0, 1, 0);
      n.normalize();
      out.set([n.x, n.y, n.z], t * 9 + k * 3);
    }
  });
  return out;
}

/** A non-indexed geometry of the triangles of `want` parts (normals per corner), with the attributes the view's materials read. */
function geometryOf(positions: readonly THREE.Vector3[], tris: ReadonlyArray<readonly [number, number, number]>, parts: readonly Part[], want: readonly Part[], kind: 'paint' | 'trim' | 'glass', normals: Float32Array, plates?: PlateFrames): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const nor: number[] = [];
  tris.forEach((t, i) => {
    const part = parts[i]!;
    if (!want.includes(part)) return;
    for (let c = 0; c < 9; c++) nor.push(normals[i * 9 + c]!);
    for (const k of t) {
      const v = positions[k]!;
      pos.push(v.x, v.y, v.z);
      if (part === 'plate' && plates) {
        // The plate texture spread over each end's plate (read the right way round from outside).
        const f = v.z >= 0 ? plates.front : plates.rear;
        const u = (v.x - f.x0) / Math.max(1e-6, f.x1 - f.x0);
        const w = (v.y - f.y0) / Math.max(1e-6, f.y1 - f.y0);
        uv.push(PLATE_U0 + (v.z >= 0 ? u : 1 - u) * (PLATE_U1 - PLATE_U0), PLATE_V0 + w * (PLATE_V1 - PLATE_V0));
      } else if (kind === 'trim') uv.push(...(TRIM_UV[part] ?? TRIM_UV.dark!));
      // Glass: planar coordinates, so the cracked panes' texture spreads over the windows.
      else if (kind === 'glass') uv.push((v.z + v.x) * 0.9, v.y * 0.9);
      else uv.push(0, 0);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (kind === 'paint') g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(pos.length).fill(1), 3));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/** Where each end's number plate lies (vehicle frame): its extent across and up. */
interface PlateFrames {
  front: { x0: number; x1: number; y0: number; y1: number };
  rear: { x0: number; x1: number; y0: number; y1: number };
}

/** The number plates' size (m), as the procedural bodies' (vehicleDetails), and how far they stand off the body. */
const PLATE_W = 0.4;
const PLATE_H = 0.145;
const PLATE_PROUD = 0.01;

/**
 * A plate where it lies: its middle `y` (centred across), how far out along the end its middle face is (`out`, m), its
 * outward lean per metre up (`slope`), and its size.
 */
interface PlatePlace {
  y: number;
  out: number;
  slope: number;
  w: number;
  h: number;
}

/** The plate's two triangles (facing out of the end) and its extent. */
function plateQuad(end: 1 | -1, p: PlatePlace): { tris: Tri[]; frame: PlateFrames['front'] } {
  const h = p.h / 2 / Math.sqrt(1 + p.slope * p.slope);
  const corner = (x: number, oy: number): THREE.Vector3 => new THREE.Vector3(x, p.y + oy, end * (p.out + p.slope * oy));
  const [a, b, c, d] = [corner(-p.w / 2, -h), corner(p.w / 2, -h), corner(p.w / 2, h), corner(-p.w / 2, h)];
  const tris: Tri[] = end > 0 ? [{ p: [a, b, c], part: 'plate' }, { p: [a, c, d], part: 'plate' }] : [{ p: [a, c, b], part: 'plate' }, { p: [a, d, c], part: 'plate' }];
  return { tris, frame: { x0: -p.w / 2, x1: p.w / 2, y0: p.y - h, y1: p.y + h } };
}

/**
 * The model's own plate panel at an end, with the plate laid on it: the largest flat patch of trim (connected faces of
 * one part looking straight out of the end near the middle, in the last 6 % of the length) about the size of a plate.
 * The plate is as big as fits in it, up to PLATE_W x PLATE_H. Null without a panel.
 */
function platePanel(tris: readonly Tri[], length: number, end: 1 | -1): { place: PlatePlace; tris: Tri[]; box: THREE.Box3 } | null {
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const hits: Tri[] = [];
  for (const t of tris) {
    if (t.part !== 'metal' && t.part !== 'dark') continue;
    const cx = (t.p[0].x + t.p[1].x + t.p[2].x) / 3;
    const cz = (t.p[0].z + t.p[1].z + t.p[2].z) / 3;
    if (cz * end < length * 0.44 || Math.abs(cx) > 0.42) continue;
    if (ab.subVectors(t.p[1], t.p[0]).cross(ac.subVectors(t.p[2], t.p[0])).normalize().z * end < 0.85) continue;
    hits.push(t);
  }
  // Patches: faces of one part sharing a corner.
  const root = hits.map((_, i) => i);
  const find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i]!)));
  const owner = new Map<string, number>();
  hits.forEach((t, i) => {
    for (const p of t.p) {
      const k = `${t.part}:${Math.round(p.x * 1e3)},${Math.round(p.y * 1e3)},${Math.round(p.z * 1e3)}`;
      const o = owner.get(k);
      if (o === undefined) owner.set(k, i);
      else root[find(o)] = find(i);
    }
  });
  interface Patch {
    box: THREE.Box3;
    area: number;
    normal: THREE.Vector3;
    at: THREE.Vector3;
    tris: Tri[];
  }
  const patches = new Map<number, Patch>();
  hits.forEach((t, i) => {
    const r = find(i);
    let q = patches.get(r);
    if (!q) patches.set(r, (q = { box: new THREE.Box3(), area: 0, normal: new THREE.Vector3(), at: new THREE.Vector3(), tris: [] }));
    for (const p of t.p) q.box.expandByPoint(p);
    const n = ab.subVectors(t.p[1], t.p[0]).cross(ac.subVectors(t.p[2], t.p[0]));
    const a = n.length() / 2;
    q.area += a;
    q.normal.add(n);
    q.at.addScaledVector(t.p[0].clone().add(t.p[1]).add(t.p[2]), a / 3);
    q.tris.push(t);
  });
  // The outermost (a plate panel stands proud of a bumper strip round it).
  let best: Patch | null = null;
  for (const q of patches.values()) {
    const w = q.box.max.x - q.box.min.x;
    const h = q.box.max.y - q.box.min.y;
    if (w < 0.3 || w > 0.8 || h < 0.1 || h > 0.3) continue;
    if (!best || q.box.max.z * end > best.box.max.z * end + 0.005 || (q.box.max.z * end > best.box.max.z * end - 0.005 && q.area > best.area)) best = q;
  }
  if (!best) return null;
  const n = best.normal.normalize();
  const at = best.at.multiplyScalar(1 / best.area);
  const y = (best.box.min.y + best.box.max.y) / 2;
  // The panel's plane as outward distance along the end against height; the plate clears all of the panel's facets.
  const slope = (-n.y / n.z) * end;
  const plane = (px: number, py: number): number => at.z * end + slope * (py - at.y) - (n.x / n.z) * end * (px - at.x);
  let poke = 0;
  for (const t of best.tris) for (const p of t.p) poke = Math.max(poke, p.z * end - plane(p.x, p.y));
  let w = Math.min(PLATE_W, best.box.max.x - best.box.min.x - 0.01);
  let h = (w * PLATE_H) / PLATE_W;
  const room = best.box.max.y - best.box.min.y - 0.005;
  if (h > room) {
    h = room;
    w = (h * PLATE_W) / PLATE_H;
  }
  return { place: { y, out: plane(0, y) + poke + PLATE_PROUD, slope, w, h }, tris: best.tris, box: best.box };
}

/** How far out along an end (m) the first surface is at (x, y): null for none, or for a lamp (its lens is drawn there). */
type EndCast = (x: number, y: number) => number | null;

function endCast(tris: readonly Tri[], half: number, end: 1 | -1): EndCast {
  const near = tris.filter((t) => t.part !== 'glass' && t.p.some((p) => p.z * end > half - 0.8) && t.p.some((p) => Math.abs(p.x) < PLATE_W));
  const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, 0, -end));
  const at = new THREE.Vector3();
  return (x, y) => {
    ray.origin.set(x, y, end * (half + 1));
    let out = -Infinity;
    let part: Part | null = null;
    for (const t of near) {
      if (!ray.intersectTriangle(t.p[0], t.p[1], t.p[2], false, at) || at.z * end <= out) continue;
      out = at.z * end;
      part = t.part;
    }
    return part === null || part === 'head' || part === 'tail' ? null : out;
  };
}

/** The plate's sample grid (fractions of its half size). */
const PLATE_STEPS = [-1, -0.5, 0, 0.5, 1];

/**
 * A panel's plate brought out in front of anything the rays find over it (a plate panel inside a bumper strip, a lip),
 * or null when that would stand it more than 3 cm off, or a lamp is under it.
 */
function clearPlate(cast: EndCast, p: PlatePlace): PlatePlace | null {
  let need = -Infinity;
  for (const sy of PLATE_STEPS) {
    for (const sx of PLATE_STEPS) {
      const oy = (sy * p.h) / 2;
      const o = cast((sx * p.w) / 2, p.y + oy);
      if (o === null) return null;
      need = Math.max(need, o - p.slope * oy + 0.005);
    }
  }
  if (need - p.out > 0.03) return null;
  return { ...p, out: Math.max(p.out, need) };
}

/**
 * A plate where the model has no plate panel: laid on the flattest stretch of the end's outer surface near `yPref`
 * (rays cast at a 5 x 5 grid over the plate), upright or leaning with the surface, clear of every lamp and of `avoid`.
 */
function platePlace(cast: EndCast, yPref: number, yLo: number, yHi: number, avoid: ModelLamp | null): PlatePlace | null {
  const dy = PLATE_H / 2;
  const steps = PLATE_STEPS;
  let pick: { place: PlatePlace; score: number } | null = null;
  for (let y = yLo; y <= yHi + 1e-6; y += 0.02) {
    if (avoid && Math.abs(avoid.at.x) < (PLATE_W + avoid.size[0]) / 2 && Math.abs(avoid.at.y - y) < (PLATE_H + avoid.size[1]) / 2) continue;
    const rows: number[][] = [];
    for (const sy of steps) {
      const row = steps.map((sx) => cast((sx * PLATE_W) / 2, y + sy * dy));
      if (row.some((o) => o === null)) break;
      rows.push(row as number[]);
    }
    if (rows.length < steps.length) continue;
    const mean = rows.map((r) => r.reduce((s, o) => s + o, 0) / r.length);
    // Outward lean per metre up, fitted to the rows (the plate leans with the surface, up to about 37 degrees).
    let num = 0;
    let den = 0;
    steps.forEach((sy, i) => {
      num += sy * dy * (mean[i]! - mean[2]!);
      den += sy * dy * sy * dy;
    });
    const slope = num / den;
    if (Math.abs(slope) > 0.75) continue;
    let poke = -Infinity;
    let dev = 0;
    rows.forEach((r, i) => {
      for (const o of r) {
        const d = o - (mean[2]! + slope * steps[i]! * dy);
        poke = Math.max(poke, d);
        dev = Math.max(dev, Math.abs(d));
      }
    });
    // A plate standing off more than 4 cm anywhere floats.
    if (dev > 0.02) continue;
    const score = dev + 0.4 * Math.abs(y - yPref) + 0.02 * Math.abs(slope);
    if (!pick || score < pick.score) pick = { place: { y, out: mean[2]! + poke + PLATE_PROUD, slope, w: PLATE_W, h: PLATE_H }, score };
  }
  return pick?.place ?? null;
}

/** How dark the cabin's lining is (a vertex shade of the paint). */
const LINER_SHADE = 0.1;

/**
 * Inward-facing, dark copies of the triangles of the cabin's shell (everything but glass and lamps between the beltline
 * and the roof, along the windows), with flipped normals and the paint's attributes.
 */
function linerOf(positions: readonly THREE.Vector3[], tris: ReadonlyArray<readonly [number, number, number]>, parts: readonly Part[], normals: Float32Array, z0: number, z1: number, y0: number, y1: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  tris.forEach((t, i) => {
    const part = parts[i]!;
    if (part === 'glass' || part === 'head' || part === 'tail') return;
    const cy = (positions[t[0]]!.y + positions[t[1]]!.y + positions[t[2]]!.y) / 3;
    const cz = (positions[t[0]]!.z + positions[t[1]]!.z + positions[t[2]]!.z) / 3;
    if (cy < y0 || cy > y1 || cz < z0 || cz > z1) return;
    for (const k of [2, 1, 0]) {
      const v = positions[t[k]!]!;
      pos.push(v.x, v.y, v.z);
      nor.push(-normals[i * 9 + k * 3]!, -normals[i * 9 + k * 3 + 1]!, -normals[i * 9 + k * 3 + 2]!);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(pos.length).fill(LINER_SHADE), 3));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/**
 * Lamps of one part at one end (front: z > 0) on each side: centroid, extent and the area-weighted face normal. (A
 * model's 'Headlights' may hold its white rear lamps too.)
 */
function lampsOf(tris: readonly Tri[], part: Part, front: boolean): ModelLamp[] {
  const out: ModelLamp[] = [];
  for (const side of [1, -1]) {
    const c = new THREE.Vector3();
    const n = new THREE.Vector3();
    let area = 0;
    const ab = new THREE.Vector3();
    const ac = new THREE.Vector3();
    for (const t of tris) {
      if (t.part !== part) continue;
      const cx = (t.p[0].x + t.p[1].x + t.p[2].x) / 3;
      const cz = (t.p[0].z + t.p[1].z + t.p[2].z) / 3;
      if (cx * side < 0 || (cz > 0) !== front) continue;
      ab.subVectors(t.p[1], t.p[0]);
      ac.subVectors(t.p[2], t.p[0]);
      const cr = ab.cross(ac);
      const a = cr.length() / 2;
      if (a <= 0) continue;
      n.add(cr);
      area += a;
      c.addScaledVector(t.p[0].clone().add(t.p[1]).add(t.p[2]).multiplyScalar(1 / 3), a);
    }
    if (area === 0) continue;
    c.multiplyScalar(1 / area);
    n.normalize();
    // The lamp's extent in its own plane: across (level) and up the face.
    const across = new THREE.Vector3(0, 1, 0).cross(n);
    if (across.lengthSq() < 1e-6) across.set(1, 0, 0);
    across.normalize();
    const up = new THREE.Vector3().crossVectors(n, across);
    let u0 = Infinity;
    let u1 = -Infinity;
    let v0 = Infinity;
    let v1 = -Infinity;
    const d = new THREE.Vector3();
    for (const t of tris) {
      if (t.part !== part) continue;
      const tx = (t.p[0].x + t.p[1].x + t.p[2].x) / 3;
      const tz = (t.p[0].z + t.p[1].z + t.p[2].z) / 3;
      if (tx * side < 0 || (tz > 0) !== front) continue;
      for (const p of t.p) {
        d.subVectors(p, c);
        u0 = Math.min(u0, d.dot(across));
        u1 = Math.max(u1, d.dot(across));
        v0 = Math.min(v0, d.dot(up));
        v1 = Math.max(v1, d.dot(up));
      }
    }
    // Centred on its own extent (the centroid of a wedge-shaped lamp sits off its middle).
    c.addScaledVector(across, (u0 + u1) / 2).addScaledVector(up, (v0 + v1) / 2);
    out.push({ at: c, size: [Math.max(0.08, u1 - u0), Math.max(0.05, v1 - v0)], normal: n, across });
  }
  return out;
}

/** What a ray meets first on the fitted body: the point, the face's normal turned back along the ray, and its part. */
interface Hit {
  readonly at: THREE.Vector3;
  readonly normal: THREE.Vector3;
  readonly part: Part;
}

/** Casts a ray (origin, unit direction) at the body's triangles that `keep` passes (its glass alone with `glass`, else never its glass). */
type SurfaceCast = (origin: THREE.Vector3, dir: THREE.Vector3) => Hit | null;

/** Bins (m) of the grids that find the triangles under a ray along an axis. */
const CAST_BIN = 0.1;

function surfaceCast(tris: readonly Tri[], keep: (t: Tri) => boolean, glass = false): SurfaceCast {
  const list = tris.filter((t) => (t.part === 'glass') === glass && keep(t));
  const ray = new THREE.Ray();
  const at = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  // A ray along an axis meets only the triangles whose bounds across it hold its origin: one grid per axis, by the
  // other two coordinates, finds them (the kit's thousands of rays each tested every triangle, 100-200 ms a model).
  const grids: Array<Map<number, Tri[]> | undefined> = [];
  const coords = (axis: number): [number, number] => (axis === 0 ? [1, 2] : axis === 1 ? [0, 2] : [0, 1]);
  const binKey = (i: number, j: number): number => (i + 4096) * 8192 + (j + 4096);
  const gridOf = (axis: number): Map<number, Tri[]> => {
    let g = grids[axis];
    if (g) return g;
    g = new Map();
    const [u, v] = coords(axis);
    for (const t of list) {
      let u0 = Infinity;
      let u1 = -Infinity;
      let v0 = Infinity;
      let v1 = -Infinity;
      for (const p of t.p) {
        const a = p.getComponent(u);
        const b = p.getComponent(v);
        u0 = Math.min(u0, a);
        u1 = Math.max(u1, a);
        v0 = Math.min(v0, b);
        v1 = Math.max(v1, b);
      }
      for (let i = Math.floor(u0 / CAST_BIN); i <= Math.floor(u1 / CAST_BIN); i++) {
        for (let j = Math.floor(v0 / CAST_BIN); j <= Math.floor(v1 / CAST_BIN); j++) {
          const k = binKey(i, j);
          const cell = g.get(k);
          if (cell) cell.push(t);
          else g.set(k, [t]);
        }
      }
    }
    grids[axis] = g;
    return g;
  };
  return (origin, dir) => {
    ray.set(origin, dir);
    const axis = Math.abs(dir.x) === 1 ? 0 : Math.abs(dir.y) === 1 ? 1 : Math.abs(dir.z) === 1 ? 2 : -1;
    let candidates: readonly Tri[] = list;
    if (axis >= 0) {
      const [u, v] = coords(axis);
      candidates = gridOf(axis).get(binKey(Math.floor(origin.getComponent(u) / CAST_BIN), Math.floor(origin.getComponent(v) / CAST_BIN))) ?? [];
    }
    let best = Infinity;
    let hit: Tri | null = null;
    const p = new THREE.Vector3();
    for (const t of candidates) {
      if (!ray.intersectTriangle(t.p[0], t.p[1], t.p[2], false, at)) continue;
      const d = at.distanceToSquared(origin);
      if (d >= best) continue;
      best = d;
      hit = t;
      p.copy(at);
    }
    if (!hit) return null;
    const n = new THREE.Vector3().crossVectors(ab.subVectors(hit.p[1], hit.p[0]), ac.subVectors(hit.p[2], hit.p[0])).normalize();
    if (n.dot(dir) > 0) n.negate();
    return { at: p, normal: n, part: hit.part };
  };
}

/** Painted parts, which the fittings may be laid over (the model's own trim keeps its own). */
const PAINTED = (h: Hit | null): h is Hit => h !== null && (h.part === 'paint' || h.part === 'livery');
const BEHIND = new THREE.Vector3(0, 0, -1);

/**
 * Fittings laid onto an imported body, in the fittings atlas (dark rubber and satin metal): non-indexed triangles with
 * the trim's attributes, merged into its draw. `near` has everything; `far` only what still reads at 40 m and beyond.
 */
class Kit {
  private readonly pos: number[][] = [[], []];
  private readonly nor: number[][] = [[], []];
  private readonly uv: number[][] = [[], []];

  private tri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, out: THREE.Vector3, cell: Cell, far: boolean): void {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    if (n.lengthSq() < 1e-14) return;
    // Wound to face `out`.
    const [p, q] = n.dot(out) >= 0 ? [b, c] : [c, b];
    n.normalize().multiplyScalar(Math.sign(n.dot(out)) || 1);
    const [u, v] = cell === 'mirror' ? MIRROR_UV : TRIM_UV[cell]!;
    // (The far copy is drawn with a polygon offset that keeps it clear of the paint at any distance: vehicleView's
    // farFittingsMat.)
    for (const k of far ? [0, 1] : [0]) {
      for (const x of [a, p, q]) {
        this.pos[k]!.push(x.x, x.y, x.z);
        this.nor[k]!.push(n.x, n.y, n.z);
        this.uv[k]!.push(u, v);
      }
    }
  }

  /**
   * A patch laid over the body: `grid` is rows of hits (null: nothing there), each lifted `lift` off the surface along
   * its normal; a cell is drawn when its four corners hit paint (or what `on` takes), and none where `keepClear` holds at its middle (a lamp
   * or a plate there). Less than `minShare` of the rest drawn (scraps round the model's own trim, cut into by its
   * curves) and none is.
   */
  patch(grid: ReadonlyArray<ReadonlyArray<Hit | null>>, lift: number, cell: Cell, far: boolean, minShare = 0.6, keepClear?: (p: THREE.Vector3) => boolean, on: (h: Hit | null) => h is Hit = PAINTED): void {
    const up = (h: Hit): THREE.Vector3 => h.at.clone().addScaledVector(h.normal, lift);
    const cells: Hit[][] = [];
    let all = 0;
    for (let r = 0; r + 1 < grid.length; r++) {
      for (let c = 0; c + 1 < grid[r]!.length; c++) {
        const q = [grid[r]![c], grid[r]![c + 1], grid[r + 1]![c + 1], grid[r + 1]![c]];
        const hits = q.filter((h): h is Hit => h !== null);
        if (keepClear && hits.length > 0 && keepClear(hits.reduce((v, h) => v.addScaledVector(h.at, 1 / hits.length), new THREE.Vector3()))) continue;
        all++;
        if (q.every(on)) cells.push(q as Hit[]);
      }
    }
    if (cells.length < minShare * all) return;
    for (const h of cells) {
      const out = h.reduce((v, x) => v.add(x.normal), new THREE.Vector3());
      const [a, b, c, d] = h.map(up) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
      // A cell whose corners lie on two surfaces at different depths (a step in the body, a panel's edge over a wheel
      // arch's wall) stands across the surface as a fin: none is drawn.
      const across = new THREE.Vector3().subVectors(c, a).cross(new THREE.Vector3().subVectors(d, b));
      if (Math.abs(across.normalize().dot(out.clone().normalize())) < 0.5) continue;
      this.tri(a, b, c, out, cell, far);
      this.tri(a, c, d, out, cell, far);
    }
  }

  /** A quad a-b-c-d facing `out`, near only. */
  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, out: THREE.Vector3, cell: Cell): void {
    this.tri(a, b, c, out, cell, false);
    this.tri(a, c, d, out, cell, false);
  }

  /** A flat piece (moved into place) facing `out`, near only. */
  flat(g: THREE.BufferGeometry, out: THREE.Vector3, cell: Cell): void {
    const src = g.index ? g.toNonIndexed() : g;
    const p = src.getAttribute('position');
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let i = 0; i + 2 < p.count; i += 3) this.tri(a.fromBufferAttribute(p, i), b.fromBufferAttribute(p, i + 1), c.fromBufferAttribute(p, i + 2), out, cell, false);
    if (src !== g) src.dispose();
    g.dispose();
  }

  /** A whole geometry (moved into place), every face in `cell`. */
  solid(g: THREE.BufferGeometry, cell: Cell, far: boolean): void {
    const src = g.index ? g.toNonIndexed() : g;
    const p = src.getAttribute('position');
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const n = new THREE.Vector3();
    const mid = new THREE.Vector3();
    src.computeBoundingBox();
    const centre = src.boundingBox!.getCenter(new THREE.Vector3());
    for (let i = 0; i + 2 < p.count; i += 3) {
      a.fromBufferAttribute(p, i);
      b.fromBufferAttribute(p, i + 1);
      c.fromBufferAttribute(p, i + 2);
      // Closed convex pieces: each face looks away from the piece's middle.
      n.subVectors(b, a).cross(c.clone().sub(a));
      mid.copy(a).add(b).add(c).multiplyScalar(1 / 3).sub(centre);
      this.tri(a, b, c, n.dot(mid) >= 0 ? n.clone() : n.clone().negate(), cell, far);
    }
    if (src !== g) src.dispose();
    g.dispose();
  }

  build(far: boolean): THREE.BufferGeometry {
    const k = far ? 1 : 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos[k]!, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor[k]!, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv[k]!, 2));
    return g;
  }
}

/** Spaced samples from a to b, no step longer than `step` (both ends included). */
function steps(a: number, b: number, step: number): number[] {
  const n = Math.max(1, Math.ceil(Math.abs(b - a) / step));
  return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
}

/** What the fittings are laid round: the lamps, the plates, the body's foot, the wheels and the side windows. */
interface KitFrame {
  readonly head: readonly ModelLamp[];
  readonly tail: readonly ModelLamp[];
  readonly reverse: ModelLamp;
  /** Whether the reverse lamp is the model's own white lamp (its lens 4 mm proud) or one made up (14 mm proud). */
  readonly ownReverse: boolean;
  readonly plates: PlateFrames;
  readonly low: number;
  readonly half: number;
  readonly hw: number;
  readonly wheelR: number;
  readonly beltY: number;
  /** z of each door's rear edge (a handle stands just ahead of it). */
  readonly doors: readonly number[];
  /** The side windows' outline (front-bottom, front-top, rear-top, rear-bottom z), the roof's top, the rear window's foot. */
  readonly cabinZ: readonly [number, number, number, number];
  readonly roofTopY: number;
  readonly rearWindow: { readonly z: number; readonly y: number } | null;
  /** The mirrors' housings (placeMirrors): their glass goes on their backs. */
  readonly mirrors: readonly Mirror[];
  /** Each lamp's own faces (a bezel goes round them). */
  readonly lamps: readonly LampFaces[];
}

/** A lamp of the model: its faces, its frame and the id its lens is lit by. */
interface LampFaces {
  readonly id: number;
  readonly lamp: ModelLamp;
  readonly tris: readonly Tri[];
  /** The bezel's finish: satin round the head lamps, dark round the rest. */
  readonly cell: Cell;
}

/** How far a lens's face stands off the model's lamp face, and a bezel's width round it (m). */
const LENS_PROUD = 0.003;
const BEZEL = 0.016;

/** Atlas texture coordinates of each lens's colour in the fittings atlas (for the software tier's plain stand-ins). */
export const LENS_UV: Readonly<Record<number, readonly [number, number]>> = {
  [LAMP_ID.headLeft]: [0.578, 0.922],
  [LAMP_ID.headRight]: [0.578, 0.922],
  [LAMP_ID.tailLeft]: [0.922, 0.922],
  [LAMP_ID.tailRight]: [0.922, 0.922],
  [LAMP_ID.reverse]: [0.922, 0.578],
  [LAMP_ID.sideLeft]: [0.578, 0.578],
  [LAMP_ID.sideRight]: [0.578, 0.578],
};

/** The model's lamps by side and end: head lamps, tail lamps and its own white rear lamps, each with its id. */
function lampFaces(tris: readonly Tri[], head: readonly ModelLamp[], tail: readonly ModelLamp[], white: readonly ModelLamp[]): LampFaces[] {
  const out: LampFaces[] = [];
  const group = (part: Part, front: boolean, lamps: readonly ModelLamp[], ids: readonly [number, number], cell: Cell): void => {
    for (const side of [1, -1]) {
      const own = tris.filter((t) => {
        if (t.part !== part) return false;
        const cx = (t.p[0].x + t.p[1].x + t.p[2].x) / 3;
        const cz = (t.p[0].z + t.p[1].z + t.p[2].z) / 3;
        return cx * side >= 0 && cz > 0 === front;
      });
      const lamp = lamps.find((l) => l.at.x * side >= 0);
      if (own.length > 0 && lamp) out.push({ id: side > 0 ? ids[0] : ids[1], lamp, tris: own, cell });
    }
  };
  group('head', true, head, [LAMP_ID.headLeft, LAMP_ID.headRight], 'metal');
  group('tail', false, tail, [LAMP_ID.tailLeft, LAMP_ID.tailRight], 'dark');
  group('head', false, white, [LAMP_ID.reverse, LAMP_ID.reverse], 'dark');
  return out;
}

/** A lamp's frame: where a point lies across it from its inner edge to its outer one, and up it (0..1). */
function lampCoords(l: ModelLamp): (p: THREE.Vector3) => [number, number] {
  const up = new THREE.Vector3().crossVectors(l.normal, l.across);
  // Outer: towards the flank.
  const flip = l.across.x * Math.sign(l.at.x || 1) < 0;
  const d = new THREE.Vector3();
  return (p) => {
    d.subVectors(p, l.at);
    const u = THREE.MathUtils.clamp(d.dot(l.across) / l.size[0] + 0.5, 0, 1);
    return [flip ? 1 - u : u, THREE.MathUtils.clamp(d.dot(up) / l.size[1] + 0.5, 0, 1)];
  };
}

/** The open edges of a set of triangles (used by one of them), each in its triangle's winding. */
function openEdges(tris: readonly Tri[]): Array<[THREE.Vector3, THREE.Vector3]> {
  const key = (p: THREE.Vector3): string => `${Math.round(p.x * 1e4)},${Math.round(p.y * 1e4)},${Math.round(p.z * 1e4)}`;
  const uses = new Map<string, { a: THREE.Vector3; b: THREE.Vector3; n: number }>();
  for (const t of tris) {
    for (let k = 0; k < 3; k++) {
      const a = t.p[k]!;
      const b = t.p[(k + 1) % 3]!;
      const ka = key(a);
      const kb = key(b);
      const e = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      const u = uses.get(e);
      if (u) u.n++;
      else uses.set(e, { a, b, n: 1 });
    }
  }
  return [...uses.values()].filter((u) => u.n === 1).map((u) => [u.a, u.b]);
}

/**
 * The lenses of a model's lamps: each lamp's own faces moved LENS_PROUD out along its normal, every vertex carrying its
 * lamp's id and place across and up it.
 */
function lensGeometry(lamps: readonly LampFaces[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const lamp: number[] = [];
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (const g of lamps) {
    const at = lampCoords(g.lamp);
    const lift = g.lamp.normal.clone().multiplyScalar(LENS_PROUD);
    const [cu, cv] = LENS_UV[g.id]!;
    const emit = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3): void => {
      n.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a));
      if (n.lengthSq() < 1e-14) return;
      n.normalize();
      for (const p of [a, b, c]) {
        pos.push(p.x, p.y, p.z);
        nor.push(n.x, n.y, n.z);
        uv.push(cu, cv);
        const [u, v] = at(p);
        // (Its width over its height: the patterns are drawn round on it.)
        lamp.push(g.id, u, v, g.lamp.size[0] / g.lamp.size[1]);
      }
    };
    // (No walls back to the paint: the bezel's rim stands over the lens's edge.)
    for (const t of g.tris) emit(t.p[0].clone().add(lift), t.p[1].clone().add(lift), t.p[2].clone().add(lift));
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setAttribute('lamp', new THREE.Float32BufferAttribute(lamp, 4));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/** A door mirror: which side, the housing's box (vehicle frame) and where its arm meets the door (|x|). */
interface Mirror {
  readonly side: number;
  readonly box: THREE.Box3;
  readonly doorX: number;
}

/** A mirror housing's size up and along the car (m), and how far past the body's half width it may reach. */
const MIRROR_H = 0.1;
const MIRROR_D = 0.1;
const MIRROR_REACH = 0.024;

/**
 * Where the door mirrors go: just ahead of each side window's front foot, at the foot of the windscreen's pillar, a
 * wedge reaching out from the door to the body's width and 2.4 cm past it (VAL-CAR-002 holds the drawn car's width to
 * the sim's within 3 %, both mirrors together). Each model's own mirror (a painted block a little forward, which read
 * as a black cube on the cruiser's wing once housed in dark trim) is dropped: its triangles become 'drop'.
 */
function placeMirrors(tris: Tri[], hw: number, glass: readonly THREE.Vector3[], cabinHalf: number, beltY: number, band: number, fb: number): Mirror[] {
  const paint = surfaceCast(tris, (t) => (t.part === 'paint' || t.part === 'livery') && t.p.some((p) => Math.abs(p.y - beltY) < 0.5));
  // (The nearer of the body and the glass.)
  const body = (o: THREE.Vector3, d: THREE.Vector3): Hit | null => {
    const a = paintCast(o, d);
    const b = glassCast(o, d);
    return !a ? b : !b ? a : a.at.distanceToSquared(o) <= b.at.distanceToSquared(o) ? a : b;
  };
  const paintCast = surfaceCast(tris, (t) => t.part !== 'head' && t.part !== 'tail' && t.p.some((p) => Math.abs(p.y - beltY) < 0.5));
  const glassCast = surfaceCast(tris, () => true, true);
  // The side glass's front foot: its foremost point near the beltline, out at the side.
  let zs = -Infinity;
  for (const p of glass) if (Math.abs(p.x) > cabinHalf - 0.12 && p.y < beltY + band) zs = Math.max(zs, p.z);
  const out: Mirror[] = [];
  for (const side of [-1, 1]) {
    const door = paint(new THREE.Vector3(side * (hw + 1), beltY - 0.08, fb - 0.45), new THREE.Vector3(-side, 0, 0));
    if (door) {
      const doorX = Math.abs(door.at.x);
      const own: Tri[] = [];
      const box = new THREE.Box3();
      for (const t of tris) {
        if (t.part !== 'paint' && t.part !== 'livery') continue;
        if (t.p.every((p) => p.x * side > doorX + 0.02 && p.y > beltY - 0.04 && p.y < beltY + 0.3 && p.z > fb - 0.45 && p.z < fb + 0.2)) {
          own.push(t);
          for (const p of t.p) box.expandByPoint(p);
        }
      }
      // (Anything bigger than a mirror there is a wing or a door, not a mirror.)
      const found = box.getSize(new THREE.Vector3());
      if (!box.isEmpty() && found.x <= 0.25 && found.y <= 0.2 && found.z <= 0.3) for (const t of own) t.part = 'drop';
    }
    const z = Number.isFinite(zs) ? zs - 0.03 - MIRROR_D / 2 : fb - 0.45;
    const y = beltY + 0.03 + MIRROR_H / 2;
    // Where its arm meets the car: the sail of the side glass's front corner at the housing's height (the glass draws
    // in above the beltline, so a mirror there reaches out further than one off the door below it would).
    let foot: Hit | null = null;
    for (const dy of [0, 0.03, -0.03]) foot ??= body(new THREE.Vector3(side * (hw + 1), y + dy, z), new THREE.Vector3(-side, 0, 0));
    if (!foot) continue;
    const doorX = Math.abs(foot.at.x);
    const x1 = hw + MIRROR_REACH;
    const x0 = Math.max(doorX + 0.02, x1 - 0.16);
    if (x1 - x0 < 0.05) continue;
    const box = new THREE.Box3(new THREE.Vector3(side > 0 ? x0 : -x1, y - MIRROR_H / 2, z - MIRROR_D / 2), new THREE.Vector3(side > 0 ? x1 : -x0, y + MIRROR_H / 2, z + MIRROR_D / 2));
    out.push({ side, box, doorX });
  }
  return out;
}

/**
 * The mirrors' painted shells merged into a painted part (`g`, with its attributes): a wedge whose back is square (the
 * glass's) and whose front draws in and down to a rounded nose, and an arm from the door to it.
 */
function withMirrors(g: THREE.BufferGeometry, mirrors: readonly Mirror[]): THREE.BufferGeometry {
  if (mirrors.length === 0) return g;
  const pieces: THREE.BufferGeometry[] = [g];
  for (const m of mirrors) {
    const size = m.box.getSize(new THREE.Vector3());
    const c = m.box.getCenter(new THREE.Vector3());
    const shell = new THREE.BoxGeometry(size.x, size.y, size.z, 2, 2, 2);
    const p = shell.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      // Front (+z) half drawn in: lower and narrower towards the nose, its outer end swept back.
      const f = Math.max(0, p.getZ(i) / (size.z / 2));
      const x = p.getX(i);
      const out = x * m.side > 0 ? 1 : 0;
      p.setXYZ(i, x - m.side * out * f * 0.03, p.getY(i) * (1 - 0.35 * f) - 0.01 * f, p.getZ(i));
    }
    shell.translate(c.x, c.y, c.z);
    const armLen = Math.abs(c.x) - size.x / 2 - m.doorX + 0.02;
    const arm = new THREE.BoxGeometry(armLen, 0.03, 0.05);
    arm.translate(m.side * (m.doorX - 0.02 + armLen / 2), c.y - size.y * 0.2, c.z - 0.01);
    for (const piece of [shell, arm]) {
      const flat = piece.toNonIndexed();
      piece.dispose();
      flat.computeVertexNormals();
      const n = flat.getAttribute('position').count;
      flat.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
      flat.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
      pieces.push(flat);
    }
  }
  const out = mergeGeometries(pieces)!;
  for (const piece of pieces) piece.dispose();
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/**
 * Whether a patch cell centred at `p` may reach over the lens of lamp `l`: its middle within the lens's rectangle in
 * the lamp's plane or 12 mm round it (half a cell of the kit's grids, so no corner of the cell reaches over it).
 */
function onLens(l: ModelLamp, p: THREE.Vector3): boolean {
  const d = p.clone().sub(l.at);
  const up = new THREE.Vector3().crossVectors(l.normal, l.across);
  return Math.abs(d.dot(l.across)) < l.size[0] / 2 + 0.012 && Math.abs(d.dot(up)) < l.size[1] / 2 + 0.012;
}

/**
 * The fittings an imported body is given where its paint runs on (it has none of its own there): a dark grille with
 * satin slats and a top bar between the head lamps, a dark panel under a satin bar joining the tail lamps, a dark
 * valance across the foot of the tail, an exhaust tip (two on the sports and muscle cars), dark sills between the wheel arches, and a door handle at the rear edge of
 * each door. Every piece is laid on the body by rays, a few millimetres proud of it.
 */
function modelKit(kind: VehicleKind, tris: readonly Tri[], f: KitFrame): Kit {
  const kit = new Kit();
  const { half, hw, low } = f;
  const front = surfaceCast(tris, (t) => t.p.some((p) => p.z > half - 1.2));
  const rear = surfaceCast(tris, (t) => t.p.some((p) => p.z < -half + 1.2));
  const fromEnd = (cast: SurfaceCast, end: 1 | -1) => (x: number, y: number): Hit | null => cast(new THREE.Vector3(x, y, end * (half + 1)), new THREE.Vector3(0, 0, -end));
  const atFront = fromEnd(front, 1);
  const atRear = fromEnd(rear, -1);
  // On the ends the pieces follow the body closely (a 5 by 4 cm grid): a coarser one's flat cells cut into the curve
  // of a bumper or a tail panel and showed only in broken scraps.
  const band = (at: (x: number, y: number) => Hit | null, x0: number, x1: number, y0: number, y1: number): Array<Array<Hit | null>> => {
    const xs = steps(x0, x1, 0.05);
    return steps(y0, y1, 0.04).map((y) => xs.map((x) => at(x, y)));
  };
  // The grille: between the head lamps' inner edges, from over the plate to the lamps' tops. The end patches stand
  // 8 mm proud: a dent bends them on their fine grid and the body on its coarser one, and at 4 mm an 8 cm dent sank
  // a third of the sedan's grille under the paint.
  const lampY = f.head.reduce((y, l) => y + l.at.y, 0) / f.head.length;
  const lampH = f.head.reduce((h, l) => h + l.size[1], 0) / f.head.length;
  const inner = Math.min(...f.head.map((l) => Math.abs(l.at.x) - l.size[0] / 2)) - 0.03;
  const gTop = lampY + Math.min(0.05, lampH * 0.3);
  const gBot = Math.max(f.plates.front.y1 + 0.03, lampY - Math.max(0.1, lampH * 0.7));
  if (inner > 0.15 && gTop - gBot > 0.06) {
    const x0 = -inner;
    const x1 = inner;
    kit.patch(band(atFront, x0, x1, gBot, gTop), 0.008, 'dark', true);
    // Satin slats across it and a bar along its top.
    const slats = Math.max(2, Math.floor((gTop - gBot) / 0.045));
    for (let i = 1; i <= slats; i++) {
      const y = gBot + ((gTop - gBot) * i) / (slats + 1);
      kit.patch(band(atFront, x0 + 0.03, x1 - 0.03, y - 0.006, y + 0.006), 0.013, 'metal', false);
    }
    kit.patch(band(atFront, x0, x1, gTop - 0.004, gTop + 0.016), 0.015, 'metal', true);
  }
  const rp = f.plates.rear;
  // A dark valance across the foot of the tail, where its paint runs down square to the end (its corners turn away and
  // left only scraps of it): the lowest height at which a ray along the car meets paint within 30 cm of the end.
  let foot: number | null = null;
  for (let y = low; y < low + 0.45 && foot === null; y += 0.01) {
    const h = atRear(0, y);
    if (PAINTED(h) && h.at.z < -half + 0.3) foot = y;
  }
  const offPlate = (p: THREE.Vector3): boolean => p.x > rp.x0 - 0.03 && p.x < rp.x1 + 0.03 && p.y > rp.y0 - 0.03 && p.y < rp.y1 + 0.03;
  if (foot !== null) kit.patch(band(atRear, -hw * 0.5, hw * 0.5, foot + 0.01, foot + 0.1), 0.008, 'dark', true, 0.85, offPlate);
  // A dark panel joining the tail lamps under a satin bar, so they read as one cluster across the tail (where the
  // panel between them is all paint).
  const tailY = f.tail.reduce((y, l) => y + l.at.y, 0) / f.tail.length;
  const tailH = f.tail.reduce((h, l) => h + l.size[1], 0) / f.tail.length;
  const tIn = Math.min(...f.tail.map((l) => Math.abs(l.at.x) - l.size[0] / 2)) + 0.01;
  const tTop = tailY + tailH * 0.3;
  const tBot = Math.max(tailY - tailH * 0.3, rp.y1 + 0.03);
  // (Clear of the model's own white reverse lamp, whose lens stands only 4 mm proud.)
  const rv = f.reverse;
  // (And clear of the tail lamps' lenses, whose faces stand 4 mm off the model: the panel's 8 mm hid their inner edges.)
  const offReverse = (p: THREE.Vector3): boolean => (f.ownReverse && Math.abs(p.x - rv.at.x) < rv.size[0] / 2 + 0.03 && Math.abs(p.y - rv.at.y) < rv.size[1] / 2 + 0.03) || f.tail.some((l) => onLens(l, p));
  if (f.tail.length > 1 && tIn > 0.15 && tTop - tBot > 0.04) {
    kit.patch(band(atRear, -tIn, tIn, tBot, tTop), 0.008, 'dark', true, 0.95, offReverse);
    kit.patch(band(atRear, -tIn, tIn, tTop - 0.002, tTop + 0.02), 0.013, 'metal', true, 0.95, offReverse);
  }
  // Exhaust tips 4 cm over the foot of the tail (the lowest height where a ray along the car meets its end): on the
  // right (-x), and both sides on the sports and muscle cars.
  for (const side of kind === 'sports' || kind === 'muscle' ? [-1, 1] : [-1]) {
    const x = side * hw * 0.55;
    let h: Hit | null = null;
    for (let y = low; y < low + 0.45; y += 0.01) {
      const at = atRear(x, y);
      if (!PAINTED(at) || at.at.z > -half + 0.3) continue;
      h = atRear(x, y + 0.04);
      break;
    }
    if (!h) continue;
    const y = h.at.y;
    const pipe = new THREE.CylinderGeometry(0.036, 0.036, 0.09, 10, 1, true);
    pipe.rotateX(Math.PI / 2);
    // Its open end 5.5 cm out of the body, and a dark bore 2 cm inside it (the trim's back faces are culled, so an
    // open tube showed the paint through its mouth).
    pipe.translate(x, y, h.at.z - 0.01);
    kit.solid(pipe, 'metal', false);
    const bore = new THREE.CircleGeometry(0.034, 10);
    bore.translate(x, y, h.at.z - 0.035);
    kit.flat(bore, BEHIND, 'dark');
  }
  // Dark sills between the wheel arches.
  const z0 = -AXLE * 2 * half + f.wheelR + 0.14;
  const z1 = AXLE * 2 * half - f.wheelR - 0.14;
  const sides = surfaceCast(tris, (t) => t.p.some((p) => p.y < low + 0.3));
  for (const side of [-1, 1]) {
    const at = (z: number, y: number): Hit | null => sides(new THREE.Vector3(side * (hw + 1), y, z), new THREE.Vector3(-side, 0, 0));
    // (On a 10 by 2.3 cm grid: one 7 cm row cut into the rounded rocker panel of the muscle car and the cruiser.)
    const zs = steps(z0, z1, 0.1);
    kit.patch(steps(0.03, 0.1, 0.025).map((y) => zs.map((z) => at(z, low + y))), 0.004, 'dark', true);
  }
  // A satin handle at the rear edge of each door, on a dark recess.
  const flank = surfaceCast(tris, (t) => t.p.some((p) => Math.abs(p.y - f.beltY) < 0.4));
  const hy = f.beltY - 0.09;
  for (const side of [-1, 1]) {
    for (const zd of f.doors) {
      const z = zd + 0.16;
      const h = flank(new THREE.Vector3(side * (hw + 1), hy, z), new THREE.Vector3(-side, 0, 0));
      if (!PAINTED(h)) continue;
      // Turned so its depth (x) runs along the panel's level normal.
      const turn = Math.atan2(-h.normal.z, h.normal.x);
      for (const [w, t, d, lift, cell] of [[0.24, 0.055, 0.012, 0.004, 'dark'], [0.19, 0.026, 0.02, 0.012, 'metal']] as const) {
        const g = new THREE.BoxGeometry(d, t, w);
        g.rotateY(turn);
        const c = h.at.clone().addScaledVector(h.normal, lift);
        g.translate(c.x, c.y, c.z);
        kit.solid(g, cell, false);
      }
    }
  }
  return kit;
}

/** Width of a shut line laid on the paint, and how far it stands proud (m). */
const SHUT = 0.012;
const SHUT_LIFT = 0.004;

/** First u from `from` towards `to` (in `step`s) at which `ok(u)` fails, less a step (null if it never holds). */
function lastWhile(from: number, to: number, step: number, ok: (u: number) => boolean): number | null {
  let last: number | null = null;
  const n = Math.ceil(Math.abs(to - from) / step);
  for (let i = 0; i <= n; i++) {
    const u = from + Math.sign(to - from) * step * i;
    if (!ok(u)) break;
    last = u;
  }
  return last;
}

/**
 * The near-only second level of an imported body's form, as the chase camera and the pavement see it, laid on its
 * paint by rays like the kit (and following its dents the same way): shut lines round the boot lid and the bonnet,
 * along each door's edges and over the bumpers (wrapping round the corners to the wheel arches); a housing round
 * every lamp; drip rails along the roof's edges, an aerial fin and a seal along the rear window's foot; round dark
 * lips over the model's polygonal wheel arches; mirrors with glass; and wipers on the windscreen.
 */
function modelDetail(kind: VehicleKind, kit: Kit, tris: readonly Tri[], f: KitFrame): void {
  const { half, hw, low } = f;
  const [fb, ft, rt] = f.cabinZ;
  const all = surfaceCast(tris, () => true);
  const down = (x: number, z: number): Hit | null => all(new THREE.Vector3(x, f.roofTopY + 1, z), new THREE.Vector3(0, -1, 0));
  const fromEnd = (end: 1 | -1) => (x: number, y: number): Hit | null => all(new THREE.Vector3(x, y, end * (half + 1)), new THREE.Vector3(0, 0, -end));
  const fromSide = (side: number) => (z: number, y: number): Hit | null => all(new THREE.Vector3(side * (hw + 1), y, z), new THREE.Vector3(-side, 0, 0));
  /** A line from (u0, v) to (u1, v) on the surface `at(u, v)` casts onto, `width` across, in short cells that follow it. */
  // (Everything clear of the model's own white reverse lamp, whose lens stands only 4 mm proud.)
  const rv = f.reverse;
  const keepClear = f.ownReverse ? (p: THREE.Vector3): boolean => p.z < 0 && Math.abs(p.x - rv.at.x) < rv.size[0] / 2 + 0.03 && Math.abs(p.y - rv.at.y) < rv.size[1] / 2 + 0.03 : undefined;
  const line = (at: (u: number, v: number) => Hit | null, u0: number, u1: number, v: number, width = SHUT, lift = SHUT_LIFT, cell: Cell = 'dark', minShare = 0.5, on: (h: Hit | null) => h is Hit = PAINTED): void => {
    const us = steps(u0, u1, 0.04);
    kit.patch([v - width / 2, v + width / 2].map((w) => us.map((u) => at(u, w))), lift, cell, false, minShare, keepClear, on);
  };
  /** The same across: from (u, v0) to (u, v1). */
  const lineAcross = (at: (u: number, v: number) => Hit | null, u: number, v0: number, v1: number, width = SHUT, lift = SHUT_LIFT, on: (h: Hit | null) => h is Hit = PAINTED): void => line((a, b) => at(b, a), v0, v1, u, width, lift, 'dark', 0.5, on);
  const up = (h: Hit | null): boolean => PAINTED(h) && h.normal.y > 0.55;

  // The boot lid: its seams along the deck behind the rear window, down the tail, and across it over the lamps; and
  // the seam across the deck at the window's foot.
  // (The rear window's foot: the side glass's rearmost foot where the rear window runs on from it.)
  const foot = Math.min(f.rearWindow?.z ?? Infinity, f.cabinZ[3]);
  const tailTop = Math.max(...f.tail.map((l) => l.at.y + l.size[1] / 2));
  const c = Math.min(hw * 0.62, Math.abs(f.tail[0]!.at.x) + 0.05);
  // Where the deck turns down into the tail.
  const zEdge = lastWhile(foot - 0.05, -half, 0.02, (z) => up(down(0, z)));
  if (zEdge !== null && foot - zEdge > 0.25) {
    const yEdge = down(0, zEdge)!.at.y;
    const cross = Math.max(tailTop + 0.04, yEdge - 0.12);
    for (const side of [-1, 1]) {
      line((z, x) => down(x, z), foot - 0.06, zEdge, side * c);
      if (yEdge - 0.02 > cross) lineAcross(fromEnd(-1), side * c, cross, yEdge - 0.02);
    }
    line(fromEnd(-1), -c, c, cross);
    line((x, z) => down(x, z), -c, c, foot - 0.06);
  }
  else if (kind !== 'pickup') {
    // A hatchback (no deck behind its rear window): a satin handle over the plate.
    const y = f.plates.rear.y1 + 0.03;
    kit.patch(steps(y - 0.012, y + 0.012, 0.012).map((yy) => steps(-0.13, 0.13, 0.03).map((x) => fromEnd(-1)(x, yy))), 0.008, 'metal', false, 0.8);
  }
  if (kind === 'pickup') {
    // The tailgate: its top edge (the highest paint straight behind its middle), a satin handle under it, and its seams
    // up either side where it meets the bed's walls.
    const top = lastWhile(f.beltY, low, 0.01, (y) => !(PAINTED(fromEnd(-1)(0, y)) && fromEnd(-1)(0, y)!.at.z < -half + 0.15));
    const gate = top === null ? null : top - 0.01;
    if (gate !== null) {
      for (const [w, h, d, lift, cell] of [[0.26, 0.06, 0.012, 0.004, 'dark'], [0.2, 0.026, 0.02, 0.012, 'metal']] as const) {
        const at = fromEnd(-1)(0, gate - 0.08);
        if (!PAINTED(at)) break;
        const g = new THREE.BoxGeometry(w, h, d);
        g.translate(0, at.at.y, at.at.z - lift);
        kit.solid(g, cell, false);
      }
      const foot = Math.min(...f.tail.map((l) => l.at.y - l.size[1] / 2));
      for (const side of [-1, 1]) lineAcross(fromEnd(-1), side * (hw - 0.07), foot, gate - 0.02);
    }
  }
  // A seal along the rear window's foot.
  line((x, z) => down(x, z), -hw * 0.6, hw * 0.6, foot - 0.015, 0.025, 0.005, 'dark', 0.3);
  // The bonnet: its seams along the wings to the nose and across the cowl under the windscreen.
  const headTop = Math.max(...f.head.map((l) => l.at.y + l.size[1] / 2));
  const zNose = lastWhile(fb + 0.1, half, 0.02, (z) => up(down(0, z)));
  if (zNose !== null && zNose - fb > 0.4) {
    const c = hw * 0.66;
    for (const side of [-1, 1]) line((z, x) => down(x, z), fb + 0.12, zNose - 0.02, side * c);
    line((x, z) => down(x, z), -c, c, fb + 0.12);
    line(fromEnd(1), -c, c, Math.max(headTop + 0.03, down(0, zNose)!.at.y - 0.06));
  }
  // The bumpers' top edges across each end, under the lamps, and round the corners along the flanks to the arches.
  const wheelZ = AXLE * 2 * half;
  for (const end of [1, -1] as const) {
    const lamps = end > 0 ? f.head : f.tail;
    const plate = end > 0 ? f.plates.front : f.plates.rear;
    const bottom = Math.min(...lamps.map((l) => l.at.y - l.size[1] / 2));
    const y = Math.max(plate.y1 + 0.03, bottom - 0.035);
    if (y > bottom) continue;
    line(fromEnd(end), -hw * 0.95, hw * 0.95, y);
    for (const side of [-1, 1]) line((z, yy) => fromSide(side)(z, yy), end * (half - 0.02), end * (wheelZ + f.wheelR + 0.12), y);
  }
  // Door shut lines: each door's front and rear edges, from over the sill to the window.
  const edges = [fb - 0.03, ...f.doors];
  // (On the flank only: where a door's edge runs down past a wheel arch, the rays from the side met the arch's inner
  // wall, and the line ran on into the wheel well.)
  const onFlank = (h: Hit | null): h is Hit => PAINTED(h) && Math.abs(h.normal.x) > 0.5;
  for (const side of [-1, 1]) for (const z of edges) lineAcross(fromSide(side), z, low + 0.14, f.beltY - 0.02, SHUT, SHUT_LIFT, onFlank);
  // A bezel round every lamp's lens, following its outline: from the lens's rim (6 mm proud) out over the paint to 4 mm
  // off it, satin round the head lamps, dark round the rest. (A housing patched over the paint round the lamp on the
  // kit's grid ran in steps round a slanted lamp, which with a rectangular lens over it read as a torn white shape.)
  for (const g of f.lamps) {
    const n = g.lamp.normal;
    const round = surfaceCast(tris, (t) => t.part !== 'head' && t.part !== 'tail' && t.p.some((p) => p.distanceTo(g.lamp.at) < Math.max(g.lamp.size[0], g.lamp.size[1]) + 0.3));
    const edges = openEdges(g.tris);
    // Each open vertex's outward direction in the lamp's plane: the mean of its edges' (their right, seen from outside).
    const key = (p: THREE.Vector3): string => `${Math.round(p.x * 1e4)},${Math.round(p.y * 1e4)},${Math.round(p.z * 1e4)}`;
    const outward = new Map<string, THREE.Vector3>();
    for (const [a, b] of edges) {
      const o = new THREE.Vector3().subVectors(b, a).cross(n).normalize();
      for (const p of [a, b]) {
        const k = key(p);
        const v = outward.get(k);
        if (v) v.add(o);
        else outward.set(k, o.clone());
      }
    }
    const rim = (p: THREE.Vector3): THREE.Vector3 => p.clone().addScaledVector(n, LENS_PROUD + 0.003);
    const outer = (p: THREE.Vector3): THREE.Vector3 => {
      const o = outward.get(key(p))!;
      const l = o.length();
      const q = p.clone().addScaledVector(o, l > 1e-6 ? BEZEL / Math.max(0.5, l / 2) / l : 0);
      const h = round(q.clone().addScaledVector(n, 0.3), n.clone().negate());
      return h && h.at.distanceTo(q) < 0.05 ? h.at.addScaledVector(h.normal, 0.004) : q.addScaledVector(n, 0.004);
    };
    for (const [a, b] of edges) kit.quad(rim(a), rim(b), outer(b), outer(a), n, g.cell);
  }
  // Drip rails along the roof's edges, where it turns down to the side glass.
  const zMid = (ft + rt) / 2;
  const edge = lastWhile(0, hw, 0.01, (x) => { const h = down(x, zMid); return PAINTED(h) && h.at.y > f.roofTopY - 0.06; });
  if (edge !== null && edge > 0.3) {
    for (const side of [-1, 1]) line((z, x) => down(x, z), rt + 0.04, ft - 0.04, side * (edge - 0.02), 0.02, 0.006);
  }
  // Round lips over the wheel arches: a dark band of even width on a circle just past the model's polygonal edge, a
  // few millimetres off the flank, with a return along its inner edge towards the car, so the arch the eye follows is
  // the circle's, over the paint and the opening alike.
  for (const zc of [wheelZ, -wheelZ]) {
    for (const side of [-1, 1]) {
      const at = (a: number, r: number): Hit | null => fromSide(side)(zc + Math.cos(a) * r, f.wheelR + Math.sin(a) * r);
      // (Paint on the flank only: a ray past the arch's edge meets the wheel well's inside, deep under the flank.)
      const flank = (h: Hit | null): h is Hit => PAINTED(h) && h.normal.x * side > 0.4 && Math.abs(h.at.x) > hw - 0.15;
      let outer = f.wheelR + 0.06;
      for (let a = Math.PI * 0.2; a <= Math.PI * 0.8 + 1e-6; a += Math.PI / 12) {
        const r = lastWhile(f.wheelR + 0.3, f.wheelR, 0.01, (rr) => flank(at(a, rr)));
        if (r !== null) outer = Math.max(outer, r);
      }
      // (Clear of the tyre as the body comes down onto it in hard braking or cornering: leanRoom.)
      const inner = Math.max(f.wheelR + leanRoomFor(kind, f.wheelR) + 0.01, Math.min(outer, f.wheelR + 0.2) + 0.03 - 0.07);
      outer = Math.max(Math.min(outer, f.wheelR + 0.2) + 0.03, inner + 0.03);
      const out = new THREE.Vector3(side, 0, 0);
      let prev: { o: THREE.Vector3; i: THREE.Vector3; r: THREE.Vector3; d: THREE.Vector3; a: number } | null = null;
      for (const a of steps(-0.04 * Math.PI, 1.04 * Math.PI, Math.PI / 36)) {
        // Off the flank where it stands furthest out across the lip's width (the models flare round their arches).
        let reach = -Infinity;
        for (const r of steps(inner, outer + 0.02, 0.01)) {
          const h = at(a, r);
          // (The flank may be the model's own trim there: the muscle car's rear arches are.)
          if (h && h.part !== 'head' && h.part !== 'tail' && h.normal.x * side > 0.3 && Math.abs(h.at.x) > hw - 0.2) reach = Math.max(reach, Math.abs(h.at.x));
        }
        if (!Number.isFinite(reach)) {
          prev = null;
          continue;
        }
        const x = side * (reach + 0.006);
        const p = (r: number, dx = 0): THREE.Vector3 => new THREE.Vector3(x - side * dx, f.wheelR + Math.sin(a) * r, zc + Math.cos(a) * r);
        // The outer edge turns in to the paint under it (the flank draws in past the widest point the lip stands off),
        // so no gap shows between them: down to 2 mm inside the paint, or 2 cm where nothing is under it.
        const under = at(a, outer);
        const drop = under && flank(under) ? Math.max(0, Math.abs(x) - Math.abs(under.at.x) + 0.002) : 0.02;
        const cur = { o: p(outer), i: p(inner), r: p(inner, 0.035), d: p(outer, drop), a };
        if (prev) {
          kit.quad(prev.o, cur.o, cur.i, prev.i, out, 'dark');
          // The returns: the inner one faces the wheel (in towards the arch's centre), the outer one away from it.
          const mid = (a + prev.a) / 2;
          const towards = new THREE.Vector3(0, -Math.sin(mid), -Math.cos(mid));
          kit.quad(prev.i, cur.i, cur.r, prev.r, towards, 'dark');
          kit.quad(prev.o, cur.o, cur.d, prev.d, towards.clone().negate(), 'dark');
        }
        prev = cur;
      }
    }
  }
  // The mirror glass on the back of each painted mirror (placeMirrors), where the chase camera sees it, in a dark rim.
  for (const m of f.mirrors) {
    const size = m.box.getSize(new THREE.Vector3());
    const c = m.box.getCenter(new THREE.Vector3());
    const rim = new THREE.PlaneGeometry(size.x * 0.9, size.y * 0.84);
    rim.translate(c.x, c.y, m.box.min.z - 0.002);
    kit.flat(rim, BEHIND, 'dark');
    const glass = new THREE.PlaneGeometry(size.x * 0.8, size.y * 0.7);
    glass.translate(c.x, c.y, m.box.min.z - 0.004);
    kit.flat(glass, BEHIND, 'mirror');
  }
  // A low aerial fin at the back of the roof (3.5 cm: the roof stands at the sim's height, and VAL-CAR-002 allows 3 %).
  const fin = down(0, rt + 0.14);
  if (PAINTED(fin) && fin.at.y > f.roofTopY - 0.08) {
    const g = new THREE.BoxGeometry(0.05, 0.035, 0.14, 1, 1, 1);
    const p = g.getAttribute('position');
    // Swept back: its top drawn in and back over its foot.
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) * 0.4, p.getY(i), p.getZ(i) * 0.35 - 0.035);
    g.translate(fin.at.x, fin.at.y + 0.0175, fin.at.z);
    kit.solid(g, 'dark', false);
  }
  // Wipers resting along the windscreen's foot.
  const glass = surfaceCast(tris, (t) => t.p.some((p) => p.z > fb - 0.4), true);
  const onGlass = (x: number, z: number): Hit | null => glass(new THREE.Vector3(x, f.roofTopY + 1, z), new THREE.Vector3(0, -1, 0));
  const isGlass = (h: Hit | null): h is Hit => h !== null;
  for (const [x0, x1] of [[-hw * 0.62, -0.06], [0.04, hw * 0.55]] as const) {
    const xs = steps(x0, x1, 0.05);
    kit.patch([fb - 0.075, fb - 0.06].map((z) => xs.map((x) => onGlass(x, z))), 0.012, 'dark', false, 0.5, undefined, isGlass);
  }
}

/**
 * Where the doors end (z of each door's rear edge): the side glass is split by the B pillar (its widest break) behind
 * the front door; a four-door's rear door ends at its window's foot. With no break found, the one door ends there.
 */
function doorEdges(glass: readonly THREE.Vector3[], cabinHalf: number, yLo: number, fb: number, rb: number, doors: 2 | 4): number[] {
  const zs = glass.filter((p) => Math.abs(p.x) > cabinHalf - 0.2 && p.y > yLo + 0.04 && p.y < yLo + 0.3 && p.z < fb - 0.1 && p.z > rb + 0.1).map((p) => p.z);
  zs.sort((a, b) => a - b);
  let gap = 0;
  let at = 0;
  for (let i = 1; i < zs.length; i++) {
    if (zs[i]! - zs[i - 1]! > gap) {
      gap = zs[i]! - zs[i - 1]!;
      at = zs[i - 1]!;
    }
  }
  if (gap <= 0.05) return [rb];
  return doors === 4 ? [at + gap / 2, rb] : [at + gap / 2];
}

/**
 * The model's own trim with the kit's fittings merged into it (one draw). With `follow`, the kit's vertices follow the
 * dents of the body under them (FollowSurface), the trim's the dents themselves.
 */
function withKit(trim: THREE.BufferGeometry, kit: THREE.BufferGeometry, follow?: FollowSurface): THREE.BufferGeometry {
  if (kit.getAttribute('position').count === 0) return trim;
  const g = mergeGeometries([trim, kit])!;
  if (follow) {
    const n = g.getAttribute('position').count;
    const start = n - kit.getAttribute('position').count;
    const all: FollowSurface = { points: follow.points, index: new Uint32Array(n * 3), weights: new Float32Array(n * 3) };
    all.index.set(follow.index, start * 3);
    all.weights.set(follow.weights, start * 3);
    g.userData.follow = all;
  }
  trim.dispose();
  kit.dispose();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/**
 * Anchors every vertex of `kit` to the painted triangle of the refined body nearest it (its corners and the vertex's
 * barycentric weights in it), so the fitting bends with that triangle in a dent. The kit was laid on the body as it
 * was before smoothing (`flat`): each vertex is found there and carried with its triangle onto the smoothed body
 * (`positions`), so it stands as far off it as it was laid.
 */
function anchorKit(kit: THREE.BufferGeometry, positions: readonly THREE.Vector3[], flat: readonly THREE.Vector3[], tris: ReadonlyArray<readonly [number, number, number]>, parts: readonly Part[]): FollowSurface {
  // (Cells of 12 cm, searched a ring at a time out to three: the kit lies a few millimetres off the paint, and in 25 cm
  // cells every look took in hundreds of triangles.)
  const CELL = 0.12;
  const key = (i: number, j: number, k: number): number => ((i + 512) * 1024 + (j + 512)) * 1024 + (k + 512);
  const cells = new Map<number, number[]>();
  // Each triangle's bounds: a triangle whose box is further than the nearest found so far is skipped untested.
  const boxes: THREE.Box3[] = [];
  tris.forEach((t, i) => {
    if (parts[i] !== 'paint' && parts[i] !== 'livery') return;
    const b = new THREE.Box3().setFromPoints(t.map((k) => flat[k]!));
    boxes[i] = b;
    for (let x = Math.floor(b.min.x / CELL); x <= Math.floor(b.max.x / CELL); x++) {
      for (let y = Math.floor(b.min.y / CELL); y <= Math.floor(b.max.y / CELL); y++) {
        for (let z = Math.floor(b.min.z / CELL); z <= Math.floor(b.max.z / CELL); z++) {
          const k = key(x, y, z);
          const list = cells.get(k);
          if (list) list.push(i);
          else cells.set(k, [i]);
        }
      }
    }
  });
  const p = kit.getAttribute('position');
  const index = new Uint32Array(p.count * 3);
  const weights = new Float32Array(p.count * 3);
  // The body's vertices the kit is anchored to, each listed once.
  const slot = new Map<number, number>();
  const points: number[] = [];
  const pointOf = (k: number): number => {
    let i = slot.get(k);
    if (i === undefined) {
      i = points.length / 3;
      slot.set(k, i);
      const q = positions[k]!;
      points.push(q.x, q.y, q.z);
    }
    return i;
  };
  const v = new THREE.Vector3();
  const tri = new THREE.Triangle();
  const at = new THREE.Vector3();
  const bary = new THREE.Vector3();
  // (The kit's corners repeat from triangle to triangle: each place is looked up once.)
  const done = new Map<string, number>();
  const shift = new Float32Array(p.count * 3);
  const moved = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const vk = `${Math.round(v.x * 1e5)},${Math.round(v.y * 1e5)},${Math.round(v.z * 1e5)}`;
    const same = done.get(vk);
    if (same !== undefined) {
      index.copyWithin(i * 3, same * 3, same * 3 + 3);
      weights.copyWithin(i * 3, same * 3, same * 3 + 3);
      shift.copyWithin(i * 3, same * 3, same * 3 + 3);
      continue;
    }
    done.set(vk, i);
    const cx = Math.floor(v.x / CELL);
    const cy = Math.floor(v.y / CELL);
    const cz = Math.floor(v.z / CELL);
    let best = Infinity;
    let pick = -1;
    for (let reach = 1; reach <= 3 && pick < 0; reach++) {
      for (let x = cx - reach; x <= cx + reach; x++) {
        for (let y = cy - reach; y <= cy + reach; y++) {
          for (let z = cz - reach; z <= cz + reach; z++) {
            for (const t of cells.get(key(x, y, z)) ?? []) {
              if (boxes[t]!.distanceToPoint(v) ** 2 >= best) continue;
              const [a, b, c] = tris[t]!;
              tri.set(flat[a]!, flat[b]!, flat[c]!);
              tri.closestPointToPoint(v, at);
              const d = at.distanceToSquared(v);
              if (d < best) {
                best = d;
                pick = t;
              }
            }
          }
        }
      }
    }
    // (A piece out of reach of any paint keeps to the dents themselves.)
    if (pick < 0) continue;
    const [a, b, c] = tris[pick]!;
    tri.set(flat[a]!, flat[b]!, flat[c]!);
    tri.closestPointToPoint(v, at);
    tri.getBarycoord(at, bary);
    index.set([pointOf(a), pointOf(b), pointOf(c)], i * 3);
    weights.set([bary.x, bary.y, bary.z], i * 3);
    moved.set(0, 0, 0);
    [a, b, c].forEach((k, j) => moved.addScaledVector(positions[k]!, bary.getComponent(j)).addScaledVector(flat[k]!, -bary.getComponent(j)));
    shift.set([moved.x, moved.y, moved.z], i * 3);
  }
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + shift[i * 3]!, p.getY(i) + shift[i * 3 + 1]!, p.getZ(i) + shift[i * 3 + 2]!);
  return { points: Float32Array.from(points), index, weights };
}

function buildModel(kind: VehicleKind, spec: ModelSpec, scene: THREE.Object3D, sockets: Readonly<Record<string, readonly [number, number, number]>>, wheelRadius: number, wheelNodes: Readonly<Record<string, string>>, key: string): CarModel {
  const s = VEHICLE_SPECS[kind];
  const tris = collect(spec, scene, wheelNodes);
  if (spec.close) closeDrops(tris, spec.close);
  if (!tris.some((t) => t.part === 'glass') || !tris.some((t) => t.part === 'paint')) throw new Error(`${spec.id}: no glass or paint`);
  // The body's extent (everything kept), the ground at the model's own contact (y = 0).
  const box = new THREE.Box3();
  for (const t of tris) for (const p of t.p) box.expandByPoint(p);
  const sx = s.width / (box.max.x - box.min.x);
  const sy = s.height / box.max.y;
  const sz = s.length / (box.max.z - box.min.z);
  const cz = (box.max.z + box.min.z) / 2;
  const cx = (box.max.x + box.min.x) / 2;
  const half = s.length / 2;
  const front = sockets.wheelFL ?? sockets.wheelFR;
  const rear = sockets.wheelRL ?? sockets.wheelRR;
  const zf = front ? (front[2] - cz) * sz : AXLE * s.length;
  const zr = rear ? (rear[2] - cz) * sz : -AXLE * s.length;
  const warp = lengthWarp(half, zr, zf, AXLE * s.length);
  const fit = (v: THREE.Vector3): THREE.Vector3 => v.set((v.x - cx) * sx, v.y * sy, warp((v.z - cz) * sz));
  for (const t of tris) for (const p of t.p) fit(p);
  // Lamps from the fitted lamp parts.
  const head = lampsOf(tris, 'head', true);
  const tail = lampsOf(tris, 'tail', false);
  if (head.length === 0 || tail.length === 0) throw new Error(`${spec.id}: no lamps`);
  // The reverse lamp: the model's white rear lamp (on the left) where it has one, else under the tail lamps' middle, on
  // the tail's surface there (at the lamps' depth it sat 16 cm inside the sedan's tail, which bows out between them).
  const white = lampsOf(tris, 'head', false);
  const tailMid = tail.reduce((v, l) => v.add(l.at), new THREE.Vector3()).multiplyScalar(1 / tail.length);
  const tailOut = endCast(tris, half, -1)(0, tailMid.y - 0.09);
  // (Standing 10 mm off it, so its lens is prouder than the kit's tail panel and bar round it.)
  const reverse: ModelLamp = white[0] ?? { at: new THREE.Vector3(0, tailMid.y - 0.09, tailOut === null ? tailMid.z : -tailOut - 0.01), size: [0.16, 0.06], normal: new THREE.Vector3(0, 0, -1), across: new THREE.Vector3(-1, 0, 0) };
  // Draw parts (lamps are the view's lenses), refined for dents; and the unrefined ones for the far versions.
  // Number plates on both ends, as the procedural bodies carry.
  let low = Infinity;
  for (const t of tris) if (t.part !== 'glass') for (const p of t.p) low = Math.min(low, p.y);
  const plateTris: Tri[] = [];
  const frames: Partial<PlateFrames> = {};
  for (const end of [1, -1] as const) {
    const lamps = end > 0 ? head : tail;
    const lampY = lamps.reduce((y, l) => y + l.at.y, 0) / lamps.length;
    const yPref = end > 0 ? Math.max(low + 0.16, lampY - 0.22) : Math.max(low + 0.2, lampY - 0.25);
    const cast = endCast(tris, half, end);
    const panel = platePanel(tris, s.length, end);
    const onPanel = panel && clearPlate(cast, panel.place);
    const key = end > 0 ? 'front' : 'rear';
    if (!onPanel && panel) {
      const w = panel.box.max.x - panel.box.min.x;
      const h = panel.box.max.y - panel.box.min.y;
      if (w / h > 2.2 && w / h < 3.4) {
        // A plate-shaped panel set into the body, too tight for a plate laid on it: the panel wears the plate.
        for (const t of panel.tris) t.part = 'plate';
        frames[key] = { x0: panel.box.min.x, x1: panel.box.max.x, y0: panel.box.min.y, y1: panel.box.max.y };
        continue;
      }
    }
    const place = onPanel ?? platePlace(cast, yPref, low + 0.09, lampY + 0.02, end < 0 && !white[0] ? reverse : null);
    if (!place) continue;
    const plate = plateQuad(end, place);
    plateTris.push(...plate.tris);
    frames[key] = plate.frame;
  }
  const fill = { x0: -PLATE_W / 2, x1: PLATE_W / 2, y0: 0, y1: PLATE_H };
  const plates: PlateFrames = { front: frames.front ?? fill, rear: frames.rear ?? fill };
  // Windows: their side outline and the beltline and roof they sit between.
  const glassPts: THREE.Vector3[] = [];
  for (const t of tris) if (t.part === 'glass') glassPts.push(...t.p);
  let yLo = Infinity;
  let yHi = -Infinity;
  for (const p of glassPts) {
    yLo = Math.min(yLo, p.y);
    yHi = Math.max(yHi, p.y);
  }
  const band = (yHi - yLo) * 0.18;
  let fb = -Infinity;
  let ft = -Infinity;
  let rt = Infinity;
  let rb = Infinity;
  let cabinHalf = 0;
  for (const p of glassPts) {
    if (p.y < yLo + band) {
      fb = Math.max(fb, p.z);
      rb = Math.min(rb, p.z);
      cabinHalf = Math.max(cabinHalf, Math.abs(p.x));
    }
    if (p.y > yHi - band) {
      ft = Math.max(ft, p.z);
      rt = Math.min(rt, p.z);
    }
  }
  // The rear window: glass behind the side windows' rear edge.
  let rwZ = Infinity;
  let rwY = Infinity;
  for (const p of glassPts) {
    if (p.z > rb - 0.1) continue;
    rwZ = Math.min(rwZ, p.z);
    rwY = Math.min(rwY, p.y);
  }
  // Mirrors of the view's own at the foot of the windscreen's pillars, in the paint; the model's own blocks go.
  const mirrors = placeMirrors(tris, s.width / 2, glassPts, cabinHalf, yLo, band, fb);
  const kept = [...tris.filter((t) => t.part !== 'head' && t.part !== 'tail' && t.part !== 'drop'), ...plateTris];
  const coarse = weld(kept);
  const coarseNormals = cornerNormals(coarse.positions, coarse.tris, coarse.parts);
  const fine = refine(coarse.positions.map((v) => v.clone()), coarse.tris, coarse.parts, coarseNormals, MAX_EDGE, SMOOTHED.has(kind));
  const fineNormals = fine.normals;
  const make = (w: typeof coarse, parts: Part[], kindOf: 'paint' | 'trim' | 'glass'): THREE.BufferGeometry => geometryOf(w.positions, w.tris, w.parts, parts, kindOf, w === fine ? fineNormals : coarseNormals, plates);
  const hasLivery = kept.some((t) => t.part === 'livery');
  // The roof's top over the cabin (where roof gear stands) and the body's lowest point.
  let roofTopY = yHi;
  let bottom = Infinity;
  for (const t of kept) {
    for (const p of t.p) {
      if (t.part !== 'glass') bottom = Math.min(bottom, p.y);
      if (Math.abs(p.x) < 0.3 && p.z > rt && p.z < ft && t.part !== 'glass') roofTopY = Math.max(roofTopY, p.y);
    }
  }
  const wheelX = (front ? Math.abs(front[0] - cx) : s.width / 2 - 0.15) * sx;
  const lamps = lampFaces(tris, head, tail, white);
  const frame: KitFrame = { head, tail, reverse, ownReverse: white.length > 0, plates, low, half, hw: s.width / 2, wheelR: wheelRadius * sy, beltY: yLo, doors: doorEdges(glassPts, cabinHalf, yLo, fb, rb, spec.doors), cabinZ: [fb, ft, rt, rb], roofTopY, rearWindow: Number.isFinite(rwZ) ? { z: rwZ, y: rwY } : null, mirrors, lamps };
  const kit = modelKit(kind, tris, frame);
  modelDetail(kind, kit, tris, frame);
  const nearKit = kit.build(false);
  const trimKit = withKit(make(fine, ['dark', 'metal', 'plate'], 'trim'), nearKit, anchorKit(nearKit, fine.positions, fine.flat, fine.tris, fine.parts));
  return {
    kind,
    id: spec.id,
    key,
    scale: [sx, sy, sz],
    paint: withMirrors(make(fine, ['paint'], 'paint'), mirrors),
    livery: hasLivery ? make(fine, ['livery'], 'paint') : null,
    trim: trimKit,
    lens: lensGeometry(lamps),
    ownReverse: white.length > 0,
    glass: make(fine, ['glass'], 'glass'),
    // Everything from under the beltline up, along the whole car: through the windows a look reaches the bonnet's and
    // the boot lid's insides too.
    liner: linerOf(fine.positions, fine.tris, fine.parts, fineNormals, -Infinity, Infinity, yLo - 0.12, roofTopY + 0.05),
    // (With the cabin's lining, so the far version's windows are as dark a band as the near one's.)
    farPaint: mergeGeometries([withMirrors(make(coarse, ['paint'], 'paint'), mirrors), linerOf(coarse.positions, coarse.tris, coarse.parts, coarseNormals, -Infinity, Infinity, yLo - 0.12, roofTopY + 0.05)])!,
    farTrim: withKit(make(coarse, ['dark', 'metal', 'plate'], 'trim'), kit.build(true)),
    farGlass: make(coarse, ['glass'], 'glass'),
    head,
    tail,
    reverse,
    wheelR: wheelRadius * sy,
    wheelX,
    cabin: [[fb, yLo], [ft, yHi], [rt, yHi], [rb, yLo]],
    cabinHalf,
    beltY: yLo,
    roofY: yHi - 0.015,
    roofTopY,
    bottom: Number.isFinite(bottom) ? bottom : 0.2,
    rearWindow: Number.isFinite(rwZ) ? { z: rwZ, y: rwY } : null,
  };
}
