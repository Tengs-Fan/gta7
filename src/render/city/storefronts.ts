// Storefronts: which shop front goes on each frontage (no identical front within 40 m, never the same shop twice
// in a row), their hours, blade signs and awning frames, and the storefront material, whose glass shows a room behind
// it (interior mapping on the interior atlas) that shifts with the view and lights up at night.

import * as THREE from 'three';
import type { GeoBuilder, RGB } from '../geo';
import { toWorld } from '../../world/frame';
import { hashInts, type Building, type CityLayout, type Side } from '../../world/layout';
import type { PlaceKind, Places } from '../../world/shops';
import {
  ATLAS_CELLS, ATLAS_SIZE, BANK_ROOM, BLADE_SIZE, CELL_DESIGN, CELLS, DOOR_OPENING, DOOR_U, INTERIORS, OPEN_SIGN, ROOM_LOOK, SHOP_AWNING_TOP, SHOP_BOARD, SHOP_CELLS, SHOPS,
  bladeUv, digitUv, interiorUv, shopNumberRect, shopWindowRect, type StorefrontAtlas,
} from '../textures';
import { patchBuildingFog, type BuildingUniforms } from './facadeShader';
import { ALWAYS_OPEN, BANK_HOURS, LOBBY_DIM_GLSL, OPEN_AT_GLSL, openAt, type FrontHours } from './openHours';
import { frontageSplit } from './buildings';

export type AwningStyle = 'none' | 'slope' | 'striped' | 'dome' | 'box';

/** What an awning style is on the street kit's fronts (shopKit.ts): cloth, striped cloth or a metal canopy. */
export function awningKind(style: AwningStyle): 'cloth' | 'striped' | 'metal' {
  return style === 'box' ? 'metal' : style === 'striped' ? 'striped' : 'cloth';
}

export interface FrontDesign {
  /** Shop atlas cell (SHOPS index). */
  shop: number;
  awning: AwningStyle;
  /** Awning colour (packed sRGB); -1 with no awning. */
  color: number;
}

export interface ShopFrontage extends FrontDesign {
  building: number;
  side: Side;
  /** Index of the quad along its wall. */
  index: number;
  /** Centre of the quad at the foot of the wall. */
  x: number;
  z: number;
  /** The frontage's seed in thousandths (0-999), as its quads carry it: what varies between fronts of a kind comes from it. */
  seed: number;
}

/** Awning colours offered besides a shop's own. */
const PALETTE = [0xc0392b, 0x1e7b46, 0x1f4e79, 0xf2c14e, 0x6b3f2a, 0x2b2b2b, 0x8e44ad, 0xe67e22, 0x16a085, 0xe85a9a];
const NEUTRAL = [0x2b2b2b, 0x4a4f55, 0x6b3f2a, 0x1f4e79, 0x7b1e1e];

/** The awning styles and colours a shop's front may take, its own colour first. */
export function frontVariants(shop: number): Array<{ awning: AwningStyle; color: number }> {
  const own = SHOPS[shop]!.awning;
  const out: Array<{ awning: AwningStyle; color: number }> = [];
  if (own >= 0) {
    for (const awning of ['striped', 'slope', 'dome', 'box'] as const) out.push({ awning, color: own });
    for (const c of PALETTE) if (c !== own) for (const awning of ['slope', 'dome', 'striped', 'box'] as const) out.push({ awning, color: c });
  } else {
    out.push({ awning: 'none', color: -1 });
    for (const c of NEUTRAL) for (const awning of ['box', 'slope'] as const) out.push({ awning, color: c });
  }
  return out;
}

const SIDE_INDEX: Record<Side, number> = { N: 0, E: 1, S: 2, W: 3 };
/** Fronts that count as near each other (centre distance, m). */
export const FRONT_REPEAT_DISTANCE = 40;

export function frontKey(b: number, side: Side, i: number): string {
  return `${b}:${side}:${i}`;
}

/**
 * The seed (thousandths, 0-999) of frontage quad `i` on wall `side` of building `b`: the fraction of the `aSeed` the
 * building batch writes on its vertices, read back by the shader.
 */
export function frontSeed(b: number, side: Side, i: number): number {
  return hashInts(hashInts(b, SIDE_INDEX[side], i, 0xf00d), 99) % 1000;
}

/** The street walls of a building's first tier, walked as the ground floor is drawn. */
function walls(b: Building): Array<{ side: Side; x0: number; z0: number; x1: number; z1: number }> {
  const t = b.tiers[0]!;
  return [
    { side: 'S' as Side, x0: t.minX, z0: t.maxZ, x1: t.maxX, z1: t.maxZ },
    { side: 'E' as Side, x0: t.maxX, z0: t.maxZ, x1: t.maxX, z1: t.minZ },
    { side: 'N' as Side, x0: t.maxX, z0: t.minZ, x1: t.minX, z1: t.minZ },
    { side: 'W' as Side, x0: t.minX, z0: t.minZ, x1: t.minX, z1: t.maxZ },
  ].filter((w) => b.groundSides.includes(w.side));
}

const BEACH_SHOPS = SHOPS.map((s, i) => (s.beach && s.street ? i : -1)).filter((i) => i >= 0);
const INLAND_SHOPS = SHOPS.map((s, i) => (s.name === 'SURF SHOP' || !s.street ? -1 : i)).filter((i) => i >= 0);
/** The front (SHOPS name) of each kind of room. */
const ROOM_SIGN: Readonly<Record<PlaceKind, string>> = { deli: 'DELI', liquor: 'LIQUOR', diner: 'DINER', bar: 'BAR', clothes: 'SURF SHOP', guns: 'GUNS' };

/**
 * Every shop frontage in the layout with its design, in a fixed order (building, wall, quad), chosen greedily:
 * a shop not seen within FRONT_REPEAT_DISTANCE if one is left in the district's pool, else the same shop in an
 * awning style and colour not used by that shop within the distance; never the shop of the quad before it. A front with
 * one of `rooms` behind it is that shop's.
 */
export function storefrontPlan(layout: CityLayout, rooms?: Places): ShopFrontage[] {
  const out: ShopFrontage[] = [];
  const cell = FRONT_REPEAT_DISTANCE;
  const grid = new Map<string, ShopFrontage[]>();
  const near = (x: number, z: number): ShopFrontage[] => {
    const gx = Math.floor(x / cell);
    const gz = Math.floor(z / cell);
    const res: ShopFrontage[] = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const f of grid.get(`${gx + i},${gz + j}`) ?? []) if (Math.hypot(f.x - x, f.z - z) <= cell) res.push(f);
    return res;
  };
  for (const b of layout.buildings) {
    if (b.ground !== 'shops' || b.special === 'gunshop' || b.tiers.length === 0) continue;
    let prev = -1;
    for (const wl of walls(b)) {
      const len = Math.hypot(wl.x1 - wl.x0, wl.z1 - wl.z0);
      const ux = (wl.x1 - wl.x0) / len;
      const uz = (wl.z1 - wl.z0) / len;
      const split = frontageSplit(len, null);
      for (let i = 0; i + 1 < split.edges.length; i++) {
        const mid = (split.edges[i]! + split.edges[i + 1]!) / 2;
        const { x, z } = toWorld(b.frame, wl.x0 + ux * mid, wl.z0 + uz * mid);
        const h = hashInts(b.id, SIDE_INDEX[wl.side], i, 0xf00d);
        const rnd = (k: number) => hashInts(h, k) / 4294967296;
        const room = rooms?.behind(frontKey(b.id, wl.side, i));
        const pool = room ? [SHOPS.findIndex((o) => o.name === ROOM_SIGN[room.spec.kind])] : b.district === 'beachfront' && rnd(2) < 0.75 ? BEACH_SHOPS : INLAND_SHOPS;
        const start = Math.floor(rnd(3) * pool.length);
        const around = near(x, z);
        let choice: FrontDesign | null = null;
        // First a shop nobody shows nearby, in its usual dress (or another at random).
        for (let k = 0; k < pool.length && !choice; k++) {
          const shop = pool[(start + k) % pool.length]!;
          if (shop === prev || around.some((f) => f.shop === shop)) continue;
          const vs = frontVariants(shop);
          const v = rnd(4) < 0.6 ? vs[0]! : vs[Math.floor(rnd(5) * Math.min(vs.length, 12))]!;
          choice = { shop, ...v };
        }
        // Else the same shop in a dress no nearby front of it wears.
        for (let k = 0; k < pool.length && !choice; k++) {
          const shop = pool[(start + k) % pool.length]!;
          if (shop === prev) continue;
          for (const v of frontVariants(shop)) {
            if (around.some((f) => f.shop === shop && f.awning === v.awning && f.color === v.color)) continue;
            choice = { shop, ...v };
            break;
          }
        }
        if (!choice) choice = { shop: pool[start]!, awning: 'none', color: -1 };
        const f: ShopFrontage = { ...choice, building: b.id, side: wl.side, index: i, x, z, seed: frontSeed(b.id, wl.side, i) };
        out.push(f);
        const key = `${Math.floor(x / cell)},${Math.floor(z / cell)}`;
        let list = grid.get(key);
        if (!list) grid.set(key, (list = []));
        list.push(f);
        prev = f.shop;
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// What varies between fronts of a kind, and their hours: pure functions of the frontage seed, mirrored in GLSL below.

/** An integer hash (two xorshift-multiply rounds) shared with the shader's sHash. */
function hashU(x: number): number {
  x >>>= 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}

/** A number in [0, 1) from a frontage seed and a salt: the same the shader's sRnd gives. */
export function frontRandom(seed: number, salt: number): number {
  return hashU((Math.imul(seed, 747796405) + Math.imul(salt, 2891336453 | 0)) >>> 0) / 4294967296;
}

/** The hour a front of a kind opens and shuts (the kind's hours, up to half an hour earlier or later to open, an hour to shut). */
export function shopHours(shop: number, seed: number): FrontHours {
  const h = SHOPS[shop]!.hours;
  if (h.close - h.open >= 24) return ALWAYS_OPEN;
  return { open: h.open + (Math.floor(frontRandom(seed, 1) * 3) - 1) * 0.5, close: h.close + (Math.floor(frontRandom(seed, 2) * 5) - 2) * 0.5 };
}

/** Whether a front of shop `shop` with seed `seed` is open at `hours` (0-24): lit inside, its OPEN sign on. */
export function shopOpenAt(shop: number, seed: number, hours: number): boolean {
  return openAt(shopHours(shop, seed), hours);
}

/** Hours of the night when a shut front may have its shutter or grille down. */
const SHUTTER_FROM = 20;
const SHUTTER_TO = 8;

/** Whether a shut front pulls its shutter (or grille, see shutterIsGrille) down over its glass at `hours`. */
export function shutterDown(shop: number, seed: number, hours: number): boolean {
  const t = ((hours % 24) + 24) % 24;
  if (t < SHUTTER_FROM && t >= SHUTTER_TO) return false;
  return !shopOpenAt(shop, seed, hours) && frontRandom(seed, 4) < SHOPS[shop]!.hours.shutter;
}

/** A front whose shutter is down shows an open lattice grille rather than a roller shutter. */
export function shutterIsGrille(seed: number): boolean {
  return frontRandom(seed, 8) < 0.3;
}

/** The fascia's colour turn (radians round the grey axis) of a front: a third keep the kind's colours. */
export function boardTurn(seed: number): number {
  const r = frontRandom(seed, 5);
  return r < 0.34 ? 0 : r < 0.56 ? 0.9 : r < 0.78 ? -0.9 : 2.4;
}

/** How worn a front is (0 new to 1 shabby): grime low on its bulkhead and piers and streaks down its fascia. */
export function frontWear(seed: number): number {
  return Math.max(0, (frontRandom(seed, 6) - 0.45) / 0.55);
}

/** The street number painted on a shop's transom (10-998). */
export function streetNumber(seed: number): number {
  return 10 + Math.floor(frontRandom(seed, 7) * 495) * 2;
}

/** Whether a shop front hangs a blade sign: about a third of the kinds that have one. */
export function hasBlade(f: Pick<ShopFrontage, 'shop' | 'seed'>): boolean {
  return SHOPS[f.shop]!.blade && frontRandom(f.seed, 9) < 0.38;
}

/** Height (m) of a shop's door step over the pavement, and of the doorway's floor behind it. */
export const STEP_TOP = 0.12;
/** Whether a shop's door has a step up to it: about half of them. */
export function hasStep(f: Pick<ShopFrontage, 'seed'>): boolean {
  return frontRandom(f.seed, 10) < 0.5;
}

// ---------------------------------------------------------------------------
// Lobbies: which lobby the High tier's shader draws behind a building's ground-floor glass.

/**
 * The seed a lobby's frontage quads carry: the lobby class (1) in its whole part and, in thousandths, which lobby the
 * shader draws (hundreds: office 0, hotel 1, hospital 2, police 3; the rest the building's own variation). Lobbies
 * light by the hour alone, so their night seed is free to carry it.
 */
export function lobbySeed(b: Building): number {
  const kind = b.special === 'hospital' ? 2 : b.special === 'police' ? 3 : b.style === 'hotel' ? 1 : 0;
  return 1 + (kind * 100 + (hashInts(b.id, 0x10bb, 7) % 100)) / 1000;
}

// ---------------------------------------------------------------------------
// Blade signs, awning frames and door steps: built into the city's batches by the building pass.

/** A blade sign's face stands this far (m) clear of the wall, on a bracket, its foot this high over the pavement. */
const BLADE_OFF = 0.18;
const BLADE_FOOT = 2.55;
const BRACKET: RGB = [0.08, 0.08, 0.09];
const FRAME: RGB = [0.12, 0.12, 0.13];
const STEP: RGB = [0.55, 0.54, 0.52];

/**
 * A shop front's dressing beyond its picture: a blade sign over the pavement (its faces on the storefront batch, its
 * bracket on the decor), a frame of rods under a sloped awning, and a step at the door. `ax`..`bz` is the frontage quad
 * at the foot of the wall, `y0`..`y1` its band, `gap` the distance from the wall to its lot edge.
 */
export function shopDressing(front: GeoBuilder, decor: GeoBuilder, f: ShopFrontage | undefined, ax: number, az: number, bx: number, bz: number, y0: number, y1: number, gap: number): void {
  if (!f) return;
  const len = Math.hypot(bx - ax, bz - az);
  const ux = (bx - ax) / len;
  const uz = (bz - az) / len;
  // Outward normal of the wall.
  const nx = -uz;
  const nz = ux;
  const band = (y1 - y0) / CELL_DESIGN.shop.h;
  const uv = bladeUv(f.shop);
  if (uv && hasBlade(f)) {
    // At the start of the quad, on the pier between it and its neighbour, clear of the awning's 0.22 m margin.
    const s = 0.08;
    const px = ax + ux * s;
    const pz = az + uz * s;
    const yb = y0 + BLADE_FOOT * Math.max(1, band);
    const yt = yb + BLADE_SIZE.h;
    const o0 = BLADE_OFF;
    const o1 = BLADE_OFF + BLADE_SIZE.w;
    const [u0, v0, u1, v1] = uv;
    const P = (o: number, y: number): [number, number, number] => [px + nx * o, y, pz + nz * o];
    // Two faces, each reading from its own side: one faces along the wall's direction, the other against it.
    const t = 0.02;
    const shift = (p: [number, number, number], k: number): [number, number, number] => [p[0] + ux * k, p[1], p[2] + uz * k];
    const a = P(o0, yb);
    const b = P(o1, yb);
    const c = P(o1, yt);
    const d = P(o0, yt);
    front.quad(...shift(b, -t), ...shift(a, -t), ...shift(d, -t), ...shift(c, -t), [u0, v0, u1, v0, u1, v1, u0, v1]);
    front.quad(...shift(a, t), ...shift(b, t), ...shift(c, t), ...shift(d, t), [u0, v0, u1, v0, u1, v1, u0, v1]);
    // The bracket: an arm from the wall over the sign, and a stay at its foot.
    rod(decor, P(0, yt + 0.05), P(o1 + 0.06, yt + 0.05), 0.05, BRACKET);
    rod(decor, P(0, yb + 0.12), P(BLADE_OFF, yb + 0.12), 0.04, BRACKET);
  }
  if (f.awning === 'slope' || f.awning === 'striped') {
    // The awning's frame: the two arms from the wall up to its front edge, and a rod along that edge under the valance.
    const depth = Math.min(1.5, Math.max(0.8, gap + 0.3));
    const top = y0 + (y1 - y0) * (1 - SHOP_AWNING_TOP / CELL_DESIGN.shop.h);
    const low = top - 0.45;
    const m = 0.22;
    const at = (s: number, o: number, y: number): [number, number, number] => [ax + ux * s + nx * o, y, az + uz * s + nz * o];
    for (const s of [m + 0.03, len - m - 0.03]) rod(decor, at(s, 0, top - 0.6), at(s, depth - 0.02, low - 0.02), 0.035, FRAME);
    rod(decor, at(m, depth - 0.02, low - 0.3), at(len - m, depth - 0.02, low - 0.3), 0.035, FRAME);
  }
  if (hasStep(f)) {
    const doorS = DOOR_U[f.shop]! * len;
    // A stone step 0.12 m high and 0.32 m deep before the door, a little wider than it.
    const w = (DOOR_OPENING[f.shop]!.x1 - DOOR_OPENING[f.shop]!.x0) * (len / CELL_DESIGN.shop.w) + 0.3;
    const px = ax + ux * doorS;
    const pz = az + uz * doorS;
    stepBlock(decor, px - (ux * w) / 2, pz - (uz * w) / 2, ux, uz, 0.32, y0 - 0.02, y0 + STEP_TOP, w, STEP);
  }
}

/** A thin rod from a to b as an upright strip `w` m tall (the decor is drawn double-sided): 2 triangles. */
function rod(g: GeoBuilder, a: readonly [number, number, number], b: readonly [number, number, number], w: number, color: RGB): void {
  const h = w / 2;
  g.quad(a[0], a[1] - h, a[2], b[0], b[1] - h, b[2], b[0], b[1] + h, b[2], a[0], a[1] + h, a[2], [0, 0, 1, 0, 1, 1, 0, 1], color);
}

/** A step out from the wall, `w` m along it from (px, pz), `d` m deep, from `ya` up to `yb`: its top, front and ends (8 triangles). */
function stepBlock(g: GeoBuilder, px: number, pz: number, ux: number, uz: number, d: number, ya: number, yb: number, w: number, color: RGB): void {
  const nx = -uz;
  const nz = ux;
  const P = (s: number, o: number, y: number): [number, number, number] => [px + ux * s + nx * o, y, pz + uz * s + nz * o];
  const uv = [0, 0, 1, 0, 1, 1, 0, 1];
  g.quad(...P(0, d, yb), ...P(w, d, yb), ...P(w, 0, yb), ...P(0, 0, yb), uv, color);
  g.quad(...P(0, d, ya), ...P(w, d, ya), ...P(w, d, yb), ...P(0, d, yb), uv, color);
  g.quad(...P(0, 0, ya), ...P(0, d, ya), ...P(0, d, yb), ...P(0, 0, yb), uv, color);
  g.quad(...P(w, d, ya), ...P(w, 0, ya), ...P(w, 0, yb), ...P(w, d, yb), uv, color);
}

// ---------------------------------------------------------------------------
// The storefront material.

/** sRGB packed colour to a linear GLSL vec3 literal. */
function glslColor(hex: number): string {
  const c = new THREE.Color(hex);
  return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
}
const f4 = (v: number) => v.toFixed(4);
const vec4s = (xs: ReadonlyArray<readonly [number, number, number, number]>) => xs.map((v) => `vec4(${v.map(f4).join(', ')})`).join(',\n  ');

/** A rectangle in metres on a shop cell as vec4(x0, y0, x1, y1) (y down from the top). */
const mrect = (r: { x: number; y: number; w: number; h: number } | undefined): [number, number, number, number] => (r ? [r.x, r.y, r.x + r.w, r.y + r.h] : [0, 0, 0, 0]);

/** Blade face slot (0-15) to shop; -1 for an empty slot. */
function bladeKinds(): number[] {
  const out = new Array<number>(16).fill(-1);
  let slot = 0;
  SHOPS.forEach((s, i) => {
    if (s.blade) out[slot++] = i;
  });
  return out;
}

/** The constant tables the storefront shader reads: hours, rectangles on the shop cells and the rooms' looks. */
function shaderTables(): string {
  const n = ROOM_LOOK.length;
  const rooms = ROOM_LOOK;
  const arr3 = (name: string, pick: (r: (typeof rooms)[number]) => number) => `const vec3 ${name}[${n}] = vec3[](\n  ${rooms.map((r) => glslColor(pick(r))).join(',\n  ')});`;
  const dig = digitUv();
  return `
const int S_SHOPS = ${SHOP_CELLS};
const int S_ROOMS = ${n};
const int S_BANK_CELL = ${CELLS.bank};
const int S_BANK_ROOM = ${BANK_ROOM};
const int S_BLADE0 = ${CELLS.blades};
const vec4 S_DIGITS = vec4(${f4(dig.u0)}, ${f4(dig.v0)}, ${f4(dig.v1)}, ${(dig.du).toFixed(6)});
const int S_BLADE_KIND[16] = int[](${bladeKinds().join(', ')});
const vec3 S_HOURS[S_SHOPS] = vec3[](\n  ${SHOPS.map((s) => `vec3(${f4(s.hours.open)}, ${f4(s.hours.close)}, ${f4(s.hours.shutter)})`).join(',\n  ')});
const vec4 S_WIN[S_SHOPS] = vec4[](\n  ${vec4s(SHOPS.map((_, i) => mrect(shopWindowRect(i))))});
const vec4 S_OPEN[S_SHOPS] = vec4[](\n  ${vec4s(SHOPS.map((_, i) => mrect(OPEN_SIGN[i])))});
const vec4 S_NUM[S_SHOPS] = vec4[](\n  ${vec4s(SHOPS.map((_, i) => mrect(shopNumberRect(i))))});
const vec4 S_BOARD = vec4(${mrect(SHOP_BOARD).map(f4).join(', ')});
const vec4 S_RA[${n}] = vec4[](\n  ${vec4s(rooms.map((r, i) => [r.pattern, r.floorKind, r.ceil, i < SHOP_CELLS ? 0.55 : 0] as const))});
const vec4 S_RB[${n}] = vec4[](\n  ${vec4s(rooms.map((r) => (r.counter ? ([r.counter.x0, r.counter.x1, r.counter.z0, r.counter.z1] as const) : ([0, 0, 0, 0] as const))))});
const vec2 S_RC[${n}] = vec2[](\n  ${rooms.map((r, i) => `vec2(${f4(r.counter?.h ?? 0)}, ${f4(i < SHOP_CELLS ? 0.8 : i === BANK_ROOM ? 0.0 : 0.05)})`).join(',\n  ')});
${arr3('S_WALL', (r) => r.wall)}
${arr3('S_FLA', (r) => r.floor[0])}
${arr3('S_FLB', (r) => r.floor[1])}
${arr3('S_P0', (r) => r.palette[0])}
${arr3('S_P1', (r) => r.palette[1])}
${arr3('S_P2', (r) => r.palette[2])}
${arr3('S_CTR', (r) => r.counter?.color ?? 0)}
${arr3('S_CTOP', (r) => r.counter?.top ?? 0)}
${arr3('S_BED', (r) => r.bed)}
${arr3('S_LIGHT', (r) => r.light)}
`;
}

/** GLSL shared by the storefront shader's vertex and fragment stages: the hash and the hours. */
const STORE_COMMON = /* glsl */ `${OPEN_AT_GLSL}${LOBBY_DIM_GLSL}
uint sHash(uint x) {
  x ^= x >> 16u;
  x *= 0x7feb352du;
  x ^= x >> 15u;
  x *= 0x846ca68bu;
  x ^= x >> 16u;
  return x;
}
float sRnd(float k, float salt) {
  return float(sHash(uint(k) * 747796405u + uint(salt) * 2891336453u)) / 4294967296.0;
}
`;

/**
 * Vertex block: the frontage's class, seed, the shop it shows (from the atlas cell of its uv, or a blade face's slot)
 * and whether it is open now, once per vertex: flat over each quad, so the fragment stage only reads them.
 */
const STORE_VERTEX = /* glsl */ `
{
  float cls = floor(aSeed);
  vSK = mod(floor(fract(aSeed) * 1000.0 + 0.5), 1000.0);
  vec2 px = vec2(vMapUv.x * ${ATLAS_SIZE.w.toFixed(1)}, (1.0 - vMapUv.y) * ${ATLAS_SIZE.h.toFixed(1)});
  float col = floor(px.x / ${ATLAS_SIZE.cellW.toFixed(1)});
  float row = floor(px.y / ${ATLAS_SIZE.cellH.toFixed(1)});
  int idx = int(row * ${ATLAS_SIZE.cols.toFixed(1)} + col);
  int kind = -1;
  if (idx < S_SHOPS) kind = idx;
  else if (idx == S_BLADE0 || idx == S_BLADE0 + 1) {
    vec2 lp = px - vec2(col * ${ATLAS_SIZE.cellW.toFixed(1)} + 4.0, row * ${ATLAS_SIZE.cellH.toFixed(1)} + 4.0);
    int slot = (idx - S_BLADE0) * 8 + int(clamp(floor(lp.x / 62.0), 0.0, 3.0)) + 4 * int(clamp(floor(lp.y / 164.0), 0.0, 1.0));
    kind = S_BLADE_KIND[slot];
  }
  vSKind = float(kind);
  vSOpen = 1.0;
  vSShut = 0.0;
  float hour = mod(uHour, 24.0);
  if (cls < 0.5 && kind >= 0) {
    vec3 hr = S_HOURS[kind];
    if (hr.y - hr.x < 24.0) vSOpen = openAt(hr.xy + (floor(vec2(sRnd(vSK, 1.0) * 3.0, sRnd(vSK, 2.0) * 5.0)) - vec2(1.0, 2.0)) * 0.5, hour);
    // The shutter (or a grille, 1.5) down over a shut front's glass at night.
    if (vSOpen < 0.5 && (hour >= ${SHUTTER_FROM.toFixed(1)} || hour < ${SHUTTER_TO.toFixed(1)}) && sRnd(vSK, 4.0) < hr.z) vSShut = sRnd(vSK, 8.0) < 0.3 ? 1.5 : 1.0;
  }
  // A lobby's room is lit all day, and dimmer once the evening is over, as its class is.
  if (cls > 0.5 && cls < 1.5 && (hour < 7.0 || hour >= 19.0)) vSOpen = lobbyDim(uOccupancy);
  // The bank keeps banking hours.
  if (idx == S_BANK_CELL) vSOpen = openAt(vec2(${BANK_HOURS.open.toFixed(1)}, ${BANK_HOURS.close.toFixed(1)}), hour);
}`;

/** Fragment block run where three samples the colour map: the room behind a storefront's glass. */
const STORE_MAIN = /* glsl */ `
vec4 sTex = texture2D(map, vMapUv);
vec2 sDux = dFdx(vMapUv);
vec2 sDuy = dFdy(vMapUv);
vec4 sInt = texture2D(uIntMap, vMapUv);
vec3 sAlb = sTex.rgb;
vec2 sEmUv = vMapUv;
float sGlass = step(0.5, sInt.a);
float sRoomLight = 1.0;
float sNearK = 0.0;
// The painted room behind the glass (Medium's, Low's, and High's far view), lit by day as well (STORE_AFTER).
vec3 sRoom = sInt.rgb;
// The High tier's room: its light, added by day and night; how much of the pixel it is.
vec3 sHiEm = vec3(0.0);
float sHiK = 0.0;
// High tier dressing: the OPEN sign's rectangle (1 inside), a shutter's cover (0 to 1), a fascia's colour turn.
float sOpenIn = 0.0;
float sCover = 0.0;
float sBoardIn = 0.0;
float sTurn = 0.0;
float sCol = floor(vMapUv.x * ${ATLAS_SIZE.cols.toFixed(1)});
float sRow = floor((1.0 - vMapUv.y) * ${(ATLAS_SIZE.h / ATLAS_SIZE.cellH).toFixed(5)});
int idx = int(sRow * ${ATLAS_SIZE.cols.toFixed(1)} + sCol);
// Metres on a shop cell from its top left (as drawn), and metres per uv.
vec2 sCellM = vec2(${CELL_DESIGN.shop.w.toFixed(2)}, ${CELL_DESIGN.shop.h.toFixed(2)}) / vec2(${(ATLAS_SIZE.cellW - 8).toFixed(1)} / ${ATLAS_SIZE.w.toFixed(1)}, ${(ATLAS_SIZE.cellH - 8).toFixed(1)} / ${ATLAS_SIZE.h.toFixed(1)});
vec2 sLm = vec2(vMapUv.x - (sCol * ${ATLAS_SIZE.cellW.toFixed(1)} + 4.0) / ${ATLAS_SIZE.w.toFixed(1)}, (1.0 - vMapUv.y) - (sRow * ${ATLAS_SIZE.cellH.toFixed(1)} + 4.0) / ${ATLAS_SIZE.h.toFixed(1)}) * sCellM;
bool sShopCell = uSDetail > 0.5 && idx < S_SHOPS && vSeed < 1.0;
if (sShopCell) {
  vec4 ob = S_OPEN[idx];
  sOpenIn = ob.z > ob.x && sLm.x > ob.x && sLm.x < ob.z && sLm.y > ob.y && sLm.y < ob.w ? 1.0 : 0.0;
  sBoardIn = sLm.x > S_BOARD.x && sLm.x < S_BOARD.z && sLm.y > S_BOARD.y && sLm.y < S_BOARD.w ? 1.0 : 0.0;
  if (vSShut > 0.5) {
    vec4 wr = S_WIN[idx];
    // Over the display window only: the door stands back in its recess, whose sides, soffit and floor show the door's
    // part of the cell and would carry the shutter too.
    float inSh = sLm.x > wr.x - 0.06 && sLm.x < wr.z + 0.06 && sLm.y > wr.y - 0.04 && sLm.y < wr.w + 0.04 ? 1.0 : 0.0;
    if (inSh > 0.5) {
      float fp = max(length(sDuy * sCellM), 1e-4);
      if (vSShut > 1.25) {
        // A lattice grille: diagonal bars 0.03 m wide every 0.22 m, the room dim between them.
        vec2 q = sLm / 0.22;
        float a = abs(fract(q.x + q.y) - 0.5) * 0.22;
        float b = abs(fract(q.x - q.y) - 0.5) * 0.22;
        sCover = clamp(0.5 + (0.022 - min(a, b)) / fp, 0.0, 1.0);
        sAlb = mix(sAlb, vec3(0.16, 0.16, 0.17), sCover);
      } else {
        // A roller shutter: ribs 0.075 m apart in galvanised or painted steel, a bottom rail.
        float rib = fract(sLm.y / 0.075);
        float sh = 0.72 + 0.28 * smoothstep(0.0, 0.5, rib) * (1.0 - smoothstep(0.55, 1.0, rib));
        vec3 steel = sRnd(vSK, 11.0) < 0.6 ? vec3(0.42, 0.44, 0.46) : mix(vec3(0.18, 0.28, 0.22), vec3(0.32, 0.16, 0.14), step(0.5, sRnd(vSK, 12.0)));
        sAlb = steel * sh;
        sCover = 1.0;
        sGlass = 0.0;
      }
    }
  }
  sTurn = sBoardIn * (sRnd(vSK, 5.0) < 0.34 ? 0.0 : sRnd(vSK, 5.0) < 0.56 ? 0.9 : sRnd(vSK, 5.0) < 0.78 ? -0.9 : 2.4);
  if (abs(sTurn) > 0.01) {
    // The fascia's colours turned round the grey axis: the same sign in another branch's colours.
    vec3 k = vec3(0.57735);
    sAlb = max(sAlb * cos(sTurn) + cross(k, sAlb) * sin(sTurn) + k * dot(k, sAlb) * (1.0 - cos(sTurn)), 0.0);
  }
  // The street number in gold on the transom.
  vec4 nr = S_NUM[idx];
  if (sLm.x > nr.x && sLm.x < nr.z && sLm.y > nr.y && sLm.y < nr.w) {
    float num = 10.0 + floor(sRnd(vSK, 7.0) * 495.0) * 2.0;
    float nd = num >= 100.0 ? 3.0 : 2.0;
    float gw = 0.12;
    float gh = 0.22;
    vec2 c = vec2((nr.x + nr.z) * 0.5, (nr.y + nr.w) * 0.5);
    vec2 g = vec2((sLm.x - (c.x - nd * gw * 0.5)) / gw, (sLm.y - (c.y - gh * 0.5)) / gh);
    if (g.x >= 0.0 && g.x < nd && g.y >= 0.0 && g.y < 1.0) {
      float place = nd - 1.0 - floor(g.x);
      float digit = mod(floor(num / pow(10.0, place)), 10.0);
      vec2 guv = vec2(S_DIGITS.x + (digit + fract(g.x)) * S_DIGITS.w, mix(S_DIGITS.z, S_DIGITS.y, g.y));
      vec2 gs = vec2(S_DIGITS.w / (gw / sCellM.x), (S_DIGITS.z - S_DIGITS.y) / (gh / sCellM.y));
      float ink = textureGrad(map, guv, sDux * gs, sDuy * gs).r;
      sAlb = mix(sAlb, vec3(0.78, 0.6, 0.25), ink);
    }
  }
}
{
  vec3 N = normalize(vSNormal);
  vec3 Uw = vec3(N.z, 0.0, -N.x);
  float sgn = dot(dFdx(vSWorld), Uw) * sDux.x + dot(dFdy(vSWorld), Uw) * sDuy.x;
  sgn = sgn < 0.0 ? -1.0 : 1.0;
  // World metres along the wall per unit of the cell's u (a quad is drawn wider or narrower than its cell's design).
  float mPerU = length(vec2(dot(dFdx(vSWorld), Uw), dot(dFdy(vSWorld), Uw))) / max(length(vec2(sDux.x, sDuy.x)), 1e-9);
  float dist = length(vSWorld - cameraPosition);
  float nearK = (1.0 - smoothstep(55.0, 85.0, dist)) * uParallax * sGlass * (1.0 - step(0.99, sCover));
  if (nearK > 0.001 && idx >= 0 && idx < ${ATLAS_CELLS}) {
    vec4 R = uSRect[idx];
    vec4 room = uSRoom[idx];
    if (room.x > 0.0) {
      // Room coordinates in metres: x along the window, y up from its sill, z into the room.
      vec2 scale = room.yz;
      vec2 p = (vMapUv - R.xy) * scale;
      vec2 size = (R.zw - R.xy) * scale;
      vec3 V = normalize(vSWorld - cameraPosition);
      vec3 Vt = vec3(dot(V, Uw) * sgn, V.y, max(-dot(V, N), 0.05));
      float D = room.x;
      // Which room look the High tier draws: the shop's, the bank's hall, or a lobby by the building's seed.
      int rl = -1;
      if (uSDetail > 0.5) {
        if (idx < S_SHOPS) rl = idx;
        else if (idx == S_BANK_CELL) rl = S_BANK_ROOM;
        else if (vSeed >= 1.0 && vSeed < 2.0 && idx < S_BLADE0) {
          float lk = floor(vSK / 100.0);
          rl = lk > 0.5 ? S_BANK_ROOM + 4 + int(min(lk, 3.0)) : S_BANK_ROOM + 1 + int(mod(vSK, 4.0));
        }
      }
      if (rl >= 0) {
        ${'#'}include <gta7_store_room>
      } else {
        float tb = D / Vt.z;
        float tx = abs(Vt.x) > 1e-5 ? ((Vt.x > 0.0 ? size.x : 0.0) - p.x) / Vt.x : 1e6;
        float ty = abs(Vt.y) > 1e-5 ? ((Vt.y > 0.0 ? size.y : 0.0) - p.y) / Vt.y : 1e6;
        tx = max(tx, 0.0);
        ty = max(ty, 0.0);
        float t = min(tb, min(tx, ty));
        vec3 hit = vec3(p + Vt.xy * t, Vt.z * t);
        vec2 hp = clamp(hit.xy, vec2(0.02), size - 0.02);
        vec2 backUv = R.xy + hp / scale;
        vec3 c;
        float depthK = hit.z / D;
        // Room surfaces other than the back wall glow with the light at the top of the window.
        // Samples for the walls, floor and ceiling keep clear of the window's frame and mullions.
        vec2 inner = clamp(hp, vec2(0.35), size - 0.35);
        vec2 lightUv = R.xy + vec2(inner.x, size.y - 0.35) / scale;
        vec2 emUv = lightUv;
        float emK = 1.0;
        if (t >= tb) {
          c = textureGrad(uIntMap, backUv, sDux, sDuy).rgb;
          emUv = backUv;
        } else if (tx < ty) {
          // Side wall: the back wall's edge colour, darker towards the glass.
          vec2 edgeUv = R.xy + vec2(Vt.x > 0.0 ? size.x - 0.35 : 0.35, inner.y) / scale;
          c = textureGrad(uIntMap, edgeUv, sDux, sDuy).rgb * mix(0.62, 0.85, depthK);
          emK = 0.8;
        } else if (Vt.y < 0.0) {
          // Floor: the room's lower colour, in tiles.
          vec2 fUv = R.xy + vec2(inner.x, 0.35) / scale;
          float tile = mod(floor(hit.x / 0.6) + floor(hit.z / 0.6), 2.0);
          c = textureGrad(uIntMap, fUv, sDux, sDuy).rgb * (0.45 + 0.08 * tile);
          emK = 0.6;
        } else {
          // Ceiling with downlights.
          vec2 cUv = R.xy + vec2(inner.x, size.y - 0.35) / scale;
          vec2 cell = fract(vec2(hit.x, hit.z) / 1.6) - 0.5;
          float spot = 1.0 - smoothstep(0.06, 0.16, length(cell));
          c = textureGrad(uIntMap, cUv, sDux, sDuy).rgb * 0.8 + spot * 0.6;
          emK = 1.0 + spot * 1.5;
        }
        // A little dimmer deep inside and towards the room's edges.
        c *= mix(1.0, 0.78, depthK);
        sAlb = mix(sAlb, c, nearK);
        sRoom = mix(sRoom, c, nearK);
        sEmUv = mix(vMapUv, emUv, nearK);
        sRoomLight = mix(1.0, emK, nearK);
        sNearK = nearK;
      }
    }
  }
}
if (sCover > 0.0 && sCover < 0.99) {
  // The grille's bars over whatever is behind them.
  sAlb = mix(sAlb, vec3(0.16, 0.16, 0.17), sCover);
  sHiEm *= 1.0 - sCover;
}
if (uSDetail > 0.5 && vSeed < 1.0 && sGlass < 0.5) {
  // Wear on the front: grime low on the bulkhead and piers, blotches and streaks over the rest.
  float wear = max(0.0, (sRnd(vSK, 6.0) - 0.45) / 0.55);
  if (wear > 0.0) {
    float along = dot(vSWorld.xz, vec2(-vSNormal.z, vSNormal.x));
    vec2 q = vec2(along, vSWorld.y) / vec2(0.35, 0.5);
    vec2 i0 = floor(q);
    vec2 fq = fract(q);
    fq = fq * fq * (3.0 - 2.0 * fq);
    float n00 = sRnd(mod(i0.x * 7.0 + i0.y * 131.0 + 4096.0, 65536.0), 13.0);
    float n10 = sRnd(mod(i0.x * 7.0 + 7.0 + i0.y * 131.0 + 4096.0, 65536.0), 13.0);
    float n01 = sRnd(mod(i0.x * 7.0 + i0.y * 131.0 + 131.0 + 4096.0, 65536.0), 13.0);
    float n11 = sRnd(mod(i0.x * 7.0 + 7.0 + i0.y * 131.0 + 131.0 + 4096.0, 65536.0), 13.0);
    float blot = mix(mix(n00, n10, fq.x), mix(n01, n11, fq.x), fq.y);
    float streak = sRnd(mod(floor(along / 0.07) + 4096.0, 65536.0), 14.0);
    float low = 1.0 - smoothstep(0.0, 0.9, sLm.y > 0.0 && idx < S_SHOPS ? ${CELL_DESIGN.shop.h.toFixed(2)} - sLm.y : 9.0);
    float grime = wear * (0.22 * blot + 0.12 * step(0.8, streak) + 0.3 * low);
    sAlb *= 1.0 - clamp(grime, 0.0, 0.5);
  }
}
if (uSDetail > 0.5 && vSNormal.y > 0.7 && vSeed < 1.0) {
  // A coir mat on a shop doorway's floor: ribs 2.5 cm apart.
  float rib = fract(dot(vSWorld.xz, vec2(0.7071)) / 0.025);
  sAlb *= 0.82 + 0.18 * smoothstep(0.2, 0.5, rib) * (1.0 - smoothstep(0.5, 0.8, rib));
}
diffuseColor.rgb *= sAlb;
`;

/**
 * The High tier's room behind a glass (included where the fragment block marks it): a box from the window's sill
 * down to the shop floor and up past its head, with a display bed under the glass, a counter or case, the things in
 * the window on a plane just behind it (the interior atlas at DISPLAY_ALPHA), a back wall in its RoomPattern, a floor,
 * a lit ceiling and side walls. Every edge is drawn analytically, so it stays crisp however near the camera is; it
 * is lit by its own light (sHiEm) by day and night, and its albedo is kept low so the sun on the street wall does not
 * light it.
 */
const STORE_ROOM = /* glsl */ `
{
  float drop = S_RC[rl].y;
  float ceilY = size.y + 0.3;
  float ext = 0.4;
  float bedD = S_RA[rl].w;
  int pat = int(S_RA[rl].x + 0.5);
  vec3 wallC = S_WALL[rl];
  float surfK = rl > S_BANK_ROOM ? 0.28 : 0.4;
  vec3 ro = vec3(p, 0.0);
  vec3 vs = vec3(abs(Vt.x) < 1e-4 ? 1e-4 : Vt.x, abs(Vt.y) < 1e-4 ? -1e-4 : Vt.y, Vt.z);
  vec3 inv = 1.0 / vs;
  float tB = D * inv.z;
  float tS = max(((vs.x > 0.0 ? size.x + ext : -ext) - p.x) * inv.x, 0.0);
  float tC = vs.y > 0.0 ? max((ceilY - p.y) * inv.y, 0.0) : 1e6;
  float tF = 1e6;
  float bed = 0.0;
  if (vs.y < 0.0) {
    float t0 = max(-p.y * inv.y, 0.0);
    if (t0 * vs.z < bedD) {
      tF = t0;
      bed = 1.0;
    } else tF = max((-drop - p.y) * inv.y, 0.0);
  }
  float t = min(min(tB, tS), min(tC, tF));
  int surf = t == tB ? 0 : t == tS ? 1 : t == tC ? 2 : 3;
  // The counter or case: a box standing on the floor.
  vec4 cb = S_RB[rl];
  float ch = S_RC[rl].x;
  vec3 ctrC = S_CTR[rl];
  vec3 ctrT = S_CTOP[rl];
  float ctrTop = 0.0;
  // A lobby's quads each show one feature of the building's look or of every lobby, by the quad's place along the wall:
  // the look's own (its desk before it) on about half, else a lift lobby, art, a directory board or a bookcase, with a
  // sofa, a bench or a planter in front.
  int lk = rl - S_BANK_ROOM;
  int feat = lk;
  if (lk > 0) {
    float along = dot(vSWorld.xz, Uw.xz);
    float qk = floor((along - sgn * (vMapUv.x - R.x) * mPerU) / 3.0 + 0.5);
    float qs = mod(qk * 17.0 + vSK * 3.0 + 40000.0, 65536.0);
    float qh = sRnd(qs, 41.0);
    float qh2 = sRnd(qs, 42.0);
    // The building's own shade of its look's walls.
    wallC *= mix(vec3(1.0), vec3(sRnd(vSK, 50.0), sRnd(vSK, 51.0), sRnd(vSK, 52.0)) * 0.5 + 0.75, 0.6);
    if (qh >= 0.35) {
      int common_ = int(qh2 * 4.0);
      feat = common_ <= 1 ? 13 : common_ == 2 ? (qh2 < 0.62 ? 2 : 3) : 12;
      float fx = 0.12 + 0.45 * sRnd(qs, 43.0);
      float fz = 1.0 + 1.4 * sRnd(qs, 44.0);
      float kind = sRnd(qs, 45.0);
      cb = vec4(fx, fx + (kind < 0.66 ? 0.3 : 0.12), fz, fz + (kind < 0.33 ? 0.85 : 0.5));
      ch = kind < 0.33 ? 0.42 : kind < 0.66 ? 0.45 : 0.95;
      ctrC = kind < 0.33 ? S_P0[rl] * 0.8 : kind < 0.66 ? vec3(0.2) : vec3(0.08, 0.22, 0.07);
      ctrT = kind < 0.33 ? S_P0[rl] : kind < 0.66 ? vec3(0.45, 0.32, 0.2) : vec3(0.1, 0.3, 0.08);
    }
  }
  if (cb.w > cb.z) {
    vec3 bmin = vec3(cb.x * size.x, -drop, cb.z);
    vec3 bmax = vec3(cb.y * size.x, -drop + ch, cb.w);
    vec3 ta = (bmin - ro) * inv;
    vec3 tb2 = (bmax - ro) * inv;
    vec3 tmin = min(ta, tb2);
    vec3 tmax = max(ta, tb2);
    float tn = max(max(tmin.x, tmin.y), tmin.z);
    float tf = min(min(tmax.x, tmax.y), tmax.z);
    if (tn <= tf && tn > 0.0 && tn < t) {
      t = tn;
      surf = 4;
      ctrTop = tn == tmin.y ? 1.0 : 0.0;
    }
  }
  vec3 hit = ro + vs * t;
  float dist0 = max(dist, 0.5);
  // Metres per pixel at the hit, for the edges' anti-aliasing.
  float fp = max(max(length(sDux * scale), length(sDuy * scale)), 1e-4) * (dist0 + t) / dist0;
  vec3 c = wallC;
  float lit = 1.0;
  float lamp = 0.0;
  vec2 q = vec2(hit.x, hit.y + drop);
  if (surf == 0 || surf == 1) {
    vec2 w = surf == 0 ? q : vec2(hit.z, q.y);
    float W = surf == 0 ? size.x : D;
    float H = ceilY + drop;
    // A dado: the lowest 0.9 m of wall a shade darker.
    c = wallC * (w.y < 0.9 ? 0.82 : 1.0);
    vec3 p0 = S_P0[rl];
    vec3 p1 = S_P1[rl];
    vec3 p2 = S_P2[rl];
    if (pat <= 1) {
      // Shelving: boards every 0.42 m from 0.3 m to 2.2 m, goods on each; bottles narrow to a neck (pattern 1).
      float sy = (w.y - 0.3) / 0.42;
      float row = floor(sy);
      float fy = fract(sy) * 0.42;
      if (row >= 0.0 && row < 5.0 && w.x > 0.1 && w.x < W - 0.1) {
        c = wallC * 0.45;
        float iw = pat == 1 ? 0.11 : 0.17;
        float cx = floor(w.x / iw);
        float fx = fract(w.x / iw) * iw;
        float r1 = sRnd(mod(cx * 13.0 + row * 7.0 + float(rl) * 101.0 + 4096.0, 65536.0), 21.0);
        float r2 = sRnd(mod(cx * 13.0 + row * 7.0 + float(rl) * 101.0 + 4096.0, 65536.0), 22.0);
        float ih = mix(0.2, 0.34, r1);
        float half_ = pat == 1 && fy - 0.03 > ih * 0.65 ? iw * 0.14 : iw * 0.4;
        float inItem = clamp(0.5 + (min(half_ - abs(fx - iw * 0.5), ih - (fy - 0.03)) ) / fp, 0.0, 1.0) * step(0.03, fy);
        vec3 ic = r2 < 0.34 ? p0 : r2 < 0.67 ? p1 : p2;
        ic *= 0.75 + 0.4 * r1;
        // A label band across each.
        ic = mix(ic, vec3(0.9), step(abs(fy - 0.03 - ih * 0.4), 0.025) * 0.6);
        c = mix(c, ic * (0.85 + 0.3 * (1.0 - abs(fx / iw - 0.5) * 2.0)), inItem);
        float board = clamp(0.5 + (0.03 - fy) / fp, 0.0, 1.0);
        c = mix(c, vec3(0.55, 0.5, 0.44), board);
      }
    } else if (pat == 2) {
      // Front-loading machines, two stacked rows 0.68 m wide, white bodies round dark portholes with chrome rings.
      float cx = floor(w.x / 0.68);
      float fx = fract(w.x / 0.68) * 0.68 - 0.34;
      float row = w.y < 0.82 ? 0.0 : w.y < 1.66 ? 1.0 : 2.0;
      if (row < 2.0 && w.x > 0.05 && w.x < W - 0.05) {
        float fy = w.y - row * 0.84 - 0.42;
        float body = clamp(0.5 + min(0.31 - abs(fx), 0.39 - abs(fy)) / fp, 0.0, 1.0);
        vec2 d = vec2(fx, fy + 0.04);
        float r = length(d);
        c = mix(c, p0 * (fy > 0.28 ? 0.85 : 1.0), body);
        c = mix(c, vec3(0.75, 0.77, 0.8), clamp(0.5 + (0.2 - r) / fp, 0.0, 1.0));
        c = mix(c, p2 * 0.55 + vec3(0.05), clamp(0.5 + (0.155 - r) / fp, 0.0, 1.0));
        c = mix(c, vec3(0.9), clamp(0.5 + (0.03 - length(d - vec2(-0.06, 0.07))) / fp, 0.0, 1.0) * 0.6);
      }
    } else if (pat == 3) {
      // A pegboard of guitars over a shelf of televisions.
      c = wallC * (0.8 + 0.1 * step(0.5, fract(w.x / 0.05)) * step(0.5, fract(w.y / 0.05)));
      float cx = floor(w.x / 0.55);
      float fx = fract(w.x / 0.55) * 0.55 - 0.275;
      float r1 = sRnd(mod(cx + float(rl) * 31.0 + 4096.0, 65536.0), 23.0);
      vec3 gc = r1 < 0.34 ? p0 : r1 < 0.67 ? p1 : p2;
      float neck = clamp(0.5 + min(0.022 - abs(fx), 0.45 - abs(w.y - 1.95)) / fp, 0.0, 1.0);
      float body = max(clamp(0.5 + (0.16 - length(vec2(fx, w.y - 1.5))) / fp, 0.0, 1.0), clamp(0.5 + (0.12 - length(vec2(fx, w.y - 1.7))) / fp, 0.0, 1.0));
      c = mix(c, vec3(0.25, 0.17, 0.1), neck);
      c = mix(c, gc, body);
      c = mix(c, vec3(0.05), clamp(0.5 + (0.04 - length(vec2(fx, w.y - 1.62))) / fp, 0.0, 1.0));
      float tx = fract(w.x / 0.8) * 0.8 - 0.4;
      float tv = clamp(0.5 + min(0.33 - abs(tx), 0.22 - abs(w.y - 0.75)) / fp, 0.0, 1.0);
      float scr = clamp(0.5 + min(0.29 - abs(tx), 0.18 - abs(w.y - 0.75)) / fp, 0.0, 1.0);
      c = mix(c, vec3(0.04), tv);
      c = mix(c, vec3(0.08, 0.12, 0.16), scr);
      lamp += scr * 0.25 * step(0.5, sRnd(mod(floor(w.x / 0.8) + 4096.0, 65536.0), 24.0));
      c = mix(c, vec3(0.3, 0.24, 0.18), clamp(0.5 + (0.03 - abs(w.y - 0.5)) / fp, 0.0, 1.0));
    } else if (pat == 4) {
      // Frames on the wall: flash sheets, sleeves or certificates in a grid, each with its own motif.
      vec2 cs = vec2(0.5, 0.62);
      vec2 cid = floor((w - vec2(0.0, 0.85)) / cs);
      vec2 f = fract((w - vec2(0.0, 0.85)) / cs) * cs - cs * 0.5;
      if (cid.y >= 0.0 && cid.y < 2.0 && w.x > 0.1 && w.x < W - 0.1) {
        float r1 = sRnd(mod(cid.x * 5.0 + cid.y * 17.0 + float(rl) * 7.0 + 4096.0, 65536.0), 25.0);
        float fr = clamp(0.5 + min(0.2 - abs(f.x), 0.26 - abs(f.y)) / fp, 0.0, 1.0);
        float paper = clamp(0.5 + min(0.17 - abs(f.x), 0.23 - abs(f.y)) / fp, 0.0, 1.0);
        vec3 mc = r1 < 0.34 ? p0 : r1 < 0.67 ? p1 : p2;
        c = mix(c, vec3(0.08), fr);
        c = mix(c, vec3(0.93, 0.9, 0.84), paper);
        c = mix(c, mc, clamp(0.5 + (0.09 + 0.04 * r1 - length(f + vec2(0.0, 0.03))) / fp, 0.0, 1.0));
      }
    } else if (pat == 5) {
      // Surfboards on end, side by side.
      float cx = floor(w.x / 0.34);
      float fx = fract(w.x / 0.34) * 0.34 - 0.17;
      float r1 = sRnd(mod(cx + 4096.0, 65536.0), 26.0);
      vec3 bc = r1 < 0.34 ? p0 : r1 < 0.67 ? p1 : p2;
      float e = length(vec2(fx / 0.13, (w.y - 1.25) / 1.0));
      float board = clamp(0.5 + (1.0 - e) * 0.13 / fp, 0.0, 1.0);
      c = mix(c, bc, board);
      c = mix(c, vec3(0.95), board * clamp(0.5 + (0.008 - abs(fx)) / fp, 0.0, 1.0));
    } else if (pat == 6) {
      // Arcade cabinets: dark bodies, lit screens and marquees.
      float cx = floor(w.x / 0.8);
      float fx = fract(w.x / 0.8) * 0.8 - 0.4;
      float r1 = sRnd(mod(cx + 4096.0, 65536.0), 27.0);
      vec3 sc = r1 < 0.34 ? p0 : r1 < 0.67 ? p1 : p2;
      float cab = clamp(0.5 + min(0.33 - abs(fx), 0.9 - abs(w.y - 0.9)) / fp, 0.0, 1.0);
      float screen = clamp(0.5 + min(0.24 - abs(fx), 0.18 - abs(w.y - 1.3)) / fp, 0.0, 1.0);
      float marquee = clamp(0.5 + min(0.3 - abs(fx), 0.08 - abs(w.y - 1.72)) / fp, 0.0, 1.0);
      c = mix(c, vec3(0.03), cab);
      c = mix(c, sc, screen + marquee);
      lamp += (screen + marquee) * 1.2;
    } else if (pat == 7) {
      // A slatwall of long guns over a case.
      c = wallC * (0.85 + 0.15 * step(0.85, fract(w.y / 0.1)));
      float row = floor((w.y - 1.0) / 0.26);
      float fy = fract((w.y - 1.0) / 0.26) * 0.26 - 0.13;
      if (row >= 0.0 && row < 5.0 && w.x > 0.2 && w.x < W - 0.2) {
        float span = 1.1;
        float cx = floor(w.x / span);
        float fx = fract(w.x / span) * span;
        float barrel = clamp(0.5 + min(0.018 - abs(fy), min(fx - 0.15, span - 0.1 - fx)) / fp, 0.0, 1.0);
        float stock = clamp(0.5 + min(0.05 - abs(fy + 0.02), min(fx - 0.12, 0.45 - fx)) / fp, 0.0, 1.0);
        c = mix(c, vec3(0.06), barrel);
        c = mix(c, sRnd(mod(cx + row * 9.0 + 4096.0, 65536.0), 28.0) < 0.5 ? p1 : vec3(0.08), stock);
      }
    } else if (pat == 8) {
      // A back bar: a mirror with bottles on glass shelves before it, lit from beneath.
      float mirror = clamp(0.5 + min(w.y - 1.1, 2.4 - w.y) / fp, 0.0, 1.0);
      c = mix(c, vec3(0.38, 0.4, 0.4), mirror);
      for (int s = 0; s < 2; s++) {
        float base = 1.25 + float(s) * 0.5;
        float fy = w.y - base;
        float cx = floor(w.x / 0.1);
        float fx = fract(w.x / 0.1) * 0.1 - 0.05;
        float r1 = sRnd(mod(cx * 3.0 + float(s) * 77.0 + 4096.0, 65536.0), 29.0);
        float hgt = mix(0.22, 0.32, r1);
        float wdt = fy > hgt * 0.62 ? 0.011 : 0.035;
        float b = clamp(0.5 + min(wdt - abs(fx), min(fy, hgt - fy)) / fp, 0.0, 1.0) * step(0.3, r1 + 0.4);
        vec3 bc = (r1 < 0.34 ? p0 : r1 < 0.67 ? p1 : p2) * 1.2;
        c = mix(c, bc, b);
        c = mix(c, vec3(0.85), clamp(0.5 + (0.01 - abs(fy + 0.01)) / fp, 0.0, 1.0));
        lamp += clamp(0.5 + (0.03 - abs(fy + 0.03)) / fp, 0.0, 1.0) * 0.8;
      }
    } else if (pat == 9) {
      // Menu boards over a tiled wall: dark panels lettered in lines, the price column to the right.
      c = wallC * (0.88 + 0.12 * step(0.06, fract(w.x / 0.15)) * step(0.06, fract(w.y / 0.15)));
      float panel = floor(w.x / 1.2);
      float fx = fract(w.x / 1.2) * 1.2 - 0.6;
      float inP = clamp(0.5 + min(0.55 - abs(fx), 0.38 - abs(w.y - 2.05)) / fp, 0.0, 1.0);
      float line = step(0.5, fract((w.y - 1.7) / 0.08)) * step(abs(fx + 0.05), 0.42) * step(abs(w.y - 2.02), 0.28);
      float price = step(0.5, fract((w.y - 1.7) / 0.08)) * step(abs(fx - 0.47), 0.05) * step(abs(w.y - 2.02), 0.28);
      vec3 pc = sRnd(mod(panel + 4096.0, 65536.0), 30.0) < 0.5 ? vec3(0.05) : p1 * 0.4;
      c = mix(c, pc, inP);
      c = mix(c, vec3(0.92, 0.88, 0.78), inP * line * 0.85);
      c = mix(c, p2, inP * price);
      lamp += inP * 0.35;
    } else {
      // A lobby or banking hall: stone panels, and a feature by the look.
      c = wallC * (0.9 + 0.1 * step(0.02, fract(w.x / 1.2)) * step(0.02, fract(w.y / 0.8)));
      float mid = W * 0.5;
      if (feat == 13) {
        // The painted lobby (seating, shelves, art, a counter) on the back wall, in the building's shade.
        vec2 bp = clamp(vec2(w.x, w.y - drop), vec2(0.05), size - 0.05);
        c = textureGrad(uIntMap, R.xy + bp / scale, sDux, sDuy).rgb * (wallC / max(S_WALL[rl], vec3(0.05)));
      } else if (feat == 12) {
        // A bookcase across the middle of the wall.
        float bc = clamp(0.5 + min(1.4 - abs(w.x - mid), 2.3 - w.y) / fp, 0.0, 1.0);
        float fy = fract(w.y / 0.42);
        float r1 = sRnd(mod(floor(w.x / 0.07) + floor(w.y / 0.42) * 61.0 + 4096.0, 65536.0), 46.0);
        vec3 bk = (r1 < 0.34 ? S_P0[rl] : r1 < 0.67 ? S_P1[rl] : vec3(0.75, 0.7, 0.6)) * (0.7 + 0.3 * r1);
        // Books up to 55-85% of each shelf's height, a dark line between spines, the dark back above them, the board.
        vec3 bcol = fy < 0.1 + 0.5 + 0.25 * r1 ? mix(bk, vec3(0.03), step(0.84, fract(w.x / 0.07))) : vec3(0.12, 0.08, 0.05);
        bcol = mix(bcol, vec3(0.35, 0.24, 0.15), step(fy, 0.08));
        c = mix(c, bcol, bc);
      } else if (lk == 0) {
        // Teller windows: arched brass grilles over the counter.
        float fx = fract(w.x / 1.4) * 1.4 - 0.7;
        float arch = clamp(0.5 + min(0.45 - abs(fx), 2.6 - w.y - max(0.0, length(vec2(fx, max(w.y - 2.15, 0.0))) - 0.45)) / fp, 0.0, 1.0) * step(1.15, w.y);
        c = mix(c, p1 * (0.6 + 0.4 * step(0.5, fract(w.x / 0.08))), arch);
      } else if (feat == 1 || feat == 5) {
        // A reception desk before a wall with the building's name plate; the hotel's bell desk has key boxes behind.
        float plate = clamp(0.5 + min(0.9 - abs(w.x - mid), 0.18 - abs(w.y - 2.1)) / fp, 0.0, 1.0);
        c = mix(c, p1, plate);
        if (feat == 5) {
          vec2 kb = fract(vec2(w.x / 0.18, (w.y - 1.2) / 0.16));
          float keys = step(abs(w.x - mid), 1.4) * step(1.2, w.y) * step(w.y, 1.84) * step(0.1, kb.x) * step(0.12, kb.y);
          c = mix(c, vec3(0.3, 0.2, 0.12), keys);
        }
      } else if (feat == 2) {
        // A lift lobby: three pairs of steel doors with their lit indicators.
        float fx = fract(w.x / 1.6) * 1.6 - 0.8;
        float door = clamp(0.5 + min(0.5 - abs(fx), 2.15 - w.y) / fp, 0.0, 1.0);
        c = mix(c, vec3(0.6, 0.62, 0.64) * (0.85 + 0.15 * step(0.01, abs(fx))), door);
        float ind = clamp(0.5 + min(0.18 - abs(fx), 0.04 - abs(w.y - 2.35)) / fp, 0.0, 1.0);
        c = mix(c, vec3(1.0, 0.6, 0.2), ind);
        lamp += ind * 1.5;
      } else if (feat == 3) {
        // Art: three canvases in colour fields of the look's palette.
        float fx = fract((w.x + 0.3) / 2.0) * 2.0 - 1.0;
        float cid = floor((w.x + 0.3) / 2.0);
        float art = clamp(0.5 + min(0.6 - abs(fx), 0.5 - abs(w.y - 1.75)) / fp, 0.0, 1.0);
        float r1 = sRnd(mod(cid + vSK + 4096.0, 65536.0), 31.0);
        vec3 ac = mix(p0, p2, step(fx * (r1 - 0.5) + (w.y - 1.75), 0.0));
        ac = mix(ac, p1, clamp(0.5 + (0.2 * r1 + 0.1 - length(vec2(fx - 0.2, w.y - 1.8))) / fp, 0.0, 1.0));
        c = mix(c, vec3(0.1), clamp(0.5 + min(0.64 - abs(fx), 0.54 - abs(w.y - 1.75)) / fp, 0.0, 1.0));
        c = mix(c, ac, art);
      } else if (feat == 4) {
        // A directory board of tenants and a long bench.
        float board = clamp(0.5 + min(0.7 - abs(w.x - mid), 0.55 - abs(w.y - 1.8)) / fp, 0.0, 1.0);
        float rows = step(0.55, fract((w.y - 1.3) / 0.09)) * step(abs(w.x - mid + 0.1), 0.5) * step(abs(w.y - 1.75), 0.4);
        c = mix(c, vec3(0.08), board);
        c = mix(c, vec3(0.85, 0.8, 0.68), board * rows);
        lamp += board * 0.2;
      } else if (feat == 6) {
        // The hospital: a waiting area's rows of seats under a sign band and a red cross.
        float band = clamp(0.5 + (0.16 - abs(w.y - 2.3)) / fp, 0.0, 1.0);
        c = mix(c, vec3(0.1, 0.3, 0.55), band);
        float crs = clamp(0.5 + max(min(0.22 - abs(w.x - mid), 0.07 - abs(w.y - 1.8)), min(0.07 - abs(w.x - mid), 0.22 - abs(w.y - 1.8))) / fp, 0.0, 1.0);
        c = mix(c, vec3(0.8, 0.05, 0.05), crs);
        float seat = step(0.15, fract(w.x / 0.55)) * clamp(0.5 + min(w.y - 0.45, 0.85 - w.y) / fp, 0.0, 1.0);
        c = mix(c, p0, seat);
        lamp += crs;
      } else {
        // The police: a front desk under a crest, a notice board.
        float crest = clamp(0.5 + (0.32 - length(vec2(w.x - mid, w.y - 2.05))) / fp, 0.0, 1.0);
        c = mix(c, vec3(0.75, 0.6, 0.2), crest);
        c = mix(c, vec3(0.06, 0.12, 0.35), clamp(0.5 + (0.24 - length(vec2(w.x - mid, w.y - 2.05))) / fp, 0.0, 1.0));
        float notes = clamp(0.5 + min(0.6 - abs(w.x - mid + 1.8), 0.4 - abs(w.y - 1.6)) / fp, 0.0, 1.0);
        c = mix(c, vec3(0.55, 0.4, 0.25), notes);
        vec2 pf = fract(vec2(w.x / 0.27, w.y / 0.21));
        c = mix(c, vec3(0.92), notes * step(0.2, pf.x) * step(0.25, pf.y) * 0.8);
      }
    }
    if (surf == 1) c *= 0.8;
  } else if (surf == 2) {
    // The ceiling and its lights: panels, downlights, pendants on cords, or strips of coloured light.
    int ck = int(S_RA[rl].z + 0.5);
    c = vec3(0.85);
    vec2 cp = vec2(hit.x, hit.z);
    if (ck == 0) {
      vec2 f = fract(cp / vec2(1.2, 0.6)) * vec2(1.2, 0.6) - vec2(0.6, 0.3);
      float panel = clamp(0.5 + min(0.45 - abs(f.x), 0.14 - abs(f.y)) / fp, 0.0, 1.0);
      lamp += panel * 1.2;
      c = mix(c, vec3(1.0), panel);
    } else if (ck == 1 || ck == 2) {
      vec2 f = fract(cp / 1.4) * 1.4 - 0.7;
      float r = length(f);
      float spot = clamp(0.5 + ((ck == 1 ? 0.07 : 0.12) - r) / fp, 0.0, 1.0);
      lamp += spot * (ck == 1 ? 1.8 : 1.4) + (1.0 - smoothstep(0.0, 0.6, r)) * 0.12;
      c = mix(c, vec3(1.0), spot);
    } else {
      float strip = clamp(0.5 + (0.035 - abs(fract(cp.y / 0.9) * 0.9 - 0.45)) / fp, 0.0, 1.0);
      c = mix(vec3(0.1), S_P0[rl], strip);
      lamp += strip * 1.2;
    }
  } else if (surf == 3) {
    // The floor: a check of tiles, boards, or a plain floor with a fleck; the display bed under the glass.
    int fk = int(S_RA[rl].y + 0.5);
    vec2 fpq = vec2(hit.x, hit.z);
    vec3 fa = S_FLA[rl];
    vec3 fb = S_FLB[rl];
    if (bed > 0.5) c = S_BED[rl];
    else if (fk == 0) {
      vec2 g = fract(fpq / 0.3) - 0.5;
      float chk = mod(floor(fpq.x / 0.3) + floor(fpq.y / 0.3), 2.0);
      c = mix(fa, fb, chk) * (0.9 + 0.1 * clamp((0.47 - max(abs(g.x), abs(g.y))) * 0.3 / fp, 0.0, 1.0));
    } else if (fk == 1) {
      float plank = floor(fpq.x / 0.14);
      float r1 = sRnd(mod(plank + floor(fpq.y / 1.8 + plank * 0.37) * 17.0 + 4096.0, 65536.0), 32.0);
      c = mix(fa, fb, r1) * (0.88 + 0.12 * step(0.06, fract(fpq.x / 0.14)));
    } else {
      float r1 = sRnd(mod(floor(fpq.x / 0.04) + floor(fpq.y / 0.04) * 91.0 + 4096.0, 65536.0), 33.0);
      c = mix(fa, fb, 0.15 + 0.2 * step(0.92, r1));
    }
    // Light pooled under the ceiling's lamps.
    lit = 0.8 + 0.4 * (1.0 - smoothstep(0.0, 0.7, length(fract(fpq / 1.4) * 1.4 - 0.7)));
  } else {
    c = ctrTop > 0.5 ? ctrT : ctrC * (0.85 + 0.15 * step(0.5, fract(hit.x / 0.6)));
  }
  // The things in the window, on a plane 0.3 m behind the glass, in front of whatever the ray met.
  float tD = 0.3 / vs.z;
  float disp = 0.0;
  if (tD < t && idx < S_SHOPS) {
    vec2 dp = p + vs.xy * tD;
    if (dp.x > 0.0 && dp.x < size.x && dp.y > 0.0 && dp.y < size.y) {
      vec4 di = textureGrad(uIntMap, R.xy + dp / scale, sDux, sDuy);
      disp = step(0.4, di.a) * (1.0 - step(0.85, di.a));
      // Filtered between open glass (1) and a mullion (0) the alpha passes through a thing's own (DISPLAY_ALPHA), which drew
      // a thin line beside every mullion: not a thing where the atlas goes from one to the other across this pixel.
      if (disp > 0.5) {
        vec2 off = max(vec2(1.5) / vec2(${ATLAS_SIZE.w.toFixed(1)}, ${ATLAS_SIZE.h.toFixed(1)}), abs(sDux) + abs(sDuy));
        float da = textureGrad(uIntMap, R.xy + dp / scale + off, sDux, sDuy).a - textureGrad(uIntMap, R.xy + dp / scale - off, sDux, sDuy).a;
        float db = textureGrad(uIntMap, R.xy + dp / scale + off * vec2(1.0, -1.0), sDux, sDuy).a - textureGrad(uIntMap, R.xy + dp / scale - off * vec2(1.0, -1.0), sDux, sDuy).a;
        disp *= 1.0 - step(0.75, max(abs(da), abs(db)));
      }
      c = mix(c, di.rgb, disp);
    }
  }
  // Lit from above and dimmer deep in: the room's own light, which the goods in the window stand dark against.
  float depthK = clamp(hit.z / D, 0.0, 1.0);
  lit *= mix(1.0, 0.7, depthK) * (0.75 + 0.25 * smoothstep(-drop, ceilY, hit.y));
  vec3 L = S_LIGHT[rl];
  vec3 em = c * L * lit * mix(surfK, 0.16, disp) + L * lamp * (1.0 - disp);
  sAlb = mix(sAlb, c * 0.3, nearK);
  sHiEm = em * nearK;
  sHiK = nearK;
  sNearK = 0.0;
}`;

const STORE_EMISSIVE = /* glsl */ `
#ifdef USE_EMISSIVEMAP
  vec3 sEmTex = textureGrad(emissiveMap, sEmUv, sDux, sDuy).rgb;
  vec3 sEm = sEmTex;
  // Inside a lit room the light shows the room's own colours rather than a flat glow.
  sEm = mix(sEm, sEm * (0.55 + sAlb * 1.3), sNearK);
  // The High room's light comes in below instead; a shutter is dark.
  sEm *= (1.0 - sHiK) * (1.0 - sCover);
  if (abs(sTurn) > 0.01) {
    vec3 k = vec3(0.57735);
    sEm = max(sEm * cos(sTurn) + cross(k, sEm) * sin(sTurn) + k * dot(k, sEm) * (1.0 - cos(sTurn)), 0.0);
  }
  totalEmissiveRadiance *= sEm * sRoomLight;
#endif`;

/** The storefront material's emissive intensity at full dark. */
export const STORE_NIGHT = 2.3;

/** How much of a painted room's colour a shop's or lobby's own lamps give out, by day and night (scene-linear). */
const DAY_ROOM = 0.4;

/** After the night block: the High room's light, the painted rooms' own colours (their emissive map, the night's, is paler), and an open shop's OPEN sign lit by day too (dark once it shuts). */
const STORE_AFTER = /* glsl */ `
// The emissive uniform is the night's strength: 0 by day, STORE_NIGHT at full dark.
float sDark = clamp(emissive.r / ${STORE_NIGHT.toFixed(1)}, 0.0, 1.0);
// Against a dark street the High room is a brighter window than by day; its lamps stay under the bloom's threshold.
totalEmissiveRadiance += min(sHiEm * (1.0 + 0.9 * sDark), max(sHiEm, vec3(2.0))) * mix(0.12, 1.0, vSOpen);
if (vSeed < 2.0) totalEmissiveRadiance += sRoom * (${DAY_ROOM} * sGlass * (1.0 - sHiK) * (1.0 - sCover) * vSOpen);
#ifdef USE_EMISSIVEMAP
if (sOpenIn > 0.5) totalEmissiveRadiance = vSOpen > 0.5 ? max(totalEmissiveRadiance, sEmTex * 1.6) : vec3(0.0);
#endif
`;

export const STOREFRONT_PROGRAM = 'gta7-storefront-v4';

/**
 * The storefront material: the colour atlas, its emissive atlas and the interior atlas. `night` is the block that
 * decides per frontage (aSeed) whether a lobby's, house's or lamp's lights are on; a shop's follow its hours.
 * `uniforms.uHour` is the time of day; `userData.detail` (1 on High: the drawn rooms, shutters, wear, numbers) is set
 * through setStorefrontDetail.
 */
export function createStorefrontMaterial(atlas: StorefrontAtlas, uniforms: Record<string, { value: number }>, night: string, nightHash: string, bu: BuildingUniforms): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    map: atlas.map,
    emissiveMap: atlas.emissive,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0,
    vertexColors: true,
    roughness: 0.55,
    metalness: 0.05,
  });
  mat.name = 'storefronts';
  mat.userData.interior = atlas.interior;
  const detail = { value: 1 };
  mat.userData.detail = detail;
  const rects: THREE.Vector4[] = [];
  const rooms: THREE.Vector4[] = [];
  for (let c = 0; c < ATLAS_CELLS; c++) {
    const uv = interiorUv(c);
    const room = INTERIORS[c];
    if (uv && room) {
      rects.push(new THREE.Vector4(uv[0], uv[1], uv[2], uv[3]));
      rooms.push(new THREE.Vector4(room.depth, room.w / (uv[2] - uv[0]), room.h / (uv[3] - uv[1]), 0));
    } else {
      rects.push(new THREE.Vector4());
      rooms.push(new THREE.Vector4());
    }
  }
  const all = { ...uniforms, uIntMap: { value: atlas.interior }, uSRect: { value: rects }, uSRoom: { value: rooms }, uParallax: bu.parallax, uSDetail: detail };
  const decl = Object.keys(uniforms).map((k) => `uniform float ${k};`).join('\n');
  const tables = shaderTables();
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, all);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float aSeed;\nflat varying float vSeed;\nflat varying float vSK;\nflat varying float vSKind;\nflat varying float vSOpen;\nflat varying float vSShut;\nvarying vec3 vSWorld;\nvarying vec3 vSNormal;\n${decl}\n${tables}\n${STORE_COMMON}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvSeed = aSeed;\nvSWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvSNormal = normalize(mat3(modelMatrix) * objectNormal);\n${STORE_VERTEX}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nflat varying float vSeed;\nflat varying float vSK;\nflat varying float vSKind;\nflat varying float vSOpen;\nflat varying float vSShut;\nvarying vec3 vSWorld;\nvarying vec3 vSNormal;\nuniform sampler2D uIntMap;\nuniform vec4 uSRect[${ATLAS_CELLS}];\nuniform vec4 uSRoom[${ATLAS_CELLS}];\nuniform float uParallax;\nuniform float uSDetail;\n${decl}\n${nightHash}\n${tables}\n${STORE_COMMON}`)
      .replace('#include <map_fragment>', STORE_MAIN.replace('#include <gta7_store_room>', STORE_ROOM))
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = min(mix(roughness, 0.08, sGlass), mix(1.0, 0.2, uRain * 0.8));')
      .replace(
        '#include <emissivemap_fragment>',
        `${STORE_EMISSIVE}\nif (dot(totalEmissiveRadiance, vec3(1.0)) > 0.001) {\n  if (vSeed >= 1.0 && idx != S_BANK_CELL) ${night}\n  else if (idx != S_BANK_CELL || sGlass > 0.5) totalEmissiveRadiance *= mix(0.15, 1.0, vSOpen);\n}\n${STORE_AFTER}`,
      );
    patchBuildingFog(shader, bu);
  };
  mat.customProgramCacheKey = () => STOREFRONT_PROGRAM;
  return mat;
}

/** Turns the High tier's storefront detail (the drawn rooms, shutters, wear, numbers, fascia colours) on or off. */
export function setStorefrontDetail(mat: THREE.Material, on: boolean): void {
  (mat.userData.detail as { value: number }).value = on ? 1 : 0;
}
