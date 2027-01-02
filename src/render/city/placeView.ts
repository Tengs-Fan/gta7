// The rooms of the shops one can walk into (world/shops.ts). From afar such a shop is its front with the rendered interior in
// the glass, one draw; within NEAR m its room is drawn instead, built and lit beforehand (scripts/assets/places) in one mesh
// that lights itself: its lamps' light and the day's from the window come from a light map and the goods' corners, its gloss from
// a small cube map of the room taken when it is first drawn. Glass that is really see-through and a door that swings go with it.
// The rooms' files arrive in the background once one is within FETCH m.

import * as THREE from 'three';
import { pickupIconColor } from '../../sim/pickups';
import { toWorld } from '../../world/frame';
import type { Place, RoomKind } from '../../world/shops';
import { createGltfLoader, parseGlb } from '../assets/gltf';
import type { CanyonFrame } from '../canyonLight';
import { pickupRingMaterial } from '../pickupRing';
import { patchBuildingFog, type BuildingUniforms } from './facadeShader';
import type { NightUniforms } from './shared';
import { ROOM_MIRROR_GLSL, shopGlassMaterial, type PlaceFront, type RoomMirror } from './shopKit';

const URLS = import.meta.glob('../../assets/places/*', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const url = (file: string): string => URLS[`../../assets/places/${file}`]!;

/** Within this (m) of its door the room itself is drawn, and a little further once it is. */
export const NEAR = 48;
const FETCH = 140;
/** How far (m) the door's leaf is drawn, and from how near someone opens it. */
const LEAF_REACH = 110;
const DOOR_REACH = 1.55;
const LAYERS = 13;
/** The room's floor over the paving under it (m). */
const FLOOR_LIFT = 0.015;
const LAYER_PX = 512;
/** People whose feet darken the floor. */
const FEET = 8;
/** What the lamps' light in the bake stands for (rooms.py LAMP, DAY). */
const LAMP_TOP = 2;
const DAY_TOP = 0.5;
/** The lamps against the scene's own light, by day and by night. */
const LAMPS_DAY = 0.5;
const LAMPS_NIGHT = 0.8;
const LAMP_COLOR = new THREE.Color(1, 0.94, 0.84);
/** By day, beside the daylight at the window, the same lamps look white: the day's grade is the warmer one. */
const LAMP_COLOR_DAY = new THREE.Color(0.96, 1, 1.04);

/** Police cars whose lights fall into the bank through its front, from how near its doors (m), and how strongly by day and by night. */
const BEACONS = 3;
const BEACON_REACH = 26;
const BEACON_DAY = 1.15;
const BEACON_NIGHT = 1.5;
/** How fast (1/s) a colour comes and goes on the walls: softer than the lamps themselves flash. */
const BEACON_FADE = 14;
const BEACON_RED = new THREE.Color(1, 0.05, 0.03);
const BEACON_BLUE = new THREE.Color(0.06, 0.2, 1);

/** A light bar in the street: where it is, and which of its colours is lit. */
export interface Beacon {
  x: number;
  y: number;
  z: number;
  red: boolean;
}

/** What of a shop's state its room shows. */
export interface RoomState {
  shut: boolean;
  /** The bag on the counter: how full, 0 when there is none. */
  bag: number;
  /** The bank's: how far its gate and its vault stand open (0 to 1), the loads of money left in the vault, whether the police have taped its doors, and whether its back door is unlocked. */
  bank?: { gate: number; vault: number; loads: number; tape: boolean; back: boolean };
  /** The flat's: which of the story's keepsakes stand in it, a bit each (sim/home.ts). */
  keepsakes?: number;
}

const VERT = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
attribute vec2 uv1;
attribute vec4 color;
attribute vec4 _light;
attribute vec4 _mat;
varying vec2 vUv;
varying vec2 vMap;
varying vec4 vTint;
varying vec4 vCorner;
varying vec3 vWorld;
varying vec3 vN;
flat varying vec3 vMat;
void main() {
  #include <begin_vertex>
  vUv = uv / (_mat.x > 31.5 ? 16384.0 : 1024.0);
  vMap = uv1;
  vTint = vec4(color.rgb * color.rgb, color.a);
  vCorner = _light * _light;
  vMat = _mat.xyz / vec3(1.0, 255.0, 1.0);
  vec4 world = modelMatrix * vec4(transformed, 1.0);
  vWorld = world.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  #include <project_vertex>
  #include <fog_vertex>
}`;

// (A function: buildings.ts, shopKit.ts and this import one another, and ROOM_MIRROR_GLSL may come after this.)
const frag = (): string => /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform sampler2D uGoods;
uniform sampler2D uLight;
uniform highp sampler2DArray uSurfaces;
uniform vec3 uDay;
uniform float uGlow;
uniform float uMirror;
uniform vec3 uFeet[${FEET}];
varying vec2 vUv;
varying vec2 vMap;
varying vec4 vTint;
varying vec4 vCorner;
varying vec3 vWorld;
varying vec3 vN;
flat varying vec3 vMat;
${ROOM_MIRROR_GLSL}
#ifdef BEACONS
uniform vec4 uBeacon[BEACONS];
uniform vec3 uBeaconColor[BEACONS];
// The front in the room's plan: where its corner is, and the way along it.
uniform vec4 uFront;
uniform vec2 uBays[BAYS];
uniform vec2 uBayTop;
// The light of the police's cars in the street through the front's windows and doors, a patch of it from each.
vec3 beacons(vec3 n) {
  vec3 sum = vec3(0.0);
  float dp = dot(vWorld.xz - uFront.xy, vec2(uFront.w, -uFront.z));
  float xp = dot(vWorld.xz - uFront.xy, uFront.zw);
  for (int i = 0; i < BEACONS; i++) {
    if (uBeacon[i].w <= 0.0) continue;
    vec3 to = uBeacon[i].xyz - vWorld;
    float r = length(to);
    float dl = dot(uBeacon[i].xz - uFront.xy, vec2(uFront.w, -uFront.z));
    float k = dp / max(dp - dl, 0.01);
    float x = mix(xp, dot(uBeacon[i].xz - uFront.xy, uFront.zw), k);
    float y = mix(vWorld.y, uBeacon[i].y, k);
    float soft = 0.05 + 0.03 * dp;
    float open = 0.0;
    for (int b = 0; b < BAYS; b++) open += smoothstep(uBays[b].x - soft, uBays[b].x + soft, x) * (1.0 - smoothstep(uBays[b].y - soft, uBays[b].y + soft, x));
    open *= smoothstep(uBayTop.x - soft, uBayTop.x + soft, y) * (1.0 - smoothstep(uBayTop.y - soft, uBayTop.y + soft, y)) * step(0.0, dp);
    float face = clamp(dot(to, n) / r * 0.85 + 0.15, 0.0, 1.0);
    // (And a little of it everywhere, off all it falls on.)
    sum += uBeaconColor[i] * uBeacon[i].w * (open * face / (1.0 + r * r / 140.0) + 0.0025 * step(0.0, dp));
  }
  return sum;
}
#endif
void main() {
  bool goods = vMat.x > 31.5;
  vec3 a = goods ? texture2D(uGoods, vUv).rgb : texture(uSurfaces, vec3(vUv, vMat.x)).rgb;
  a *= vTint.rgb;
  vec3 lamps;
  float day;
  if (vMat.z > 0.5) {
    vec3 l = texture2D(uLight, vec2(vMap.x, 0.5 + 0.5 * vMap.y)).rgb;
    float d = dot(texture2D(uLight, vec2(vMap.x, 0.5 * vMap.y)).rgb, vec3(0.3333));
    lamps = l * l;
    day = d * d;
  } else {
    lamps = vCorner.rgb;
    day = vCorner.a;
  }
  vec3 light = lamps * ${LAMP_TOP.toFixed(1)} * uRoomLamps + day * ${DAY_TOP.toFixed(1)} * uDay;
  vec3 n = normalize(vN);
  // Under whoever stands on the floor.
  if (n.y > 0.9 && vWorld.y < uRoomMin.y + 0.05) {
    for (int i = 0; i < ${FEET}; i++) light *= 1.0 - uFeet[i].z * exp(-dot(vWorld.xz - uFeet[i].xy, vWorld.xz - uFeet[i].xy) * 9.0);
  }
  #ifdef BEACONS
  light += beacons(n);
  #endif
  vec3 c = a * light + a * vTint.a * uGlow * uRoomLamps;
  if (uMirror > 0.5 && vMat.y > 0.02) {
    vec3 v = normalize(vWorld - cameraPosition);
    float facing = clamp(-dot(v, n), 0.0, 1.0);
    float f = (0.035 + 0.6 * pow(1.0 - facing, 5.0)) * smoothstep(0.0, 0.5, vMat.y);
    // Worn: the shine comes and goes with the grime.
    float worn = goods ? 1.0 : 0.65 + 0.7 * dot(a, vec3(0.4));
    c += roomMirror(vWorld, reflect(v, n), (1.0 - vMat.y) * 5.0) * f * worn;
  }
  // The looking glass: the room's own picture and nothing of its own.
  if (uMirror > 0.5 && vMat.y > 0.995) c = roomMirror(vWorld, reflect(normalize(vWorld - cameraPosition), n), 0.0) * 0.85;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

interface Sheets {
  goods: THREE.Texture;
  surfaces: THREE.DataArrayTexture;
}

interface Kind extends Sheets {
  room: THREE.BufferGeometry;
  /** Panes within the room (its fridges' doors), if it has any. */
  glass: THREE.BufferGeometry | null;
  /** What moves in the bank: its gate, its vault's door and one load of the vault's money. */
  parts: { gate: THREE.BufferGeometry; vault: THREE.BufferGeometry; load: THREE.BufferGeometry } | null;
  /** What the story brings into the flat, one by one. */
  keepsakes: THREE.BufferGeometry[];
  light: THREE.Texture;
}

interface Uniforms extends RoomMirror {
  [k: string]: { value: unknown };
  uLight: { value: THREE.Texture | null };
  uMirror: { value: number };
  uDay: { value: THREE.Vector3 };
  uFeet: { value: THREE.Vector3[] };
  uBeacon: { value: THREE.Vector4[] };
  uBeaconColor: { value: THREE.Color[] };
}

interface Door {
  leaf: THREE.Mesh;
  glass: THREE.Mesh | null;
  turn: number;
  way: number;
  open: number;
}

interface View {
  front: PlaceFront;
  place: Place<RoomKind>;
  /** Where its cube map is taken from. */
  eye: THREE.Vector3;
  far: THREE.Mesh;
  doors: Door[];
  glassMat: THREE.Material;
  moving: { gate: THREE.Mesh; vault: THREE.Mesh; loads: THREE.Mesh; load: number } | null;
  /** The flat's keepsakes: every one's triangles after one another, how many each has, and which are drawn. */
  kept: { mesh: THREE.Mesh; all: ArrayLike<number>; counts: number[]; shown: number } | null;
  /** The police's tape before the bank's doors. */
  tape: THREE.Mesh | null;
  room: THREE.Mesh | null;
  glass: THREE.Mesh | null;
  bag: THREE.Group | null;
  u: Uniforms;
  /** The way the light goes up or down when the shop shuts or opens. */
  lit: number;
}

const loadTexture = (file: string, colour: boolean): Promise<THREE.Texture> => new THREE.TextureLoader().loadAsync(url(file)).then((t) => {
  t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4;
  return t;
});

/** The surfaces' strip as an array texture: each repeats without its neighbours showing. */
async function loadSurfaces(): Promise<THREE.DataArrayTexture> {
  const img = await new THREE.ImageLoader().loadAsync(url('surfaces.webp'));
  const c = document.createElement('canvas');
  c.width = LAYER_PX;
  c.height = LAYER_PX * LAYERS;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const t = new THREE.DataArrayTexture(new Uint8Array(g.getImageData(0, 0, c.width, c.height).data.buffer), LAYER_PX, LAYER_PX, LAYERS);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** A cloth bag with its mouth open, for the till's money: folds round it, sagging to one side, dark in the folds and at its foot. */
function sack(): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry([[0.001, 0], [0.1, 0.004], [0.142, 0.03], [0.152, 0.07], [0.148, 0.12], [0.128, 0.165], [0.098, 0.2], [0.078, 0.222], [0.082, 0.245], [0.108, 0.27], [0.122, 0.295]].map(([r, h]) => new THREE.Vector2(r, h)), 48);
  const p = g.getAttribute('position');
  const shade = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const a = Math.atan2(z, x);
    // Gathered at the neck, slack below it.
    const gather = Math.min(1, y / 0.22);
    const fold = 0.65 * Math.sin(a * 9 + y * 6) + 0.35 * Math.sin(a * 14 - y * 11 + 1);
    const k = 1 + (0.012 + 0.075 * gather * gather) * fold + 0.05 * Math.sin(a * 3 + 1);
    p.setXYZ(i, x * k * 1.22 + y * 0.12, y, z * k);
    const neck = Math.exp(-(((y - 0.222) / 0.018) ** 2));
    const c = (0.72 + 0.28 * fold * gather) * (0.45 + 0.55 * Math.min(1, y / 0.07)) * (1 - 0.5 * neck);
    shade.fill(Math.min(1, c), i * 3, i * 3 + 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(shade, 3));
  g.computeVertexNormals();
  return g;
}

/** A banknote's face: a border, an oval, two corners' figures. */
function noteTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 144;
  const g = c.getContext('2d')!;
  g.fillStyle = '#b9cfae';
  g.fillRect(0, 0, 64, 144);
  g.strokeStyle = '#3f6b4a';
  g.lineWidth = 5;
  g.strokeRect(7, 7, 50, 130);
  g.fillStyle = '#5f8a66';
  g.beginPath();
  g.ellipse(32, 72, 15, 23, 0, 0, Math.PI * 2);
  g.fill();
  g.fillRect(13, 13, 11, 15);
  g.fillRect(40, 116, 11, 15);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Yellow tape across the bank's doorway, three strips of it, tied where it best held. */
function tape(p: Place<RoomKind>): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 32;
  const g = c.getContext('2d')!;
  g.fillStyle = '#e8b90c';
  g.fillRect(0, 0, 512, 32);
  g.fillStyle = '#111';
  g.font = 'bold 23px Arial, Helvetica, sans-serif';
  g.textBaseline = 'middle';
  g.fillText('POLICE LINE   DO NOT CROSS', 14, 17);
  g.fillRect(420, 0, 6, 32);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.anisotropy = 4;
  const { door } = p.plan;
  const out = -0.12;
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  // From one column to the other, slack in the middle; the outer ones cross.
  for (const [y0, y1, sag] of [[0.75, 1.5, 0.06], [1.12, 1.06, 0.1], [1.55, 0.7, 0.05]] as const) {
    const base = pos.length / 3;
    const n = 10;
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      const at = p.at(door.x - door.half - 0.3 + k * (2 * door.half + 0.6), out);
      const y = p.floor + y0 + (y1 - y0) * k - sag * 4 * k * (1 - k);
      pos.push(at.x, y - 0.035, at.z, at.x, y + 0.035, at.z);
      uv.push(k * 2.4, 0, k * 2.4, 1);
      if (i < n) index.push(base + 2 * i, base + 2 * i + 2, base + 2 * i + 1, base + 2 * i + 1, base + 2 * i + 2, base + 2 * i + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, roughness: 0.55, side: THREE.DoubleSide }));
  m.name = 'bank-tape';
  return m;
}

/** The till's money for a robber to take: notes sticking out of a canvas bag, on the ring every pickup of money has. */
function tillBag(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'till-bag';
  g.add(new THREE.Mesh(sack(), new THREE.MeshStandardMaterial({ color: 0xbfa878, roughness: 0.95, side: THREE.DoubleSide, vertexColors: true })));
  const notes = new THREE.MeshStandardMaterial({ map: noteTexture(), roughness: 0.8 });
  const wad = new THREE.BoxGeometry(0.066, 0.15, 0.012);
  for (const [x, y, z, ry, rx, rz] of [[-0.05, 0.3, 0.03, 0.4, 0.2, 0.42], [0.07, 0.315, -0.02, -0.5, -0.1, -0.3], [0.02, 0.33, 0.045, 0.1, 0.25, 0.08], [0.09, 0.29, 0.05, 0.9, 0.3, -0.5], [0, 0.32, -0.05, 2.6, 0.2, 0.2], [-0.04, 0.29, -0.03, 1.7, -0.2, 0.35]] as const) {
    const m = new THREE.Mesh(wad, notes);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz, 'YXZ');
    g.add(m);
  }
  // (Laid over a white counter as well as a dark one, where added light would not show.)
  const mat = pickupRingMaterial(pickupIconColor('money'));
  mat.blending = THREE.NormalBlending;
  g.add(new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6).rotateX(-Math.PI / 2).translate(0.01, 0.01, 0), mat));
  g.scale.setScalar(1.25);
  return g;
}

/** A room's geometry with the triangles of its floor, and of what lies flat on it, in a group of their own before all the others. */
function floorFirst(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const [pos, from] = [geo.getAttribute('position'), geo.index!.array];
  const [floor, rest]: [number[], number[]] = [[], []];
  for (let i = 0; i < from.length; i += 3) {
    const tri = [from[i]!, from[i + 1]!, from[i + 2]!];
    // (In millimetres.)
    (tri.every((k) => pos.getY(k) < 40) ? floor : rest).push(...tri);
  }
  const g = geo.clone();
  g.setIndex([...floor, ...rest]);
  g.addGroup(0, floor.length, 0);
  g.addGroup(floor.length, rest.length, 1);
  return g;
}

/** Geometries of the same make in one, in their order, each moved by its offset. */
function joined(parts: ReadonlyArray<readonly [geo: THREE.BufferGeometry, by: readonly [number, number, number]]>): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const total = parts.reduce((n, [geo]) => n + geo.getAttribute('position').count, 0);
  for (const name of Object.keys(parts[0]![0].attributes)) {
    const size = parts[0]![0].getAttribute(name).itemSize;
    // (The positions may be packed in whole numbers too small for the room.)
    const a = new Float32Array(total * size);
    let k = 0;
    for (const [geo, by] of parts) {
      const from = geo.getAttribute(name);
      for (let i = 0; i < from.count; i++) for (let c = 0; c < size; c++) a[k++] = from.getComponent(i, c) + (name === 'position' ? by[c]! : 0);
    }
    g.setAttribute(name, new THREE.BufferAttribute(a, size));
  }
  let base = 0;
  const index: number[] = [];
  for (const [geo] of parts) {
    for (let i = 0; i < geo.index!.count; i++) index.push(geo.index!.getX(i) + base);
    base += geo.getAttribute('position').count;
  }
  g.setIndex(index);
  return g;
}

/** `geo` once at each of `at`, in one, in their order (so that a draw range shows the first few). */
const repeated = (geo: THREE.BufferGeometry, at: ReadonlyArray<readonly [number, number, number]>): THREE.BufferGeometry => joined(at.map((by) => [geo, by]));

/** A world spot in a room's own axes, whichever way its building stands: x along its front, z out of it to the street. */
const inRoom = (p: Place<RoomKind>, x: number, y: number, z: number): [number, number, number] => [x * p.ux + z * p.uz, y, z * p.ux - x * p.uz];

/** The room between its walls, in those axes. */
function roomBox(p: Place<RoomKind>): { minX: number; minZ: number; maxX: number; maxZ: number } {
  const [a, b] = [toWorld(p.frame, p.rect.minX, p.rect.minZ), toWorld(p.frame, p.rect.maxX, p.rect.maxZ)];
  const [x0, , z0] = inRoom(p, a.x, 0, a.z);
  const [x1, , z1] = inRoom(p, b.x, 0, b.z);
  return { minX: Math.min(x0, x1), minZ: Math.min(z0, z1), maxX: Math.max(x0, x1), maxZ: Math.max(z0, z1) };
}

export class PlaceViews {
  private readonly views: View[] = [];
  private readonly kinds = new Map<string, Kind | null>();
  private sheets?: Promise<Sheets>;
  private readonly bu: BuildingUniforms;
  private readonly nu: NightUniforms;
  private readonly group: THREE.Group;
  private readonly cubes = new Map<View, THREE.WebGLCubeRenderTarget>();
  /** The room the camera is in, for the eye (environment.ts). */
  inside: Place<RoomKind> | null = null;

  constructor(city: { group: THREE.Group; buildingU: BuildingUniforms; nightU: NightUniforms }, fronts: readonly PlaceFront[], farGlass: THREE.Material) {
    this.bu = city.buildingU;
    this.nu = city.nightU;
    this.group = city.group;
    const leafMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.2 });
    leafMat.name = 'shop-door';
    for (const front of fronts) {
      const place = front.place;
      const box = roomBox(place);
      const c = place.at(place.plan.w * 0.5, place.plan.d * 0.42);
      const eye = new THREE.Vector3(c.x, place.floor + 1.6, c.z);
      const u: Uniforms = {
        uRoomCube: { value: null },
        uRoomTurn: { value: new THREE.Vector2(place.ux, place.uz) },
        uRoomMin: { value: new THREE.Vector3(box.minX, place.floor, box.minZ) },
        uRoomMax: { value: new THREE.Vector3(box.maxX, place.ceiling, box.maxZ) },
        uRoomEye: { value: new THREE.Vector3(...inRoom(place, eye.x, eye.y, eye.z)) },
        uRoomLamps: { value: new THREE.Color() },
        uGoods: { value: null },
        uSurfaces: { value: null },
        uLight: { value: null },
        uGlow: { value: 1.9 },
        uMirror: { value: 0 },
        uDay: { value: new THREE.Vector3() },
        uFeet: { value: Array.from({ length: FEET }, () => new THREE.Vector3()) },
        uBeacon: { value: Array.from({ length: BEACONS }, () => new THREE.Vector4()) },
        uBeaconColor: { value: Array.from({ length: BEACONS }, () => new THREE.Color()) },
      };
      if (place.spec.kind === 'bank') {
        const { windows, door, front: f } = (place as Place<'bank'>).plan;
        const o = place.at(0, 0);
        u.uFront = { value: new THREE.Vector4(o.x, o.z, place.ux * place.scale, place.uz * place.scale) };
        u.uBays = { value: [...windows, [door.x - door.half, door.x + door.half]].map(([a, b]) => new THREE.Vector2(a, b)) };
        u.uBayTop = { value: new THREE.Vector2(place.floor + f.bulk, place.floor + f.top) };
      }
      const put = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string): THREE.Mesh => {
        const m = new THREE.Mesh(geo, mat);
        m.name = name;
        m.receiveShadow = true;
        this.group.add(m);
        return m;
      };
      const glassMat = shopGlassMaterial(this.bu, this.nu, u);
      const doors = front.doors.map((f): Door => {
        const leaf = put(f.leaf.build(), leafMat, 'shop-door');
        const pane = f.glass.build();
        const glass = pane.getAttribute('position').count ? put(pane, glassMat, 'shop-door-glass') : null;
        leaf.position.set(f.hinge.x, place.floor, f.hinge.z);
        glass?.position.copy(leaf.position);
        if (glass) glass.visible = false;
        return { leaf, glass, turn: f.turn, way: f.way, open: 0 };
      });
      this.views.push({ front, place, eye, far: put(front.far.build(), farGlass, 'shop-glass'), doors, glassMat, moving: null, kept: null, tape: null, room: null, glass: null, bag: null, u, lit: 1 });
    }
  }

  /** The way a room's own frame (x along the front, y up, z out to the street) stands in the world. */
  private frame(p: Place<RoomKind>, k: number): THREE.Matrix4 {
    const o = p.at(0, 0);
    return new THREE.Matrix4().makeBasis(new THREE.Vector3(p.ux * k * p.scale, 0, p.uz * k * p.scale), new THREE.Vector3(0, k, 0), new THREE.Vector3(-p.uz * k, 0, p.ux * k)).setPosition(o.x, p.floor + FLOOR_LIFT, o.z);
  }

  private async load(kind: string): Promise<void> {
    this.kinds.set(kind, null);
    try {
      // Several rooms can enter range on one frame. Share the pending work
      // so they unpack the 13 MiB surface atlas only once.
      this.sheets ??= Promise.all([loadTexture('goods.webp', true), loadSurfaces()]).then(([goods, surfaces]) => {
        goods.flipY = false;
        goods.needsUpdate = true;
        return { goods, surfaces };
      }, error => {
        this.sheets = undefined;
        throw error;
      });
      const sheets = await this.sheets;
      const [glb, light] = await Promise.all([fetch(url(`${kind}.glb`)).then((r) => r.arrayBuffer()).then((d) => parseGlb(createGltfLoader(), d)), loadTexture(`${kind}_light.webp`, false)]);
      const of = (name: string) => (glb.scene.getObjectByName(name) as THREE.Mesh | undefined)?.geometry ?? null;
      const [gate, vault, load] = [of('gate'), of('vault'), of('load')];
      const keepsakes: THREE.BufferGeometry[] = [];
      for (let g = of('keepsake0'); g; g = of(`keepsake${keepsakes.length}`)) keepsakes.push(g);
      this.kinds.set(kind, { ...sheets, room: of('room')!, glass: of('glass'), parts: gate && vault && load ? { gate, vault, load } : null, keepsakes, light });
    } catch {
      // The painted front stays; the next visit tries again.
      this.kinds.delete(kind);
    }
  }

  private build(v: View, k: Kind): void {
    const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag(), uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...v.u }, fog: true });
    // (The block's paving runs on under the shop.)
    mat.polygonOffset = true;
    // (By the slope only where a front is replaced in its own plane: it drew the bank's corridor through the bay's wall, and the edges of the flat's ceiling through its boards.)
    mat.polygonOffsetFactor = ['bank', 'flat'].includes(v.place.spec.kind) ? 0 : -1;
    mat.polygonOffsetUnits = -4;
    mat.name = 'shop-room';
    mat.onBeforeCompile = (shader) => patchBuildingFog(shader, this.bu);
    if (v.u.uBays) mat.defines = { BEACONS, BAYS: (v.u.uBays.value as unknown[]).length };
    mat.customProgramCacheKey = () => 'gta7-shop-room';
    v.u.uGoods!.value = k.goods;
    v.u.uSurfaces!.value = k.surfaces;
    v.u.uLight.value = k.light;
    const m = new THREE.Mesh<THREE.BufferGeometry, THREE.Material | THREE.Material[]>(k.room, mat);
    if (v.place.spec.kind === 'flat') {
      // (Its floor and rugs alone go by the slope, as every shop's do: the paving before the house runs in under it.)
      const floor = mat.clone();
      floor.uniforms = mat.uniforms;
      floor.onBeforeCompile = mat.onBeforeCompile;
      floor.customProgramCacheKey = mat.customProgramCacheKey;
      floor.polygonOffsetFactor = -1;
      m.geometry = floorFirst(k.room);
      m.material = [floor, mat];
    }
    m.name = 'shop-room';
    m.matrixAutoUpdate = false;
    m.matrix.copy(this.frame(v.place, 0.001));
    this.group.add(m);
    m.updateMatrixWorld(true);
    v.room = m;
    // The front's panes and those within the room, in one draw.
    const outer = v.front.near.build();
    const inner = k.glass?.clone().applyMatrix4(m.matrix);
    const n = inner?.getAttribute('position').count ?? 0;
    const p = outer.getAttribute('position').count;
    const g = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3], ['aSeed', 1]] as const) {
      const a = new Float32Array((n + p) * size);
      const from = outer.getAttribute(name);
      for (let i = 0; i < p; i++) for (let c = 0; c < size; c++) a[i * size + c] = from.getComponent(i, c);
      const to = name === 'color' || name === 'aSeed' || !inner ? null : inner.getAttribute(name);
      for (let i = 0; i < n; i++) for (let c = 0; c < size; c++) a[(p + i) * size + c] = to ? to.getComponent(i, c) : name === 'color' ? [4, 0, 1][c]! : 48;
      g.setAttribute(name, new THREE.BufferAttribute(a, size));
    }
    g.setIndex([...Array.from(outer.index!.array), ...Array.from(inner?.index!.array ?? [], (i) => i + p)]);
    outer.dispose();
    inner?.dispose();
    v.glass = new THREE.Mesh(g, v.glassMat);
    v.glass.name = 'shop-room-glass';
    v.glass.renderOrder = 1;
    this.group.add(v.glass);
    if (k.keepsakes.length) {
      const mesh = new THREE.Mesh(joined(k.keepsakes.map((geo) => [geo, [0, 0, 0]])), mat);
      mesh.name = 'shop-room';
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(m.matrix);
      this.group.add(mesh);
      v.kept = { mesh, all: mesh.geometry.index!.array, counts: k.keepsakes.map((g) => g.index!.count), shown: -1 };
      return;
    }
    if (k.parts) {
      const part = (geo: THREE.BufferGeometry): THREE.Mesh => {
        const o = new THREE.Mesh(geo, mat);
        o.name = 'shop-room';
        o.matrixAutoUpdate = false;
        this.group.add(o);
        return o;
      };
      const { loads } = (v.place as Place<'bank'>).plan;
      v.moving = { gate: part(k.parts.gate), vault: part(k.parts.vault), loads: part(repeated(k.parts.load, loads.map(([x, d, y]) => [x! * 1000, y! * 1000, -d! * 1000]))), load: k.parts.load.index!.count };
      v.moving.loads.matrix.copy(m.matrix);
      v.tape = tape(v.place);
      this.group.add(v.tape);
      return;
    }
    v.bag = tillBag();
    v.bag.position.set(v.place.bag.x, v.place.till.y, v.place.bag.z);
    v.bag.visible = false;
    this.group.add(v.bag);
  }

  /** The keepsakes the story has brought home, of all there are in one mesh. */
  private keep(kept: NonNullable<View['kept']>, which: number): void {
    if (kept.shown === which) return;
    kept.shown = which;
    let at = 0;
    const index: number[] = [];
    kept.counts.forEach((n, i) => {
      if (which & (1 << i)) for (let k = at; k < at + n; k++) index.push(kept.all[k]!);
      at += n;
    });
    kept.mesh.geometry.setIndex(index);
  }

  /** The bank's gate slid into its wall, its vault's door turned on its hinge, and the money that is left. */
  private move(v: View, s: NonNullable<RoomState['bank']>): void {
    const { gate, vault, loads, load } = v.moving!;
    const plan = (v.place as Place<'bank'>).plan;
    const at = (o: THREE.Mesh, x: number, d: number, turn: number): void => {
      o.matrix.copy(this.frame(v.place, 0.001)).multiply(new THREE.Matrix4().makeRotationY(turn).setPosition(x * 1000, 0, -d * 1000));
      o.matrixWorldNeedsUpdate = true;
    };
    at(gate, plan.gate.x0 + s.gate * (plan.gate.x1 - plan.gate.x0 - 0.2), plan.gate.d, 0);
    at(vault, plan.vault.x + plan.vault.half * 1.12, 17.75, s.vault * 1.54);
    loads.geometry.setDrawRange(0, load * s.loads);
  }

  /** The nearest light bars in the street before the bank. */
  private wash(v: View, beacons: readonly Beacon[], night: number, dt: number): void {
    const { door } = v.place;
    const away = (b: Beacon) => Math.hypot(b.x - door.x, b.z - door.z);
    const list = beacons.filter((b) => away(b) < BEACON_REACH && v.place.local(b.x, b.z).d < -1).sort((a, b) => away(a) - away(b));
    v.u.uBeacon.value.forEach((u, i) => {
      const b = list[i];
      u.set(b?.x ?? 0, b?.y ?? 0, b?.z ?? 0, b ? BEACON_DAY + (BEACON_NIGHT - BEACON_DAY) * night : 0);
      if (b) v.u.uBeaconColor.value[i]!.lerp(b.red ? BEACON_RED : BEACON_BLUE, 1 - Math.exp(-dt * BEACON_FADE));
    });
  }

  /** The room as its own gloss sees it: six small pictures, once (larger where a looking glass hangs). */
  private reflect(v: View, renderer: THREE.WebGLRenderer): void {
    const target = this.cubes.get(v) ?? new THREE.WebGLCubeRenderTarget(v.place.spec.kind === 'clothes' ? 512 : 128, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const cam = new THREE.CubeCamera(0.05, 30, target);
    cam.position.copy(v.eye);
    const scene = new THREE.Scene();
    const parent = v.room!.parent!;
    const lamps = v.u.uRoomLamps.value.clone();
    v.u.uRoomLamps.value.setRGB(1, 1, 1);
    v.u.uDay.value.set(0, 0, 0);
    scene.add(v.room!);
    const shadows = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    cam.updateMatrixWorld(true);
    cam.update(renderer, scene);
    renderer.shadowMap.autoUpdate = shadows;
    parent.add(v.room!);
    v.u.uRoomLamps.value.copy(lamps);
    v.u.uRoomCube.value = target.texture as THREE.CubeTexture;
    v.u.uMirror.value = 1;
    this.cubes.set(v, target);
  }

  /** Per frame, before the scene is drawn: which rooms are drawn, their light, their doors. */
  update(dt: number, cam: THREE.Camera, frame: CanyonFrame | null, renderer: THREE.WebGLRenderer, people: Iterable<{ x: number; y: number; z: number }>, state: (p: Place<RoomKind>) => RoomState | null, beacons: readonly Beacon[] = []): void {
    const { x, y, z } = cam.position;
    const night = this.nu.night.value;
    this.inside = null;
    let nearest: View | null = null;
    let best = NEAR;
    const at = [...people];
    for (const v of this.views) {
      const p = v.place;
      const d = Math.hypot(p.door.x - x, p.door.z - z);
      for (const l of v.doors) l.leaf.visible = d < LEAF_REACH;
      const kind = this.kinds.get(p.spec.kind);
      if (kind === undefined && d < FETCH) void this.load(p.spec.kind);
      const near = !!kind && d < (v.room?.visible ? NEAR + 6 : NEAR);
      if (near && !v.room) this.build(v, kind);
      if (v.room) v.room.visible = v.glass!.visible = near;
      v.far.visible = !near;
      for (const l of v.doors) if (l.glass) l.glass.visible = near;
      if (v.moving) v.moving.gate.visible = v.moving.vault.visible = v.moving.loads.visible = near;
      if (d > LEAF_REACH) continue;
      const s = state(p);
      const shut = s?.shut ?? false;
      v.lit += Math.max(-dt * 1.5, Math.min(dt * 1.5, (shut ? 0.06 : 1) - v.lit));
      const byDay = p.spec.kind === 'flat' ? LAMPS_DAY * 0.6 : LAMPS_DAY;
      v.u.uRoomLamps.value.copy(LAMP_COLOR_DAY).lerp(LAMP_COLOR, night).multiplyScalar((byDay + (LAMPS_NIGHT - byDay) * night) * v.lit);
      if (frame) v.u.uDay.value.copy(frame.sky).multiplyScalar(0.55 / Math.PI).addScaledVector(frame.sun, 0.05 / Math.PI);
      for (const l of v.doors) {
        const way = p.doors[l.way]!;
        const o = p.at(way.x, way.d);
        const wants = (l.way > 0 ? !!s?.bank?.back : !shut) && at.some((c) => Math.abs(c.y - p.floor) < 1.5 && Math.hypot(c.x - o.x, c.z - o.z) < DOOR_REACH);
        l.open += Math.max(-dt * 1.6, Math.min(dt * 3.6, (wants ? 1 : 0) - l.open));
        const swing = l.open * l.open * (3 - 2 * l.open) * 1.62;
        l.leaf.rotation.y = Math.atan2(-p.uz, p.ux) - swing * l.turn;
        if (l.glass) l.glass.rotation.y = l.leaf.rotation.y;
      }
      if (v.tape) v.tape.visible = near && !!s?.bank?.tape;
      if (v.moving && near) this.move(v, s?.bank ?? { gate: 0, vault: 0, loads: 10, tape: false, back: false });
      if (v.kept) {
        v.kept.mesh.visible = near && !!s?.keepsakes;
        if (near) this.keep(v.kept, s?.keepsakes ?? 0);
      }
      if (v.bag) {
        v.bag.visible = near && !!s && s.bag > 0;
      }
      if (!near) continue;
      if (!v.u.uMirror.value) this.reflect(v, renderer);
      if (v.moving) this.wash(v, beacons, night, dt);
      if (p.contains(x, z, 0.05) && y < p.ceiling) this.inside = p;
      const feet = at.filter((c) => p.contains(c.x, c.z)).slice(0, FEET);
      v.u.uFeet.value.forEach((f, i) => (feet[i] ? f.set(feet[i].x, feet[i].z, 0.6) : f.set(0, 0, 0)));
      if (d < best) {
        best = d;
        nearest = v;
      }
    }
    if (!frame) return;
    // People and what they carry are lit by the nearest room's lamps (interiorLight.ts).
    if (nearest) {
      const { minX, minZ, maxX, maxZ } = roomBox(nearest.place);
      frame.sunY.y = nearest.place.ux;
      frame.sunY.z = nearest.place.uz;
      // (Seen from the street, the lamps' light must not reach the outer face of a house's plain wall: the shader fades it 0.35 m out.)
      const [front, side] = nearest.place.spec.kind === 'flat' && this.inside !== nearest.place ? [0.38, 0.2] : [0, 0];
      frame.roomMin.set(minX + side, minZ, nearest.place.floor);
      frame.roomMax.set(maxX - side, maxZ - front, nearest.place.ceiling);
      const l = nearest.u.uRoomLamps.value;
      frame.roomLight.set(l.r, l.g, l.b).multiplyScalar(Math.PI * 1.25);
      nearest.u.uBeacon.value.forEach((b, i) => {
        const c = nearest!.u.uBeaconColor.value[i]!;
        if (b.w > 0) frame.roomLight.x += c.r * b.w * 0.05, frame.roomLight.y += c.g * b.w * 0.05, frame.roomLight.z += c.b * b.w * 0.05;
      });
    } else frame.roomLight.set(0, 0, 0);
  }

  /** The graphics card lost the rooms' pictures, which are drawn only once: each again when next near. */
  contextRestored(): void {
    for (const v of this.views) {
      v.u.uMirror.value = 0;
      // (A picture cannot be read while it is drawn.)
      v.u.uRoomCube.value = null;
    }
  }

  dispose(): void {
    for (const t of this.cubes.values()) t.dispose();
    this.cubes.clear();
  }
}
