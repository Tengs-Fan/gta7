// What one sees of a shop through its glass: which room of tex.shop_atlas lies behind, which side walls it has (at a flat angle to
// the glass they fill the panes), what stands in the first metre behind the pane and what hangs on it. All of it is found along the
// eye's ray in the glass's own shader (shopKit.ts), by the shop's kind and its seed, so two shops of a kind differ.

import { hashInts } from '../../world/layout';

/** Places on tex.shop_atlas (scripts/assets/bake/pack.py), in texels from its top left. */
export const SHOP_ATLAS = { w: 2048, h: 4096, room: { w: 1024, h: 448, n: 10 }, wall: { w: 512, h: 320, y: 2240, n: 16 }, thing: { w: 128, h: 192, y: 3520, n: 48 } } as const;

const WALLS = ['dryers', 'nails', 'flash', 'grocery', 'fridge', 'liquor', 'pharmacy', 'cafe', 'booths', 'tiles', 'pawn', 'vinyl', 'surf', 'arcade', 'phones', 'office'] as const;
const THINGS = [
  'plant', 'fern', 'mannequin', 'cans', 'crates', 'bottles', 'barrel', 'cakes', 'boxes', 'table', 'decks', 'guitar', 'sets', 'handsets', 'boards', 'soap', 'polish', 'remedy', 'easel', 'cabinet', 'lamp', 'chair', 'stools',
  'nOpen', 'nBeer', 'nCross', 'nPizza', 'nInk', 'nEat',
  'sale', 'slice', 'gig', 'eggs', 'hands', 'walkins', 'tacos', 'coffee', 'phone', 'wave', 'flu', 'hours', 'stickers', 'lost', 'help', 'cola', 'sandwich', 'lotto', 'hotCoffee',
] as const;
type Wall = (typeof WALLS)[number];
type Thing = (typeof THINGS)[number];

interface Dressing {
  /** The room's number on the atlas: its back wall, floor and ceiling. */
  room: number;
  /** Its side walls are two of these; without any, the room's picture shows its own. */
  walls: readonly [Wall, Wall, Wall] | null;
  /** What stands behind the pane, one of them every metre or so. */
  things: readonly [Thing, Thing, Thing, Thing];
  /** What is stuck to the inside of the glass, one a bay at most, and the neon sign. */
  paper: readonly [Thing, Thing, Thing] | null;
  neon: Thing | null;
  /** The things stand on a window shelf at the sill, or on the floor. */
  shelf: boolean;
  /** Share of the bays with a blind part of the way down. */
  blinds: number;
}

const D = (room: number, walls: Dressing['walls'], things: Dressing['things'], paper: Dressing['paper'], neon: Thing | null, shelf: boolean, blinds = 0.06): Dressing => ({ room, walls, things, paper, neon, shelf, blinds });

/** By what the shop sells, as SHOPS names it (textures/storefront.ts); then the rooms that are no shops. */
export const SHOP_WINDOWS = {
  DONUTS: D(3, ['tiles', 'cafe', 'booths'], ['cakes', 'cakes', 'boxes', 'fern'], ['coffee', 'hotCoffee', 'hours'], 'nOpen', true),
  PAWN: D(4, ['pawn', 'pawn', 'vinyl'], ['sets', 'guitar', 'sets', 'decks'], ['sale', 'help', 'hours'], 'nOpen', true),
  LAUNDROMAT: D(0, ['dryers', 'dryers', 'dryers'], ['soap', 'plant', 'soap', 'fern'], ['lost', 'help', 'hours'], 'nOpen', true),
  POUTINE: D(3, ['tiles', 'booths', 'cafe'], ['table', 'fern', 'stools', 'plant'], ['tacos', 'cola', 'tacos'], 'nEat', false),
  'BAIL BONDS': D(5, ['office', 'office', 'office'], ['fern', 'lamp', 'chair', 'plant'], ['hours', 'stickers', 'help'], 'nOpen', false, 0.5),
  'SURF SHOP': D(4, ['surf', 'surf', 'surf'], ['boards', 'mannequin', 'boards', 'mannequin'], ['wave', 'sale', 'gig'], 'nOpen', true),
  ARCADE: D(4, ['arcade', 'arcade', 'arcade'], ['cabinet', 'cabinet', 'fern', 'cabinet'], ['gig', 'cola', 'stickers'], 'nOpen', false),
  LIQUOR: D(2, ['liquor', 'fridge', 'liquor'], ['bottles', 'barrel', 'bottles', 'cans'], ['lotto', 'cola', 'hours'], 'nBeer', true),
  PHARMACY: D(2, ['pharmacy', 'pharmacy', 'pharmacy'], ['remedy', 'soap', 'remedy', 'fern'], ['flu', 'sale', 'hours'], 'nCross', true),
  NAILS: D(1, ['nails', 'nails', 'nails'], ['polish', 'fern', 'polish', 'plant'], ['hands', 'stickers', 'hands'], 'nOpen', true, 0.25),
  CAFE: D(3, ['cafe', 'cafe', 'tiles'], ['stools', 'fern', 'table', 'plant'], ['coffee', 'hotCoffee', 'gig'], 'nOpen', false, 0.15),
  PIZZA: D(3, ['tiles', 'booths', 'fridge'], ['boxes', 'fern', 'boxes', 'plant'], ['slice', 'slice', 'cola'], 'nPizza', true),
  VINYL: D(4, ['vinyl', 'vinyl', 'vinyl'], ['decks', 'guitar', 'decks', 'fern'], ['gig', 'sale', 'gig'], 'nOpen', true),
  PHONES: D(4, ['phones', 'phones', 'phones'], ['handsets', 'handsets', 'sets', 'fern'], ['phone', 'sale', 'phone'], 'nOpen', true),
  TATTOO: D(1, ['flash', 'flash', 'flash'], ['easel', 'fern', 'easel', 'plant'], ['walkins', 'gig', 'hours'], 'nInk', true, 0.2),
  DELI: D(2, ['grocery', 'fridge', 'grocery'], ['cans', 'crates', 'bottles', 'crates'], ['sandwich', 'lotto', 'cola'], 'nOpen', true),
  BAR: D(6, ['cafe', 'liquor', 'booths'], ['barrel', 'stools', 'fern', 'barrel'], ['gig', 'cola', 'hours'], 'nBeer', false, 0.3),
  DINER: D(3, ['booths', 'booths', 'booths'], ['table', 'fern', 'table', 'plant'], ['eggs', 'hotCoffee', 'sandwich'], 'nEat', false),
  GUNS: D(4, ['pawn', 'pawn', 'office'], ['sets', 'plant', 'soap', 'fern'], ['help', 'hours', 'stickers'], 'nOpen', true, 0.3),
  /** The player's flat until its room is drawn, the bank's hall, and the lobbies' two. */
  home: D(5, null, ['plant', 'fern', 'plant', 'fern'], null, null, false),
  bank: D(9, null, ['fern', 'plant', 'fern', 'plant'], null, null, false),
  lobby: D(7, null, ['fern', 'lamp', 'plant', 'fern'], null, null, false),
  hallway: D(8, null, ['fern', 'plant', 'fern', 'lamp'], null, null, false),
} as const satisfies Record<string, Dressing>;

export type ShopWindow = keyof typeof SHOP_WINDOWS;
const KINDS = Object.keys(SHOP_WINDOWS) as ShopWindow[];

/** The number a pane carries for what lies behind it. */
export const windowKind = (name: string): number => {
  const i = KINDS.indexOf(name as ShopWindow);
  return i < 0 ? KINDS.indexOf('PAWN') : i;
};

/** Where a front's show window runs along its wall (m), in how many bays. */
export interface WindowRun {
  a0: number;
  a1: number;
  bays: number;
}

/**
 * A pane's vertex colour: (the front's length and its window's bays, its kind and a half if mirrored, shutter at night with the
 * front's own number and where its window begins and how wide it is), whole numbers that a float holds exactly.
 */
export function packPane(len: number, kind: number, flip: boolean, shut: number, seed: number, run: WindowRun | null): [number, number, number] {
  const bays = run ? Math.min(15, run.bays) : 0;
  const q = (v: number, top: number) => Math.min(top, Math.max(0, Math.round(v)));
  const at = run ? q(run.a0 * 16, 255) : 0;
  const wide = run ? q((run.a1 - run.a0) * 16, 255) : 0;
  return [q(len * 64, 4095) + 4096 * bays, kind + (flip ? 0.5 : 0), shut + 2 * (hashInts(seed, 0x51de) & 127) + 256 * at + 65536 * wide];
}

/** `packPane` read back, as the vertex shader does. */
export function unpackPane(c: readonly [number, number, number]): { len: number; kind: number; flip: boolean; shut: number; seed: number; a0: number; bay: number; bays: number } {
  return { len: (c[0] % 4096) / 64, bays: Math.floor(c[0] / 4096), kind: Math.floor(c[1]), flip: c[1] % 1 > 0.25, shut: c[2] % 2, seed: Math.floor(c[2] / 2) % 128, a0: (Math.floor(c[2] / 256) % 256) / 16, bay: Math.floor(c[2] / 65536) / 16 / Math.max(1, Math.floor(c[0] / 4096)) };
}

const vec = (n: 3 | 4, rows: ReadonlyArray<readonly number[]>): string => `vec${n}[${rows.length}](${rows.map((r) => `vec${n}(${r.map((v) => v.toFixed(3)).join(',')})`).join(',')})`;
const all = KINDS.map((k): Dressing => SHOP_WINDOWS[k]);
const thing = (t: Thing | null): number => (t ? THINGS.indexOf(t) : -1);

export const WINDOW_VARYINGS = /* glsl */ `
flat varying vec4 vPane;
flat varying vec4 vWin;
flat varying vec4 vKit;
flat varying vec4 vThings;
flat varying vec4 vPaper;`;

/** Unpacks the pane into: vPane (length, room and mirrored, shutter, hours); vWin (the window's ends, its bays' width, the shop's number); vKit (its walls, the shelf's height, blinds); its things; its papers and neon. */
export const WINDOW_VERTEX_PARS = /* glsl */ `${WINDOW_VARYINGS}
const vec4 W_KIT[${all.length}] = ${vec(4, all.map((d) => [d.room, d.shelf ? 1 : 0, d.blinds, 0]))};
const vec3 W_WALLS[${all.length}] = ${vec(3, all.map((d) => (d.walls ? d.walls.map((w) => WALLS.indexOf(w)) : [-1, -1, -1])))};
const vec4 W_THINGS[${all.length}] = ${vec(4, all.map((d) => d.things.map(thing)))};
const vec4 W_PAPER[${all.length}] = ${vec(4, all.map((d) => [...(d.paper ? d.paper.map(thing) : [-1, -1, -1]), thing(d.neon)]))};`;

export const WINDOW_VERTEX = /* glsl */ `
{
  int k = int(floor(color.g + 0.01));
  float word = floor(color.b + 0.5);
  float seed = mod(floor(word / 2.0), 128.0);
  float bays = floor(floor(color.r + 0.5) / 4096.0);
  float a0 = mod(floor(word / 256.0), 256.0) / 16.0;
  float bay = floor(word / 65536.0) / 16.0 / max(bays, 1.0);
  vPane = vec4(mod(floor(color.r + 0.5), 4096.0) / 64.0, W_KIT[k].x + fract(color.g), mod(word, 2.0), aSeed);
  vWin = vec4(a0, a0 + bay * bays, bay, seed);
  int l = int(mod(seed, 3.0));
  int r = int(mod(seed + 1.0 + mod(floor(seed / 3.0), 2.0), 3.0));
  vKit = vec4(W_WALLS[k][l], W_WALLS[k][r], W_KIT[k].y, W_KIT[k].z);
  vThings = W_THINGS[k];
  vPaper = W_PAPER[k];
}`;

const { w: AW, h: AH, room: RM, wall: WL, thing: TH } = SHOP_ATLAS;
const f1 = (v: number): string => (Number.isInteger(v) ? v.toFixed(1) : String(v));
/** The rooms' grid on the atlas as roomAt and hallAt take it: cells across and up, and the first row's place from the foot. */
export const ROOM_GRID = `vec2(${f1(AW / RM.w)}, ${f1(AH / RM.h)})`;
export const ROOM_TOP = f1(AH / RM.h - 1);

/**
 * The dressing of the pane along a ray. windowThings: what stands behind the glass and the shelf it stands on, over what is
 * already there; windowGlass: papers, neon and blinds on the pane itself; sideWall: the wall the ray ends on.
 * `area` is the square metres of glass a pixel covers: each surface takes its own mip level from how it lies to the ray, for
 * the pixel's own footprint on the glass, drawn out at a flat angle, would blur what stands square to the eye.
 */
export const WINDOW_GLSL = /* glsl */ `
// One of four numbers by its place: a varying indexed by a number worked out per pixel goes through memory on some cards.
float oneOf(vec4 v, float k) { return k < 1.5 ? (k < 0.5 ? v.x : v.y) : (k < 2.5 ? v.z : v.w); }
vec4 thingAt(sampler2D tex, float k, vec2 uv, float lod) {
  vec2 e = vec2(max(0.5, exp2(min(lod, 4.0))));
  vec2 t = clamp(vec2(uv.x, 1.0 - uv.y) * vec2(${f1(TH.w)}, ${f1(TH.h)}), e, vec2(${f1(TH.w)}, ${f1(TH.h)}) - e);
  t += vec2(mod(k, 16.0) * ${f1(TH.w)}, ${f1(TH.y)} + floor(k / 16.0) * ${f1(TH.h)});
  vec4 c = textureLod(tex, vec2(t.x / ${f1(AW)}, 1.0 - t.y / ${f1(AH)}), lod);
  c.a = clamp((c.a - 0.03) * 1.05, 0.0, 1.0);
  return c;
}
vec3 sideWall(sampler2D tex, float wall, vec2 zy, float right, float seed, float lod) {
  // Bays of wall 3.2 m wide from the glass inwards, read from the left as one faces them; some shops begin half a bay on.
  float u = fract((right > 0.5 ? -zy.x : zy.x) / 3.2 + step(64.0, seed) * 0.5);
  vec2 e = vec2(max(0.5, exp2(min(lod, 4.0))));
  vec2 t = clamp(vec2(u, 1.0 - (zy.y - 0.2) / 3.0) * vec2(${f1(WL.w)}, ${f1(WL.h)}), e, vec2(${f1(WL.w)}, ${f1(WL.h)}) - e);
  t += vec2(mod(wall, 4.0) * ${f1(WL.w)}, ${f1(WL.y)} + floor(wall / 4.0) * ${f1(WL.h)});
  return textureLod(tex, vec2(t.x / ${f1(AW)}, 1.0 - t.y / ${f1(AH)}), lod).rgb;
}
// Papers on the glass (rgb, how much they cover); 'neon' is added light.
vec4 windowGlass(sampler2D tex, vec2 p, float area, out vec4 neon) {
  neon = vec4(0.0);
  if (vPaper.x < 0.0 || vWin.z < 0.3 || p.x < vWin.x || p.x > vWin.y) return vec4(0.0);
  float bay = floor((p.x - vWin.x) / vWin.z);
  float u = p.x - vWin.x - (bay + 0.5) * vWin.z;
  float n = floor((vWin.y - vWin.x) / vWin.z + 0.5);
  float h = nightHash(vec2(bay + 1.0, vWin.w));
  float g = nightHash(vec2(bay + 9.0, vWin.w + 40.0));
  float lod = 0.5 * log2(area) + 8.1;
  if (bay == floor(nightHash(vec2(vWin.w, 5.0)) * n)) {
    float w = min(0.6, vWin.z * 0.7);
    vec2 q = vec2(u / w + 0.5, (p.y - 1.6) / (1.5 * w) + 0.5);
    if (all(lessThan(abs(q - 0.5), vec2(0.5)))) neon = thingAt(tex, vPaper.w, q, lod);
  } else if (h < 0.75) {
    // No paper twice in one window.
    float k = mod(bay + vWin.w, max(n, 3.0));
    float w = min(0.43, vWin.z * 0.6);
    float foot = h < 0.4 ? 0.98 : 1.38;
    vec2 q = vec2((u - (fract(h * 53.0) - 0.5) * (vWin.z * 0.86 - w)) / w + 0.5, (p.y - foot) / (1.5 * w));
    if (k < 2.5 && all(lessThan(abs(q - 0.5), vec2(0.5)))) {
      vec4 c = thingAt(tex, oneOf(vPaper, k), q, lod);
      if (c.a > 0.5) return c;
    }
  }
  if (g < vKit.w) {
    // A roller blind or slats, let down some of the way: the light from inside falls off up its length.
    float foot = 2.5 - 0.65 * fract(g * 37.0);
    if (p.y > foot) {
      // Slats, or cloth in folds a hand deep; warm, for what one sees of either is the lamps behind it.
      bool slats = fract(vWin.w * 0.37) > 0.35;
      float turn = fract((p.y - foot) / (slats ? 0.05 : 0.21));
      float rib = slats ? mix(0.7, 0.4 + 0.6 * smoothstep(0.0, 0.7, turn), clamp(1.0 - area * 900.0, 0.0, 1.0)) : mix(1.0, 0.5, turn * turn) * (0.93 + 0.07 * sin(u * 41.0 + 3.0 * sin(u * 13.0)));
      vec3 cloth = fract(vWin.w * 0.61) > 0.5 ? vec3(0.44, 0.33, 0.2) : vec3(0.4, 0.35, 0.27);
      return vec4(cloth * rib * mix(1.0, 0.45, clamp((p.y - foot) / 1.1, 0.0, 1.0)) * (p.y < foot + 0.035 ? 0.4 : 1.0), 1.0);
    }
  }
  return vec4(0.0);
}
// Things in a row behind the glass, each turned to the eye, and their shelf: premultiplied, with what they cover.
vec4 windowThings(sampler2D tex, vec2 p, vec3 d, float area, bool hall, float len) {
  float L = max(length(d.xz), 1e-3);
  vec2 dh = d.xz / L;
  float rise = d.y / L;
  float gap = hall ? 2.3 : 1.12;
  float row = hall ? 1.0 : 0.42;
  float base = vKit.z > 0.5 ? 0.67 : (hall ? 0.0 : 0.16);
  // A lobby's trees stand as tall as a room.
  float size = hall ? 1.75 : (vKit.z > 0.5 ? 0.84 : 1.12);
  vec2 ends = hall ? vec2(0.4, len - 0.4) : vWin.xy + vec2(0.3, -0.3);
  float lod = 0.5 * log2(area * dh.y) + 7.0 - log2(size);
  vec4 c = vec4(0.0);
  if (lod < 4.5 && ends.y > ends.x) {
    float dir = dh.x >= 0.0 ? 1.0 : -1.0;
    float mid = p.x + dh.x / max(dh.y, 0.1) * row;
    float reach = 0.5 * size / max(dh.y, 0.1) + 0.15;
    float i = dir > 0.0 ? ceil((mid - reach) / gap - 0.5) : floor((mid + reach) / gap - 0.5);
    for (int n = 0; n < 4; n++, i += dir) {
      float h = nightHash(vec2(i + 3.0, vWin.w + 11.0));
      vec2 at = vec2((i + 0.5) * gap + (h - 0.5) * 0.24, row + (fract(h * 23.0) - 0.5) * 0.26);
      if ((at.x - mid) * dir > reach + 0.12) break;
      if (at.x < ends.x || at.x > ends.y || h > 0.86) continue;
      vec2 to = vec2(at.x - p.x, at.y);
      float s = size * (0.9 + 0.2 * fract(h * 71.0));
      vec2 q = vec2(0.5 - (to.x * dh.y - to.y * dh.x) / s, (p.y + rise * dot(to, dh) - base) / (1.5 * s));
      if (any(greaterThan(abs(q - 0.5), vec2(0.5)))) continue;
      vec4 t = thingAt(tex, oneOf(vThings, floor(fract(h * 13.0) * 3.99)), q, max(lod, 0.0));
      c += vec4(t.rgb, 1.0) * t.a * (1.0 - c.a);
      if (c.a > 0.95) break;
    }
  }
  if (vKit.z > 0.5 && c.a < 0.98 && p.x > vWin.x && p.x < vWin.y) {
    // The shelf: its edge under the sill, its top as far as it goes in.
    float t = p.y < base ? 0.0 : (d.y < -1e-3 ? (base - p.y) / d.y : 1e3);
    vec2 q = vec2(p.x + d.x * t, d.z * t);
    if (q.y < 0.8 && q.x > vWin.x && q.x < vWin.y) {
      vec3 wood = fract(vWin.w * 0.23) > 0.5 ? vec3(0.33, 0.21, 0.12) : vec3(0.52, 0.5, 0.45);
      // Darker where things stand.
      float shade = 1.0 - 0.45 * smoothstep(0.45, 0.0, length(vec2((fract(q.x / gap) - 0.5) * gap, q.y - row)));
      c += vec4(wood * shade * (t == 0.0 ? 0.5 : 1.0), 1.0) * (1.0 - c.a);
    }
  }
  return c;
}`;
