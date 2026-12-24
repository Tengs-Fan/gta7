// The mid-rise city: the hotels and flats of the beach front and the brick, stucco and concrete blocks behind them, each
// drawn as a building of its own. The layout gives them all one box; here each gets a plan over its ground floor (rounded,
// cut or stepped corners, a court or a light well), a face (balconies, a frame, bay windows, ledges, piers), a roofline and
// a paint, picked so that no two near each other share them. Drawing only: everything stands inside the tier's box, which
// the sim collides with, but for balconies, ledges and what rises over the roof.

import { rectCentre } from '../../world/frame';
import { hashInts, rectD, rectW, type Building, type CityLayout, type Rect, type Side, type Tier } from '../../world/layout';
import { scaleRgb, type GeoBuilder, type RGB } from '../geo';
import { ROOF_NAMES, facadeSeed } from '../textures';
import { ironFace, type IronPattern } from './ironwork';
import { prism, type RooftopItem } from './rooftops';
import { ROOFINGS, UV4, band, inset, lengthOf, lid, outset, points, rib, ring, roofOver, stretch, wallsRound, type P, type Rhythm, type Run, type TowerDraw, type TowerLook } from './towers';

type Corner = 'square' | 'round' | 'cut' | 'step';
type Face = 'ribbon' | 'boxes' | 'frame' | 'bays' | 'ledges' | 'piers' | 'plain';
type Top = 'deco' | 'tiles' | 'cornice' | 'mansard' | 'terrace' | 'penthouse' | 'coping';

export interface BlockLook {
  corner: Corner;
  /** A court open to a street, a light well at the back, or neither. */
  notch: 'court' | 'well' | null;
  face: Face;
  top: Top;
  /** The wall's paint (a multiplier of its texture) and its trim's own colour. */
  paint: RGB;
  accent: RGB;
  rail: IronPattern | 'wall';
  /** A fire escape down its street walls. */
  escape: boolean;
  /** A name for its roof, or ''. */
  name: string;
}

/** How far off (m) a neighbour still counts as one. */
const NEAR = 75;
/** From this height (m) a block has storeys enough to be given a face. */
const LEAST = 6.5;

const WHITE: RGB = [0.86, 0.85, 0.81];
/** The beach front's renders: whites by far the most, and the sun-bleached pastels between them; each with its trim. */
const BEACH: ReadonlyArray<readonly [RGB, RGB]> = [
  [[1.18, 1.17, 1.14], [0.1, 0.33, 0.34]], [[1.14, 0.86, 0.79], WHITE], [[1.2, 1.2, 1.18], WHITE], [[0.8, 1.02, 0.93], WHITE],
  [[1.17, 1.07, 0.84], WHITE], [[1.18, 1.16, 1.1], [0.6, 0.24, 0.16]], [[0.8, 0.94, 1.06], WHITE], [[1.14, 0.78, 0.64], WHITE],
  [[1.16, 1.13, 1.06], [0.2, 0.3, 0.42]], [[0.98, 0.88, 1.0], WHITE],
];
/** The streets' behind it: renders gone grey, ochre and buff. */
const STREETS: ReadonlyArray<readonly [RGB, RGB]> = [
  [[0.92, 0.88, 0.8], [0.4, 0.37, 0.32]], [[0.96, 0.76, 0.52], WHITE], [[0.66, 0.67, 0.67], [0.3, 0.3, 0.31]], [[1.06, 1.04, 1.0], [0.24, 0.25, 0.26]],
  [[0.9, 0.62, 0.5], [0.6, 0.55, 0.46]], [[0.7, 0.76, 0.7], WHITE], [[1.0, 0.88, 0.66], [0.3, 0.2, 0.14]],
];
/** Masonry keeps its own colour, sooted, washed or painted over. */
const MASONRY: ReadonlyArray<readonly [RGB, RGB]> = [
  [[1, 1, 1], [0.44, 0.4, 0.33]], [[0.62, 0.58, 0.56], [0.36, 0.34, 0.31]], [[1.22, 1.12, 0.98], [0.5, 0.47, 0.4]], [[0.86, 0.94, 1.0], [0.2, 0.2, 0.21]], [[1.12, 0.94, 0.8], [0.14, 0.17, 0.15]], [[1.4, 1.38, 1.34], [0.3, 0.3, 0.3]], [[0.46, 0.46, 0.48], [0.5, 0.48, 0.44]],
];

const FACES: Readonly<Record<'beach' | 'stucco' | 'brick' | 'office', readonly Face[]>> = {
  beach: ['ribbon', 'boxes'],
  stucco: ['boxes', 'bays', 'ledges', 'plain', 'piers', 'frame'],
  brick: ['bays', 'piers', 'plain', 'boxes'],
  office: ['piers', 'ledges', 'frame', 'plain'],
};
const TOPS: Readonly<Record<'beach' | 'stucco' | 'brick' | 'office', readonly Top[]>> = {
  beach: ['deco', 'tiles', 'terrace', 'penthouse', 'cornice'],
  stucco: ['tiles', 'cornice', 'deco', 'coping', 'mansard'],
  brick: ['cornice', 'mansard', 'coping', 'penthouse'],
  office: ['coping', 'penthouse', 'cornice', 'terrace'],
};

/** The looks of the city's mid-rise blocks by id, but for `skip`. Those that `towers` gives a crown (towers.ts) keep their corners under it. */
export function blockLooks(layout: CityLayout, skip: ReadonlySet<number>, towers: ReadonlyMap<number, TowerLook>): Map<number, BlockLook> {
  const out = new Map<number, BlockLook>();
  const placed: Array<{ x: number; z: number; look: BlockLook }> = [];
  let named = 0;
  for (const b of layout.buildings) {
    if (b.district === 'country' || b.district === 'downtown' || b.special || skip.has(b.id) || b.roof === 'gable' || b.tiers.length > 2 || b.height < LEAST) continue;
    if (!['hotel', 'stucco', 'brick', 'office'].includes(b.style)) continue;
    const beach = b.district === 'beachfront';
    const kind = beach ? 'beach' : b.style === 'hotel' ? 'stucco' : (b.style as 'stucco' | 'brick' | 'office');
    const { x, z } = rectCentre(b.frame, b.rect);
    const near = placed.map((p) => ({ look: p.look, w: 1 - Math.hypot(p.x - x, p.z - z) / NEAR })).filter((p) => p.w > 0);
    const h = (k: number) => hashInts(b.id, k, 0xb10c) / 4294967296;
    const pick = <T>(all: readonly T[], key: (l: BlockLook) => T, salt: number): T => {
      const from = Math.floor(h(salt) * all.length);
      return all.map((v, i) => ({ v, cost: near.reduce((s, p) => s + (key(p.look) === v ? p.w : 0), 0) + ((i - from + all.length) % all.length) * 1e-3 })).reduce((a, c) => (c.cost < a.cost ? c : a)).v;
    };
    const paints = beach ? BEACH : b.style === 'stucco' || b.style === 'hotel' ? STREETS : MASONRY;
    const paint = pick(paints.map((p) => p[0]), (l) => l.paint, 1);
    // Under a tower's crown the box keeps its corners; a fire escape needs a plain wall, its windows where the box has them.
    const crowned = !!towers.get(b.id) && towers.get(b.id)!.crown !== 'flat';
    const escape = b.style === 'brick' && b.groundSides.length > 0 && h(7) < 0.4;
    const face = escape ? 'plain' : pick(FACES[kind], (l) => l.face, 2);
    const tall = b.height > 20;
    const look: BlockLook = {
      corner: crowned || escape ? 'square' : pick<Corner>(kind === 'beach' ? ['round', 'step', 'cut', 'square'] : kind === 'brick' ? ['square', 'cut', 'square', 'round'] : ['square', 'round', 'cut', 'step'], (l) => l.corner, 3),
      notch: crowned ? null : tall && !escape && h(4) < 0.34 ? 'court' : h(4) < 0.7 ? 'well' : null,
      face,
      top: pick(TOPS[kind], (l) => l.top, 5),
      paint,
      accent: paints.find((p) => p[0] === paint)![1],
      rail: pick<IronPattern | 'wall'>(beach ? ['glass', 'rails', 'wall', 'pickets'] : ['pickets', 'wall', 'mesh', 'rails'], (l) => l.rail, 6),
      escape,
      name: beach && b.style === 'hotel' && tall && !b.sign && b.groundSides.length > 0 ? ROOF_NAMES[named++ % ROOF_NAMES.length]! : '',
    };
    out.set(b.id, look);
    placed.push({ x, z, look });
  }
  return out;
}

/** A stretch of a block's outline and what it is: which way it faces, and whether it is a street's or a court's inside. */
interface Wall {
  run: Run;
  side: Side;
  street: boolean;
  inner: boolean;
}
const SIDES: readonly Side[] = ['S', 'E', 'N', 'W'];

/**
 * The outline of a block over its ground floor: the rectangle `r` with the corners between two of the sides `cut` allows
 * shaped, and a recess `deep` m into side `at`, `wide` m across.
 */
export function blockPlan(r: Rect, corner: Corner, c: number, cut: ReadonlySet<Side>, street: ReadonlySet<Side>, notch: { at: Side; wide: number; deep: number } | null): Wall[] {
  const [w, d] = [r.maxX - r.minX, r.maxZ - r.minZ];
  const frames = [
    { a: [r.minX, r.maxZ], u: [1, 0], len: w }, { a: [r.maxX, r.maxZ], u: [0, -1], len: d },
    { a: [r.maxX, r.minZ], u: [-1, 0], len: w }, { a: [r.minX, r.minZ], u: [0, 1], len: d },
  ] as const;
  const at = (i: number, s: number, o: number): P => {
    const f = frames[i]!;
    return [f.a[0] + f.u[0] * s - f.u[1] * o, f.a[1] + f.u[1] * s + f.u[0] * o];
  };
  // The corner at the end of side i.
  const shaped = SIDES.map((s, i) => corner !== 'square' && cut.has(s) && cut.has(SIDES[(i + 1) % 4]!));
  const out: Wall[] = [];
  SIDES.forEach((side, i) => {
    const on = street.has(side);
    const [s0, s1] = [shaped[(i + 3) % 4] ? c : 0, frames[i]!.len - (shaped[i] ? c : 0)];
    const push = (run: Run, inner = false) => out.push({ run, side, street: on, inner });
    if (notch && notch.at === side && s1 - s0 > notch.wide + 4) {
      const m = (s0 + s1) / 2;
      const [q0, q1, e] = [m - notch.wide / 2, m + notch.wide / 2, -notch.deep];
      push([at(i, s0, 0), at(i, q0, 0)]);
      push([at(i, q0, 0), at(i, q0, e)], true);
      push([at(i, q0, e), at(i, q1, e)], true);
      push([at(i, q1, e), at(i, q1, 0)], true);
      push([at(i, q1, 0), at(i, s1, 0)]);
    } else push([at(i, s0, 0), at(i, s1, 0)]);
    if (!shaped[i]) return;
    const [a, e] = [at(i, s1, 0), at((i + 1) % 4, c, 0)];
    if (corner === 'cut') push([a, e]);
    else if (corner === 'step') {
      const m = at(i, s1, -c);
      push([a, m]);
      push([m, e]);
    } else {
      const o = at(i, s1, -c);
      push(Array.from({ length: 7 }, (_, k): P => {
        const t = (k / 6) * (Math.PI / 2);
        return [o[0] + (a[0] - o[0]) * Math.cos(t) + (e[0] - o[0]) * Math.sin(t), o[1] + (a[1] - o[1]) * Math.cos(t) + (e[1] - o[1]) * Math.sin(t)];
      }));
    }
  });
  return out;
}

export interface BlockDraw extends TowerDraw {
  iron: GeoBuilder;
  /** Small things High alone draws, near the camera. */
  fine: GeoBuilder;
  accent: RGB;
}

const STEEL: RGB = [0.5, 0.52, 0.53];
const IRON: RGB = [0.05, 0.052, 0.055];
const CLOTHS: readonly RGB[] = [[0.7, 0.12, 0.1], [0.08, 0.36, 0.42], [0.8, 0.52, 0.08], [0.75, 0.74, 0.7], [0.1, 0.18, 0.4], [0.7, 0.3, 0.4]];

/** Draws tier `t` of a block from its ground floor's top (or the tier's own foot) up to its roof, without what stands on it. */
export function drawBlockTier(d: BlockDraw, b: Building, t: Tier, look: BlockLook, street: ReadonlySet<Side>, plain: ReadonlySet<Side>, party: ReadonlySet<Side> = new Set()): P[] {
  const first = t === b.tiers[0];
  const [ch, cw] = [d.cell.h, d.cell.w];
  const foot = first ? Math.max(t.y0, d.uv.baseY) : t.y0;
  const start = d.uv.baseY + Math.ceil((foot - d.uv.baseY + (first ? 0 : 0.2)) / ch - 1e-6) * ch;
  const h = (k: number) => hashInts(b.id, k, 0xb10d) / 4294967296;
  const small = Math.min(rectW(t), rectD(t));
  // With no ground floor under it the wall stands in the street, where it must be what the sim says it is.
  const raised = !first || foot > t.y0 + 1;
  const over = first && b.tiers.length > 1 ? b.tiers[1]! : null;
  const room = over ? Math.min(over.minX - t.minX, t.maxX - over.maxX, over.minZ - t.minZ, t.maxZ - over.maxZ) : Infinity;
  const c = Math.min(look.corner === 'round' ? cw * 1.5 : cw, small * 0.28, over ? room * (look.corner === 'round' ? 3 : look.corner === 'cut' ? 1.8 : 0.9) : Infinity);
  const corner = raised && c > 0.9 ? look.corner : 'square';
  const at = look.notch === 'court' ? [...plain][0] : SIDES.find((s) => !street.has(s) && !party.has(s));
  const long = at === 'S' || at === 'N' ? rectW(t) : rectD(t);
  const deep = Math.min(look.notch === 'court' ? 4.5 : 2.6, (at === 'S' || at === 'N' ? rectD(t) : rectW(t)) * 0.3, over ? room - 0.2 : Infinity);
  const notch = raised && look.notch && at && long > cw * 5 && deep > 1.2 ? { at, wide: cw * (look.notch === 'court' && long > cw * 7 ? 3 : 1), deep } : null;
  const walls = blockPlan(t, corner, c, plain, street, notch);
  const runs = walls.map((w) => w.run);
  if (party.size > 0) d = { ...d, blind: new Set(walls.filter((w) => party.has(w.side) && w.run.length === 2 && !w.inner).map((w) => w.run)) };
  const p = points(runs);

  // The ground floor's cornice, and its roof where the walls over it stand back; a setback's own foot.
  if (raised && first) {
    const r: P[] = [[t.minX, t.maxZ], [t.maxX, t.maxZ], [t.maxX, t.minZ], [t.minX, t.minZ]];
    band(d.trim, r, 0.18, foot - 0.12, foot + 0.1, d.cap);
    if (corner !== 'square' || notch) d.roofs.flat(t.minX, t.minZ, t.maxX, t.maxZ, foot + 0.1, { kind: 'world', scale: 6 }, d.roof);
  }
  if (start > foot + 0.02) band(d.trim, p, 0.08, foot, start, d.stone);

  const rhythm: Rhythm = look.face === 'ledges' ? 'horizontal' : look.face === 'piers' ? (h(1) < 0.5 ? 'vertical' : 'bays') : 'grid';
  // The storey a name hangs on stays bare.
  const bare = first && b.sign ? start + ch : start;
  if (bare > start) stretch({ ...d, piers: { every: 0, offset: 0 } }, b, runs, start, bare, 'grid');
  stretch(d, b, runs, bare, t.y1, rhythm);

  const floors: number[] = [];
  for (let y = start; y + ch < t.y1 - 0.5; y += ch) if (y > foot + (first ? 0.4 : 0.8) && y > bare - 0.1) floors.push(y);
  const outer = walls.filter((w) => w.street && !w.inner);
  if (look.face === 'ribbon') for (const [k, y] of floors.entries()) ribbon(d, b, groups(walls, (w) => outer.includes(w)), y, look.rail, k);
  else if (look.face === 'frame') for (const w of outer) if (w.run.length === 2) frame(d, w.run, floors, t.y1, look.rail);
  if (look.face === 'boxes') for (const [wi, w] of walls.entries()) if (w.run.length === 2 && w.street) boxes(d, b, w.run, floors, look.rail, wi, h(2) < 0.5);
  if (look.face === 'bays') for (const [wi, w] of outer.entries()) if (w.run.length === 2) bays(d, b, w.run, bare, t.y1, wi);
  // Window units and lines of washing on the walls without balconies.
  if (look.face !== 'ribbon' && look.face !== 'frame') for (const [wi, w] of walls.entries()) if (w.run.length === 2 && !d.blind?.has(w.run)) units(d, b, w.run, floors, wi, b.district === 'beachfront' ? 0.05 : 0.12);
  return p;
}

/** The walls `on` holds, in their longest unbroken runs round the outline. */
function groups(walls: readonly Wall[], on: (w: Wall) => boolean): P[][] {
  const n = walls.length;
  const start = walls.findIndex((w, i) => on(w) && !on(walls[(i + n - 1) % n]!));
  if (start < 0) return on(walls[0]!) ? [[...points(walls.map((w) => w.run)), walls[0]!.run[0]!]] : [];
  const out: P[][] = [];
  let line: P[] | null = null;
  for (let k = 0; k < n; k++) {
    const w = walls[(start + k) % n]!;
    if (!on(w)) line = null;
    else if (line) line.push(...w.run.slice(1));
    else out.push((line = [...w.run]));
  }
  return out;
}

const normal = (a: P, b: P): P => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
};

/** An open line moved out by `o`, its corners mitred. */
function moved(p: readonly P[], o: number): P[] {
  return p.map((q, i) => {
    const m = i > 0 ? normal(p[i - 1]!, q) : normal(q, p[1]!);
    const n = i + 1 < p.length ? normal(q, p[i + 1]!) : m;
    const k = o / Math.max(0.3, 1 + m[0] * n[0] + m[1] * n[1]);
    return [q[0] + (m[0] + n[0]) * k, q[1] + (m[1] + n[1]) * k];
  });
}

/** A balcony along each line of walls at floor `y`, round the corners with them, parted between the rooms. */
function ribbon(d: BlockDraw, b: Building, lines: readonly P[][], y: number, rail: IronPattern | 'wall', floor: number): void {
  const deep = 1.25;
  const head = y + 1.06;
  for (const line of lines) {
    // Short of the ends of the wall.
    const p = line.map((q) => q);
    const short = (i: number, j: number): P => {
      const [a, e] = [p[i]!, p[j]!];
      const l = Math.hypot(e[0] - a[0], e[1] - a[1]);
      const k = Math.min(0.35, l / 3) / l;
      return [a[0] + (e[0] - a[0]) * k, a[1] + (e[1] - a[1]) * k];
    };
    const [s, e] = [short(0, 1), short(p.length - 1, p.length - 2)];
    p[0] = s;
    p[p.length - 1] = e;
    const [o, r] = [moved(p, deep), moved(p, deep - 0.06)];
    const solid = rail === 'wall' ? y + 0.7 : y + 0.06;
    for (let i = 0; i + 1 < p.length; i++) {
      const [a, q, f, g] = [p[i]!, p[i + 1]!, o[i + 1]!, o[i]!];
      d.trim.quad(g[0], y + 0.02, g[1], f[0], y + 0.02, f[1], q[0], y + 0.02, q[1], a[0], y + 0.02, a[1], UV4, d.cap);
      d.trim.quad(a[0], y - 0.2, a[1], q[0], y - 0.2, q[1], f[0], y - 0.2, f[1], g[0], y - 0.2, g[1], UV4, scaleRgb(d.cap, 0.92));
      d.trim.wall(g[0], g[1], f[0], f[1], y - 0.2, solid, { kind: 'world', scale: 3 }, rail === 'wall' ? d.stone : d.cap);
      if (rail === 'wall') d.trim.wall(f[0], f[1], g[0], g[1], y, solid, { kind: 'world', scale: 3 }, scaleRgb(d.stone, 0.9));
      const [m, n] = [r[i]!, r[i + 1]!];
      ironFace(d.iron, rail === 'wall' ? 'rails' : rail, [m[0], solid, m[1]], [n[0], solid, n[1]], [n[0], head, n[1]], [m[0], head, m[1]], STEEL);
      // Party screens, and what people leave out.
      const len = Math.hypot(q[0] - a[0], q[1] - a[1]);
      if (len < d.cell.w * 1.5) continue;
      const run: Run = [a, q];
      const rooms = Math.max(1, Math.round(len / (d.cell.w * 2)));
      for (let k = 1; k < rooms; k++) rib(d.trim, run, (len * k) / rooms - 0.06, (len * k) / rooms + 0.06, 0, deep - 0.12, y, y + 2.1, d.stone, true);
      for (let k = 0; k < rooms; k++) furnish(d, b, run, (len * (k + 0.5)) / rooms, deep, y, floor * 31 + k + i * 7);
    }
    for (const [a, q] of [[p[0]!, o[0]!], [o[o.length - 1]!, p[p.length - 1]!]] as const) {
      d.trim.wall(a[0], a[1], q[0], q[1], y - 0.2, solid, { kind: 'world', scale: 3 }, d.cap);
      ironFace(d.iron, rail === 'wall' ? 'rails' : rail, [a[0], solid, a[1]], [q[0], solid, q[1]], [q[0], head, q[1]], [a[0], head, a[1]], STEEL);
    }
  }
}

/** A lounger, a chair or a towel over the rail on a balcony `deep` m deep, at `s` along `run`. */
function furnish(d: BlockDraw, b: Building, run: Run, s: number, deep: number, y: number, salt: number): void {
  const h = hashInts(b.id, salt, 0xf4e);
  const cloth = CLOTHS[h % CLOTHS.length]!;
  const k = (h >>> 8) % 5;
  if (k === 0) {
    rib(d.fine, run, s - 0.9, s + 0.5, 0.35, 0.95, y + 0.28, y + 0.34, WHITE, true);
    rib(d.fine, run, s + 0.5, s + 0.58, 0.35, 0.95, y + 0.3, y + 0.85, cloth, true);
  } else if (k === 1) {
    for (const q of [-0.55, 0.45]) {
      rib(d.fine, run, s + q - 0.24, s + q + 0.24, 0.3, 0.75, y + 0.4, y + 0.45, cloth, true);
      rib(d.fine, run, s + q - 0.24, s + q + 0.24, 0.26, 0.3, y + 0.4, y + 0.9, cloth, true);
    }
  } else if (k === 2) rib(d.fine, run, s - 0.4, s + 0.4, deep - 0.09, deep + 0.03, y + 0.45, y + 1.1, cloth, true);
}

/** A balcony to a window, at every other one in step or staggered from floor to floor. */
function boxes(d: BlockDraw, b: Building, run: Run, floors: readonly number[], rail: IronPattern | 'wall', wi: number, stagger: boolean): void {
  const len = lengthOf(run);
  const cw = d.cell.w;
  const n = Math.floor(len / cw + 0.02);
  if (n < 2) return;
  const s0 = (len - n * cw) / 2;
  const deep = 1.05;
  const P3 = framer(run);
  floors.forEach((y, k) => {
    for (let c = 0; c < n; c++) {
      if ((c + (stagger ? k : 0)) % 2 !== (n % 2 === 0 ? 0 : 1) && n > 2) continue;
      const [a, e] = [s0 + c * cw + 0.18, s0 + (c + 1) * cw - 0.18];
      rib(d.trim, run, a, e, 0, deep, y - 0.18, y + 0.02, d.cap, true);
      d.trim.quad(...P3(a, 0, y - 0.18), ...P3(e, 0, y - 0.18), ...P3(e, deep, y - 0.18), ...P3(a, deep, y - 0.18), UV4, scaleRgb(d.cap, 0.92));
      const foot = rail === 'wall' ? y + 0.75 : y + 0.04;
      const pat = rail === 'wall' ? 'rails' : rail;
      const tone = pat === 'pickets' || pat === 'mesh' ? IRON : STEEL;
      if (rail === 'wall') {
        rib(d.trim, run, a, e, deep - 0.09, deep, y, foot, d.stone, true);
        for (const s of [a, e - 0.09]) rib(d.trim, run, s, s + 0.09, 0, deep - 0.09, y, foot, d.stone, true);
      }
      const o = deep - 0.05;
      ironFace(d.iron, pat, P3(a + 0.04, o, foot), P3(e - 0.04, o, foot), P3(e - 0.04, o, y + 1.06), P3(a + 0.04, o, y + 1.06), tone);
      for (const s of [a + 0.04, e - 0.04]) ironFace(d.iron, pat, P3(s, 0, foot), P3(s, o, foot), P3(s, o, y + 1.06), P3(s, 0, y + 1.06), tone);
      furnish(d, b, run, (a + e) / 2, deep, y, k * 53 + c + wi * 977);
    }
  });
}

type V3 = [number, number, number];
/** Points of a straight run's own frame: `s` along it, `o` out, at height `y`. */
function framer(run: Run): (s: number, o: number, y: number) => V3 {
  const [a, b] = [run[0]!, run[1]!];
  const l = lengthOf(run);
  const [ux, uz] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  return (s, o, y) => [a[0] + ux * s - uz * o, y, a[1] + uz * s + ux * o];
}

/** A concrete frame before the wall: posts at every window, a slab to every storey, a rail between them. */
function frame(d: BlockDraw, run: Run, floors: readonly number[], top: number, rail: IronPattern | 'wall'): void {
  const len = lengthOf(run);
  const cw = d.cell.w;
  const n = Math.floor(len / cw + 0.02);
  if (n < 1 || floors.length === 0) return;
  const s0 = (len - n * cw) / 2;
  const out = 1.0;
  const P3 = framer(run);
  const [y0, y1] = [floors[0]! - 0.25, top - 0.4];
  for (let c = 0; c <= n; c++) rib(d.trim, run, s0 + c * cw - 0.13, s0 + c * cw + 0.13, 0, out, y0, y1, d.cap, true);
  for (const y of [...floors, y1]) {
    rib(d.trim, run, s0 - 0.13, s0 + n * cw + 0.13, 0, out - 0.06, y - 0.25, y, d.cap, true);
    d.trim.quad(...P3(s0, 0, y - 0.25), ...P3(s0 + n * cw, 0, y - 0.25), ...P3(s0 + n * cw, out - 0.06, y - 0.25), ...P3(s0, out - 0.06, y - 0.25), UV4, scaleRgb(d.cap, 0.92));
    if (y === y1) continue;
    const o = out - 0.18;
    ironFace(d.iron, rail === 'wall' ? 'glass' : rail, P3(s0, o, y), P3(s0 + n * cw, o, y), P3(s0 + n * cw, o, y + 1.02), P3(s0, o, y + 1.02), STEEL);
  }
}

/** Bay windows: boxes standing out of every third window's column, up from the first floor to under the roof. */
function bays(d: BlockDraw, b: Building, run: Run, y0: number, top: number, wi: number): void {
  const len = lengthOf(run);
  const cw = d.cell.w;
  const n = Math.floor(len / cw + 0.02);
  if (n < 3 || top - y0 < d.cell.h * 2) return;
  const s0 = (len - n * cw) / 2;
  const y1 = y0 + Math.floor((top - 0.9 - y0) / d.cell.h) * d.cell.h;
  const out = 0.8;
  const P3 = framer(run);
  const every = n >= 7 ? 3 : 2;
  const first = Math.floor(((n - 1) % every) / 2);
  for (let c = first; c < n; c += every) {
    const [a, e] = [s0 + c * cw, s0 + (c + 1) * cw];
    const [q, r] = [P3(a, out, 0), P3(e, out, 0)];
    d.facade.wall(q[0], q[2], r[0], r[2], y0, y1, d.uv, d.wall, (hashInts(b.id, wi, c) % 32) * cw);
    for (const [s, f, g] of [[a, 0, out], [e, out, 0]] as const) {
      const [m, k] = [P3(s, f, 0), P3(s, g, 0)];
      d.trim.wall(m[0], m[2], k[0], k[2], y0, y1, { kind: 'world', scale: 3 }, d.stone);
    }
    for (let y = y0; y <= y1 + 0.01; y += d.cell.h) rib(d.trim, run, a - 0.06, e + 0.06, 0, out + 0.08, y - 0.14, y + 0.08, d.cap, true);
    // Its underside, shallow enough to leave the shop's sign below it clear, and its little roof.
    d.trim.quad(...P3(a, 0, y0 - 0.24), ...P3(e, 0, y0 - 0.24), ...P3(e, out, y0 - 0.14), ...P3(a, out, y0 - 0.14), UV4, d.cap);
    d.trim.quad(...P3(a - 0.06, out + 0.08, y1 + 0.08), ...P3(e + 0.06, out + 0.08, y1 + 0.08), ...P3(e - 0.2, 0, y1 + 0.6), ...P3(a + 0.2, 0, y1 + 0.6), UV4, ROOFINGS[b.id % 2]!);
  }
}

/** Air conditioners in some of a wall's windows. */
function units(d: BlockDraw, b: Building, run: Run, floors: readonly number[], wi: number, share: number): void {
  const len = lengthOf(run);
  const cw = d.cell.w;
  const n = Math.floor(len / cw + 0.02);
  const s0 = (len - n * cw) / 2;
  for (const [k, y] of floors.entries()) {
    for (let c = 0; c < n; c++) {
      const h = hashInts(b.id, k * 64 + c, wi, 0xac);
      if (h / 4294967296 >= share) continue;
      const s = s0 + (c + 0.38 + 0.24 * ((h >>> 5) % 2)) * cw;
      rib(d.trim, run, s - 0.36, s + 0.36, 0, 0.42, y + 0.78, y + 1.22, [0.62, 0.62, 0.58], true);
      rib(d.fine, run, s - 0.3, s + 0.3, 0.42, 0.43, y + 0.84, y + 1.16, [0.2, 0.2, 0.2]);
    }
  }
}

/** The largest part of the roof `r` clear of the layout's own things on it. */
export function clearOf(b: Building, y: number, r: Rect): Rect | null {
  const props = b.roofProps.filter((p) => Math.abs(p.y - y) < 0.5).map((p) => ({ minX: p.x - p.w / 2 - 0.9, maxX: p.x + p.w / 2 + 0.9, minZ: p.z - p.d / 2 - 0.9, maxZ: p.z + p.d / 2 + 0.9 }));
  const xs = [r.minX, r.maxX, ...props.flatMap((p) => [p.minX, p.maxX])].filter((x) => x >= r.minX && x <= r.maxX);
  const zs = [r.minZ, r.maxZ, ...props.flatMap((p) => [p.minZ, p.maxZ])].filter((z) => z >= r.minZ && z <= r.maxZ);
  let best: Rect | null = null;
  let most = 24;
  for (const x0 of xs) for (const x1 of xs) for (const z0 of zs) for (const z1 of zs) {
    if (Math.min(x1 - x0, z1 - z0) < 4 || (x1 - x0) * (z1 - z0) <= most) continue;
    if (props.some((p) => p.minX < x1 - 1e-6 && p.maxX > x0 + 1e-6 && p.minZ < z1 - 1e-6 && p.maxZ > z0 + 1e-6)) continue;
    best = { minX: x0, maxX: x1, minZ: z0, maxZ: z1 };
    most = (x1 - x0) * (z1 - z0);
  }
  return best;
}

/** What a block's roof leaves of its ordinary items: the ground taken up on it, and how high a floor stands there now. */
export interface Taken {
  rect: Rect;
  lift: number;
}

/** Draws the roofline over outline `p` of tier `t` and, on a top tier, what is built on it. */
export function drawBlockTop(d: BlockDraw, b: Building, t: Tier, look: BlockLook, p: readonly P[], main: Side): Taken | null {
  const y = t.y1;
  const g = d.trim;
  const last = t === b.tiers[b.tiers.length - 1];
  const small = Math.min(rectW(t), rectD(t));
  const h = (k: number) => hashInts(b.id, k, 0xb10e) / 4294967296;
  const top: Top = last ? look.top : b.district === 'beachfront' ? 'terrace' : 'coping';
  const free = clearOf(b, y, inset(t, Math.min(2.6, small * 0.16)));
  if (top === 'tiles') {
    // A skirt of clay tiles over deep eaves.
    lid(d.roofs, p, y, d.roof);
    const [eave, ridge] = [outset(p, 0.75), outset(p, -1.3)];
    const c: RGB = h(1) < 0.7 ? [0.42, 0.16, 0.085] : [0.3, 0.12, 0.075];
    p.forEach((_, i) => {
      const j = (i + 1) % p.length;
      const [a, e, f, q] = [eave[i]!, eave[j]!, ridge[j]!, ridge[i]!];
      g.quad(a[0], y - 0.05, a[1], e[0], y - 0.05, e[1], f[0], y + 1.25, f[1], q[0], y + 1.25, q[1], UV4, c);
    });
    ring(g, eave, p, y - 0.07, scaleRgb(d.cap, 0.8), false);
    wallsRound(g, eave, y - 0.2, y - 0.05, d.cap);
    wallsRound(g, ridge, y, y + 1.25, scaleRgb(d.stone, 0.75), true);
    band(g, p, 0.12, y - 0.75, y - 0.45, d.cap);
  } else if (top === 'mansard') {
    lid(d.roofs, p, y, d.roof);
    band(g, p, 0.45, y - 0.35, y + 0.05, d.cap);
    const rise = 2.7;
    const back = outset(p, -1.0);
    const c = ROOFINGS[1 + Math.floor(h(1) * 2)]!;
    p.forEach((a, i) => {
      const j = (i + 1) % p.length;
      const [e, f, q] = [p[j]!, back[j]!, back[i]!];
      g.quad(a[0], y + 0.05, a[1], e[0], y + 0.05, e[1], f[0], y + rise, f[1], q[0], y + rise, q[1], UV4, c);
      const len = Math.hypot(e[0] - a[0], e[1] - a[1]);
      const n = Math.floor((len - 1.6) / (d.cell.w * 1.6));
      for (let k = 0; k < n; k++) {
        const s = (len * (k + 0.5)) / n;
        const run: Run = [a, e];
        rib(g, run, s - 0.75, s + 0.75, -0.95, -0.02, y + 0.45, y + 2.25, d.cap, true);
        rib(g, run, s - 0.5, s + 0.5, -0.1, 0.0, y + 0.7, y + 2.0, [0.05, 0.06, 0.07]);
      }
    });
    band(g, back, 0.1, y + rise, y + rise + 0.16, d.cap);
    wallsRound(g, back, y, y + rise + 0.16, scaleRgb(d.stone, 0.7), true);
  } else if (top === 'cornice') {
    roofOver(d, p, y, 0.95);
    band(g, p, 0.3, y - 1.05, y - 0.85, d.cap);
    band(g, p, 0.85, y - 0.22, y + 0.12, d.cap);
    band(g, p, 0.6, y - 0.4, y - 0.22, scaleRgb(d.cap, 0.92));
    p.forEach((a, i) => {
      const e = p[(i + 1) % p.length]!;
      const len = Math.hypot(e[0] - a[0], e[1] - a[1]);
      const n = Math.floor(len / 1.3);
      for (let k = 0; k < n; k++) rib(g, [a, e], (len * (k + 0.5)) / n - 0.11, (len * (k + 0.5)) / n + 0.11, 0, 0.55, y - 0.85, y - 0.4, d.cap);
    });
  } else if (top === 'deco') {
    // Bands along the parapet, and over the middle of the main front a stepped panel with fins up its face.
    roofOver(d, p, y, 1.3);
    for (const q of [0.25, 0.6, 0.95]) band(g, p, 0.1, y + q, y + q + 0.12, d.cap);
    const [a, e]: [P, P] = main === 'S' ? [[t.minX, t.maxZ], [t.maxX, t.maxZ]] : main === 'E' ? [[t.maxX, t.maxZ], [t.maxX, t.minZ]] : main === 'N' ? [[t.maxX, t.minZ], [t.minX, t.minZ]] : [[t.minX, t.minZ], [t.minX, t.maxZ]];
    const run: Run = [a, e];
    const m = lengthOf(run) / 2;
    for (const [half, up] of [[Math.min(m * 0.55, 5), 2.1], [Math.min(m * 0.38, 3.4), 3.2]] as const) {
      rib(g, run, m - half, m + half, -0.5, 0.06, y, y + up, d.stone, true);
      const P3 = framer(run);
      const back = [P3(m + half, -0.5, y), P3(m - half, -0.5, y), P3(m - half, -0.5, y + up), P3(m + half, -0.5, y + up)] as const;
      g.quad(...back[0], ...back[1], ...back[2], ...back[3], UV4, scaleRgb(d.stone, 0.85));
      rib(g, run, m - half - 0.08, m + half + 0.08, -0.58, 0.14, y + up, y + up + 0.14, d.cap, true);
    }
    for (const s of [-0.9, 0, 0.9]) rib(g, run, m + s - 0.14, m + s + 0.14, -0.3, 0.5, y - d.cell.h, y + 4.4 - Math.abs(s) * 0.8, d.accent, true);
  } else if (top === 'terrace') {
    lid(d.roofs, p, y, last ? [0.72, 0.6, 0.46] : d.roof);
    band(g, p, 0.14, y - 0.3, y + 0.12, d.cap);
    const r = outset(p, -0.12);
    r.forEach((a, i) => {
      const e = r[(i + 1) % r.length]!;
      ironFace(d.iron, 'glass', [a[0], y + 0.12, a[1]], [e[0], y + 0.12, e[1]], [e[0], y + 1.15, e[1]], [a[0], y + 1.15, a[1]], STEEL);
    });
  } else {
    roofOver(d, p, y, top === 'penthouse' ? 0.7 : 1.0);
    band(g, p, 0.16, y - 0.45, y - 0.2, d.cap);
  }
  if (!last || !free) return null;
  if (top === 'penthouse' && rectW(free) > 6 && rectD(free) > 6) {
    // A storey set back from the edge, glazed, its roof slab flying out over its terrace.
    const [r, up] = [inset(free, 0.4), d.cell.h];
    const runs = blockPlan(r, 'square', 0, new Set(), new Set(), null).map((w) => w.run);
    d.facade.seed = facadeSeed(y + up, d.night);
    stretch({ ...d, uv: { ...d.uv, baseY: y } }, b, runs, y, y + up, 'grid');
    const q = points(runs);
    band(g, q, 0.95, y + up, y + up + 0.28, d.cap);
    lid(d.roofs, q, y + up + 0.28, d.roof);
    return { rect: outset4(r, 0.95), lift: up + 0.28 };
  }
  if (top === 'terrace') {
    poolDeck(d, b, free, y);
    return { rect: free, lift: -1 };
  }
  return null;
}

const outset4 = (r: Rect, k: number): Rect => inset(r, -k);

/** A pool with its coping, rows of loungers under umbrellas, tubs of green and a pergola, on `r` at height `y`. */
export function poolDeck(d: BlockDraw, b: Building, r: Rect, y: number): void {
  const g = d.trim;
  const uv = { kind: 'world', scale: 3 } as const;
  const alongX = rectW(r) >= rectD(r);
  const [L, D] = alongX ? [rectW(r), rectD(r)] : [rectD(r), rectW(r)];
  const box = (s0: number, s1: number, o0: number, o1: number, y0: number, y1: number, c: RGB, to = g) => (alongX ? to.box(r.minX + s0, y + y0, r.minZ + o0, r.minX + s1, y + y1, r.minZ + o1, { uv, color: c, bottom: true }) : to.box(r.minX + o0, y + y0, r.minZ + s0, r.minX + o1, y + y1, r.minZ + s1, { uv, color: c, bottom: true }));
  box(0, L, 0, D, 0, 0.12, [0.62, 0.56, 0.47]);
  const [p0, p1, q0, q1] = [L * 0.08, L * 0.62, D * 0.12, Math.min(D * 0.55, D * 0.12 + 5)];
  box(p0 - 0.35, p1 + 0.35, q0 - 0.35, q1 + 0.35, 0.12, 0.34, WHITE);
  box(p0, p1, q0, q1, 0.34, 0.35, [0.05, 0.36, 0.42]);
  // Lighter at the steps end, the lanes' lines under the water.
  box(p0, p0 + (p1 - p0) * 0.22, q0, q1, 0.35, 0.355, [0.16, 0.5, 0.52]);
  for (let o = q0 + 1.2; o < q1 - 0.8; o += 1.4) box(p0 + 0.4, p1 - 0.4, o, o + 0.12, 0.352, 0.36, [0.03, 0.24, 0.32]);
  const cloth = CLOTHS[hashInts(b.id, 0x9001) % CLOTHS.length]!;
  const n = Math.floor((p1 - p0) / 1.5);
  const o0 = q1 + 0.9;
  if (o0 + 2 < D) for (let k = 0; k < n; k++) {
    const s = p0 + 0.3 + k * 1.5;
    box(s, s + 0.65, o0, o0 + 1.35, 0.36, 0.44, WHITE);
    box(s, s + 0.65, o0 + 1.35, o0 + 1.42, 0.38, 0.95, k % 2 ? WHITE : cloth);
    if (k % 2 === 0) {
      const [x, z] = alongX ? [r.minX + s + 1.05, r.minZ + o0 + 0.8] : [r.minX + o0 + 0.8, r.minZ + s + 1.05];
      prism(g, x, z, 0.035, 0.035, y + 0.12, y + 2.3, 5, WHITE, false);
      prism(g, x, z, 1.15, 0, y + 2.0, y + 2.6, 8, k % 4 ? WHITE : cloth);
    }
  }
  // The pergola and its benches at the far end.
  const [e0, e1] = [L * 0.7, L - 0.3];
  if (e1 - e0 > 2) {
    const wood: RGB = [0.36, 0.24, 0.15];
    for (const s of [e0, e1 - 0.14]) for (const o of [0.4, D - 0.55]) box(s, s + 0.14, o, o + 0.14, 0.12, 2.6, wood);
    for (const o of [0.4, D - 0.55]) box(e0 - 0.2, e1 + 0.2, o, o + 0.14, 2.6, 2.8, wood);
    for (let s = e0; s < e1; s += 0.55) box(s, s + 0.07, 0.1, D - 0.1, 2.8, 2.94, wood);
    box(e0 + 0.5, e1 - 0.4, D * 0.5 - 0.4, D * 0.5 + 0.4, 0.55, 0.62, wood);
    for (const o of [D * 0.5 - 1.1, D * 0.5 + 0.7]) box(e0 + 0.5, e1 - 0.4, o, o + 0.4, 0.3, 0.55, cloth);
  }
  for (let k = 0; k < 5; k++) {
    const s = 0.2 + ((L - 1.2) * k) / 4;
    box(s, s + 0.8, D - 0.6, D - 0.1, 0.12, 0.6, [0.4, 0.36, 0.3]);
    box(s + 0.06, s + 0.74, D - 0.56, D - 0.14, 0.6, 1.15, [0.06, 0.15 + 0.03 * (k % 3), 0.05]);
  }
}

/** The ordinary roof items that stand clear of what was built there, those wholly on it lifted onto its roof. */
export function itemsOver(items: readonly RooftopItem[], taken: Taken | null): RooftopItem[] {
  if (!taken) return [...items];
  const { rect: r, lift } = taken;
  return items.flatMap((it) => {
    if (it.maxX < r.minX || it.minX > r.maxX || it.maxZ < r.minZ || it.minZ > r.maxZ) return [it];
    if (lift > 0 && it.kind !== 'billboard' && it.minX > r.minX + 1.2 && it.maxX < r.maxX - 1.2 && it.minZ > r.minZ + 1.2 && it.maxZ < r.maxZ - 1.2) return [{ ...it, y0: it.y0 + lift, y1: it.y1 + lift }];
    return [];
  });
}

/** Lines of washing and satellite dishes on what the items leave of the roof. */
export function drawRoofLife(d: BlockDraw, b: Building, t: Tier, items: readonly RooftopItem[], taken: Taken | null): void {
  const y = t.y1;
  const h = (k: number) => hashInts(b.id, k, 0x5a7) / 4294967296;
  const busy = [...items, ...(taken ? [taken.rect] : []), ...b.roofProps.map((p) => ({ minX: p.x - p.w / 2, maxX: p.x + p.w / 2, minZ: p.z - p.d / 2, maxZ: p.z + p.d / 2 }))];
  const r = inset(t, 1.5);
  const spot = (w: number, dd: number, salt: number): [number, number] | null => {
    for (let k = 0; k < 8; k++) {
      const x = r.minX + h(salt + k * 2) * (rectW(r) - w);
      const z = r.minZ + h(salt + k * 2 + 1) * (rectD(r) - dd);
      if (rectW(r) > w && rectD(r) > dd && !busy.some((o) => o.minX < x + w + 0.4 && o.maxX > x - 0.4 && o.minZ < z + dd + 0.4 && o.maxZ > z - 0.4)) {
        busy.push({ minX: x, maxX: x + w, minZ: z, maxZ: z + dd });
        return [x, z];
      }
    }
    return null;
  };
  for (let k = 0; k < 1 + Math.floor(h(1) * 4); k++) {
    const at = spot(1, 1, 20 + k * 20);
    if (!at) continue;
    const [x, z] = [at[0] + 0.5, at[1] + 0.5];
    prism(d.trim, x, z, 0.04, 0.04, y, y + 0.9, 5, STEEL, false);
    // A dish: a shallow cone tipped to the south-west, both its faces.
    const [nx, ny, nz] = [-0.5, 0.55, 0.67];
    const [ux, uz] = [nz / Math.hypot(nx, nz), -nx / Math.hypot(nx, nz)];
    const [vx, vy, vz] = [ny * uz, nz * ux - nx * uz, -ny * ux];
    const c: V3 = [x, y + 1.05, z];
    const at2 = (a: number): V3 => [c[0] + (ux * Math.cos(a) + vx * Math.sin(a)) * 0.42 + nx * 0.12, c[1] + vy * Math.sin(a) * 0.42 + ny * 0.12, c[2] + (uz * Math.cos(a) + vz * Math.sin(a)) * 0.42 + nz * 0.12];
    for (let i = 0; i < 10; i++) {
      const [a, e] = [at2((i / 10) * Math.PI * 2), at2(((i + 1) / 10) * Math.PI * 2)];
      d.trim.tri(...c, ...a, ...e, [0.5, 0.5, 0, 0, 1, 0], [0.7, 0.7, 0.68]);
      d.trim.tri(...c, ...e, ...a, [0.5, 0.5, 0, 0, 1, 0], [0.5, 0.5, 0.49]);
    }
  }
  if (b.style === 'office' || b.district === 'beachfront' || h(2) < 0.4) return;
  const at = spot(5.4, 2.4, 200);
  if (!at) return;
  const [x, z] = at;
  for (const q of [0, 5.4]) d.trim.box(x + q - 0.04, y, z - 0.04, x + q + 0.04, y + 2.1, z + 0.04, { uv: { kind: 'world', scale: 3 }, color: STEEL });
  for (const [li, o] of [0, 1.1, 2.2].entries()) {
    for (let k = 0; k < 6; k++) {
      const q = hashInts(b.id, li, k, 0x3a5);
      if (q % 4 === 0) continue;
      const [a, e, drop] = [x + 0.25 + k * 0.85, x + 0.25 + k * 0.85 + 0.45 + 0.3 * ((q >>> 4) % 2), 0.7 + 0.5 * ((q >>> 6) % 2)];
      const c = CLOTHS[(q >>> 8) % CLOTHS.length]!;
      const zz = z + o;
      d.trim.quad(a, y + 2 - drop, zz, e, y + 2 - drop, zz + 0.08, e, y + 2, zz, a, y + 2, zz, UV4, c);
      d.trim.quad(e, y + 2 - drop, zz + 0.08, a, y + 2 - drop, zz, a, y + 2, zz, e, y + 2, zz, UV4, scaleRgb(c, 0.8));
    }
  }
}

/** The steel that holds a name up over the roof along side `side`; returns where its board stands. */
export function roofSign(d: BlockDraw, t: Tier, side: Side): { x: number; y: number; z: number; w: number } {
  const ns = side === 'N' || side === 'S';
  const w = Math.min((ns ? rectW(t) : rectD(t)) * 0.8, 15);
  const [cx, cz] = [(t.minX + t.maxX) / 2, (t.minZ + t.maxZ) / 2];
  const [x, z] = side === 'S' ? [cx, t.maxZ - 0.9] : side === 'N' ? [cx, t.minZ + 0.9] : side === 'E' ? [t.maxX - 0.9, cz] : [t.minX + 0.9, cz];
  const back = side === 'S' || side === 'E' ? -1 : 1;
  const y = t.y1 + 1.7;
  const n = Math.max(3, Math.round(w / 2.4));
  const uv = { kind: 'world', scale: 3 } as const;
  const post = (s: number, o: number, y0: number, y1: number, r = 0.05) => {
    const [px, pz] = ns ? [x + s, z + o * back] : [x + o * back, z + s];
    d.trim.box(px - r, y0, pz - r, px + r, y1, pz + r, { uv, color: IRON });
  };
  for (let k = 0; k <= n; k++) {
    const s = -w / 2 + (w * k) / n;
    post(s, 0.12, t.y1, y + w * 0.13);
    post(s, 1.2, t.y1, y + 0.4);
    const mid = y + 0.35;
    const [a, e] = ns ? [[x + s, z + 0.12 * back], [x + s, z + 1.2 * back]] : [[x + 0.12 * back, z + s], [x + 1.2 * back, z + s]];
    d.trim.box(Math.min(a[0]!, e[0]!) - 0.04, mid, Math.min(a[1]!, e[1]!) - 0.04, Math.max(a[0]!, e[0]!) + 0.04, mid + 0.08, Math.max(a[1]!, e[1]!) + 0.04, { uv, color: IRON });
  }
  for (const q of [0, 0.5, 1]) {
    const yy = y + w * 0.125 * q;
    const o = 0.1 * back;
    if (ns) d.trim.box(x - w / 2, yy - 0.05, Math.min(z + o, z + o * 1.8), x + w / 2, yy + 0.05, Math.max(z + o, z + o * 1.8), { uv, color: IRON });
    else d.trim.box(Math.min(x + o, x + o * 1.8), yy - 0.05, z - w / 2, Math.max(x + o, x + o * 1.8), yy + 0.05, z + w / 2, { uv, color: IRON });
  }
  return { x, y, z, w };
}
