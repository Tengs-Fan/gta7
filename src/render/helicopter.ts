// The police helicopter built by scripts/assets/heli (air.helicopter): its hull, its two rotors about their hubs, the
// blur the turning blades leave (a faint disc each), the word on its flanks, and where its lamps are. The hull and the
// blades draw with the shared palette material (shapeKit.ts): one draw for the hull, two a rotor and one for the word.

import * as THREE from 'three';
import type { Helicopter } from '../sim/entities';
import { assets } from './assets';
import { HEAD_COOL, type GlowKind, type LampGlow } from './lightSprites';
import { finishU, paletteMaterial, type FinishName } from './shapeKit';
import { canvas, toTexture } from './textures/misc';

/** The model's finishes in the palette; the lamps' own lenses are drawn in the plain finish nearest their glass. */
const FINISH: Readonly<Record<string, FinishName>> = {
  paint: 'navy', white: 'gelcoat', glass: 'window', black: 'black', mesh: 'black', gap: 'black', plastic: 'plastic', satin: 'steel', titan: 'exhaust', red: 'red', green: 'plastic', beacon: 'red', tailLight: 'gelcoat',
};

/** The lamps, in the helicopter's frame: port red, starboard green, white astern, the searchlight under its belly, and the two red beacons, which flash. */
const LAMPS: ReadonlyArray<{ kind: GlowKind; at: readonly [number, number, number]; flash?: number }> = [
  { kind: 'navRed', at: [1.2, 0.6, -4.86] },
  { kind: 'navGreen', at: [-1.2, 0.6, -4.86] },
  { kind: 'navWhite', at: [0, 0.66, -6.92] },
  { kind: 'head', at: [0, -1.06, 0.34] },
  { kind: 'beacon', at: [0, 1.9, -7.16], flash: 0 },
  { kind: 'beacon', at: [0, -0.95, 0.55], flash: 0.5 },
];
/** Seconds between a beacon's flashes, and how long one lasts. */
const FLASH_EVERY = 1.2;
const FLASH = 0.14;

/** How far it leans (rad per m/s) into its way, nose down ahead and over to the side, and at most. */
const LEAN = 0.011;
const LEAN_MAX = 0.24;

const clampLean = (v: number): number => THREE.MathUtils.clamp(v * LEAN, -LEAN_MAX, LEAN_MAX);

/** Turns `g` (rotation order YXZ) as the helicopter flies: along its heading, leaning into its way; tumbling as it falls. */
export function poseHelicopter(g: THREE.Object3D, h: Helicopter): void {
  if (h.crashing) {
    g.rotation.set(Math.sin(h.rotor * 0.3) * 0.4, h.heading, 0);
    return;
  }
  const [s, c] = [Math.sin(h.heading), Math.cos(h.heading)];
  g.rotation.set(clampLean(h.vel.x * s + h.vel.z * c), h.heading, -clampLean(h.vel.x * c - h.vel.z * s));
}

/** One group's triangles of the finishes `take` picks, both halves, as one geometry with palette coordinates. */
function gather(scene: THREE.Object3D, group: string, take: (finish: string) => boolean): THREE.BufferGeometry {
  const [pos, nor, uvs, index]: [number[], number[], number[], number[]] = [[], [], [], []];
  const v = new THREE.Vector3();
  const m = new THREE.Matrix4();
  const turn = new THREE.Matrix3();
  const flip = new THREE.Matrix4().makeScale(-1, 1, 1);
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const host = o.name.startsWith(group) ? o.name : (o.parent?.name ?? '');
    const name = (o.material as THREE.Material).name;
    if (!host.startsWith(group) || !take(name)) return;
    const g = o.geometry as THREE.BufferGeometry;
    const [p, n, t, idx] = [g.getAttribute('position'), g.getAttribute('normal'), g.getAttribute('uv') as THREE.BufferAttribute | undefined, g.getIndex()!];
    const u = finishU(FINISH[name] ?? 'plastic');
    for (const side of host.includes('half') ? [1, -1] : [1]) {
      m.copy(o.matrixWorld);
      if (side < 0) m.premultiply(flip);
      turn.getNormalMatrix(m);
      const base = pos.length / 3;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(m);
        pos.push(v.x, v.y, v.z);
        v.fromBufferAttribute(n, i).applyMatrix3(turn).normalize();
        nor.push(v.x, v.y, v.z);
        if (t) uvs.push(t.getX(i), t.getY(i));
        else uvs.push(u, 0.5);
      }
      for (let i = 0; i < idx.count; i += 3) index.push(base + idx.getX(i), base + idx.getX(i + (side > 0 ? 1 : 2)), base + idx.getX(i + (side > 0 ? 2 : 1)));
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}

/**
 * What the eye keeps of a turning rotor of radius `r`: a dark disc, a cone as far up at its tips as the blades are
 * (`rise`), thicker towards the hub, where a blade covers more of each turn, with the tips' paler ring at its edge.
 */
function blurDisc(r: number, rise: number): THREE.BufferGeometry {
  const rings: ReadonlyArray<readonly [number, number, number]> = [[0.1, 0.26, 0.05], [0.35, 0.17, 0.05], [0.86, 0.11, 0.06], [0.9, 0.12, 0.3], [0.985, 0.1, 0.3], [1, 0, 0.3]];
  const [pos, color, index]: [number[], number[], number[]] = [[], [], []];
  const n = 48;
  rings.forEach(([k, alpha, tone], j) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      pos.push(Math.cos(a) * r * k, rise * k ** 1.3, Math.sin(a) * r * k);
      color.push(tone, tone, tone, alpha);
      if (j > 0) {
        const [p, q] = [(j - 1) * n + i, (j - 1) * n + ((i + 1) % n)];
        index.push(p, q, q + n, p, q + n, p + n);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}

/** The word on the white band. */
function word(): THREE.Texture {
  const [c, ctx] = canvas(384, 64);
  ctx.clearRect(0, 0, 384, 64);
  ctx.fillStyle = '#16213c';
  ctx.font = '700 62px Rajdhani, Anton, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.letterSpacing = '14px';
  ctx.fillText('POLICE', 199, 35);
  return toTexture(c, true, false);
}

/**
 * The helicopter, its rotors named `rotor` (turns about y) and `tailRotor` (about x), or null when its file is not loaded.
 * Its flash and lamps are glows: helicopterGlows.
 */
export function helicopterModel(): THREE.Group | null {
  const t = assets.model('air.helicopter');
  if (!t) return null;
  t.scene.updateMatrixWorld(true);
  const { hub, tail } = t.scene.userData as { hub: [number, number, number]; tail: [number, number, number] };
  const g = new THREE.Group();
  g.rotation.order = 'YXZ';
  const hull = new THREE.Mesh(gather(t.scene, 'body', (n) => n !== 'livery'), paletteMaterial());
  const name = new THREE.Mesh(gather(t.scene, 'body', (n) => n === 'livery'), new THREE.MeshStandardMaterial({ map: word(), roughness: 0.4, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
  hull.castShadow = true;
  g.add(hull, name);
  const blur = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  for (const [id, at, r, rise] of [['rotor', hub, 5.35, 0.335], ['tailRotor', tail, 0.9, 0]] as const) {
    const turning = new THREE.Group();
    turning.name = id;
    turning.position.set(...at);
    const blades = new THREE.Mesh(gather(t.scene, id, () => true), paletteMaterial());
    blades.castShadow = id === 'rotor';
    const disc = new THREE.Mesh(blurDisc(r, rise), blur);
    if (id === 'tailRotor') disc.geometry.rotateZ(Math.PI / 2).translate(0.04, 0, 0);
    turning.add(blades, disc);
    g.add(turning);
  }
  return g;
}

const p = new THREE.Vector3();
const e = new THREE.Euler(0, 0, 0, 'YXZ');
const body = new THREE.Object3D();
body.rotation.order = 'YXZ';
const glow: LampGlow = { kind: 'beacon', x: 0, y: 0, z: 0, fx: 0, fz: 0, halfW: 0.15, halfH: 0.15, tint: HEAD_COOL };

/** Gives `add` the glow of each of its lamps that is lit at `time` (s): the beacons at any hour, the rest while `lights` are on. */
export function helicopterGlows(h: Helicopter, time: number, lights: boolean, add: (g: LampGlow) => void): void {
  if (h.destroyed || h.removed) return;
  poseHelicopter(body, h);
  e.copy(body.rotation);
  for (const l of LAMPS) {
    if (l.flash === undefined ? !lights : (time / FLASH_EVERY + l.flash + h.id * 0.37) % 1 > FLASH / FLASH_EVERY) continue;
    p.set(...l.at).applyEuler(e);
    glow.kind = l.kind;
    glow.x = h.pos.x + p.x;
    glow.y = h.pos.y + p.y;
    glow.z = h.pos.z + p.z;
    add(glow);
  }
}
