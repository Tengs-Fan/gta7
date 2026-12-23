// Rooftop dressing: HVAC units, stair housings, water tanks, vents, antennas and roof gardens on the flat roofs,
// merged into the city's trim batches (no mesh of their own). Placement is a pure function of the building, so
// tests can check every item against its roof; the layout's own roof props (drawn by the props view) are avoided.

import { Rng } from '../../core/rng';
import { CURB_H } from '../../world/constants';
import { hashInts, rectD, rectW, type Building, type Side, type Tier } from '../../world/layout';
import { scaleRgb, type GeoBuilder, type RGB } from '../geo';
import { clamp } from '../../core/math';
import { FACADE_CELL } from '../textures';
import { trimGlow } from './facadeShader';

export type RooftopKind = 'hvac' | 'stair' | 'tank' | 'vent' | 'antenna' | 'garden' | 'plant' | 'monitor' | 'billboard' | 'cooling' | 'duct' | 'skylight';

export interface RooftopItem {
  kind: RooftopKind;
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
  /** The roof height it stands on, and its top. */
  y0: number;
  y1: number;
  /** 0..1, per item, for its colour and details. */
  seed: number;
  /** The street side a billboard faces. */
  side?: Side;
}

/** Parapet round every flat roof: its height above the roof and its thickness (thinner on narrow roofs). */
export const PARAPET_H = 0.6;
/** Height (m) of the stone coping along a parapet's top. */
export const COPING_H = 0.07;
export function parapetThickness(t: Tier): number {
  return Math.min(0.3, Math.min(rectW(t), rectD(t)) / 8);
}
/** Clearance of rooftop items from the inside face of the parapet (m). */
export const ROOF_ITEM_CLEARANCE = 0.3;

/** Storeys of a building: its height over the storey height of its facade style. */
export function storeys(b: Building): number {
  return Math.max(1, Math.floor((b.height - CURB_H) / FACADE_CELL[b.style].h + 0.15));
}

const KIND_WEIGHTS: Record<string, Array<[RooftopKind, number]>> = {
  tower: [['hvac', 4], ['stair', 2], ['vent', 2], ['antenna', 1], ['tank', 1]],
  brick: [['tank', 3], ['stair', 2], ['vent', 2], ['hvac', 2]],
  homey: [['garden', 3], ['hvac', 2], ['tank', 2], ['vent', 1], ['stair', 1]],
  industrial: [['vent', 3], ['hvac', 3], ['tank', 1]],
};

function family(b: Building): keyof typeof KIND_WEIGHTS {
  if (b.style === 'brick') return 'brick';
  if (b.style === 'stucco' || b.style === 'hotel' || b.style === 'house') return 'homey';
  if (b.style === 'warehouse') return 'industrial';
  return 'tower';
}

function pick(rng: Rng, weights: Array<[RooftopKind, number]>): RooftopKind {
  const total = weights.reduce((s, w) => s + w[1], 0);
  let r = rng.next() * total;
  for (const [k, w] of weights) {
    r -= w;
    if (r <= 0) return k;
  }
  return weights[0]![0];
}

/** Footprint (w, d) and height of an item of a kind. */
function sizeOf(kind: RooftopKind, rng: Rng): [number, number, number] {
  switch (kind) {
    case 'hvac':
      return [rng.range(1.6, 3.2), rng.range(1.2, 2.0), rng.range(1.0, 1.6)];
    case 'stair': {
      const s = rng.range(2.6, 3.6);
      return [s, rng.range(2.6, 3.4), rng.range(2.6, 3.2)];
    }
    case 'tank': {
      const r = rng.range(1.7, 2.6);
      return [r, r, rng.range(2.8, 3.8)];
    }
    case 'vent':
      return [rng.range(0.8, 1.6), rng.range(0.6, 1.2), rng.range(0.7, 1.2)];
    case 'antenna':
      return [0.9, 0.9, rng.range(4, 7.5)];
    case 'garden':
      return [rng.range(2.4, 5), rng.range(1.0, 1.6), 1.1];
    case 'plant':
      return [rng.range(4, 8), rng.range(4, 8), rng.range(4, 5.5)];
    case 'billboard':
      return [BOARD_W, BOARD_DEPTH, BOARD_LIFT + BOARD_W / 2];
    case 'cooling': {
      const n = 1 + Math.floor(rng.next() * 2.99);
      return [3.1 * n, 3.1, rng.range(3.2, 4)];
    }
    case 'duct':
      return [rng.range(5, 12), rng.range(0.9, 1.3), rng.range(0.9, 1.2)];
    case 'skylight':
      return [rng.range(2.4, 6), rng.range(1.6, 2.6), rng.range(0.9, 1.3)];
    case 'monitor':
      return [rng.range(8, 16), rng.range(2.5, 5), rng.range(1.6, 2.2)];
  }
}

/** A rooftop billboard's panel is up to this wide (m), twice as wide as tall, its foot this high over the roof. */
const BOARD_W = 8;
const BOARD_LIFT = 1.5;
const BOARD_DEPTH = 0.5;
/** Share of the low and middling street roofs that carry one (the layout stands 28 of its own on others). */
const BOARD_SHARE = 0.2;

/**
 * The wall a building's rooftop billboard faces out over, or null: on some flat street roofs between 10 and 45 m up, where
 * a pavement across the road sees over the parapet, never beside a board or a helipad of the layout's or a sign.
 */
function boardSide(b: Building, t: Tier): Side | null {
  if (b.special || b.sign || b.groundSides.length === 0 || b.style === 'house' || t.y1 < 10 || t.y1 > 45) return null;
  if (b.roofProps.some((p) => p.kind === 'billboard' || p.kind === 'helipad')) return null;
  if (hashInts(b.id, 0xad5) / 4294967296 >= BOARD_SHARE) return null;
  return b.groundSides[hashInts(b.id, 0xad6) % b.groundSides.length]!;
}

/** The rooftop items of a building (none on pitched roofs, landmarks or roofs too small to stand on). */
export function rooftopItems(b: Building, landmark = false): RooftopItem[] {
  if (b.roof === 'gable' || landmark || b.tiers.length === 0) return [];
  const t = b.tiers[b.tiers.length - 1]!;
  const inset = parapetThickness(t) + ROOF_ITEM_CLEARANCE;
  const minX = t.minX + inset;
  const maxX = t.maxX - inset;
  const minZ = t.minZ + inset;
  const maxZ = t.maxZ - inset;
  if (maxX - minX < 1.2 || maxZ - minZ < 1.2) return [];
  const rng = new Rng(hashInts(b.id, 0x700f));
  const area = (maxX - minX) * (maxZ - minZ);
  // Two to eight by the roof's size: a broad roof needs several masses to read as a working building on the skyline.
  const want = Math.max(2, Math.min(8, 1 + Math.floor(area / 120)));
  // The layout's roof props stand on the top roof too: keep clear of them (and of a helipad's whole pad).
  const blocked = b.roofProps.filter((p) => Math.abs(p.y - t.y1) < 0.5).map((p) => {
    const h = Math.max(p.w, p.d) / 2 + (p.kind === 'helipad' ? 1.5 : 0.4);
    return { minX: p.x - h, maxX: p.x + h, minZ: p.z - h, maxZ: p.z + h };
  });
  const out: RooftopItem[] = [];
  const hit = (box: { minX: number; maxX: number; minZ: number; maxZ: number }) => (o: { minX: number; maxX: number; minZ: number; maxZ: number }) => box.minX < o.maxX + 0.4 && box.maxX > o.minX - 0.4 && box.minZ < o.maxZ + 0.4 && box.maxZ > o.minZ - 0.4;
  // An office or glass tower of eight storeys or more carries its lift motors and plant in a penthouse set back from
  // the roof's edges, which gives its silhouette a step instead of a flat lid.
  // It is placed clear of the layout's own roof props, shrinking at each try that meets one.
  if (family(b) === 'tower' && storeys(b) >= 8) {
    const h = rng.range(4, 5.5);
    let k = rng.range(0.45, 0.62);
    for (let attempt = 0; attempt < 12 && out.length === 0; attempt++, k *= 0.93) {
      const w = Math.min(maxX - minX, clamp((maxX - minX) * k, 3, 14));
      const d = Math.min(maxZ - minZ, clamp((maxZ - minZ) * k, 3, 14));
      if (w < 2.5 || d < 2.5) break;
      const x0 = minX + (maxX - minX - w) * rng.next();
      const z0 = minZ + (maxZ - minZ - d) * rng.next();
      const box = { minX: x0, maxX: x0 + w, minZ: z0, maxZ: z0 + d };
      if (!blocked.some(hit(box))) out.push({ kind: 'plant', ...box, y0: t.y1, y1: t.y1 + h, seed: rng.next() });
    }
  }
  // A warehouse lights its floor through a roof monitor: a raised, glazed ridge along the roof's length, which breaks
  // the flat lid of a block of sheds seen along a Docks street.
  if (family(b) === 'industrial') {
    const along = maxX - minX >= maxZ - minZ;
    const L = (along ? maxX - minX : maxZ - minZ) * rng.range(0.6, 0.8);
    const W = Math.min(8, (along ? maxZ - minZ : maxX - minX) * rng.range(0.3, 0.4));
    if (W >= 2.5) {
      const mx = (minX + maxX) / 2;
      const mz = (minZ + maxZ) / 2;
      const box = along ? { minX: mx - L / 2, maxX: mx + L / 2, minZ: mz - W / 2, maxZ: mz + W / 2 } : { minX: mx - W / 2, maxX: mx + W / 2, minZ: mz - L / 2, maxZ: mz + L / 2 };
      if (!blocked.some(hit(box))) out.push({ kind: 'monitor', ...box, y0: t.y1, y1: t.y1 + rng.range(1.6, 2.2), seed: rng.next() });
    }
  }
  // A printed billboard along the street edge of some roofs, half a metre in from the parapet.
  const side = boardSide(b, t);
  if (side) {
    const alongX = side === 'N' || side === 'S';
    const L = Math.min(BOARD_W, (alongX ? maxX - minX : maxZ - minZ) - 1);
    const m = alongX ? (minX + maxX) / 2 : (minZ + maxZ) / 2;
    const o = side === 'S' ? maxZ - 0.5 : side === 'N' ? minZ + 0.5 + BOARD_DEPTH : side === 'E' ? maxX - 0.5 : minX + 0.5 + BOARD_DEPTH;
    const box = alongX ? { minX: m - L / 2, maxX: m + L / 2, minZ: o - BOARD_DEPTH, maxZ: o } : { minX: o - BOARD_DEPTH, maxX: o, minZ: m - L / 2, maxZ: m + L / 2 };
    if (L >= 5 && !blocked.some(hit(box)) && !out.some(hit(box))) out.push({ kind: 'billboard', ...box, y0: t.y1, y1: t.y1 + BOARD_LIFT + L / 2, seed: rng.next(), side });
  }
  const weights = KIND_WEIGHTS[family(b)]!;
  for (let attempt = 0; attempt < want * 8 && out.length < want; attempt++) {
    let kind = pick(rng, weights);
    if (kind === 'stair' && (out.some((o) => o.kind === 'stair') || storeys(b) < 4)) kind = 'hvac';
    let [w, d, h] = sizeOf(kind, rng);
    if (rng.chance(0.5)) [w, d] = [d, w];
    w = Math.min(w, maxX - minX);
    d = Math.min(d, maxZ - minZ);
    const x0 = minX + rng.next() * (maxX - minX - w);
    const z0 = minZ + rng.next() * (maxZ - minZ - d);
    const box = { minX: x0, maxX: x0 + w, minZ: z0, maxZ: z0 + d };
    if (blocked.some(hit(box)) || out.some(hit(box))) continue;
    out.push({ kind, ...box, y0: t.y1, y1: t.y1 + h, seed: rng.next() });
  }
  // The building's services on what roof is left: cooling towers on the taller ones, runs of duct, roof lights.
  const more = new Rng(hashInts(b.id, 0x700e));
  const fam = family(b);
  const services: RooftopKind[] = [...(storeys(b) >= 6 && fam !== 'industrial' ? ['cooling' as const] : []), ...Array<RooftopKind>(Math.min(5, Math.floor(area / 150))).fill('duct'), ...Array<RooftopKind>(Math.min(6, Math.floor(area / (fam === 'industrial' ? 90 : 260)))).fill('skylight')];
  for (const kind of services) {
    for (let attempt = 0; attempt < 10; attempt++) {
      let [w, d, h] = sizeOf(kind, more);
      if (more.chance(0.5)) [w, d] = [d, w];
      if (w > maxX - minX || d > maxZ - minZ) continue;
      const x0 = minX + more.next() * (maxX - minX - w);
      const z0 = minZ + more.next() * (maxZ - minZ - d);
      const box = { minX: x0, maxX: x0 + w, minZ: z0, maxZ: z0 + d };
      if (blocked.some(hit(box)) || out.some(hit(box))) continue;
      out.push({ kind, ...box, y0: t.y1, y1: t.y1 + h, seed: more.next() });
      break;
    }
  }
  return out;
}

const UVW = { kind: 'world' as const, scale: 3 };

/** Roofs (m) from which an antenna's tip, and the roof's corners, carry aircraft beacons. */
export const BEACON_ROOF = 70;

/** A beacon's red lamp, `size` m across, its top at (x, top, z); `phase` 0..1 sets where its pulse is. */
export function beaconLamp(g: GeoBuilder, x: number, top: number, z: number, phase: number, size = 0.6): void {
  const r = size / 2;
  const prev = g.seed;
  g.seed = trimGlow('beacon', phase * 1000);
  g.box(x - r, top - size, z - r, x + r, top, z + r, { uv: UVW, color: [0.5, 0.06, 0.04] });
  g.seed = prev;
}

/**
 * Aircraft beacons on the two opposite corners of a tower's top roof (one over BEACON_ROOF that is not a landmark, which
 * has its own), standing on the parapet; each pulses at its own phase. Returns the lamps' tops and phases.
 */
export function roofBeacons(g: GeoBuilder, b: Building): Array<[number, number, number, number]> {
  if (b.roof === 'gable' || b.tiers.length === 0) return [];
  const t = b.tiers[b.tiers.length - 1]!;
  if (t.y1 < BEACON_ROOF) return [];
  const flip = hashInts(b.id, 0xbea) % 2 === 0;
  const out: Array<[number, number, number, number]> = [];
  for (const s of [-1, 1]) {
    const x = s < 0 ? t.minX + 0.4 : t.maxX - 0.4;
    const z = (s < 0) === flip ? t.minZ + 0.4 : t.maxZ - 0.4;
    const top = t.y1 + PARAPET_H + 0.6;
    const phase = (hashInts(b.id, s + 2, 0xbeac) % 1000) / 1000;
    beaconLamp(g, x, top, z, phase);
    out.push([x, top, z, phase]);
  }
  return out;
}

function boxC(g: GeoBuilder, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: RGB): void {
  g.box(x0, y0, z0, x1, y1, z1, { uv: UVW, color: c });
}

/** A vertical n-sided prism (or a cone when r1 is 0) round (cx, cz). */
export function prism(g: GeoBuilder, cx: number, cz: number, r0: number, r1: number, y0: number, y1: number, n: number, c: RGB, cap = true): void {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const b = ((i + 1) / n) * Math.PI * 2;
    const ax = Math.cos(a);
    const az = Math.sin(a);
    const bx = Math.cos(b);
    const bz = Math.sin(b);
    // Counter-clockwise seen from outside: walk the circle clockwise from above.
    if (r1 > 1e-4) g.quad(cx + bx * r0, y0, cz + bz * r0, cx + ax * r0, y0, cz + az * r0, cx + ax * r1, y1, cz + az * r1, cx + bx * r1, y1, cz + bz * r1, [0, 0, 1, 0, 1, 1, 0, 1], c);
    else g.tri(cx + bx * r0, y0, cz + bz * r0, cx + ax * r0, y0, cz + az * r0, cx, y1, cz, [0, 0, 1, 0, 0.5, 1], c);
    if (cap && r1 > 1e-4) g.tri(cx, y1, cz, cx + bx * r1, y1, cz + bz * r1, cx + ax * r1, y1, cz + az * r1, [0.5, 0.5, 1, 0, 0, 1], c);
  }
}

/** Draws a rooftop item; returns its beacon's top and phase when it carries one (an antenna on a roof over BEACON_ROOF). */
export function drawRooftopItem(g: GeoBuilder, it: RooftopItem): [number, number, number, number] | null {
  const s = it.seed;
  const grey: RGB = [0.6 + s * 0.12, 0.61 + s * 0.12, 0.62 + s * 0.1];
  const dark: RGB = [0.12, 0.13, 0.14];
  const w = it.maxX - it.minX;
  const d = it.maxZ - it.minZ;
  const cx = (it.minX + it.maxX) / 2;
  const cz = (it.minZ + it.maxZ) / 2;
  const y = it.y0;
  const h = it.y1 - it.y0;
  switch (it.kind) {
    case 'hvac': {
      boxC(g, it.minX, y, it.minZ, it.maxX, y + 0.15, it.maxZ, [0.35, 0.36, 0.37]);
      boxC(g, it.minX + 0.05, y + 0.15, it.minZ + 0.05, it.maxX - 0.05, it.y1, it.maxZ - 0.05, grey);
      // Fan grilles on top.
      const fans = w > d ? Math.max(1, Math.floor(w / 1.1)) : Math.max(1, Math.floor(d / 1.1));
      const r = Math.min(w > d ? w / fans : d / fans, w > d ? d : w) * 0.36;
      for (let k = 0; k < fans; k++) {
        const fx = w > d ? it.minX + (w * (k + 0.5)) / fans : cx;
        const fz = w > d ? cz : it.minZ + (d * (k + 0.5)) / fans;
        prism(g, fx, fz, r * 1.1, r * 1.02, it.y1, it.y1 + 0.2, 10, scaleRgb(grey, 0.82));
        prism(g, fx, fz, r * 0.9, r * 0.9, it.y1 + 0.2, it.y1 + 0.21, 10, dark);
      }
      // The coil's dark grille along both long sides, between the casing's posts.
      for (const k of [-1, 1]) {
        const [o, y0, y1] = [0.03, y + 0.32, it.y1 - 0.16];
        for (let i = 0; i < fans; i++) {
          const [a, e] = [(i + 0.1) / fans, (i + 0.9) / fans];
          if (w > d) boxC(g, it.minX + w * a, y0, (k < 0 ? it.minZ + 0.05 : it.maxZ - 0.05) - o, it.minX + w * e, y1, (k < 0 ? it.minZ + 0.05 : it.maxZ - 0.05) + o, dark);
          else boxC(g, (k < 0 ? it.minX + 0.05 : it.maxX - 0.05) - o, y0, it.minZ + d * a, (k < 0 ? it.minX + 0.05 : it.maxX - 0.05) + o, y1, it.minZ + d * e, dark);
        }
      }
      break;
    }
    case 'cooling': {
      // Steel casings side by side on a frame, louvred at the foot, each with its fan's cowl on top.
      const along = w >= d;
      const n = Math.max(1, Math.round((along ? w : d) / 3.1));
      const body: RGB = s > 0.5 ? [0.62, 0.64, 0.64] : [0.5, 0.55, 0.56];
      for (let k = 0; k < n; k++) {
        const [mx, mz] = along ? [it.minX + (w * (k + 0.5)) / n, cz] : [cx, it.minZ + (d * (k + 0.5)) / n];
        const q = 1.42;
        for (const [lx, lz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) boxC(g, mx + lx * q - 0.1, y, mz + lz * q - 0.1, mx + lx * q + 0.1, y + 0.6, mz + lz * q + 0.1, dark);
        boxC(g, mx - q + 0.06, y + 0.6, mz - q + 0.06, mx + q - 0.06, y + h * 0.5, mz + q - 0.06, [0.09, 0.1, 0.1]);
        for (let i = 0; i < 4; i++) boxC(g, mx - q, y + 0.6 + i * (h * 0.5 - 0.6) / 4, mz - q, mx + q, y + 0.7 + i * (h * 0.5 - 0.6) / 4, mz + q, scaleRgb(body, 0.85));
        boxC(g, mx - q, y + h * 0.5, mz - q, mx + q, it.y1 - 0.7, mz + q, body);
        prism(g, mx, mz, q * 0.92, q * 0.8, it.y1 - 0.7, it.y1, 14, scaleRgb(body, 0.92), false);
        prism(g, mx, mz, q * 0.79, q * 0.79, it.y1 - 0.06, it.y1 - 0.05, 14, dark);
        boxC(g, mx - q * 0.8, it.y1 - 0.04, mz - 0.05, mx + q * 0.8, it.y1 + 0.02, mz + 0.05, body);
      }
      break;
    }
    case 'duct': {
      // Galvanised duct on sleepers, flanged every couple of metres, turning down into the roof at one end.
      const along = w >= d;
      const L = along ? w : d;
      const T = along ? d : w;
      const zinc: RGB = [0.66 + s * 0.08, 0.68 + s * 0.08, 0.7 + s * 0.08];
      const put = (a0: number, a1: number, m: number, y0: number, y1: number, c: RGB) => {
        if (along) boxC(g, it.minX + a0, y0, it.minZ + m, it.minX + a1, y1, it.maxZ - m, c);
        else boxC(g, it.minX + m, y0, it.minZ + a0, it.maxX - m, y1, it.minZ + a1, c);
      };
      put(0.06, L - 0.06, T * 0.1, y + 0.35, it.y1 - 0.05, zinc);
      put(0.06, T, T * 0.1, y, y + 0.35, zinc);
      for (let a = 0; a < L - 0.1; a += Math.max(1.2, L / 6)) {
        put(a, a + 0.07, T * 0.02, y + 0.3, it.y1, scaleRgb(zinc, 0.72));
        put(a + 0.3, a + 0.42, 0, y, y + 0.35, dark);
      }
      break;
    }
    case 'skylight': {
      // A ridge of glass on a kerb, with its bars.
      const along = w >= d;
      const pane: RGB = [0.1, 0.14, 0.17];
      boxC(g, it.minX, y, it.minZ, it.maxX, y + 0.4, it.maxZ, [0.7, 0.7, 0.68]);
      const [y0, y1] = [y + 0.4, it.y1];
      const uv = [0, 0, 1, 0, 1, 1, 0, 1];
      g.seed = trimGlow('glazing', 120);
      if (along) {
        g.quad(it.minX, y0, it.maxZ, it.maxX, y0, it.maxZ, it.maxX, y1, cz, it.minX, y1, cz, uv, pane);
        g.quad(it.maxX, y0, it.minZ, it.minX, y0, it.minZ, it.minX, y1, cz, it.maxX, y1, cz, uv, pane);
        g.tri(it.maxX, y0, it.maxZ, it.maxX, y0, it.minZ, it.maxX, y1, cz, [0, 0, 1, 0, 0.5, 1], pane);
        g.tri(it.minX, y0, it.minZ, it.minX, y0, it.maxZ, it.minX, y1, cz, [0, 0, 1, 0, 0.5, 1], pane);
      } else {
        g.quad(it.maxX, y0, it.maxZ, it.maxX, y0, it.minZ, cx, y1, it.minZ, cx, y1, it.maxZ, uv, pane);
        g.quad(it.minX, y0, it.minZ, it.minX, y0, it.maxZ, cx, y1, it.maxZ, cx, y1, it.minZ, uv, pane);
        g.tri(it.minX, y0, it.maxZ, it.maxX, y0, it.maxZ, cx, y1, it.maxZ, [0, 0, 1, 0, 0.5, 1], pane);
        g.tri(it.maxX, y0, it.minZ, it.minX, y0, it.minZ, cx, y1, it.minZ, [0, 0, 1, 0, 0.5, 1], pane);
      }
      g.seed = 0;
      if (along) boxC(g, it.minX, y1 - 0.04, cz - 0.05, it.maxX, y1 + 0.04, cz + 0.05, [0.7, 0.71, 0.72]);
      else boxC(g, cx - 0.05, y1 - 0.04, it.minZ, cx + 0.05, y1 + 0.04, it.maxZ, [0.7, 0.71, 0.72]);
      break;
    }
    case 'stair': {
      boxC(g, it.minX, y, it.minZ, it.maxX, it.y1, it.maxZ, [0.66 + s * 0.08, 0.64 + s * 0.08, 0.6 + s * 0.06]);
      boxC(g, it.minX - 0.08, it.y1, it.minZ - 0.08, it.maxX + 0.08, it.y1 + 0.18, it.maxZ + 0.08, [0.4, 0.4, 0.41]);
      // A steel door on the long side facing +z, standing just proud of the wall.
      const dw = Math.min(1, w * 0.4);
      g.quad(cx - dw / 2, y + 0.05, it.maxZ + 0.02, cx + dw / 2, y + 0.05, it.maxZ + 0.02, cx + dw / 2, y + 2.1, it.maxZ + 0.02, cx - dw / 2, y + 2.1, it.maxZ + 0.02, [0, 0, 1, 0, 1, 1, 0, 1], [0.22, 0.26, 0.3]);
      boxC(g, it.maxX - 0.5, it.y1 + 0.18, it.minZ + 0.3, it.maxX - 0.2, it.y1 + 0.6, it.minZ + 0.6, dark);
      break;
    }
    case 'tank': {
      const r = Math.min(w, d) / 2 - 0.05;
      const legs = Math.min(1.1, h * 0.3);
      for (const [lx, lz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        const px = cx + lx * r * 0.62;
        const pz = cz + lz * r * 0.62;
        boxC(g, px - 0.07, y, pz - 0.07, px + 0.07, y + legs, pz + 0.07, [0.3, 0.3, 0.31]);
      }
      const wood: RGB = s > 0.5 ? [0.46, 0.34, 0.24] : [0.58, 0.6, 0.62];
      prism(g, cx, cz, r, r, y + legs, it.y1 - r * 0.45, 10, wood);
      for (const k of [0.12, 0.4, 0.68, 0.92]) prism(g, cx, cz, r * 1.02, r * 1.02, y + legs + (h - legs - r * 0.45) * k, y + legs + (h - legs - r * 0.45) * k + 0.06, 10, [0.25, 0.24, 0.23], false);
      prism(g, cx, cz, r * 1.04, 0, it.y1 - r * 0.45, it.y1, 10, s > 0.5 ? [0.3, 0.24, 0.2] : [0.45, 0.47, 0.5]);
      break;
    }
    case 'vent': {
      const n = 2 + Math.floor(s * 2.99);
      for (let k = 0; k < n; k++) {
        const fx = it.minX + (w * (k + 0.5)) / n;
        const hh = h * (0.6 + 0.4 * ((k * 0.37 + s) % 1));
        prism(g, fx, cz, Math.min(0.18, w / n / 2.5), Math.min(0.18, w / n / 2.5), y, y + hh, 6, [0.55, 0.56, 0.57]);
        prism(g, fx, cz, Math.min(0.3, w / n / 2), 0, y + hh, y + hh + 0.18, 6, [0.4, 0.41, 0.42]);
      }
      break;
    }
    case 'antenna': {
      boxC(g, cx - 0.35, y, cz - 0.35, cx + 0.35, y + 0.3, cz + 0.35, [0.4, 0.4, 0.42]);
      boxC(g, cx - 0.06, y + 0.3, cz - 0.06, cx + 0.06, it.y1, cz + 0.06, [0.75, 0.75, 0.76]);
      for (const k of [0.55, 0.8]) boxC(g, cx - 0.4, y + h * k, cz - 0.03, cx + 0.4, y + h * k + 0.06, cz + 0.03, [0.7, 0.7, 0.72]);
      // On a roof over BEACON_ROOF an aircraft beacon at the mast's tip.
      if (y >= BEACON_ROOF) {
        beaconLamp(g, cx, it.y1 + 0.5, cz, s);
        return [cx, it.y1 + 0.5, cz, s];
      }
      break;
    }
    case 'plant': {
      // Concrete walls round a louvred band (dark slots behind light blades), under a roof slab with a lip.
      const wallC: RGB = [0.56 + s * 0.08, 0.55 + s * 0.08, 0.53 + s * 0.06];
      boxC(g, it.minX, y, it.minZ, it.maxX, it.y1, it.maxZ, wallC);
      boxC(g, it.minX - 0.1, it.y1, it.minZ - 0.1, it.maxX + 0.1, it.y1 + 0.25, it.maxZ + 0.1, scaleRgb(wallC, 0.8));
      const l0 = y + 1.1;
      const l1 = it.y1 - 0.5;
      const o = 0.02;
      const blades = Math.max(2, Math.round((l1 - l0) / 0.45));
      // Each side as (start, step along it, outward normal): S, E, N, W, walked as GeoBuilder.box walks them.
      for (const [ax, az, ux, uz, len] of [
        [it.minX + 0.4, it.maxZ, 1, 0, w - 0.8],
        [it.maxX, it.maxZ - 0.4, 0, -1, d - 0.8],
        [it.maxX - 0.4, it.minZ, -1, 0, w - 0.8],
        [it.minX, it.minZ + 0.4, 0, 1, d - 0.8],
      ] as const) {
        if (len < 0.8) continue;
        const nx = -uz * o;
        const nz = ux * o;
        const bx = ax + ux * len;
        const bz = az + uz * len;
        const band = (y0: number, y1: number, k: number, c: RGB) => g.quad(ax + nx * k, y0, az + nz * k, bx + nx * k, y0, bz + nz * k, bx + nx * k, y1, bz + nz * k, ax + nx * k, y1, az + nz * k, [0, 0, 1, 0, 1, 1, 0, 1], c);
        // The slots behind the blades, lit faintly from inside after dark.
        g.seed = trimGlow('louvre');
        band(l0, l1, 1, [0.07, 0.075, 0.08]);
        g.seed = 0;
        for (let k = 0; k < blades; k++) {
          const by = l0 + ((l1 - l0) * (k + 0.5)) / blades;
          band(by - 0.08, by + 0.08, 2, [0.42, 0.43, 0.44]);
        }
      }
      break;
    }
    case 'monitor': {
      // Cladding round a band of dark glazing on its long sides, under an overhanging lid.
      const clad: RGB = [0.5 + s * 0.06, 0.54 + s * 0.06, 0.58 + s * 0.05];
      boxC(g, it.minX, y, it.minZ, it.maxX, it.y1, it.maxZ, clad);
      boxC(g, it.minX - 0.25, it.y1, it.minZ - 0.25, it.maxX + 0.25, it.y1 + 0.18, it.maxZ + 0.25, scaleRgb(clad, 0.8));
      const along = w >= d;
      const g0 = y + 0.45;
      const g1 = it.y1 - 0.3;
      const pane: RGB = [0.08, 0.11, 0.14];
      // The shed's working lights seen dimly through the glazing after dark.
      g.seed = trimGlow('glazing', 120);
      if (along) {
        g.quad(it.minX + 0.3, g0, it.maxZ + 0.02, it.maxX - 0.3, g0, it.maxZ + 0.02, it.maxX - 0.3, g1, it.maxZ + 0.02, it.minX + 0.3, g1, it.maxZ + 0.02, [0, 0, 1, 0, 1, 1, 0, 1], pane);
        g.quad(it.maxX - 0.3, g0, it.minZ - 0.02, it.minX + 0.3, g0, it.minZ - 0.02, it.minX + 0.3, g1, it.minZ - 0.02, it.maxX - 0.3, g1, it.minZ - 0.02, [0, 0, 1, 0, 1, 1, 0, 1], pane);
      } else {
        g.quad(it.maxX + 0.02, g0, it.maxZ - 0.3, it.maxX + 0.02, g0, it.minZ + 0.3, it.maxX + 0.02, g1, it.minZ + 0.3, it.maxX + 0.02, g1, it.maxZ - 0.3, [0, 0, 1, 0, 1, 1, 0, 1], pane);
        g.quad(it.minX - 0.02, g0, it.minZ + 0.3, it.minX - 0.02, g0, it.maxZ - 0.3, it.minX - 0.02, g1, it.maxZ - 0.3, it.minX - 0.02, g1, it.minZ + 0.3, [0, 0, 1, 0, 1, 1, 0, 1], pane);
      }
      g.seed = 0;
      break;
    }
    case 'billboard': {
      // Two posts and the panel's steel back; its printed face is the building pass's (billboardFace).
      const alongX = it.side === 'N' || it.side === 'S';
      const steel: RGB = [0.2, 0.21, 0.23];
      for (const k of [-0.33, 0.33]) {
        const px = alongX ? cx + w * k : cx;
        const pz = alongX ? cz : cz + d * k;
        boxC(g, px - 0.1, y, pz - 0.1, px + 0.1, y + BOARD_LIFT, pz + 0.1, steel);
      }
      const q = 0.12;
      if (alongX) boxC(g, it.minX, y + BOARD_LIFT, cz - q, it.maxX, it.y1, cz + q, steel);
      else boxC(g, cx - q, y + BOARD_LIFT, it.minZ, cx + q, it.y1, it.maxZ, steel);
      break;
    }
    case 'garden': {
      const n = Math.max(1, Math.round(Math.max(w, d) / 1.4));
      const along = w > d;
      for (let k = 0; k < n; k++) {
        const a0 = (along ? it.minX : it.minZ) + ((along ? w : d) * k) / n + 0.05;
        const a1 = (along ? it.minX : it.minZ) + ((along ? w : d) * (k + 1)) / n - 0.05;
        const [x0, x1, z0, z1] = along ? [a0, a1, it.minZ, it.maxZ] : [it.minX, it.maxX, a0, a1];
        boxC(g, x0, y, z0, x1, y + 0.45, z1, [0.45, 0.36, 0.28]);
        const green: RGB = [0.16 + ((k * 0.31 + s) % 1) * 0.1, 0.36 + ((k * 0.17 + s) % 1) * 0.12, 0.14];
        boxC(g, x0 + 0.08, y + 0.45, z0 + 0.08, x1 - 0.08, it.y1, z1 - 0.08, green);
      }
      break;
    }
  }
  return null;
}

/** The printed face of a rooftop billboard: its picture's rectangle `uv` on the prints atlas, inside the panel's steel edge. */
export function billboardFace(g: GeoBuilder, it: RooftopItem, uv: readonly [number, number, number, number]): void {
  const m = 0.12;
  const y0 = it.y0 + BOARD_LIFT + m;
  const y1 = it.y1 - m;
  const cx = (it.minX + it.maxX) / 2;
  const cz = (it.minZ + it.maxZ) / 2;
  const o = 0.14;
  // Left to right as read from the street.
  const [ax, az, bx, bz] = it.side === 'S' ? [it.minX + m, cz + o, it.maxX - m, cz + o] : it.side === 'N' ? [it.maxX - m, cz - o, it.minX + m, cz - o] : it.side === 'E' ? [cx + o, it.maxZ - m, cx + o, it.minZ + m] : [cx - o, it.minZ + m, cx - o, it.maxZ - m];
  g.quad(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az, [uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]]);
}
