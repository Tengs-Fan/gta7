// Downtown's towers drawn as towers: the layout gives most of them one shape (a base, a shaft, a smaller top), so each is
// given a plan, a rhythm and a crown of its own here, picked so that no two near each other share them. Drawing only: every
// wall stands inside the tier's own box, which is what the sim collides with, and only the crowns rise over the roof.

import { rectCentre } from '../../world/frame';
import { hashInts, rectD, rectW, type Building, type CityLayout, type Rect, type Tier } from '../../world/layout';
import { scaleRgb, type GeoBuilder, type RGB, type UvMode } from '../geo';
import { facadeSeed } from '../textures';
import { trimGlow } from './facadeShader';
import { blankUv } from './houses';
import { prism } from './rooftops';

/** A corner of a plan. Plans run as GeoBuilder.box walks its walls: south, east, north, west, facing out. */
export type P = readonly [number, number];
/** One stretch of wall between two corners of the tower: a line, or the short faces of a rounded corner. */
export type Run = readonly P[];

export type Shaft = 'plain' | 'chamfer' | 'cross' | 'slot' | 'round' | 'steps' | 'taper';
export type Rhythm = 'vertical' | 'horizontal' | 'bays' | 'grid';
export type Crown = 'screen' | 'lantern' | 'hip' | 'fins' | 'slant' | 'drum' | 'frame' | 'twin' | 'flat';

export interface TowerLook {
  shaft: Shaft;
  rhythm: Rhythm;
  crown: Crown;
  /** A stone lift shaft up the middle of two faces. */
  spine: boolean;
  /** How far the crown rises over the top tier's roof (m). */
  rise: number;
}

const SHAFTS: readonly Shaft[] = ['chamfer', 'cross', 'slot', 'round', 'steps', 'taper', 'plain'];
const RHYTHMS: readonly Rhythm[] = ['vertical', 'horizontal', 'bays', 'grid'];
const GLASS_CROWNS: readonly Crown[] = ['slant', 'fins', 'screen', 'frame', 'twin', 'drum'];
const STONE_CROWNS: readonly Crown[] = ['hip', 'lantern', 'fins', 'drum', 'twin', 'screen'];
const LOW_CROWNS: readonly Crown[] = ['hip', 'lantern', 'screen', 'drum', 'frame'];
/** How far off (m) a neighbour still counts as one. */
const NEAR = 130;
/** One this near (m) stands beside it: its crown is not used again, however many farther ones have the others. */
const BESIDE = 45;
/** From this height (m) a building is part of the skyline. */
const TALL = 38;

const isGlass = (b: Building): boolean => b.style === 'glassBlue' || b.style === 'glassTeal';

/** The looks of the city's tall buildings by id. The landmarks keep the crowns they have (landmarks.ts): `flat` here. */
export function towerLooks(layout: CityLayout, landmarks: ReadonlySet<number>): Map<number, TowerLook> {
  const out = new Map<number, TowerLook>();
  const placed: Array<{ x: number; z: number; look: TowerLook }> = [];
  for (const b of layout.buildings) {
    if (b.district === 'country' || b.district === 'beachfront' || b.special === 'stadium' || b.special === 'bank' || b.roof === 'gable' || b.height < TALL || b.tiers.length === 0) continue;
    const top = b.tiers[b.tiers.length - 1]!;
    if (Math.min(rectW(top), rectD(top)) < 6) continue;
    const { x, z } = rectCentre(b.frame, b.rect);
    const near = placed.map((p) => ({ look: p.look, w: 1 - Math.hypot(p.x - x, p.z - z) / NEAR, beside: Math.hypot(p.x - x, p.z - z) <= BESIDE })).filter((p) => p.w > 0);
    const h = (k: number) => hashInts(b.id, k, 0x70e4) / 4294967296;
    /** The one its neighbours use least, the nearest counting most; the hash settles it among equals. */
    const pick = <T>(all: readonly T[], key: (l: TowerLook) => T, salt: number, beside = 0): T => {
      const from = Math.floor(h(salt) * all.length);
      return all.map((v, i) => ({ v, cost: near.reduce((s, p) => s + (key(p.look) === v ? p.w + (p.beside ? beside : 0) : 0), 0) + ((i - from + all.length) % all.length) * 1e-3 })).reduce((a, c) => (c.cost < a.cost ? c : a)).v;
    };
    const tower = b.tiers.length >= 3;
    const kept = landmarks.has(b.id) || b.roof === 'helipad';
    const crown = kept ? 'flat' : pick(!tower ? LOW_CROWNS : isGlass(b) ? GLASS_CROWNS : STONE_CROWNS, (l) => l.crown, 1, 10);
    const look: TowerLook = {
      shaft: tower ? pick(SHAFTS, (l) => l.shaft, 2) : 'plain',
      rhythm: tower ? pick(RHYTHMS, (l) => l.rhythm, 3) : 'grid',
      crown,
      spine: tower && h(4) < 0.3,
      rise: crown === 'flat' ? 0 : (tower ? 9 : 6) + (tower ? 11 : 4) * h(5),
    };
    out.set(b.id, look);
    placed.push({ x, z, look });
  }
  return out;
}

/** The runs of `shape` cut out of the rectangle `r`, by whole cells of `cw` m where it can. */
export function planOf(r: Rect, shape: Shaft, cw: number): Run[] {
  const { minX: x0, minZ: z0, maxX: x1, maxZ: z1 } = r;
  const w = x1 - x0;
  const d = z1 - z0;
  const small = Math.min(w, d);
  const lines = (p: P[]): Run[] => p.map((a, i) => [a, p[(i + 1) % p.length]!]);
  switch (shape) {
    case 'chamfer': {
      const c = Math.min(cw * (small > 17 ? 2 : 1) / Math.SQRT2, small * 0.3);
      return lines([[x0 + c, z1], [x1 - c, z1], [x1, z1 - c], [x1, z0 + c], [x1 - c, z0], [x0 + c, z0], [x0, z0 + c], [x0, z1 - c]]);
    }
    case 'cross': {
      const c = Math.min(cw, small * 0.24);
      return lines([[x0 + c, z1], [x1 - c, z1], [x1 - c, z1 - c], [x1, z1 - c], [x1, z0 + c], [x1 - c, z0 + c], [x1 - c, z0], [x0 + c, z0], [x0 + c, z0 + c], [x0, z0 + c], [x0, z1 - c], [x0 + c, z1 - c]]);
    }
    case 'slot': {
      // A recess up the middle of the two long faces.
      const e = Math.min(1.8, small * 0.14);
      const half = cw / 2;
      if (w >= d) {
        const m = (x0 + x1) / 2;
        return lines([[x0, z1], [m - half, z1], [m - half, z1 - e], [m + half, z1 - e], [m + half, z1], [x1, z1], [x1, z0], [m + half, z0], [m + half, z0 + e], [m - half, z0 + e], [m - half, z0], [x0, z0]]);
      }
      const m = (z0 + z1) / 2;
      return lines([[x0, z1], [x1, z1], [x1, m + half], [x1 - e, m + half], [x1 - e, m - half], [x1, m - half], [x1, z0], [x0, z0], [x0, m - half], [x0 + e, m - half], [x0 + e, m + half], [x0, m + half]]);
    }
    case 'round': {
      const c = Math.min((cw * 2) / (Math.PI / 2), small * 0.34);
      const arc = (cx: number, cz: number, from: number): P[] => Array.from({ length: 7 }, (_, i) => {
        const a = from - (i / 6) * (Math.PI / 2);
        return [cx + Math.cos(a) * c, cz + Math.sin(a) * c] as const;
      });
      const se = arc(x1 - c, z1 - c, Math.PI / 2);
      const ne = arc(x1 - c, z0 + c, 0);
      const nw = arc(x0 + c, z0 + c, -Math.PI / 2);
      const sw = arc(x0 + c, z1 - c, Math.PI);
      return [[sw[6]!, se[0]!], se, [se[6]!, ne[0]!], ne, [ne[6]!, nw[0]!], nw, [nw[6]!, sw[0]!], sw];
    }
    default:
      return lines([[x0, z1], [x1, z1], [x1, z0], [x0, z0]]);
  }
}

export const points = (runs: readonly Run[]): P[] => runs.flatMap((r) => r.slice(0, -1));

/** A plan's outline moved out by `o` m (in, if negative), its corners mitred. */
export function outset(p: readonly P[], o: number): P[] {
  return p.map((b, i) => {
    const a = p[(i + p.length - 1) % p.length]!;
    const c = p[(i + 1) % p.length]!;
    const n = (u: P, v: P): P => {
      const l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1;
      return [-(v[1] - u[1]) / l, (v[0] - u[0]) / l];
    };
    const [m, q] = [n(a, b), n(b, c)];
    const k = o / Math.max(0.3, 1 + m[0] * q[0] + m[1] * q[1]);
    return [b[0] + (m[0] + q[0]) * k, b[1] + (m[1] + q[1]) * k];
  });
}

export const inset = (r: Rect, k: number): Rect => ({ minX: r.minX + k, minZ: r.minZ + k, maxX: r.maxX - k, maxZ: r.maxZ - k });
const UVW = { kind: 'world', scale: 3 } as const;
export const UV4 = [0, 0, 1, 0, 1, 1, 0, 1];

/** Upright walls round an outline. `inner` faces them in. */
export function wallsRound(g: GeoBuilder, p: readonly P[], y0: number, y1: number, c: RGB, inner = false): void {
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length]!;
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.02) return;
    if (inner) g.wall(b[0], b[1], a[0], a[1], y0, y1, UVW, c);
    else g.wall(a[0], a[1], b[0], b[1], y0, y1, UVW, c);
  });
}

/** The flat ring between two outlines at `y`, facing up or down. */
export function ring(g: GeoBuilder, outer: readonly P[], inner: readonly P[], y: number, c: RGB, up = true): void {
  outer.forEach((a, i) => {
    const j = (i + 1) % outer.length;
    const [b, e, f] = [outer[j]!, inner[j]!, inner[i]!];
    if (up) g.quad(a[0], y, a[1], b[0], y, b[1], e[0], y, e[1], f[0], y, f[1], UV4, c);
    else g.quad(b[0], y, b[1], a[0], y, a[1], f[0], y, f[1], e[0], y, e[1], UV4, c);
  });
}

/** A band `out` m proud of an outline: a ledge, a cornice, a spandrel. */
export function band(g: GeoBuilder, p: readonly P[], out: number, y0: number, y1: number, c: RGB): void {
  const o = outset(p, out);
  wallsRound(g, o, y0, y1, c);
  ring(g, o, p, y1, c);
  ring(g, o, p, y0, c, false);
}

/** A lid over an outline that its middle sees all of. */
export function lid(g: GeoBuilder, p: readonly P[], y: number, c: RGB, scale = 6): void {
  const x = p.reduce((s, q) => s + q[0], 0) / p.length;
  const z = p.reduce((s, q) => s + q[1], 0) / p.length;
  const uv = (q: P) => [q[0] / scale, -q[1] / scale];
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length]!;
    g.tri(x, y, z, a[0], y, a[1], b[0], y, b[1], [...uv([x, z]), ...uv(a), ...uv(b)], c);
  });
}

export const lengthOf = (r: Run): number => r.slice(1).reduce((s, b, i) => s + Math.hypot(b[0] - r[i]![0], b[1] - r[i]![1]), 0);

/** A box standing on a straight run, from `s0` to `s1` along it and `o0` to `o1` out: its front and its ends. */
export function rib(g: GeoBuilder, r: Run, s0: number, s1: number, o0: number, o1: number, y0: number, y1: number, c: RGB, top = false): void {
  const [a, b] = [r[0]!, r[1]!];
  const l = lengthOf(r);
  const [ux, uz] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  const at = (s: number, o: number): P => [a[0] + ux * s - uz * o, a[1] + uz * s + ux * o];
  const [p, q, t, v] = [at(s0, o1), at(s1, o1), at(s1, o0), at(s0, o0)];
  g.wall(p[0], p[1], q[0], q[1], y0, y1, UVW, c);
  g.wall(q[0], q[1], t[0], t[1], y0, y1, UVW, c);
  g.wall(v[0], v[1], p[0], p[1], y0, y1, UVW, c);
  if (top) g.quad(p[0], y1, p[1], q[0], y1, q[1], t[0], y1, t[1], v[0], y1, v[1], UV4, c);
}

/** What each of a style's walls (STREET_WALLS) is in the trim: stone and precast for the offices, metal for the glass. */
const STONES: readonly RGB[] = [[0.46, 0.41, 0.33], [0.36, 0.3, 0.225], [0.62, 0.62, 0.6], [0.11, 0.108, 0.114], [0.21, 0.112, 0.082]];
const METALS: Readonly<Record<'glassBlue' | 'glassTeal', readonly RGB[]>> = {
  glassBlue: [[0.11, 0.125, 0.14], [0.46, 0.475, 0.49], [0.085, 0.068, 0.05], [0.13, 0.165, 0.21]],
  glassTeal: [[0.115, 0.135, 0.14], [0.45, 0.47, 0.47], [0.05, 0.053, 0.058]],
};

/** The trim's colours for wall `k` of `style`. */
export function towerColors(style: 'office' | 'glassBlue' | 'glassTeal', k: number): { stone: RGB; metal: RGB; cap: RGB } {
  if (style === 'office') {
    const stone = STONES[k]!;
    return { stone, metal: k === 3 ? [0.3, 0.26, 0.17] : scaleRgb(stone, 0.72), cap: k === 4 ? [0.46, 0.42, 0.35] : scaleRgb(stone, k === 3 ? 1.5 : 1.14) };
  }
  const metal = METALS[style][k]!;
  const dark = metal[1] < 0.3;
  return { stone: metal, metal, cap: scaleRgb(metal, dark ? 1.4 : 0.78) };
}

/** What a tower's walls are drawn with. */
export interface TowerDraw {
  /** The facade's batch, its seed set for the tier, and its trim. */
  facade: GeoBuilder;
  trim: GeoBuilder;
  roofs: GeoBuilder;
  uv: Extract<UvMode, { kind: 'facade' }>;
  cell: { w: number; h: number };
  /** The facade's tint; what the same wall is in the trim; the metal of its frames; its ledges and cornices. */
  wall: RGB;
  stone: RGB;
  metal: RGB;
  cap: RGB;
  /** The piers an office block's facade paints: at column c where (c + offset) % every is 0. */
  piers: { every: number; offset: number };
  roof: RGB;
  /** The building's night seed. */
  night: number;
  /** The faces without windows: a row's party walls. */
  blind?: ReadonlySet<Run>;
}

/**
 * One storey-aligned stretch of a tower between y0 and y1 on `runs`: its windows, centred on each face between solid corners,
 * and the ribs or ledges of its rhythm.
 */
export function stretch(d: TowerDraw, b: Building, runs: readonly Run[], y0: number, y1: number, rhythm: Rhythm): void {
  const { w: cw, h: ch } = d.cell;
  const outline = points(runs);
  const glass = isGlass(b);
  let col = 0;
  for (const r of runs) {
    const len = lengthOf(r);
    const n = Math.floor(len / cw + 0.02);
    if (d.blind?.has(r)) {
      for (let i = 0; i + 1 < r.length; i++) d.facade.wall(r[i]![0], r[i]![1], r[i + 1]![0], r[i + 1]![1], y0, y1, blankUv(d.uv), d.wall, col * cw);
      col += n + 1;
      continue;
    }
    if (n < 1) {
      // Too narrow for a window: stone or metal.
      for (let i = 0; i + 1 < r.length; i++) d.trim.wall(r[i]![0], r[i]![1], r[i + 1]![0], r[i + 1]![1], y0, y1, UVW, d.stone);
      continue;
    }
    const rest = Math.max(0, len - n * cw);
    let u = col * cw - rest / 2;
    for (let i = 0; i + 1 < r.length; i++) {
      const [a, q] = [r[i]!, r[i + 1]!];
      d.facade.wall(a[0], a[1], q[0], q[1], y0, y1, d.uv, d.wall, u);
      u += Math.hypot(q[0] - a[0], q[1] - a[1]);
    }
    if (r.length === 2) {
      const corner = Math.max(rest / 2 + 0.08, 0.22);
      for (const [s0, s1] of [[0, corner], [len - corner, len]] as const) rib(d.trim, r, s0, s1, -0.02, 0.12, y0, y1, glass ? d.metal : scaleRgb(d.stone, 0.86));
      const every = rhythm === 'vertical' ? 1 : rhythm === 'bays' ? 3 : glass ? 2 : 0;
      const [half, out] = rhythm === 'vertical' ? (glass ? [0.06, 0.38] : [0.34, 0.5]) : rhythm === 'bays' ? (glass ? [0.2, 0.4] : [0.55, 0.45]) : [0.04, 0.14];
      const c = rhythm === 'grid' || (glass && rhythm === 'vertical') ? d.cap : glass ? d.metal : d.stone;
      const first = rhythm === 'bays' ? (n % 3 === 0 ? 3 : Math.max(1, Math.floor((n % 3) / 2) + 1)) : every;
      if (every > 0) for (let k = first; k < n; k += every) rib(d.trim, r, rest / 2 + k * cw - half, rest / 2 + k * cw + half, -0.02, out, y0, y1, c);
      else if (d.piers.every > 0) for (let k = 1; k < n; k++) if ((col + k + d.piers.offset) % d.piers.every === 0) rib(d.trim, r, rest / 2 + k * cw - 0.1, rest / 2 + k * cw + 0.1, -0.02, 0.2, y0, y1, d.metal);
    }
    col += n + 1;
  }
  // Ledges on the storeys' lines: sunshades on every one of a horizontal tower, a course on every fourth of the others.
  const step = rhythm === 'horizontal' ? 1 : rhythm === 'vertical' ? 0 : 4;
  if (step > 0) {
    const [out, tall] = rhythm === 'horizontal' ? (glass ? [0.38, 0.14] : [0.55, 0.3]) : [glass ? 0.1 : 0.16, 0.3];
    for (let k = step; y0 + k * ch < y1 - 0.5; k += step) band(d.trim, outline, out, y0 + k * ch - tall, y0 + k * ch, rhythm === 'horizontal' && glass ? d.cap : glass ? d.metal : scaleRgb(d.stone, 0.94));
  }
}

/** A storey of louvres set back in the shaft, between two ledges: the tower's plant. */
function plantFloor(d: TowerDraw, runs: readonly Run[], y0: number, y1: number): void {
  const p = points(runs);
  const back = outset(p, -0.4);
  d.trim.seed = trimGlow('louvre');
  wallsRound(d.trim, back, y0, y1, [0.05, 0.055, 0.06]);
  d.trim.seed = 0;
  ring(d.trim, p, back, y1 - 0.02, d.metal, false);
  const slats = 6;
  const [f, g] = [outset(p, -0.28), outset(p, -0.05)];
  for (let i = 0; i < slats; i++) {
    const y = y0 + 0.3 + ((y1 - y0 - 0.5) * i) / slats;
    f.forEach((a, k) => {
      const [b, e, h] = [f[(k + 1) % f.length]!, g[(k + 1) % g.length]!, g[k]!];
      d.trim.quad(h[0], y, h[1], e[0], y, e[1], b[0], y + 0.32, b[1], a[0], y + 0.32, a[1], UV4, scaleRgb(d.cap, 0.8));
    });
  }
  band(d.trim, p, 0.28, y0 - 0.25, y0 + 0.12, d.cap);
  band(d.trim, p, 0.28, y1 - 0.12, y1 + 0.25, d.cap);
}

/** The shaft's plans from the bottom up, as shares of its height. */
function sections(look: TowerLook, shaft: Rect, top: Rect, cw: number): Array<{ to: number; runs: Run[] }> {
  // The room between the shaft and the tier it carries, which must stand inside it.
  const room = Math.max(0, Math.min(top.minX - shaft.minX, top.minZ - shaft.minZ) - 0.3);
  if (look.shaft === 'steps') return [0, 0.5, 1].map((k, i) => ({ to: [0.52, 0.8, 1][i]!, runs: planOf(inset(shaft, room * k), 'plain', cw) }));
  if (look.shaft === 'taper') return (['plain', 'chamfer', 'cross'] as const).map((s, i) => ({ to: [0.38, 0.7, 1][i]!, runs: planOf(inset(shaft, room * 0.45 * i), s, cw) }));
  return [{ to: 1, runs: planOf(shaft, look.shaft, cw) }];
}

/** The parapet and roof over a plan, and the roof between it and what stands on it. */
export function roofOver(d: TowerDraw, p: readonly P[], y: number, height = 1.1): void {
  lid(d.roofs, p, y, d.roof);
  const back = outset(p, -0.3);
  wallsRound(d.trim, p, y, y + height, scaleRgb(d.stone, 0.9));
  wallsRound(d.trim, back, y, y + height, scaleRgb(d.stone, 0.7), true);
  const lip = outset(p, 0.08);
  wallsRound(d.trim, lip, y + height, y + height + 0.1, d.cap);
  ring(d.trim, lip, back, y + height + 0.1, d.cap);
}

/** Draws a tower's shaft, the tier between its base and its top. `floor0`: where its rows of windows start. */
export function drawShaft(d: TowerDraw, b: Building, t: Tier, look: TowerLook, top: Tier): void {
  const ch = d.cell.h;
  // Whole storeys from the first line over the base's roof; the odd height under it is a plain course.
  const line = (y: number) => d.uv.baseY + Math.round((y - d.uv.baseY) / ch) * ch;
  const start = d.uv.baseY + Math.ceil((t.y0 + 0.2 - d.uv.baseY) / ch) * ch;
  const parts = sections(look, t, top, d.cell.w);
  const plants = new Set([line(t.y0 + (t.y1 - t.y0) * 0.36), ...(t.y1 - t.y0 > 70 ? [line(t.y0 + (t.y1 - t.y0) * 0.7)] : [])]);
  band(d.trim, points(parts[0]!.runs), 0.14, t.y0, start, d.cap);
  let y = start;
  for (const [i, s] of parts.entries()) {
    const last = i === parts.length - 1;
    const end = last ? t.y1 : line(t.y0 + (t.y1 - t.y0) * s.to);
    const p = points(s.runs);
    let from = y;
    for (const at of [...plants].sort((q, r) => q - r)) {
      if (at < from + ch || at + ch > end - ch) continue;
      stretch(d, b, s.runs, from, at, look.rhythm);
      plantFloor(d, s.runs, at, at + ch);
      from = at + ch;
    }
    stretch(d, b, s.runs, from, end, look.rhythm);
    band(d.trim, p, 0.3, end - 0.45, end, d.cap);
    roofOver(d, p, end);
    y = end;
  }
  if (look.spine) spine(d, t, top, start, top.y1 + (look.crown === 'flat' ? 1 : 4));
}

/** Lift shafts on the two short faces. Glazed landings between projecting fins carry the eye up to the crown. */
function spine(d: TowerDraw, t: Rect, top: Rect, y0: number, y1: number): void {
  const wide = d.cell.w * 0.8;
  const c = scaleRgb(d.stone, 1.04);
  const [cx, cz] = [(t.minX + t.maxX) / 2, (t.minZ + t.maxZ) / 2];
  const alongX = rectW(t) >= rectD(t);
  for (const s of [-1, 1]) {
    const [near, far] = alongX ? [s < 0 ? top.minX + 0.8 : top.maxX - 0.8, s < 0 ? t.minX - 0.45 : t.maxX + 0.45] : [s < 0 ? top.minZ + 0.8 : top.maxZ - 0.8, s < 0 ? t.minZ - 0.45 : t.maxZ + 0.45];
    const [a, b] = [Math.min(near, far), Math.max(near, far)];
    if (alongX) d.trim.box(a, y0, cz - wide, b, y1, cz + wide, { uv: UVW, color: c });
    else d.trim.box(cx - wide, y0, a, cx + wide, y1, b, { uv: UVW, color: c });
    const edge = s < 0 ? a : b;
    const run: Run = alongX
      ? [[edge, cz + s * wide], [edge, cz - s * wide]]
      : [[cx - s * wide, edge], [cx + s * wide, edge]];
    const dark = scaleRgb(d.metal, 0.23);
    const half = d.cell.w / 2;
    rib(d.trim, run, wide - half, wide + half, 0, 0.055, y0, y1, dark);
    for (const side of [-1, 1]) {
      const u = wide + side * (half + 0.09);
      rib(d.trim, run, u - 0.09, u + 0.09, 0, 0.34, y0, y1, d.cap, true);
      d.trim.seed = trimGlow('glazing', 670);
      rib(d.trim, run, u - 0.04, u + 0.04, 0.34, 0.36, y0 + 0.6, y1 - 0.45, d.cap);
      d.trim.seed = 0;
    }
    // One full bay, aligned with the other windows so the rooms, reflections
    // and lights continue up the spine. Stop at the last complete landing.
    const h = d.cell.h;
    const end = y0 + Math.floor((y1 - y0 - 0.35) / h) * h;
    const face = edge + s * 0.065;
    if (end > y0) {
      const seed = d.facade.seed;
      d.facade.seed = facadeSeed(y1, d.night);
      if (alongX) d.facade.wall(face, cz + s * half, face, cz - s * half, y0, end, d.uv, d.wall);
      else d.facade.wall(cx - s * half, face, cx + s * half, face, y0, end, d.uv, d.wall);
      d.facade.seed = seed;
    }
    for (let y = y0 + h; y < end + 0.01; y += h) {
      rib(d.trim, run, wide - half, wide + half, 0.065, 0.21, y - 0.18, y, d.metal, true);
    }
    rib(d.trim, run, 0, 2 * wide, 0, 0.39, y1 - 0.35, y1, d.cap, true);
  }
}

/** Draws a tower's top tier: its plan follows the shaft's, but for a helipad's or a landmark's, whose corners are stood on. */
export function drawTop(d: TowerDraw, b: Building, t: Tier, look: TowerLook): void {
  const shape: Shaft = look.crown === 'flat' ? 'plain' : look.shaft === 'chamfer' || look.shaft === 'round' ? look.shaft : 'plain';
  const runs = planOf(t, shape, d.cell.w);
  const p = points(runs);
  const start = d.uv.baseY + Math.ceil((t.y0 + 0.2 - d.uv.baseY) / d.cell.h) * d.cell.h;
  band(d.trim, p, 0.1, t.y0, start, d.cap);
  stretch(d, b, runs, start, t.y1, look.rhythm);
  band(d.trim, p, 0.4, t.y1 - 0.6, t.y1, d.cap);
  roofOver(d, p, t.y1, 0.6);
}

/** Copper gone green, lead and slate: a hipped roof's covering (linear). */
export const ROOFINGS: readonly RGB[] = [[0.2, 0.36, 0.29], [0.2, 0.21, 0.23], [0.3, 0.17, 0.12]];

/**
 * Draws a crown over the roof of `t`. Returns the tips of its masts, for their beacons. `flood`: the seed that lights it from
 * its foot after dark, where the tower has such lamps.
 */
export function drawCrown(d: TowerDraw, b: Building, t: Tier, look: TowerLook): P3[] {
  const h = (k: number) => hashInts(b.id, k, 0xc401) / 4294967296;
  const y = t.y1;
  const g = d.trim;
  const [w, dd] = [rectW(t), rectD(t)];
  const [cx, cz] = [(t.minX + t.maxX) / 2, (t.minZ + t.maxZ) / 2];
  const small = Math.min(w, dd);
  const tips: P3[] = [];
  // An open crown lit from its foot is all glare against the night: only the solid ones are.
  const lit = h(1) < 0.4 && look.crown !== 'fins' && look.crown !== 'frame' ? trimGlow(isGlass(b) ? 'coolFlood' : 'warmFlood', y * 10) : 0;
  const mast = (x: number, z: number, y0: number, tall: number, r = 0.22): void => {
    prism(g, x, z, r, r * 0.35, y0, y0 + tall, 6, [0.55, 0.56, 0.58]);
    for (const k of [0.45, 0.7]) g.box(x - 0.6, y0 + tall * k, z - 0.05, x + 0.6, y0 + tall * k + 0.1, z + 0.05, { uv: UVW, color: [0.5, 0.51, 0.53] });
    tips.push([x, y0 + tall, z]);
  };
  const rect = (r: Rect): P[] => points(planOf(r, 'plain', d.cell.w));
  g.seed = lit;
  switch (look.crown) {
    case 'screen': {
      // Louvres round the plant, on a frame that stands over them.
      const p = outset(rect(t), -0.9);
      const y1 = y + Math.min(look.rise, 8);
      const c = isGlass(b) ? d.cap : scaleRgb(d.stone, 0.8);
      for (let q = y + 0.5; q < y1 - 0.3; q += 0.62) {
        wallsRound(g, p, q, q + 0.36, c);
        wallsRound(g, p, q, q + 0.36, scaleRgb(c, 0.6), true);
      }
      for (const r of planOf(inset(t, 0.9), 'plain', 1)) {
        const n = Math.max(2, Math.round(lengthOf(r) / 2.4));
        for (let i = 0; i <= n; i++) rib(g, r, (lengthOf(r) * i) / n - 0.12, (lengthOf(r) * i) / n + 0.12, -0.2, 0.18, y, y1 + 0.6, d.metal, true);
      }
      if (h(2) < 0.5) mast(cx + w * 0.18, cz, y, look.rise + 9);
      break;
    }
    case 'lantern': {
      let y0 = y;
      let r = inset(t, small * 0.12);
      const steps = [0.5, 0.32, 0.18].map((k) => Math.max(3, k * look.rise));
      for (const [i, tall] of steps.entries()) {
        const p = rect(r);
        g.seed = 0;
        d.facade.seed = facadeSeed(y0 + tall, d.night);
        if (i < 2) stretch({ ...d, uv: { ...d.uv, baseY: y0 } }, b, planOf(r, 'plain', d.cell.w), y0, y0 + tall, 'vertical');
        g.seed = lit;
        if (i === 2) wallsRound(g, p, y0, y0 + tall, scaleRgb(d.stone, 0.9));
        band(g, p, 0.35, y0 + tall - 0.5, y0 + tall, d.cap);
        lid(g, p, y0 + tall, d.cap);
        for (const q of outset(p, -0.5)) prism(g, q[0], q[1], 0.4, 0, y0 + tall, y0 + tall + 2.2, 4, d.cap);
        y0 += tall;
        r = inset(r, small * 0.13);
      }
      prism(g, cx, cz, small * 0.12, 0, y0, y0 + look.rise * 0.55, 8, ROOFINGS[0]!);
      mast(cx, cz, y0 + look.rise * 0.5, 7, 0.14);
      break;
    }
    case 'hip': {
      // A steep hipped roof over a deep cornice, with dormers and a railed ridge.
      const p = rect(t);
      const c = ROOFINGS[Math.floor(h(3) * ROOFINGS.length)]!;
      band(g, p, 0.7, y - 0.1, y + 0.55, d.cap);
      const foot = y + 0.55;
      const top = foot + Math.min(look.rise, small * 0.75);
      const q = outset(p, -small * 0.3);
      p.forEach((a, i) => {
        const j = (i + 1) % p.length;
        g.quad(a[0], foot, a[1], p[j]![0], foot, p[j]![1], q[j]![0], top, q[j]![1], q[i]![0], top, q[i]![1], UV4, c);
      });
      lid(g, q, top, scaleRgb(c, 0.8));
      band(g, q, 0.15, top, top + 0.35, d.cap);
      for (const run of planOf(inset(t, small * 0.06), 'plain', 1)) {
        const len = lengthOf(run);
        const n = Math.max(1, Math.floor(len / 5));
        for (let i = 0; i < n; i++) {
          const s = (len * (i + 0.5)) / n;
          rib(g, run, s - 0.85, s + 0.85, -small * 0.12, 0, foot + 0.6, foot + 2.9, d.cap, true);
          rib(g, run, s - 0.55, s + 0.55, -0.1, 0.02, foot + 0.95, foot + 2.5, [0.05, 0.06, 0.07]);
        }
      }
      if (h(4) < 0.6) mast(cx, cz, top, 10, 0.16);
      break;
    }
    case 'fins': {
      // The walls' ribs run on past the roof as blades, tied by a beam.
      const y1 = y + look.rise * 0.8;
      for (const r of planOf(t, 'plain', d.cell.w)) {
        const len = lengthOf(r);
        const n = Math.max(3, Math.round(len / 2.2));
        for (let i = 0; i <= n; i++) {
          const s = Math.min(len - 0.18, Math.max(0.18, (len * i) / n));
          rib(g, r, s - 0.16, s + 0.16, -0.9, 0.45, y - 6, y1, isGlass(b) ? d.cap : d.stone, true);
        }
      }
      const p = rect(t);
      band(g, outset(p, -0.55), 0.35, y1 - 1.6, y1 - 1.0, d.metal);
      if (h(5) < 0.5) mast(cx, cz, y, look.rise + 12);
      break;
    }
    case 'slant': {
      // Glass on past the roof to a slope: low on one side, high on the other.
      const flip = h(6) < 0.5;
      const alongX = w >= dd;
      const [lo, hi] = [y + 1.5, y + look.rise];
      d.facade.seed = facadeSeed(hi + 3, d.night);
      const yAt = (q: P): number => {
        const k = alongX ? (q[0] - t.minX) / w : (q[1] - t.minZ) / dd;
        return lo + (hi - lo) * (flip ? 1 - k : k);
      };
      const v = (yy: number) => (yy - d.uv.baseY) / d.uv.h + d.uv.offV;
      let col = 0;
      const p = rect(t);
      const inn = outset(p, -0.25);
      p.forEach((a, i) => {
        const j = (i + 1) % p.length;
        const e = p[j]!;
        const len = Math.hypot(e[0] - a[0], e[1] - a[1]);
        const n = Math.floor(len / d.cell.w);
        const u = (s: number) => (col * d.cell.w - (len - n * d.cell.w) / 2 + s) / d.uv.w + d.uv.offU;
        d.facade.quad(a[0], y, a[1], e[0], y, e[1], e[0], yAt(e), e[1], a[0], yAt(a), a[1], [u(0), v(y), u(len), v(y), u(len), v(yAt(e)), u(0), v(yAt(a))], d.wall);
        const [ia, ie] = [inn[i]!, inn[j]!];
        g.quad(ie[0], y, ie[1], ia[0], y, ia[1], ia[0], yAt(a), ia[1], ie[0], yAt(e), ie[1], UV4, scaleRgb(d.metal, 0.8));
        g.quad(a[0], yAt(a), a[1], e[0], yAt(e), e[1], ie[0], yAt(e), ie[1], ia[0], yAt(a), ia[1], UV4, d.cap);
        col += n + 1;
      });
      // The sloping roof itself, a storey under the edge, in dark glass with its bars.
      const s = outset(p, -0.25);
      const [a, e, f, k] = s as [P, P, P, P];
      const drop = 0.9;
      g.quad(a[0], yAt(a) - drop, a[1], e[0], yAt(e) - drop, e[1], f[0], yAt(f) - drop, f[1], k[0], yAt(k) - drop, k[1], UV4, [0.09, 0.12, 0.15]);
      break;
    }
    case 'drum': {
      const r = small * 0.4;
      const y1 = y + look.rise * 0.6;
      const glow = trimGlow('glazing', 420);
      prism(g, cx, cz, r, r, y, y + 1.2, 20, d.cap);
      g.seed = glow;
      prism(g, cx, cz, r * 0.93, r * 0.93, y + 1.2, y1, 20, [0.1, 0.13, 0.16], false);
      g.seed = lit;
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        prism(g, cx + Math.cos(a) * r * 0.97, cz + Math.sin(a) * r * 0.97, 0.2, 0.2, y + 1.2, y1, 4, d.cap, false);
      }
      prism(g, cx, cz, r * 1.1, r * 1.1, y1, y1 + 0.7, 20, d.cap);
      const c = isGlass(b) ? d.metal : ROOFINGS[Math.floor(h(7) * 2)]!;
      // A dome in four bands.
      const R = r * 0.98;
      for (let i = 0; i < 4; i++) {
        const [p0, p1] = [(i / 4) * Math.PI * 0.5, ((i + 1) / 4) * Math.PI * 0.5];
        prism(g, cx, cz, R * Math.cos(p0), i === 3 ? 0 : R * Math.cos(p1), y1 + 0.7 + R * 0.62 * Math.sin(p0), y1 + 0.7 + R * 0.62 * Math.sin(p1), 20, scaleRgb(c, 1 - i * 0.05), false);
      }
      mast(cx, cz, y1 + 0.6 + R * 0.62, 6, 0.14);
      break;
    }
    case 'frame': {
      // An open frame: columns and two rings of beams round the roof.
      const p = outset(rect(t), -0.5);
      const y1 = y + look.rise * 0.75;
      for (const r of planOf(inset(t, 0.5), 'plain', 1)) {
        const len = lengthOf(r);
        const n = Math.max(2, Math.round(len / (d.cell.w * 1.5)));
        for (let i = 0; i < n; i++) rib(g, r, (len * i) / n - 0.3, (len * i) / n + 0.3, -0.3, 0.3, y, y1, d.cap);
      }
      for (const [q0, q1] of [[(y + y1) / 2 - 0.3, (y + y1) / 2 + 0.3], [y1 - 0.9, y1]] as const) {
        band(g, p, 0.35, q0, q1, d.cap);
        const back = outset(p, -0.4);
        wallsRound(g, back, q0, q1, scaleRgb(d.cap, 0.7), true);
        ring(g, p, back, q1, d.cap);
        ring(g, p, back, q0, d.cap, false);
      }
      const core = inset(t, small * 0.28);
      wallsRound(g, rect(core), y, y1 - 2.5, scaleRgb(d.stone, 0.85));
      lid(g, rect(core), y1 - 2.5, d.roof);
      break;
    }
    case 'twin': {
      // Two slabs of unlike height side by side, a dark joint between them.
      const alongX = w >= dd;
      const flip = h(8) < 0.5;
      const m = (alongX ? cx : cz) + (h(9) - 0.5) * small * 0.2;
      const gap = 0.6;
      const halves: Rect[] = alongX ? [{ ...t, maxX: m - gap }, { ...t, minX: m + gap }] : [{ ...t, maxZ: m - gap }, { ...t, minZ: m + gap }];
      halves.forEach((r, i) => {
        const tall = Math.round((look.rise * ((i === 0) === flip ? 1 : 0.38)) / d.cell.h) * d.cell.h || d.cell.h;
        const q = inset(r, 0.05);
        g.seed = 0;
        d.facade.seed = facadeSeed(y + tall, d.night);
        stretch({ ...d, uv: { ...d.uv, baseY: y } }, b, planOf(q, 'plain', d.cell.w), y, y + tall, look.rhythm);
        band(g, rect(q), 0.2, y + tall - 0.4, y + tall, d.cap);
        roofOver(d, rect(q), y + tall, 0.9);
        if ((i === 0) === flip && h(10) < 0.6) mast((q.minX + q.maxX) / 2, (q.minZ + q.maxZ) / 2, y + tall, 13);
      });
      break;
    }
    case 'flat':
      break;
  }
  g.seed = 0;
  return tips;
}

type P3 = readonly [number, number, number];
