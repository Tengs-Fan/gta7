// The rooms of the shops one can walk into (world/shops.ts). From afar such a shop is its front with the rendered interior in
// the glass, one draw; within NEAR m its room is drawn instead, built and lit beforehand (scripts/assets/places) in one mesh
// that lights itself: its lamps' light and the day's from the window come from a light map and the goods' corners, its gloss from
// a small cube map of the room taken when it is first drawn. Glass that is really see-through and a door that swings go with it.
// The rooms' files arrive in the background once one is within FETCH m.

import * as THREE from 'three';
import { pickupIconColor } from '../../sim/pickups';
import type { Place } from '../../world/shops';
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
const LAYERS = 10;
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

/** What of a shop's state its room shows. */
export interface RoomState {
  shut: boolean;
  /** The bag on the counter: how full, 0 when there is none. */
  bag: number;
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

interface Kind {
  room: THREE.BufferGeometry;
  /** Panes within the room (its fridges' doors), if it has any. */
  glass: THREE.BufferGeometry | null;
  light: THREE.Texture;
}

interface Uniforms extends RoomMirror {
  [k: string]: { value: unknown };
  uLight: { value: THREE.Texture | null };
  uMirror: { value: number };
  uDay: { value: THREE.Vector3 };
  uFeet: { value: THREE.Vector3[] };
}

interface View {
  front: PlaceFront;
  place: Place;
  far: THREE.Mesh;
  leaf: THREE.Mesh;
  leafGlass: THREE.Mesh;
  room: THREE.Mesh | null;
  glass: THREE.Mesh | null;
  bag: THREE.Group | null;
  u: Uniforms;
  open: number;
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

export class PlaceViews {
  private readonly views: View[] = [];
  private readonly kinds = new Map<string, Kind | null>();
  private sheets: { goods: THREE.Texture; surfaces: THREE.DataArrayTexture } | null = null;
  private readonly bu: BuildingUniforms;
  private readonly nu: NightUniforms;
  private readonly group: THREE.Group;
  private readonly cubes = new Map<View, THREE.WebGLCubeRenderTarget>();
  /** The room the camera is in, for the eye (environment.ts). */
  inside: Place | null = null;

  constructor(city: { group: THREE.Group; buildingU: BuildingUniforms; nightU: NightUniforms }, fronts: readonly PlaceFront[], farGlass: THREE.Material) {
    this.bu = city.buildingU;
    this.nu = city.nightU;
    this.group = city.group;
    const leafMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.2 });
    leafMat.name = 'shop-door';
    for (const front of fronts) {
      const place = front.place;
      const u: Uniforms = {
        uRoomCube: { value: null },
        uRoomMin: { value: new THREE.Vector3(place.rect.minX, place.floor, place.rect.minZ) },
        uRoomMax: { value: new THREE.Vector3(place.rect.maxX, place.ceiling, place.rect.maxZ) },
        uRoomEye: { value: new THREE.Vector3() },
        uRoomLamps: { value: new THREE.Color() },
        uGoods: { value: null },
        uSurfaces: { value: null },
        uLight: { value: null },
        uGlow: { value: 1.9 },
        uMirror: { value: 0 },
        uDay: { value: new THREE.Vector3() },
        uFeet: { value: Array.from({ length: FEET }, () => new THREE.Vector3()) },
      };
      const c = place.at(place.plan.w * 0.5, place.plan.d * 0.42);
      u.uRoomEye.value.set(c.x, place.floor + 1.6, c.z);
      const put = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string): THREE.Mesh => {
        const m = new THREE.Mesh(geo, mat);
        m.name = name;
        m.receiveShadow = true;
        this.group.add(m);
        return m;
      };
      const glassMat = shopGlassMaterial(this.bu, this.nu, u);
      const leaf = put(front.leaf.build(), leafMat, 'shop-door');
      const leafGlass = put(front.leafGlass.build(), glassMat, 'shop-door-glass');
      leaf.position.set(front.hinge.x, place.floor, front.hinge.z);
      leafGlass.position.copy(leaf.position);
      const v: View = { front, place, far: put(front.far.build(), farGlass, 'shop-glass'), leaf, leafGlass, room: null, glass: null, bag: null, u, open: 0, lit: 1 };
      v.leafGlass.visible = false;
      this.views.push(v);
    }
  }

  /** The way a room's own frame (x along the front, y up, z out to the street) stands in the world. */
  private frame(p: Place, k: number): THREE.Matrix4 {
    const o = p.at(0, 0);
    return new THREE.Matrix4().makeBasis(new THREE.Vector3(p.ux * k * p.scale, 0, p.uz * k * p.scale), new THREE.Vector3(0, k, 0), new THREE.Vector3(-p.uz * k, 0, p.ux * k)).setPosition(o.x, p.floor + FLOOR_LIFT, o.z);
  }

  private async load(kind: string): Promise<void> {
    this.kinds.set(kind, null);
    try {
      this.sheets ??= await Promise.all([loadTexture('goods.webp', true), loadSurfaces()]).then(([goods, surfaces]) => {
        goods.flipY = false;
        goods.needsUpdate = true;
        return { goods, surfaces };
      });
      const [glb, light] = await Promise.all([fetch(url(`${kind}.glb`)).then((r) => r.arrayBuffer()).then((d) => parseGlb(createGltfLoader(), d)), loadTexture(`${kind}_light.webp`, false)]);
      const of = (name: string) => (glb.scene.getObjectByName(name) as THREE.Mesh | undefined)?.geometry ?? null;
      this.kinds.set(kind, { room: of('room')!, glass: of('glass'), light });
    } catch {
      // The painted front stays; the next visit tries again.
      this.kinds.delete(kind);
    }
  }

  private build(v: View, k: Kind): void {
    const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag(), uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...v.u }, fog: true });
    // (The block's paving runs on under the shop.)
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = -1;
    mat.polygonOffsetUnits = -4;
    mat.name = 'shop-room';
    mat.onBeforeCompile = (shader) => patchBuildingFog(shader, this.bu);
    mat.customProgramCacheKey = () => 'gta7-shop-room';
    v.u.uGoods!.value = this.sheets!.goods;
    v.u.uSurfaces!.value = this.sheets!.surfaces;
    v.u.uLight.value = k.light;
    const m = new THREE.Mesh(k.room, mat);
    m.name = 'shop-room';
    m.matrixAutoUpdate = false;
    m.matrix.copy(this.frame(v.place, 0.001));
    m.userData.contactShadow = false;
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
    v.glass = new THREE.Mesh(g, v.leafGlass.material);
    v.glass.name = 'shop-room-glass';
    v.glass.renderOrder = 1;
    this.group.add(v.glass);
    v.bag = tillBag();
    v.bag.position.set(v.place.bag.x, v.place.till.y, v.place.bag.z);
    v.bag.visible = false;
    this.group.add(v.bag);
  }

  /** The room as its own gloss sees it: six small pictures, once (larger where a looking glass hangs). */
  private reflect(v: View, renderer: THREE.WebGLRenderer): void {
    const target = new THREE.WebGLCubeRenderTarget(v.place.spec.kind === 'clothes' ? 512 : 128, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const cam = new THREE.CubeCamera(0.05, 30, target);
    cam.position.copy(v.u.uRoomEye.value);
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
  update(dt: number, cam: THREE.Camera, frame: CanyonFrame | null, renderer: THREE.WebGLRenderer, people: Iterable<{ x: number; y: number; z: number }>, state: (p: Place) => RoomState | null): void {
    const { x, y, z } = cam.position;
    const night = this.nu.night.value;
    this.inside = null;
    let nearest: View | null = null;
    let best = NEAR;
    const at = [...people];
    for (const v of this.views) {
      const p = v.place;
      const d = Math.hypot(p.door.x - x, p.door.z - z);
      v.leaf.visible = d < LEAF_REACH;
      const kind = this.kinds.get(p.spec.kind);
      if (kind === undefined && d < FETCH) void this.load(p.spec.kind);
      const near = !!kind && d < (v.room?.visible ? NEAR + 6 : NEAR);
      if (near && !v.room) this.build(v, kind);
      if (v.room) v.room.visible = v.glass!.visible = near;
      v.far.visible = !near;
      v.leafGlass.visible = near;
      if (d > LEAF_REACH) continue;
      const s = state(p);
      const shut = s?.shut ?? false;
      v.lit += Math.max(-dt * 1.5, Math.min(dt * 1.5, (shut ? 0.06 : 1) - v.lit));
      v.u.uRoomLamps.value.copy(LAMP_COLOR_DAY).lerp(LAMP_COLOR, night).multiplyScalar((LAMPS_DAY + (LAMPS_NIGHT - LAMPS_DAY) * night) * v.lit);
      if (frame) v.u.uDay.value.copy(frame.sky).multiplyScalar(0.55 / Math.PI).addScaledVector(frame.sun, 0.05 / Math.PI);
      const wants = !shut && at.some((c) => Math.abs(c.y - p.floor) < 1.5 && Math.hypot(c.x - p.door.x, c.z - p.door.z) < DOOR_REACH);
      v.open += Math.max(-dt * 1.6, Math.min(dt * 3.6, (wants ? 1 : 0) - v.open));
      const swing = v.open * v.open * (3 - 2 * v.open) * 1.62;
      v.leaf.rotation.y = v.leafGlass.rotation.y = Math.atan2(-p.uz, p.ux) - swing;
      if (v.bag) {
        v.bag.visible = near && !!s && s.bag > 0;
      }
      if (!near) continue;
      if (!v.u.uMirror.value) this.reflect(v, renderer);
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
      const { minX, minZ, maxX, maxZ } = nearest.place.rect;
      frame.roomMin.set(minX, minZ, nearest.place.floor);
      frame.roomMax.set(maxX, maxZ, nearest.place.ceiling);
      const l = nearest.u.uRoomLamps.value;
      frame.roomLight.set(l.r, l.g, l.b).multiplyScalar(Math.PI * 1.25);
    } else frame.roomLight.set(0, 0, 0);
  }

  dispose(): void {
    for (const t of this.cubes.values()) t.dispose();
    this.cubes.clear();
  }
}
