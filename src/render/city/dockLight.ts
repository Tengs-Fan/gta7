// What reaches the docks' boxes and yards of the floodlight masts at night, and of the sky at any hour, with every box in the
// way: the city's light volume knows neither (its cells are 4 m, its obstacles the buildings). Worked out once from the
// layout, into two small sheets the boxes' and the yards' materials read (container.ts, dockYard.ts).

import * as THREE from 'three';
import { CURB_H } from '../../world/constants';
import { isTurned } from '../../world/containers';
import { inPlanRect, worldBounds } from '../../world/frame';
import type { CityLayout, Prop } from '../../world/layout';
import { CONTAINER, dockThings, dockYards, MAST } from './dockPlan';

/** A box's sheet: five faces side by side (its two sides, its two ends, its roof), this many texels each. */
const FACE = { w: 8, h: 4, n: 5 } as const;
/** The light the sheets can hold; it is kept as its root, so that the dark has steps enough. */
const FULL = 3.6;
/** How strongly the lamps to one side of a mast shine (a street lamp has 55 from half the height), and how far. */
const POWER = 560;
const REACH = 42;
/** Sodium. */
const SODIUM = [1, 0.69, 0.36] as const;
/** What the ground's sheet has a texel for (m). */
const STEP = 1;
/**
 * What is left at night of the light from all about, times the share of the sky once more. The night sky, bright enough to
 * walk the city by, gives a box turned away from the masts four fifths of its light and every side the same; the eye beside a
 * floodlight sees nothing in the gaps. (The city's volume, canyonLight.ts, has the masts too, straight through the stacks: a little.)
 */
const DIM = 0.62;
/** Of the sky a box hides, what its lit side sends back. */
const BOUNCE = 0.22;

/** How far the masts are lit, for every material that reads the sheets (lanterns.ts sets it). */
export const dockNight = { value: 0 };

export interface DockLight {
  boxes: THREE.DataTexture;
  /** A box's row in `boxes` by its place in the layout's props. */
  row: ReadonlyMap<number, number>;
  ground: THREE.DataTexture;
  /** The ground's sheet: its corner and size (m). */
  rect: readonly [number, number, number, number];
  /** Light of the masts and share of the sky at a point that looks along n. */
  at(x: number, y: number, z: number, nx: number, ny: number, nz: number): readonly [number, number];
}

/** How a box of the layout is stood up: its length along z, its doors at one end or the other. */
export function boxMatrix(p: Prop, turned: boolean, m: THREE.Matrix4): THREE.Matrix4 {
  const [len, wid] = [Math.max(p.w, p.d), Math.min(p.w, p.d)];
  return m.makeRotationY(p.rot + (p.w > p.d ? Math.PI / 2 : 0) + (turned ? Math.PI : 0)).scale(new THREE.Vector3(wid / CONTAINER.wid, p.h / CONTAINER.h, len / CONTAINER.len)).setPosition(p.x, p.y, p.z);
}

/** Directions over a sphere, evenly. */
const DIRS = Array.from({ length: 48 }, (_, i) => {
  const y = 1 - (2 * i + 1) / 48;
  const a = i * 2.399963;
  const r = Math.sqrt(1 - y * y);
  return [Math.cos(a) * r, y, Math.sin(a) * r] as const;
});

const cache = new WeakMap<CityLayout, DockLight>();

export function dockLight(layout: CityLayout): DockLight {
  const known = cache.get(layout);
  if (known) return known;
  const boxes = layout.props.flatMap((p, i) => (p.kind === 'container' ? [{ p, i }] : []));
  // Each box in the plan of its turn about the world's origin, where it is straight, and the world's square round it; those of one turn together.
  const turns = new Map<number, { cos: number; sin: number }>();
  const solid = boxes.map(({ p }) => {
    let turn = turns.get(p.rot);
    if (!turn) turns.set(p.rot, (turn = { cos: Math.cos(p.rot), sin: Math.sin(p.rot) }));
    const { cos, sin } = turn;
    const [x, z] = [cos * p.x - sin * p.z, sin * p.x + cos * p.z];
    const [ex, ez] = [(Math.abs(cos) * p.w + Math.abs(sin) * p.d) / 2, (Math.abs(sin) * p.w + Math.abs(cos) * p.d) / 2];
    return { turn, x0: x - p.w / 2, x1: x + p.w / 2, y0: p.y, y1: p.y + p.h, z0: z - p.d / 2, z1: z + p.d / 2, minX: p.x - ex, maxX: p.x + ex, minZ: p.z - ez, maxZ: p.z + ez, rot: p.rot };
  }).sort((a, b) => a.rot - b.rot);
  const masts = dockThings({ layout }).filter((t) => t.kind === 'mast');
  /** Whether a box stands between (x, y, z) and `far` metres along d. */
  const hidden = (near: typeof solid, x: number, y: number, z: number, dx: number, dy: number, dz: number, far: number): boolean => {
    const iy = 1 / (dy || 1e-9);
    let turn: (typeof solid)[number]['turn'] | null = null;
    let px = 0;
    let pz = 0;
    let ix = 0;
    let iz = 0;
    for (const b of near) {
      if (b.turn !== turn) {
        turn = b.turn;
        const { cos, sin } = turn;
        px = cos * x - sin * z;
        pz = sin * x + cos * z;
        ix = 1 / (cos * dx - sin * dz || 1e-9);
        iz = 1 / (sin * dx + cos * dz || 1e-9);
      }
      const [ax, bx, ay, by, az, bz] = [(b.x0 - px) * ix, (b.x1 - px) * ix, (b.y0 - y) * iy, (b.y1 - y) * iy, (b.z0 - pz) * iz, (b.z1 - pz) * iz];
      const t0 = Math.max(Math.min(ax, bx), Math.min(ay, by), Math.min(az, bz));
      const t1 = Math.min(Math.max(ax, bx), Math.max(ay, by), Math.max(az, bz));
      if (t1 > Math.max(t0, 0.001) && t0 < far) return true;
    }
    return false;
  };
  const at = (x: number, y: number, z: number, nx: number, ny: number, nz: number): readonly [number, number] => {
    const near = solid.filter((b) => b.minX < x + 16 && b.maxX > x - 16 && b.minZ < z + 16 && b.maxZ > z - 16 && b.y1 > y);
    let light = 0;
    for (const m of masts) {
      if (Math.hypot(m.x - x, m.z - z) > REACH) continue;
      const [ux, uz, vx, vz] = [Math.cos(m.rot), -Math.sin(m.rot), Math.sin(m.rot), Math.cos(m.rot)];
      const way = solid.filter((b) => b.minX < Math.max(x, m.x) + 1 && b.maxX > Math.min(x, m.x) - 1 && b.minZ < Math.max(z, m.z) + 1 && b.maxZ > Math.min(z, m.z) - 1 && b.y1 > y);
      // Two lamps to either side, a metre and a half apart.
      for (const s of [-1, 1]) for (const o of [-0.7, 0.7]) {
        const [lx, ly, lz] = [m.x + ux * o + vx * s * 0.2, CURB_H + MAST - 0.2, m.z + uz * o + vz * s * 0.2];
        const [dx, dy, dz] = [lx - x, ly - y, lz - z];
        const d = Math.hypot(dx, dy, dz);
        const facing = (dx * nx + dy * ny + dz * nz) / d;
        if (facing <= 0) continue;
        const lobe = THREE.MathUtils.smoothstep((0.78 * dy - 0.62 * s * (dx * vx + dz * vz)) / d, 0.25, 0.85);
        const e = (POWER / 2) * lobe * facing * (1 - THREE.MathUtils.smoothstep(d, REACH * 0.7, REACH)) / (d * d);
        if (e > 0.002 && !hidden(way, x, y, z, dx / d, dy / d, dz / d, d)) light += e;
      }
    }
    let [open, all] = [0, 0];
    for (const [dx, dy, dz] of DIRS) {
      const c = dx * nx + dy * ny + dz * nz;
      if (c <= 0) continue;
      all += c;
      // Down to the ground it is as light as the ground, and no box matters that stands beyond.
      const far = dy < -0.01 ? Math.min(16, (y - CURB_H) / -dy) : 16;
      open += c * (hidden(near, x, y, z, dx, dy, dz, far) ? BOUNCE : 1);
    }
    return [light, open / all];
  };
  const pack = (out: Uint8Array, o: number, [light, open]: readonly [number, number]) => {
    out[o] = Math.round(255 * Math.sqrt(Math.min(1, light / FULL)));
    out[o + 1] = Math.round(255 * open);
  };
  const sheet = (data: Uint8Array<ArrayBuffer>, w: number, h: number): THREE.DataTexture => {
    const t = new THREE.DataTexture(data, w, h, THREE.RGFormat, THREE.UnsignedByteType);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.unpackAlignment = 1;
    t.needsUpdate = true;
    return t;
  };

  const wide = FACE.w * FACE.n;
  const skins = new Uint8Array(wide * FACE.h * Math.max(1, boxes.length) * 2);
  const row = new Map<number, number>();
  const [m, p, n] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Vector3()];
  boxes.forEach(({ p: box, i }, k) => {
    row.set(i, k);
    boxMatrix(box, isTurned(box), m);
    for (let f = 0; f < FACE.n; f++) for (let j = 0; j < FACE.h; j++) for (let c = 0; c < FACE.w; c++) {
      const [u, v] = [(c + 0.5) / FACE.w - 0.5, (j + 0.5) / FACE.h];
      const { wid, len, h } = CONTAINER;
      if (f === 4) p.set((v - 0.5) * wid, h + 0.02, u * len);
      else if (f < 2) p.set((f ? 1 : -1) * (wid / 2 + 0.02), v * h, u * len);
      else p.set(u * wid, v * h, (f === 3 ? 1 : -1) * (len / 2 + 0.02));
      n.set(f < 2 ? (f ? 1 : -1) : 0, f === 4 ? 1 : 0, f === 2 ? -1 : f === 3 ? 1 : 0).transformDirection(m);
      p.applyMatrix4(m);
      pack(skins, ((k * FACE.h + j) * wide + f * FACE.w + c) * 2, at(p.x, p.y, p.z, n.x, n.y, n.z));
    }
  });

  const yards = dockYards(layout);
  const round = yards.map((y) => worldBounds(y.frame, y.rect));
  const [x0, z0] = [Math.min(...round.map((r) => r.minX)) - 4, Math.min(...round.map((r) => r.minZ)) - 4];
  const [w, d] = [Math.ceil((Math.max(...round.map((r) => r.maxX)) + 4 - x0) / STEP), Math.ceil((Math.max(...round.map((r) => r.maxZ)) + 4 - z0) / STEP)];
  const floor = new Uint8Array(w * d * 2);
  for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) {
    const [x, z] = [x0 + (i + 0.5) * STEP, z0 + (j + 0.5) * STEP];
    const o = (j * w + i) * 2;
    if (yards.some((y) => inPlanRect(y.frame, y.rect, x, z, 1.49))) pack(floor, o, at(x, CURB_H + 0.02, z, 0, 1, 0));
    else floor[o + 1] = 255;
  }
  const out: DockLight = { boxes: sheet(skins, wide, FACE.h * Math.max(1, boxes.length)), row, ground: sheet(floor, w, d), rect: [x0, z0, w * STEP, d * STEP], at };
  cache.set(layout, out);
  return out;
}

const TINT = `vec3( ${SODIUM.map((v) => v.toFixed(2)).join(', ')} )`;
/** Before aomap_fragment: `sheet` (light, sky) onto what the lamps and the sky send a surface. */
export const DOCK_LIGHT = (sheet: string): string => /* glsl */ `
{
  vec2 dock = ${sheet};
  float about = dock.y * mix( 1.0, ${DIM.toFixed(2)} * dock.y, uDockNight );
#ifdef STANDARD
  reflectedLight.indirectDiffuse *= about;
  reflectedLight.indirectSpecular *= about;
  vec3 paint = material.diffuseColor;
#else
  // Software combines sky and sun in the vertex lighting, with no PBR material.
  reflectedLight.directDiffuse *= about;
  vec3 paint = diffuseColor.rgb;
#endif
  reflectedLight.directDiffuse += uDockNight * dock.x * dock.x * ${FULL.toFixed(2)} * ${TINT} * BRDF_Lambert( paint );
}
#include <aomap_fragment>`;

/** In a box's vertex shader: where its corner lies in the boxes' sheet (`aBoxRow` its row, `rows` how many there are). */
export const BOX_SHEET_UV = (): string => /* glsl */ `
{
  vec3 way = abs( normal );
  float face = way.y > 0.5 ? 4.0 : way.x > way.z ? ( normal.x > 0.0 ? 1.0 : 0.0 ) : ( normal.z > 0.0 ? 3.0 : 2.0 );
  vec2 on = ( face > 3.5 ? position.zx : face < 1.5 ? position.zy : position.xy ) / ( face > 3.5 ? vec2( ${CONTAINER.len.toFixed(2)}, ${CONTAINER.wid.toFixed(2)} ) : face < 1.5 ? vec2( ${CONTAINER.len.toFixed(2)}, ${CONTAINER.h.toFixed(2)} ) : vec2( ${CONTAINER.wid.toFixed(2)}, ${CONTAINER.h.toFixed(2)} ) );
  on += vec2( 0.5, face > 3.5 ? 0.5 : 0.0 );
  on = clamp( on * vec2( ${FACE.w}.0, ${FACE.h}.0 ), vec2( 0.5 ), vec2( ${FACE.w}.0, ${FACE.h}.0 ) - 0.5 );
  vBoxSheet = ( vec2( face * ${FACE.w}.0, aBoxRow * ${FACE.h}.0 ) + on ) / uBoxSheet;
}`;
