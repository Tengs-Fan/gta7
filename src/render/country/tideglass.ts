// TIDEGLASS, the ocean science pavilion on Cedar Harbour's south shore: a working model of the tide. A geodesic globe of
// glass floats on a pool in the cup of a breaking wave, and a pearl of a moon rolls round it on a tilted ring once in four
// minutes. After dark the globe holds a luminous sea whose surface swells towards the moon and away from it, as the
// real one's does, with a whale and her calf swimming in it. Sea stars sit on the twelve points where five struts meet, a
// whale's flukes rise from the wave over the door, and the name stands under the crest to the west and to the bridge.
//
// Four draws: the globe with its pool, the shell (all that is metal, stone or timber), the gallery's windows, and the
// lights with the moon. Everything is opaque; what one sees behind glass is worked out in the shaders. Lengths are in
// metres from the middle of the building on the pavement. An angle `a` is 0 at the door (west) and grows to the right as
// one faces the wall from outside: south at a quarter turn, east at a half, north at minus a quarter.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../../core/rng';
import { GALLERY as ROOM } from '../../world/country/tideglass';
import { NIGHT_HASH, patchBuildingFog } from '../city/facadeShader';
import { tube } from '../city/parks';
import { GeoBuilder, type RGB } from '../geo';
import { canvas, toTexture } from '../textures/misc';
import type { CountryView } from './index';
import { face, tri, type V } from './parts';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

/** The drum's wall, which the caller's collider follows, and the glass set back in it. */
const WALL = 25;
const GLASS = 24.72;
/** Windows round the drum; the portal takes the three at the door. */
export const BAYS = 48;
const BAY = TAU / BAYS;
const PORTAL = 1.5 * BAY;
/** Heights: the windows' sill and head, the foot of the wave, the terrace behind it and the pool. */
const SILL = 0.45;
const HEAD = 5.15;
const BROW = 5.5;
const TERRACE = 9.2;
const POOL = 9.3;

const GLOBE = { y: 26, r: 20 } as const;
/** Each of the icosahedron's edges is cut into this many struts. */
const FREQUENCY = 8;

/** The moon's ring: its tilt, its middle line, and seconds to a turn (a whole number of them in a day, for the clock wraps daily). */
export const RING = { tilt: 24 * DEG, r: 23.95, seconds: 240 } as const;
const MOON = { r: 2.1, over: 2.75 } as const;

/** The shell's surfaces, in aSeed. */
const METAL = 0;
const WAVE = 1;
const COPPER = 2;
const STONE = 3;
const CEDAR = 4;
const PEARL = 5;
const STAR = 6;
const LETTER = 7;
/** The lights', likewise. */
const LAMP = 0;
const ORBIT = 1;
const PEARL_MOON = 2;
const NAME = 3;
/** The gallery's: 0 to 7 are the painted rooms. */
const LOBBY = 8;
const DECAL = 10;

const BRONZE: RGB = [0.34, 0.2, 0.085];
const STEEL: RGB = [0.12, 0.15, 0.16];
const BASALT: RGB = [0.075, 0.085, 0.09];
const PALE: RGB = [0.62, 0.66, 0.63];
const CORAL: RGB = [0.8, 0.17, 0.09];
const VIOLET: RGB = [0.34, 0.12, 0.4];
const AQUA: RGB = [0.12, 0.85, 0.82];
const AMBER: RGB = [1, 0.55, 0.22];
const IVORY: RGB = [1, 0.88, 0.68];

const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
const blend = (a: RGB, b: RGB, k: number): RGB => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
const smooth = (a: number, b: number, v: number): number => {
  const k = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V, to = 1): V => {
  const k = to / (Math.hypot(a[0], a[1], a[2]) || 1);
  return [a[0] * k, a[1] * k, a[2] * k];
};

/** A point by its angle, its distance from an axis and its height along it. */
type Turn = (a: number, r: number, h: number) => V;
const round: Turn = (a, r, h) => [-r * Math.cos(a), h, r * Math.sin(a)];

const CORE: V = [0, GLOBE.y, 0];
/** The ring's axes: up its slope to the north-west, where both the bridge and the door see it open; level across it; and square to both. */
const HIGH: V = [-Math.SQRT1_2 * Math.cos(RING.tilt), Math.sin(RING.tilt), -Math.SQRT1_2 * Math.cos(RING.tilt)];
const ACROSS: V = [-Math.SQRT1_2, 0, Math.SQRT1_2];
const AXIS: V = cross(HIGH, ACROSS);
const orbit: Turn = (a, r, h) => add(add(add(CORE, HIGH, r * Math.cos(a)), ACROSS, r * Math.sin(a)), AXIS, h);

/**
 * A profile of [distance, height] carried round an axis from a0 to a1 in n flats. It faces out where the profile climbs, up
 * where it goes in, in where it falls and down where it goes out. Its uv are the angle and the way along the profile (m).
 */
function revolve(g: GeoBuilder, turn: Turn, profile: ReadonlyArray<readonly [number, number]>, a0: number, a1: number, n: number, color: RGB): void {
  let run = 0;
  for (let j = 0; j + 1 < profile.length; j++) {
    const [[r0, h0], [r1, h1]] = [profile[j]!, profile[j + 1]!];
    const next = run + Math.hypot(r1 - r0, h1 - h0);
    for (let i = 0; i < n; i++) {
      const [a, b] = [mix(a0, a1, i / n), mix(a0, a1, (i + 1) / n)];
      g.quad(...turn(a, r0, h0), ...turn(b, r0, h0), ...turn(b, r1, h1), ...turn(a, r1, h1), [a, run, b, run, b, next, a, next], color);
    }
    run = next;
  }
}

interface Sheet {
  readonly at: (u: number, v: number) => V;
  /** From, to, and in how many steps. */
  readonly u: readonly [number, number, number];
  readonly v: readonly [number, number, number];
  readonly color: (u: number, v: number) => RGB;
  readonly plan: (u: number, v: number) => readonly [number, number];
  readonly part: number;
  /** Seen from the side where u runs to the left. */
  readonly flip?: boolean;
}

/** A smooth surface, its normals its own, so that it closes on itself without a crease. */
function sheet({ at, u: [u0, u1, nu], v: [v0, v1, nv], color, plan, part, flip = false }: Sheet): THREE.BufferGeometry {
  const [pos, nrm, uv, col, seed, idx]: [number[], number[], number[], number[], number[], number[]] = [[], [], [], [], [], []];
  const [eu, ev] = [(u1 - u0) * 1e-3, (v1 - v0) * 1e-3];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const [u, v] = [mix(u0, u1, i / nu), mix(v0, v1, j / nv)];
    const du = add(at(u + eu, v), at(u - eu, v), -1);
    const dv = add(at(u, Math.min(v1, v + ev)), at(u, Math.max(v0, v - ev)), -1);
    pos.push(...at(u, v));
    nrm.push(...unit(cross(du, dv), flip ? -1 : 1));
    uv.push(...plan(u, v));
    col.push(...color(u, v));
    seed.push(part);
    if (i === nu || j === nv) continue;
    const p = j * (nu + 1) + i;
    const [a, b, c, d] = [p, p + 1, p + nu + 2, p + nu + 1];
    if (flip) idx.push(a, c, b, a, d, c);
    else idx.push(a, b, c, a, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
  g.setIndex(idx);
  return g;
}

/** An upright bar on the drum, w wide between two radii: its face, its sides and its top. */
function upright(g: GeoBuilder, a: number, w: number, r0: number, r1: number, y0: number, y1: number, color: RGB): void {
  const [l, r] = [a - w / 2 / r1, a + w / 2 / r1];
  const uv = [0, 0, 1, 0, 1, 1, 0, 1];
  g.quad(...round(l, r1, y0), ...round(r, r1, y0), ...round(r, r1, y1), ...round(l, r1, y1), uv, color);
  g.quad(...round(l, r0, y0), ...round(l, r1, y0), ...round(l, r1, y1), ...round(l, r0, y1), uv, color);
  g.quad(...round(r, r1, y0), ...round(r, r0, y0), ...round(r, r0, y1), ...round(r, r1, y1), uv, color);
  g.quad(...round(l, r1, y1), ...round(r, r1, y1), ...round(r, r0, y1), ...round(l, r0, y1), uv, color);
}

// ---------------------------------------------------------------------------
// The globe

/** The icosahedron on its point: its top, five above the middle (one over the door), five below between them, its foot. */
const POINTS: readonly V[] = [
  [0, 1, 0],
  ...[1, -1].flatMap((side) => Array.from({ length: 5 }, (_, i) => round((i * 72 + (side < 0 ? 36 : 0)) * DEG, 2 / Math.sqrt(5), side / Math.sqrt(5)))),
  [0, -1, 0],
];
const FACES: ReadonlyArray<readonly [number, number, number]> = Array.from({ length: 5 }, (_, i) => {
  const j = (i + 1) % 5;
  return [[0, 1 + i, 1 + j], [1 + i, 6 + i, 1 + j], [6 + i, 6 + j, 1 + j], [11, 6 + j, 6 + i]] as const;
}).flat();

/** The globe's panes with the pool it stands in, and the struts between the panes, which go to the shell. */
function globe(shell: GeoBuilder): THREE.BufferGeometry {
  const [pos, nrm, bary, cell]: [number[], number[], number[], number[]] = [[], [], [], []];
  const pane = (p: readonly [V, V, V], n: V, c: V) => p.forEach((q, k) => {
    pos.push(...q);
    nrm.push(...n);
    bary.push(k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0);
    cell.push(...c);
  });
  // Some facets straddle the roof pool. Stop the submerged tips and their heavy
  // struts above the projection ceiling, including the underside of each ridge.
  const overHall = (p: V): V => [p[0], Math.max(p[1], ROOM.ceiling + 0.12), p[2]];
  const edges = new Set<string>();
  const key = (p: V) => p.map((v) => Math.round(v * 1e3)).join();
  const strut = (a: V, b: V, main: boolean) => {
    const [ka, kb] = [key(a), key(b)];
    const id = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
    if (edges.has(id)) return;
    edges.add(id);
    // A ridge along the joint: two faces, for its back is against the glass. The icosahedron's own edges are the heavier.
    const [half, rise] = main ? [0.2, 0.26] : [0.12, 0.15];
    const mid = unit(add(a, b));
    const side = unit(cross(add(b, a, -1), mid));
    const [ra, rb] = [unit(a, GLOBE.r + rise), unit(b, GLOBE.r + rise)];
    for (const s of [-1, 1]) {
      const [fa, fb] = [add(unit(a, GLOBE.r - 0.03), side, s * half), add(unit(b, GLOBE.r - 0.03), side, s * half)];
      face(shell, overHall(add(CORE, fa)), overHall(add(CORE, fb)), overHall(add(CORE, rb)), overHall(add(CORE, ra)), add(mid, side, s), PALE);
    }
  };
  shell.seed = PEARL;
  for (const [A, B, C] of FACES) {
    const at = (i: number, j: number): V => unit(add(add([0, 0, 0], POINTS[A]!, FREQUENCY - i - j), add(add([0, 0, 0], POINTS[B]!, i), POINTS[C]!, j)));
    const put = (ij: ReadonlyArray<readonly [number, number]>) => {
      const dirs = ij.map(([i, j]) => at(i, j)) as unknown as readonly [V, V, V];
      const p = dirs.map((d) => add(CORE, d, GLOBE.r)) as unknown as readonly [V, V, V];
      // What lies under the pool is not built.
      if (Math.max(p[0][1], p[1][1], p[2][1]) < POOL - 0.3) return;
      const c = unit(add(add(dirs[0], dirs[1]), dirs[2]));
      pane([overHall(p[0]), overHall(p[1]), overHall(p[2])], c, c);
      for (let k = 0; k < 3; k++) {
        const [[i0, j0], [i1, j1]] = [ij[k]!, ij[(k + 1) % 3]!];
        const main = (i0 === 0 && i1 === 0) || (j0 === 0 && j1 === 0) || (i0 + j0 === FREQUENCY && i1 + j1 === FREQUENCY);
        strut(dirs[k]!, dirs[(k + 1) % 3]!, main);
      }
    };
    for (let i = 0; i < FREQUENCY; i++) for (let j = 0; i + j < FREQUENCY; j++) {
      put([[i, j], [i + 1, j], [i, j + 1]]);
      if (i + j + 1 < FREQUENCY) put([[i + 1, j], [i + 1, j + 1], [i, j + 1]]);
    }
  }
  // The pool: panes that belong to no part of the globe.
  const n = 48;
  for (let k = 0; k < n; k++) {
    const [a, b] = [(k / n) * TAU, ((k + 1) / n) * TAU];
    const [p, q, r, s] = [round(a, 20.75, POOL), round(b, 20.75, POOL), round(b, 10.4, POOL), round(a, 10.4, POOL)];
    pane([p, q, r], [0, 1, 0], [0, 0, 0]);
    pane([p, r, s], [0, 1, 0], [0, 0, 0]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('aBary', new THREE.Float32BufferAttribute(bary, 3));
  g.setAttribute('aCell', new THREE.Float32BufferAttribute(cell, 3));
  return g;
}

/** A sea star on each point where only five struts meet, an arm along each. */
function seaStars(g: GeoBuilder): void {
  g.seed = STAR;
  POINTS.slice(0, 11).forEach((d, k) => {
    const color = k % 3 === 2 ? VIOLET : CORAL;
    const [dark, foot] = [blend(color, [0.05, 0.02, 0.04], 0.35), blend(color, [0, 0, 0], 0.6)];
    for (const to of POINTS.filter((p) => Math.abs(dot(p, d) - 1 / Math.sqrt(5)) < 0.01)) {
      const t = unit(add(to, d, -dot(to, d)));
      const s = cross(d, t);
      const on = (x: number, y: number, h: number): V => add(CORE, unit(add(add(unit(d, GLOBE.r), t, x), s, y), GLOBE.r + h));
      const [heart, ridge, tip] = [on(0, 0, 0.85), on(1.35, 0, 0.64), on(2.85, 0, 0.34)];
      for (const side of [-1, 1]) {
        const tone = side < 0 ? color : dark;
        const [valley, shoulder] = [on(0.72, 0.523 * side, 0.32), on(1.5, 0.36 * side, 0.32)];
        tri(g, heart, valley, ridge, d, tone);
        tri(g, valley, shoulder, ridge, d, tone);
        tri(g, shoulder, tip, ridge, d, tone);
        const out: V = [s[0] * side, s[1] * side, s[2] * side];
        face(g, valley, shoulder, on(1.5, 0.36 * side, -0.05), on(0.72, 0.523 * side, -0.05), out, foot);
        face(g, shoulder, tip, on(2.85, 0, -0.05), on(1.5, 0.36 * side, -0.05), out, foot);
      }
    }
  });
}

// ---------------------------------------------------------------------------
// The wave

/** Seven crests go round the building, one over the door: 0 in the troughs, 1 at a crest. */
const crest = (a: number): number => (0.5 + 0.5 * Math.cos(7 * a)) ** 1.5;
const crestTop = (a: number): number => 10 + 3 * crest(a);
/** How far (radians) a crest leans over the way it runs. */
const LEAN = 0.11;
const LIP = 28.4;

/** The wave's face from the drum (t = 0) to its lip (t = 1), hollow as a breaker is. */
function breaker(a: number, t: number): V {
  return round(a + LEAN * crest(a) * t ** 3, WALL + (LIP - WALL) * t ** 2.2, BROW + (crestTop(a) - BROW) * t);
}

/** Its back, from the lip (k = 0) down to the terrace (k = 1). */
function wake(a: number, k: number): V {
  return round(a + LEAN * crest(a) * (1 - k) ** 2, 24.3 + (LIP - 0.28 - 24.3) * (1 - k) ** 1.6, TERRACE + (crestTop(a) - TERRACE) * (1 - k));
}

function wave(): THREE.BufferGeometry[] {
  const n = 140;
  const [deep, green, foam]: RGB[] = [[0.018, 0.1, 0.125], [0.03, 0.27, 0.29], [0.7, 0.78, 0.74]];
  // The scales are a whole number round, so that they meet.
  const plan = (at: (u: number, v: number) => V) => (u: number, v: number) => [(u / TAU) * 172, at(u, v)[1] - BROW] as const;
  const lip = (a: number, k: number): V => {
    const [p, q] = [breaker(a, 1), wake(a, 0)];
    return add(p, add(q, p, -1), k);
  };
  return [
    sheet({ at: breaker, u: [0, TAU, n], v: [0, 1, 8], color: (_, t) => (t > 0.99 ? foam : blend(deep!, green!, t)), plan: plan(breaker), part: WAVE }),
    sheet({ at: lip, u: [0, TAU, n], v: [0, 1, 1], color: () => foam!, plan: () => [0, 0], part: PEARL }),
    sheet({ at: wake, u: [0, TAU, n], v: [0, 1, 3], color: () => green!, plan: plan(wake), part: METAL }),
  ];
}

/** A whale's flukes from behind, half of them: out from the middle, the leading edge and the trailing one (m). */
const FLUKE = [
  [0, 0, 3.4], [1.2, 0.3, 4.3], [2.5, 1.3, 4.75], [4.2, 2.5, 4.8], [5.9, 3.2, 4.4], [7, 3.3, 3.8], [7.8, 2.85, 3.1],
] as const;

/** The flukes' edges a share `k` of the way out to a tip. */
function flukeAt(k: number): readonly [number, number, number] {
  const x = Math.min(1, Math.max(0, k)) * (FLUKE.length - 1);
  const i = Math.min(FLUKE.length - 2, Math.floor(x));
  const [p, q, f] = [FLUKE[i]!, FLUKE[i + 1]!, x - i];
  return [mix(p[0], q[0], f), mix(p[1], q[1], f), mix(p[2], q[2], f)];
}

/** A whale going down behind the crest over the door: her tail stock and her flukes, bent back at the tips. */
function whaleTail(): THREE.BufferGeometry[] {
  const [base, r] = [14.2, 25.4];
  const [skin, edge]: RGB[] = [[0.3, 0.13, 0.06], [0.5, 0.27, 0.13]];
  const flukes = (side: 1 | -1) => sheet({
    at: (s, t) => {
      const k = Math.min(1, Math.abs(s));
      const [x, lead, trail] = flukeAt(k);
      const thick = 0.84 * (1 - k * k) * Math.sqrt(Math.max(0, t * (1 - t)));
      return [-(r + 1.5 * k * k - 0.35 * t * k + side * thick), base + mix(lead, trail, t), Math.sign(s) * x];
    },
    u: [-1, 1, 24], v: [0, 1, 6], color: (s, t) => blend(skin!, edge!, smooth(0.6, 1, t) * 0.8 + 0.2 * Math.abs(s)), plan: (s, t) => [s * 7.8, t * 4], part: COPPER, flip: side < 0,
  });
  const stock = sheet({
    // (Its foot is within the thickness of the wave, which is hollow to both sides here.)
    at: (turn, k) => [-(r + 0.22 * (1 - k) + mix(0.7, 0.3, k) * Math.cos(turn)), 10.4 + 4.8 * k, mix(1.3, 0.6, k ** 0.8) * Math.sin(turn)],
    u: [0, TAU, 14], v: [0, 1, 6], color: () => skin!, plan: (turn, k) => [turn, k * 5], part: COPPER,
  });
  return [flukes(1), flukes(-1), stock];
}

// ---------------------------------------------------------------------------
// The name

type Stroke = ReadonlyArray<readonly [number, number]>;
/** How broad a letter's strokes are, letters being 1 tall, and half of that. */
const BROAD = 0.21;
const H = BROAD / 2;

const bow = (cx: number, cy: number, rx: number, ry: number, from: number, to: number, n: number): Stroke =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = mix(from, to, i / n) * DEG;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)] as const;
  });
/** A level stroke with the sea's swell in it. */
const swell = (x0: number, x1: number, y: number, n = 8): Stroke => Array.from({ length: n + 1 }, (_, i) => [mix(x0, x1, i / n), y + 0.028 * Math.sin((i / n) * TAU)] as const);

/** The name's own letters, each strokes of one breadth: the I has the moon for its dot, and the E, the L and the A have the tide's swell. */
const GLYPHS: Readonly<Record<string, { w: number; strokes: readonly Stroke[] }>> = {
  T: { w: 0.8, strokes: [[[0, 1 - H], [0.8, 1 - H]], [[0.4, 0], [0.4, 1 - H]]] },
  I: { w: BROAD + 0.04, strokes: [[[H + 0.02, 0], [H + 0.02, 0.66]], bow(H + 0.02, 0.875, 0.0625, 0.0625, 0, 360, 12)] },
  D: { w: 0.83, strokes: [[[H, 0], [H, 1]], [[H, 1 - H], ...bow(0.33, 0.5, 0.395, 0.395, 90, -90, 12), [H, H]]] },
  E: { w: 0.72, strokes: [[[H, 0], [H, 1]], swell(H, 0.72, 1 - H), swell(H, 0.62, 0.5), swell(H, 0.72, H)] },
  G: { w: 1, strokes: [bow(0.5, 0.5, 0.395, 0.395, 48, 356, 15), [[0.52, 0.47], [1, 0.47]]] },
  L: { w: 0.68, strokes: [[[H, 0], [H, 1]], swell(H, 0.68, H)] },
  A: { w: 0.84, strokes: [[[H, 0], ...bow(0.42, 0.58, 0.315, 0.315, 180, 0, 12), [0.84 - H, 0]], swell(H, 0.84 - H, 0.34)] },
  S: { w: 0.8, strokes: [[...bow(0.4, 0.6975, 0.295, 0.1975, 28, 270, 11), ...bow(0.4, 0.3025, 0.295, 0.1975, 90, -152, 11).slice(1)]] },
};

/** The name in raised letters round the building, its middle at angle `mid`: faces to the lights, the rest and its rails to the shell. */
function nameSign(shell: GeoBuilder, lights: GeoBuilder, mid: number): void {
  const [tall, foot, back, deep, gap] = [2.7, 6.15, 27.25, 0.36, 0.16];
  const word = [...'TIDEGLASS'].map((c) => GLYPHS[c]!);
  const total = word.reduce((sum, l) => sum + l.w, 0) + gap * (word.length - 1);
  shell.seed = LETTER;
  lights.seed = NAME;
  let x = -total / 2;
  for (const { w, strokes } of word) {
    const a = mid + ((x + w / 2) * tall) / back;
    const [o, right, out] = [round(a, back, foot), [Math.sin(a), 0, Math.cos(a)] as V, [-Math.cos(a), 0, Math.sin(a)] as V];
    const at = (p: readonly [number, number], d: number): V => add(add(add(o, right, (p[0] - w / 2) * tall), [0, 1, 0], p[1] * tall), out, d);
    for (const s of strokes) {
      // The stroke's two edges, square to the way it runs.
      const edges = s.map((p, i) => {
        const [q, r] = [s[Math.max(0, i - 1)]!, s[Math.min(s.length - 1, i + 1)]!];
        const l = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1;
        // The closed ring of the dot runs on through its first point.
        const [tx, ty] = s.length === 13 && w < 0.3 ? [-(p[1] - 0.875) / 0.0625, (p[0] - H - 0.02) / 0.0625] : [(r[0] - q[0]) / l, (r[1] - q[1]) / l];
        const half = s.length === 13 && w < 0.3 ? 0.0625 : H;
        return [[p[0] - ty * half, p[1] + tx * half], [p[0] + ty * half, p[1] - tx * half], [tx, ty]] as const;
      });
      for (let i = 0; i + 1 < edges.length; i++) {
        const [[l0, r0, t0], [l1, r1]] = [edges[i]!, edges[i + 1]!];
        const u = (x + s[i]![0] + total / 2) / total;
        // Wound from an edge that has some length: the dot's inner edge is a point.
        face(lights, at(r0, deep), at(r1, deep), at(l1, deep), at(l0, deep), out, IVORY, [u, 0, u, 0, u, 1, u, 1]);
        face(shell, at(r1, 0), at(r0, 0), at(l0, 0), at(l1, 0), [-out[0], 0, -out[2]], CORAL);
        for (const [p, q, side] of [[l0, l1, 1], [r0, r1, -1]] as const) {
          if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-3) continue;
          face(shell, at(p, 0), at(q, 0), at(q, deep), at(p, deep), add([0, t0[0] * side, 0], right, -t0[1] * side), CORAL);
        }
      }
      for (const [i, d] of [[0, -1], [edges.length - 1, 1]] as const) {
        const [l, r, t] = edges[i]!;
        face(shell, at(l, 0), at(r, 0), at(r, deep), at(l, deep), add([0, t[1] * d, 0], right, t[0] * d), CORAL);
      }
    }
    x += w + gap;
  }
  // Two rails carry the letters, on arms from the wave.
  shell.seed = METAL;
  const reach = (total * tall) / 2 / back;
  for (const y of [6.85, 8.25]) {
    for (let i = 0; i < 16; i++) tube(shell, round(mid + reach * (i / 8 - 1), back - 0.05, y), round(mid + reach * ((i + 1) / 8 - 1), back - 0.05, y), 0.06, 0.06, 4, STEEL);
    for (let i = 0; i <= 8; i++) tube(shell, round(mid + reach * 0.98 * (i / 4 - 1), WALL, y), round(mid + reach * 0.98 * (i / 4 - 1), back, y), 0.05, 0.05, 4, STEEL);
  }
}

// ---------------------------------------------------------------------------
// The drum, the door, the ring

function drum(shell: GeoBuilder, gallery: GeoBuilder): void {
  // Stone to the sill, the head over the windows, the terrace and the pool's kerb.
  shell.seed = STONE;
  const around = [PORTAL, TAU - PORTAL] as const;
  revolve(shell, round, [[WALL, 0], [WALL, SILL], [GLASS - 0.02, SILL]], ...around, (BAYS - 3) * 3, BASALT);
  revolve(shell, round, [[WALL, 0], [WALL, 0.06], [GLASS - 0.02, 0.06]], -PORTAL, PORTAL, 9, BASALT);
  revolve(shell, round, [[24.5, TERRACE], [21.2, TERRACE], [21.2, 9.65], [20.6, 9.65], [20.6, TERRACE]], 0, TAU, 72, [0.3, 0.32, 0.31]);
  shell.seed = METAL;
  revolve(shell, round, [[GLASS - 0.02, HEAD], [WALL, HEAD], [WALL, BROW]], 0, TAU, BAYS * 3, STEEL);
  revolve(shell, round, [[GLASS - 0.02, 3.9], [24.88, 3.9], [24.88, 4], [GLASS - 0.02, 4]], ...around, BAYS - 3, BRONZE);

  const rooms = [0, 5, 1, 3, 0, 6, 2, 4];
  for (let k = 2; k <= BAYS - 2; k++) {
    // The windows by the door look into the hall.
    gallery.seed = k <= 3 || k >= BAYS - 3 ? 7 : rooms[k % rooms.length]!;
    for (let i = 0; i < 3; i++) {
      const [a, b] = [(k - 0.5 + i / 3) * BAY, (k - 0.5 + (i + 1) / 3) * BAY];
      gallery.quad(...round(a, GLASS, SILL), ...round(b, GLASS, SILL), ...round(b, GLASS, HEAD), ...round(a, GLASS, HEAD), [i / 3, 0, (i + 1) / 3, 0, (i + 1) / 3, 1, i / 3, 1]);
    }
    if (k > 2) upright(shell, (k - 0.5) * BAY, 0.14, GLASS - 0.02, WALL, SILL, HEAD, BRONZE);
  }
  // The central two pairs slide behind the sidelights. Keep their transom over a clear entry.
  gallery.seed = LOBBY;
  const jamb = ROOM.doorAngle;
  const cut = [-PORTAL, -(PORTAL + jamb) / 2, -jamb, 0, jamb, (PORTAL + jamb) / 2, PORTAL];
  for (let i = 1; i < cut.length; i++) {
    const a = cut[i - 1]!, b = cut[i]!;
    const foot = a >= -jamb && b <= jamb ? ROOM.lintel : 0.06;
    const u = (a + PORTAL) / (2 * PORTAL), v = (b + PORTAL) / (2 * PORTAL), h = (foot - 0.06) / (HEAD - 0.06);
    gallery.quad(...round(a, GLASS, foot), ...round(b, GLASS, foot), ...round(b, GLASS, HEAD), ...round(a, GLASS, HEAD), [u, h, v, h, v, 1, u, 1]);
  }
}

/** Where a pixel of the art lies on its texture. */
const ART = { w: 2048, h: 1664 } as const;
const artUv = (x: number, y: number): readonly [number, number] => [x / ART.w, 1 - y / ART.h];

function entrance(shell: GeoBuilder, gallery: GeoBuilder, lights: GeoBuilder): void {
  // Bronze jambs and two low path lights leave a clear walk from the street.
  shell.seed = METAL;
  for (const s of [-1, 1]) {
    upright(shell, s * (PORTAL - 0.26 / WALL), 0.5, 24.4, WALL, 0.06, HEAD, BRONZE);
    // (The post by the doors stops for the line of words over them.)
    for (const [m, y0, y1] of [[2.3, 3.4, HEAD], [3.55, 0.06, HEAD]] as const) upright(shell, (s * m) / WALL, 0.12, GLASS - 0.02, WALL, y0, y1, BRONZE);
    const { radius, height, distance, offset } = ROOM.post;
    const at = (y: number): V => [-distance, y, s * offset];
    tube(shell, at(0), at(height - 0.13), radius, radius, 12, STEEL);
    tube(lights, at(height - 0.13), at(height - 0.034), radius, radius, 12, AMBER);
    tube(shell, at(height - 0.034), at(height), radius, 0.001, 12, BRONZE);
    const a = s * PORTAL, b = s * ROOM.doorAngle;
    revolve(shell, round, [[GLASS - 0.02, 0.06], [24.9, 0.06], [24.9, 0.3], [GLASS - 0.02, 0.3]], Math.min(a, b), Math.max(a, b), 3, BRONZE);
    upright(shell, b, 0.12, ROOM.wall - 0.04, WALL, 0.06, ROOM.lintel, BRONZE);
  }
  revolve(shell, round, [[ROOM.wall - 0.04, ROOM.lintel], [WALL, ROOM.lintel]], -ROOM.doorAngle, ROOM.doorAngle, 5, BRONZE);
  revolve(shell, round, [[GLASS - 0.02, 2.9], [24.94, 2.9], [24.94, 3.4], [GLASS - 0.02, 3.4]], -PORTAL, PORTAL, 9, BASALT);

  // What the place is, in both languages, and its medallion: the flukes, the tide and a star.
  gallery.seed = DECAL;
  const [[u0, v0], [u1, v1]] = [artUv(0, ART.h), artUv(ART.w, ART.h - 128)];
  const wide = 3.2 / WALL;
  for (let i = 0; i < 8; i++) {
    const [a, b] = [mix(-wide, wide, i / 8), mix(-wide, wide, (i + 1) / 8)];
    const [u, w] = [mix(u0, u1, i / 8), mix(u0, u1, (i + 1) / 8)];
    gallery.quad(...round(a, 24.96, 2.95), ...round(b, 24.96, 2.95), ...round(b, 24.96, 3.35), ...round(a, 24.96, 3.35), [u, v0, w, v0, w, v1, u, v1]);
  }
  const [disc, high] = [0.8, 4.27];
  const rim = (k: number, r: number, x = -24.93): V => [x, high + Math.sin((k / 28) * TAU) * r, Math.cos((k / 28) * TAU) * r];
  const spot = (k: number): readonly [number, number] => artUv(1280 + Math.cos((k / 28) * TAU) * 250, 1280 - Math.sin((k / 28) * TAU) * 250);
  for (let k = 0; k < 28; k++) {
    gallery.tri(-24.93, high, 0, ...rim(k, disc), ...rim(k + 1, disc), [...artUv(1280, 1280), ...spot(k), ...spot(k + 1)]);
    tube(shell, rim(k, disc, -24.92), rim(k + 1, disc, -24.92), 0.045, 0.045, 4, BRONZE);
  }

  // A crescent of cedar over the step, with lamps in it.
  const [half, n, y0, y1] = [13 * DEG, 14, 5.16, 5.44];
  const front = (a: number) => 28.9 - 1.6 * (a / half) ** 2;
  for (let i = 0; i < n; i++) {
    const [a, b] = [mix(-half, half, i / n), mix(-half, half, (i + 1) / n)];
    const uv = [a, 0, b, 0, b, 3.5, a, 3.5];
    shell.seed = CEDAR;
    shell.quad(...round(a, WALL, y0), ...round(b, WALL, y0), ...round(b, front(b), y0), ...round(a, front(a), y0), uv, [0.42, 0.21, 0.095]);
    shell.seed = METAL;
    shell.quad(...round(a, front(a), y0), ...round(b, front(b), y0), ...round(b, front(b), y1), ...round(a, front(a), y1), uv, BRONZE);
    shell.quad(...round(a, front(a), y1), ...round(b, front(b), y1), ...round(b, WALL, y1), ...round(a, WALL, y1), uv, STEEL);
    // A line of light along the edge, just clear of the bronze.
    lights.seed = LAMP;
    lights.quad(...round(a, front(a) + 0.012, y0 + 0.04), ...round(b, front(b) + 0.012, y0 + 0.04), ...round(b, front(b) + 0.012, y0 + 0.1), ...round(a, front(a) + 0.012, y0 + 0.1), [0, 0, 1, 0, 1, 1, 0, 1], AMBER);
  }
  for (const s of [-1, 1]) {
    const a = s * half;
    face(shell, round(a, WALL, y0), round(a, front(a), y0), round(a, front(a), y1), round(a, WALL, y1), [Math.sin(a) * s, 0, Math.cos(a) * s], BRONZE);
  }
  for (const r of [26.1, 27.3]) for (let k = -3; k <= 3; k++) {
    const a = k * 3.2 * DEG;
    const w = 0.13 / r;
    lights.quad(...round(a - w, r - 0.13, y0 - 0.012), ...round(a + w, r - 0.13, y0 - 0.012), ...round(a + w, r + 0.13, y0 - 0.012), ...round(a - w, r + 0.13, y0 - 0.012), [0, 0, 1, 0, 1, 1, 0, 1], IVORY);
  }
}

/** The moon's ring with its stays, and the lights along it, along the windows' heads and under the wave's lip. */
function ringAndLights(shell: GeoBuilder, lights: GeoBuilder): void {
  shell.seed = PEARL;
  revolve(shell, orbit, [[24.7, -0.18], [24.7, 0.18], [24.4, 0.3], [23.5, 0.3], [23.2, 0.1], [23.2, -0.1], [23.5, -0.3], [24.4, -0.3], [24.7, -0.18]], 0, TAU, 96, PALE);
  for (let k = 0; k < 12; k++) {
    const a = ((k + 0.5) / 12) * TAU;
    for (const s of [-1, 1]) tube(shell, orbit(a, 23.25, 0), orbit(a, 19.6, 4.1 * s), 0.12, 0.09, 6, PALE);
  }
  lights.seed = ORBIT;
  revolve(lights, orbit, [[23.7, -0.312], [24.2, -0.312]], 0, TAU, 96, AQUA);
  revolve(lights, orbit, [[24.712, -0.07], [24.712, 0.07]], 0, TAU, 96, AQUA);

  lights.seed = LAMP;
  revolve(lights, round, [[25.02, 5.26], [25.02, 5.34]], -3 * BAY, 3 * BAY, 18, AMBER);
  revolve(lights, round, [[25.02, 5.26], [25.02, 5.34]], 3 * BAY, TAU - 3 * BAY, 126, AQUA);
  const n = 140;
  for (let i = 0; i < n; i++) {
    const [a, b] = [(i / n) * TAU, ((i + 1) / n) * TAU];
    const under = (u: number, t: number): V => {
      const p = breaker(u, t);
      return add(p, unit([p[0], -20, p[2]]), 0.07);
    };
    // Coral over the door, the sea's colour everywhere else.
    const color = blend(AQUA, [1, 0.36, 0.2], smooth(0.72, 0.95, Math.cos((a + b) / 2)));
    lights.quad(...under(a, 0.945), ...under(b, 0.945), ...under(b, 0.972), ...under(a, 0.972), [0, 0, 1, 0, 1, 1, 0, 1], color);
  }

  // A mast on the top star, for the gulls and the helicopters.
  shell.seed = METAL;
  const top = GLOBE.y + GLOBE.r;
  tube(shell, [0, top + 0.6, 0], [0, top + 4, 0], 0.13, 0.05, 6, PALE);
  for (const [r0, r1, y0, y1] of [[0.02, 0.2, 3.9, 4.12], [0.2, 0.2, 4.12, 4.3], [0.2, 0.02, 4.3, 4.52]] as const) tube(lights, [0, top + y0, 0], [0, top + y1, 0], r0, r1, 8, [1, 0.3, 0.16]);
}

/** The moon at the ring's highest point, on its carriage; its place in the round is the shader's. */
function moon(lights: GeoBuilder): THREE.BufferGeometry {
  lights.seed = PEARL_MOON;
  tube(lights, orbit(0, RING.r, 0.3), orbit(0, RING.r, 0.95), 0.62, 0.4, 10, [0.05, 0.06, 0.07]);
  const g = new THREE.SphereGeometry(MOON.r, 22, 12);
  const n = g.getAttribute('position').count;
  g.translate(...orbit(0, RING.r, MOON.over));
  g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [1, 0.93, 0.8]).flat(), 3));
  g.setAttribute('aSeed', new THREE.Float32BufferAttribute(new Array<number>(n).fill(PEARL_MOON), 1));
  return g;
}

// ---------------------------------------------------------------------------
// What is painted: eight rooms behind the windows, the hall, the medallion, the whales and the line over the door

type Ctx = CanvasRenderingContext2D;

/** Draws in metres, or whatever `mw` by `mh` measures, in a frame of the canvas and nowhere else. */
function framed(ctx: Ctx, x: number, y: number, w: number, h: number, mw: number, mh: number, draw: () => void): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.translate(x, y);
  ctx.scale(w / mw, h / mh);
  draw();
  ctx.restore();
}

/** A whale swimming to the right, two units long from the snout to the notch of her flukes; `light` picks out her eye and throat. */
function whale(ctx: Ctx, x: number, y: number, k: number, skin: string, light: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.moveTo(0.98, -0.02);
  ctx.bezierCurveTo(0.9, -0.2, 0.55, -0.27, 0.2, -0.24);
  ctx.bezierCurveTo(-0.02, -0.22, -0.14, -0.21, -0.22, -0.27);
  ctx.quadraticCurveTo(-0.24, -0.17, -0.32, -0.15);
  ctx.bezierCurveTo(-0.5, -0.09, -0.65, -0.04, -0.77, -0.03);
  ctx.quadraticCurveTo(-0.86, -0.08, -1, -0.24);
  ctx.quadraticCurveTo(-0.97, -0.08, -0.9, -0.01);
  ctx.quadraticCurveTo(-0.95, 0.06, -0.96, 0.18);
  ctx.quadraticCurveTo(-0.85, 0.07, -0.77, 0.03);
  ctx.bezierCurveTo(-0.5, 0.1, -0.2, 0.22, 0.15, 0.24);
  ctx.bezierCurveTo(0.55, 0.27, 0.92, 0.2, 0.98, -0.02);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0.42, 0.14);
  ctx.quadraticCurveTo(0.26, 0.42, -0.04, 0.5);
  ctx.quadraticCurveTo(0.08, 0.3, 0.2, 0.15);
  ctx.fill();
  ctx.strokeStyle = light;
  ctx.fillStyle = light;
  ctx.lineWidth = 0.012;
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.moveTo(0.95 - i * 0.035, 0.03 + i * 0.03);
    ctx.quadraticCurveTo(0.6, 0.1 + i * 0.03, 0.22, 0.1 + i * 0.027);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0.62, -0.02, 0.018, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function starShape(ctx: Ctx, x: number, y: number, r: number, turn: number, color: string): void {
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineJoin = 'round';
  ctx.lineWidth = r * 0.22;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const [a, d] = [turn + (i / 10) * TAU - Math.PI / 2, i % 2 ? r * 0.34 : r];
    ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function fish(ctx: Ctx, x: number, y: number, l: number, color: string, way: 1 | -1): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, l * 0.5, l * 0.17, 0, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x - way * l * 0.36, y);
  ctx.lineTo(x - way * l * 0.68, y - l * 0.18);
  ctx.lineTo(x - way * l * 0.6, y);
  ctx.lineTo(x - way * l * 0.68, y + l * 0.18);
  ctx.fill();
  ctx.fillStyle = 'rgba(4,16,22,0.9)';
  ctx.beginPath();
  ctx.arc(x + way * l * 0.34, y - l * 0.03, l * 0.032, 0, TAU);
  ctx.fill();
}

function kelp(ctx: Ctx, rng: Rng, x: number, foot: number, tall: number, color: string): void {
  const phase = rng.range(0, TAU);
  const at = (k: number): readonly [number, number] => [x + Math.sin(phase + k * 5) * 0.12 * k, foot - tall * k];
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineWidth = 0.035;
  ctx.beginPath();
  for (let i = 0; i <= 20; i++) ctx.lineTo(...at(i / 20));
  ctx.stroke();
  for (let i = 1; i < 14; i++) {
    const [px, py] = at(i / 14);
    const s = i % 2 ? 1 : -1;
    ctx.beginPath();
    ctx.ellipse(px + s * 0.17, py - 0.07, 0.19, 0.05, -s * rng.range(0.3, 0.8), 0, TAU);
    ctx.fill();
  }
}

function jelly(ctx: Ctx, rng: Rng, x: number, y: number, r: number, bell: string, arms: string): void {
  ctx.strokeStyle = arms;
  for (let i = -4; i <= 4; i++) {
    ctx.lineWidth = r * (Math.abs(i) < 2 ? 0.1 : 0.035);
    ctx.beginPath();
    ctx.moveTo(x + (i / 5) * r, y);
    const s = rng.range(-0.4, 0.4) * r;
    ctx.bezierCurveTo(x + (i / 5) * r + s, y + r, x + (i / 6) * r - s, y + r * 1.8, x + (i / 5) * r + s * 0.6, y + r * rng.range(2.1, 3));
    ctx.stroke();
  }
  const g = ctx.createRadialGradient(x, y - r * 0.2, r * 0.1, x, y - r * 0.1, r);
  g.addColorStop(0, '#fff0dc');
  g.addColorStop(1, bell);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * 0.85, 0, Math.PI, TAU);
  ctx.quadraticCurveTo(x, y + r * 0.28, x - r, y);
  ctx.fill();
}

/** Someone looking in the other way: a dark figure `h` tall. */
function visitor(ctx: Ctx, x: number, foot: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, foot - h * 0.92, h * 0.075, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x - h * 0.13, foot - h * 0.78);
  ctx.quadraticCurveTo(x, foot - h * 0.87, x + h * 0.13, foot - h * 0.78);
  ctx.lineTo(x + h * 0.12, foot - h * 0.42);
  ctx.lineTo(x + h * 0.08, foot);
  ctx.lineTo(x + h * 0.015, foot);
  ctx.lineTo(x, foot - h * 0.4);
  ctx.lineTo(x - h * 0.015, foot);
  ctx.lineTo(x - h * 0.08, foot);
  ctx.lineTo(x - h * 0.12, foot - h * 0.42);
  ctx.fill();
}

/** A tank: light from above, shafts of it, and a floor of sand and stones. */
function tank(ctx: Ctx, rng: Rng, w: number, h: number, top: string, low: string): void {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, top);
  g.addColorStop(1, low);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 6; i++) {
    const x = rng.range(0, w);
    ctx.fillStyle = `rgba(190,255,240,${rng.range(0.04, 0.11)})`;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + rng.range(0.15, 0.4), 0);
    ctx.lineTo(x - rng.range(0.2, 0.7), h);
    ctx.lineTo(x - rng.range(0.8, 1.2), h);
    ctx.fill();
  }
  ctx.fillStyle = '#1c3a3c';
  ctx.beginPath();
  ctx.ellipse(w / 2, h + 0.1, w * 0.8, 0.5, 0, 0, TAU);
  ctx.fill();
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = `hsl(${rng.int(170, 200)},${rng.int(12, 30)}%,${rng.int(14, 27)}%)`;
    ctx.beginPath();
    ctx.ellipse(rng.range(0, w), h - rng.range(0, 0.2), rng.range(0.1, 0.4), rng.range(0.08, 0.24), 0, 0, TAU);
    ctx.fill();
  }
}

/** A warm room: slatted timber, lamps on their cords and a floor that shines. */
function hall(ctx: Ctx, rng: Rng, w: number, h: number): void {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#6d3b1c');
  g.addColorStop(0.55, '#c9823f');
  g.addColorStop(1, '#7a4522');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 0.14) {
    ctx.fillStyle = `rgba(48,20,6,${rng.range(0.12, 0.34)})`;
    ctx.fillRect(x, 0, 0.045, h - 0.75);
  }
  ctx.fillStyle = '#54402f';
  ctx.fillRect(0, h - 0.75, w, 0.75);
  ctx.fillStyle = 'rgba(255,205,140,0.2)';
  for (let i = 0; i < w * 2; i++) ctx.fillRect(rng.range(0, w), h - rng.range(0.05, 0.7), rng.range(0.3, 1), 0.02);
}

function pendant(ctx: Ctx, x: number, y: number): void {
  const g = ctx.createRadialGradient(x, y, 0.03, x, y, 0.6);
  g.addColorStop(0, 'rgba(255,238,200,0.95)');
  g.addColorStop(0.25, 'rgba(255,205,130,0.5)');
  g.addColorStop(1, 'rgba(255,170,80,0)');
  ctx.fillStyle = g;
  ctx.fillRect(x - 0.6, y - 0.6, 1.2, 1.2);
  ctx.fillStyle = '#2a1a10';
  ctx.fillRect(x - 0.008, 0, 0.016, y - 0.08);
  ctx.fillStyle = '#fff4da';
  ctx.beginPath();
  ctx.arc(x, y, 0.09, 0, TAU);
  ctx.fill();
}

function paintArt(): THREE.Texture {
  const [c, ctx] = canvas(ART.w, ART.h);
  const rng = new Rng(2462);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, ART.w, ART.h);
  const [W, T] = [(TAU * GLASS) / BAYS, HEAD - SILL];
  const rooms: Array<() => void> = [
    // The kelp forest, with rockfish.
    () => {
      tank(ctx, rng, W, T, '#3fb9a4', '#06343f');
      for (const x of [0.45, 1.05, 2.2, 2.8]) kelp(ctx, rng, x, T, rng.range(3.2, 4.5), x < 1 ? '#2c5f35' : '#4f8038');
      fish(ctx, 1.65, 1.7, 0.6, '#f0834a', 1);
      fish(ctx, 2.05, 2.75, 0.44, '#e8b04e', -1);
      fish(ctx, 1.25, 3.4, 0.5, '#d9583c', 1);
    },
    // Sea nettles.
    () => {
      tank(ctx, rng, W, T, '#1c4f9e', '#0a1238');
      jelly(ctx, rng, 1.05, 1.35, 0.46, '#ff7e52', 'rgba(255,176,130,0.75)');
      jelly(ctx, rng, 2.3, 2.2, 0.36, '#ff9a6a', 'rgba(255,196,150,0.7)');
      jelly(ctx, rng, 1.35, 3.35, 0.24, '#e86a7c', 'rgba(255,170,180,0.65)');
    },
    // A whale's skeleton of a shadow over two who look up at her.
    () => {
      tank(ctx, rng, W, T, '#2b83b4', '#071e36');
      whale(ctx, 1.62, 1.6, 1.38, '#12324a', '#8fd0de');
      visitor(ctx, 1.2, T, 1.72, '#04101a');
      visitor(ctx, 1.75, T, 1.15, '#04101a');
    },
    // The giant octopus.
    () => {
      tank(ctx, rng, W, T, '#1e7c88', '#06202e');
      ctx.strokeStyle = '#d8502f';
      ctx.lineCap = 'round';
      for (let i = 0; i < 8; i++) {
        const s = i < 4 ? -1 : 1;
        const k = (i % 4) + 1;
        ctx.lineWidth = 0.17 - k * 0.012;
        ctx.beginPath();
        ctx.moveTo(1.62 + s * 0.12, 2.5);
        ctx.bezierCurveTo(1.62 + s * 0.35 * k, 2.4 + 0.15 * k, 1.62 + s * 0.2 * k, 4.4 - 0.3 * k, 1.62 + s * (0.3 + 0.27 * k), 4.3 - 0.42 * k);
        ctx.stroke();
      }
      ctx.fillStyle = '#ee6a40';
      ctx.beginPath();
      ctx.ellipse(1.62, 1.95, 0.42, 0.62, 0.12, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ffe2b0';
      for (const x of [1.45, 1.8]) ctx.fillRect(x - 0.07, 2.33, 0.14, 0.05);
    },
    // The tide pool under glass: stars, anemones, and a child's face near it.
    () => {
      tank(ctx, rng, W, T, '#6fd0bd', '#0d4850');
      for (let i = 0; i < 7; i++) starShape(ctx, rng.range(0.4, W - 0.4), T - rng.range(0.35, 2.2), rng.range(0.16, 0.34), rng.range(0, 1), ['#ef6a3c', '#8c4b9e', '#f2a24a'][i % 3]!);
      for (let i = 0; i < 5; i++) {
        const [x, y] = [0.4 + i * 0.6, T - rng.range(0.25, 0.6)];
        ctx.strokeStyle = i % 2 ? '#a7e08c' : '#ff9fb0';
        ctx.lineWidth = 0.03;
        for (let k = 0; k < 11; k++) {
          const a = Math.PI + (k / 10) * Math.PI;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + Math.cos(a) * 0.23, y + Math.sin(a) * 0.23);
          ctx.stroke();
        }
      }
      visitor(ctx, 2.45, T, 1.25, '#06222a');
    },
    // Salmon going home.
    () => {
      tank(ctx, rng, W, T, '#53a9bb', '#0a3040');
      for (let i = 0; i < 15; i++) fish(ctx, 0.5 + ((i * 0.83) % 2.3), 0.7 + i * 0.235, rng.range(0.42, 0.62), i % 4 === 1 ? '#d9573f' : `hsl(${rng.int(185, 205)},22%,${rng.int(58, 78)}%)`, 1);
    },
    // An eagle ray, small fish keeping out of her way.
    () => {
      tank(ctx, rng, W, T, '#2560a8', '#081634');
      ctx.fillStyle = '#0f2743';
      ctx.beginPath();
      ctx.moveTo(1.62, 1.55);
      ctx.quadraticCurveTo(2.2, 1.7, 2.9, 2.35);
      ctx.quadraticCurveTo(2.1, 2.35, 1.66, 2.85);
      ctx.lineTo(1.58, 2.85);
      ctx.quadraticCurveTo(1.1, 2.35, 0.34, 2.35);
      ctx.quadraticCurveTo(1.04, 1.7, 1.62, 1.55);
      ctx.fill();
      ctx.fillRect(1.6, 2.8, 0.04, 1.2);
      ctx.fillStyle = '#9fd6e0';
      for (let i = 0; i < 24; i++) {
        ctx.beginPath();
        ctx.arc(1.62 + rng.range(-0.75, 0.75), rng.range(1.95, 2.3), 0.025, 0, TAU);
        ctx.fill();
      }
      for (let i = 0; i < 9; i++) fish(ctx, rng.range(0.4, 2.8), rng.range(3.1, 4.1), 0.2, '#ffc06a', -1);
    },
    // The hall beside the door.
    () => {
      hall(ctx, rng, W, T);
      pendant(ctx, 0.75, 1.1);
      pendant(ctx, 1.65, 1.55);
      pendant(ctx, 2.5, 1);
      ctx.fillStyle = '#134a50';
      ctx.fillRect(0.35, 2.05, 1.05, 1.5);
      whale(ctx, 0.88, 2.75, 0.42, '#a9e2da', '#134a50');
      visitor(ctx, 1.95, T - 0.25, 1.7, '#2a140a');
      visitor(ctx, 2.5, T - 0.2, 1.62, '#3a1c10');
    },
  ];
  rooms.forEach((draw, i) => framed(ctx, (i % 4) * 512, Math.floor(i / 4) * 512, 512, 512, W, T, draw));

  // The great hall behind the doors: a whale under its roof and a desk like a wave.
  const [HW, HT] = [2 * PORTAL * GLASS, HEAD - 0.06];
  framed(ctx, 0, 1024, 1024, 512, HW, HT, () => {
    hall(ctx, rng, HW, HT);
    whale(ctx, HW / 2, 1.05, 2.6, '#1d5560', '#cdeee2');
    ctx.strokeStyle = 'rgba(40,24,14,0.7)';
    ctx.lineWidth = 0.02;
    for (const x of [-1.2, 0.9]) {
      ctx.beginPath();
      ctx.moveTo(HW / 2 + x, 0);
      ctx.lineTo(HW / 2 + x, 0.75);
      ctx.stroke();
    }
    for (const x of [0.8, 2.1, HW - 2.1, HW - 0.8]) pendant(ctx, x, 1.9);
    ctx.fillStyle = '#0f5f63';
    ctx.beginPath();
    ctx.moveTo(3, HT - 0.55);
    ctx.lineTo(3, HT - 1.55);
    ctx.bezierCurveTo(4, HT - 2, 4.6, HT - 1.2, 5.4, HT - 1.6);
    ctx.quadraticCurveTo(6.2, HT - 1.95, HW - 3, HT - 1.6);
    ctx.lineTo(HW - 3, HT - 0.55);
    ctx.fill();
    ctx.strokeStyle = '#ffd89a';
    ctx.lineWidth = 0.045;
    ctx.beginPath();
    ctx.moveTo(3, HT - 1.55);
    ctx.bezierCurveTo(4, HT - 2, 4.6, HT - 1.2, 5.4, HT - 1.6);
    ctx.quadraticCurveTo(6.2, HT - 1.95, HW - 3, HT - 1.6);
    ctx.stroke();
    for (const [x, h] of [[1.3, 1.74], [2.05, 1.62], [2.45, 1.1], [HW - 1.6, 1.8], [HW - 2.35, 1.66]] as const) visitor(ctx, x, HT - 0.22, h, '#2b150b');
  });

  // The medallion.
  framed(ctx, 1024, 1024, 512, 512, 2, 2, () => {
    ctx.fillStyle = '#07262f';
    ctx.fillRect(0, 0, 2, 2);
    ctx.strokeStyle = '#f0d9a8';
    ctx.lineWidth = 0.035;
    ctx.beginPath();
    ctx.arc(1, 1, 0.88, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = '#f4e4c2';
    ctx.beginPath();
    const k = 0.074;
    const [lead, trail] = [FLUKE.map(([x, y]) => [x, y] as const), FLUKE.map(([x, , y]) => [x, y] as const).reverse()];
    ctx.moveTo(1.13, 1.34);
    for (const [x, y] of [...lead.slice(1), ...trail]) ctx.lineTo(1 + x * k, 1 - (y - 1.4) * k);
    for (const [x, y] of [...trail.slice(0, -1).reverse(), ...lead.slice(1).reverse()]) ctx.lineTo(1 - x * k, 1 - (y - 1.4) * k);
    ctx.lineTo(0.87, 1.34);
    ctx.fill();
    ctx.lineWidth = 0.055;
    ['#5fe0d0', '#2fb0b8', '#1c7f94'].forEach((color, i) => {
      ctx.strokeStyle = color;
      ctx.beginPath();
      const half = 0.68 - i * 0.12;
      for (let x = -half; x <= half + 0.01; x += 0.04) ctx.lineTo(1 + x, 1.36 + i * 0.13 + 0.035 * Math.sin(x * 11 + i));
      ctx.stroke();
    });
    starShape(ctx, 1, 0.4, 0.14, 0, '#ff7a4c');
  });

  // The whale and her calf, for the globe: white where they glow.
  framed(ctx, 1536, 1024, 512, 256, 512 / 230, 256 / 230, () => {
    whale(ctx, 1.12, 0.6, 1, '#9a9a9a', '#ffffff');
    whale(ctx, 0.72, 0.17, 0.33, '#c0c0c0', '#ffffff');
  });

  framed(ctx, 0, ART.h - 128, ART.w, 128, ART.w, 128, () => {
    ctx.fillStyle = '#0a1214';
    ctx.fillRect(0, 0, ART.w, 128);
    ctx.fillStyle = '#ffe3b2';
    ctx.font = '700 80px Rajdhani, "Arial Narrow", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('OCEAN SCIENCE PAVILION', 500, 68, 900);
    ctx.fillText('PAVILLON DES SCIENCES DE LA MER', 1548, 68, 900);
    starShape(ctx, 1024, 64, 24, 0, '#ff7a4c');
  });
  return toTexture(c, true, false);
}

// ---------------------------------------------------------------------------
// The shaders

const f = (v: number): string => v.toFixed(5);

const VERT = /* glsl */ `
attribute float aSeed;
flat varying float vPart;
varying vec2 vPlan;
varying vec3 vAt;
uniform vec3 uMid;`;
const VERT_AT = 'vPart = aSeed;\nvPlan = uv;\nvAt = transformed - uMid;';

const FRAG = /* glsl */ `
flat varying float vPart;
varying vec2 vPlan;`;

/** What every one of the building's fragment shaders has: the hour, its own frame, and what its surface is. */
const COMMON = /* glsl */ `
varying vec3 vAt;
uniform vec3 uMid;
uniform float uNight;
uniform float uTime;
uniform float uRain;
uniform vec3 uHigh;
uniform vec3 uAcross;
uniform sampler2D uArt;
float tgRough = 0.4;
float tgMetal = 0.0;
float tgF0 = 0.04;
vec3 tgGlow = vec3( 0.0 );
${NIGHT_HASH}`;

/** The shell's metal scales, copper, stone and boards, and the lamps' light on them. */
const SHELL = /* glsl */ `
#include <color_fragment>
{
  int part = int( vPart + 0.5 );
  vec3 tone = diffuseColor.rgb;
  float near = 1.0 - smoothstep( 35.0, 110.0, length( vViewPosition ) );
  // The door's side of the building is lit warm, the rest in the sea's colours.
  float door = smoothstep( 0.80, 0.97, - vAt.x / max( length( vAt.xz ), 0.01 ) );
  tgRough = 0.38;
  tgMetal = 0.5;
  if ( part == ${WAVE} ) {
    // Scales in courses, each course's bowed edges lying over the one below.
    float v = vPlan.y / 0.5;
    float row = floor( v );
    float x = fract( vPlan.x + 0.5 * mod( row, 2.0 ) );
    float edge = fract( v ) - 0.34 * ( 2.0 * x - 1.0 ) * ( 2.0 * x - 1.0 );
    float shade = 1.0 + 0.3 * ( 1.0 - smoothstep( 0.0, 0.07, edge ) );
    if ( edge < 0.0 ) {
      row -= 1.0;
      shade = 1.0 - 0.5 * smoothstep( - 0.16, 0.0, edge );
    }
    float id = nightHash( vec2( mod( floor( vPlan.x + 0.5 * mod( row, 2.0 ) ), 172.0 ), row + 40.0 ) );
    tone *= mix( 1.0, ( 0.74 + 0.52 * id ) * shade, near );
    tgRough = mix( 0.36, 0.26 + 0.2 * id, near );
    float up = vAt.y - ${f(BROW)};
    float run = 0.72 + 0.28 * sin( atan( vAt.z, - vAt.x ) * 7.0 - uTime * 0.5 + up * 0.6 );
    tgGlow = ( tone * 1.5 + 0.012 ) * mix( vec3( 0.12, 1.5, 1.55 ), vec3( 2.6, 0.95, 0.42 ), door ) * run * ( 0.25 + 1.3 * exp( - up * 0.36 ) );
  } else if ( part == ${COPPER} ) {
    float bloomed = nightHash( floor( vPlan * 3.0 ) );
    tone = mix( tone, vec3( 0.1, 0.24, 0.2 ), 0.12 + 0.12 * bloomed * near );
    tgRough = 0.36;
    tgMetal = 0.75;
    tgGlow = ( tone + 0.02 ) * vec3( 1.9, 1.0, 0.55 ) * exp( - max( 0.0, vAt.y - 12.5 ) * 0.16 );
  } else if ( part == ${STONE} ) {
    vec3 grit = floor( vAt * 22.0 );
    tone *= mix( 1.0, 0.75 + 0.5 * nightHash( grit.xz + grit.y * 7.0 ), near );
    tgRough = 0.7;
    tgMetal = 0.0;
    // The windows light their sill, and the globe the terrace.
    tgGlow = tone * mix( vec3( 0.05, 0.5, 0.5 ), vec3( 1.2, 0.6, 0.25 ), door ) * 0.5;
  } else if ( part == ${CEDAR} ) {
    float board = vPlan.x * ${f(WALL / 0.16)};
    tone *= mix( 1.0, ( 0.72 + 0.5 * nightHash( vec2( floor( board ), 3.0 ) ) ) * ( 1.0 - 0.6 * step( fract( board ), 0.07 ) ), near );
    tgRough = 0.62;
    tgMetal = 0.0;
    tgGlow = tone * vec3( 2.4, 1.45, 0.75 );
  } else if ( part == ${PEARL} ) {
    tgRough = 0.32;
    tgMetal = 0.12;
    tgGlow = tone * vec3( 0.02, 0.1, 0.12 );
  } else if ( part == ${STAR} ) {
    tgRough = 0.5;
    tgMetal = 0.0;
    tgGlow = tone * ( 1.25 + 0.3 * sin( uTime * 0.8 + vAt.x + vAt.z ) );
  } else if ( part == ${LETTER} ) {
    tgMetal = 0.1;
    tgGlow = tone * 0.6;
  } else {
    tgGlow = tone * mix( vec3( 0.02, 0.16, 0.17 ), vec3( 0.7, 0.36, 0.16 ), door ) * step( vAt.y, 12.0 );
  }
  diffuseColor.rgb = tone;
  tgGlow *= uNight;
}`;

/** The rooms behind the gallery's glass stand back from it, so they shift as one walks by. */
const GALLERY = /* glsl */ `
#include <color_fragment>
{
  bool decal = vPart > 8.5;
  bool lobby = vPart > 7.5;
  bool warm = vPart > 6.5;
  vec3 n = normalize( vec3( vAt.x, 0.0, vAt.z ) );
  vec3 look = normalize( vAt + uMid - cameraPosition );
  vec2 size = lobby ? vec2( ${f(2 * PORTAL * GLASS)}, ${f(HEAD - 0.06)} ) : vec2( ${f((TAU * GLASS) / BAYS)}, ${f(HEAD - SILL)} );
  float deep = ( lobby ? 2.4 : 0.9 ) / max( 0.16, - dot( look, n ) );
  vec2 on = vPlan + vec2( look.x * n.z - look.z * n.x, look.y ) * deep / size;
  // Past the back wall's edges are the room's own sides, the darker the nearer one looks along them.
  vec2 past = max( abs( on - 0.5 ) - 0.5, 0.0 ) * size;
  on = clamp( on, 0.012, 0.988 );
  vec4 box = lobby ? vec4( 0.0, 1024.0, 1024.0, 512.0 ) : vec4( mod( vPart, 4.0 ) * 512.0, floor( vPart / 4.0 ) * 512.0, 512.0, 512.0 );
  vec2 where = decal ? vPlan : vec2( ( box.x + on.x * box.z ) / ${f(ART.w)}, 1.0 - ( box.y + ( 1.0 - on.y ) * box.w ) / ${f(ART.h)} );
  vec3 pic = texture2D( uArt, where ).rgb;
  if ( decal ) {
    diffuseColor.rgb = pic;
    tgRough = 0.45;
    tgGlow = pic * ( 0.06 + 1.5 * uNight );
  } else {
    pic *= exp( - 0.9 * ( past.x + past.y ) );
    if ( ! warm ) {
      // The light that ripples through the water.
      vec2 w = on * size + vPart * 7.0;
      float net = sin( w.x * 3.1 + uTime * 0.7 + 1.4 * sin( w.y * 2.3 - uTime * 0.5 ) ) + sin( w.y * 3.7 - uTime * 0.6 + 1.5 * sin( w.x * 2.9 + uTime * 0.4 ) );
      net = max( 0.0, 1.0 - abs( net ) );
      pic += vec3( 0.03, 0.17, 0.17 ) * net * net * net * ( 0.25 + 0.75 * on.y );
    }
    diffuseColor.rgb = pic * 0.3;
    tgRough = 0.06;
    tgF0 = 0.07;
    tgGlow = pic * ( 0.2 + ( warm ? 1.7 : 1.35 ) * uNight );
  }
}`;

/** The lamps: steady ones, the ring's (brightest by the moon and across from her), the moon and the name. */
const LIGHTS = /* glsl */ `
#include <color_fragment>
{
  int part = int( vPart + 0.5 );
  vec3 lamp = diffuseColor.rgb;
  if ( part == ${ORBIT} ) {
    float d = abs( fract( vPlan.x / ${f(TAU)} - uTime / ${f(RING.seconds)} + 0.5 ) - 0.5 );
    float close = exp( - d * d * 160.0 );
    float across = exp( - ( 0.5 - d ) * ( 0.5 - d ) * 160.0 );
    tgGlow = lamp * ( 0.05 + uNight * ( 0.55 + 2.2 * close + 1.2 * across ) ) + vec3( 0.9, 0.8, 0.6 ) * close * uNight;
  } else if ( part == ${PEARL_MOON} ) {
    // Her seas: a few soft shadows.
    float seas = sin( vPlan.x * 25.13274 + 2.0 * sin( vPlan.y * 11.0 ) ) * sin( vPlan.y * 17.0 + 1.3 * sin( vPlan.x * 18.84956 ) );
    lamp *= 1.0 - 0.3 * smoothstep( 0.1, 0.7, seas );
    tgRough = 0.45;
    tgGlow = lamp * ( 0.06 + 1.7 * uNight );
  } else if ( part == ${NAME} ) {
    tgGlow = lamp * ( 0.08 + uNight * ( 1.7 + 0.35 * sin( vPlan.x * 12.0 - uTime * 0.9 ) ) );
  } else {
    tgGlow = lamp * ( 0.1 + 2.1 * uNight );
  }
  diffuseColor.rgb = lamp * 0.8;
}`;

const SPIN = /* glsl */ `
uniform float uTime;
uniform vec3 uHigh;
uniform vec3 uAcross;
/** Round the ring's axis with the moon; everything else stays. */
vec3 tgOrbit( vec3 p, float part ) {
  if ( abs( part - ${f(PEARL_MOON)} ) > 0.5 ) return p;
  float a = mod( uTime, ${f(RING.seconds)} ) * ${f(TAU)} / ${f(RING.seconds)};
  vec3 k = cross( uHigh, uAcross );
  return p * cos( a ) + cross( k, p ) * sin( a ) + k * dot( k, p ) * ( 1.0 - cos( a ) );
}`;

const GLOBE_VERT = /* glsl */ `
attribute vec3 aBary;
attribute vec3 aCell;
varying vec3 vBary;
flat varying vec3 vCell;
varying vec3 vAt;
uniform vec3 uMid;`;

/**
 * The globe. By day dark sea-green glass with its decks and its shaft behind it, seen through the chord the eye's ray cuts.
 * By night a sea fills it: the surface stands where the moon's pull has it, higher under her and across from her, with bands of
 * light running up from below, a warm sky over it, and the whales. Each pane bends what it shows a little towards its own middle.
 */
const GLOBE_FRAG = /* glsl */ `
#include <color_fragment>
bool tgPool = dot( vCell, vCell ) < 0.5;
float tgId = nightHash( vCell.xz * 91.0 + vCell.y * 57.0 );
{
  const vec3 CORE = vec3( 0.0, ${f(GLOBE.y)}, 0.0 );
  const float R = ${f(GLOBE.r)};
  vec3 p = vAt - CORE;
  vec3 dir = normalize( p );
  vec3 look = normalize( vAt + uMid - cameraPosition );
  float away = length( vViewPosition );
  float edge = min( vBary.x, min( vBary.y, vBary.z ) ) * 2.3;
  float seal = 1.0 - smoothstep( 0.14, 0.17 + fwidth( edge ), edge );
  if ( tgPool ) {
    float ring = length( vAt.xz );
    float lap = 0.5 + 0.5 * sin( ring * 2.2 - uTime * 1.1 + sin( atan( vAt.z, vAt.x ) * 5.0 + uTime * 0.3 ) );
    diffuseColor.rgb = vec3( 0.012, 0.05, 0.06 );
    tgRough = 0.06;
    tgGlow = vec3( 0.01, 0.34, 0.36 ) * ( 0.45 + 0.75 * lap * lap ) * uNight;
  } else {
    // Through the glass: the far side of the globe, three decks with their lamps, and the shaft up the middle.
    float chord = max( 0.0, - 2.0 * dot( p, look ) );
    vec3 back = ( p + look * chord ) / R;
    float ribs = max( smoothstep( 0.93, 1.0, abs( sin( atan( back.z, back.x ) * 10.0 ) ) ), smoothstep( 0.95, 1.0, abs( sin( back.y * 15.0 ) ) ) );
    vec3 room = mix( vec3( 0.012, 0.045, 0.055 ), vec3( 0.12, 0.25, 0.27 ), smoothstep( - 0.5, 0.8, back.y ) ) * ( 1.0 - 0.4 * ribs );
    vec3 lamps = vec3( 0.0 );
    vec2 way = normalize( look.xz + 1e-5 );
    float shaft = 1.0 - smoothstep( 1.9, 2.3, abs( p.x * way.y - p.z * way.x ) );
    room = mix( room, vec3( 0.2, 0.17, 0.13 ), 0.6 * shaft );
    lamps += vec3( 0.5, 0.26, 0.1 ) * shaft;
    float seen = chord;
    float rise = abs( look.y ) < 1e-3 ? 1e-3 : look.y;
    for ( int i = 0; i < 3; i ++ ) {
      float s = ( - 8.0 + 6.5 * float( i ) - p.y ) / rise;
      float r = length( p.xz + look.xz * s );
      if ( s > 0.0 && s < seen && r < 13.0 ) {
        seen = s;
        float rows = step( 0.8, fract( r / 2.2 ) );
        room = rise > 0.0 ? vec3( 0.16, 0.13, 0.1 ) : vec3( 0.1, 0.12, 0.12 );
        lamps = rise > 0.0 ? vec3( 0.9, 0.5, 0.2 ) * ( 0.3 + 1.2 * rows ) : vec3( 0.2, 0.12, 0.06 );
      }
    }
    vec3 tint = mix( vec3( 0.55, 0.95, 0.95 ), vec3( 1.0, 1.0, 0.86 ), tgId ) * ( 0.7 + 0.5 * tgId );
    diffuseColor.rgb = mix( room * tint, vec3( 0.02, 0.025, 0.027 ), seal );
    tgRough = mix( 0.05 + 0.07 * tgId, 0.6, seal );
    tgF0 = mix( 0.13, 0.04, seal );

    if ( uNight > 0.0 ) {
      vec3 q = normalize( mix( dir, vCell, 0.5 ) );
      float turn = uTime * ${f(TAU / RING.seconds)};
      float pull = dot( q, uHigh * cos( turn ) + uAcross * sin( turn ) );
      float lon = atan( q.z, - q.x );
      float level = 0.06 + 0.19 * ( 1.5 * pull * pull - 0.5 ) + 0.018 * sin( lon * 7.0 + uTime * 0.55 ) + 0.012 * sin( lon * 11.0 - uTime * 0.8 );
      float under = level - q.y;
      float beat = sin( under * 30.0 - uTime * 0.7 + 1.6 * sin( lon * 3.0 + uTime * 0.16 ) + 0.8 * sin( lon * 5.0 - uTime * 0.23 ) );
      float band = smoothstep( - 0.2, 1.0, beat );
      vec3 sea = mix( vec3( 0.004, 0.045, 0.3 ), vec3( 0.0, 0.5, 0.6 ), band ) * ( 0.45 + 0.75 * exp( - 1.6 * max( under, 0.0 ) ) );
      sea += vec3( 0.2, 0.75, 0.7 ) * band * band * band * band * 0.5;
      vec3 air = mix( vec3( 0.62, 0.13, 0.1 ), vec3( 0.045, 0.02, 0.13 ), smoothstep( 0.0, 0.5, - under ) );
      // Here and there a pane for a star.
      air += vec3( 1.0, 0.7, 0.42 ) * step( 0.9, tgId ) * ( 0.45 + 0.4 * sin( uTime * ( 0.6 + tgId ) + tgId * 600.0 ) );
      vec3 lit = mix( air, sea, smoothstep( - 0.012, 0.012, under ) );
      lit += vec3( 1.0, 0.6, 0.42 ) * 1.5 * exp( - under * under * 1300.0 );

      // The whales, once round in three minutes, their tails beating.
      vec3 h = normalize( mix( dir, vCell, 0.15 ) );
      float lat = asin( clamp( h.y, - 1.0, 1.0 ) );
      float ahead = mod( atan( h.z, - h.x ) - uTime * ${f(TAU / 180)} + ${f(Math.PI)}, ${f(TAU)} ) - ${f(Math.PI)};
      vec2 on = vec2( ahead * cos( lat ) / 1.15 + 0.5, ( lat + 0.3 ) / 0.575 + 0.5 );
      float tail = clamp( 0.75 - on.x, 0.0, 1.0 );
      on.y += 0.13 * tail * tail * sin( uTime * 1.3 + on.x * 5.0 );
      if ( on.x > 0.0 && on.x < 1.0 && on.y > 0.0 && on.y < 1.0 ) {
        vec2 art = vec2( ( 1536.0 + on.x * 512.0 ) / ${f(ART.w)}, 1.0 - ( 1024.0 + ( 1.0 - on.y ) * 256.0 ) / ${f(ART.h)} );
        float body = textureLod( uArt, art, clamp( log2( max( 1.0, away * 0.026 ) ), 0.0, 4.0 ) ).r;
        lit = lit * ( 1.0 - 0.75 * smoothstep( 0.0, 0.25, body ) ) + vec3( 0.55, 1.25, 1.15 ) * 1.5 * body;
      }
      // Rounder for being dimmer towards its rim, and each pane a lamp of its own.
      float facing = clamp( - dot( dir, look ), 0.0, 1.0 );
      lit *= ( 0.5 + 0.6 * facing ) * ( 0.84 + 0.32 * tgId ) * ( 0.75 + 0.25 * smoothstep( 0.15, 0.6, edge ) );
      tgGlow = ( lit * 1.15 + lamps * 0.1 ) * ( 1.0 - 0.9 * seal ) * uNight;
    }
  }
}`;

/** Rings on the pool, and no two panes quite in one plane, so that the sky breaks up over them. */
const GLOBE_NORMAL = /* glsl */ `
{
  vec3 lean = tgPool
    ? vec3( sin( vAt.x * 2.7 + uTime * 1.1 ) + sin( vAt.z * 5.1 - uTime * 1.7 ), 0.0, sin( vAt.z * 3.3 + uTime * 1.3 ) + sin( vAt.x * 4.7 + uTime * 1.9 ) ) * 0.014
    : ( vec3( tgId, fract( tgId * 57.0 ), fract( tgId * 131.0 ) ) - 0.5 ) * 0.07;
  normal = normalize( normal + ( viewMatrix * vec4( lean, 0.0 ) ).xyz );
}`;

interface Look {
  readonly vert: string;
  readonly begin: string;
  readonly normal?: string;
  readonly pars: string;
  readonly surface: string;
  readonly bump?: string;
}

/** Builds the pavilion with its middle at (x, z) on level ground at height y. The caller's collider is a cylinder of 25 m. */
export function buildTideglass(view: CountryView, x: number, z: number, y: number): void {
  const { nightU, buildingU, kitTextures, overhangs } = view.city;
  const art = paintArt();
  kitTextures.push(art);
  const uniforms = {
    uMid: { value: new THREE.Vector3(x, y, z) }, uNight: nightU.night, uTime: nightU.time, uRain: nightU.rain,
    uHigh: { value: new THREE.Vector3(...HIGH) }, uAcross: { value: new THREE.Vector3(...ACROSS) }, uArt: { value: art },
  };
  const material = (name: string, vertexColors: boolean, look: Look): THREE.MeshStandardMaterial => {
    const mat = new THREE.MeshStandardMaterial({ name, vertexColors });
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${look.vert}`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${look.normal ?? ''}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${look.begin}`);
      shader.fragmentShader = '#define GTA7_GLOW_THROUGH_FOG\n' + shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${COMMON}\n${look.pars}`)
        .replace('#include <color_fragment>', look.surface)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix( tgRough, min( tgRough, 0.2 ), 0.7 * uRain );')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = tgMetal;')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${look.bump ?? ''}`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += tgGlow;')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor = vec3( tgF0 );\nmaterial.specularColorBlended = mix( material.specularColor, diffuseColor.rgb, metalnessFactor );');
      patchBuildingFog(shader, buildingU);
    };
    mat.customProgramCacheKey = () => `gta7-${name}`;
    return mat;
  };
  const put = (geo: THREE.BufferGeometry, mat: THREE.Material, shadow: boolean, receive = true) => {
    geo.translate(x, y, z);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    // (The moon goes a little way out of the box she was built in.)
    geo.boundingSphere!.radius += 4;
    view.add(geo, mat, { name: mat.name, shadow, receive, split: false });
  };
  const join = (parts: THREE.BufferGeometry[]): THREE.BufferGeometry => {
    const geo = mergeGeometries(parts, false)!;
    for (const p of parts) p.dispose();
    return geo;
  };

  const [shell, lights, gallery] = [new GeoBuilder(true, true), new GeoBuilder(true, true), new GeoBuilder(true, true)];
  const panes = globe(shell);
  seaStars(shell);
  drum(shell, gallery);
  entrance(shell, gallery, lights);
  ringAndLights(shell, lights);
  // To the street, and to the middle of the bridge across the water.
  nameSign(shell, lights, 0);
  nameSign(shell, lights, -111 * DEG);
  const pearl = moon(lights);

  const plain = { vert: VERT, begin: VERT_AT, pars: FRAG };
  put(panes, material('tideglass-globe', false, {
    vert: GLOBE_VERT, begin: 'vBary = aBary;\nvCell = aCell;\nvAt = transformed - uMid;',
    pars: 'varying vec3 vBary;\nflat varying vec3 vCell;', surface: GLOBE_FRAG, bump: GLOBE_NORMAL,
  }), true);
  put(join([shell.build(), ...wave(), ...whaleTail()]), material('tideglass-shell', true, { ...plain, surface: SHELL }), true);
  put(gallery.build(), material('tideglass-gallery', false, { ...plain, surface: GALLERY }), true);
  put(join([lights.build(), pearl]), material('tideglass-lights', true, {
    vert: `${VERT}\n${SPIN}`, normal: 'objectNormal = tgOrbit( objectNormal, aSeed );',
    begin: `vec3 tgHub = uMid + vec3( 0.0, ${f(GLOBE.y)}, 0.0 );\ntransformed = tgHub + tgOrbit( transformed - tgHub, aSeed );\n${VERT_AT}`,
    pars: FRAG, surface: LIGHTS,
  }), false, false);

  // The chase camera keeps under the canopy, the names and the wave.
  overhangs.add(x - WALL, z - 2.3, x - ROOM.wall + 0.12, z + 2.3, y + ROOM.lintel);
  overhangs.add(x - 28.9, z - 6.6, x - WALL, z + 6.6, y + 5.15);
  for (let k = 0; k < BAYS; k++) {
    const [cx, , cz] = round(k * BAY, 26.8, 0);
    overhangs.add(x + cx - 1.75, z + cz - 1.75, x + cx + 1.75, z + cz + 1.75, y + 6);
  }
}
