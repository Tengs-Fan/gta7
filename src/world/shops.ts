// The shops a player can walk into: which shop fronts have a real room behind them, where each room lies, what stands in
// it, and the way in and out by its door. One room plan per kind (shopRooms.json, in metres: x across the front from the
// left as seen from the street, d in from the wall), which the pictures of the rooms are built from too
// (scripts/assets/places), so what is drawn is what stands there. Nothing here draws random numbers: the list is fixed.

import { within } from '../core/math';
import { CITY_SEED, CURB_H } from './constants';
import type { StaticCollider, StaticGrid } from './colliders';
import { inPlanRect, rectCentre, localX, localZ, worldX, worldZ, type Frame } from './frame';
import { blockOf, rectsMinus, type Building, type CityLayout, type Rect, type Side } from './layout';
import ROOMS from './shopRooms.json' with { type: 'json' };

/** The shops' kinds; and the bank and the player's flat, whose rooms are of the same make (`Places.bank`, `Places.home`) but which are no shops. */
export type PlaceKind = Exclude<keyof typeof ROOMS, 'bank' | 'flat'>;
export type RoomKind = keyof typeof ROOMS;
export type GoodsKind = 'drink' | 'snack' | 'coffee' | 'beer' | 'bottle' | 'meal' | 'pint' | 'whiskey' | 'outfit';

export interface RoomSolid {
  id: string;
  x0: number;
  x1: number;
  d0: number;
  d1: number;
  /** Height over the room's floor (m), and where it starts if that is not the floor (what is over an opening). */
  h: number;
  y?: number;
}

export interface RoomPlan {
  /** The window: its sill, its head and how many panes it has. */
  front: { bulk: number; top: number; bays: number };
  /** Where the window starts and ends along the front, with wall round it; else it fills the front beside the door. */
  pane?: readonly [number, number];
  w: number;
  d: number;
  h: number;
  door: { x: number; half: number; h?: number };
  solids: RoomSolid[];
  clerk: { x: number; d: number; face: number };
  till: { x: number; d: number; h: number };
  /** Where the clerk puts the till's money down for a robber: the counter's front edge. */
  bag: { x: number; d: number };
  /** Where a customer stands to pay. */
  pay: { x: number; d: number };
  /** Where goods are taken from the shelves and fridges; with no `item`, where a customer only looks. `seat`: the stool he has it on. */
  goods: Array<{ item?: GoodsKind; x: number; d: number; seat?: { x: number; d: number; face: number } }>;
}

/** What the bank's plan has beside a shop's. */
export interface BankPlan extends RoomPlan {
  /** Its floor over the pavement (m), at the top of the steps before its door. */
  rise: number;
  /** The windows of its front, each from where to where; what is between them is wall. */
  windows: Array<readonly [number, number]>;
  /** The door at the back, in the room's far wall, and the loading bay behind it (m along the front; how high). */
  back: { x: number; half: number; h: number };
  bay: { x0: number; x1: number; h: number };
  tellers: Array<{ x: number; d: number; face: number }>;
  windowsAt: number[];
  /** The loads of money in the vault: their corner, and how high they lie. The last goes first. */
  loads: Array<readonly [number, number, number]>;
  gate: { x0: number; x1: number; d: number };
  vault: { x: number; half: number; d: number; panel: { x: number; d: number } };
  guard: { x: number; d: number; face: number };
}

export const ROOM_PLANS = ROOMS as unknown as Readonly<Record<PlaceKind | 'flat', RoomPlan> & { bank: BankPlan }>;

export interface PlaceSpec<K extends RoomKind = PlaceKind> {
  id: string;
  kind: K;
  name: string;
  /** The shop front it stands behind: the building, its wall and the front's place along it (render/city/storefronts.ts frontKey). */
  building: number;
  side: Side;
  quad: number;
  /** Where the front starts and ends along the wall (m), where the wall's fronts are not equal: one with a door of its own (buildings.ts frontageSplit). */
  run?: readonly [number, number];
  /** The layout's place it is (a gun shop): its counter is where that is used. */
  poi?: string;
  /** On a plan that bends, whose buildings are others: the cell the shop is on, or the one its poi's block has. */
  cell?: readonly [bi: number, bj: number];
}

/** Every shop with a room, in the order of its colliders (add new ones at the end). */
export const PLACE_SPECS: readonly PlaceSpec[] = [
  { id: 'deli_hill', kind: 'deli', name: 'Corner Deli', building: 160, side: 'N', quad: 2, cell: [4, 2] },
  { id: 'diner_mid', kind: 'diner', name: 'Midtown Diner', building: 160, side: 'E', quad: 0, cell: [4, 2] },
  { id: 'liquor_mid', kind: 'liquor', name: 'Midtown Liquor', building: 153, side: 'N', quad: 0, cell: [3, 2] },
  { id: 'deli_north', kind: 'deli', name: 'Hillcrest Deli', building: 3, side: 'N', quad: 0, cell: [2, 0] },
  { id: 'deli_beach', kind: 'deli', name: 'Ocean Deli', building: 126, side: 'E', quad: 1, cell: [9, 1] },
  { id: 'clothes_beach', kind: 'clothes', name: 'Wipeout', building: 125, side: 'E', quad: 0, cell: [9, 1] },
  { id: 'diner_beach', kind: 'diner', name: 'Ocean Diner', building: 50, side: 'E', quad: 3, cell: [9, 0] },
  { id: 'liquor_south', kind: 'liquor', name: 'Southgate Liquor', building: 450, side: 'N', quad: 1, cell: [4, 7] },
  { id: 'guns_south', kind: 'guns', name: 'Bang Bang Guns', building: 456, side: 'N', quad: 0, run: [0, 5.6], poi: 'guns_south' },
  { id: 'guns_west', kind: 'guns', name: 'Bang Bang Guns', building: 208, side: 'E', quad: 0, run: [0, 5.2], poi: 'guns_west' },
  { id: 'bar_south', kind: 'bar', name: 'The Dry Dock', building: 552, side: 'N', quad: 2, cell: [3, 9] },
  { id: 'deli_parcel', kind: 'deli', name: 'Parcel Row Deli', building: 247, side: 'N', quad: 0, cell: [7, 3] },
];

/** The bank downtown (layout.ts special 'bank'), its room behind the bays of its front from `run` on (buildings.ts frontageSplit). */
export const BANK_SPEC: PlaceSpec<'bank'> = { id: 'bank', kind: 'bank', name: 'First Azura Bank', building: 238, side: 'W', quad: 5, run: [12, 39.6], poi: 'bank' };
/** The hours the bank's doors are open. */
export const BANK_OPEN = { open: 8, close: 20 } as const;
/** How far (m) the steps before its door come out, and how wide they are to either side of its middle. */
const STEPS = 1.05;
const STEPS_HALF = 2.5;
/** And those from its back door down to the loading bay. */
export const BACK_STEPS = { deep: 0.6, half: 0.85 } as const;

/** From the ends of a front to the room's side walls (m), and from the wall's line in to where the room begins. */
export const SIDE_WALL = 0.15;
const FRONT_WALL = 0.12;
/** Height (m) of the opening of a door. */
export const DOOR_H = 2.18;
/** Half a body's width and a little (m): what the ways through a room keep off its fittings. */
const CLEAR = 0.38;
const CELL = 0.2;
/** How far (m) before and behind the wall's line a way through the door goes straight. */
const STOOP = 1;

export interface Spot {
  x: number;
  z: number;
}

/** A way in and out of a room: its middle in the plan, and the spots before it and behind it. */
export interface PlaceDoor {
  x: number;
  d: number;
  half: number;
  outside: Spot;
  inside: Spot;
}

/** A solid of a room, in its building's plan. */
export interface PlaceSolid extends Rect {
  id: string;
  y0: number;
  y1: number;
}

/** A building's wall in its plan, from its left end as seen from the street to its right one. */
function wallOf(t: Rect, side: Side): [x0: number, z0: number, x1: number, z1: number] {
  if (side === 'S') return [t.minX, t.maxZ, t.maxX, t.maxZ];
  if (side === 'E') return [t.maxX, t.maxZ, t.maxX, t.minZ];
  return side === 'N' ? [t.maxX, t.minZ, t.minX, t.minZ] : [t.minX, t.minZ, t.minX, t.maxZ];
}

/** One shop with its room (or, of kind 'bank', the bank, or 'flat', the player's own). */
export class Place<K extends RoomKind = PlaceKind> {
  readonly plan: (typeof ROOM_PLANS)[K];
  /** Its building's frame: `rect`, `solids`, `bay` and what `box` gives are in the building's plan, the rest in the world. */
  readonly frame: Frame;
  /** The front from its left end as seen from the street: where it starts, the way along it and the way in. */
  readonly ax: number;
  readonly az: number;
  readonly ux: number;
  readonly uz: number;
  readonly len: number;
  /** The same front in the building's plan. */
  private readonly px: number;
  private readonly pz: number;
  private readonly pux: number;
  private readonly puz: number;
  /** The room between its walls. */
  readonly rect: Rect;
  /** Its middle, and the square of the distance (m) past which nothing is within 1 m of it. */
  private readonly mid: Spot;
  private readonly reach2: number;
  readonly floor: number;
  readonly ceiling: number;
  /** World metres along the front for one of the plan's. */
  readonly scale: number;
  readonly solids: PlaceSolid[];
  /** The doorway's middle on the wall's line, and the spots before it on the pavement and behind it. */
  readonly door: Spot;
  readonly outside: Spot;
  readonly inside: Spot;
  /** The ways in and out: the street's, and at the bank the one to the loading bay. */
  readonly doors: PlaceDoor[];
  /** The loading bay behind the bank, cut out of its building. */
  readonly bay: Rect | null;
  readonly clerk: Spot & { heading: number };
  readonly till: Spot & { y: number };
  readonly bag: Spot;
  readonly pay: Spot;
  readonly goods: Array<Spot & { item: GoodsKind | null; seat: (Spot & { heading: number }) | null }>;
  /** The door's collider: there only while the shop is shut (Places.setShut). */
  lock: StaticCollider | null = null;
  private readonly nx: number;
  private readonly nd: number;
  /** Cells a body's middle can stand in. */
  private readonly open: Uint8Array;
  private readonly fields = new Map<number, Uint16Array>();

  constructor(
    readonly spec: PlaceSpec<K>,
    readonly index: number,
    building: Building,
  ) {
    const plan = ROOM_PLANS[spec.kind];
    this.plan = plan;
    const t = building.tiers[0]!;
    const [x0, z0, x1, z1] = wallOf(t, spec.side);
    const wall = Math.hypot(x1 - x0, z1 - z0);
    this.pux = (x1 - x0) / wall;
    this.puz = (z1 - z0) / wall;
    // The wall's fronts are equal (buildings.ts frontageSplit, a wall with no door of its own).
    const len = wall / Math.max(1, Math.round(wall / 6.5));
    const [from, to] = spec.run ?? [len * spec.quad, len * (spec.quad + 1)];
    this.len = to - from;
    this.px = x0 + this.pux * from;
    this.pz = z0 + this.puz * from;
    const f = building.frame;
    this.frame = f;
    this.ax = worldX(f, this.px, this.pz);
    this.az = worldZ(f, this.px, this.pz);
    this.ux = f.cos * this.pux + f.sin * this.puz;
    this.uz = f.cos * this.puz - f.sin * this.pux;
    this.scale = (this.len - 2 * SIDE_WALL) / plan.w;
    this.floor = CURB_H + ('rise' in plan ? plan.rise : 0);
    this.ceiling = this.floor + plan.h;
    this.rect = this.box(0, plan.w, FRONT_WALL, plan.d);
    this.mid = rectCentre(this.frame, this.rect);
    this.reach2 = (Math.hypot(this.rect.maxX - this.rect.minX, this.rect.maxZ - this.rect.minZ) / 2 + 1.5) ** 2;
    this.solids = plan.solids.map((s) => ({ ...this.box(s.x0, s.x1, s.d0, s.d1), id: s.id, y0: s.y ? this.floor + s.y : CURB_H - 0.15, y1: this.floor + s.h }));
    this.door = this.at(plan.door.x, 0);
    this.outside = this.at(plan.door.x, -STOOP);
    this.inside = this.at(plan.door.x, STOOP);
    this.doors = [{ x: plan.door.x, d: 0, half: plan.door.half, outside: this.outside, inside: this.inside }];
    this.bay = null;
    if ('back' in plan) {
      const { back, bay } = plan;
      this.doors.push({ x: back.x, d: plan.d, half: back.half, outside: this.at(back.x, plan.d + STOOP), inside: this.at(back.x, plan.d - STOOP) });
      const deep = spec.side === 'W' || spec.side === 'E' ? t.maxX - t.minX : t.maxZ - t.minZ;
      this.bay = this.box(bay.x0, bay.x1, plan.d, deep);
    }
    this.clerk = { ...this.at(plan.clerk.x, plan.clerk.d), heading: this.heading(plan.clerk.face) };
    this.till = { ...this.at(plan.till.x, plan.till.d), y: this.floor + plan.till.h };
    this.bag = this.at(plan.bag.x, plan.bag.d);
    this.pay = this.at(plan.pay.x, plan.pay.d);
    this.goods = plan.goods.map((g) => ({ ...this.at(g.x, g.d), item: g.item ?? null, seat: g.seat ? { ...this.at(g.seat.x, g.seat.d), heading: this.heading(g.seat.face) } : null }));
    this.nx = Math.ceil(plan.w / CELL);
    this.nd = Math.ceil(plan.d / CELL);
    this.open = new Uint8Array(this.nx * this.nd);
    for (let j = 0; j < this.nd; j++) {
      for (let i = 0; i < this.nx; i++) {
        const x = (i + 0.5) * CELL;
        const d = (j + 0.5) * CELL;
        const atBack = 'back' in plan && Math.abs(x - plan.back.x) < plan.back.half - 0.3;
        const inWalls = x > CLEAR && x < plan.w - CLEAR && d > (Math.abs(x - plan.door.x) < plan.door.half - 0.3 ? 0 : CLEAR + FRONT_WALL) && d < plan.d - (atBack ? 0 : CLEAR);
        if (inWalls && !plan.solids.some((s) => !s.y && Math.hypot(Math.max(s.x0 - x, x - s.x1, 0), Math.max(s.d0 - d, d - s.d1, 0)) < CLEAR)) this.open[j * this.nx + i] = 1;
      }
    }
  }

  /** The door between a spot in the room and one outside it: the nearer way of the two there are at the bank, else the only one. Whoever is `coming` in takes the back one only from its bay. */
  doorFor(x: number, z: number, outX: number, outZ: number, coming = false): PlaceDoor {
    let best = this.doors[0]!;
    let bd = Infinity;
    if (this.doors.length > 1 && !(coming && !this.inBay(outX, outZ))) {
      for (const d of this.doors) {
        const l = Math.hypot(d.inside.x - x, d.inside.z - z) + Math.hypot(d.outside.x - outX, d.outside.z - outZ);
        if (l < bd) {
          bd = l;
          best = d;
        }
      }
    }
    return best;
  }

  /** Whether (x, z) is in the loading bay or before it: whoever stands there sees the back door. */
  private inBay(x: number, z: number): boolean {
    const r = this.bay;
    if (!r) return false;
    const lx = localX(this.frame, x, z);
    const lz = localZ(this.frame, x, z);
    return lx > r.minX - 1 && lx < r.maxX + 4 && lz > r.minZ - 4 && lz < r.maxZ + 4;
  }

  /** The world spot at the plan's (x, d). */
  at(x: number, d: number): Spot {
    const s = SIDE_WALL + x * this.scale;
    return { x: this.ax + this.ux * s + this.uz * d, z: this.az + this.uz * s - this.ux * d };
  }

  /** The plan's (x, d) of a world spot. */
  local(x: number, z: number): { x: number; d: number } {
    const dx = x - this.ax;
    const dz = z - this.az;
    return { x: (dx * this.ux + dz * this.uz - SIDE_WALL) / this.scale, d: dx * this.uz - dz * this.ux };
  }

  /** The heading (rad, 0 along +z) of the plan's: 0 looks in from the street, a quarter turn along the front. */
  heading(face: number): number {
    const x = Math.sin(face);
    const d = Math.cos(face);
    return Math.atan2(this.ux * x + this.uz * d, this.uz * x - this.ux * d);
  }

  /** The box round the plan's x0..x1, d0..d1, in the building's plan. */
  box(x0: number, x1: number, d0: number, d1: number): Rect {
    const at = (x: number, d: number) => {
      const s = SIDE_WALL + x * this.scale;
      return { x: this.px + this.pux * s + this.puz * d, z: this.pz + this.puz * s - this.pux * d };
    };
    const a = at(x0, d0);
    const b = at(x1, d1);
    return { minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z) };
  }

  /** Whether (x, z) is in the room or its doorway, `by` metres past its walls and the front's line. */
  contains(x: number, z: number, by = 0): boolean {
    if ((x - this.mid.x) ** 2 + (z - this.mid.z) ** 2 > this.reach2 || !inPlanRect(this.frame, this.rect, x, z, 1)) return false;
    const p = this.local(x, z);
    return p.x > -by && p.x < this.plan.w + by && p.d > -by && p.d < this.plan.d + by;
  }

  /** The cell nearest the plan's (x, d) that a body can stand in. */
  private cell(x: number, d: number): number {
    const i0 = Math.min(this.nx - 1, Math.max(0, Math.floor(x / CELL)));
    const j0 = Math.min(this.nd - 1, Math.max(0, Math.floor(d / CELL)));
    if (this.open[j0 * this.nx + i0]) return j0 * this.nx + i0;
    let best = -1;
    let bd = Infinity;
    for (let c = 0; c < this.open.length; c++) {
      if (!this.open[c]) continue;
      const e = ((c % this.nx) + 0.5 - x / CELL) ** 2 + (Math.floor(c / this.nx) + 0.5 - d / CELL) ** 2;
      if (e < bd) {
        bd = e;
        best = c;
      }
    }
    return best;
  }

  /** Steps from every open cell to `target` (65535: none). */
  private field(target: number): Uint16Array {
    let f = this.fields.get(target);
    if (f) return f;
    f = new Uint16Array(this.open.length).fill(65535);
    const queue = [target];
    f[target] = 0;
    for (let q = 0; q < queue.length; q++) {
      const c = queue[q]!;
      const i = c % this.nx;
      for (const n of [i > 0 ? c - 1 : -1, i < this.nx - 1 ? c + 1 : -1, c - this.nx, c + this.nx]) {
        if (n < 0 || n >= f.length || !this.open[n] || f[n]! !== 65535) continue;
        f[n] = f[c]! + 1;
        queue.push(n);
      }
    }
    if (this.fields.size > 64) this.fields.clear();
    this.fields.set(target, f);
    return f;
  }

  /** Whether a body walks straight from one of the plan's spots to another past the fittings. */
  private clear(ax: number, ad: number, bx: number, bd: number): boolean {
    const n = Math.ceil(Math.hypot(bx - ax, bd - ad) / (CELL / 2));
    for (let k = 1; k <= n; k++) {
      const i = Math.floor((ax + ((bx - ax) * k) / n) / CELL);
      const j = Math.floor((ad + ((bd - ad) * k) / n) / CELL);
      if (i < 0 || j < 0 || i >= this.nx || j >= this.nd || !this.open[j * this.nx + i]) return false;
    }
    return true;
  }

  /** Where to walk next inside the room from (x, z) to (tx, tz): straight there where nothing stands between, else round it. */
  walk(x: number, z: number, tx: number, tz: number): Spot {
    const a = this.local(x, z);
    const b = this.local(tx, tz);
    const goal = this.cell(b.x, b.d);
    if (goal < 0 || this.clear(a.x, a.d, b.x, b.d)) return { x: tx, z: tz };
    const f = this.field(goal);
    let c = this.cell(a.x, a.d);
    let way = c;
    for (let step = 0; step < 40 && f[c]! > 0 && f[c]! !== 65535; step++) {
      let next = c;
      const i = c % this.nx;
      for (const n of [i > 0 ? c - 1 : -1, i < this.nx - 1 ? c + 1 : -1, c - this.nx, c + this.nx]) if (n >= 0 && n < f.length && f[n]! < f[next]!) next = n;
      if (next === c) break;
      const [cx, cd] = [((next % this.nx) + 0.5) * CELL, (Math.floor(next / this.nx) + 0.5) * CELL];
      if (step > 1 && !this.clear(a.x, a.d, cx, cd)) break;
      c = next;
      way = next;
    }
    if (way === goal) return { x: tx, z: tz };
    return this.at(((way % this.nx) + 0.5) * CELL, (Math.floor(way / this.nx) + 0.5) * CELL);
  }
}

/** The width (m) of a gun shop's front with the door, and of the room behind it, on a plan that bends (the width at which frontageSplit puts the front, its door where that room has it). */
const GUNS_RUN = 6.5;

/**
 * Whether another building stands on the way out of a place's door, from 2 to DOORSTEP m before it, where two rows meet at an
 * angle. (The beds on the blocks' wedges keep clear of the rooms' fronts themselves: wedges.ts.)
 */
const DOORSTEP = 8;
function walledUp(layout: CityLayout, own: Building, p: Place<RoomKind>): boolean {
  const near = layout.buildings.filter((b) => {
    if (b === own) return false;
    const t = b.tiers[0]!;
    const c = rectCentre(b.frame, t);
    return within(c.x - p.outside.x, c.z - p.outside.z, Math.hypot(t.maxX - t.minX, t.maxZ - t.minZ) / 2 + DOORSTEP + 3);
  });
  for (let d = 2; d <= DOORSTEP; d++) {
    for (const dx of [-1.2, 0, 1.2]) {
      const q = p.at(p.plan.door.x + dx, -d);
      if (near.some((b) => inPlanRect(b.frame, b.tiers[0]!, q.x, q.z, 0.35))) return true;
    }
  }
  return false;
}

/**
 * A spec's front in a city on a plan that bends: at the same place (its poi's building, or its cell's), on the same side
 * where a building there has a shop front on it that the room fits behind.
 */
function findFront<K extends RoomKind>(layout: CityLayout, s: PlaceSpec<K>, taken: Set<string>): PlaceSpec<K> {
  const plan = ROOM_PLANS[s.kind];
  const poi = s.poi ? layout.pois.find((p) => p.id === s.poi) : undefined;
  const cell = s.cell ? layout.cells[s.cell[1] * layout.n + s.cell[0]] : undefined;
  let best: { spec: PlaceSpec<K>; score: number } | null = null;
  for (const b of layout.buildings) {
    const home = blockOf(layout, b);
    if (poi ? b.frame !== poi.frame || b.special !== poi.kind : b.special || b.ground !== 'shops') continue;
    const t = b.tiers[0]!;
    // Its own block's building before any other's, then the nearest.
    const c = rectCentre(b.frame, b.rect);
    const at = cell ? rectCentre(cell.frame, cell.lot) : c;
    const far = cell && home !== cell ? 100 + Math.hypot(c.x - at.x, c.z - at.z) : 0;
    for (const side of b.groundSides) {
      const across = side === 'N' || side === 'S';
      const [len, deep] = across ? [t.maxX - t.minX, t.maxZ - t.minZ] : [t.maxZ - t.minZ, t.maxX - t.minX];
      const fronts = Math.max(1, Math.round(len / 6.5));
      if (deep < plan.d + 0.3 || (poi ? len < plan.w + 0.3 : len / fronts < 5.2)) continue;
      const quad = poi ? s.quad : Math.min(s.quad, fronts - 1);
      if (taken.has(`${b.id}:${side}:${quad}`)) continue;
      const run: readonly [number, number] | undefined = !poi ? undefined : s.kind === 'bank' ? [len - (plan.w + 2 * SIDE_WALL), len] : [0, GUNS_RUN];
      // A front much narrower than its room squeezes the fittings together: another wall, or another building, before that.
      const squeeze = poi ? 0 : Math.max(0, 0.95 - (len / fronts - 2 * SIDE_WALL) / plan.w) * 2000;
      const score = far + (side === s.side ? 0 : 50) + squeeze;
      if (best && score >= best.score) continue;
      const spec = { ...s, building: b.id, side, quad, run };
      if (poi || !walledUp(layout, b, new Place(spec, 0, b))) best = { spec, score };
    }
  }
  if (!best) throw new Error(`${layout.plan.name}: no front for ${s.id}`);
  taken.add(`${best.spec.building}:${best.spec.side}:${best.spec.quad}`);
  return best.spec;
}

/** The player's flat behind the safehouse's front, its door where the safehouse's place on the pavement is, as near as the wall allows. */
function homeSpec(layout: CityLayout): PlaceSpec<'flat'> {
  const poi = layout.pois.find((p) => p.kind === 'safehouse')!;
  const b = layout.buildings.find((o) => o.special === 'safehouse' && o.frame === poi.frame)!;
  const [x, z] = [localX(b.frame, poi.x, poi.z), localZ(b.frame, poi.x, poi.z)];
  const wide = ROOM_PLANS.flat.w + 2 * SIDE_WALL;
  const fronts = b.groundSides.map((side) => {
    const [x0, z0, x1, z1] = wallOf(b.tiers[0]!, side);
    const len = Math.hypot(x1 - x0, z1 - z0);
    const [ux, uz] = [(x1 - x0) / len, (z1 - z0) / len];
    const from = Math.max(0, Math.min(len - wide, (x - x0) * ux + (z - z0) * uz - SIDE_WALL - ROOM_PLANS.flat.door.x));
    return { side, from, off: Math.abs((x - x0) * uz - (z - z0) * ux) };
  });
  const { side, from } = fronts.reduce((a, c) => (c.off < a.off ? c : a));
  return { id: 'home', kind: 'flat', name: 'Safehouse', building: b.id, side, quad: 0, run: [from, from + wide], poi: poi.id };
}

interface Fronts {
  specs: ReadonlyArray<PlaceSpec>;
  bank: PlaceSpec<'bank'> | null;
  flat: PlaceSpec<'flat'> | null;
}

const fronts = new WeakMap<CityLayout, Fronts>();

/** The fronts the rooms lie behind, chosen once for a layout: its first world moves the shops' markers to their doors, and the flat's is chosen by the marker. */
function frontsOf(layout: CityLayout): Fronts {
  let f = fronts.get(layout);
  if (f) return f;
  // The fronts are named by their building in the game's own city; another seed's has other buildings, and no rooms.
  const taken = new Set<string>();
  const own = layout.seed === CITY_SEED;
  const named = <K extends RoomKind>(s: PlaceSpec<K>) => (layout.shape ? findFront(layout, s, taken) : s);
  f = { specs: own ? PLACE_SPECS.map(named) : [], bank: own ? named(BANK_SPEC) : null, flat: own ? homeSpec(layout) : null };
  fronts.set(layout, f);
  return f;
}

/** Every shop with a room, and the ways in and out. */
export class Places {
  readonly list: readonly Place[];
  /** The bank, null in another seed's city. */
  readonly bank: Place<'bank'> | null;
  /** The player's flat in the safehouse, null in another seed's city. */
  readonly home: Place<'flat'> | null;
  /** The shops, the bank and the flat. */
  readonly rooms: ReadonlyArray<Place<RoomKind>>;
  private readonly byFront = new Map<string, Place>();

  constructor(layout: CityLayout) {
    const { specs, bank, flat } = frontsOf(layout);
    this.list = specs.map((s, i) => new Place(s, i, layout.buildings.find((b) => b.id === s.building)!));
    this.bank = bank ? new Place(bank, this.list.length, layout.buildings.find((b) => b.id === bank.building)!) : null;
    this.home = flat ? new Place(flat, this.list.length + 1, layout.buildings.find((b) => b.id === flat.building)!) : null;
    this.rooms = [...this.list, ...(this.bank ? [this.bank] : []), ...(this.home ? [this.home] : [])];
    for (const p of this.list) this.byFront.set(`${p.spec.building}:${p.spec.side}:${p.spec.quad}`, p);
  }

  /** The place behind a shop front, by its key (storefronts.ts frontKey). */
  behind(key: string): Place | undefined {
    return this.byFront.get(key);
  }

  /** The place the layout's `poi` is. */
  ofPoi(poi: string): Place | undefined {
    return this.list.find((p) => p.spec.poi === poi);
  }

  /** The place whose room (or doorway) (x, z) is in. */
  containing(x: number, z: number, by = 0): Place<RoomKind> | null {
    for (const p of this.rooms) if (p.contains(x, z, by)) return p;
    return null;
  }

  /** Locks a shop's door, or opens it. */
  setShut(p: Place<RoomKind>, shut: boolean): void {
    if (p.lock) p.lock.broken = !shut;
  }

  /** The floor of the bank (and its steps, as a slope) at (x, z), which stands over the pavement: -Infinity anywhere else (0 would be ground over the sea). */
  floorAt(x: number, z: number): number {
    const b = this.bank;
    if (!b) return -Infinity;
    const lx = localX(b.frame, x, z);
    const lz = localZ(b.frame, x, z);
    if (lx < b.rect.minX - 1.5 || lx > b.rect.maxX + 1.5 || lz < b.rect.minZ || lz > b.rect.maxZ) return -Infinity;
    const p = b.local(x, z);
    const { back, d, rise } = b.plan;
    if (p.d >= d) return p.d < d + BACK_STEPS.deep && Math.abs(p.x - back.x) < BACK_STEPS.half ? CURB_H + rise * (1 - (p.d - d) / BACK_STEPS.deep) : -Infinity;
    if (p.d >= 0) return b.floor;
    return p.d > -STEPS && Math.abs(p.x - b.plan.door.x) < STEPS_HALF ? CURB_H + b.plan.rise * (1 + p.d / STEPS) : -Infinity;
  }

  /** Whether a shop's front stands between two people near each other: one in its room and one outside, neither at the door. */
  apart(ax: number, az: number, bx: number, bz: number): boolean {
    const a = this.containing(ax, az);
    const b = this.containing(bx, bz);
    if (a === b) return false;
    const p = (a ?? b)!;
    return Math.abs(p.local(ax, az).x - p.plan.door.x) > p.plan.door.half || Math.abs(p.local(bx, bz).x - p.plan.door.x) > p.plan.door.half;
  }

  /**
   * Where someone at (x, z) on his way to (tx, tz) heads for first when either is in a shop: to the door, through it, and
   * round what stands in the room. Null out on the street, where the way is straight.
   */
  way(x: number, z: number, tx: number, tz: number): Spot | null {
    const to = this.containing(tx, tz);
    const from = this.containing(x, z);
    if (!to && !from) return null;
    if (from && from === to) return from.walk(x, z, tx, tz);
    if (from) {
      const door = from.doorFor(x, z, tx, tz);
      const at = from.local(x, z);
      return Math.abs(at.x - door.x) < 0.3 && Math.abs(at.d - door.d) < STOOP + 0.4 ? door.outside : from.walk(x, z, door.inside.x, door.inside.z);
    }
    const door = to!.doorFor(tx, tz, x, z, true);
    const at = to!.local(x, z);
    return Math.abs(at.x - door.x) < 0.35 && Math.abs(at.d - door.d) < STOOP + 0.8 ? door.inside : door.outside;
  }
}

/** The building's ground floor round its rooms: `tier` less every room in it, as boxes up to the rooms' ceiling, in its plan. */
export function carve(tier: Rect, rooms: ReadonlyArray<Place<RoomKind>>): Rect[] {
  // Each room open to the street, so that nothing is left before it: its front is its own (addPlace).
  return rectsMinus([{ minX: tier.minX, maxX: tier.maxX, minZ: tier.minZ, maxZ: tier.maxZ }], rooms.flatMap((p) => [p.box(0, p.plan.w, -0.5, p.plan.d), ...(p.bay ? [p.bay] : [])]));
}

/** A room's front (its piers and the glass between them, open at the door) and what stands in it. */
export function addPlace(g: StaticGrid, p: Place<PlaceKind | 'flat'>): void {
  const { door, w, pane, front } = p.plan;
  const add = (r: Rect, y0: number, y1: number, tag: 'wall' | 'glass' | 'door' | 'fitting') => g.addPlanBox(p.frame, r, y0, y1, tag);
  // The window is on the door's wider side.
  const [d0, d1] = [door.x - door.half, door.x + door.half];
  if (pane) {
    const [a, b] = pane;
    for (const [x0, x1] of [[0, a], [b, d0], [d1, w]] as const) add(p.box(x0, x1, -0.06, FRONT_WALL), p.floor - 0.15, p.ceiling, 'wall');
    add(p.box(a, b, -0.06, FRONT_WALL), p.floor - 0.15, p.floor + front.bulk, 'wall');
    add(p.box(a, b, 0, 0.06), p.floor + front.bulk, p.floor + front.top, 'glass');
    add(p.box(a, b, -0.06, FRONT_WALL), p.floor + front.top, p.ceiling, 'wall');
    add(p.box(d0, d1, -0.06, FRONT_WALL), p.floor + DOOR_H, p.ceiling, 'wall');
    for (const s of p.solids) add(s, p.floor - 0.15, s.y1, 'fitting');
    return;
  }
  const [win, post, end] = d0 > w - d1 ? [[0, d0 - 0.16], [d0 - 0.16, d0], [d1, w]] : [[d1 + 0.16, w], [d1, d1 + 0.16], [0, d0]];
  add(p.box(win[0]!, win[1]!, -0.06, FRONT_WALL), p.floor - 0.15, p.ceiling, 'glass');
  add(p.box(post[0]!, post[1]!, -0.06, FRONT_WALL), p.floor - 0.15, p.ceiling, 'wall');
  add(p.box(end[0]!, end[1]!, -0.06, FRONT_WALL), p.floor - 0.15, p.ceiling, 'wall');
  add(p.box(door.x - door.half, door.x + door.half, -0.06, FRONT_WALL), p.floor + DOOR_H, p.ceiling, 'glass');
  p.lock = add(p.box(door.x - door.half, door.x + door.half, 0, 0.1), p.floor - 0.15, p.floor + DOOR_H, 'door');
  p.lock.broken = true;
  for (const s of p.solids) add(s, p.floor - 0.15, s.y1, 'fitting');
}

/** The door of the bank's vault and the gate before it, in this order after its other colliders: `broken` while they stand open. */
export interface BankLocks {
  gate: StaticCollider;
  vault: StaticCollider;
  /** The vault's door where it stands open. */
  leaf: StaticCollider;
  /** The door to the loading bay, locked until the gate stands open. */
  back: StaticCollider;
}

/** The bank's front, its inner walls and what stands in it, the wall and the roof of its loading bay. */
export function addBank(g: StaticGrid, p: Place<'bank'>): BankLocks {
  const { door, w, d, windows, back, gate, vault, bay } = p.plan;
  const add = (r: Rect, y0: number, y1: number, tag: 'wall' | 'glass' | 'door' | 'fitting') => g.addPlanBox(p.frame, r, y0, y1, tag);
  const out = p.floor - 0.51;
  // The front: glass in its windows over a stone sill, wall between them, doors and glass over them in the middle of their bay.
  const doorway: [number, number] = [door.x - door.half, door.x + door.half];
  const holes = [...windows, doorway].sort((a, b) => a[0] - b[0]);
  let at = 0;
  for (const [a, b] of [...holes, [w, w] as const]) {
    if (a > at) add(p.box(at, a, -0.06, 0.34), out, p.ceiling, 'wall');
    at = b;
  }
  for (const [a, b] of windows) {
    add(p.box(a, b, -0.06, 0.34), out, p.floor + p.plan.front.bulk, 'wall');
    add(p.box(a, b, 0.18, 0.3), p.floor + p.plan.front.bulk, p.ceiling, 'glass');
  }
  add(p.box(doorway[0], doorway[1], 0.58, 0.7), p.floor + door.h!, p.ceiling, 'glass');
  p.lock = add(p.box(doorway[0], doorway[1], 0.58, 0.7), out, p.floor + door.h!, 'door');
  p.lock.broken = true;
  for (const s of p.solids) add(s, s.y0, s.y1, s.y1 >= p.ceiling ? 'wall' : s.id === 'screen' || s.id.startsWith('officeGlass') ? 'glass' : 'fitting');
  // The wall to the bay round its door, and what is over the bay.
  add(p.box(Math.max(0, bay.x0), back.x - back.half, d - 0.12, d), out, p.ceiling, 'wall');
  add(p.box(back.x + back.half, bay.x1, d - 0.12, d), out, p.ceiling, 'wall');
  add(p.box(back.x - back.half, back.x + back.half, d - 0.12, d), p.floor + back.h, p.ceiling, 'wall');
  add(p.bay!, CURB_H + bay.h, p.ceiling, 'wall');
  const locks = {
    gate: add(p.box(gate.x0, gate.x1, gate.d - 0.04, gate.d + 0.04), out, p.floor + 2.5, 'door'),
    vault: add(p.box(vault.x - vault.half, vault.x + vault.half, vault.d - 0.2, vault.d + 0.2), out, p.floor + 2.25, 'door'),
    leaf: add(p.box(vault.x + vault.half + 0.02, vault.x + vault.half + 0.4, vault.d + 0.25, vault.d + 1.75), out, p.floor + 2.25, 'door'),
    back: add(p.box(back.x - back.half, back.x + back.half, d - 0.1, d), out, p.floor + back.h, 'door'),
  };
  locks.leaf.broken = true;
  return locks;
}
