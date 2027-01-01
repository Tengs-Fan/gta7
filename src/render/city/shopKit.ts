// The street kit's ground floors: shop and lobby fronts built as geometry (painted or aluminium joinery, panelled bulkheads,
// recessed glazed doors, signboards, fabric awnings) round glass that shows a rendered interior (tex.shop_atlas) by
// interior mapping, dim behind the sky's mirror by day and lit in opening hours at night. Same frontage quads, door spots
// and hours as the painted fronts (storefronts.ts), which remain where the kit's textures are not loaded.

import * as THREE from 'three';
import { chalkboards, festoon, sidewalkShop } from './sidewalkShops';
import { traceStreet } from './glassTrace';
import type { Frame } from '../../world/frame';
import { hashInts } from '../../world/layout';
import { DOOR_H, SIDE_WALL, type Place, type RoomKind } from '../../world/shops';
import { GeoBuilder, type RGB } from '../geo';
import { standSpots } from '../placed';
import { BANK_STEP_TOP, CELL_DESIGN, DOOR_OPENING, DOOR_U, SHOPS } from '../textures';
import { shopIdentity } from '../textures/storefront';
import { canvas, toTexture } from '../textures/misc';
import { patchBuildingFog, type BuildingUniforms } from './facadeShader';
import { ALWAYS_OPEN, BANK_HOURS, FRONT_LIT_GLSL, packHours } from './openHours';
import { FAR_MIN, LodBatch } from './kitLod';
import type { NightUniforms } from './shared';
import { STEP_TOP, awningKind, hasStep, shopHours, type ShopFrontage } from './storefronts';
import { ROOM_GRID, ROOM_TOP, WINDOW_GLSL, WINDOW_VARYINGS, WINDOW_VERTEX, WINDOW_VERTEX_PARS, packPane, windowKind, type WindowRun } from './shopWindows';
import { GLASS_F0, GLASS_MIRROR, GLASS_VARS, roomGlsl, sharedAtlas } from './streetFacade';

const lin = (hex: number): RGB => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};
const mul = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

/** Shop paint seen on real streets (none under 3.5 % of the light: black gloss sends that much back, and what is darker is a hole in the street at night): blacks, deep greens and reds gone dull, creams, greys, bare aluminium. */
const PAINTS = [0x343536, 0x2a3f33, 0x5a2b26, 0x2b3b4b, 0xb7ab90, 0x5e6163, 0x483427, 0x4d605c, 0x7c7f80, 0x3a3633];
const AWNINGS = [0x24382c, 0x58241f, 0x202a36, 0x262626, 0x86775b, 0x6c7072, 0x4a3a2a, 0x39504f];
const HOUSE_DOORS = [0x3a2219, 0x2a3a34, 0x4a1f1c, 0x26303c, 0x5a4028, 0x2b2b2a];
const SHUTTERS = [0x7d8182, 0x6a7474, 0x8a8477, 0x4f5a63];
const CANVAS_PALE = 0xb9b09a;
const STONE = [0x8f887a, 0x9b9484, 0x77736b, 0x5c5954];
const DARK_METAL = 0x1b1c1d;

const LIMESTONE = 0xb3a891;
const GRANITE = 0x4d4b49;
const BRONZE = 0x3b2c1b;
/** The bank's stone storey over its ground floor (m): its height, and how far its face stands out from the wall. */
export const BANK_ATTIC = 3.75;
export const BANK_FACE = 0.2;

/** What lies behind the glass of the lobbies, the bank and the player's flat (shopWindows.ts). */
const LOBBY_KINDS = [windowKind('lobby'), windowKind('hallway')] as const;
const BANK_KIND = windowKind('bank');
const HOME_KIND = windowKind('home');

/** What a kit front leaves for the night lights: its doorway's middle, width, soffit and depth. */
export interface KitDoorway {
  x: number;
  z: number;
  w: number;
  top: number;
  depth: number;
}

/** What the front of a shop one can walk into leaves to placeView.ts: its panes and its door, which are drawn there. */
export interface PlaceFront {
  place: Place<RoomKind>;
  /** Every pane, the door's too, before the rendered interior: the whole front's glass from afar. */
  far: GeoBuilder;
  /** The panes that stay when the room behind is drawn. */
  near: GeoBuilder;
  doors: FrontDoor[];
}

/** A door's leaf and its pane, from its hinge: x along the front, z out to the street. */
export interface FrontDoor {
  leaf: GeoBuilder;
  glass: GeoBuilder;
  /** In the world, once its front stands there. */
  hinge: { x: number; z: number };
  /** The way it swings: 1 for a leaf hung on its right (as seen from the street) that opens inwards, -1 the other way about. */
  turn: 1 | -1;
  /** Which of the place's ways in and out it hangs in (world/shops.ts Place.doors). */
  way: number;
}

export interface FrontFrame {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  y0: number;
  y1: number;
  /** From the wall to its lot edge (m). */
  gap: number;
  seed: number;
}

/** Wall-local drawing: s along the wall, o out from it (negative: into the building), y over the pavement. */
export class Front {
  readonly len: number;
  /** Where its show window runs, for what is laid out behind the glass. */
  window: WindowRun | null = null;
  private readonly ux: number;
  private readonly uz: number;
  /** Draws into `near`, and its coarse twin into `far` where there is one. */
  constructor(private readonly near: GeoBuilder | null, private readonly f: FrontFrame, private readonly far: GeoBuilder | null = null) {
    this.len = Math.hypot(f.bx - f.ax, f.bz - f.az);
    this.ux = (f.bx - f.ax) / this.len;
    this.uz = (f.bz - f.az) / this.len;
  }
  /** The same wall, drawing into another batch. */
  on(b: LodBatch, far: GeoBuilder | null = b.far): Front {
    return new Front(b.near, this.f, far);
  }
  /** The same wall and batch, for what only the near or only the far version has. */
  get close(): Front {
    return new Front(this.near, this.f);
  }
  get afar(): Front {
    return new Front(null, this.f, this.far);
  }
  /** The vertex colour of a pane in it (shopWindows.ts). */
  behind(kind: number, flip: boolean, shut: number): RGB {
    return packPane(this.len, kind, flip, shut, this.f.seed, this.window);
  }
  at(s: number, o: number, y: number): [number, number, number] {
    return [this.f.ax + this.ux * s - this.uz * o, this.f.y0 + y, this.f.az + this.uz * s + this.ux * o];
  }
  /**
   * A box on the wall. Its back is never seen and is left out, and so are the faces `skip` names, which lie against
   * other parts: 'e' its ends, 't' its top, 'b' its underside.
   */
  box(s0: number, s1: number, o0: number, o1: number, y0: number, y1: number, c: RGB, skip = ''): void {
    const w = s1 - s0;
    const d = o1 - o0;
    // Far off, only its larger faces: the front, and the ends and top of what stands well out.
    const far = this.far && Math.min(w, y1 - y0) >= FAR_MIN ? this.far : null;
    const deep = d >= 0.25 ? far : null;
    this.put([[s0, o1, y0], [s1, o1, y0], [s1, o1, y1], [s0, o1, y1]], [s0, y0, s1, y0, s1, y1, s0, y1], c, this.near, far);
    if (!skip.includes('e')) {
      this.put([[s1, o1, y0], [s1, o0, y0], [s1, o0, y1], [s1, o1, y1]], [0, y0, d, y0, d, y1, 0, y1], c, this.near, deep);
      this.put([[s0, o0, y0], [s0, o1, y0], [s0, o1, y1], [s0, o0, y1]], [0, y0, d, y0, d, y1, 0, y1], c, this.near, deep);
    }
    if (!skip.includes('t')) this.put([[s0, o1, y1], [s1, o1, y1], [s1, o0, y1], [s0, o0, y1]], [0, 0, w, 0, w, d, 0, d], c, this.near, deep);
    if (y0 > 0.3 && !skip.includes('b')) this.put([[s0, o0, y0], [s1, o0, y0], [s1, o1, y0], [s0, o1, y0]], [0, 0, w, 0, w, d, 0, d], c, this.near, null);
  }

  /** A quad through four wall-local corners (s, o, y), counter-clockwise from in front. */
  quad(p: ReadonlyArray<readonly [number, number, number]>, uv: readonly number[], c: RGB, g?: GeoBuilder): void {
    if (g) this.put(p, uv, c, g, null);
    else this.put(p, uv, c, this.near, this.far);
  }
  private put(p: ReadonlyArray<readonly [number, number, number]>, uv: readonly number[], c: RGB, near: GeoBuilder | null, far: GeoBuilder | null): void {
    const q = p.map(([s, o, y]) => this.at(s, o, y));
    for (const g of [near, far]) g?.quad(...q[0]!, ...q[1]!, ...q[2]!, ...q[3]!, uv, c);
  }
  /** A panel facing the street. */
  face(s0: number, s1: number, o: number, y0: number, y1: number, c: RGB): void {
    this.quad([[s0, o, y0], [s1, o, y0], [s1, o, y1], [s0, o, y1]], [0, 0, 1, 0, 1, 1, 0, 1], c);
  }
}

/** How far (m) behind the wall a front's `backs` stand: behind the deepest doorway. */
const BACK = 1.2;

/** The batches of the kit's ground floors. */
export class ShopKit {
  /** Joinery, boards, awnings, steps: vertex coloured, weathered, two-sided. */
  readonly trim = new LodBatch('no-uv');
  /** Mouldings, pulls and lamps too small to miss below High, or far off. */
  readonly fine = new LodBatch('no-uv');
  /** Awnings, canopies and sidewalk furniture, the parts that cast shadows. */
  readonly covers = new LodBatch('no-uv');
  /** Panes: uv in metres in the room (across the front, up from the floor), colour = what lies behind it (shopWindows.ts), seed = hours. */
  readonly glass = new GeoBuilder(true, true);
  readonly signs = new GeoBuilder(true, true);

  /** The back of every front, behind its deepest doorway: hides what stands behind the building (buildings.ts depthFirst), never drawn. */
  readonly backs = new GeoBuilder();

  readonly places: PlaceFront[] = [];
  private stood = 0;

  /** As GeoBuilder.stand: the building whose fronts were drawn since the last call stands in the world by `f`. */
  stand(f: Frame): void {
    for (const b of [this.trim, this.fine, this.covers, this.glass, this.signs, this.backs]) b.stand(f);
    for (const p of this.places.slice(this.stood)) {
      p.far.stand(f);
      p.near.stand(f);
      standSpots(p.doors.map((d) => d.hinge), 0, f);
    }
    this.stood = this.places.length;
  }

  /** Starts a front: what is drawn next belongs to it, and changes between near and far with it. */
  private front(f: FrontFrame, open = false): Front {
    for (const b of [this.trim, this.fine, this.covers]) b.open((f.ax + f.bx) / 2, (f.az + f.bz) / 2);
    const w = new Front(this.trim.near, f, this.trim.far);
    // Short of the corners, where it would stand before the next wall's set-back panes.
    const [a, b, h] = [BACK, w.len - BACK, f.y1 - f.y0];
    if (b > a && !open) w.quad([[a, -BACK, 0], [b, -BACK, 0], [b, -BACK, h], [a, -BACK, h]], [0, 0, 1, 0, 1, 1, 0, 1], [0, 0, 0], this.backs);
    return w;
  }

  /** A shop's front, its door the other way round when `flip`; returns its doorway for the lamps. With `place`, the front of its room: glass and door where the room has them. `flush`: its door is not set back, as a room lies behind that wall. `plan.lettered`: the caller hangs its own name on the board. */
  shop(f: FrontFrame, plan: Pick<ShopFrontage, 'shop' | 'awning' | 'color' | 'building' | 'index' | 'side' | 'seed'> & { lettered?: boolean }, flip = false, place?: Place, flush = false): KitDoorway {
    const w = this.front(f, !!place);
    const own: PlaceFront | null = place ? { place, far: new GeoBuilder(true, true), near: new GeoBuilder(true, true), doors: [] } : null;
    const r = (k: number) => hashInts(f.seed, k, plan.building, 0x5c0b) / 4294967296;
    const name = SHOPS[plan.shop]!.name;
    const k = w.len / CELL_DESIGN.shop.w;
    const band = f.y1 - f.y0;
    const metal = r(1) < 0.3;
    const paint = metal ? lin(r(2) < 0.5 ? 0x8a8c8c : 0x373839) : lin(PAINTS[Math.floor(r(2) * PAINTS.length)]!);
    const frame = metal ? paint : mul(paint, 0.92);
    const top = band - 0.98;
    const winTop = place ? place.plan.front.top : Math.min(top - 0.12, 3.35);
    const bulk = place ? place.plan.front.bulk - 0.06 : metal ? 0.42 : 0.62;
    const m = 0.16;
    const doorS = place ? SIDE_WALL + place.plan.door.x * place.scale : (flip ? 1 - DOOR_U[plan.shop]! : DOOR_U[plan.shop]!) * w.len;
    const doorHalf = place ? place.plan.door.half * place.scale : 0.5 * Math.min(k, 1.1);
    const d0 = doorS - doorHalf;
    const d1 = doorS + doorHalf;
    const depth = place || flush ? 0.1 : DOOR_OPENING[plan.shop]!.depth + 0.25;
    const step = !place && hasStep(plan) ? STEP_TOP : 0;
    const kind = windowKind(name);
    const hours = packHours(place ? ALWAYS_OPEN : shopHours(plan.shop, plan.seed));
    const shut = r(3) < SHOPS[plan.shop]!.hours.shutter ? 1 : 0;
    const pane = (s0: number, s1: number, o: number, y0: number, y1: number) => {
      for (const g of own ? [own.far, own.near] : [this.glass]) this.pane(w, s0, s1, o, y0, y1, kind, hours, place ? 0 : shut, !place && r(4) < 0.5, g);
    };

    // The window's run and the door's bay, either way round.
    const winLeft = doorS > w.len / 2;
    const [a0, a1] = winLeft ? [m, d0 - 0.16] : [d1 + 0.16, w.len - m];
    // Bulkhead: panels in a frame, a sill over it.
    this.panels(w, a0, a1, 0, bulk, frame, metal);
    w.box(a0 - 0.03, a1 + 0.03, -0.06, 0.09, bulk, bulk + 0.06, mul(frame, 1.12), 'eb');
    // Glass, mullions, transom lights.
    const bays = place ? place.plan.front.bays : Math.max(2, Math.round((a1 - a0) / (metal ? 1.5 : 1.15)));
    w.window = { a0, a1, bays };
    const transom = metal || place ? winTop : Math.min(2.72, winTop - 0.35);
    pane(a0, a1, -0.05, bulk + 0.06, winTop);
    for (let i = 0; i <= bays; i++) {
      const s = a0 + ((a1 - a0) * i) / bays;
      const half = i === 0 || i === bays ? 0.045 : 0.028;
      w.box(Math.max(a0, s - half), Math.min(a1, s + half), -0.07, 0.04, bulk + 0.06, winTop, frame, 'tb');
    }
    if (transom < winTop) w.box(a0, a1, -0.07, 0.05, transom, transom + 0.07, frame, 'et');
    w.box(a0, a1, -0.07, 0.05, winTop - 0.05, winTop, frame, 'et');

    // The doorway: posts either side, a glazed door set back, its transom, the soffit and side glass.
    const dTop = 2.18 + step;
    for (const [s0, s1] of [[d0 - 0.16, d0], [d1, d1 + 0.16]] as const) {
      w.box(s0, s1, -0.05, 0.06, 0, winTop, frame, 't');
      w.on(this.fine, null).box(s0 - 0.015, s1 + 0.015, -0.05, 0.08, 0, 0.22, mul(frame, 0.8));
    }
    // What is left of the wall beyond the door's far post.
    const [e0, e1] = winLeft ? [d1 + 0.16, w.len - m] : [m, d0 - 0.16];
    if (e1 - e0 > 0.05) w.box(e0, e1, -0.05, 0.02, 0, winTop, mul(frame, 0.95), 't');
    w.box(d0, d1, -depth, 0.02, -0.02, Math.max(step, 0.015), lin(0x5d5a55), 'e');
    w.box(d0 - 0.02, d0, -depth, -0.04, 0, winTop, mul(frame, 0.9), 't');
    w.box(d1, d1 + 0.02, -depth, -0.04, 0, winTop, mul(frame, 0.9), 't');
    w.quad([[d0, -depth, winTop], [d1, -depth, winTop], [d1, 0, winTop], [d0, 0, winTop]], [0, 0, 1, 0, 1, 1, 0, 1], lin(0x9a958a));
    pane(d0, d1, -depth + 0.02, dTop + 0.07, winTop);
    w.box(d0, d1, -depth, -depth + 0.07, dTop, dTop + 0.07, frame, 'et');
    const doorPaint = metal ? lin(0x7d7f80) : r(5) < 0.5 ? frame : lin(PAINTS[Math.floor(r(6) * PAINTS.length)]!);
    if (own) {
      this.pane(w, d0, d1, -0.06, 0.02, dTop, kind, hours, 0, false, own.far);
      const [hx, , hz] = w.at(d1, -0.06, 0);
      this.leaf(own, { x: hx, z: hz }, d1 - d0, doorPaint);
      this.places.push(own);
    } else this.door(w, d0, d1, -depth, step, dTop, doorPaint, kind, hours);
    if (step) w.box(d0 - 0.15, d1 + 0.15, 0, 0.34, -0.02, STEP_TOP, lin(0x77736b));

    // The signboard under a moulding.
    const s0 = top - 0.1;
    const s1 = band - 0.16;
    w.box(m, w.len - m, -0.05, 0.05, winTop, s0, mul(frame, 0.96));
    const board = Math.floor(r(7) * SIGN_KINDS);
    const thick = board === 1 ? 0.2 : 0.09;
    w.box(m + 0.05, w.len - m - 0.05, -0.02, thick - 0.004, s0, s1 - 0.02, board === 1 ? lin(0x6f7172) : mul(frame, 0.8), 't');
    w.box(m - 0.02, w.len - m + 0.02, -0.02, 0.17, s1 - 0.02, s1 + 0.05, mul(frame, 1.08));
    this.signs.seed = hours;
    if (!plan.lettered) w.quad([[m + 0.08, thick, s0 + 0.03], [w.len - m - 0.08, thick, s0 + 0.03], [w.len - m - 0.08, thick, s1 - 0.05], [m + 0.08, thick, s1 - 0.05]], signUv(plan.shop, board, (w.len - 2 * m - 0.16) / (s1 - s0 - 0.08)), [board === 2 ? 2 : board === 1 ? 1 : 0.16, r(8), 0], this.signs);
    // The pier is clear of the canopy on both sides. Keep the two arms on this storey.
    if (!plan.lettered && SHOPS[plan.shop]!.blade && r(17) < 0.55 && band >= 3.8) {
      const steel = w.on(this.covers);
      const y = Math.max(2.85, band - 1.75);
      const end = y + 3.15;
      const metal = lin(0x282731);
      for (const h of [y + 0.14, band - 0.28]) steel.box(0.01, 0.15, -0.03, 0.59, h, h + 0.09, metal);
      steel.box(0, 0.16, 0.52, 1.35, y, end, metal, 'e');
      steel.quad([[0.16, 0.52, y], [0, 0.52, y], [0, 0.52, end], [0.16, 0.52, end]], [0,0,1,0,1,1,0,1], metal);
      for (const side of [0, 0.16]) {
        const [a, b] = side ? [1.35, 0.52] : [0.52, 1.35];
        w.quad([[side,a,y], [side,b,y], [side,b,end], [side,a,end]], bladeFace(plan.shop), [2,0,0], this.signs);
      }
    }
    sidewalkShop(w.on(this.covers), this.signs, name, plan.seed, a0, a1, winLeft, [SIGN_W * SIGN_COLS, SIGN_H * SIGN_ROWS, BOARD_ROWS * SIGN_H]);
    // Swan-neck lamps over a painted board.
    if (board !== 1 && plan.awning === 'none') {
      const n = Math.max(2, Math.round(w.len / 1.7));
      for (let i = 0; i < n; i++) {
        const s = m + ((w.len - 2 * m) * (i + 0.5)) / n;
        w.on(this.fine, null).box(s - 0.012, s + 0.012, 0.1, 0.42, s1 + 0.12, s1 + 0.145, lin(DARK_METAL));
        w.on(this.fine, null).box(s - 0.07, s + 0.07, 0.34, 0.5, s1 - 0.02, s1 + 0.12, lin(DARK_METAL));
      }
    }
    if (plan.awning !== 'none') {
      const kind = plan.awning === 'striped' && r(11) < 0.35 ? 'cloth' : awningKind(plan.awning);
      const dye = plan.color > 0 && r(18) < 0.55 ? plan.color : AWNINGS[Math.floor(r(9) * AWNINGS.length)]!;
      const depth = Math.min(1.35, Math.max(0.8, f.gap + 0.3));
      const lip = this.awning(w, m + 0.04, w.len - m - 0.04, s0 + 0.02, depth, kind, lin(dye), r(10));
      festoon(w.on(this.covers), this.signs, name, depth, lip);
    }
    this.signs.seed = 0;
    const [dx, , dz] = w.at(doorS, 0, 0);
    return { x: dx, z: dz, w: d1 - d0, top: f.y0 + winTop, depth };
  }

  /**
   * The base of a tower along one street wall, over its frontage (`f` from the pavement to the base's roof): piers in stone
   * between the bays (`edges`) from the pavement to an entablature, or bronze boxes round the windows, or a screen of blades
   * over them; round the door's bay a portal, a canopy hung on rods and, at some, flags. Returns where the canopy hangs.
   */
  towerBase(f: FrontFrame, edges: readonly number[], door: { bay: number; at: number } | null, o: { kind: number; stone: RGB; metal: RGB; cap: RGB; band: number }): { s0: number; s1: number; depth: number; y: number } | null {
    for (const b of [this.trim, this.fine, this.covers]) b.open((f.ax + f.bx) / 2, (f.az + f.bz) / 2);
    const w = new Front(this.trim.near, f, this.trim.far);
    const r = (k: number) => hashInts(f.seed, k, 0x7ba5e) / 4294967296;
    const H = f.y1 - f.y0;
    const { stone, metal, cap, band } = o;
    const dark = lin(GRANITE);
    const inDoor = (i: number) => door !== null && (i === door.bay || i === door.bay + 1);
    const pier = (s: number, half: number, out: number, top: number): void => {
      w.box(s - half - 0.09, s + half + 0.09, -0.05, out + 0.09, 0, 0.62, dark);
      if (o.kind === 1) this.ashlar(w, s - half, s + half, 0.62, top, -0.05, out, 2, 0.62, stone, hashInts(f.seed, Math.round(s * 10)));
      else {
        w.box(s - half, s + half, -0.05, out, 0.62, top, stone);
        // Two flutes up its face.
        for (const k of [-0.34, 0.1]) w.close.box(s + k * half * 2, s + k * half * 2 + 0.09, out, out + 0.03, 1.1, top - 0.3, mul(stone, 1.12), 'tb');
      }
      w.box(s - half - 0.08, s + half + 0.08, -0.05, out + 0.08, top - 0.32, top, cap);
    };
    if (o.kind <= 1) {
      // Giant piers under an entablature with its deep cornice.
      const top = H - 1.25;
      edges.forEach((s, i) => {
        if (!inDoor(i)) pier(Math.min(w.len - 0.35, Math.max(0.35, s)), 0.42, 0.3, top);
      });
      w.box(-0.3, w.len + 0.3, -0.05, 0.32, top, H - 0.3, stone);
      w.box(-0.4, w.len + 0.4, -0.05, 0.42, top + 0.28, top + 0.38, cap);
      w.box(-0.62, w.len + 0.62, -0.05, 0.66, H - 0.3, H + 0.02, cap);
      if (o.kind === 0) for (let s = 0.3; s < w.len - 0.3; s += 0.7) w.on(this.fine, null).box(s, s + 0.3, 0.3, 0.55, H - 0.52, H - 0.3, cap);
    } else if (o.kind === 2) {
      // Each bay's upper windows in one bronze box standing out of the stone.
      const [y0, y1] = [band + 0.55, H - 0.95];
      for (let i = 0; i + 1 < edges.length; i++) {
        const [a, b] = [edges[i]! + 0.55, edges[i + 1]! - 0.55];
        if (b - a < 1.5 || y1 - y0 < 2) continue;
        w.box(a, a + 0.22, 0, 0.55, y0, y1, metal);
        w.box(b - 0.22, b, 0, 0.55, y0, y1, metal);
        w.box(a, b, 0, 0.6, y1 - 0.02, y1 + 0.22, metal);
        w.box(a, b, 0, 0.6, y0 - 0.22, y0, metal);
      }
      edges.forEach((s, i) => {
        if (!inDoor(i)) pier(Math.min(w.len - 0.3, Math.max(0.3, s)), 0.34, 0.24, band - 0.05);
      });
      w.box(-0.45, w.len + 0.45, -0.05, 0.48, H - 0.4, H + 0.02, cap);
    } else {
      // Blades from over the shop windows past the roof, hung before the base's upper storeys.
      const [y0, y1] = [band + 0.35, H + 1.3];
      const n = Math.round(w.len / 0.95);
      for (let i = 0; i <= n; i++) {
        const s = Math.min(w.len - 0.04, Math.max(0.04, (w.len * i) / n));
        w.close.box(s - 0.045, s + 0.045, 0.12, 0.62, y0, y1, metal);
        if (i % 2 === 0) w.afar.box(s - 0.06, s + 0.06, 0.12, 0.62, y0, y1, metal);
      }
      for (const y of [y0 + 0.1, (y0 + y1) / 2, y1 - 0.4]) w.box(0, w.len, 0, 0.2, y, y + 0.16, mul(metal, 0.8));
      edges.forEach((s, i) => {
        if (!inDoor(i)) pier(Math.min(w.len - 0.3, Math.max(0.3, s)), 0.3, 0.2, band - 0.05);
      });
    }
    if (!door) return null;
    // The portal: two broad jambs and a lintel, in polished granite where the wall is pale and in pale stone where it is dark.
    const [a, b] = [edges[door.bay]!, edges[door.bay + 1]!];
    const face = stone[1] > 0.2 ? lin(0x3a3835) : lin(LIMESTONE);
    const top = Math.min(H - 0.5, Math.max(band + 2.2, H * 0.72));
    const j = 0.62;
    const out = 0.72;
    w.box(a - 0.2, a - 0.2 + j, -0.05, out, 0, top, face);
    w.box(b + 0.2 - j, b + 0.2, -0.05, out, 0, top, face);
    w.box(a - 0.2, b + 0.2, -0.05, out, top - 1.05, top, face);
    w.box(a - 0.26, b + 0.26, -0.05, out + 0.06, top, top + 0.14, cap);
    // The canopy: a deep steel tray with a lit soffit, on rods from the lintel.
    const c = w.on(this.covers);
    const y = Math.min(band - 0.75, 4.1);
    const half = Math.min((b - a) / 2 + 0.7, 4.4);
    const mid = Math.min(w.len - half, Math.max(half, (a + b) / 2));
    const deep = Math.min(3, Math.max(1.8, f.gap + 1.1));
    c.box(mid - half, mid + half, 0, deep, y, y + 0.34, mul(metal, 0.9));
    c.box(mid - half - 0.05, mid + half + 0.05, deep - 0.08, deep + 0.05, y - 0.06, y + 0.44, cap);
    w.quad([[mid - half + 0.25, 0.3, y - 0.012], [mid + half - 0.25, 0.3, y - 0.012], [mid + half - 0.25, deep - 0.3, y - 0.012], [mid - half + 0.25, deep - 0.3, y - 0.012]], [0, 0, 1, 0, 1, 1, 0, 1], lin(0xf2ead8));
    for (const s of [mid - half + 0.5, mid + half - 0.5]) {
      const [y0, y1] = [y + 0.3, Math.min(top - 0.4, y + 2.6)];
      w.close.quad([[s - 0.03, deep - 0.4, y0], [s + 0.03, deep - 0.4, y0], [s + 0.03, out, y1], [s - 0.03, out, y1]], [0, 0, 1, 0, 1, 1, 0, 1], cap);
    }
    if (r(3) < 0.4) {
      const cloth = lin(AWNINGS[Math.floor(r(4) * AWNINGS.length)]!);
      for (const s of [a + 0.3, b - 0.3]) {
        const yf = top + 0.3;
        w.close.quad([[s - 0.035, out, yf], [s + 0.035, out, yf], [s + 0.035, out + 1.9, yf + 1.7], [s - 0.035, out + 1.9, yf + 1.7]], [0, 0, 1, 0, 1, 1, 0, 1], lin(0xb8bcc0));
        const fold = (k: number, t: number): [number, number, number] => [s + 0.05 + 0.09 * Math.sin(k * 1.9 + t * 2), out + 0.55 + k * 0.32, yf + 0.5 + k * 0.29 - t * 1.75];
        for (let k = 0; k < 4; k++) w.quad([fold(k, 1), fold(k + 1, 1), fold(k + 1, 0), fold(k, 0)], [0, 0, 1, 0, 1, 1, 0, 1], mul(cloth, k % 2 ? 0.86 : 1));
      }
    }
    return { s0: mid - half, s1: mid + half, depth: deep, y };
  }

  /** A revolving door in a lobby's opening `half` m either side of `s`: a glass drum with four leaves under a steel lid. */
  private revolving(w: Front, s: number, half: number, o: number, head: number, c: RGB, kind: number, hours: number): void {
    const n = 14;
    const p = (i: number, k = 1): [number, number] => {
      const a = (i / n) * Math.PI * 2;
      return [s - Math.cos(a) * half * k, o + Math.sin(a) * half * k];
    };
    const wall = (a: readonly [number, number], b: readonly [number, number], y0: number, y1: number, col: RGB) => w.quad([[a[0], a[1], y0], [b[0], b[1], y0], [b[0], b[1], y1], [a[0], a[1], y1]], [0, 0, 1, 0, 1, 1, 0, 1], col);
    for (let i = 0; i < n / 2; i++) {
      wall(p(i), p(i + 1), head, head + 0.32, c);
      wall(p(i), p(i + 1), 0, 0.1, mul(c, 0.7));
      w.quad([[s, o, head], [...p(i + 1), head], [...p(i), head], [...p(i), head]], [0, 0, 1, 0, 1, 1, 0, 1], mul(c, 0.6));
      // Curved glass at the sides; the way in is the middle of the arc.
      if (i === 2 || i === 3 || i === 4) continue;
      const [a, b] = [p(i), p(i + 1)];
      this.glass.seed = hours;
      w.quad([[a[0], a[1], 0.1], [b[0], b[1], 0.1], [b[0], b[1], head], [a[0], a[1], head]], [a[0], 0.1, b[0], 0.1, b[0], head, a[0], head], w.behind(kind, false, 0), this.glass);
      this.glass.seed = 0;
    }
    for (const i of [0, 2, 5, 7]) {
      const [x, z] = p(i);
      w.box(x - 0.035, x + 0.035, z - 0.05, z + 0.035, 0, head, c, 'tb');
    }
    // The leaves, a little off square to the street, each a frame round its glass.
    for (const a of [0.55, 0.55 + Math.PI / 2]) {
      const [x, z] = [Math.cos(a) * half * 0.94, Math.sin(a) * half * 0.94];
      for (const [y0, y1] of [[0.06, 0.32], [1.0, 1.08], [head - 0.14, head]] as const) wall([s - x, o + z], [s + x, o - z], y0, y1, c);
      for (const k of [-1, 1]) wall([s - x * k, o + z * k], [s - x * k * 0.92, o + z * k * 0.92], 0.06, head, c);
    }
    w.box(s - 0.05, s + 0.05, o - 0.05, o + 0.05, 0, head, c, 'tb');
  }

  /**
   * A country store's timber front (country/town.ts), from wall to wall: panelled bulkheads under show windows of old
   * glass in painted bars, a row of small lights over them, a pair of half-glazed doors set back between slanting reveals
   * at `door`, all under a boarded frieze. `kind` is what the shop behind the glass sells.
   */
  countryFront(f: FrontFrame, door: number, kind: 'store' | 'guns' | 'diner' | 'saloon' | 'office', paint: RGB, trim: RGB, hours: number): KitDoorway {
    const w = this.front(f);
    const sells = windowKind({ store: 'DELI', guns: 'GUNS', diner: 'DINER', saloon: 'BAR', office: 'BAIL BONDS' }[kind]);
    const top = f.y1 - f.y0;
    const dark = mul(paint, 0.62);
    const half = 0.92;
    // As deep as a false front is thick, less its back.
    const depth = 0.34;
    const [d0, d1] = [door - half, door + half];
    const bulk = kind === 'diner' ? 0.85 : 0.68;
    const winTop = top - 0.62;
    const lights = winTop - 0.02;
    const run = (a0: number, a1: number) => {
      if (a1 - a0 < 0.6) return;
      const n = Math.max(1, Math.round((a1 - a0) / 2.3));
      const bay = (a1 - a0) / n;
      w.window = { a0, a1, bays: n };
      this.panels(w, a0, a1, 0, bulk, paint, false);
      w.box(a0, a1, -0.06, 0.16, bulk, bulk + 0.07, trim);
      this.pane(w, a0, a1, -0.08, bulk + 0.07, winTop, sells, hours, 0, false);
      this.pane(w, a0, a1, -0.08, winTop + 0.08, top - 0.1, sells, hours, 0, false);
      w.box(a0, a1, -0.1, 0.05, winTop, winTop + 0.08, trim, 'e');
      for (let i = 0; i <= n; i++) {
        const s = a0 + bay * i;
        const e = i === 0 || i === n;
        w.box(Math.max(a0, s - 0.09), Math.min(a1, s + 0.09), -0.1, 0.12, bulk + 0.07, top, trim, 'tb');
        w.close.box(Math.max(a0, s - 0.13), Math.min(a1, s + 0.13), 0, 0.17, 0, bulk, trim, 't');
        if (e) continue;
        w.close.box(s - 0.13, s + 0.13, 0.1, 0.16, top - 0.16, top, trim);
      }
      for (let i = 0; i < n; i++) {
        const s = a0 + bay * i;
        // Two bars to a window, five small lights over it.
        if (kind !== 'diner') for (const k of [1 / 3, 2 / 3]) w.close.box(s + bay * k - 0.02, s + bay * k + 0.02, -0.1, -0.02, bulk + 0.07, lights, trim, 'tb');
        for (let k = 1; k < 5; k++) w.close.box(s + (bay * k) / 5 - 0.014, s + (bay * k) / 5 + 0.014, -0.1, -0.03, winTop + 0.08, top - 0.1, trim, 'tb');
      }
    };
    run(0.05, d0 - 0.12);
    run(d1 + 0.12, w.len - 0.05);
    // The doors, set back, in a boarded recess.
    for (const [a, b] of [[d0 - 0.12, d0], [d1, d1 + 0.12]] as const) {
      w.box(a, b, -depth, 0.14, 0, top, trim, 't');
    }
    w.box(d0, d1, -depth, 0.1, -0.02, 0.09, lin(0x6a5a47), 'e');
    w.quad([[d0, -depth, winTop + 0.3], [d1, -depth, winTop + 0.3], [d1, 0, winTop + 0.3], [d0, 0, winTop + 0.3]], [0, 0, 1, 0, 1, 1, 0, 1], mul(trim, 0.7));
    w.box(d0, d1, -0.06, 0.1, winTop + 0.3, top, paint, 'e');
    const head = 2.28;
    this.pane(w, d0, d1, -depth + 0.02, head + 0.08, winTop + 0.3, sells, hours, 0, false);
    w.box(d0, d1, -depth, -depth + 0.09, head, head + 0.08, trim, 'et');
    for (const [a, b] of [[d0, door], [door, d1]] as const) {
      this.pane(w, a + 0.1, b - 0.1, -depth + 0.02, 1.02, head - 0.12, sells, hours, 0, false);
      for (const [s0, s1, y0, y1] of [[a, a + 0.11, 0.09, head], [b - 0.11, b, 0.09, head], [a, b, head - 0.13, head], [a, b, 0.88, 1.03], [a, b, 0.09, 0.32]] as const) w.box(s0, s1, -depth, -depth + 0.07, y0, y1, dark, 'e');
      w.box(a + 0.1, b - 0.1, -depth, -depth + 0.03, 0.32, 0.88, mul(dark, 0.8), 'e');
      const pull = a === d0 ? b - 0.06 : a + 0.06;
      w.close.box(pull - 0.015, pull + 0.015, -depth + 0.07, -depth + 0.12, 0.98, 1.3, lin(0x9c7a3a));
    }
    // The frieze over it all, in boards.
    w.box(0, w.len, -0.05, 0.1, top - 0.1, top + 0.26, paint);
    w.box(-0.06, w.len + 0.06, -0.05, 0.2, top + 0.26, top + 0.36, trim);
    const [dx, , dz] = w.at(door, 0, 0);
    return { x: dx, z: dz, w: 2 * half, top: f.y0 + winTop, depth };
  }

  /** A lobby's front: tall panes in dark metal between stone, doors where `door` is its place along the wall (`turning`: a revolving one). */
  lobby(f: FrontFrame, door: number | null, hours: number, building: number, turning = false): KitDoorway | null {
    const w = this.front(f);
    const kind = LOBBY_KINDS[hashInts(building, 0x10bc) % 2]!;
    const r = (k: number) => hashInts(f.seed, k, 0x10bb) / 4294967296;
    const band = f.y1 - f.y0;
    const metal = lin(r(1) < 0.5 ? 0x232425 : 0x5a4a34);
    const stone = lin(STONE[Math.floor(r(2) * STONE.length)]!);
    const top = band - 0.62;
    const m = 0.16;
    w.box(m, w.len - m, -0.05, 0.07, top, band - 0.1, stone);
    w.box(m, w.len - m, -0.05, 0.1, top - 0.03, top + 0.05, metal);
    const pane = (s0: number, s1: number, o: number, y0: number, y1: number) => this.pane(w, s0, s1, o, y0, y1, kind, -hours - 1, 0, r(4) < 0.5);
    const run = (a0: number, a1: number) => {
      if (a1 - a0 < 0.2) return;
      w.box(a0, a1, -0.05, 0.08, 0, 0.34, mul(stone, 0.8), 'e');
      pane(a0, a1, -0.04, 0.34, top);
      const n = Math.max(1, Math.round((a1 - a0) / 1.5));
      for (let i = 0; i <= n; i++) {
        const s = a0 + ((a1 - a0) * i) / n;
        w.box(Math.max(a0, s - 0.03), Math.min(a1, s + 0.03), -0.08, 0.08, 0.34, top, metal, 'tb');
      }
      w.box(a0, a1, -0.08, 0.05, 2.5, 2.57, metal, 'et');
    };
    if (door === null) {
      run(m, w.len - m);
      return null;
    }
    const half = turning ? 1.2 : 0.95;
    const depth = turning ? 1.1 : 0.6;
    run(m, door - half - 0.25);
    run(door + half + 0.25, w.len - m);
    for (const s of [door - half - 0.25, door + half]) w.box(s, s + 0.25, -depth, 0.1, 0, top, stone);
    w.quad([[door - half, -depth, top], [door + half, -depth, top], [door + half, 0, top], [door - half, 0, top]], [0, 0, 1, 0, 1, 1, 0, 1], lin(0x9a958a));
    w.box(door - half, door + half, -depth, 0, -0.02, 0.015, lin(0x3f3c38));
    pane(door - half, door + half, -depth + 0.02, 2.5, top);
    w.box(door - half, door + half, -depth, -depth + 0.08, 2.42, 2.5, metal);
    if (turning) {
      pane(door - half, door + half, -depth + 0.02, 0, 2.42);
      this.revolving(w, door, 1.08, -0.02, 2.36, mul(metal, 1.6), kind, -hours - 1);
    } else {
      this.door(w, door - half, door, -depth, 0, 2.42, metal, kind, -hours - 1);
      this.door(w, door, door + half, -depth, 0, 2.42, metal, kind, -hours - 1);
    }
    const [dx, , dz] = w.at(door, 0, 0);
    return { x: dx, z: dz, w: 2 * half, top: f.y0 + top, depth };
  }

  /** Dressed stone in courses, each block standing a little proud of its joints, `out` from the wall. */
  private ashlar(w: Front, s0: number, s1: number, y0: number, y1: number, back: number, out: number, block: number, course: number, c: RGB, seed: number): void {
    const joint = 0.022;
    w.close.box(s0, s1, back, out - joint, y0, y1, mul(c, 0.5));
    w.afar.box(s0, s1, back, out, y0, y1, mul(c, 0.96));
    const rows = Math.max(1, Math.round((y1 - y0) / course));
    const h = (y1 - y0) / rows;
    const n = Math.max(1, Math.round((s1 - s0) / block));
    const d = (s1 - s0) / n;
    for (let j = 0; j < rows; j++) {
      // Courses break joint; a lone block fills its pier.
      const half = n > 1 && j % 2 === 1 ? 0.5 : 0;
      for (let i = -half; i < n; i++) {
        const a = Math.max(s0, s0 + i * d) + joint / 2;
        const b = Math.min(s1, s0 + (i + 1) * d) - joint / 2;
        const tone = 0.9 + 0.2 * (hashInts(seed, j, Math.round(i * 2), 0xa511) / 4294967296);
        w.close.box(a, b, out - joint, out, y0 + j * h + joint / 2, y0 + (j + 1) * h - joint / 2, mul(c, tone));
      }
    }
  }

  /** A fluted half column standing `o` out from the wall, on a base and under a capital. */
  private column(w: Front, s: number, o: number, r: number, y0: number, y1: number, c: RGB): void {
    w.box(s - r * 1.4, s + r * 1.4, -0.1, o + r * 1.4, y0, y0 + 0.14, c);
    w.box(s - r * 1.22, s + r * 1.22, -0.1, o + r * 1.22, y0 + 0.14, y0 + 0.24, c);
    w.box(s - r * 1.35, s + r * 1.35, -0.1, o + r * 1.35, y1 - 0.14, y1, c);
    w.box(s - r * 1.12, s + r * 1.12, -0.1, o + r * 1.12, y1 - 0.26, y1 - 0.14, c);
    const n = 24;
    const p = (i: number, y: number, taper: number): [number, number, number] => {
      const a = -Math.PI * 0.12 + (Math.PI * 1.24 * i) / n;
      const q = r * taper * (i % 2 ? 0.93 : 1);
      return [s - Math.cos(a) * q, o + Math.sin(a) * q, y];
    };
    w.afar.box(s - r * 0.92, s + r * 0.92, -0.1, o + r * 0.92, y0 + 0.24, y1 - 0.26, c);
    for (let i = 0; i < n; i++) w.close.quad([p(i, y0 + 0.24, 1), p(i + 1, y0 + 0.24, 1), p(i + 1, y1 - 0.26, 0.86), p(i, y1 - 0.26, 0.86)], [0, 0, 1, 0, 1, 1, 0, 1], c);
  }

  /** The steel door from the bank's back corridor to its loading bay: hung on its right as seen from the street, into the corridor. */
  bankBack(place: Place<'bank'>): void {
    const own = this.places.find((p) => p.place === place);
    if (!own) return;
    const { back, d } = place.plan;
    const { x, z } = place.at(back.x + back.half, d - 0.07);
    const door: FrontDoor = { leaf: new GeoBuilder(true), glass: new GeoBuilder(true, true), hinge: { x, z }, turn: -1, way: 1 };
    const w = 2 * back.half - 0.01;
    const uv = { kind: 'world', scale: 1 } as const;
    const paint = lin(0x5a6266);
    door.leaf.box(-w, 0.01, -0.025, 0, back.h - 0.01, 0.025, { uv, color: paint, bottom: true });
    // A kick plate and the bar one pushes, inside; a plate with a pull outside.
    door.leaf.box(-w + 0.04, 0.03, -0.03, -0.04, 0.3, 0.03, { uv, color: lin(0x8b9093) });
    door.leaf.box(-w + 0.1, 0.98, 0.03, -0.1, 1.05, 0.085, { uv, color: lin(0xa8adb0), bottom: true });
    door.leaf.box(-w + 0.06, 0.95, -0.075, -w + 0.1, 1.25, -0.03, { uv, color: lin(0xa8adb0), bottom: true });
    own.doors.push(door);
  }

  /**
   * One bay of the bank's ground floor: rusticated limestone piers on a granite plinth, a tall bronze window set deep
   * between them; or, where `door` is its place along the wall, bronze doors between fluted columns. With `place`, one sees
   * the hall behind it through this bay.
   */
  bank(f: FrontFrame, door: number | null, place?: Place<'bank'>): KitDoorway | null {
    const w = this.front(f, !!place);
    let own = place && this.places.find((p) => p.place === place);
    if (place && !own) this.places.push((own = { place, far: new GeoBuilder(true, true), near: new GeoBuilder(true, true), doors: [] }));
    const fine = w.on(this.fine, null);
    const band = f.y1 - f.y0;
    const hours = packHours(BANK_HOURS);
    const stone = lin(LIMESTONE);
    const bronze = lin(BRONZE);
    const granite = lin(GRANITE);
    const top = band - 0.62;
    const pier = 0.7;
    const back = -0.34;
    const pane = (s0: number, s1: number, o: number, y0: number, y1: number) => {
      for (const g of own ? [own.far, own.near] : [this.glass]) this.pane(w, s0, s1, o, y0, y1, BANK_KIND, hours, 0, false, g);
    };
    // Piers, their plinths, and the plain architrave over the bay.
    for (const [k, s0, s1] of [[0, 0, pier], [1, w.len - pier, w.len]] as const) {
      this.ashlar(w, s0, s1, 0.62, top, back, BANK_FACE, 2, 0.5, stone, hashInts(f.seed, k));
      w.box(s0, s1, back, BANK_FACE + 0.05, 0, 0.62, granite);
    }
    w.box(0, w.len, back, BANK_FACE - 0.03, top, band, stone, 'e');
    w.box(0, w.len, 0, BANK_FACE + 0.02, top + 0.3, top + 0.36, stone, 'e');
    const window = (a0: number, a1: number): void => {
      const o = -0.24;
      w.box(a0, a1, back, BANK_FACE + 0.02, 0, 0.62, granite, 'e');
      w.box(a0, a1, back, BANK_FACE + 0.06, 0.62, 0.72, stone, 'e');
      // Bronze panels under the glass, the frame, its mullions and a transom rail.
      w.box(a0, a1, o - 0.05, o + 0.05, 0.72, 1.12, bronze, 'e');
      pane(a0, a1, o, 1.12, top);
      const n = Math.max(1, Math.round((a1 - a0) / 1.15));
      for (let i = 0; i <= n; i++) {
        const s = a0 + ((a1 - a0) * i) / n;
        const half = i === 0 || i === n ? 0.07 : 0.035;
        w.box(Math.max(a0, s - half), Math.min(a1, s + half), o - 0.04, o + 0.08, 1.12, top, bronze, 'tb');
        if (i < n) {
          const e = a0 + ((a1 - a0) * (i + 1)) / n;
          fine.box(s + 0.12, e - 0.12, o, o + 0.075, 0.79, 1.05, mul(bronze, 1.5));
        }
      }
      w.box(a0, a1, o - 0.04, o + 0.07, top - 0.95, top - 0.86, bronze, 'et');
      w.box(a0, a1, o - 0.04, o + 0.07, top - 0.08, top, bronze, 'et');
      // A keystone over the middle.
      const mid = (a0 + a1) / 2;
      w.box(mid - 0.16, mid + 0.16, 0, BANK_FACE + 0.1, top - 0.02, top + 0.42, mul(stone, 1.06));
    };
    if (door === null) {
      window(pier, w.len - pier);
      return null;
    }
    const half = 1.05;
    const depth = 0.7;
    const col = half + 0.42;
    const floor = BANK_STEP_TOP;
    const head = floor + 2.55;
    // Side windows where the bay leaves room for them, else plain stone.
    for (const [a0, a1] of [[pier, door - col - 0.42], [door + col + 0.42, w.len - pier]] as const) {
      if (a1 - a0 > 0.75) window(a0, a1);
      else if (a1 > a0) this.ashlar(w, a0, a1, 0, top, back, BANK_FACE - 0.06, 2, 0.5, stone, f.seed);
    }
    for (const k of [-1, 1]) {
      const c = door + k * col;
      w.box(c - 0.42, c + 0.42, -depth, 0.02, 0, top, stone);
      this.column(w, c, 0.1, 0.27, floor, top, stone);
      // A bronze lantern on the jamb between the column and the doors.
      const l = door + k * (half - 0.02);
      w.box(l - 0.1, l + 0.1, 0.02, 0.24, floor + 1.95, floor + 2.0, bronze);
      w.box(l - 0.12, l + 0.12, 0.0, 0.26, floor + 2.42, floor + 2.5, bronze);
      // Lit all night, when the hall is dark.
      this.signs.seed = packHours(ALWAYS_OPEN);
      const uv = signUv(0, 1, 9);
      const u = uv[0]! + 0.006;
      w.quad([[l - 0.08, 0.22, floor + 2.0], [l + 0.08, 0.22, floor + 2.0], [l + 0.08, 0.22, floor + 2.42], [l - 0.08, 0.22, floor + 2.42]], [u, uv[1]! + 0.004, u + 0.004, uv[1]! + 0.004, u + 0.004, uv[5]! - 0.004, u, uv[5]! - 0.004], [1, 0.5, 0], this.signs);
      this.signs.seed = 0;
    }
    w.box(door - half, door + half, -depth, 0, -0.02, floor, lin(0x6f6a61), 'e');
    w.quad([[door - half, -depth, top], [door + half, -depth, top], [door + half, 0, top], [door - half, 0, top]], [0, 0, 1, 0, 1, 1, 0, 1], mul(stone, 0.9));
    pane(door - half, door + half, -depth + 0.04, head + 0.12, top);
    w.box(door - half, door + half, -depth, -depth + 0.14, head, head + 0.14, bronze, 'e');
    for (const s of [door - 0.36, door + 0.36]) w.box(s - 0.025, s + 0.025, -depth, -depth + 0.09, head + 0.14, top, bronze, 'tb');
    if (own) {
      this.pane(w, door - half, door + half, -depth + 0.02, floor + 0.02, head, BANK_KIND, hours, 0, false, own.far);
      for (const turn of [-1, 1] as const) {
        const [x, , z] = w.at(door + turn * half, -depth + 0.05, 0);
        this.leaf(own, { x, z }, half - 0.004, mul(bronze, 1.4), head - floor, turn);
      }
    } else {
      this.door(w, door - half, door, -depth, floor, head, mul(bronze, 1.4), BANK_KIND, hours);
      this.door(w, door, door + half, -depth, floor, head, mul(bronze, 1.4), BANK_KIND, hours);
    }
    const [dx, , dz] = w.at(door, 0, 0);
    return { x: dx, z: dz, w: 2 * half, top: f.y0 + top, depth };
  }

  /**
   * The stone storey over the bank's ground floor along one street wall (`f` from its ground floor's top): a deep cornice
   * on dentils, coursed blocks with a smooth frieze for the name (its middle and half width along the wall), a second cornice.
   */
  bankAttic(f: FrontFrame, frieze: { at: number; half: number } | null): void {
    const w = this.front(f);
    const fine = w.on(this.fine, null);
    const stone = lin(LIMESTONE);
    const e = BANK_FACE;
    const h = BANK_ATTIC;
    for (const [out, y0, y1] of [[0.3, 0, 0.12], [0.5, 0.2, 0.34], [0.58, 0.34, 0.42], [0.3, h - 0.5, h - 0.38], [0.46, h - 0.3, h - 0.12], [0.52, h - 0.12, h - 0.04]] as const) w.box(-out, w.len + out, -0.02, out, y0, y1, stone);
    w.box(-e, w.len + e, -0.02, e + 0.04, 0.12, 0.2, stone);
    w.box(-e, w.len + e, -0.02, e + 0.04, h - 0.38, h - 0.3, stone);
    for (let s = 0; s < w.len; s += 0.26) fine.box(s, s + 0.14, e, 0.42, 0.1, 0.2, stone);
    const y0 = 0.42;
    const y1 = h - 0.5;
    if (!frieze) {
      this.ashlar(w, -e, w.len + e, y0, y1, -0.02, e, 1.25, 0.56, stone, f.seed);
      return;
    }
    const a = Math.max(0.9, frieze.at - frieze.half);
    const b = Math.min(w.len - 0.9, frieze.at + frieze.half);
    this.ashlar(w, -e, a, y0, y1, -0.02, e, 1.25, 0.56, stone, f.seed);
    this.ashlar(w, b, w.len + e, y0, y1, -0.02, e, 1.25, 0.56, stone, f.seed + 1);
    w.box(a, b, -0.02, e - 0.05, y0, y1, mul(stone, 1.04));
    for (const [s0, s1, q0, q1] of [[a, b, y0, y0 + 0.14], [a, b, y1 - 0.14, y1], [a, a + 0.14, y0 + 0.14, y1 - 0.14], [b - 0.14, b, y0 + 0.14, y1 - 0.14]] as const) w.box(s0, s1, 0, e + 0.03, q0, q1, stone);
  }

  /** A house's front door at `s`, over a step `sill` high: a panelled door in a white surround under a small transom. */
  houseDoor(f: FrontFrame, s: number, sill: number): void {
    const w = this.front(f);
    const r = (k: number) => hashInts(f.seed, k, 0xd00f) / 4294967296;
    const white = lin(0xb9b5aa);
    const c = lin(HOUSE_DOORS[Math.floor(r(1) * HOUSE_DOORS.length)]!);
    const h = 0.47;
    const top = sill + 2.06;
    w.box(s - h - 0.14, s - h, -0.05, 0.07, sill, top + 0.36, white);
    w.box(s + h, s + h + 0.14, -0.05, 0.07, sill, top + 0.36, white);
    w.box(s - h - 0.2, s + h + 0.2, -0.05, 0.12, top + 0.34, top + 0.46, white);
    w.box(s - h, s + h, -0.05, 0.05, top, top + 0.05, white);
    w.box(s - h, s + h, -0.05, 0.1, sill - 0.02, sill + 0.03, lin(0x6d6a64));
    w.face(s - h, s + h, 0.012, sill, top, c);
    // Two tall panels over two short ones, in raised mouldings.
    for (const [a, b] of [[-h + 0.1, -0.05], [0.05, h - 0.1]] as const) for (const [y0, y1] of [[0.2, 0.8], [0.98, 1.9]] as const) {
      w.on(this.fine, null).box(s + a, s + b, 0, 0.03, sill + y0, sill + y1, mul(c, 1.1));
      w.on(this.fine, null).box(s + a + 0.04, s + b - 0.04, 0, 0.036, sill + y0 + 0.04, sill + y1 - 0.04, mul(c, 0.86));
    }
    w.box(s + h - 0.09, s + h - 0.05, 0.01, 0.07, sill + 0.94, sill + 1.06, lin(0x9c8550));
    w.face(s - h, s + h, 0.012, top + 0.05, top + 0.34, lin(0x20262a));
  }

  /** The front of the player's flat in its house's wall: a sash window with its reveals, a panelled door one can open. */
  home(f: FrontFrame, place: Place<'flat'>): void {
    const w = this.front(f, true);
    const own: PlaceFront = { place, far: new GeoBuilder(true, true), near: new GeoBuilder(true, true), doors: [] };
    const { door, pane, front, bays } = { ...place.plan, bays: place.plan.front.bays };
    const s = place.spec.run![0] + SIDE_WALL;
    const white = lin(0xb9b5aa);
    const paint = lin(HOUSE_DOORS[Math.floor((hashInts(f.seed, 1, 0xd00f) / 4294967296) * HOUSE_DOORS.length)]!);
    const [w0, w1] = [s + pane![0], s + pane![1]];
    const { bulk, top } = front;
    for (const g of [own.far, own.near]) this.pane(w, w0, w1, -0.07, bulk, top, HOME_KIND, packHours(ALWAYS_OPEN), 0, false, g);
    // Casing on the wall, reveals and a sill, then the sashes and the bars between the panes.
    for (const [a, b] of [[w0 - 0.1, w0], [w1, w1 + 0.1]] as const) w.box(a, b, -0.02, 0.04, bulk - 0.02, top + 0.1, white);
    w.box(w0 - 0.14, w1 + 0.14, -0.02, 0.06, top, top + 0.12, white);
    w.box(w0 - 0.15, w1 + 0.15, -0.12, 0.11, bulk - 0.06, bulk, white);
    for (const a of [w0, w1]) w.quad([[a, -0.12, bulk], [a, 0, bulk], [a, 0, top], [a, -0.12, top]], [0, 0, 1, 0, 1, 1, 0, 1], mul(white, 0.85));
    w.quad([[w0, -0.12, top], [w1, -0.12, top], [w1, 0, top], [w0, 0, top]], [0, 0, 1, 0, 1, 1, 0, 1], mul(white, 0.8));
    for (let i = 0; i <= bays; i++) {
      const c = w0 + ((w1 - w0) * i) / bays;
      const half = i === 0 || i === bays ? 0.05 : 0.035;
      w.box(Math.max(w0, c - half), Math.min(w1, c + half), -0.09, -0.03, bulk, top, white, 'tb');
    }
    const mid = (bulk + top) / 2;
    for (const [a, b] of [[bulk, bulk + 0.06], [mid - 0.025, mid + 0.025], [top - 0.05, top]] as const) w.box(w0, w1, -0.09, -0.035, a, b, white, 'e');
    // The doorway: casing, reveals, the threshold; the door itself is placeView.ts's, and far off a panel in its place.
    const [d0, d1] = [s + door.x - door.half, s + door.x + door.half];
    for (const [a, b] of [[d0 - 0.12, d0], [d1, d1 + 0.12]] as const) w.box(a, b, -0.02, 0.05, 0, DOOR_H + 0.1, white);
    w.box(d0 - 0.16, d1 + 0.16, -0.02, 0.09, DOOR_H, DOOR_H + 0.14, white);
    for (const a of [d0, d1]) w.quad([[a, -0.12, 0], [a, 0, 0], [a, 0, DOOR_H], [a, -0.12, DOOR_H]], [0, 0, 1, 0, 1, 1, 0, 1], mul(white, 0.85));
    w.quad([[d0, -0.12, DOOR_H], [d1, -0.12, DOOR_H], [d1, 0, DOOR_H], [d0, 0, DOOR_H]], [0, 0, 1, 0, 1, 1, 0, 1], mul(white, 0.8));
    w.box(d0, d1, -0.12, 0.05, -0.02, 0.015, lin(0x6d6a64), 'e');
    w.afar.face(d0, d1, -0.1, 0, DOOR_H, paint);
    const [x, , z] = w.at(d1, -0.06, 0);
    this.houseLeaf(own, { x, z }, d1 - d0, paint);
    this.places.push(own);
  }

  /** A house's door hung from its right as seen from the street, `len` wide: two tall panels over two short ones, on both its faces. */
  private houseLeaf(own: PlaceFront, hinge: { x: number; z: number }, len: number, c: RGB): void {
    const door: FrontDoor = { leaf: new GeoBuilder(true), glass: new GeoBuilder(true, true), hinge, turn: 1, way: 0 };
    own.doors.push(door);
    const box = (a: number, b: number, y0: number, y1: number, z0: number, z1: number, color: RGB) => door.leaf.box(-b, y0, z0, -a, y1, z1, { uv: { kind: 'unit' }, color, bottom: true });
    box(0.008, len - 0.008, 0.02, DOOR_H - 0.01, -0.02, 0.02, c);
    for (const k of [-1, 1]) {
      for (const [a, b] of [[0.1, len / 2 - 0.05], [len / 2 + 0.05, len - 0.1]] as const) {
        for (const [y0, y1] of [[0.2, 0.82], [1.0, DOOR_H - 0.16]] as const) {
          box(a, b, y0, y1, Math.min(0, k * 0.027), Math.max(0, k * 0.027), mul(c, 1.12));
          box(a + 0.04, b - 0.04, y0 + 0.04, y1 - 0.04, Math.min(0, k * 0.03), Math.max(0, k * 0.03), mul(c, 0.86));
        }
      }
      box(len - 0.11, len - 0.06, 0.96, 1.01, Math.min(0, k * 0.075), Math.max(0, k * 0.075), lin(0x9c8550));
    }
  }

  /** A loading bay's roller shutter from `s0` to `s1`, `h` high: slats in guides under a housing, a dented foot rail, bollards. */
  rollerDoor(f: FrontFrame, s0: number, s1: number, h: number): void {
    const w = this.front(f);
    const r = (k: number) => hashInts(f.seed, k, 0x4011) / 4294967296;
    const c = lin(SHUTTERS[Math.floor(r(1) * SHUTTERS.length)]!);
    const frame = lin(0x3a3d3e);
    const n = Math.round(h / 0.11);
    for (let i = 0; i < n; i++) {
      const y0 = (h * i) / n;
      const y1 = (h * (i + 1)) / n;
      const mid = y0 + (y1 - y0) * 0.62;
      const t = mul(c, 0.94 + 0.12 * r(20 + i));
      w.close.quad([[s0, 0.02, y0], [s1, 0.02, y0], [s1, 0.045, mid], [s0, 0.045, mid]], [0, 0, 1, 0, 1, 1, 0, 1], t);
      w.close.quad([[s0, 0.045, mid], [s1, 0.045, mid], [s1, 0.015, y1], [s0, 0.015, y1]], [0, 0, 1, 0, 1, 1, 0, 1], mul(t, 0.8));
    }
    w.afar.face(s0, s1, 0.035, 0, h, mul(c, 0.92));
    w.box(s0, s1, 0, 0.06, 0, 0.12, mul(frame, 1.4));
    for (const s of [s0 - 0.12, s1]) w.box(s, s + 0.12, -0.05, 0.1, 0, h + 0.1, frame);
    w.box(s0 - 0.15, s1 + 0.15, -0.05, 0.36, h, h + 0.4, mul(frame, 1.2));
    for (const s of [s0 - 0.3, s1 + 0.3]) w.box(s - 0.07, s + 0.07, 0.35, 0.49, -0.02, 0.95, lin(0x9a7a22));
  }

  /** A pane over [s0, s1] by [y0, y1], `o` out from the wall. `hours` is packed, or -1 - seed for a lobby. */
  private pane(w: Front, s0: number, s1: number, o: number, y0: number, y1: number, kind: number, hours: number, shut: number, flip: boolean, glass = this.glass): void {
    glass.seed = hours;
    w.quad([[s0, o, y0], [s1, o, y0], [s1, o, y1], [s0, o, y1]], [s0, y0, s1, y0, s1, y1, s0, y1], w.behind(kind, flip, shut), glass);
    glass.seed = 0;
  }

  /**
   * The leaf of a room's door, `len` wide, hung from its right as seen from the street, or from its left (`turn` -1): stiles,
   * rails, a kick plate, a push bar.
   */
  private leaf(own: PlaceFront, hinge: { x: number; z: number }, len: number, c: RGB, top = DOOR_H, turn: 1 | -1 = 1): void {
    const door: FrontDoor = { leaf: new GeoBuilder(true), glass: new GeoBuilder(true, true), hinge, turn, way: 0 };
    own.doors.push(door);
    const h = top - 0.02;
    const st = 0.085;
    const uv = { kind: 'unit' } as const;
    const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: RGB) => door.leaf.box(turn > 0 ? -x1 : x0, y0, z0, turn > 0 ? -x0 : x1, y1, z1, { uv, color, bottom: true });
    box(0.01, st, 0.02, h, -0.022, 0.022, c);
    box(len - st, len - 0.01, 0.02, h, -0.022, 0.022, c);
    box(st, len - st, h - 0.1, h, -0.022, 0.022, c);
    box(st, len - st, 0.02, 0.26, -0.022, 0.022, c);
    for (const s of [-1, 1]) {
      box(0.03, len - 0.03, 0.04, 0.23, s * 0.024 - 0.002, s * 0.024 + 0.002, lin(0x8b8a86));
      box(st, len - st, 1.0, 1.04, s * 0.06 - 0.012, s * 0.06 + 0.012, lin(0x9a9a98));
    }
    const [g0, g1] = turn > 0 ? [st - len, -st] : [st, len - st];
    door.glass.seed = 48;
    door.glass.quad(g0, 0.26, 0, g1, 0.26, 0, g1, h - 0.1, 0, g0, h - 0.1, 0, [st, 0.26, len - st, 0.26, len - st, h - 0.1, st, h - 0.1], [len, 0, 0]);
    door.glass.seed = 0;
  }

  /** A glazed door leaf standing at `o`: stiles, rails, a kick plate and a pull. */
  private door(w: Front, s0: number, s1: number, o: number, y0: number, y1: number, c: RGB, kind: number, hours: number): void {
    const st = 0.09;
    const f = o + 0.06;
    w.box(s0, s0 + st, o, f, y0, y1, c, 'tb');
    w.box(s1 - st, s1, o, f, y0, y1, c, 'tb');
    w.box(s0 + st, s1 - st, o, f, y1 - 0.12, y1, c, 'et');
    w.box(s0 + st, s1 - st, o, f, y0, y0 + 0.28, c, 'eb');
    w.box(s0 + st, s1 - st, o, f, y0 + 0.98, y0 + 1.06, c, 'e');
    w.face(s0 + 0.05, s1 - 0.05, f + 0.004, y0 + 0.04, y0 + 0.24, lin(0x8b8a86));
    w.on(this.fine, null).box(s1 - st - 0.02, s1 - st + 0.015, f, f + 0.06, y0 + 0.85, y0 + 1.3, lin(0x9a9a98));
    this.pane(w, s0 + st, s1 - st, o + 0.03, y0 + 0.28, y1 - 0.12, kind, hours, 0, false);
  }

  /** A bulkhead's face: raised panels between stiles, or plain metal sheet. */
  private panels(w: Front, s0: number, s1: number, y0: number, y1: number, c: RGB, plain: boolean): void {
    w.face(s0, s1, -0.02, y0, y1, mul(c, 0.8));
    w.box(s0, s1, -0.03, 0.05, y0, y0 + 0.12, mul(c, 0.75));
    if (plain) {
      w.box(s0, s1, -0.03, 0.02, y0 + 0.12, y1, c);
      return;
    }
    w.box(s0, s1, -0.03, 0.03, y1 - 0.07, y1, c, 'et');
    const n = Math.max(1, Math.round((s1 - s0) / 0.95));
    for (let i = 0; i <= n; i++) {
      const s = s0 + ((s1 - s0) * i) / n;
      w.box(Math.max(s0, s - 0.05), Math.min(s1, s + 0.05), -0.03, 0.03, y0 + 0.12, y1 - 0.07, c, 'tb');
      if (i < n) w.on(this.fine, null).box(s + 0.13, s + (s1 - s0) / n - 0.13, -0.03, 0.012, y0 + 0.2, y1 - 0.14, mul(c, 0.94));
    }
  }

  /**
   * A fabric awning: cloth stretched over arms from the wall, sagging between them, with a scalloped or straight valance and
   * a frame seen from beneath; or a shallow metal canopy.
   */
  private awning(front: Front, s0: number, s1: number, top: number, depth: number, kind: 'cloth' | 'striped' | 'metal', c: RGB, r: number): number {
    const w = front.on(this.covers);
    const iron = lin(DARK_METAL);
    if (kind === 'metal') {
      w.box(s0, s1, 0, depth, top - 0.2, top - 0.06, mul(iron, 1.2));
      for (const s of [s0 + 0.4, s1 - 0.4]) w.quad([[s, 0, top + 0.5], [s, depth - 0.1, top - 0.08], [s + 0.025, depth - 0.1, top - 0.05], [s + 0.025, 0, top + 0.53]], [0, 0, 1, 0, 1, 1, 0, 1], iron);
      return top - 0.2;
    }
    const drop = 0.55 + 0.2 * r;
    const val = 0.2 + 0.05 * r;
    const arms = Math.max(2, Math.round((s1 - s0) / 1.7));
    const nx = arms * 4;
    const nz = 3;
    const pale = lin(CANVAS_PALE);
    const y = (i: number, j: number): number => {
      const u = (i % 4) / 4;
      const v = j / nz;
      return top - drop * v - 0.035 * Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(v * 1.15, 1)) - 0.02 * Math.sin(Math.PI * v);
    };
    const P = (i: number, j: number): [number, number, number] => [s0 + ((s1 - s0) * i) / nx, (depth * j) / nz, y(i, j)];
    const uv = [0, 0, 1, 0, 1, 1, 0, 1];
    for (let i = 0; i < nx; i++) {
      const col = kind === 'striped' && Math.floor(i / 2) % 2 === 1 ? pale : c;
      for (let j = 0; j < nz; j++) w.close.quad([P(i, j + 1), P(i + 1, j + 1), P(i + 1, j), P(i, j)], uv, col);
      const [a, , ya] = P(i, nz);
      const [b, , yb] = P(i + 1, nz);
      const low = (q: number) => 0.03 * Math.abs(Math.sin((q / 2) * Math.PI));
      w.close.quad([[a, depth, ya - val + low(i)], [b, depth, yb - val + low(i + 1)], [b, depth, yb], [a, depth, ya]], uv, mul(col, 0.94));
    }
    // Far off, the cloth hangs flat, in one piece or by its stripes.
    const strips = kind === 'striped' ? nx / 2 : 1;
    for (let i = 0; i < strips; i++) {
      const a = s0 + ((s1 - s0) * i) / strips;
      const b = s0 + ((s1 - s0) * (i + 1)) / strips;
      const col = i % 2 === 1 ? pale : c;
      w.afar.quad([[a, depth, top - drop], [b, depth, top - drop], [b, 0, top], [a, 0, top]], uv, col);
      w.afar.quad([[a, depth, top - drop - val + 0.02], [b, depth, top - drop - val + 0.02], [b, depth, top - drop], [a, depth, top - drop]], uv, mul(col, 0.94));
    }
    for (const s of [s0, s1]) {
      const q: Array<[number, number, number]> = [[s, 0, top - drop * 0.8], [s, depth, top - drop - 0.02], [s, depth, top - drop], [s, 0, top]];
      w.quad(q, uv, mul(c, 0.9));
    }
    for (let a = 0; a <= arms; a++) {
      const s = Math.min(s1 - 0.03, Math.max(s0 + 0.03, s0 + ((s1 - s0) * a) / arms));
      w.close.quad([[s, 0.01, top - drop - 0.25], [s, depth - 0.02, top - drop - 0.03], [s, depth - 0.02, top - drop], [s, 0.01, top - drop - 0.21]], uv, iron);
    }
    w.box(s0, s1, depth - 0.035, depth - 0.01, top - drop - 0.03, top - drop, iron);
    if (kind === 'cloth') w.close.face(s0, s1, depth + 0.003, top - drop - val + 0.044, top - drop - val + 0.063, pale);
    return top - drop - val;
  }
}

// --- signboards -------------------------------------------------------------------------------------------------

const SIGN_KINDS = 3;
const SIGN_W = 1024;
const SIGN_H = 104;
const SIGN_COLS = 2;
const BOARD_ROWS = Math.ceil((SHOPS.length * SIGN_KINDS) / SIGN_COLS);
const BLADE_ROW = BOARD_ROWS + 3;
const SIGN_ROWS = BLADE_ROW + 5;
const BLADE_W = Math.floor(SIGN_W * SIGN_COLS / SHOPS.length);

function bladeFace(i: number): number[] {
  const l = (i * BLADE_W + 3) / (SIGN_W * SIGN_COLS);
  const r = ((i + 1) * BLADE_W - 3) / (SIGN_W * SIGN_COLS);
  const b = 3 / (SIGN_ROWS * SIGN_H);
  const t = 5 / SIGN_ROWS - b;
  return [l,b,r,b,r,t,l,t];
}

/** Vertical porcelain cabinet with a bent neon border and an arrow pointing to the entrance below. */
function paintBlade(m: CanvasRenderingContext2D, i: number, name: string, tube: string): void {
  const word = name === 'LAUNDROMAT' ? 'WASH' : name === 'PHARMACY' ? 'RX' : name;
  m.save();
  m.translate(i * BLADE_W, BLADE_ROW * SIGN_H);
  m.fillStyle = '#161824';
  m.fillRect(0, 0, BLADE_W, 520);
  m.translate(BLADE_W / 2, 0);
  m.strokeStyle = tube;
  m.lineWidth = 5;
  m.shadowColor = tube;
  m.shadowBlur = 8;
  m.strokeRect(-43, 12, 86, 496);
  m.textAlign = 'center';
  m.textBaseline = 'middle';
  const pitch = 355 / word.length;
  m.font = '900 ' + Math.min(88, pitch) + 'px Arial, sans-serif';
  m.fillStyle = '#fff3cf';
  for (let j = 0; j < word.length; j++) m.fillText(word[j]!, 0, 37 + pitch * (j + 0.5), 66);
  m.lineWidth = 9;
  m.beginPath();
  m.moveTo(0, 407);
  m.lineTo(0, 477);
  m.moveTo(-25, 450);
  m.lineTo(0, 478);
  m.lineTo(25, 450);
  m.stroke();
  m.restore();
}
/** The boards' lettering is drawn for a board this much wider than high. */
const SIGN_ASPECT = 9;

/** Atlas rectangle of a shop's board; a narrower board shows the middle of it. */
function signUv(shop: number, kind: number, aspect: number): number[] {
  const n = shop * SIGN_KINDS + kind;
  const col = n % SIGN_COLS;
  const row = Math.floor(n / SIGN_COLS);
  const k = Math.min(1, Math.max(0.72, aspect / SIGN_ASPECT));
  const u0 = (col + 0.5 - k * 0.498) / SIGN_COLS;
  const u1 = (col + 0.5 + k * 0.498) / SIGN_COLS;
  const v1 = 1 - (row + 0.02) / SIGN_ROWS;
  const v0 = 1 - (row + 0.98) / SIGN_ROWS;
  return [u0, v0, u1, v0, u1, v1, u0, v1];
}

const BOARDS: ReadonlyArray<readonly [string, string]> = [['#1d2420', '#c9b98a'], ['#231c1a', '#d6cdb8'], ['#2a1513', '#d1c39c'], ['#161c26', '#cdd0cc'], ['#c4bba4', '#2b2622'], ['#2c2d2d', '#c8c6be'], ['#3c4a44', '#d8d0b8']];
const LIGHTBOX = ['#7a1f1a', '#1f4030', '#1d3350', '#2a2a2a', '#8a4a16'];
const FACES = ['700 62px Georgia, "Times New Roman", serif', '400 64px Anton, Impact, sans-serif', '700 60px "Helvetica Neue", Arial, sans-serif', '700 68px Rajdhani, "Arial Narrow", sans-serif'];

/** Every shop's name on three boards: hand-painted, an old lightbox, letters on dark metal. */
export function shopSignTexture(): THREE.CanvasTexture {
  const [c, m] = canvas(SIGN_W * SIGN_COLS, SIGN_H * SIGN_ROWS);
  const h = (a: number, b: number) => hashInts(a, b, 0x516e) / 4294967296;
  chalkboards(m, BOARD_ROWS * SIGN_H);
  SHOPS.forEach((s, i) => {
    const identity = shopIdentity(i);
    if (s.blade) paintBlade(m, i, s.name, identity.neon);
    for (let k = 0; k < SIGN_KINDS; k++) {
      const n = i * SIGN_KINDS + k;
      const x = (n % SIGN_COLS) * SIGN_W;
      const y = Math.floor(n / SIGN_COLS) * SIGN_H;
      const mid = y + SIGN_H / 2;
      m.save();
      m.beginPath();
      m.rect(x, y, SIGN_W, SIGN_H);
      m.clip();
      m.textBaseline = 'middle';
      m.textAlign = 'center';
      const spaced = (sp: number) => ((m as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${sp}px`);
      const name = s.name;
      if (k === 1) {
        // An acrylic lightbox gone yellow at its edges, the name in one flat colour.
        const g = m.createLinearGradient(0, y, 0, y + SIGN_H);
        g.addColorStop(0, '#b9b096');
        g.addColorStop(0.25, '#d3ccb6');
        g.addColorStop(0.75, '#cfc7ae');
        g.addColorStop(1, '#a89c7e');
        m.fillStyle = g;
        m.fillRect(x, y, SIGN_W, SIGN_H);
        const ink = LIGHTBOX[Math.floor(h(i, 3) * LIGHTBOX.length)]!;
        m.fillStyle = ink;
        m.fillRect(x, y + SIGN_H - 15, SIGN_W, 6);
        m.font = FACES[1 + Math.floor(h(i, 4) * 3)]!;
        spaced(5);
        m.fillText(name, x + SIGN_W / 2, mid - 5, 530);
        // Seams between the acrylic sheets.
        m.fillStyle = 'rgba(60,52,40,0.45)';
        for (const q of [0.34, 0.67]) m.fillRect(x + SIGN_W * q, y, 2, SIGN_H);
      } else if (k === 0) {
        const [bg, ink] = BOARDS[Math.floor(h(i, 5) * BOARDS.length)]!;
        m.fillStyle = bg;
        m.fillRect(x, y, SIGN_W, SIGN_H);
        m.strokeStyle = ink;
        m.lineWidth = 2.5;
        m.strokeRect(x + 14, y + 10, SIGN_W - 28, SIGN_H - 20);
        m.font = FACES[h(i, 6) < 0.6 ? 0 : 3]!;
        spaced(7);
        m.fillStyle = ink;
        m.fillText(name, x + SIGN_W / 2, mid + 3, 530);
      } else {
        // Bent tubing on enamel. The hot core and the coloured spill share the shop's switch.
        const accent = identity.neon;
        m.fillStyle = '#141b24';
        m.fillRect(x, y, SIGN_W, SIGN_H);
        m.translate(x + SIGN_W / 2, mid);
        m.shadowColor = accent;
        m.shadowBlur = 9;
        m.fillStyle = accent;
        m.font = 'bold 78px Arial, sans-serif';
        spaced(9);
        const width = Math.min(600, m.measureText(name).width);
        for (const side of [-1, 1]) {
          m.save();
          m.scale(side, 1);
          m.translate(width / 2 + 32, 0);
          for (const dy of [-13, 0, 13]) m.fillRect(Math.abs(dy), dy - 3, 465 - width / 2 - Math.abs(dy), 6);
          m.restore();
        }
        m.strokeStyle = accent;
        m.lineWidth = 5;
        m.strokeText(name, 0, 4, 600);
        m.fillStyle = '#fff2cf';
        m.fillText(name, 0, 4, 600);
      }
      if (k !== 2) {
        const ink = k === 1 ? LIGHTBOX[Math.floor(h(i, 3) * LIGHTBOX.length)]! : identity.neon;
        const offset = Math.min(265, m.measureText(name).width / 2) + 60;
        for (const side of [-1, 1]) identity.logo(m, x + SIGN_W / 2 + side * offset, mid - 3, 72, ink);
      }
      spaced(0);
      // Rain streaks from the moulding and dirt along the foot.
      for (let q = 0; q < 60; q++) {
        const sx = x + h(n * 97 + q, 7) * SIGN_W;
        const len = SIGN_H * (0.2 + 0.8 * h(n * 97 + q, 8));
        const g = m.createLinearGradient(0, y, 0, y + len);
        g.addColorStop(0, `rgba(28,24,18,${(0.04 + 0.14 * h(n * 97 + q, 9)).toFixed(3)})`);
        g.addColorStop(1, 'rgba(28,24,18,0)');
        m.fillStyle = g;
        m.fillRect(sx, y, 2 + 9 * h(n * 97 + q, 10), len);
      }
      m.restore();
    }
  });
  const t = toTexture(c, true, false);
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

// --- materials --------------------------------------------------------------------------------------------------

const WORLD_VARY = '#include <common>\nvarying vec3 vKPos;\nvarying vec3 vKNrm;';
const WORLD_SET = '#include <begin_vertex>\nvKPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvKNrm = normalize(mat3(modelMatrix) * objectNormal);';

/**
 * A lobby runs on along its front, bay after bay, so its picture is laid along it without side walls: mirrored from one
 * bay to the next, with a clad column standing 2.2 m in at each bay's end that slides across it as one walks by.
 */
const HALL_AT = /* glsl */ `
vec3 hallAt(sampler2D tex, vec2 p, vec3 d, vec3 box, vec2 cell, float flip, vec2 gx, vec2 gy, out float deep) {
  float ey = abs(d.y) < 1e-4 ? 1e-4 : d.y;
  float t = min(((ey > 0.0 ? box.y : 0.0) - p.y) / ey, box.z / d.z);
  vec3 h = vec3(p, 0.0) + d * max(t, 0.0);
  deep = clamp(h.z / box.z, 0.0, 1.0);
  float x = h.x / box.x;
  float bay = floor(x);
  x -= bay;
  if (mod(bay + flip, 2.0) > 0.5) x = 1.0 - x;
  float k = 1.0 / (1.0 + deep);
  vec2 uv = clamp(0.5 + (vec2(x, h.y / box.y) - 0.5) * k, 0.004, 0.996);
  vec3 c = textureGrad(tex, (cell + uv) / ${ROOM_GRID}, gx * k / ${ROOM_GRID}, gy * k / ${ROOM_GRID}).rgb;
  // The column: its face, then the side the eye sees past the edge of it.
  const float W = 0.36;
  float zc = 2.2;
  vec3 f = vec3(p, 0.0) + d * (zc / d.z);
  float off = f.x - floor(f.x / box.x + 0.5) * box.x;
  float far = off + d.x / d.z * 2.0 * W;
  bool face = abs(off) < W;
  bool side = !face && off * far < 0.0 || !face && abs(far) < W;
  if ((face || side) && f.y > 0.0 && f.y < box.y) {
    float seam = smoothstep(0.0, 0.03, abs(fract(f.y / 1.3) - 0.5) * 1.3);
    c = vec3(0.36, 0.33, 0.29) * (0.55 + 0.45 * f.y / box.y) * (face ? 1.0 : 0.6) * mix(0.75, 1.0, seam) * (f.y < 0.18 ? 0.35 : 1.0);
    deep = zc / box.z;
  }
  return c;
}`;

/** Weathering of painted and stone trim, chained after a material's own patches: blotches off a scan, splashed dirt above the pavement, streaks. */
export function withGrime<T extends THREE.MeshStandardMaterial>(mat: T, key: string, foot = 0.5): T {
  const prev = mat.onBeforeCompile.bind(mat);
  const prevKey = mat.customProgramCacheKey.bind(mat);
  const scan = sharedAtlas('tex.concrete_wall_008.albedo', true);
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    shader.uniforms.uScan = { value: scan };
    shader.uniforms.uFoot = { value: foot };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', WORLD_VARY).replace('#include <begin_vertex>', WORLD_SET);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vKPos;\nvarying vec3 vKNrm;\nuniform sampler2D uScan;\nuniform float uFoot;\nfloat kGrit = 1.0;')
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  // (Along a wall whichever way it faces, by whichever of the diagonals lies nearer to it.)
  vec2 k = abs(vKNrm.y) > 0.7 ? vKPos.xz : vec2(vKPos.x + (vKNrm.x * vKNrm.z > 0.01 ? -vKPos.z : vKPos.z), vKPos.y);
  float a = dot(texture2D(uScan, k * 0.62).rgb, vec3(1.35));
  float b = dot(texture2D(uScan, k * 0.11 + 0.37).rgb, vec3(1.35));
  // Drawn out twenty times: at a level of our own, or the card filters it in as many steps as it is allowed.
  vec2 kw = fwidth(k);
  float s = dot(textureLod(uScan, vec2(k.x * 1.3, k.y * 0.06), 0.5 * log2(max(kw.x * kw.y, 1e-12)) + log2(1.3 * float(textureSize(uScan, 0).x))).rgb, vec3(1.35));
  kGrit = a;
  float dirt = uFoot * exp(-max(vKPos.y - 0.15, 0.0) * 3.2) * (0.4 + 0.8 * b) + 0.3 * smoothstep(0.95, 0.7, s) * (1.0 - abs(vKNrm.y));
  diffuseColor.rgb *= clamp(0.55 + 0.45 * a, 0.6, 1.3) * clamp(0.6 + 0.4 * b, 0.7, 1.25);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.068, 0.058), clamp(dirt, 0.0, 0.7));
}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * (1.35 - 0.35 * kGrit), 0.2, 1.0);');
  };
  mat.customProgramCacheKey = () => `${prevKey()}|${key}`;
  return mat;
}

const fogged = <T extends THREE.Material>(mat: T, bu: BuildingUniforms, key: string): T => {
  mat.onBeforeCompile = (shader) => patchBuildingFog(shader, bu);
  mat.customProgramCacheKey = () => key;
  return mat;
};

export function shopTrimMaterial(bu: BuildingUniforms): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0, side: THREE.DoubleSide });
  mat.name = 'shop-kit';
  return withGrime(fogged(mat, bu, 'gta7-shop-kit'), 'grime', 0.75);
}

export function shopSignMaterial(bu: BuildingUniforms, nu: NightUniforms): THREE.MeshStandardMaterial {
  const map = shopSignTexture();
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.55, metalness: 0 });
  mat.name = 'shop-signs';
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uHour: nu.hour, uNight: nu.night });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSeed;\nattribute vec3 color;\nflat varying vec3 vSign;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSign = vec3(color.r, color.g, aSeed);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nflat varying vec3 vSign;\nuniform float uHour;\nuniform float uNight;${FRONT_LIT_GLSL}`)
      .replace('#include <map_fragment>', `
        if (vSign.x > 2.5) {
          vec2 p = (vMapUv - 0.5) * 2.0;
          float d = dot(p, p);
          if (d > 0.68) discard;
          diffuseColor.rgb = vec3(1.0, 0.76, 0.42) * (0.92 - 0.52 * d + 0.12 * p.y);
        } else {
          #include <map_fragment>
        }
      `)
      .replace('#include <emissivemap_fragment>', `
        float openSign = frontLit(0.0, vSign.z, uHour, 0.0);
        vec3 glow = vSign.x > 0.5 ? vec3(1.25, 1.14, 0.95) : vec3(0.75, 0.55, 0.34) * (0.35 + 0.65 * fract(vMapUv.y * ${SIGN_ROWS.toFixed(1)}));
        if (vSign.x > 2.5) {
          totalEmissiveRadiance += vec3(1.0, 0.51, 0.16) * openSign * (0.45 + 8.0 * uNight);
        } else if (vSign.x > 1.5) {
          float tube = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
          totalEmissiveRadiance += diffuseColor.rgb * smoothstep(0.02, 0.35, tube) * openSign * (0.6 + 5.0 * uNight);
        } else totalEmissiveRadiance += diffuseColor.rgb * uNight * openSign * glow;
      `);
    patchBuildingFog(shader, bu);
  };
  mat.customProgramCacheKey = () => 'gta7-shop-signs';
  return mat;
}

/** What the glass of a room that is drawn shows from inside: the room's own reflection (placeView.ts). */
export interface RoomMirror {
  uRoomCube: { value: THREE.CubeTexture | null };
  /** The way along its front: its box and its eye are in the room's own axes, along the front and out of it. */
  uRoomTurn: { value: THREE.Vector2 };
  uRoomMin: { value: THREE.Vector3 };
  uRoomMax: { value: THREE.Vector3 };
  uRoomEye: { value: THREE.Vector3 };
  uRoomLamps: { value: THREE.Color };
}

/** The reflection of a lit room by its cube map, looked up where the ray leaves its box. */
export const ROOM_MIRROR_GLSL = /* glsl */ `
uniform samplerCube uRoomCube;
uniform vec3 uRoomMin;
uniform vec3 uRoomMax;
uniform vec2 uRoomTurn;
uniform vec3 uRoomEye;
uniform vec3 uRoomLamps;
vec3 roomMirror(vec3 p, vec3 r, float lod) {
  p = vec3(dot(p.xz, uRoomTurn), p.y, uRoomTurn.x * p.z - uRoomTurn.y * p.x);
  r = vec3(dot(r.xz, uRoomTurn), r.y, uRoomTurn.x * r.z - uRoomTurn.y * r.x);
  vec3 q = clamp(p, uRoomMin + 0.01, uRoomMax - 0.01);
  vec3 k = max((uRoomMin - q) / (r + vec3(1e-5)), (uRoomMax - q) / (r + vec3(1e-5)));
  vec3 d = q + r * min(k.x, min(k.y, k.z)) - uRoomEye;
  return textureLod(uRoomCube, vec3(uRoomTurn.y * d.z - uRoomTurn.x * d.x, d.y, uRoomTurn.y * d.x + uRoomTurn.x * d.z), lod).rgb * uRoomLamps;
}`;

/**
 * Glass before a rendered interior. The vertex colour says what room and what window it is (shopWindows.ts packPane).
 * With `mirror`, glass one sees the real room (or, from inside, the street) through: it only adds what it reflects and its
 * dust; the colour's third is 1 on glass that stands in the room.
 */
export function shopGlassMaterial(bu: BuildingUniforms, nu: NightUniforms, mirror?: RoomMirror): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0 });
  mat.name = 'shop-glass';
  if (mirror) Object.assign(mat, { side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, premultipliedAlpha: true });
  const rooms = sharedAtlas('tex.shop_atlas.albedo');
  mat.userData.textures = [rooms];
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uRooms: { value: rooms }, uHour: nu.hour, uNight: nu.night, uOccupancy: nu.occupancy, uDress: bu.parallax });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float aSeed;\nattribute vec3 color;\n${WINDOW_VERTEX_PARS}\nvarying vec2 vIn;\nvarying vec3 vKPos;\nvarying vec3 vKNrm;`)
      .replace('#include <begin_vertex>', `${WORLD_SET}\n${WINDOW_VERTEX}\nvIn = uv;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${WINDOW_VARYINGS}\nvarying vec2 vIn;\nvarying vec3 vKPos;\nvarying vec3 vKNrm;\nuniform sampler2D uRooms;\nuniform float uHour;\nuniform float uNight;\nuniform float uOccupancy;\nuniform float uDress;${FRONT_LIT_GLSL}\n${roomGlsl(true)}\n${HALL_AT}\n${WINDOW_GLSL}`)
      .replace('#include <map_fragment>', `
${GLASS_VARS}
vec3 kLight = vec3(0.0);
float kRough = 0.04;
{
  vec3 N = normalize(vKNrm + vec3(0.0, 1e-5, 0.0));
  vec3 U = vec3(N.z, 0.0, -N.x);
  vec3 V = normalize(vKPos - cameraPosition);
  vec3 Vt = vec3(dot(V, U), V.y, max(-dot(V, N), 0.03));
  float room = floor(vPane.y);
  float flip = step(0.25, fract(vPane.y));
  float deep;
  // A lobby is a storey and a half, its glass coated as the tower's over it is.
  bool hall = vPane.w < 0.0;
  vec3 box = hall ? vec3(max(vPane.x, 6.5), 5.2, 8.0) : vec3(max(vPane.x, 4.0), 3.6, 6.0);
  if (hall) box.x = max(vPane.x, 3.0);
  vec2 cell = vec2(mod(room, 2.0), ${ROOM_TOP} - floor(room / 2.0));
  float open = vPane.w < 0.0 ? frontLit(1.0, 0.0, uHour, uOccupancy) : frontLit(0.0, vPane.w, uHour, 0.0);
  float shut = vPane.z > 0.5 && open < 0.5 && (uHour >= 20.0 || uHour < 8.0) ? 1.0 : 0.0;
  vec2 gx = dFdx(vIn);
  vec2 gy = dFdy(vIn);
  float area = max(abs(gx.x * gy.y - gx.y * gy.x), 1e-9);
  vec4 neon = vec4(0.0);
  vec4 paper = vec4(0.0);
  vec4 stock = vec4(0.0);
  vec3 rm = vec3(0.0);
  deep = 0.0;
  // From the glass inwards: what hangs on it, what stands behind it, the room. What is covered is not looked up, and nothing
  // behind a shutter.
  if (uDress > 0.5 && shut < 0.5) {
    paper = windowGlass(uRooms, vIn, area, neon);
    if (paper.a < 0.98) stock = windowThings(uRooms, vIn, Vt, area, hall, box.x);
  }
  if (shut < 0.5 && (1.0 - paper.a) * (1.0 - stock.a) > 0.02) {
    if (hall) rm = hallAt(uRooms, vIn, Vt, box, cell, flip, gx / box.xy, gy / box.xy, deep);
    else {
      // Its side walls stand on the atlas by themselves, square to the eye that looks along the street.
      float right = step(0.0, Vt.x);
      float wall = right > 0.5 ? vKit.y : vKit.x;
      vec2 zy = vec2(0.0, vIn.y) + Vt.zy * ((right * box.x - vIn.x) / (abs(Vt.x) < 1e-4 ? 1e-4 : Vt.x));
      if (wall >= 0.0 && zy.x < box.z && zy.y > 0.0 && zy.y < box.y) {
        rm = sideWall(uRooms, wall, zy, right, vWin.w, 0.5 * log2(area * Vt.z / abs(Vt.x)) + 7.02);
        deep = max(zy.x, 0.0) / box.z;
      } else rm = roomAt(uRooms, vec3(vIn, 0.0), Vt, box, cell, ${ROOM_GRID}, flip, gx / box.xy, gy / box.xy, deep);
    }
  }
  // A lobby's walls lie in the dark behind its lamps, by day above all: else the whole of its glass is one pale sheet.
  if (hall) rm = mix(rm, rm * rm * 1.55, mix(1.0, 0.55, uNight));
  // Daylight reaches a little way in; the shop's own lamps show the rest.
  float lamps = mix(0.26, 0.95, uNight) * mix(0.05, 1.0, open);
  diffuseColor.rgb = rm * mix(0.3, 0.08, deep) * (1.0 - stock.a) + stock.rgb * 0.42;
  kLight = (rm * mix(1.1, 0.8, deep) * (1.0 - stock.a) + stock.rgb) * lamps;
  // Paper on the glass has the day on its face and at night the lamps behind it.
  diffuseColor.rgb = mix(diffuseColor.rgb, paper.rgb * 0.6, paper.a);
  kLight = mix(kLight, paper.rgb * lamps * 0.55, paper.a);
  diffuseColor.rgb *= 1.0 - 0.5 * neon.a;
  kLight = kLight * (1.0 - 0.6 * neon.a) + neon.rgb * neon.a * mix(0.06, mix(1.1, 1.9, uNight), open);
  // Fingerprints and street dust, thicker at the foot.
  float dust = 0.05 + 0.1 * exp(-max(vIn.y - 0.5, 0.0) * 3.0);
  // (Porters clean theirs.)
  diffuseColor.rgb += vec3(0.2, 0.19, 0.17) * dust * (hall ? 0.25 : 1.0);
  gGlass = 1.0;
  if (shut > 0.5) {
    float rib = fract(vIn.y / 0.085);
    diffuseColor.rgb = vec3(0.23, 0.235, 0.24) * (0.55 + 0.45 * smoothstep(0.0, 0.45, rib) * (1.0 - smoothstep(0.6, 1.0, rib)));
    kLight = vec3(0.0);
    gGlass = 0.0;
    kRough = 0.5;
  }
  gF0 = hall ? vec3(0.13, 0.137, 0.142) : vec3(0.085);
  // By day a lobby's lamps show through the street its glass gives back; by night they have it to themselves.
  if (hall) {
    diffuseColor.rgb *= 0.6;
    // Late, most porters leave only the lamps over the desk on.
    float late = step(21.5, uHour) + step(uHour, 6.0);
    kLight *= mix(1.5, 0.5, uNight) * (late * nightHash(vec2(vPane.w, 3.0)) > 0.4 ? 0.4 : 1.0);
  }
  gSky = vec2(hall ? 90.0 : 26.0, floor(vPane.w) * 0.013);
  gPos = vKPos;
  gN = N;
}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = kRough;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += kLight;')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n${GLASS_F0}`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\n${GLASS_MIRROR}`);
    traceStreet(shader, bu);
    if (mirror) {
      Object.assign(shader.uniforms, mirror);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${ROOM_MIRROR_GLSL}`)
        .replace('  float deep;\n', '  float deep;\n  bool within = vPane.z > 0.5 || !gl_FrontFacing;\n')
        .replace(/  vec2 gx = [\s\S]*?\n  }\n(?=  \/\/ A lobby's walls)/, '  vec4 neon = vec4(0.0);\n  vec4 paper = vec4(0.0);\n  vec4 stock = vec4(0.0);\n  vec3 rm = vec3(0.0);\n  deep = 1.0;\n')
        .replace('float shut = vPane.z > 0.5 &&', 'float shut = false &&')
        .replace('  gGlass = 1.0;', '  if (vPane.z > 0.5) diffuseColor.rgb = vec3(0.0);\n  gGlass = 1.0;')
        .replace('#include <opaque_fragment>', `
{
  vec3 gV = normalize(vKPos - cameraPosition);
  bool within = vPane.z > 0.5 || !gl_FrontFacing;
  vec3 gn = dot(gV, gN) > 0.0 ? -gN : gN;
  float gf = 0.06 + 0.94 * pow(1.0 - clamp(-dot(gV, gn), 0.0, 1.0), 5.0);
  float veil = vPane.z > 0.5 ? 0.0 : 0.05;
  if (within) outgoingLight = roomMirror(vKPos, reflect(gV, gn), 1.0) * gf + uRoomLamps * veil * 0.1;
  gl_FragColor = vec4(outgoingLight, clamp(gf + veil, 0.0, 1.0));
}`)
        .replace('#include <fog_fragment>', '');
    }
    patchBuildingFog(shader, bu);
  };
  mat.customProgramCacheKey = () => (mirror ? 'gta7-shop-glass-near' : 'gta7-shop-glass');
  return mat;
}
