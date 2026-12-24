// The city's large set pieces drawn as city geometry: Port Basin's three ship-to-shore cranes and the Azura Bowl. One
// vertex-coloured geometry over a small atlas (a white band under the paint, the lamps' bands that light up after dark
// through the signs' night glow, and the stadium's painted boards), split into the city's cells like the other shadow
// casters, so each place costs one draw where it is seen. Drawn only: the cranes' legs and the stadium's box are the
// world's colliders (staticWorld.ts, layout.ts buildStadium), and everything drawn keeps to them or stands above reach.

import * as THREE from 'three';
import { frameAt } from '../../world/frame';
import type { Prop, Rect } from '../../world/layout';
import { GeoBuilder, type RGB } from '../geo';
import { block, face, strut, texel, type V } from '../setPieceModels';
import { Atlas } from './attractions';
import { withBuildingFog } from './facadeShader';
import type { CityView } from './index';

/** Vertex colours are linear: the cranes' yellow is the old crane's #e0a21a, the dark steel and glass near black. */
const YELLOW: RGB = [0.75, 0.36, 0.012];
const DARK: RGB = [0.045, 0.048, 0.055];
const WHITE: RGB = [0.8, 0.8, 0.78];
const GLASS: RGB = [0.012, 0.016, 0.022];
const CONCRETE: RGB = [0.42, 0.4, 0.37];
/** The club's teal (#0b7f87), as the gate boards are painted. */
const TEAL: RGB = [0.005, 0.2, 0.24];
/** The pennants' pink (#d63a84). */
const PENNANT: RGB = [0.67, 0.04, 0.22];

/** The atlas bands every set piece samples: the plain white under the vertex colours, a warm lamp and a red beacon. */
interface Bands {
  plain: number[];
  lamp: number[];
  beacon: number[];
  /** The stadium's concourse glazing: dark blue glass by day, a warm glow from the concourse after dark. */
  concourse: number[];
}

/** A band of one colour on the atlas, `glow` its colour in the glow map (the emissive the signs' night lighting scales). */
function solid(atlas: Atlas, color: string, glow: string | null): number[] {
  const v = atlas.band(8, (ctx) => {
    ctx.fillStyle = ctx.canvas.width < 1024 ? (glow ?? '#000') : color;
    ctx.fillRect(0, 0, 1024, 8);
  }, glow !== null);
  return texel(0.5, (v[0] + v[1]) / 2);
}

// ---------------------------------------------------------------------------
// Port Basin's cranes

/**
 * A ship-to-shore crane at its prop (its legs where the colliders are: x +-6, z +-5, 30 m tall; turned by its
 * `rot`), its boom out over the basin to +z. The portal: four box legs on dark
 * shoes, portal beams round their heads and K-braces in the two frames along the wharf (traffic runs along x under it,
 * so the frames across it stay open to 22 m). On it the two box girders of the boom, 54 m from the backreach to the
 * tip, with the machinery house on the backreach, the apex frame rising to 47 m with its forestays out to the boom and
 * backstays to the backreach (the silhouette a port crane is known by), the trolley with the driver's cab under it, the
 * hoist ropes and the spreader. Floodlights under the boom and the portal, red beacons on the apex and the boom's tip.
 * About 1,050 triangles a crane.
 */
function crane(g: GeoBuilder, p: Prop, b: Bands): void {
  const o = (x: number, y: number, z: number): V => [p.x + x, p.y + y, p.z + z];
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: RGB, uv = b.plain, skip = '') => block(g, p.x + x0, p.y + y0, p.z + z0, p.x + x1, p.y + y1, p.z + z1, c, uv, skip);
  const bar = (a: V, e: V, w: number, c: RGB = YELLOW) => strut(g, o(...a), o(...e), w, c, b.plain);
  // The portal: legs, shoes with their wheels' bogie, the beams round the legs' heads.
  for (const [lx, lz] of [[-6, -5], [6, -5], [-6, 5], [6, 5]] as const) {
    box(lx - 0.5, 1.1, lz - 0.5, lx + 0.5, 28, lz + 0.5, YELLOW, b.plain, 'y');
    box(lx - 0.6, 0, lz - 0.6, lx + 0.6, 1.1, lz + 0.6, DARK);
  }
  for (const z of [-5, 5]) {
    box(-6.6, 26.4, z - 0.6, 6.6, 28.4, z + 0.6, YELLOW);
    // K-braces in the frames along the wharf: from mid-leg up to the beam's middle.
    for (const sx of [-1, 1]) bar([sx * 6, 12, z], [0, 26.4, z], 0.45);
    box(-5.6, 11.6, z - 0.3, 5.6, 12.4, z + 0.3, YELLOW);
  }
  for (const x of [-6, 6]) {
    box(x - 0.6, 26.4, -5.6, x + 0.6, 28.4, 5.6, YELLOW);
    // Knee braces under the portal beam, over the lanes' clearance.
    for (const sz of [-1, 1]) bar([x, 22, sz * 5], [x, 26.4, sz * 2.2], 0.4);
  }
  // The boom: two box girders from the backreach (z -16) to the tip (z 38), ties across them, a handrail on each.
  const zb = -16;
  const zt = 38;
  for (const sx of [-1, 1]) {
    box(sx * 1.8 - 0.5, 28.4, zb, sx * 1.8 + 0.5, 30.6, zt, YELLOW);
    bar([sx * 2.45, 31.6, zb], [sx * 2.45, 31.6, zt], 0.06, WHITE);
    for (let z = zb + 3; z < zt; z += 6) bar([sx * 2.45, 30.6, z], [sx * 2.45, 31.6, z], 0.06, WHITE);
  }
  for (let z = zb + 1; z <= zt - 1; z += 6) box(-1.3, 30, z - 0.25, 1.3, 30.5, z + 0.25, YELLOW, b.plain, 'xX');
  box(-2.4, 28.2, zt - 0.4, 2.4, 30.8, zt, YELLOW);
  // The machinery house on the backreach: white, a band of dark windows, a darker roof.
  box(-3, 30.6, zb + 0.5, 3, 34.6, zb + 9, WHITE, b.plain, 'y');
  box(-3.02, 32.4, zb + 1.5, 3.02, 33.4, zb + 8, GLASS, b.plain, 'yYzZ');
  box(-3.2, 34.6, zb + 0.3, 3.2, 35, zb + 9.2, [0.5, 0.52, 0.54]);
  // The apex: two raked posts each side from the portal up to a cross head 47 m up, braced across, and the stays.
  const apex: V = [0, 47, -1];
  for (const sx of [-1, 1]) {
    bar([sx * 4.2, 30.6, -5], [sx * 1.6, 46.4, -1], 0.75);
    bar([sx * 4.2, 30.6, 5], [sx * 1.6, 46.4, -1], 0.75);
    bar([sx * 1.6, 47.2, -1], [sx * 1.8, 30.6, 20], 0.22, DARK);
    bar([sx * 1.6, 47.2, -1], [sx * 1.8, 30.6, 35], 0.22, DARK);
    bar([sx * 1.6, 47.2, -1], [sx * 1.8, 30.6, -14], 0.28, DARK);
  }
  box(-2.4, 46.2, apex[2] - 0.7, 2.4, 47.6, apex[2] + 0.7, YELLOW);
  bar([-3, 38, -3], [3, 38, -3], 0.4);
  // The trolley on the girders, the driver's cab hung under it (its glass toward the tip), the ropes and the spreader.
  const zc = 14;
  box(-2.6, 30.6, zc - 2.2, 2.6, 32, zc + 2.2, DARK);
  box(-1.1, 25.4, zc - 1, 1.1, 28.2, zc + 1.2, WHITE);
  box(-1.12, 26.4, zc + 0.4, 1.12, 27.8, zc + 1.22, GLASS, b.plain, 'yYz');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) bar([sx * 1, 28.4, zc + sz * 1.6], [sx * 1, 15.4, zc + sz * 1.0], 0.06, DARK);
  box(-6.1, 14.6, zc - 1.2, 6.1, 15.4, zc + 1.2, YELLOW);
  // Floodlights: down the boom's girders and under the portal's beams; beacons on the apex and the boom's tip.
  for (let z = zb + 6; z < zt; z += 8) for (const sx of [-1, 1]) box(sx * 1.8 - 0.35, 28.25, z - 0.5, sx * 1.8 + 0.35, 28.4, z + 0.5, WHITE, b.lamp, 'Y');
  for (const z of [-5, 5]) for (const sx of [-1, 1]) box(sx * 3.4 - 0.4, 26.25, z - 0.3, sx * 3.4 + 0.4, 26.4, z + 0.3, WHITE, b.lamp, 'Y');
  box(-0.25, 47.6, apex[2] - 0.25, 0.25, 48.1, apex[2] + 0.25, [1, 0.25, 0.2], b.beacon, 'y');
  for (const sx of [-1, 1]) box(sx * 1.8 - 0.2, 30.6, zt - 0.6, sx * 1.8 + 0.2, 31.0, zt - 0.2, [1, 0.25, 0.2], b.beacon, 'y');
}

// ---------------------------------------------------------------------------
// The Azura Bowl

/** The stadium's bowl: its pitch, the stands' foot and rim (superellipse half-widths, m), and heights over the ground. */
export const BOWL = {
  /** The box the sim makes solid (layout.ts buildStadium: 22 m); the pitch and the stands' foot sit on its top. */
  deck: 22,
  pitch: [33, 20] as const,
  foot: [36.5, 23.5] as const,
  rim: [48.6, 34.6] as const,
  /** The stands' rows and the rim's height over the deck, the canopy over the upper rows and its inner edge's reach. */
  rows: 12,
  rimY: 12,
  canopyY: 13.6,
  canopyIn: 0.8,
  /** Superellipse exponent: rounded corners, long straight sides. */
  n: 4.5,
  segments: 64,
} as const;

/** A point on a superellipse of half-widths (hx, hz) at parameter k of `n` round, about (cx, cz). */
function oval(cx: number, cz: number, hx: number, hz: number, k: number, segs: number): [number, number] {
  const t = (k / segs) * Math.PI * 2;
  const c = Math.cos(t);
  const s = Math.sin(t);
  const e = 2 / BOWL.n;
  return [cx + hx * Math.sign(c) * Math.abs(c) ** e, cz + hz * Math.sign(s) * Math.abs(s) ** e];
}

/** A flag: the triangle a, b, c in a vertical plane facing `n`, drawn on both sides. */
function pennant(g: GeoBuilder, a: V, b: V, c: V, n: V, color: RGB, uv: readonly number[]): void {
  const cross = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
  const front = cross[0]! * n[0] + cross[1]! * n[1] + cross[2]! * n[2] >= 0;
  const [p, q] = front ? [b, c] : [c, b];
  g.tri(...a, ...p, ...q, uv.slice(0, 6), color);
  g.tri(...a, ...q, ...p, uv.slice(0, 6), color);
}

/** The banners' art: this many portrait flags on one atlas band, each ART px wide at STEP px apart. */
const BANNERS = 6;
const BANNER_STEP = 170;
const BANNER_ART = 140;

interface Dressing {
  tickets: [number, number];
  /** The banners' band's v range. */
  banners: [number, number];
  name: [number, number];
}

/** Six flags in the club's teal, white, navy and pink (chevrons over a bowl) on one band, for the concourse's walls. */
function bannerBand(atlas: Atlas): [number, number] {
  const hues = [['#0b7f87', '#f3f1ec', '#ff4fa3'], ['#f3f1ec', '#0b7f87', '#d63a84'], ['#12304a', '#f3f1ec', '#ff4fa3'], ['#d63a84', '#f3f1ec', '#12304a'], ['#0b7f87', '#f3f1ec', '#12304a'], ['#f3f1ec', '#12304a', '#0b7f87']] as const;
  return atlas.band(400, (ctx) => {
    ctx.fillStyle = '#10161c';
    ctx.fillRect(0, 0, 1024, 400);
    hues.forEach(([bg, fg, accent], i) => {
      const x = i * BANNER_STEP + (BANNER_STEP - BANNER_ART) / 2;
      ctx.fillStyle = bg;
      ctx.fillRect(x, 5, BANNER_ART, 390);
      ctx.strokeStyle = fg;
      ctx.lineWidth = 6;
      ctx.strokeRect(x + 8, 13, BANNER_ART - 16, 374);
      for (let k = 0; k < 3; k++) {
        ctx.fillStyle = k === 1 ? accent : fg;
        const y = 50 + k * 56;
        ctx.beginPath();
        ctx.moveTo(x + 22, y);
        ctx.lineTo(x + BANNER_ART / 2, y + 34);
        ctx.lineTo(x + BANNER_ART - 22, y);
        ctx.lineTo(x + BANNER_ART - 22, y + 18);
        ctx.lineTo(x + BANNER_ART / 2, y + 52);
        ctx.lineTo(x + 22, y + 18);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(x + BANNER_ART / 2, 290, 38, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(x + BANNER_ART / 2, 290, 38, 0, Math.PI);
      ctx.fill();
      ctx.fillStyle = bg;
      ctx.fillRect(x + BANNER_ART / 2 - 38, 286, 76, 8);
    });
  });
}

/** A podium wall's frame: from its corner along +u, out along its outward normal. */
interface Wall {
  ux: number;
  uz: number;
  nx: number;
  nz: number;
  len: number;
  front: boolean;
}

/**
 * The concourse at street level, High tier only (its own mesh, setPieces' `highDetail`): each gate gets a white surround,
 * a bay of four turnstiles with their lamps on the dark opening and a lit hall strip over them, and a canopy over it at
 * 5 m with its lamps (the front walls' middle gate is the main one: a wider, deeper canopy under the name over it);
 * between the gates a dark plinth course, a teal line, banners on rods, and on the long spans a block of three ticket
 * windows under a lit TICKETS board. Under 5 m nothing stands more than 7 cm off the wall (the box the sim makes solid);
 * the canopies, the lamps under them and the main gate's name are over reach. About 2,000 triangles.
 */
function streetLevel(hi: GeoBuilder, w: Wall, P: (u: number, y: number, out?: number) => V, gateAt: number[], base: number, b: Bands, d: Dressing, wi: number): void {
  const n: V = [w.nx, 0, w.nz];
  const q = (u0: number, u1: number, y0: number, y1: number, out: number, c: RGB, uv: readonly number[] = b.plain) => face(hi, P(u0, y0, out), P(u1, y0, out), P(u1, y1, out), P(u0, y1, out), n, c, uv);
  /** A box from the wall out to `d1` (from `d0`), its faces outward, over u0..u1 and y0..y1. */
  const box = (u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, c: RGB, uv: readonly number[] = b.plain) => {
    q(u0, u1, y0, y1, d1, c, uv);
    face(hi, P(u0, y1, d0), P(u1, y1, d0), P(u1, y1, d1), P(u0, y1, d1), [0, 1, 0], c, uv);
    face(hi, P(u0, y0, d0), P(u1, y0, d0), P(u1, y0, d1), P(u0, y0, d1), [0, -1, 0], c, uv);
    face(hi, P(u0, y0, d0), P(u0, y1, d0), P(u0, y1, d1), P(u0, y0, d1), [-w.ux, 0, -w.uz], c, uv);
    face(hi, P(u1, y0, d0), P(u1, y1, d0), P(u1, y1, d1), P(u1, y0, d1), [w.ux, 0, w.uz], c, uv);
    // A box standing clear of the wall shows its back too.
    if (d0 > 0) face(hi, P(u0, y0, d0), P(u1, y0, d0), P(u1, y1, d0), P(u0, y1, d0), [-w.nx, 0, -w.nz], c, uv);
  };
  // Seen from outside a wall's u runs right to left: a board's u runs the other way.
  const board = (v: readonly [number, number]) => [1, v[0], 0, v[0], 0, v[1], 1, v[1]];
  const STEEL: RGB = [0.5, 0.52, 0.55];
  const PLINTH: RGB = [0.2, 0.2, 0.21];
  const main = w.front ? (gateAt.length - 1) / 2 : -1;
  gateAt.forEach((u, k) => {
    box(u - 2.5, u - 2.2, base, 3.6, 0, 0.05, WHITE);
    box(u + 2.2, u + 2.5, base, 3.6, 0, 0.05, WHITE);
    box(u - 2.5, u + 2.5, 3.6, 3.8, 0, 0.05, WHITE);
    box(u - 2.2, u + 2.2, 3.35, 3.6, 0.02, 0.04, WHITE, b.lamp);
    for (let i = 0; i < 4; i++) {
      const c = u + (i - 1.5);
      box(c - 0.14, c + 0.14, base, base + 1.1, 0.025, 0.065, STEEL);
      q(c - 0.05, c + 0.05, base + 0.98, base + 1.08, 0.075, WHITE, b.lamp);
      box(c - 0.45, c + 0.45, base + 0.82, base + 0.88, 0.03, 0.075, DARK);
    }
    // The canopy over the gate: a white slab, its teal fascia, lamps in its underside; two masts on it flying pennants.
    const wide = k === main ? 16 : 10;
    const out = k === main ? 4.2 : 3;
    box(u - wide / 2, u + wide / 2, 5.04, 5.34, 0, out - 0.18, WHITE);
    box(u - wide / 2, u + wide / 2, 5.04, 5.64, out - 0.18, out, TEAL);
    const lamps = Math.round(wide / 1.5);
    for (let i = 0; i < lamps; i++) {
      const ul = u - wide / 2 + (i + 0.3) * (wide / lamps);
      face(hi, P(ul, 5.03, out * 0.35), P(ul + wide / lamps * 0.4, 5.03, out * 0.35), P(ul + wide / lamps * 0.4, 5.03, out * 0.35 + 0.4), P(ul, 5.03, out * 0.35 + 0.4), [0, -1, 0], WHITE, b.lamp);
    }
    for (const side of [-1, 1]) {
      const um = u + side * (wide / 2 - 0.5);
      strut(hi, P(um, 5.34, out - 0.5), P(um, 12.5, out - 0.5), 0.14, STEEL, b.plain, false);
      for (let i = 0; i < 2; i++) {
        const y1 = 12.2 - i * 1.5;
        pennant(hi, P(um, y1, out - 0.5), P(um, y1 - 0.8, out - 0.5), P(um + side * 2, y1 - 0.4, out - 0.5), [w.nx, 0, w.nz], (k + i + (side > 0 ? 1 : 0)) % 3 === 0 ? TEAL : (k + i) % 3 === 1 ? PENNANT : WHITE, b.plain);
      }
    }
    // The main gate's name, lit, in a dark box over its canopy and its masts' lowest pennants (from the street the canopy hid the sign's foot at 6 m).
    if (k === main) {
      box(u - 4.7, u + 4.7, 7, 9, 0, 0.25, DARK);
      q(u - 4.5, u + 4.5, 7.12, 8.88, 0.28, [1, 1, 1], board(d.name));
    }
  });
  // The spans between the gates: from the wall's end (1.2 m in from a corner) to a gate's surround.
  const spans: Array<[number, number]> = [];
  const edges = [0, ...gateAt.flatMap((u) => [u - 2.5, u + 2.5]), w.len];
  for (let i = 0; i < edges.length; i += 2) spans.push([edges[i]! + (i === 0 ? 1.2 : 0), edges[i + 1]! - (i + 1 === edges.length - 1 ? 1.2 : 0)]);
  spans.forEach(([a, e], si) => {
    box(a, e, base, base + 0.55, 0, 0.04, PLINTH);
    box(a, e, 4.4, 4.6, 0, 0.04, TEAL);
    const mid = (a + e) / 2;
    const tickets = e - a >= 24;
    for (let i = 0, c = a + 2.2; c + 0.7 < e - 1; i++, c += 5.2) {
      if (tickets && Math.abs(c - mid) < 3.9 + 1.2) continue;
      const v = (wi * 7 + si * 3 + i) % BANNERS;
      const [ua, ub] = [(v * BANNER_STEP + (BANNER_STEP - BANNER_ART) / 2) / 1024, (v * BANNER_STEP + (BANNER_STEP + BANNER_ART) / 2) / 1024];
      // Hung from a rod just under the teal line's course (4.4 m up), so no two faces of the two share a plane.
      q(c - 0.7, c + 0.7, 0.9, 4.37, 0.045, [1, 1, 1], [ub, d.banners[0], ua, d.banners[0], ua, d.banners[1], ub, d.banners[1]]);
      box(c - 0.8, c + 0.8, 4.37, 4.45, 0, 0.06, DARK);
    }
    if (!tickets) return;
    box(mid - 3.9, mid + 3.9, 0.75, 2.6, 0, 0.04, WHITE);
    for (const dx of [-2.6, 0, 2.6]) {
      q(mid + dx - 0.95, mid + dx + 0.95, 1.05, 2.35, 0.05, [1, 1, 1], b.concourse);
      box(mid + dx - 1, mid + dx + 1, 0.98, 1.03, 0, 0.07, DARK);
    }
    box(mid - 1.95, mid + 1.95, 2.7, 3.55, 0, 0.04, DARK);
    q(mid - 1.9, mid + 1.9, 2.75, 3.5, 0.045, [1, 1, 1], board(d.tickets));
  });
}

/**
 * The Azura Bowl over the box the sim makes of it (`r`, 22 m): a podium clad as a stadium's concourse (a concrete base
 * with the ten gates and their boards, dark glazing behind white fins (lit warm from inside after dark), bands at the
 * concourse levels, a cornice carrying the name on the north and south fronts), and on its top the open bowl: the striped pitch with its markings, twelve
 * rows of stands rising 12 m to a rounded rim (teal and white seating blocks, grey aisles), the outer wall behind them
 * on columns, a canopy over the upper rows with its floodlight strip, and a floodlight mast at each corner of the
 * podium's roof. About 5,800 triangles.
 */
function stadium(g: GeoBuilder, hi: GeoBuilder, atlas: Atlas, r: Rect, b: Bands): void {
  const cx = (r.minX + r.maxX) / 2;
  const cz = (r.minZ + r.maxZ) / 2;
  const top = BOWL.deck;
  const base = 0.15;
  const fin = 0.25;
  // The podium's four walls, each from its own corner along +u, its outward normal (nx, nz).
  const walls = [
    { x0: r.minX, z0: r.minZ, ux: 1, uz: 0, len: r.maxX - r.minX, nx: 0, nz: -1, front: true },
    { x0: r.maxX, z0: r.minZ, ux: 0, uz: 1, len: r.maxZ - r.minZ, nx: 1, nz: 0, front: false },
    { x0: r.maxX, z0: r.maxZ, ux: -1, uz: 0, len: r.maxX - r.minX, nx: 0, nz: 1, front: true },
    { x0: r.minX, z0: r.maxZ, ux: 0, uz: -1, len: r.maxZ - r.minZ, nx: -1, nz: 0, front: false },
  ];
  // Lit: the name and the gates' letters glow after dark, as the building sign they replace did.
  const name = atlas.board([['AZURA BOWL', 200, '#ff4fa3']], '#f3f1ec', 200, '', true);
  const gates = 'ABCDEFGHJK'.split('').map((l) => atlas.board([[`GATE ${l}`, 150, '#ffffff']], '#0b7f87', 200, '', true));
  const dressing: Dressing = { tickets: atlas.board([['TICKETS', 150, '#ffffff']], '#0b7f87', 200, '', true), banners: bannerBand(atlas), name };
  let gate = 0;
  for (const w of walls) {
    const P = (u: number, y: number, out = 0): V => [w.x0 + w.ux * u + w.nx * out, y, w.z0 + w.uz * u + w.nz * out];
    const n: V = [w.nx, 0, w.nz];
    const wall = (u0: number, u1: number, y0: number, y1: number, c: RGB, out = 0, uv = b.plain) => face(g, P(u0, y0, out), P(u1, y0, out), P(u1, y1, out), P(u0, y1, out), n, c, uv);
    const slab = (u0: number, u1: number, y0: number, y1: number, d: number, c: RGB) => {
      wall(u0, u1, y0, y1, c, d);
      face(g, P(u0, y1, 0), P(u1, y1, 0), P(u1, y1, d), P(u0, y1, d), [0, 1, 0], c, b.plain);
      face(g, P(u0, y0, 0), P(u1, y0, 0), P(u1, y0, d), P(u0, y0, d), [0, -1, 0], c, b.plain);
      face(g, P(u0, y0, 0), P(u0, y1, 0), P(u0, y1, d), P(u0, y0, d), [-w.ux, 0, -w.uz], c, b.plain);
      face(g, P(u1, y0, 0), P(u1, y1, 0), P(u1, y1, d), P(u1, y0, d), [w.ux, 0, w.uz], c, b.plain);
    };
    // The base storey with its gates, the glazed concourse, the cornice.
    wall(0, w.len, base, 5, CONCRETE);
    wall(0, w.len, 5, top - 2.6, [1, 1, 1], 0, b.concourse);
    wall(0, w.len, top - 2.6, top + 0.6, WHITE);
    const count = Math.max(2, Math.round(w.len / 34));
    const gateAt = Array.from({ length: count }, (_, k) => (w.len * (k + 0.5)) / count);
    streetLevel(hi, w, P, gateAt, base, b, dressing, walls.indexOf(w));
    for (let k = 0; k < count; k++) {
      const u = gateAt[k]!;
      wall(u - 2.2, u + 2.2, base, 3.6, GLASS, 0.02);
      const gv = gates[gate % gates.length]!;
      // Seen from outside a wall's u runs right to left: the boards' u runs the other way.
      wall(u - 2.2, u + 2.2, 3.8, 4.7, [1, 1, 1], 0.03, [1, gv[0], 0, gv[0], 0, gv[1], 1, gv[1]]);
      gate++;
    }
    // The fins (clear of the name board on the fronts), and the bands at the concourse's levels.
    const nameW = Math.min(30, w.len * 0.36);
    for (let u = 1.5; u < w.len - 1; u += 3.2) {
      if (w.front && Math.abs(u - w.len / 2) < nameW / 2 + 0.4) continue;
      slab(u - 0.2, u + 0.2, 5, top - 2.6, fin, WHITE);
    }
    slab(0, w.len, 5, 5.3, 0.18, WHITE);
    slab(0, w.len, 11.2, 11.7, 0.18, WHITE);
    slab(0, w.len, top + 0.6, top + 0.9, 0.3, [0.8, 0.8, 0.78]);
    // The parapet's inner face, from the roof up to its coping: from the roof the wall and its cornice are seen from behind.
    face(g, P(0, top + 0.02, 0), P(w.len, top + 0.02, 0), P(w.len, top + 0.9, 0), P(0, top + 0.9, 0), [-w.nx, 0, -w.nz], [0.8, 0.8, 0.78], b.plain);
    if (w.front) wall(w.len / 2 - nameW / 2, w.len / 2 + nameW / 2, top - 2.4, top + 0.4, [1, 1, 1], 0.02, [1, name[0], 0, name[0], 0, name[1], 1, name[1]]);
  }
  // The bowl. Rings round it: the pitch's edge, the stands' foot (a 1.2 m wall up from the apron), each row, the rim.
  const N = BOWL.segments;
  const lerp2 = (a: readonly [number, number], c: readonly [number, number], t: number): [number, number] => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t];
  const rowY = (i: number) => top + 1.2 + (BOWL.rimY - 1.2) * (i / BOWL.rows);
  const rowHalf = (i: number) => lerp2(BOWL.foot, BOWL.rim, i / BOWL.rows);
  const seat = (k: number, i: number): RGB => {
    const block6 = Math.floor((k / N) * 16);
    if (k % 4 === 0) return [0.3, 0.3, 0.29];
    if (i >= BOWL.rows - 3) return [0.62, 0.64, 0.66];
    return block6 % 2 === 0 ? [0.01, 0.24, 0.3] : [0.015, 0.17, 0.24];
  };
  const up: V = [0, 1, 0];
  for (let k = 0; k < N; k++) {
    const [ax, az] = oval(cx, cz, BOWL.foot[0], BOWL.foot[1], k, N);
    const [bx, bz] = oval(cx, cz, BOWL.foot[0], BOWL.foot[1], k + 1, N);
    const mid = oval(cx, cz, BOWL.foot[0], BOWL.foot[1], k + 0.5, N);
    const inward: V = [cx - mid[0], 0, cz - mid[1]];
    // The wall at the foot of the stands, facing the pitch.
    face(g, [ax, top, az], [bx, top, bz], [bx, top + 1.2, bz], [ax, top + 1.2, az], inward, [0.85, 0.85, 0.83], b.plain);
    for (let i = 0; i < BOWL.rows; i++) {
      const h0 = rowHalf(i);
      const h1 = rowHalf(i + 1);
      const [a0x, a0z] = oval(cx, cz, h0[0], h0[1], k, N);
      const [b0x, b0z] = oval(cx, cz, h0[0], h0[1], k + 1, N);
      const [a1x, a1z] = oval(cx, cz, h1[0], h1[1], k, N);
      const [b1x, b1z] = oval(cx, cz, h1[0], h1[1], k + 1, N);
      const y0 = rowY(i);
      const y1 = rowY(i + 1);
      // The tread out to the next row, then the riser up to it, in the block's colour.
      face(g, [a0x, y0, a0z], [b0x, y0, b0z], [b1x, y0, b1z], [a1x, y0, a1z], up, [0.62, 0.62, 0.6], b.plain);
      face(g, [a1x, y0, a1z], [b1x, y0, b1z], [b1x, y1, b1z], [a1x, y1, a1z], inward, seat(k, i), b.plain);
    }
    // The rim's top, the outer wall down to the podium's roof, and that roof out to the podium's edge: 2 cm over the
    // collider's top, like the pitch, so a helicopter that settles on it rests on what is drawn.
    const roofY = top + 0.02;
    const [ra, rb] = [oval(cx, cz, BOWL.rim[0], BOWL.rim[1], k, N), oval(cx, cz, BOWL.rim[0], BOWL.rim[1], k + 1, N)];
    const out: V = [-inward[0], 0, -inward[2]];
    face(g, [ra[0], top + BOWL.rimY, ra[1]], [rb[0], top + BOWL.rimY, rb[1]], [rb[0], top + BOWL.rimY + 0.6, rb[1]], [ra[0], top + BOWL.rimY + 0.6, ra[1]], inward, WHITE, b.plain);
    face(g, [ra[0], top, ra[1]], [rb[0], top, rb[1]], [rb[0], top + BOWL.rimY + 0.6, rb[1]], [ra[0], top + BOWL.rimY + 0.6, ra[1]], out, k % 2 === 0 ? [0.035, 0.05, 0.07] : WHITE, b.plain);
    // A rim point's projection on the podium's edge (from the centre), and which side of the rectangle it lands on.
    const edge = (q: readonly [number, number]): { at: [number, number]; onX: boolean } => {
      const dx = q[0] - cx;
      const dz = q[1] - cz;
      const sx = (r.maxX - cx) / Math.abs(dx || 1e-9);
      const sz = (r.maxZ - cz) / Math.abs(dz || 1e-9);
      return { at: [cx + dx * Math.min(sx, sz), cz + dz * Math.min(sx, sz)], onX: sx < sz };
    };
    const [ea, eb] = [edge(ra), edge(rb)];
    face(g, [ra[0], roofY, ra[1]], [rb[0], roofY, rb[1]], [eb.at[0], roofY, eb.at[1]], [ea.at[0], roofY, ea.at[1]], up, [0.56, 0.56, 0.55], b.plain);
    // Where the segment's two ends land on different sides the quad cuts the podium's corner off: the corner's triangle.
    if (ea.onX !== eb.onX) {
      const corner: [number, number] = [cx + Math.sign(ra[0] + rb[0] - 2 * cx) * (r.maxX - cx), cz + Math.sign(ra[1] + rb[1] - 2 * cz) * (r.maxZ - cz)];
      // Wound to face up: (b - a) x (c - a) has y = (bz - az)(cx - ax) - (bx - ax)(cz - az).
      const upward = (eb.at[1] - ea.at[1]) * (corner[0] - ea.at[0]) - (eb.at[0] - ea.at[0]) * (corner[1] - ea.at[1]) > 0;
      const [p0, p1] = upward ? [ea.at, eb.at] : [eb.at, ea.at];
      g.tri(p0[0], roofY, p0[1], p1[0], roofY, p1[1], corner[0], roofY, corner[1], b.plain.slice(0, 6), [0.56, 0.56, 0.55]);
    }
    // The canopy over the upper rows: white on top, grey under, its inner fascia with the floodlight strip under it.
    const [ia, ib] = [oval(cx, cz, BOWL.rim[0] * BOWL.canopyIn + 1, BOWL.rim[1] * BOWL.canopyIn + 1, k, N), oval(cx, cz, BOWL.rim[0] * BOWL.canopyIn + 1, BOWL.rim[1] * BOWL.canopyIn + 1, k + 1, N)];
    const yo = top + BOWL.canopyY;
    const yi = yo + 1.4;
    face(g, [ra[0], yo + 0.5, ra[1]], [rb[0], yo + 0.5, rb[1]], [ib[0], yi + 0.4, ib[1]], [ia[0], yi + 0.4, ia[1]], up, [0.94, 0.94, 0.93], b.plain);
    face(g, [ra[0], yo, ra[1]], [rb[0], yo, rb[1]], [ib[0], yi, ib[1]], [ia[0], yi, ia[1]], [0, -1, 0], [0.45, 0.46, 0.48], b.plain);
    face(g, [ia[0], yi, ia[1]], [ib[0], yi, ib[1]], [ib[0], yi + 0.4, ib[1]], [ia[0], yi + 0.4, ia[1]], inward, WHITE, b.plain);
    face(g, [ra[0], yo, ra[1]], [rb[0], yo, rb[1]], [rb[0], yo + 0.5, rb[1]], [ra[0], yo + 0.5, ra[1]], out, WHITE, b.plain);
    if (k % 2 === 0) {
      const [la, lb] = [lerp2(ia, ra, 0.03), lerp2(ib, ra, 0.03)];
      face(g, [la[0], yi - 0.02, la[1]], [lb[0], yi - 0.02, lb[1]], [lb[0] + (ra[0] - la[0]) * 0.06, yi - 0.1, lb[1] + (ra[1] - la[1]) * 0.06], [la[0] + (ra[0] - la[0]) * 0.06, yi - 0.1, la[1] + (ra[1] - la[1]) * 0.06], [0, -1, 0], WHITE, b.lamp);
    }
    // A column under the canopy's back edge at every other segment, from the rim up.
    if (k % 2 === 0) strut(g, [ra[0], top + BOWL.rimY + 0.6, ra[1]], [ra[0], yo, ra[1]], 0.5, WHITE, b.plain, false);
  }
  // The apron round the pitch, the pitch in mown stripes, and its markings.
  const [px, pz] = BOWL.pitch;
  const [fx, fz] = BOWL.foot;
  const y = top + 0.02;
  const flat = (x0: number, z0: number, x1: number, z1: number, yy: number, c: RGB) => face(g, [x0, yy, z0], [x1, yy, z0], [x1, yy, z1], [x0, yy, z1], up, c, b.plain);
  const apron: RGB = [0.05, 0.15, 0.04];
  flat(cx - fx, cz - fz, cx + fx, cz - pz, y, apron);
  flat(cx - fx, cz + pz, cx + fx, cz + fz, y, apron);
  flat(cx - fx, cz - pz, cx - px, cz + pz, y, apron);
  flat(cx + px, cz - pz, cx + fx, cz + pz, y, apron);
  const stripes = 12;
  for (let i = 0; i < stripes; i++) {
    const x0 = cx - px + (2 * px * i) / stripes;
    flat(x0, cz - pz, x0 + (2 * px) / stripes, cz + pz, y, i % 2 === 0 ? [0.07, 0.25, 0.05] : [0.055, 0.2, 0.04]);
  }
  const line: RGB = [0.95, 0.95, 0.93];
  // 6 cm over the grass: at 2 cm they fought it in the depth buffer from the stands' rim.
  const ly = y + 0.06;
  const lw = 0.15;
  flat(cx - px, cz - pz, cx + px, cz - pz + lw, ly, line);
  flat(cx - px, cz + pz - lw, cx + px, cz + pz, ly, line);
  flat(cx - px, cz - pz, cx - px + lw, cz + pz, ly, line);
  flat(cx + px - lw, cz - pz, cx + px, cz + pz, ly, line);
  flat(cx - lw / 2, cz - pz, cx + lw / 2, cz + pz, ly, line);
  for (const s of [-1, 1]) {
    const gx = cx + s * px;
    const bx = gx - s * 10;
    flat(Math.min(gx, bx), cz - 12, Math.max(gx, bx), cz - 12 + lw, ly, line);
    flat(Math.min(gx, bx), cz + 12 - lw, Math.max(gx, bx), cz + 12, ly, line);
    flat(bx - lw / 2, cz - 12, bx + lw / 2, cz + 12, ly, line);
    // The goal: posts and a crossbar, white.
    for (const sz of [-1, 1]) strut(g, [gx, y, cz + sz * 3.7], [gx, y + 2.44, cz + sz * 3.7], 0.12, line, b.plain, false);
    strut(g, [gx, y + 2.44, cz - 3.76], [gx, y + 2.44, cz + 3.76], 0.12, line, b.plain);
  }
  const ring = 24;
  for (let k = 0; k < ring; k++) {
    const a0 = (k / ring) * Math.PI * 2;
    const a1 = ((k + 1) / ring) * Math.PI * 2;
    const r0 = 6;
    const r1 = 6 + lw;
    face(g, [cx + Math.cos(a0) * r0, ly, cz + Math.sin(a0) * r0], [cx + Math.cos(a1) * r0, ly, cz + Math.sin(a1) * r0], [cx + Math.cos(a1) * r1, ly, cz + Math.sin(a1) * r1], [cx + Math.cos(a0) * r1, ly, cz + Math.sin(a0) * r1], up, line, b.plain);
  }
  // The floodlight masts at the podium's corners, leaning in, each head a dark frame of lamps turned to the centre spot.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const foot: V = [cx + sx * (r.maxX - cx - 3.2), top + 0.02, cz + sz * (r.maxZ - cz - 3)];
      const head: V = [cx + sx * (r.maxX - cx - 5.5), top + 32, cz + sz * (r.maxZ - cz - 4.8)];
      strut(g, foot, head, 1.1, [0.58, 0.6, 0.62], b.plain);
      const d = new THREE.Vector3(cx - head[0], -18, cz - head[2]).normalize();
      const side = new THREE.Vector3(-d.z, 0, d.x).normalize();
      const upv = new THREE.Vector3().crossVectors(side, d).normalize();
      const at = (u: number, v: number, w: number): V => [head[0] + side.x * u + upv.x * v + d.x * w, head[1] + 1.6 + side.y * u + upv.y * v + d.y * w, head[2] + side.z * u + upv.z * v + d.z * w];
      const dv: V = [d.x, d.y, d.z];
      face(g, at(-3, -1.8, 0), at(3, -1.8, 0), at(3, 1.8, 0), at(-3, 1.8, 0), dv, DARK, b.plain);
      face(g, at(-3, -1.8, -0.3), at(3, -1.8, -0.3), at(3, 1.8, -0.3), at(-3, 1.8, -0.3), [-d.x, -d.y, -d.z], DARK, b.plain);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
        const u = -2.25 + i * 1.5;
        const v = -1.2 + j * 1.2;
        face(g, at(u - 0.55, v - 0.45, 0.05), at(u + 0.55, v - 0.45, 0.05), at(u + 0.55, v + 0.45, 0.05), at(u - 0.55, v + 0.45, 0.05), dv, WHITE, b.lamp);
      }
    }
  }
}

/** The cranes and the stadium: one geometry and material, split into the city's cells; the lamps glow after dark. */
export function buildSetPieces(view: CityView): void {
  const L = view.world.layout;
  const atlas = Atlas.growing();
  const bands: Bands = { plain: solid(atlas, '#ffffff', null), lamp: solid(atlas, '#fff6e0', '#e8dcc0'), beacon: solid(atlas, '#ff4030', '#ff2a18'), concourse: solid(atlas, '#2a3442', '#2c2418') };
  const g = new GeoBuilder(true);
  const hi = new GeoBuilder(true);
  for (const p of L.props) {
    if (p.kind !== 'crane') continue;
    crane(g, p, bands);
    g.stand(frameAt(p.x, p.z, p.x, p.z, p.rot));
  }
  if (L.stadium && !L.sights.some((s) => s.id === 'dome')) {
    const { frame } = L.buildings.find((b) => b.special === 'stadium')!;
    stadium(g, hi, atlas, L.stadium, bands);
    g.stand(frame);
    hi.stand(frame);
  }
  const map = atlas.texture();
  const emissiveMap = atlas.texture(true);
  const material = (name: string) => {
    const mat = new THREE.MeshStandardMaterial({ map, emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.4, vertexColors: true, roughness: 0.7, metalness: 0.15 });
    mat.name = name;
    // The skyline's fog, as the towers round the stadium have: in haze the bowl's upper parts keep their outline with them.
    withBuildingFog(mat, 'gta7-setpieces', view.buildingU);
    view.materials.signs.push(mat);
    return mat;
  };
  view.add(g.build(), material('setpieces'), { shadow: true, name: 'setpieces' });
  // The stadium's street level: its own mesh and material, drawn on the High tier only (CityView.setQuality).
  const detail = material('setpieces-detail');
  detail.visible = false;
  view.highDetail.push(detail);
  view.add(hi.build(), detail, { shadow: true, name: 'setpieces-detail' });
}
