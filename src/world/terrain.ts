// The city's rises: Hillcrest Green's hill and Azura Point's bluff, the only ground higher than a curb apart from the
// decks and ramps. They stand only where nothing assumes flat ground (no road, sidewalk, walk node outside the Azura
// Point path, or building footprint), so the lane graph, traffic and the AI keep their flat world. Pure data and
// queries, no rendering: settleTerrain lays the rises into the layout last and lifts the props onto them, StaticWorld
// adds them to baseGround, tests lines of sight against them (as combat does shots) and buries sight cores in them for
// the rays that know only the collider grid, and the renderers draw the ground, the cliffs and the sign.

import { CURB_H } from './constants';
import type { CityLayout, Rect } from './layout';

export interface Rise {
  name: string;
  /**
   * 'bell': an elliptical cosine bell, flat on its plateau; 'climb': a slope northward (towards -z) only, flat beyond;
   * 'ridge': a crest along z, flat across its top, falling away in a cosine to the east and west and at either end.
   */
  kind: 'bell' | 'climb' | 'ridge';
  /** Bell: its centre. Climb: the middle of its width, and the z its foot runs along. Ridge: its crest's x, and the middle of the crest's full height along z. */
  cx: number;
  cz: number;
  /** Bell: its semi-axes (m). Climb: half its width, and the run (m) north of its foot over which it climbs. Ridge: its east run, and half the length of its crest at full height. */
  rx: number;
  rz: number;
  /** Bell: the plateau's radius along x (m; along z it scales with rz). Climb: the flat beyond the run (m). Ridge: half the flat crest's width. */
  plateau: number;
  /** Highest it reaches above the ground it stands on (m). */
  height: number;
  /** Where it can be above 0. */
  bounds: Rect;
  /** Climb: the land it covers (a headland's rects), 0 off it. A bell or a ridge covers its whole bounds (none listed). */
  within: Rect[];
  /** Climb, on a plan that bends: whether there is land at a place in there, up to the cliff. */
  land?: (x: number, z: number) => boolean;
  /** Ridge: its west run, and the runs (m) over which its crest falls away at the north and the south end. */
  runs?: { west: number; north: number; south: number };
  /**
   * Ridge: a pass cut across it along the line z = `z`, carved flat (0) within `flat` m of the line and climbing back to
   * the ridge in a cosine over the next `run` m, so a road crosses at ground level between rock walls. `bank`: a cosine
   * bell of `height` m added to the ridge (carved with it), over the ellipse of semi-axes rx, rz round (cx, cz), which
   * stands the wall on a low side as high as the other.
   */
  cut?: { z: number; flat: number; run: number; bank?: { cx: number; cz: number; rx: number; rz: number; height: number } };
}

/** Hillcrest Green's hill, on the park's fountain: 20% at its steepest across x, 17% along z, 0 a good 7 m inside the lot. */
const HILL = { name: 'Hillcrest Green', rx: 68, rz: 78, plateau: 14, height: 7 } as const;
/**
 * Azura Point's bluff: from the promenade up to 10 m over 72 m (a smoothstep, 20.8% at its steepest, with no
 * cross-slope), flat out to the tip.
 */
const BLUFF = { name: 'Azura Point', run: 72, height: 10 } as const;

/** The sight cores: one box per CORE_STEP m of rise from 1 m up, buried CORE_COVER m deep and inset CORE_INSET m. */
const CORE_STEP = 2;
export const CORE_COVER = 0.5;
/**
 * How far (m) a core keeps inside the contour it is buried under: farther than any body, free-space check or camera that
 * tests a collider's height band against the ground under its own centre reaches from that centre (a bus's half
 * diagonal is 6.1 m), so whatever comes over a core stands on its cover.
 */
export const CORE_INSET = 6.5;

/** Height (m above the curb) of the rises at (x, z). Hot: baseGround calls it, so each rise's bounds reject first. */
export function riseAt(rises: readonly Rise[], x: number, z: number): number {
  let h = 0;
  for (let i = 0; i < rises.length; i++) {
    const r = rises[i]!;
    const b = r.bounds;
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
    h += r.kind === 'bell' ? bellAt(r, x, z) : r.kind === 'climb' ? climbAt(r, x, z) : ridgeAt(r, x, z);
  }
  return h;
}

/** 1 within `flat` of the middle, falling in a half cosine to 0 over `run` m beyond it. */
function falloff(d: number, flat: number, run: number): number {
  const s = (Math.abs(d) - flat) / run;
  if (s <= 0) return 1;
  if (s >= 1) return 0;
  return (1 + Math.cos(Math.PI * s)) / 2;
}

function ridgeAt(r: Rise, x: number, z: number): number {
  const runs = r.runs!;
  const h = r.height * falloff(x - r.cx, r.plateau, x > r.cx ? r.rx : runs.west) * falloff(z - r.cz, r.rz, z < r.cz ? runs.north : runs.south);
  if (!r.cut) return h;
  const { bank } = r.cut;
  const s = bank ? Math.hypot((x - bank.cx) / bank.rx, (z - bank.cz) / bank.rz) : 1;
  const lift = bank && s < 1 ? (bank.height * (1 + Math.cos(Math.PI * s))) / 2 : 0;
  return (h + lift) * (1 - falloff(z - r.cut.z, r.cut.flat, r.cut.run));
}

/** A ridge's bounds: its flanks' and ends' feet. */
export function ridgeBounds(r: Omit<Rise, 'bounds'>): Rect {
  const runs = r.runs!;
  return { minX: r.cx - r.plateau - runs.west, minZ: r.cz - r.rz - runs.north, maxX: r.cx + r.plateau + r.rx, maxZ: r.cz + r.rz + runs.south };
}

function bellAt(r: Rise, x: number, z: number): number {
  const s = Math.hypot((x - r.cx) / r.rx, (z - r.cz) / r.rz);
  const p = r.plateau / r.rx;
  if (s <= p) return r.height;
  if (s >= 1) return 0;
  return (r.height * (1 + Math.cos((Math.PI * (s - p)) / (1 - p)))) / 2;
}

/** Hillcrest Green's hill among the rises. */
export function hillRise(rises: readonly Rise[]): Rise {
  return rises.find((r) => r.name === HILL.name)!;
}

function climbAt(r: Rise, x: number, z: number): number {
  return r.within.some((q) => inRect(q, x, z)) && (!r.land || r.land(x, z)) ? climbOver(r, z) : 0;
}

/** A climb's height at z over its land. */
function climbOver(r: Rise, z: number): number {
  const t = Math.min(1, Math.max(0, (r.cz - z) / r.rz));
  return r.height * t * t * (3 - 2 * t);
}

/** Azura Point's bluff among the rises. */
export function bluffRise(rises: readonly Rise[]): Rise {
  return rises.find((r) => r.name === BLUFF.name)!;
}

export function riseBounds(r: Rise): Rect {
  return r.bounds;
}

/** The highest any rise reaches (m above the curb) over the box x0..x1, z0..z1, by bounds: 0 where none comes. */
export function riseTop(rises: readonly Rise[], x0: number, z0: number, x1: number, z1: number): number {
  let top = 0;
  for (const r of rises) {
    const b = r.bounds;
    if (b.minX <= x1 && b.maxX >= x0 && b.minZ <= z1 && b.maxZ >= z0) top = Math.max(top, r.height);
  }
  return top;
}

/**
 * Spacing (m along the ground) of riseRay's samples. Between two samples a straight line sags under these slopes by at
 * most an eighth of their curvature (under 0.012 /m) times the spacing squared: 6 mm, finer than the drawn ground's own
 * 2 m lattice.
 */
const RAY_STEP = 2;

/** The ground the city's rises stand on: the curb's height. */
const curb = () => CURB_H;

/**
 * Where the ray o + t d first runs under a rise's ground (its height over `floor`, the ground it stands on at (x, z):
 * the curb's in the city, where that height is above 0), for t from t0 to t1; -1 when it stays over them. Lines of
 * sight and shots test the ground itself, which no box buried in it can follow: each rise's land is sampled every
 * RAY_STEP m along the ground (from the cliff face, where the ray comes in through one), and the crossing taken between
 * the last sample over the ground and the first under it.
 */
export function riseRay(rises: readonly Rise[], ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, t0: number, t1: number, floor: (x: number, z: number) => number = curb): number {
  const run = Math.hypot(dx, dz);
  let end = t1;
  let hit = -1;
  for (let i = 0; i < rises.length; i++) {
    const r = rises[i]!;
    const b = r.bounds;
    const xa = ox + dx * t0;
    const xb = ox + dx * end;
    const za = oz + dz * t0;
    const zb = oz + dz * end;
    if (Math.max(xa, xb) < b.minX || Math.min(xa, xb) > b.maxX || Math.max(za, zb) < b.minZ || Math.min(za, zb) > b.maxZ) continue;
    if (r.kind !== 'climb') {
      const t = rayOver(r, b, ox, oy, oz, dx, dy, dz, t0, end, run, floor);
      if (t >= 0) end = hit = t;
    } else {
      for (const q of r.within) {
        const t = rayOver(r, q, ox, oy, oz, dx, dy, dz, t0, end, run, floor);
        if (t >= 0) end = hit = t;
      }
    }
  }
  return hit;
}

/** riseRay over one rectangle of a rise's land, the ray's part over it from t0 to t1 (`run` m along the ground per unit t). */
function rayOver(r: Rise, q: Rect, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, t0: number, t1: number, run: number, floor: (x: number, z: number) => number): number {
  let a = t0;
  let b = t1;
  if (dx !== 0) {
    const u = (q.minX - ox) / dx;
    const v = (q.maxX - ox) / dx;
    a = Math.max(a, Math.min(u, v));
    b = Math.min(b, Math.max(u, v));
  } else if (ox < q.minX || ox > q.maxX) return -1;
  if (dz !== 0) {
    const u = (q.minZ - oz) / dz;
    const v = (q.maxZ - oz) / dz;
    a = Math.max(a, Math.min(u, v));
    b = Math.min(b, Math.max(u, v));
  } else if (oz < q.minZ || oz > q.maxZ) return -1;
  if (a > b) return -1;
  const n = Math.max(1, Math.ceil(((b - a) * run) / RAY_STEP));
  let pt = a;
  let pf = 0;
  let dry = true;
  for (let k = 0; k <= n; k++) {
    let t = a + ((b - a) * k) / n;
    if (r.land) {
      const was = dry;
      dry = r.land(ox + dx * t, oz + dz * t);
      if (!dry) continue;
      // In through the cliff since the last sample: from its face.
      if (!was && k > 0) {
        let sea = a + ((b - a) * (k - 1)) / n;
        for (let i = 0; i < 8; i++) {
          const mid = (sea + t) / 2;
          if (r.land(ox + dx * mid, oz + dz * mid)) t = mid;
          else sea = mid;
        }
        pf = 0;
      }
    }
    const x = ox + dx * t;
    const z = oz + dz * t;
    const h = r.kind === 'bell' ? bellAt(r, x, z) : r.kind === 'climb' ? climbOver(r, z) : ridgeAt(r, x, z);
    const f = oy + dy * t - floor(x, z) - h;
    if (h > 0 && f < 0) return k > 0 && pf > 0 ? pt + ((t - pt) * pf) / (pf - f) : t;
    pt = t;
    pf = f;
  }
  return -1;
}

/** The hill on Hillcrest Green's fountain and the bluff over Azura Point, from the layout as generateCity built it. */
export function cityRises(layout: CityLayout): Rise[] {
  const park = layout.blocks.find((b) => b.zone === HILL.name)!;
  const cx = (park.lot.minX + park.lot.maxX) / 2;
  const cz = (park.lot.minZ + park.lot.maxZ) / 2;
  const hill: Rise = {
    ...HILL,
    kind: 'bell',
    cx,
    cz,
    bounds: { minX: cx - HILL.rx, minZ: cz - HILL.rz, maxX: cx + HILL.rx, maxZ: cz + HILL.rz },
    within: [],
  };
  // The bluff climbs from the promenade's edge (the headland's south side) over its whole width.
  const point = layout.headlands.find((h) => h.name === BLUFF.name)!;
  const { shape } = layout;
  const bounds = point.box ? { ...point.box } : {
    minX: Math.min(...point.rects.map((q) => q.minX)),
    minZ: Math.min(...point.rects.map((q) => q.minZ)),
    maxX: Math.max(...point.rects.map((q) => q.maxX)),
    maxZ: Math.max(...point.rects.map((q) => q.maxZ)),
  };
  const bluff: Rise = {
    name: BLUFF.name,
    kind: 'climb',
    cx: (bounds.minX + bounds.maxX) / 2,
    cz: bounds.maxZ,
    rx: (bounds.maxX - bounds.minX) / 2,
    rz: BLUFF.run,
    plateau: bounds.maxZ - BLUFF.run - bounds.minZ,
    height: BLUFF.height,
    bounds,
    within: point.box ? [bounds] : point.rects.map((q) => ({ ...q })),
    ...(shape && { land: (x: number, z: number) => shape.isLand(x, z) }),
  };
  return [hill, bluff];
}

/**
 * Lays the rises into the layout and stands every prop on them, after everything else is placed: it draws no random
 * number, moves nothing across the ground and drops no prop, so pickups, mission spots and every prop index recorded
 * before it (an earlier pass's own props among them) stay as they were. The trees on the lawn in front of the SAN AZURA
 * letters grow only as scrub (bushes where they stand, as on the hillside the sign parodies), so the sign reads from
 * Coral St and Magnolia Ave.
 */
export function settleTerrain(layout: CityLayout): void {
  layout.rises = cityRises(layout);
  const lawn = signLawn(layout);
  for (const p of layout.props) {
    if (p.kind === 'tree' && inRect(lawn, p.x, p.z)) p.kind = 'bush';
    p.y += riseAt(layout.rises, p.x, p.z);
  }
}

/** The lawn in front of the letters: from their face down to the park's south edge, across them and 3 m either side. */
export function signLawn(layout: CityLayout): Rect {
  const letters = hillSignLetters(layout.rises);
  const park = layout.blocks.find((b) => b.zone === HILL.name)!;
  return {
    minX: Math.min(...letters.map((l) => l.box.minX)) - 3,
    minZ: letters[0]!.box.maxZ,
    maxX: Math.max(...letters.map((l) => l.box.maxX)) + 3,
    maxZ: park.lot.maxZ,
  };
}

function inRect(r: Rect, x: number, z: number): boolean {
  return x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;
}

// ---------------------------------------------------------------------------
// Sight cores

/** A box buried in a rise, solid for sight, from y -1 up to y1. */
export interface Core extends Rect {
  y1: number;
}

/**
 * Nested boxes buried in each rise, one every CORE_STEP m of rise from 1 m up: each the axis rectangle inscribed in
 * the contour where the rise stands CORE_COVER over its top, inset CORE_INSET. So no body, camera or free-space check
 * standing on the rise ever meets one (they ignore colliders below their feet, see CORE_INSET), while the rays that test
 * only the collider grid (the camera's, the police drivers' look-ahead) stop inside it. Lines of sight and shots follow
 * the ground itself (riseRay).
 */
export function terrainCores(rises: readonly Rise[], base = CURB_H): Core[] {
  const out: Core[] = [];
  for (const r of rises) {
    for (let k = 1; k + CORE_COVER <= r.height; k += CORE_STEP) {
      const c = k + CORE_COVER;
      if (r.kind === 'ridge') {
        const q = ridgeContour(r, c / r.height);
        if (!r.cut) out.push({ ...q, y1: base + k });
        // A pass cut through the ridge: a core each side, none over the carved ground and its walls.
        else {
          const reach = r.cut.flat + r.cut.run + CORE_INSET;
          for (const [minZ, maxZ] of [[q.minZ, Math.min(q.maxZ, r.cut.z - reach)], [Math.max(q.minZ, r.cut.z + reach), q.maxZ]] as const) if (maxZ > minZ) out.push({ ...q, minZ, maxZ, y1: base + k });
        }
      } else if (r.kind === 'bell') {
        // The bell is c high on the ellipse s = sc; the rectangle inscribed in an ellipse has half extents a / sqrt 2.
        const p = r.plateau / r.rx;
        const sc = p + ((1 - p) * Math.acos((2 * c) / r.height - 1)) / Math.PI;
        const hx = (sc * r.rx) / Math.SQRT2 - CORE_INSET;
        const hz = (sc * r.rz) / Math.SQRT2 - CORE_INSET;
        out.push({ minX: r.cx - hx, minZ: r.cz - hz, maxX: r.cx + hx, maxZ: r.cz + hz, y1: base + k });
      } else {
        // North of zc the climb stands over c (smoothstep inverted), across the narrowest land it spans there.
        const zc = r.cz - r.rz * (0.5 - Math.sin(Math.asin(1 - (2 * c) / r.height) / 3));
        if (r.land) {
          out.push({ ...landCore(r, zc), y1: base + k });
          continue;
        }
        const minZ = Math.min(...r.within.map((q) => q.minZ));
        const over = r.within.filter((q) => q.minZ < zc && q.maxZ > minZ);
        out.push({
          minX: Math.max(...over.map((q) => q.minX)) + CORE_INSET,
          minZ: minZ + CORE_INSET,
          maxX: Math.min(...over.map((q) => q.maxX)) - CORE_INSET,
          maxZ: zc - CORE_INSET,
          y1: base + k,
        });
      }
    }
  }
  return out;
}

/** The largest box within a climb's land north of zc that has the climb's middle in it, inset CORE_INSET. */
function landCore(r: Rise, zc: number): Rect {
  let [w, e] = [r.bounds.minX, r.bounds.maxX];
  let best: Rect = { minX: r.cx, minZ: zc, maxX: r.cx, maxZ: zc };
  for (let z = zc; z >= r.bounds.minZ && r.land!(r.cx, z); z -= 1) {
    let [a, b] = [r.cx, r.cx];
    while (a > w && r.land!(a - 1, z)) a--;
    while (b < e && r.land!(b + 1, z)) b++;
    [w, e] = [a, b];
    if ((e - w - 2 * CORE_INSET) * (zc - z - 2 * CORE_INSET) > (best.maxX - best.minX) * (best.maxZ - best.minZ) && e - w > 2 * CORE_INSET && zc - z > 2 * CORE_INSET) best = { minX: w + CORE_INSET, minZ: z + CORE_INSET, maxX: e - CORE_INSET, maxZ: zc - CORE_INSET };
  }
  return best;
}

/** Samples of the share of a ridge's height its flanks keep over a core, among which ridgeContour takes the best. */
const CONTOUR_SAMPLES = 32;

/**
 * The largest axis rectangle (of CONTOUR_SAMPLES tried) over which a ridge stands at least `share` of its height, inset
 * CORE_INSET: the flanks keep a share `a` of it across the rectangle's width and the ends `share / a` along its length.
 */
function ridgeContour(r: Rise, share: number): Rect {
  const runs = r.runs!;
  // How far (as a share of its run) a cosine falloff stays at or over f.
  const reach = (f: number) => Math.acos(2 * Math.min(1, f) - 1) / Math.PI;
  let best: Rect = { minX: r.cx, minZ: r.cz, maxX: r.cx, maxZ: r.cz };
  let area = -1;
  for (let i = 0; i < CONTOUR_SAMPLES; i++) {
    const a = share + ((1 - share) * (i + 0.5)) / CONTOUR_SAMPLES;
    const sx = reach(a);
    const sz = reach(share / a);
    const q = {
      minX: r.cx - r.plateau - runs.west * sx + CORE_INSET,
      minZ: r.cz - r.rz - runs.north * sz + CORE_INSET,
      maxX: r.cx + r.plateau + r.rx * sx - CORE_INSET,
      maxZ: r.cz + r.rz + runs.south * sz - CORE_INSET,
    };
    const qa = (q.maxX - q.minX) * (q.maxZ - q.minZ);
    if (qa > area) {
      area = qa;
      best = q;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// The SAN AZURA letters

/** A glyph's stroke in its letter's frame (x across from -w/2, y up from its buried foot; the ground is at y 1). */
export type Stroke = readonly [x0: number, y0: number, x1: number, y1: number] | { readonly d: readonly [xa: number, ya: number, xb: number, yb: number] };

/** Stroke width (m) of the block letters. A diagonal runs on a fifth of it past either end, into the bars it joins. */
export const STROKE_T = 1;
const T = STROKE_T;
/**
 * Block glyphs on the 4.4 m by 7 m letter (6 m out of the ground): bars and posts from the foot, diagonals as `d`.
 * render/city/hillSign.ts draws them, and a leaning letter's colliders follow them (SignLetter.solids).
 */
export const GLYPHS: Readonly<Record<string, readonly Stroke[]>> = {
  S: [[-2.2, 6, 2.2, 7], [-2.2, 3.5, -2.2 + T, 7], [-2.2, 3.5, 2.2, 4.5], [2.2 - T, 0, 2.2, 4.5], [-2.2, 0, 2.2, 2]],
  A: [{ d: [-1.75, 1, -0.45, 7] }, { d: [1.75, 1, 0.45, 7] }, [-1, 6, 1, 7], [-1.3, 2.6, 1.3, 3.6], [-2.3, 0, -1.1, 1.4], [1.1, 0, 2.3, 1.4]],
  N: [[-2.2, 0, -2.2 + T, 7], [2.2 - T, 0, 2.2, 7], { d: [-1.5, 6.6, 1.5, 1.4] }],
  Z: [[-2.2, 6, 2.2, 7], [-2.2, 0, 2.2, 2], { d: [1.5, 6.3, -1.5, 1.7] }],
  U: [[-2.2, 0, -2.2 + T, 7], [2.2 - T, 0, 2.2, 7], [-2.2, 0, 2.2, 2]],
  R: [[-2.2, 0, -2.2 + T, 7], [-2.2, 6, 1.4, 7], [2.2 - T, 4, 2.2, 6.6], [-2.2, 3.5, 1.4, 4.5], { d: [-0.1, 3.8, 1.75, 1.2] }, [1.1, 0, 2.3, 1.4]],
};

/** A stroke's four corners in its letter's frame, as hillSign.ts draws it, in order round it. */
export function strokeCorners(s: Stroke): Array<[number, number]> {
  if (!('d' in s)) {
    const [x0, y0, x1, y1] = s;
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  }
  const [xa, ya, xb, yb] = s.d;
  const len = Math.hypot(xb - xa, yb - ya);
  const ux = (xb - xa) / len;
  const uy = (yb - ya) / len;
  const hl = len / 2 + T * 0.2;
  const cx = (xa + xb) / 2;
  const cy = (ya + yb) / 2;
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]): [number, number] => [cx + a * hl * ux - (b * T * uy) / 2, cy + a * hl * uy + (b * T * ux) / 2]);
}

/** An axis box in the world, for a collider. */
export type SignBox = Rect & { y0: number; y1: number };

/** One block letter of the hill sign, facing south: its glyph, footprint centre, width and depth, base and height. */
export interface SignLetter {
  char: string;
  x: number;
  z: number;
  w: number;
  d: number;
  /** Its foot, buried 1 m under the ground at its centre, and its height from there (6 m stand out of the ground). */
  y0: number;
  h: number;
  /** Lean about its depth axis (rad, positive towards +x), pivoting on the middle of its foot. */
  tilt: number;
  /** The world box round it (the dressing keeps clear of it). */
  box: SignBox;
  /**
   * Its colliders: standing, the box itself; leaning, a box round its strokes in each SIGN.band m of height, so no
   * invisible wall stands under its overhang or in the open air over its low side.
   */
  solids: SignBox[];
}

/**
 * The sign as laid out on the hill: its line of letters `dz` m south of the summit, each `w` wide, `gap` apart, the
 * words split either side of the old cross path running north-south up the slope (`path` m wide, kept clear) so it
 * still climbs to the fountain, and the last A slumped on its side. Every prop of the park stays (settleTerrain drops
 * none), so the line runs where every trunk stands clear of the letters and the fence along their front.
 */
const SIGN = { words: ['SAN', 'AZURA'], dz: 43, w: 4.4, h: 7, d: 1, gap: 1.2, path: 6, sink: 1, slump: (25 * Math.PI) / 180, band: 1 } as const;

export function hillSignLetters(rises: readonly Rise[]): SignLetter[] {
  const hill = hillRise(rises);
  const z = hill.cz + SIGN.dz;
  const span = (n: number) => n * SIGN.w + (n - 1) * SIGN.gap;
  const out: SignLetter[] = [];
  const place = (word: string, x0: number, last: boolean) => {
    [...word].forEach((char, i) => {
      const x = x0 + i * (SIGN.w + SIGN.gap) + SIGN.w / 2;
      const tilt = last && i === word.length - 1 ? SIGN.slump : 0;
      const y0 = CURB_H + riseAt(rises, x, z) - SIGN.sink;
      // A point of the letter's frame in the world's x and y, leaning round the middle of its foot.
      const cos = Math.cos(tilt);
      const sin = Math.sin(tilt);
      const at = (u: number, v: number): [number, number] => [x + u * cos + v * sin, y0 - u * sin + v * cos];
      const corners = [-1, 1].flatMap((u) => [0, SIGN.h].map((v) => at((u * SIGN.w) / 2, v)));
      const box = {
        minX: Math.min(...corners.map((c) => c[0])),
        maxX: Math.max(...corners.map((c) => c[0])),
        minZ: z - SIGN.d / 2,
        maxZ: z + SIGN.d / 2,
        y0: Math.min(...corners.map((c) => c[1])),
        y1: Math.max(...corners.map((c) => c[1])),
      };
      const solids = tilt === 0 ? [box] : bandBoxes(GLYPHS[char]!.map((s) => strokeCorners(s).map(([u, v]) => at(u, v))), z);
      out.push({ char, x, z, w: SIGN.w, d: SIGN.d, y0, h: SIGN.h, tilt, box, solids });
    });
  };
  const [west, east] = SIGN.words;
  place(west, hill.cx - SIGN.path / 2 - span(west.length), false);
  place(east, hill.cx + SIGN.path / 2, true);
  return out;
}

/**
 * Boxes round convex quads (strokes, as corners in the world's x and y) lying in the plane z, one per SIGN.band m of
 * height or less: each spans what of any quad its slice of height holds.
 */
function bandBoxes(quads: ReadonlyArray<ReadonlyArray<readonly [number, number]>>, z: number): SignBox[] {
  const ys = quads.flatMap((q) => q.map((c) => c[1]));
  const lo = Math.min(...ys);
  const hi = Math.max(...ys);
  const n = Math.ceil((hi - lo) / SIGN.band);
  const out: SignBox[] = [];
  for (let k = 0; k < n; k++) {
    const y0 = lo + ((hi - lo) * k) / n;
    const y1 = lo + ((hi - lo) * (k + 1)) / n;
    let minX = Infinity;
    let maxX = -Infinity;
    const take = (x: number) => {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
    };
    for (const q of quads) {
      q.forEach(([px, py], i) => {
        const [rx, ry] = q[(i + 1) % q.length]!;
        if (py >= y0 && py <= y1) take(px);
        for (const y of [y0, y1]) if ((py - y) * (ry - y) < 0) take(px + ((rx - px) * (y - py)) / (ry - py));
      });
    }
    out.push({ minX, maxX, minZ: z - SIGN.d / 2, maxZ: z + SIGN.d / 2, y0, y1 });
  }
  return out;
}

// ---------------------------------------------------------------------------
// The lookout

/** Thickness (m) of the lookout's parapet: as the bridges' (and PARAPET_H high, as theirs). */
const LOOKOUT_RAIL_T = 0.35;
/** Length (m) of the railed terrace along the cliff edge in front of the lighthouse. */
const LOOKOUT_SPAN = 24;

/**
 * The parapet of the lookout terrace at Azura Point's tip: along the cliff edge in front of the lighthouse, standing on
 * the plateau (y). The rest of the edge stays open to drive off.
 */
export function lookoutRail(layout: CityLayout): Rect & { y: number } {
  const lighthouse = layout.props.find((p) => p.kind === 'lighthouse')!;
  const tip = layout.headlands.find((h) => h.name === BLUFF.name)!.rects.reduce((a, q) => (q.minZ < a.minZ ? q : a));
  return { minX: lighthouse.x - LOOKOUT_SPAN / 2, minZ: tip.minZ, maxX: lighthouse.x + LOOKOUT_SPAN / 2, maxZ: tip.minZ + LOOKOUT_RAIL_T, y: lighthouse.y };
}
