// The shops a player can walk into: which shop fronts have a real room behind them, where each room lies, what stands in
// it, and the way in and out by its door. One room plan per kind (shopRooms.json, in metres: x across the front from the
// left as seen from the street, d in from the wall), which the pictures of the rooms are built from too
// (scripts/assets/places), so what is drawn is what stands there. Nothing here draws random numbers: the list is fixed.

import { CITY_SEED, CURB_H } from './constants';
import type { StaticCollider, StaticGrid } from './colliders';
import { rectsMinus, type Building, type CityLayout, type Rect, type Side } from './layout';
import ROOMS from './shopRooms.json' with { type: 'json' };

export type PlaceKind = keyof typeof ROOMS;
export type GoodsKind = 'drink' | 'snack' | 'coffee' | 'beer' | 'bottle' | 'meal' | 'outfit';

export interface RoomSolid {
  id: string;
  x0: number;
  x1: number;
  d0: number;
  d1: number;
  /** Height over the room's floor (m). */
  h: number;
}

export interface RoomPlan {
  /** The window: its sill, its head and how many panes it has. */
  front: { bulk: number; top: number; bays: number };
  w: number;
  d: number;
  h: number;
  door: { x: number; half: number };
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

export const ROOM_PLANS = ROOMS as unknown as Readonly<Record<PlaceKind, RoomPlan>>;

export interface PlaceSpec {
  id: string;
  kind: PlaceKind;
  name: string;
  /** The shop front it stands behind: the building, its wall and the front's place along it (render/city/storefronts.ts frontKey). */
  building: number;
  side: Side;
  quad: number;
  /** Where the front starts and ends along the wall (m), where the wall's fronts are not equal: one with a door of its own (buildings.ts frontageSplit). */
  run?: readonly [number, number];
  /** The layout's place it is (a gun shop): its counter is where that is used. */
  poi?: string;
}

/** Every shop with a room, in the order of its colliders (add new ones at the end). */
export const PLACE_SPECS: readonly PlaceSpec[] = [
  { id: 'deli_hill', kind: 'deli', name: 'Corner Deli', building: 160, side: 'N', quad: 2 },
  { id: 'diner_mid', kind: 'diner', name: 'Midtown Diner', building: 160, side: 'E', quad: 0 },
  { id: 'liquor_mid', kind: 'liquor', name: 'Midtown Liquor', building: 153, side: 'N', quad: 0 },
  { id: 'deli_north', kind: 'deli', name: 'Hillcrest Deli', building: 3, side: 'N', quad: 0 },
  { id: 'deli_beach', kind: 'deli', name: 'Ocean Deli', building: 126, side: 'E', quad: 1 },
  { id: 'clothes_beach', kind: 'clothes', name: 'Wipeout', building: 125, side: 'E', quad: 0 },
  { id: 'diner_beach', kind: 'diner', name: 'Ocean Diner', building: 50, side: 'E', quad: 3 },
  { id: 'liquor_south', kind: 'liquor', name: 'Southgate Liquor', building: 450, side: 'N', quad: 1 },
  { id: 'guns_south', kind: 'guns', name: 'Bang Bang Guns', building: 456, side: 'N', quad: 0, run: [0, 5.6], poi: 'guns_south' },
  { id: 'guns_west', kind: 'guns', name: 'Bang Bang Guns', building: 208, side: 'E', quad: 0, run: [0, 5.2], poi: 'guns_west' },
];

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

/** A solid of a room in the world. */
export interface PlaceSolid extends Rect {
  id: string;
  y1: number;
}

/** One shop with its room. */
export class Place {
  readonly plan: RoomPlan;
  /** The front from its left end as seen from the street: where it starts, the way along it and the way in. */
  readonly ax: number;
  readonly az: number;
  readonly ux: number;
  readonly uz: number;
  readonly len: number;
  /** The room between its walls. */
  readonly rect: Rect;
  readonly floor: number;
  readonly ceiling: number;
  /** World metres along the front for one of the plan's. */
  readonly scale: number;
  readonly solids: PlaceSolid[];
  /** The doorway's middle on the wall's line, and the spots before it on the pavement and behind it. */
  readonly door: Spot;
  readonly outside: Spot;
  readonly inside: Spot;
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
    readonly spec: PlaceSpec,
    readonly index: number,
    building: Building,
  ) {
    const plan = ROOM_PLANS[spec.kind];
    this.plan = plan;
    const t = building.tiers[0]!;
    const [x0, z0, x1, z1] = { S: [t.minX, t.maxZ, t.maxX, t.maxZ], E: [t.maxX, t.maxZ, t.maxX, t.minZ], N: [t.maxX, t.minZ, t.minX, t.minZ], W: [t.minX, t.minZ, t.minX, t.maxZ] }[spec.side] as [number, number, number, number];
    const wall = Math.hypot(x1 - x0, z1 - z0);
    this.ux = (x1 - x0) / wall;
    this.uz = (z1 - z0) / wall;
    // The wall's fronts are equal (buildings.ts frontageSplit, a wall with no door of its own).
    const len = wall / Math.max(1, Math.round(wall / 6.5));
    const [from, to] = spec.run ?? [len * spec.quad, len * (spec.quad + 1)];
    this.len = to - from;
    this.ax = x0 + this.ux * from;
    this.az = z0 + this.uz * from;
    this.scale = (this.len - 2 * SIDE_WALL) / plan.w;
    this.floor = CURB_H;
    this.ceiling = this.floor + plan.h;
    this.rect = this.box(0, plan.w, FRONT_WALL, plan.d);
    this.solids = plan.solids.map((s) => ({ ...this.box(s.x0, s.x1, s.d0, s.d1), id: s.id, y1: this.floor + s.h }));
    this.door = this.at(plan.door.x, 0);
    this.outside = this.at(plan.door.x, -STOOP);
    this.inside = this.at(plan.door.x, STOOP);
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
        const inWalls = x > CLEAR && x < plan.w - CLEAR && d > (Math.abs(x - plan.door.x) < plan.door.half - 0.3 ? 0 : CLEAR + FRONT_WALL) && d < plan.d - CLEAR;
        if (inWalls && !plan.solids.some((s) => Math.hypot(Math.max(s.x0 - x, x - s.x1, 0), Math.max(s.d0 - d, d - s.d1, 0)) < CLEAR)) this.open[j * this.nx + i] = 1;
      }
    }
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

  /** The world box round the plan's x0..x1, d0..d1. */
  box(x0: number, x1: number, d0: number, d1: number): Rect {
    const a = this.at(x0, d0);
    const b = this.at(x1, d1);
    return { minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z) };
  }

  /** Whether (x, z) is in the room or its doorway, `by` metres past its walls and the front's line. */
  contains(x: number, z: number, by = 0): boolean {
    const r = this.rect;
    if (x < r.minX - 1 || x > r.maxX + 1 || z < r.minZ - 1 || z > r.maxZ + 1) return false;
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

/** Every shop with a room, and the ways in and out. */
export class Places {
  readonly list: readonly Place[];
  private readonly byFront = new Map<string, Place>();

  constructor(layout: CityLayout) {
    // The fronts are named by their building in the game's own city; another seed's has other buildings, and no rooms.
    const specs = layout.seed === CITY_SEED ? PLACE_SPECS : [];
    this.list = specs.map((s, i) => new Place(s, i, layout.buildings.find((b) => b.id === s.building)!));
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
  containing(x: number, z: number, by = 0): Place | null {
    for (const p of this.list) if (p.contains(x, z, by)) return p;
    return null;
  }

  /** Locks a shop's door, or opens it. */
  setShut(p: Place, shut: boolean): void {
    if (p.lock) p.lock.broken = !shut;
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
      const at = from.local(x, z);
      const off = Math.abs(at.x - from.plan.door.x);
      return off < 0.3 && at.d < STOOP + 0.4 ? from.outside : from.walk(x, z, from.inside.x, from.inside.z);
    }
    const at = to!.local(x, z);
    return Math.abs(at.x - to!.plan.door.x) < 0.35 && at.d > -STOOP - 0.8 ? to!.inside : to!.outside;
  }
}

/** The building's ground floor round its rooms: `tier` less every room in it, as boxes up to the rooms' ceiling. */
export function carve(tier: Rect, rooms: readonly Place[]): Rect[] {
  // Each room open to the street, so that nothing is left before it: its front is its own (addPlace).
  return rectsMinus([{ minX: tier.minX, maxX: tier.maxX, minZ: tier.minZ, maxZ: tier.maxZ }], rooms.map((p) => p.box(0, p.plan.w, -0.5, p.plan.d)));
}

/** A room's front (its piers and the glass between them, open at the door) and what stands in it. */
export function addPlace(g: StaticGrid, p: Place): void {
  const { door, w } = p.plan;
  const add = (r: Rect, y0: number, y1: number, tag: 'wall' | 'glass' | 'door' | 'fitting') => g.addBox(r.minX, r.minZ, r.maxX, r.maxZ, y0, y1, tag);
  // The window is on the door's wider side.
  const [d0, d1] = [door.x - door.half, door.x + door.half];
  const [win, post, end] = d0 > w - d1 ? [[0, d0 - 0.16], [d0 - 0.16, d0], [d1, w]] : [[d1 + 0.16, w], [d1, d1 + 0.16], [0, d0]];
  add(p.box(win[0]!, win[1]!, -0.06, FRONT_WALL), p.floor - 0.15, p.ceiling, 'glass');
  add(p.box(post[0]!, post[1]!, -0.06, FRONT_WALL), p.floor - 0.15, p.ceiling, 'wall');
  add(p.box(end[0]!, end[1]!, -0.06, FRONT_WALL), p.floor - 0.15, p.ceiling, 'wall');
  add(p.box(door.x - door.half, door.x + door.half, -0.06, FRONT_WALL), p.floor + DOOR_H, p.ceiling, 'glass');
  p.lock = add(p.box(door.x - door.half, door.x + door.half, 0, 0.1), p.floor - 0.15, p.floor + DOOR_H, 'door');
  p.lock.broken = true;
  for (const s of p.solids) add(s, p.floor - 0.15, s.y1, 'fitting');
}
