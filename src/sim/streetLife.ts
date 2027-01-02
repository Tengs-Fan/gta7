// What people on the pavements do besides walk: sit on the benches, stand together in twos and threes, look in the shop
// windows, lean on a wall with a cigarette or without, and wait at the bus stops (PedSystem hands them over to it;
// waiting at a crossing stays in peds.ts).
//
// Who stops, where and for how long comes from a hash of his id, the place and the time, not from the simulation's random
// stream, so the stream runs as it did wherever nobody stops (the seated people put on the benches as the streets fill
// round an arriving player take their looks from a generator of their own). Someone who gets up and runs (from gunfire,
// a car, his bench going over) draws from the stream as anyone running does (PedSystem.flee: how long, and which side of
// the pavement). Nothing starts while a clock runs (TrafficSystem.onTheClock), and the people in one finish it and walk
// on as one starts: the street runs, the fares and the timed missions are tuned on pavements of people who only walk.

import { angleDiff, clamp, lerp, moveAngleTowards, pointSegDist, smoothstep } from '../core/math';
import { Rng } from '../core/rng';
import { WATER_Y } from '../world/constants';
import { PENDER_CAFE } from '../world/country/pender';
import { KILN_COUNTERS } from '../world/country/inlet';
import { MARKET as CEDAR_MARKET, PRODUCE_STANDS, QUAY } from '../world/country/harbour';
import { ALDER_LOGS, onAlderSand } from '../world/country/alderBeach';
import { onSouthLookout } from '../world/country/westSeawall';
import { busStops, type BusStop } from '../world/busStops';
import { localX, localZ, toWorld, worldHeading } from '../world/frame';
import { hashInts, type District } from '../world/layout';
import type { StaticCollider } from '../world/colliders';
import { isWoman, randomAppearance, streetLoad, workwear } from './appearance';
import { Boardwalks, busy, closed, type Porch } from './boardwalks';
import { makeBrain, type PedBrain } from './brains';
import { TRADER_Z } from './cedarMarket';
import { BUYERS, marketStalls, quayAt, sandBeds, SELLER } from '../world/quays';
import { containerDoors } from '../world/containers';
import { shopDoors, type ShopDoor } from '../world/shopDoors';
import { bustle } from './pavements';
import { squareStops, stoneSeats, type SquareUse } from '../world/squares';
import { STONE_SEATS, type Character, type CharacterAct, type Vehicle } from './entities';
import { SKELETON } from './pose';
import { STREETCAR_DOORS } from './specs';
import type { Sim } from './sim';

/**
 * Where someone sits on a bench, in the bench's frame (+x along it, +y up, +z out of the seat; the prop's `rot` turns
 * +z to (sin rot, cos rot)). The renderer's bench (render/furniture.ts BENCH_SEAT) has its seat's top 0.4625 m up and
 * its slats from z -0.205 to 0.145: the hip joints sit a thigh's half thickness over the slats, a little ahead of their
 * middle, and the soles rest on the ground a shin ahead of the seat's front edge. Two sit side by side, at `seats`.
 */
export const BENCH_SIT = {
  hipY: 0.54,
  hipZ: 0.03,
  seats: [-0.42, 0.42] as readonly number[],
  /** The soles: this far either side of the hips' centre and this far out from the bench. */
  footX: 0.13,
  footZ: 0.4,
  /** The hands rest on the thighs, this far apart, up and out from the bench. */
  handX: 0.13,
  handY: 0.6,
  handZ: 0.18,
  /** He sits up, a little forward over his knees. */
  recline: -0.06,
} as const;

/** How long (s) sitting down and getting up take; getting up to run from something, RISE_FAST. */
export const SIT_DOWN = 0.9;
export const SIT_UP = 0.7;
export const RISE_FAST = 0.35;
/** Killed further down onto a bench than this (Character.sit), he slumps where he sits; not so far, he falls off it. */
export const SLUMP_FROM = 0.5;

type P3 = { x: number; y: number; z: number };

/** A sitter's pose in his own frame (origin c.pos, +z his heading), for CrowdView to draw as it draws a rider. */
export interface SitPose {
  hip: P3;
  recline: number;
  hands: [P3, P3];
  feet: [P3, P3];
}

export function makeSitPose(): SitPose {
  return { hip: { x: 0, y: 0, z: 0 }, recline: 0, hands: [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }], feet: [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }] };
}

/**
 * The pose of someone `sit` of the way down onto a bench (0 standing at its front, 1 seated), `scale` his height: his
 * position goes from the stand point to the seat as he sits, so his hips stay over it while they sink to the seat, his
 * feet stay on the ground and come out ahead of him, and his hands come in from his sides to his thighs.
 */
export function sitPose(sit: number, scale: number, out: SitPose = makeSitPose()): SitPose {
  const k = smoothstep(0, 1, sit);
  out.hip.x = 0;
  out.hip.y = lerp(SKELETON.hipY * scale, BENCH_SIT.hipY, k);
  out.hip.z = 0;
  out.recline = BENCH_SIT.recline * k;
  const fz = (BENCH_SIT.footZ - BENCH_SIT.hipZ) * k;
  const hz = (BENCH_SIT.handZ - BENCH_SIT.hipZ) * k;
  const hy = lerp(SKELETON.hipY * scale - 0.03, BENCH_SIT.handY, k);
  for (const side of [0, 1] as const) {
    const sd = side === 0 ? 1 : -1;
    const f = out.feet[side];
    f.x = sd * lerp(0.11 * scale, BENCH_SIT.footX, k);
    f.y = 0;
    f.z = fz;
    const h = out.hands[side];
    h.x = sd * lerp(0.27 * scale, BENCH_SIT.handX, k);
    h.y = hy;
    h.z = hz;
  }
  return out;
}

/** A bench people can sit on, in the world: its prop, frame, the stand point in front of its seats and its way in. */
interface Bench {
  prop: number;
  porch?: Porch;
  x: number;
  y: number;
  z: number;
  /** Out of the seat (sin rot, cos rot) and along it to +x (cos rot, -sin rot). */
  fx: number;
  fz: number;
  ax: number;
  az: number;
  /**
   * How far out (local z) is clear of its collider at both seats, and how far out a sitter stands to sit down and as he
   * gets up: SIT_FRONT, or that if it is nearer. A bench set across the axes (the ones round the parks' fountains) has
   * an upright box round it as its collider, clear only 1.3 m out; from there he would glide back onto the seat.
   */
  stand: number;
  front: number;
  district: District;
  collider: StaticCollider | null;
  /** The walking edge it is reached from, and the point on it nearest the stand point. */
  edgeA: number;
  edgeB: number;
  leaveX: number;
  leaveZ: number;
  /** On which of the places off the street (world/squares.ts) it stands, if on one. */
  use: SquareUse | undefined;
  /** Where along it its seats are. */
  at: readonly number[];
  seats: Array<Character | null>;
}

/** A place on the pavement in front of a shop window, or before a market's stall, facing it. */
interface WindowSpot {
  porch?: Porch;
  /** In the open: nobody stands there in the rain. */
  stall?: boolean;
  /** On which of the places off the street it is (world/squares.ts), if on one. */
  use?: SquareUse;
  /** The walking edge it is reached from. */
  edgeA: number;
  edgeB: number;
  x: number;
  z: number;
  yaw: number;
  district: District;
  /** Who stands there, if anyone. */
  by: Character | null;
}

/** A place someone stands at for a while: his back to a wall, or by a bus stop facing the road. */
interface Post extends WindowSpot {
  elm?: PedBrain['elm'];
  kind: 'wall' | 'bus' | 'work' | 'film';
  /** Which bus stop, or -1. */
  stop: number;
  /** Behind the counter of a market's stall, by day in dry weather, or in a fenced yard, or too far in from the pavement: he who works there was there before, and stays. */
  inside: boolean;
}

/** Two or three people stopped together on the pavement. */
interface Group {
  id: number;
  members: Character[];
  until: number;
  /** By when every member must have got to his place, or they go on their way. */
  gather: number;
  club?: boolean;
}

/** Where two or three stand and talk on a place off the street, and the group that does. */
interface Talk {
  use: SquareUse | 'club';
  x: number;
  z: number;
  yaw: number;
  edgeA: number;
  edgeB: number;
  group: number;
}

/** Where someone stands to sit down (m out from the bench's middle), and the furthest out its collider may keep him. */
const SIT_FRONT = 0.72;
const STAND_FAR = 1.6;
/** The seat on a lounger is this far (m) from its middle towards its foot. */
const LOUNGER_FOOT = 0.6;
/** The loungers' numbers in place of a prop's (Bench.prop, Character.seatProp), past every prop's. */
const LOUNGERS = 1e6;
/** How far (m) from a bench the walk it is reached from may be. */
const WAY_FAR = 45;

const SALT_SIT = 0x5eed01;
const SALT_CHAT = 0x5eed02;
const SALT_SHOP = 0x5eed03;
const SALT_WANT = 0x5eed04;
const SALT_LIFE = 0x5eed05;
const SALT_POST = 0x5eed06;

/** A hash of a few integers as a fraction in [0, 1). */
function hash01(...xs: number[]): number {
  return (hashInts(...xs) >>> 0) / 4294967296;
}

/** How many seats a bench wants filled changes every BENCH_SLOT s (by a hash of the bench and the slot). */
const BENCH_SLOT = 150;
/** Of the passers-by on a bench's stretch with a seat it wants filled, this share sit down. */
const SIT_TAKE = 0.8;
/**
 * Sitting (s): from SIT_MIN to SIT_MAX, in a park or on the front a quarter of SIT_LONG to all of it more (few people pass the benches in
 * the middle of a park, so one that has emptied stays empty: at a minute more, half of them had by the time a player had
 * been in the park two minutes).
 */
const SIT_MIN = 30;
const SIT_MAX = 100;
const SIT_LONG = 240;
/** A bench further than this (m) from its walking edge is in a park or a square: people walk in to it across the grass. */
const BENCH_NEAR = 3;
/**
 * Someone not at the bench or the window he has chosen this long (s) after the walk there should have taken him goes on
 * his way (PedBrain.waitTimer counts up to it from minus that walk: they are chosen from up to 75 m off, at the far end
 * of the stretch, and with a flat 30 s two in five of those making for a window turned away on the way).
 */
const LATE = 12;
/** He makes for the pavement's line this far (m) ahead of him. */
const ON_LINE = 2.5;
/** Rain heavier than this sends people from the benches and keeps them off. */
const RAIN = 0.2;
/** The seated people put on the benches as the streets fill round an arriving player: out to this far (m) from him. */
const SEAT_SPAWN_FAR = 95;

/** Standing together: how long (s), and how near (m) the others must be to the one who stops. */
const CHAT_MIN = 20;
const CHAT_MAX = 60;
const CHAT_REACH = 7;
/** The group stands this far (m) off the walking line to the building's side; the walkers keep within 0.6 m of it. */
const CHAT_OFF = 1.3;
/** Looking in a window (s), and the window spots' spacing (m) along a shop front. */
const SHOP_MIN = 5;
const SHOP_MAX = 15;
const SHOP_STEP = 5;
/**
 * A window spot is this far (m) out from the shop front, and no further than SHOP_LINE m from the walking line (most
 * shop fronts stand 2 to 6 m back from it, over the pavement and a forecourt), with the way over to it open.
 */
const SHOP_OUT = 0.75;
const SHOP_LINE = 6.5;
/** Squares (m) the pavements are looked up by, and how near (m) one is found by them: farther than SHOP_LINE. */
const NET = 16;
const NET_REACH = 8;
const netKey = (i: number, k: number) => k * 4096 + i;

/**
 * Someone with his back to a wall stands this far (m) out from it (the renderer leans him back onto it), this far from
 * the building's corner, where its fronts are wall and not window.
 */
export const LEAN_OUT = 0.42;
const LEAN_CORNER = 0.75;
/** At a bus stop they stand in a row from the post, this far (m) off it and apart. */
const QUEUE = [1.15, 1.95, 2.9] as const;

/** Where one stands to get on a bus by its front door and is set down (its frame: x out to the kerb's side, z ahead), as render/people/boarding.ts climbs from there. */
export const BUS_DOOR = { x: -1.8, z: 4.76 } as const;
const doorAhead = (v: Vehicle): number => STREETCAR_DOORS[v.kind] ?? BUS_DOOR.z;
/** How long the doors take to open, one takes up or down the steps before the next may, and he is on them in all (s). */
const DOORS_OPEN = 0.7;
const STEPS = 1.5;
const STEPS_ALL = 2.3;
/** Whoever has not reached the door in this long (s) is left behind. */
const MISSES_BUS = 7;
/** (To a streetcar he has a lane to cross.) */
const MISSES_STREETCAR = 11;
/** Off the wall at North Star TV, on the short walk to Jo's counter and through the handover. */
const PICK_UP_COFFEE = 2;
/** What someone at a bus stop is up to (PedBrain.phase, past those of any post): on his way to the door, or just off the bus. */
const BOARDS = 10;
const ALIGHTS = 11;

/** He has left the queue and needs his hands free to climb on board. */
export function boardingBus(c: Character): boolean {
  return !c.removed && c.state === 'normal' && c.brain?.mode === 'browse' && c.brain.phase === BOARDS;
}

/** At a shop's door (PedBrain.phase as well): making for it, going in, coming out. */
const TO_DOOR = 12;
const ENTERS = 13;
const LEAVES = 14;
/** Someone going in or out stands DOOR_OUT m before the wall, and is out of sight DOOR_IN m behind it. */
const DOOR_OUT = 0.75;
const DOOR_IN = 1;
/** Nobody comes out of a door, or goes in at one, nearer than this (m) to the player (the leaf stays shut), nor out of the same one within DOOR_REST s. */
const DOOR_NEAR = 12;
const DOOR_REST = 7;
/** The share of the passers-by who go in at a shop on their stretch, where the pavement is not much short of people. */
const DOOR_RATE = 0.8;
const SALT_DOOR = 0x5eed11;

/** A street door (world/shopDoors.ts), the walking edge it is reached from, and when it was last used. */
interface StreetDoor extends ShopDoor {
  edgeA: number;
  edgeB: number;
  used: number;
}

/** A bus at a stop: who is still to get off and on, and who is on its steps. */
interface Call {
  t: number;
  off: number;
  /** In the doorway, set down next. */
  out: Character | null;
  on: Character[];
  /** Up the steps, and for how long yet: then he is one of those nobody sees through its windows. */
  inside: Array<{ c: Character; left: number }>;
  busy: number;
}
/** How long (s) someone leans on a wall, smokes a cigarette and waits for a bus; and the share of his kind who smoke. */
const POST_FOR: Record<'lean' | 'smoke' | 'wait' | 'work' | 'film', readonly [number, number]> = { lean: [35, 120], smoke: [40, 80], wait: [50, 150], work: [90, 240], film: [20, 60] };
const SMOKERS = 0.45;
/** Of the passers-by on a stretch with a post that wants someone, this share stop at it. */
const POST_TAKE = 0.5;
/** The share of the posts wanted at the height of the day, and the least at night. */
const POST_SHARE = { wall: 0.22, bus: 0.6, work: 0.7, film: 0 } as const;
/** The docks' containers have somebody at work at their doors, up to this far (m) from the pavement, so far out from them. */
const WORK_LINE = 32;
const WORK_OUT = 0.55;
/** The share of the places inside the yards with somebody at them; and how long (s) he works there: as long as anyone looks. */
const INSIDE_SHARE = 0.3;
/** The hours a market is open, with somebody at each stall. */
const MARKET = [8, 19] as const;
/** A seller may come to his stall in view from this far (m), and there are some as far off as MARKET_FAR. */
const SELLER_NEAR = 88;
const MARKET_FAR = 108;
/** Of those who stroll by a stall, so many stop at its counter (SHOP_RATE is the shop windows'). */
const BUY_RATE = 0.7;
/** And stays this many times as long as before a window. */
const BUY_LONG = 3;
const STAYS = 1e6;
/**
 * The places off the street: the share of what there is to do there that is wanted at their busiest, how readily two stop
 * to talk, how many people stand and sit at each at its busiest while others walk by, and with how many in all round the
 * player no more come to; and one in how many of the market's stalls has nobody behind it, another one every day.
 */
const STOP_SHARE = 0.6;
const CHAT_THERE = 0.45;
const THERE_MOST: Record<SquareUse, number> = { plaza: 8, lane: 6, hall: 8, market: 6, sand: 6, boats: 3 };
const THERE_IN_ALL = 60;
const STALLS_OFF = 3;
/** How long (s) two or three put there stay together. */
const TALK_FOR = [40, 150] as const;
/** No more groups are put there past this share of its people: the rest look at something, sit or lean. */
const TALK_PART = 0.4;
const POST_NIGHT = 0.25;

/**
 * How busy the benches are: the share of benches wanted occupied by district, at the height of the day.
 * The county's benches and windows are quiet except at Dry Creek's shops, which have their own hours.
 */
const BENCH_SHARE: Record<District, number> = {
  park: 0.9, beachfront: 0.75, midtown: 0.75, downtown: 0.75, hillcrest: 0.4, westside: 0.45, southgate: 0.4, docks: 0.2, country: 0,
};
/** How readily someone stops to talk, and to look in a window, by district (per stretch of pavement walked). */
const CHAT_RATE: Record<District, number> = {
  park: 0.25, beachfront: 0.25, midtown: 0.3, downtown: 0.25, hillcrest: 0.15, westside: 0.25, southgate: 0.25, docks: 0.1, country: 0.15,
};
const SHOP_RATE: Record<District, number> = {
  park: 0, beachfront: 0.3, midtown: 0.4, downtown: 0.3, hillcrest: 0.2, westside: 0.3, southgate: 0.3, docks: 0, country: 0,
};

/**
 * The day's rhythm, 0..1: the offices' districts busiest at lunch, the parks and the front in the afternoon and the
 * evening, all of them quiet at night.
 */
function dayShare(h: number, d: District): number {
  const leisure = d === 'park' || d === 'beachfront';
  if (h < 6) return 0.03;
  if (h < 8) return 0.25;
  if (h < 11) return 0.6;
  if (h < 14) return leisure ? 0.8 : 1;
  if (h < 17) return leisure ? 1 : 0.7;
  if (h < 20) return leisure ? 0.9 : 0.5;
  if (h < 22) return 0.35;
  return 0.12;
}

/** Shops are open from eight to nine. */
function shopsOpen(h: number): boolean {
  return h >= 8 && h < 21;
}

export class StreetLife {
  readonly boardwalks?: Boardwalks;
  private readonly benches: Bench[] = [];
  /** Benches by the walking edge they are reached from (both ways: a * N + b and b * N + a). */
  private readonly benchesByEdge = new Map<number, Bench[]>();
  private readonly windows: WindowSpot[] = [];
  private readonly windowsByEdge = new Map<number, WindowSpot[]>();
  private readonly posts: Post[] = [];
  private readonly elm: Post[] = [];
  private readonly talks: Talk[] = [];
  /** The posts behind the market's counters. */
  private readonly stalls: Post[] = [];
  /** Which kind of thing to do on the squares comes next, and from which counter on. */
  private thereTurn = 0;
  private buyTurn = 0;
  private readonly calls = new Map<Vehicle, Call>();
  private readonly postsByEdge = new Map<number, Post[]>();
  private readonly groups = new Map<number, Group>();
  private readonly doorsByEdge = new Map<number, StreetDoor[]>();
  private nextGroup = 1;
  /** The city's pavements by the squares of NET m they pass within NET_REACH m of, in their own order. */
  private readonly net = new Map<number, Array<readonly [number, number]>>();
  /** Looks and pockets of the seated people put on the benches (not the simulation's stream: see the top). */
  private readonly rng: Rng;
  /** Where the next look for a bench to seat someone on starts, so no bench is always first. */
  private turn = 0;
  private postTurn = 0;

  constructor(private readonly sim: Sim) {
    this.rng = new Rng(hashInts(sim.seed, SALT_LIFE));
    const { walkEdges, countyWalkEdges, nodes } = sim.world.walk;
    // The city, Dry Creek and Southbank have benches. Add the rest of the harbour afterwards for the market.
    this.layNet(walkEdges);
    if (!sim.multiplayer && sim.world.layout.country.places.town.stores.length) {
      this.boardwalks = new Boardwalks(sim.world);
      this.layNet(this.boardwalks.edges);
    }
    this.layNet(sim.world.walk.westWalkEdges);
    this.findBenches();
    this.layNet(countyWalkEdges.filter(([a]) => nodes[a]!.x <= QUAY.maxX));
    this.findWindows();
    this.findPosts();
    this.findTalks();
    this.findDoors();
    sim.events.on('propBroken', (e) => {
      for (const b of this.benches) {
        if (b.prop !== e.index) continue;
        for (const c of b.seats) if (c && this.holds(c, b)) this.sim.peds.flee(c, b.x, b.z, null);
      }
    });
  }

  private edgeKey(a: number, b: number): number {
    return a * this.sim.world.walk.nodes.length + b;
  }

  // ---------------------------------------------------------------------------
  // The places

  private layNet(edges: ReadonlyArray<readonly [number, number]>): void {
    const { nodes } = this.sim.world.walk;
    for (const e of edges) {
      const [a, b] = [nodes[e[0]]!, nodes[e[1]]!];
      const [i1, k1] = [Math.floor((Math.max(a.x, b.x) + NET_REACH) / NET), Math.floor((Math.max(a.z, b.z) + NET_REACH) / NET)];
      for (let k = Math.floor((Math.min(a.z, b.z) - NET_REACH) / NET); k <= k1; k++) {
        for (let i = Math.floor((Math.min(a.x, b.x) - NET_REACH) / NET); i <= i1; i++) {
          const list = this.net.get(netKey(i, k));
          if (list) list.push(e);
          else this.net.set(netKey(i, k), [e]);
        }
      }
    }
  }

  /** Every pavement within NET_REACH m of a place, and some that are farther. */
  private edgesBy(x: number, z: number): ReadonlyArray<readonly [number, number]> {
    return this.net.get(netKey(Math.floor(x / NET), Math.floor(z / NET))) ?? [];
  }

  private findBenches(): void {
    const world = this.sim.world;
    const props = world.layout.props;
    const colliders = new Map<number, StaticCollider>();
    for (const col of world.grid.colliders) if (col.propIndex >= 0 && col.tag === 'bench') colliders.set(col.propIndex, col);
    const add = (i: number, p: { x: number; y: number; z: number; rot: number }, at: readonly number[], collider: StaticCollider | null) => {
      const fx = Math.sin(p.rot);
      const fz = Math.cos(p.rot);
      const ax = Math.cos(p.rot);
      const az = -Math.sin(p.rot);
      // The stand point: the nearest out from the seat that is clear at both seats, on dry level ground off the road.
      let stand = -1;
      for (let k = 0.7; k <= STAND_FAR + 1e-6 && stand < 0; k += 0.05) {
        let ok = true;
        for (const sx of at) {
          const x = p.x + ax * sx + fx * k;
          const z = p.z + az * sx + fz * k;
          const ground = world.freeGround(x, z, 0.36);
          if (ground === null || world.isOnRoad(x, z) || Math.abs(ground - p.y) > 0.2) {
            ok = false;
            break;
          }
        }
        if (ok) stand = k;
      }
      if (stand < 0) return;
      const sx = p.x + fx * stand;
      const sz = p.z + fz * stand;
      // The index preserves edge order. Within its reach the first clear way is also the nearest citywide.
      const way = this.wayIn(sx, sz, this.edgesBy(sx, sz), NET_REACH) ?? this.wayIn(sx, sz);
      if (!way) return;
      const { a: ea, b: eb, x: lx, z: lz } = way;
      const district = world.districtAt(p.x, p.z);
      const bench: Bench = {
        prop: i, x: p.x, y: p.y, z: p.z, fx, fz, ax, az, stand, front: Math.min(stand, SIT_FRONT),
        district: district === 'beach' || district === 'sea' || quayAt(world.layout.plan, p.x, p.z) || onSouthLookout(p.x, p.z) || onAlderSand(p.x, p.z) ? 'beachfront' : district,
        collider, use: world.walk.squareNodes.get(ea) ?? world.walk.squareNodes.get(eb),
        edgeA: ea, edgeB: eb, leaveX: lx, leaveZ: lz, at, seats: at.map(() => null),
      };
      if (district === 'country') bench.porch = this.boardwalks?.byBench(p.x, p.z);
      this.benches.push(bench);
      for (const key of [this.edgeKey(ea, eb), this.edgeKey(eb, ea)]) {
        const list = this.benchesByEdge.get(key);
        if (list) list.push(bench);
        else this.benchesByEdge.set(key, [bench]);
      }
    };
    // Keep every city seat's index, including the stone seats below. The crowd
    // uses that index to pair neighbours for a conversation.
    const boardwalk: number[] = [];
    props.forEach((p, i) => {
      if (p.kind !== 'bench') return;
      if (this.boardwalks?.contains(p.x, p.z) || onSouthLookout(p.x, p.z)) boardwalk.push(i);
      else add(i, p, BENCH_SIT.seats, colliders.get(i) ?? null);
    });
    // The loungers on a quay's sand, which are no props: one sits on the foot of each.
    sandBeds(world.layout).flatMap((b) => b.loungers).forEach((l, k) => {
      const [x, z] = [l.x + Math.sin(l.rot) * LOUNGER_FOOT, l.z + Math.cos(l.rot) * LOUNGER_FOOT];
      add(LOUNGERS + k, { x, y: world.groundHeight(x, z), z, rot: l.rot }, [0], null);
    });
    const seats = stoneSeats(world.layout);
    seats.forEach((s, k) => {
      const n = Math.floor(s.long / 0.9);
      const y = world.groundHeight(s.x + Math.sin(s.rot), s.z + Math.cos(s.rot));
      add(STONE_SEATS + k, { x: s.x, y, z: s.z, rot: s.rot }, Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * 0.9), null);
    });
    for (const i of boardwalk) add(i, props[i]!, BENCH_SIT.seats, colliders.get(i) ?? null);
    // The outer row of cedar logs faces the water. People approach over
    // the firm sand, and stand up on the same side as on a stone seat.
    if (world.layout.plan.name === 'lakefront') ALDER_LOGS.forEach(({ f, seat }, k) => {
      if (!seat) return;
      add(STONE_SEATS + seats.length + k, { x: f.x, y: world.groundHeight(f.x, f.z), z: f.z, rot: f.rot - Math.PI / 2 },
        BENCH_SIT.seats, null);
    });
  }

  /**
   * The point of the pavements from which someone can walk straight to (x, z), and its edge: the nearest point of the
   * nearest edge as a rule; where the bench itself, a tree or a fountain is in the way, the nearest that has none.
   */
  private wayIn(x: number, z: number, among?: ReadonlyArray<readonly [number, number]>, reach = WAY_FAR): { a: number; b: number; x: number; z: number } | null {
    const walk = this.sim.world.walk;
    const edges = among ?? (this.boardwalks?.contains(x, z) ? this.boardwalks.edges : onSouthLookout(x, z) || onAlderSand(x, z) ? walk.westWalkEdges : walk.walkEdges);
    const ways: Array<{ a: number; b: number; x: number; z: number; d: number }> = [];
    for (const [a, b] of edges) {
      const na = walk.nodes[a]!;
      const nb = walk.nodes[b]!;
      if (Math.min(na.x, nb.x) - x > reach || x - Math.max(na.x, nb.x) > reach || pointSegDist(x, z, na.x, na.z, nb.x, nb.z) > reach) continue;
      const ex = nb.x - na.x;
      const ez = nb.z - na.z;
      const el = Math.hypot(ex, ez) || 1;
      const foot = clamp(((x - na.x) * ex + (z - na.z) * ez) / el, 0, el);
      for (let s = foot % 2; s <= el; s += 2) {
        const px = na.x + (ex * s) / el;
        const pz = na.z + (ez * s) / el;
        const d = Math.hypot(px - x, pz - z);
        if (d <= reach) ways.push({ a, b, x: px, z: pz, d });
      }
    }
    ways.sort((p, q) => p.d - q.d);
    return ways.find((w) => this.open(w.x, w.z, x, z)) ?? null;
  }

  private findWindows(): void {
    const world = this.sim.world;
    const elm = [...world.eastElm.values()];
    const add = (x: number, z: number, yaw: number, stall?: true, porch?: Porch) => {
      if (!world.isFree(x, z, 0.36) || world.isOnRoad(x, z)) return;
      const { best, edge, lx, lz } = this.nearestEdge(x, z);
      if (!edge || best > SHOP_LINE || !this.open(lx, lz, x, z)) return;
      const district = world.districtAt(x, z);
      const spot: WindowSpot = { x, z, yaw, district: district === 'beach' || district === 'sea' ? 'beachfront' : district, by: null, edgeA: edge[0], edgeB: edge[1], ...(stall && { stall, use: world.walk.squareNodes.get(edge[0]) ?? world.walk.squareNodes.get(edge[1]) }) };
      // Leave the market's cycle through city windows and stalls unchanged.
      if (porch) spot.porch = porch;
      else this.windows.push(spot);
      for (const key of [this.edgeKey(edge[0], edge[1]), this.edgeKey(edge[1], edge[0])]) {
        const list = this.windowsByEdge.get(key);
        if (list) list.push(spot);
        else this.windowsByEdge.set(key, [spot]);
      }
    };
    for (const bd of world.layout.buildings) {
      if (bd.ground !== 'shops') continue;
      const t = bd.tiers[0];
      if (!t) continue;
      for (const side of bd.groundSides) {
        // The front's ends and its outward normal.
        const [x0, z0, x1, z1, nx, nz] =
          side === 'S' ? [t.minX, t.maxZ, t.maxX, t.maxZ, 0, 1]
          : side === 'N' ? [t.minX, t.minZ, t.maxX, t.minZ, 0, -1]
          : side === 'E' ? [t.maxX, t.minZ, t.maxX, t.maxZ, 1, 0]
          : [t.minX, t.minZ, t.minX, t.maxZ, -1, 0];
        const len = Math.hypot(x1 - x0, z1 - z0);
        for (let s = 2.5; s <= len - 2.5; s += SHOP_STEP) {
          const { x, z } = toWorld(bd.frame, x0 + ((x1 - x0) * s) / len + nx * SHOP_OUT, z0 + ((z1 - z0) * s) / len + nz * SHOP_OUT);
          // East Elm's painted shutters and counters have their own stops. Keep the other shops on the same building.
          if (elm.some(({ frame, width }) => Math.abs(localZ(frame, x, z) - SHOP_OUT) < 0.01 && Math.abs(localX(frame, x, z)) <= width / 2)) continue;
          add(x, z, worldHeading(bd.frame, Math.atan2(-nx, -nz)));
        }
      }
    }
    for (const q of marketStalls(world.layout.plan)) {
      const [fx, fz] = [Math.sin(q.rot), Math.cos(q.rot)];
      for (const a of BUYERS.along) add(q.x + fz * a + fx * BUYERS.out, q.z - fx * a + fz * BUYERS.out, q.rot + Math.PI, true);
    }
    if (world.layout.plan.name === 'lakefront') {
      for (const x of PRODUCE_STANDS) for (const dx of BUYERS.along) add(x + dx, 107.08, Math.PI, true);
      for (const p of PENDER_CAFE) for (const dx of BUYERS.along) add(p.x + dx, p.z + 2.41, Math.PI, true);
      for (const p of KILN_COUNTERS) for (const dx of BUYERS.along) add(p.x + dx, p.front - 0.82, 0, true);
    }
    // What the market hall sells lies under its awnings.
    for (const s of squareStops(world.layout)) if (s.act === 'none') add(s.x, s.z, s.yaw, true);
    for (const p of this.boardwalks?.porches ?? []) add(p.x, p.z, p.yaw, undefined, p);
  }

  /** The walking edge nearest to (x, z), how far off it is and its nearest point. */
  nearestEdge(x: number, z: number, among = this.edgesBy(x, z)): { best: number; edge: readonly [number, number] | null; lx: number; lz: number } {
    const walk = this.sim.world.walk;
    let best = Infinity;
    let edge: readonly [number, number] | null = null;
    let [lx, lz] = [0, 0];
    for (const e of among) {
      const na = walk.nodes[e[0]]!;
      const nb = walk.nodes[e[1]]!;
      const ex = nb.x - na.x;
      const ez = nb.z - na.z;
      const t = clamp(((x - na.x) * ex + (z - na.z) * ez) / (ex * ex + ez * ez || 1), 0, 1);
      const d = Math.hypot(na.x + ex * t - x, na.z + ez * t - z);
      if (d >= best) continue;
      best = d;
      edge = e;
      lx = na.x + ex * t;
      lz = na.z + ez * t;
    }
    // (One farther off may be nearer than those of the square.)
    return best > NET_REACH && among !== walk.walkEdges ? this.nearestEdge(x, z, walk.walkEdges) : { best, edge, lx, lz };
  }

  /** The street doors with a pavement before them. */
  private findDoors(): void {
    const world = this.sim.world;
    for (const d of shopDoors(world)) {
      const [x, z] = [d.x + d.nx * DOOR_OUT, d.z + d.nz * DOOR_OUT];
      if (!world.isFree(x, z, 0.36) || world.isOnRoad(x, z)) continue;
      const { best, edge, lx, lz } = this.nearestEdge(x, z);
      if (!edge || best > SHOP_LINE || !this.open(lx, lz, x, z) || Math.abs(world.groundHeight(x, z) - world.groundHeight(lx, lz)) > 0.2) continue;
      const door: StreetDoor = { ...d, edgeA: edge[0], edgeB: edge[1], used: -Infinity };
      for (const key of [this.edgeKey(edge[0], edge[1]), this.edgeKey(edge[1], edge[0])]) {
        const list = this.doorsByEdge.get(key);
        if (list) list.push(door);
        else this.doorsByEdge.set(key, [door]);
      }
    }
  }

  /** Somebody comes out of a door on the pavement a-b within `reach` m of (x, z), and goes on down it; null if none can. */
  comeOut(a: number, b: number, x: number, z: number, reach: number): Character | null {
    const sim = this.sim;
    if (!shopsOpen(sim.clock.hours)) return null;
    const can = (this.doorsByEdge.get(this.edgeKey(a, b)) ?? []).filter((d) => sim.time - d.used > DOOR_REST && Math.hypot(d.x - x, d.z - z) < reach && sim.distToPlayer(d.x, d.z) > DOOR_NEAR);
    if (!can.length) return null;
    const d = sim.rng.pick(can);
    const [ox, oz] = [d.x + d.nx * DOOR_OUT, d.z + d.nz * DOOR_OUT];
    if (sim.characters.some((o) => !o.removed && Math.hypot(o.pos.x - ox, o.pos.z - oz) < 1.1)) return null;
    d.used = sim.time;
    const { c, b: brain } = this.streamIn(d.x - d.nx * DOOR_IN, d.z - d.nz * DOOR_IN, d.edgeA, d.edgeB);
    c.heading = Math.atan2(d.nx, d.nz);
    c.doorway = true;
    brain.mode = 'browse';
    brain.spotAct = 'none';
    brain.spotX = ox;
    brain.spotZ = oz;
    brain.phase = LEAVES;
    brain.modeTimer = 4;
    return c;
  }

  /** At a shop's door: over to it and in, and he is gone; or out of it, and on. */
  private atDoor(c: Character, b: PedBrain, dt: number): void {
    const [ix, iz] = [Math.sin(b.spotYaw), Math.cos(b.spotYaw)];
    const inside = b.phase === ENTERS ? DOOR_OUT + DOOR_IN : 0;
    const [x, z] = [b.spotX + ix * inside, b.spotZ + iz * inside];
    const d = Math.hypot(x - c.pos.x, z - c.pos.z);
    b.modeTimer -= dt;
    if (b.modeTimer > 0 && this.onWay(c, b, dt)) return;
    if (d > 0.2 && b.modeTimer > 0) {
      this.steer(c, x, z, Math.min(1.45 * b.speedMul, b.phase === TO_DOOR ? d2speed(d, 1.45) : 1.3), dt);
      return;
    }
    if (b.phase === TO_DOOR && this.sim.distToPlayer(c.pos.x, c.pos.z) < DOOR_NEAR) this.walkOn(c, b);
    else if (b.phase === TO_DOOR && d <= 0.2) {
      c.moveSpeed = 0;
      c.heading = moveAngleTowards(c.heading, b.spotYaw, 6 * dt);
      b.modeTimer = 4;
      if (Math.abs(angleDiff(c.heading, b.spotYaw)) > 0.3) return;
      b.phase = ENTERS;
      c.doorway = true;
    } else if (b.phase === ENTERS && d <= 0.2) this.sim.removeCharacter(c);
    else {
      c.doorway = false;
      this.walkOn(c, b);
    }
  }

  private addPost(kind: Post['kind'], x: number, z: number, yaw: number, stop = -1, stall = false, use?: SquareUse) {
    const world = this.sim.world;
    if (!world.isFree(x, z, 0.36) || world.isOnRoad(x, z)) return;
    const { best, edge, lx, lz } = this.nearestEdge(x, z);
    // (Clear of those walking by, and not across a yard from them.)
    if (!edge || best < (use ? 0.55 : 0.95) || Math.abs(world.groundHeight(x, z) - world.groundHeight(lx, lz)) > 0.2) return;
    const inside = stall || best > (kind === 'work' ? WORK_LINE : SHOP_LINE) || !this.open(lx, lz, x, z);
    if (inside && kind !== 'work') return;
    const district = world.districtAt(x, z);
    const post: Post = { kind, stop, x, z, yaw, district: district === 'beach' || district === 'sea' ? 'beachfront' : district, by: null, edgeA: edge[0], edgeB: edge[1], inside, ...(stall && { stall }), ...(use && { use }) };
    this.posts.push(post);
    if (stall) this.stalls.push(post);
    for (const key of [this.edgeKey(edge[0], edge[1]), this.edgeKey(edge[1], edge[0])]) {
      const list = this.postsByEdge.get(key);
      if (list) list.push(post);
      else this.postsByEdge.set(key, [post]);
    }
    return post;
  }

  addBusStops(stops: readonly BusStop[], first: number): void {
    stops.forEach((s, stop) => {
      const [fx, fz] = [Math.sin(s.rot), Math.cos(s.rot)];
      QUEUE.forEach((q, i) => {
        const out = i === 1 ? -0.1 : 0.12;
        this.addPost('bus', s.x + fz * s.side * q + fx * out, s.z - fx * s.side * q + fz * out, s.rot + (i - 1) * 0.3, first + stop);
      });
    });
  }

  /** The walls people lean on (by the corners of the fronts on a pavement) and the places by the bus stops. */
  private findPosts(): void {
    const world = this.sim.world;
    this.addBusStops(busStops(world), 0);
    for (const bd of world.layout.buildings) {
      const t = bd.tiers[0];
      if (!t || bd.ground === 'none' || bd.ground === 'house') continue;
      for (const side of bd.groundSides) {
        const [nx, nz] = side === 'S' ? [0, 1] : side === 'N' ? [0, -1] : side === 'E' ? [1, 0] : [-1, 0];
        for (const end of [0, 1]) {
          const x = nx ? (nx > 0 ? t.maxX : t.minX) + nx * LEAN_OUT : end ? t.maxX - LEAN_CORNER : t.minX + LEAN_CORNER;
          const z = nz ? (nz > 0 ? t.maxZ : t.minZ) + nz * LEAN_OUT : end ? t.maxZ - LEAN_CORNER : t.minZ + LEAN_CORNER;
          const at = toWorld(bd.frame, x, z);
          this.addPost('wall', at.x, at.z, worldHeading(bd.frame, Math.atan2(nx, nz)));
        }
      }
    }
    // Leave the middle of the pavement open. Use the gaps beside the stalls and
    // shelters, including the wall posts already picked at the ends of a building.
    for (const { frame, width, stands, blade } of world.eastElm.values()) {
      const counter = stands[0]![0];
      for (const side of [-1, 1]) {
        // Jo works at one end of the kitchen and her notice hangs at the
        // other. Stop for coffee under the TV shop awning next door.
        if (counter === 'kitchen') continue;
        // Step out slightly under the awning, facing the display. Keep both entrances clear.
        const activity = side === 1 && counter === 'books' ? 'reader'
          : side === 1 && counter === 'repair' ? 'coffee'
          : side === -1 && counter === 'vinyl' ? 'vinyl' : undefined;
        const across = activity === 'reader' ? 2.04 : side * (width / 2 - 0.62);
        const { x, z } = toWorld(frame, across, activity ? 0.78 : LEAN_OUT);
        const byWall = this.posts.find(p => p.kind === 'wall' && Math.hypot(p.x - x, p.z - z) < 0.95);
        const post = byWall ?? this.addPost('wall', x, z, frame.rot);
        if (post && !post.elm) {
          post.elm = activity ?? (blade === 'CLUB' ? 'club' : 'wall');
          if (activity) post.yaw = worldHeading(frame, -side * (activity === 'coffee' ? 0.46 : 0.84));
          this.elm.push(post);
        }
      }
    }
    for (const p of world.layout.props) {
      // (The lowest of a stack, where its doors are.)
      if (p.kind !== 'container' || !p.w || !p.d || p.y > 1) continue;
      const door = containerDoors(p);
      const [x, z] = [door.x + door.nx * WORK_OUT, door.z + door.nz * WORK_OUT];
      // (Between two that stand door to door there is room for one.)
      if (this.posts.some((o) => o.kind === 'work' && Math.hypot(o.x - x, o.z - z) < 1.6)) continue;
      this.addPost('work', x, z, Math.atan2(-door.nx, -door.nz));
    }
    for (const q of marketStalls(world.layout.plan)) this.addPost('work', q.x + Math.sin(q.rot) * SELLER, q.z + Math.cos(q.rot) * SELLER, q.rot, -1, true);
    if (world.layout.plan.name === 'lakefront') {
      for (const x of PRODUCE_STANDS) this.addPost('work', x, TRADER_Z, 0, -1, true);
      for (const p of KILN_COUNTERS) this.addPost('work', p.x, p.z, Math.PI, -1, true);
      for (const p of PENDER_CAFE) this.addPost('work', p.x, p.z, 0, -1, true);
    }
    for (const s of squareStops(world.layout)) if (s.act === 'lean' || s.act === 'film') this.addPost(s.act === 'lean' ? 'wall' : 'film', s.x, s.z, s.yaw, -1, false, s.use);
  }

  /** Where two or three stand and talk on the squares. */
  private findTalks(): void {
    for (const f of this.sim.world.eastElm.values()) {
      if (f.blade !== 'CLUB') continue;
      const { x, z } = toWorld(f.frame, 2.31, 0.82);
      const { edge } = this.nearestEdge(x, z);
      if (edge) this.talks.push({ use: 'club', x, z, yaw: f.frame.rot, edgeA: edge[0], edgeB: edge[1], group: 0 });
    }
    for (const s of squareStops(this.sim.world.layout)) {
      if (s.act !== 'talk') continue;
      const { best, edge, lx, lz } = this.nearestEdge(s.x, s.z);
      if (edge && best < SHOP_LINE && this.open(lx, lz, s.x, s.z)) this.talks.push({ use: s.use, x: s.x, z: s.z, yaw: s.yaw, edgeA: edge[0], edgeB: edge[1], group: 0 });
    }
  }

  /** Whether someone can walk straight from (x0, z0) to (x1, z1): clear of everything solid, the road and the sea. */
  open(x0: number, z0: number, x1: number, z1: number): boolean {
    const world = this.sim.world;
    const d = Math.hypot(x1 - x0, z1 - z0);
    // From the far end, where a spot has its bench or its wall and most ways that are blocked are.
    for (let s = (Math.ceil(d * 2) - 1) / 2; s > 0; s -= 0.5) {
      const x = x0 + ((x1 - x0) * s) / d;
      const z = z0 + ((z1 - z0) * s) / d;
      const ground = world.freeGround(x, z, 0.36);
      if (ground === null || world.isOnRoad(x, z) || WATER_Y - ground > -0.2) return false;
    }
    return true;
  }

  // ---------------------------------------------------------------------------
  // Who

  /** Someone just out walking: a civilian of the streets' own, with no business in hand. */
  eligible(c: Character, b: PedBrain): boolean {
    return c.owner === 'ped' && c.role === 'civilian' && !c.persistent && c.missionTag === '' && !b.angryCar && !b.hostile && c.hailTimer === 0 && c.phoneTimer === 0 && c.state === 'normal' && b.dodge === 0;
  }

  /** The harbour has no city crowd plan, so tend the stalls as the player arrives from the valley. */
  atCedarMarket(): boolean {
    const point = KILN_COUNTERS[2]!;
    return this.sim.distToPlayer(CEDAR_MARKET.x, CEDAR_MARKET.z) < MARKET_FAR + 16 ||
      this.sim.distToPlayer(point.x, point.z) < MARKET_FAR + 25 ||
      this.sim.distToPlayer(PENDER_CAFE[0]!.x, PENDER_CAFE[0]!.z) < MARKET_FAR + 25;
  }

  /** How many stand behind a market's stalls now. */
  get sellers(): number {
    return this.posts.reduce((n, p) => n + (p.stall && p.by && this.browsing(p.by, p) ? 1 : 0), 0);
  }

  /** East Elm's regulars have their own places. They count towards the crowd cap, but leave room for passers-by. */
  isElmResident(c: Character): boolean {
    const b = c.brain;
    if (!b || c.removed || c.persistent || c.owner !== 'ped' || !c.alive || c.state !== 'normal') return false;
    if (b.elmJob) return b.mode === 'browse' || b.mode === 'chat';
    return (b.mode === 'browse' && !!b.elm) || (b.mode === 'chat' && this.groups.get(b.group)?.club === true);
  }

  private onShift(p: Post): boolean {
    return (this.stalls.indexOf(p) + this.sim.clock.day) % STALLS_OFF !== 0;
  }

  /** A reserved spot is not enough: serve only once the trader is behind the counter. */
  marketService(x: number, z = TRADER_Z): 'closed' | 'off' | 'away' | 'open' {
    if (!this.marketOpen) return 'closed';
    const post = this.stalls.find((p) => p.x === x && p.z === z);
    if (!post) return 'away';
    if (!this.onShift(post)) return 'off';
    const c = post.by;
    return c && this.browsing(c, post) && c.alive && c.state === 'normal' && c.act === 'wait' && Math.hypot(c.pos.x - x, c.pos.z - post.z) < 0.45 ? 'open' : 'away';
  }

  /** The market's stalls are kept by day while it is dry. */
  private get marketOpen(): boolean {
    return !this.raining && this.sim.clock.hours >= MARKET[0] && this.sim.clock.hours < MARKET[1];
  }

  private get raining(): boolean {
    return this.sim.weather.state.rain > RAIN;
  }

  /**
   * Someone walking has just set off down the edge b.fromNode to b.toNode: he may stop on it to sit on its bench, to
   * talk to someone near him or to look in a shop window (in that order). True if he did.
   */
  choose(c: Character, b: PedBrain): boolean {
    if (!this.eligible(c, b)) return false;
    const sim = this.sim;
    const h = sim.clock.hours;
    const slot = Math.floor(sim.time / BENCH_SLOT);
    const key = this.edgeKey(b.fromNode, b.toNode);
    const { squareNodes } = sim.world.walk;
    const use = squareNodes.get(b.fromNode) ?? squareNodes.get(b.toNode);
    // As many as the place has room for stand and sit there already.
    if (use && this.full(use)) return false;
    if (!this.raining) {
      for (const bench of this.benchesByEdge.get(key) ?? []) {
        const free = this.freeSeat(bench);
        if (free < 0 || this.taken(bench) >= this.want(bench)) continue;
        if (hash01(sim.seed, SALT_SIT, c.id, bench.prop, slot) >= SIT_TAKE) continue;
        this.startSit(c, b, bench, free, 0);
        return true;
      }
    }
    if (sim.streetCrime.pavements && this.boardwalks?.onDeck(b.fromNode)) {
      const spot = this.windowsByEdge.get(key)?.[0];
      const porch = spot?.porch;
      if (!spot || !porch || closed(porch, h) || !sim.crowd.clearAt(spot.x, spot.z)) return false;
      // A pair talking or a single window shopper. Keep the narrow walk clear.
      if (spot.by && (this.browsing(spot.by, spot) || (!spot.by.removed && spot.by.brain?.mode === 'chat'))) return false;
      const rush = busy(porch, h);
      const talk = hash01(sim.seed, SALT_CHAT, c.id, b.fromNode, slot) < (rush ? 0.75 : 0.38);
      if (talk && Math.abs(spot.x - c.pos.x) <= 11 && this.startGroup(c, b, spot)) {
        spot.by = c;
        return true;
      }
      if (porch.store.kind === 'sheriff' || hash01(sim.seed, SALT_SHOP, c.id, b.fromNode, slot) > (rush ? 0.35 : 0.22)) return false;
      return this.lookAtWindow(c, b, spot);
    }
    const district = this.districtOf(c);
    if (hash01(sim.seed, SALT_CHAT, c.id, b.fromNode, Math.floor(sim.time / 30)) < (use ? CHAT_THERE * bustle(use, h, sim.weather.state.rain) : CHAT_RATE[district] * dayShare(h, district)) && this.startGroup(c, b)) return true;
    const spots = shopsOpen(h) ? this.windowsByEdge.get(key) : undefined;
    if (spots && hash01(sim.seed, SALT_SHOP, c.id, b.fromNode, Math.floor(sim.time / 30)) < (spots[0]!.stall ? BUY_RATE : SHOP_RATE[district])) {
      const walk = sim.world.walk;
      const from = walk.nodes[b.fromNode]!;
      const to = walk.nodes[b.toNode]!;
      const ex = to.x - from.x;
      const ez = to.z - from.z;
      const el = Math.hypot(ex, ez) || 1;
      const pick = Math.floor(hash01(sim.seed, SALT_SHOP, c.id, b.toNode) * spots.length);
      for (let k = 0; k < spots.length; k++) {
        const s = spots[(pick + k) % spots.length]!;
        const along = ((s.x - from.x) * ex + (s.z - from.z) * ez) / el;
        const end = s.stall ? 1 : 3;
        if (along < end || along > el - end || (s.by && this.browsing(s.by, s)) || (s.stall && !this.marketOpen)) continue;
        return this.lookAtWindow(c, b, s);
      }
    }
    // In at a door further on, where there are people enough without him.
    if (sim.streetCrime.pavements && !sim.multiplayer && b.mate === 0 && shopsOpen(h) && !sim.peds.isShort(b.fromNode, b.toNode) && hash01(sim.seed, SALT_DOOR, c.id, b.fromNode, slot) < DOOR_RATE) {
      const from = sim.world.walk.nodes[b.fromNode]!;
      const past = Math.hypot(c.pos.x - from.x, c.pos.z - from.z) + 4;
      const doors = (this.doorsByEdge.get(key) ?? []).filter((d) => Math.hypot(d.x - from.x, d.z - from.z) > past && sim.distToPlayer(d.x, d.z) > DOOR_NEAR);
      if (doors.length) {
        const d = doors[Math.floor(hash01(sim.seed, SALT_DOOR, c.id, b.toNode) * doors.length)]!;
        b.mode = 'browse';
        b.spotAct = 'none';
        b.spotX = d.x + d.nx * DOOR_OUT;
        b.spotZ = d.z + d.nz * DOOR_OUT;
        b.spotYaw = Math.atan2(-d.nx, -d.nz);
        b.phase = TO_DOOR;
        this.findWay(c, b);
        b.modeTimer = this.walkTime(c, b, b.spotX, b.spotZ) + 12;
        return true;
      }
    }
    for (const p of this.postsByEdge.get(key) ?? []) {
      if (p.kind === 'work' || !this.wanted(p) || hash01(sim.seed, SALT_POST, c.id, Math.round(p.x * 10), slot) >= POST_TAKE) continue;
      if (p.elm === 'coffee' && !c.appearance.wear && streetLoad(c.id, isWoman(c)).held === 'cup') continue;
      this.startPost(c, b, p);
      this.findWay(c, b);
      b.waitTimer = -this.walkTime(c, b, p.x, p.z);
      return true;
    }
    return false;
  }

  private lookAtWindow(c: Character, b: PedBrain, s: WindowSpot): boolean {
    s.by = c;
    b.mode = 'browse';
    b.spotX = s.x;
    b.spotZ = s.z;
    b.spotYaw = s.yaw;
    b.spotAct = 'none';
    b.phase = 0;
    b.modeTimer = lerp(SHOP_MIN, SHOP_MAX, hash01(this.sim.seed, SALT_SHOP, c.id, 1)) * (s.stall ? BUY_LONG : 1);
    this.findWay(c, b);
    b.waitTimer = -this.walkTime(c, b, s.x, s.z);
    return true;
  }

  /** A bench, a bin or a garden wall on the straight way to his spot would stop him: along the pavement until he is level with it. */
  private findWay(c: Character, b: PedBrain): void {
    b.way = undefined;
    if (this.open(c.pos.x, c.pos.z, b.spotX, b.spotZ)) return;
    const { nodes } = this.sim.world.walk;
    const [from, to] = [nodes[b.fromNode]!, nodes[b.toNode]!];
    const [ex, ez] = [to.x - from.x, to.z - from.z];
    const t = clamp(((b.spotX - from.x) * ex + (b.spotZ - from.z) * ez) / (ex * ex + ez * ez || 1), 0, 1);
    b.way = { x: from.x + ex * t, z: from.z + ez * t };
  }

  /** True while he is still on his way along the pavement to where he turns off for his spot: back onto its line first, as the corner he comes round may have left him by the benches. */
  private onWay(c: Character, b: PedBrain, dt: number): boolean {
    if (!b.way) return false;
    const from = this.sim.world.walk.nodes[b.fromNode]!;
    const [ex, ez] = [b.way.x - from.x, b.way.z - from.z];
    const l = Math.hypot(ex, ez) || 1;
    const s = Math.min(l, ((c.pos.x - from.x) * ex + (c.pos.z - from.z) * ez) / l + ON_LINE);
    this.steer(c, from.x + (ex * s) / l, from.z + (ez * s) / l, 1.45 * b.speedMul, dt);
    if (Math.hypot(b.way.x - c.pos.x, b.way.z - c.pos.z) < 0.6) b.way = undefined;
    return !!b.way;
  }

  // ---------------------------------------------------------------------------
  // Against a wall, and at the bus stops

  private get clubOpen(): boolean {
    const hours = this.sim.clock.hours;
    return hours >= 18 || hours < 3;
  }

  /** Only the three counters have awnings. Service and clues are always available to the player. */
  private onElm(act: NonNullable<PedBrain['elm']>): boolean {
    const hours = this.sim.clock.hours;
    switch (act) {
      case 'reader': return hours >= 8 && hours < 21;
      case 'coffee': return hours >= 6 && hours < 23;
      case 'vinyl': return hours >= 10 && hours < 19;
      case 'club': return !this.raining && !this.clubOpen;
      case 'wall': return !this.raining;
    }
  }

  /** Whether `p` wants someone now (as `want` has it for the benches), and has nobody. */
  private wanted(p: Post): boolean {
    const sim = this.sim;
    if (p.kind === 'work' && (!sim.streetCrime.pavements || sim.multiplayer)) return false;
    if (p.by && this.browsing(p.by, p)) return false;
    if (p.elm) return sim.streetCrime.pavements && !sim.multiplayer && this.onElm(p.elm) && sim.crowd.clearAt(p.x, p.z);
    if (this.raining && p.kind === 'wall') return false;
    if (p.stall) return this.marketOpen && this.onShift(p);
    if (p.use) return !this.raining && this.wantedThere(p.use, p.x, p.z);
    const share = (p.inside ? INSIDE_SHARE : POST_SHARE[p.kind]) * Math.max(POST_NIGHT, dayShare(sim.clock.hours, p.district));
    return hash01(sim.seed, SALT_POST, Math.round(p.x * 10), Math.round(p.z * 10), Math.floor(sim.time / BENCH_SLOT)) < share;
  }

  /** Whether what there is to do at (x, z) on a place off the street is wanted now, a `part` of it: by the hour, the rain and a hash of the place and the time. */
  private wantedThere(use: SquareUse, x: number, z: number, part = STOP_SHARE): boolean {
    const { sim } = this;
    return hash01(sim.seed, SALT_POST, Math.round(x * 10), Math.round(z * 10), Math.floor(sim.time / BENCH_SLOT)) < part * bustle(use, sim.clock.hours, sim.weather.state.rain);
  }

  private startPost(c: Character, b: PedBrain, p: Post): void {
    const atCounter = p.elm === 'reader' || p.elm === 'coffee' || p.elm === 'vinyl';
    let act: CharacterAct & keyof typeof POST_FOR;
    if (atCounter || p.kind === 'bus' || p.stall) act = 'wait';
    else if (p.kind === 'wall') act = hash01(this.sim.seed, SALT_POST, c.id, 1) < SMOKERS ? 'smoke' : 'lean';
    else act = p.kind;
    const [least, most] = POST_FOR[act];
    p.by = c;
    b.mode = 'browse';
    b.spotX = p.x;
    b.spotZ = p.z;
    b.spotYaw = p.yaw;
    b.spotAct = act;
    b.elm = p.elm;
    b.phase = 0;
    b.modeTimer = lerp(least, most, hash01(this.sim.seed, SALT_POST, c.id, 2));
  }

  /** Whatever has taken someone from where he stood (a fright, a blow, his time being up), he is not leaning there any more. */
  leavePost(c: Character, b: PedBrain): void {
    if (b.mode !== 'browse') b.way = undefined;
    if (b.elm && (b.mode !== 'browse' || c.state !== 'normal')) {
      this.sim.peds.elm?.endCoffee(b);
      b.elm = undefined;
      b.takeaway = undefined;
    }
    if (c.doorway && (b.mode !== 'browse' || c.state !== 'normal')) c.doorway = false;
    if ((c.act === 'lean' || c.act === 'smoke' || c.act === 'wait' || c.act === 'work') && (b.mode !== 'browse' || c.state !== 'normal')) c.act = 'none';
    // (Who films what goes on round him is crowd.ts's.)
    if (c.act === 'film' && b.spotAct === 'film' && (b.mode !== 'browse' || c.state !== 'normal')) c.act = b.spotAct = 'none';
  }

  /** The bus `v` has someone getting off or on: it should not drive off yet. */
  boarding(v: Vehicle): boolean {
    const call = this.calls.get(v);
    return !!call && (call.off > 0 || call.out !== null || call.on.length > 0 || call.busy > 0 || call.inside.length > 0);
  }

  private doorOf(v: Vehicle, back = 0): { x: number; z: number } {
    const [s, c] = [Math.sin(v.heading), Math.cos(v.heading)];
    const z = doorAhead(v) - back;
    return { x: v.pos.x + BUS_DOOR.x * c + z * s, z: v.pos.z - BUS_DOOR.x * s + z * c };
  }

  /** The buses standing at stops (Vehicle.atStop): up to two get off, then up to two of those waiting get on, one at a time. */
  serveBuses(dt: number): void {
    const sim = this.sim;
    for (const v of sim.vehicles) {
      if (v.atStop < 0 || v.removed || v.destroyed || this.calls.has(v)) continue;
      // (A streetcar goes its round whether anyone sees it or not: only near a player do people use it, and all who wait get on at its front door.)
      if (v.train && sim.distToPlayer(v.pos.x, v.pos.z) > 90) continue;
      const waiting = this.posts.filter((p) => p.stop === v.atStop && p.by && this.browsing(p.by, p) && p.by.state === 'normal' && p.by.brain!.phase === 1).map((p) => p.by!);
      const h = hash01(sim.seed, SALT_POST, v.atStop, Math.round(sim.time));
      const rear = v.train !== null && v.train.cars[0] !== v;
      const off = rear ? (hash01(sim.seed, SALT_POST, v.id, Math.round(sim.time)) < 0.4 ? 1 : 0) : Math.floor(h * 3);
      // (Three in all, or it would stand there too long: the next one is for whoever is left.)
      this.calls.set(v, { t: 0, off, out: null, on: rear ? [] : waiting.slice(0, off === 2 ? 1 : 2), inside: [], busy: 0 });
    }
    for (const [v, call] of this.calls) {
      for (const i of call.inside) if ((i.left -= dt) <= 0) sim.removeCharacter(i.c);
      call.inside = call.inside.filter((i) => i.left > 0 && !i.c.removed);
      if (v.atStop < 0 || v.removed || v.destroyed) {
        // Off already: who was still on his way to it stays behind.
        if (call.out) sim.removeCharacter(call.out);
        for (const c of call.on) if (boardingBus(c)) this.walkOn(c, c.brain!);
        call.out = null;
        call.on = [];
        call.off = call.busy = 0;
        if (!call.inside.length) this.calls.delete(v);
        continue;
      }
      call.t += dt;
      call.busy = Math.max(0, call.busy - dt);
      if (call.t < DOORS_OPEN || call.busy > 0) continue;
      const door = this.doorOf(v);
      if (call.out) {
        const c = call.out;
        call.out = null;
        c.state = 'normal';
        c.vehicle = null;
        c.seat = 0;
        c.pos.x = door.x;
        c.pos.z = door.z;
        c.pos.y = sim.world.groundHeight(door.x, door.z);
        c.heading = v.heading - Math.PI / 2;
        c.brain!.phase = ALIGHTS;
        c.brain!.modeTimer = STEPS;
        call.busy = STEPS + 0.4;
      } else if (call.off > 0) {
        call.off--;
        const edge = this.posts.find((p) => p.stop === v.atStop);
        if (!edge) continue;
        const { c, b } = this.streamIn(door.x, door.z, edge.edgeA, edge.edgeB);
        b.mode = 'browse';
        b.spotAct = 'none';
        b.spotX = b.spotZ = 0;
        b.phase = ALIGHTS;
        this.seatIn(c, v);
        call.out = c;
        call.busy = 0.25;
      } else {
        call.on = call.on.filter((c) => !c.removed && c.state === 'normal' && c.brain?.mode === 'browse' && c.brain.spotAct === 'wait');
        call.on.forEach((c, i) => {
          const b = c.brain!;
          if (b.phase !== BOARDS) {
            b.phase = BOARDS;
            b.waitTimer = 0;
            c.act = 'none';
          }
          // (The second waits behind the first, out of the way of the steps.)
          const to = i ? this.doorOf(v, 1.1) : door;
          b.waitTimer += dt;
          const d = Math.hypot(to.x - c.pos.x, to.z - c.pos.z);
          if (d > 0.22) this.steer(c, to.x, to.z, d2speed(d, 1.45 * b.speedMul), dt);
          else {
            c.moveSpeed = 0;
            c.heading = moveAngleTowards(c.heading, v.heading + Math.PI / 2, 5 * dt);
          }
        });
        const first = call.on[0];
        if (!first) continue;
        if (Math.hypot(door.x - first.pos.x, door.z - first.pos.z) <= 0.22 && Math.abs(angleDiff(first.heading, v.heading + Math.PI / 2)) < 0.4) {
          call.on.shift();
          this.seatIn(first, v);
          call.inside.push({ c: first, left: STEPS_ALL });
          call.busy = STEPS;
        } else if (first.brain!.waitTimer > (v.train ? MISSES_STREETCAR : MISSES_BUS)) {
          call.on.shift();
          this.walkOn(first, first.brain!);
        }
      }
    }
  }

  /** Aboard the bus `v`, a passenger (it has no seat of its own for him: he is gone once he is up the steps). */
  private seatIn(c: Character, v: Vehicle): void {
    c.state = 'inVehicle';
    c.vehicle = v;
    c.seat = 1;
    c.moveSpeed = 0;
    c.vel.x = c.vel.z = 0;
  }

  /** Puts one person at a post that wants one, as spawnSeated does on the benches. */
  spawnPosted(near: number, inView: boolean, only?: Post['kind'] | 'stall' | 'there' | 'elm'): boolean {
    const sim = this.sim;
    if (sim.traffic.onTheClock) return false;
    const posts = only === 'elm' ? this.elm : this.posts;
    const n = posts.length;
    for (let k = 0; k < n; k++) {
      const p = posts[(this.postTurn + k) % n]!;
      if (only === 'stall' ? !p.stall : only === 'there' ? !p.use : only && only !== 'elm' && (p.kind !== only || p.stall)) continue;
      const d = sim.distToPlayer(p.x, p.z);
      if (d > (p.stall ? MARKET_FAR : SEAT_SPAWN_FAR) || d < near || !this.wanted(p)) continue;
      if (!inView && !((p.stall || p.elm) && d > SELLER_NEAR) && sim.isVisible(p.x, sim.world.groundHeight(p.x, p.z) + 1, p.z)) continue;
      if (p.use && this.full(p.use)) continue;
      if (only !== 'elm') this.postTurn = (this.postTurn + k + 1) % n;
      const { c, b } = this.streamIn(p.x, p.z, p.edgeA, p.edgeB);
      if (p.kind === 'work' && !p.stall) {
        b.docker = true;
        c.appearance = workwear(this.rng, c.appearance);
      }
      this.startPost(c, b, p);
      // There for a while already.
      b.phase = 1;
      b.modeTimer = p.inside ? STAYS : b.modeTimer * this.rng.range(0.3, 1);
      // A regular already waiting under the awning steps over when Jo has a moment.
      if (p.elm === 'coffee') b.waitTimer = -4 - 4 * hash01(sim.seed, SALT_POST, c.id, 3);
      c.act = b.spotAct;
      c.heading = p.yaw;
      return true;
    }
    return false;
  }

  /** Everybody who stands or sits on a place off the street for what there is to do there (not the sellers). */
  get there(): Map<Character, SquareUse> {
    const out = new Map<Character, SquareUse>();
    for (const t of this.talks) if (t.use !== 'club') for (const m of this.groups.get(t.group)?.members ?? []) out.set(m, t.use);
    for (const p of this.posts) if (p.use && p.by && this.browsing(p.by, p)) out.set(p.by, p.use);
    for (const w of this.windows) if (w.use && w.by && this.browsing(w.by, w)) out.set(w.by, w.use);
    for (const bench of this.benches) if (bench.use) for (const c of bench.seats) if (c && this.holds(c, bench)) out.set(c, bench.use);
    return out;
  }

  /** Whether as many stand and sit on such a place as it has at this hour, or a `part` of them. */
  private full(use: SquareUse, part = 1): boolean {
    const { sim } = this;
    let n = 0;
    for (const u of this.there.values()) if (u === use) n++;
    return n >= part * THERE_MOST[use] * bustle(use, sim.clock.hours, sim.weather.state.rain);
  }

  /**
   * Somebody more on a place off the street round the player, doing something there already: talking in twos and threes, taking
   * a picture, against a wall, at a counter, on a seat, each in turn. `inView` as for spawnSeated; how many came.
   */
  spawnThere(near: number, inView: boolean, count: number): number {
    if (!this.talks.length || this.sim.traffic.onTheClock || count >= THERE_IN_ALL) return 0;
    for (let k = 0; k < 4; k++) {
      const what = this.thereTurn++ % 4;
      const came = what === 0 ? this.spawnTalk(near, inView) : what === 1 ? +this.spawnPosted(near, inView, 'there') : what === 2 ? +this.spawnBuyer(near, inView) : +this.spawnSeated(near, inView, true);
      if (came) return came;
    }
    return 0;
  }

  /** Whether somebody may be put at (x, z) on a square: from `near` m on, out of the players' view or so far off that nobody sees him come. */
  private mayStart(x: number, z: number, near: number, inView: boolean): boolean {
    const d = this.sim.distToPlayer(x, z);
    return d >= near && d <= MARKET_FAR && (inView || d > SELLER_NEAR || !this.sim.isVisible(x, this.sim.world.groundHeight(x, z) + 1, z));
  }

  private spawnTalk(near: number, inView: boolean): number {
    const { sim } = this;
    for (const t of this.talks) {
      if (this.groups.has(t.group) || this.raining || !this.mayStart(t.x, t.z, near, inView)) continue;
      const { use } = t;
      const club = use === 'club';
      if (club) {
        if (!this.clubOpen || sim.multiplayer || !sim.streetCrime.pavements || !sim.crowd.clearAt(t.x, t.z)) continue;
      } else if (!this.wantedThere(use, t.x, t.z) || this.full(use, TALK_PART)) continue;
      const [sx, sz] = [Math.cos(t.yaw), -Math.sin(t.yaw)];
      const three = !club && this.rng.chance(0.4);
      const at = (three ? [[0.6, -0.3], [-0.6, -0.3], [0, 0.6]] : [[0.5, 0], [-0.5, 0]]).map(([a, o]) => ({ x: t.x + sx * a! + sz * -o!, z: t.z + sz * a! + sx * o! }));
      if (at.some((p) => !sim.world.isFree(p.x, p.z, 0.36) || sim.characters.some((o) => !o.removed && Math.hypot(o.pos.x - p.x, o.pos.z - p.z) < 0.9))) continue;
      const g: Group = { id: this.nextGroup++, members: [], club, until: sim.time + this.rng.range(...TALK_FOR), gather: sim.time + 12 };
      for (const p of at) {
        const { c, b } = this.streamIn(p.x, p.z, t.edgeA, t.edgeB);
        b.mode = 'chat';
        b.group = g.id;
        b.phase = 1;
        [b.spotX, b.spotZ] = [p.x, p.z];
        c.heading = b.spotYaw = Math.atan2(t.x - p.x, t.z - p.z);
        g.members.push(c);
      }
      this.groups.set(g.id, g);
      t.group = g.id;
      return at.length;
    }
    return 0;
  }

  /** One at a market's counter, for some of his time there already. */
  private spawnBuyer(near: number, inView: boolean): boolean {
    if (!this.marketOpen) return false;
    const n = this.windows.length;
    for (let k = 0; k < n; k++) {
      // (Round by a stride, so that those who come do not stand in a row.)
      const s = this.windows[(this.buyTurn + k * 7) % n]!;
      if (!s.stall || (s.by && this.browsing(s.by, s)) || !this.wantedThere('market', s.x, s.z) || !this.mayStart(s.x, s.z, near, inView) || (s.use && this.full(s.use))) continue;
      this.buyTurn = (this.buyTurn + (k + 1) * 7) % n;
      const { c, b } = this.streamIn(s.x, s.z, s.edgeA, s.edgeB);
      s.by = c;
      b.mode = 'browse';
      [b.spotX, b.spotZ, b.spotYaw] = [s.x, s.z, s.yaw];
      b.spotAct = 'none';
      b.phase = 1;
      b.modeTimer = this.rng.range(SHOP_MIN, SHOP_MAX) * BUY_LONG;
      c.heading = s.yaw;
      return true;
    }
    return false;
  }

  /** A civilian who was there already, off down the edge a-b once he is done. */
  private streamIn(x: number, z: number, edgeA: number, edgeB: number): { c: Character; b: PedBrain } {
    const c = this.sim.spawnCharacter('civilian', x, z, randomAppearance(this.rng, 'civilian'));
    c.owner = 'ped';
    c.cash = this.rng.int(4, 60);
    const b = makeBrain('wander');
    b.fromNode = edgeA;
    b.toNode = this.rng.chance(0.5) ? edgeA : edgeB;
    b.speedMul = this.rng.range(0.85, 1.15);
    b.lateral = this.rng.range(-0.4, 0.6);
    b.brave = this.rng.chance(0.12);
    b.accuracy = 0.2;
    c.brain = b;
    return { c, b };
  }

  /** How long (s) the walk to (x, z) takes him at his pace. */
  private walkTime(c: Character, b: PedBrain, x: number, z: number): number {
    return Math.hypot(x - c.pos.x, z - c.pos.z) / (1.45 * b.speedMul);
  }

  private steer(c: Character, x: number, z: number, speed: number, dt: number): number {
    return this.sim.peds.steerTo(c, x, z, speed, dt);
  }

  private districtOf(c: Character): District {
    const d = this.sim.world.districtAt(c.pos.x, c.pos.z);
    return d === 'beach' || d === 'sea' ? 'beachfront' : d;
  }

  // ---------------------------------------------------------------------------
  // Benches

  /** How many of `bench`'s seats are wanted filled now: by the hour, the district and a hash of the bench and the time. */
  private want(bench: Bench): number {
    const sim = this.sim;
    if (this.raining || bench.collider?.broken) return 0;
    // (On the loungers by day only.)
    if (bench.prop >= LOUNGERS && bench.prop < STONE_SEATS && !this.marketOpen) return 0;
    // Nobody sits down beside a body.
    if (bench.seats.some((c) => c && !c.alive && this.holds(c, bench))) return 0;
    const slot = Math.floor(sim.time / BENCH_SLOT);
    if (bench.porch) {
      const p = bench.porch;
      const h = sim.clock.hours;
      if (!sim.streetCrime.pavements || closed(p, h) || !sim.crowd.clearAt(bench.x, bench.z)) return 0;
      if (busy(p, h)) return 2;
      return hash01(sim.seed, SALT_WANT, bench.prop, slot) < 0.45 ? 1 : 0;
    }
    const share = bench.use ? (bench.use === 'market' ? 0.2 : 0.75) * bustle(bench.use, sim.clock.hours, 0) : BENCH_SHARE[bench.district] * dayShare(sim.clock.hours, bench.district);
    if (hash01(sim.seed, SALT_WANT, bench.prop, slot) >= share) return 0;
    return hash01(sim.seed, SALT_WANT, bench.prop, slot, 2) < 0.45 ? 2 : 1;
  }

  /** Whether `c` still has a seat on `bench` (on his way to it, on it, getting up off it, or dead on it). */
  private holds(c: Character, bench: Bench): boolean {
    const b = c.brain;
    if (c.removed || !b || this.benches[b.bench] !== bench) return false;
    return c.sit > 0 || (c.alive && b.mode === 'sit');
  }

  private taken(bench: Bench): number {
    let n = 0;
    for (let i = 0; i < bench.seats.length; i++) {
      const c = bench.seats[i];
      if (c && this.holds(c, bench) && c.brain!.seat === i) n++;
      else bench.seats[i] = null;
    }
    return n;
  }

  /** A free seat on `bench` (by its index), or -1. */
  private freeSeat(bench: Bench): number {
    this.taken(bench);
    const free: number[] = [];
    bench.seats.forEach((c, i) => {
      if (!c) free.push(i);
    });
    if (free.length === 0) return -1;
    // Alone on it, he takes one end or the other (by the bench); the second takes the other.
    return free.length === 1 ? free[0]! : free[hashInts(bench.prop) & 1]!;
  }

  private startSit(c: Character, b: PedBrain, bench: Bench, seat: number, phase: number): void {
    const sim = this.sim;
    bench.seats[seat] = c;
    b.mode = 'sit';
    b.bench = this.benches.indexOf(bench);
    b.seat = seat;
    b.phase = phase;
    const s = this.seatPoint(bench, seat, 1);
    b.waitTimer = -this.walkTime(c, b, s.x, s.z);
    const long = bench.district === 'park' || bench.district === 'beachfront' ? SIT_LONG : 0;
    b.modeTimer = lerp(SIT_MIN + long / 4, SIT_MAX + long, hash01(sim.seed, SALT_SIT, c.id, bench.prop));
  }

  /** The point on the ground under a sitter's hips on `seat` of `bench` (`out` 1: `far` out in front of it). */
  private seatPoint(bench: Bench, seat: number, out: number, far = bench.stand): { x: number; z: number } {
    const sx = bench.at[seat]!;
    const k = lerp(BENCH_SIT.hipZ, far, out);
    return { x: bench.x + bench.ax * sx + bench.fx * k, z: bench.z + bench.az * sx + bench.fz * k };
  }

  /**
   * Down onto or up off his seat to `sit`, placed between the seat and `far` in front of it: where he sits down from, or
   * in a hurry clear of the bench.
   */
  private place(c: Character, bench: Bench, seat: number, sit: number, far = bench.stand): void {
    const p = this.seatPoint(bench, seat, 1 - smoothstep(0, 1, sit), far);
    c.pos.x = p.x;
    c.pos.z = p.z;
    c.vel.x = 0;
    c.vel.z = 0;
    c.moveSpeed = 0;
    c.sit = sit;
    c.seatProp = sit > 0 || far < bench.stand ? bench.prop : -1;
  }

  /**
   * Someone with a seat on a bench (mode 'sit'). Phases: 0 to the walk's point nearest the bench, 1 to the stand point
   * in front of his seat, 2 turning and sitting down, 3 seated, 4 getting up, 5 back to the walk.
   */
  sit(c: Character, b: PedBrain, dt: number): void {
    const sim = this.sim;
    const bench = this.benches[b.bench];
    if (!bench) {
      b.mode = 'wander';
      return;
    }
    const clock = sim.traffic.onTheClock;
    const closing = bench.porch && closed(bench.porch, sim.clock.hours);
    const leave = clock || this.raining || !!bench.collider?.broken || (closing && b.phase < 3);
    const walkSpeed = 1.45 * b.speedMul;
    switch (b.phase) {
      case 0: {
        if (leave) return this.walkOn(c, b);
        const s = this.seatPoint(bench, b.seat, 1);
        // On the pavement's own benches the stand point is beside the walk: straight to it.
        if (Math.hypot(s.x - bench.leaveX, s.z - bench.leaveZ) <= BENCH_NEAR || this.steer(c, bench.leaveX, bench.leaveZ, walkSpeed, dt) < 0.6) b.phase = 1;
        break;
      }
      case 1: {
        if (leave) return this.walkOn(c, b);
        // Clear in front of it, then the last step in to the seat, his bench's collider no obstacle to him.
        const s = this.seatPoint(bench, b.seat, 1, c.seatProp >= 0 ? bench.front : bench.stand);
        b.waitTimer += dt;
        const d = this.steer(c, s.x, s.z, d2speed(Math.hypot(s.x - c.pos.x, s.z - c.pos.z), walkSpeed), dt);
        if (d < 0.2 && c.seatProp < 0 && bench.front < bench.stand) c.seatProp = bench.prop;
        else if (d < 0.05) {
          b.phase = 2;
          c.moveSpeed = 0;
        } else if (b.waitTimer > LATE) this.walkOn(c, b);
        break;
      }
      case 2: {
        const yaw = Math.atan2(bench.fx, bench.fz);
        c.heading = moveAngleTowards(c.heading, yaw, 5 * dt);
        if (leave) {
          b.phase = 4;
          break;
        }
        const turned = Math.abs(Math.atan2(Math.sin(c.heading - yaw), Math.cos(c.heading - yaw))) < 0.25;
        this.place(c, bench, b.seat, turned ? Math.min(1, c.sit + dt / SIT_DOWN) : c.sit, bench.front);
        if (c.sit >= 1) b.phase = 3;
        break;
      }
      case 3: {
        const s = this.seatPoint(bench, b.seat, 0);
        // Pushed off his seat (a car nudging the bench): he is up at once and on his way.
        if (Math.hypot(s.x - c.pos.x, s.z - c.pos.z) > 0.3) {
          c.sit = 0;
          c.seatProp = -1;
          return this.walkOn(c, b);
        }
        c.heading = Math.atan2(bench.fx, bench.fz);
        this.place(c, bench, b.seat, 1, bench.front);
        // When a shop shuts, let its last few sitters finish in their own time
        // over the next seconds. They still stand up and walk off in full.
        b.modeTimer -= closing ? 10 * dt : dt;
        if (b.modeTimer <= 0 || leave) b.phase = 4;
        break;
      }
      case 4: {
        this.place(c, bench, b.seat, Math.max(0, c.sit - dt / SIT_UP), bench.front);
        if (c.sit <= 0) {
          b.phase = 5;
          b.waitTimer = 0;
        }
        break;
      }
      default: {
        // Back to the walk, then on along it the way he was going.
        const s = this.seatPoint(bench, b.seat, 1);
        if (c.seatProp >= 0) {
          // (Not for ever: somebody may be stood in the place.)
          b.waitTimer += dt;
          if (this.steer(c, s.x, s.z, d2speed(Math.hypot(s.x - c.pos.x, s.z - c.pos.z), walkSpeed), dt) < 0.05 || b.waitTimer > 3) c.seatProp = -1;
          break;
        }
        if (Math.hypot(s.x - bench.leaveX, s.z - bench.leaveZ) <= BENCH_NEAR || this.steer(c, bench.leaveX, bench.leaveZ, walkSpeed, dt) < 0.6) this.walkOn(c, b);
        break;
      }
    }
  }

  /**
   * A sitter whose mode something else has changed (he flees, fights, phones the police, a cop's arrest): he gets up
   * quickly first, and is left to it once he is up. True while he is still getting up.
   */
  rise(c: Character, b: PedBrain, dt: number): boolean {
    const bench = this.benches[b.bench];
    if (!bench || c.state !== 'normal' || c.sit <= 0) {
      c.sit = 0;
      c.seatProp = -1;
      return false;
    }
    this.place(c, bench, b.seat, Math.max(0, c.sit - dt / RISE_FAST));
    return c.sit > 0;
  }

  /**
   * A sitter killed or knocked down. Killed in his seat he stays in it, slumped over his knees (CrowdView.onBench). One
   * knocked down, or killed half way up, comes off its front and falls along it, his feet towards its middle: he falls
   * on his back, and facing out as he sat he would lie through the bench. A blast or a car that has thrown him, or his
   * bench going from under him, takes him as it does anyone.
   */
  downed(c: Character, b: PedBrain, dt: number): void {
    const bench = this.benches[b.bench];
    const at = bench && c.sit > 0 && this.seatPoint(bench, b.seat, 1 - smoothstep(0, 1, c.sit));
    if (!bench || !at || bench.collider?.broken || !c.onGround || Math.hypot(at.x - c.pos.x, at.z - c.pos.z) > 0.4) {
      c.sit = 0;
      c.seatProp = -1;
      return;
    }
    if (!c.alive && c.sit > SLUMP_FROM) {
      this.place(c, bench, b.seat, Math.min(1, c.sit + dt / SIT_DOWN));
      return;
    }
    this.place(c, bench, b.seat, Math.max(0, c.sit - dt / RISE_FAST));
    const side = b.seat === 0 ? 1 : -1;
    c.heading = moveAngleTowards(c.heading, Math.atan2(side * bench.ax, side * bench.az), 6 * dt);
  }

  /** Done with whatever he stopped for: on along his edge. */
  private walkOn(c: Character, b: PedBrain): void {
    if (b.elm === 'coffee') {
      this.sim.peds.elm?.endCoffee(b);
      b.takeaway = undefined;
    }
    b.elm = undefined;
    b.mode = 'wander';
    b.phase = 0;
    b.waitTimer = 0;
    c.moveSpeed = 0;
    c.seatProp = -1;
  }

  /**
   * Seats one person on a bench that wants one, `near` to SEAT_SPAWN_FAR m from a player, in his view or (`inView`
   * false) out of every player's: as the streets fill round a player arriving (PedSystem.populate), the city going about
   * its day. (Streamed in like this all along, they took the place of walkers as the streets filled before a street
   * run's clock started, and twice as many of its laps through traffic on the coastline crawled for a second or more:
   * 7 in 24 against main's 3; nobody streams in seated now.) True if it did.
   */
  spawnSeated(near: number, inView: boolean, there = false): boolean {
    const sim = this.sim;
    if (sim.traffic.onTheClock || this.raining || this.benches.length === 0) return false;
    const n = this.benches.length;
    for (let k = 0; k < n; k++) {
      const bench = this.benches[(this.turn + k) % n]!;
      const d = sim.distToPlayer(bench.x, bench.z);
      if (d > SEAT_SPAWN_FAR || d < near || (there && !bench.use)) continue;
      if (this.taken(bench) >= this.want(bench)) continue;
      const seat = this.freeSeat(bench);
      if (seat < 0 || (bench.use && this.full(bench.use))) continue;
      const s = this.seatPoint(bench, seat, 0);
      if (!inView && sim.isVisible(s.x, bench.y + 0.6, s.z)) continue;
      this.turn = (this.turn + k + 1) % n;
      const { c, b } = this.streamIn(s.x, s.z, bench.edgeA, bench.edgeB);
      this.startSit(c, b, bench, seat, 3);
      // Some way into his sit already.
      b.modeTimer *= this.rng.range(0.3, 1);
      c.heading = Math.atan2(bench.fx, bench.fz);
      this.place(c, bench, seat, 1);
      return true;
    }
    return false;
  }

  /** The car coming at `c` on his bench: whether he is sat on one (and so gets up to run rather than dash). */
  seated(c: Character): boolean {
    return c.brain?.mode === 'sit' && c.sit > 0;
  }

  // ---------------------------------------------------------------------------
  // Standing together

  /** `c` stops just along his new edge and one or two others near him join him there. True if they did. */
  private startGroup(c: Character, b: PedBrain, bay?: WindowSpot): boolean {
    const sim = this.sim;
    const world = sim.world;
    const walk = world.walk;
    const from = walk.nodes[b.fromNode]!;
    const to = walk.nodes[b.toNode]!;
    const ex = to.x - from.x;
    const ez = to.z - from.z;
    const el = Math.hypot(ex, ez);
    if (el < 12) return false;
    const ux = ex / el;
    const uz = ez / el;
    // Out of the way: off the walking line on the side away from the road, a few metres past the corner.
    const lx = from.x + ux * 4;
    const lz = from.z + uz * 4;
    let nx = -uz;
    let nz = ux;
    if (world.isOnRoad(lx + nx * 2.6, lz + nz * 2.6)) {
      nx = -nx;
      nz = -nz;
    }
    if (world.isOnRoad(lx + nx * 2.6, lz + nz * 2.6)) return false;
    const others: Array<{ o: Character; d: number }> = [];
    for (const o of sim.characters) {
      if (o === c || !o.brain || o.brain.mode !== 'wander' || !this.eligible(o, o.brain)) continue;
      // Not someone out on a crossing.
      if (walk.edge(o.brain.fromNode, o.brain.toNode)?.crosswalk || world.isOnRoad(o.pos.x, o.pos.z)) continue;
      if (bay && (Math.abs(o.pos.z - bay.z) > 2 || Math.abs(o.pos.x - bay.x) > 12)) continue;
      const d = Math.hypot(o.pos.x - c.pos.x, o.pos.z - c.pos.z);
      if (d < CHAT_REACH) others.push({ o, d });
    }
    if (others.length === 0) return false;
    others.sort((p, q) => p.d - q.d || p.o.id - q.o.id);
    const three = !bay && others.length > 1 && hash01(sim.seed, SALT_CHAT, c.id, 3) < 0.35;
    const spots = three
      ? [[0.55, CHAT_OFF - 0.25], [-0.55, CHAT_OFF - 0.25], [0, CHAT_OFF + 0.4]]
      : [[0.5, CHAT_OFF], [-0.5, CHAT_OFF]];
    const side = c.pos.x < others[0]!.o.pos.x ? -0.5 : 0.5;
    const at = bay
      ? [{ x: bay.x + side, z: bay.z }, { x: bay.x - side, z: bay.z }]
      : spots.map(([a, o]) => ({ x: lx + ux * a! + nx * o!, z: lz + uz * a! + nz * o! }));
    for (const p of at) {
      if (!world.isFree(p.x, p.z, 0.4) || world.isOnRoad(p.x, p.z) || Math.abs(world.groundHeight(p.x, p.z) - c.pos.y) > 0.2) return false;
      // Nobody else stopped there already: a bench's sitters, a group, someone at a window.
      for (const o of sim.characters) {
        const m = o.brain?.mode;
        if ((m === 'sit' || m === 'chat' || m === 'browse') && Math.hypot(o.pos.x - p.x, o.pos.z - p.z) < 1.6) return false;
      }
    }
    const members = [c, ...others.slice(0, at.length - 1).map((e) => e.o)];
    // Nobody has a railing or a bench between him and his place.
    if (members.some((m, i) => !this.open(m.pos.x, m.pos.z, at[i]!.x, at[i]!.z))) return false;
    const cx = at.reduce((s, p) => s + p.x, 0) / at.length;
    const cz = at.reduce((s, p) => s + p.z, 0) / at.length;
    const g: Group = { id: this.nextGroup++, members, until: sim.time + lerp(CHAT_MIN, CHAT_MAX, hash01(sim.seed, SALT_CHAT, c.id, 4)), gather: sim.time + 12 };
    this.groups.set(g.id, g);
    members.forEach((m, i) => {
      const mb = m.brain!;
      mb.mode = 'chat';
      mb.group = g.id;
      mb.spotX = at[i]!.x;
      mb.spotZ = at[i]!.z;
      mb.spotYaw = Math.atan2(cx - at[i]!.x, cz - at[i]!.z);
      mb.phase = 0;
    });
    return true;
  }

  /** Lets go of the groups whose members have all gone their ways (or out of the streets). */
  sweep(): void {
    for (const [id, g] of this.groups) if (!g.members.some((m) => !m.removed && m.brain?.mode === 'chat' && m.brain.group === id)) this.groups.delete(id);
  }

  /** Whether `g` still stands: every member still with it, on his feet, nobody shoving through or dodging a car. */
  private intact(g: Group): boolean {
    const sim = this.sim;
    if (sim.traffic.onTheClock || sim.time > g.until || (g.club && (!this.clubOpen || this.raining))) return false;
    for (const m of g.members) {
      const b = m.brain;
      if (m.removed || m.state !== 'normal' || !b || b.mode !== 'chat' || b.group !== g.id || b.dodge !== 0) return false;
      for (const s of sim.players) {
        const p = s.character;
        if (s.parked || p.state !== 'normal') continue;
        if (Math.hypot(p.pos.x - m.pos.x, p.pos.z - m.pos.z) < p.radius + m.radius + 0.15 && p.speed > 0.8) return false;
      }
    }
    if (sim.time > g.gather) {
      for (const m of g.members) if (m.brain!.phase === 0) return false;
    }
    return true;
  }

  /** One of a group (mode 'chat'): to his place, then facing the others; the group parts as one. */
  chat(c: Character, b: PedBrain, dt: number): void {
    const g = this.groups.get(b.group);
    if (!g || !this.intact(g)) {
      if (g) {
        this.groups.delete(g.id);
        for (const m of g.members) if (m.brain && m.brain.mode === 'chat' && m.brain.group === g.id) this.walkOn(m, m.brain);
      }
      if (b.mode === 'chat') this.walkOn(c, b);
      return;
    }
    const d = Math.hypot(b.spotX - c.pos.x, b.spotZ - c.pos.z);
    if (d > (b.phase === 0 ? 0.2 : 0.45)) {
      this.steer(c, b.spotX, b.spotZ, d2speed(d, 1.45 * b.speedMul), dt);
      return;
    }
    b.phase = 1;
    c.moveSpeed = 0;
    // Facing the others where they stand.
    let ox = 0;
    let oz = 0;
    for (const m of g.members) {
      if (m === c) continue;
      ox += m.pos.x / (g.members.length - 1);
      oz += m.pos.z / (g.members.length - 1);
    }
    c.heading = moveAngleTowards(c.heading, Math.atan2(ox - c.pos.x, oz - c.pos.z), 4 * dt);
  }

  // ---------------------------------------------------------------------------
  // Shop windows

  private browsing(c: Character, s: WindowSpot): boolean {
    return !c.removed && c.brain?.mode === 'browse' && c.brain.spotX === s.x && c.brain.spotZ === s.z;
  }

  /** At a shop window, a wall or a bus stop (mode 'browse'): over to it, a look or a wait, and on. */
  browse(c: Character, b: PedBrain, dt: number): void {
    if (b.phase >= TO_DOOR) return this.atDoor(c, b, dt);
    // (serveBuses has him in hand.)
    if (b.phase === BOARDS) return;
    if (b.phase === ALIGHTS) {
      c.moveSpeed = 0;
      b.modeTimer -= dt;
      if (b.modeTimer <= 0) this.walkOn(c, b);
      return;
    }
    if (b.elm && !this.onElm(b.elm)) return this.walkOn(c, b);
    // A seller packs up in the rain and at night, once nobody looks.
    if (b.modeTimer > STAYS / 2 && !b.docker && !this.marketOpen && !this.sim.isVisible(c.pos.x, c.pos.y + 1, c.pos.z)) return this.sim.removeCharacter(c);
    if ((this.sim.traffic.onTheClock && b.modeTimer < STAYS / 2) || (this.raining && (b.spotAct === 'lean' || b.spotAct === 'smoke' || b.spotAct === 'film'))) return this.walkOn(c, b);
    if (b.phase === PICK_UP_COFFEE) {
      if (b.takeaway && !b.coffee) {
        b.phase = 0;
        b.waitTimer = 0;
      } else {
        if (!this.sim.peds.elm?.collectCoffee(c, b, dt) || b.waitTimer > LATE) this.walkOn(c, b);
        return;
      }
    }
    const d = Math.hypot(b.spotX - c.pos.x, b.spotZ - c.pos.z);
    if (b.phase === 0) {
      b.waitTimer += dt;
      if (d > 0.25) {
        if (!this.onWay(c, b, dt)) this.steer(c, b.spotX, b.spotZ, d2speed(d, 1.45 * b.speedMul), dt);
        if (b.waitTimer > LATE) this.walkOn(c, b);
        return;
      }
      b.phase = 1;
      if (b.elm === 'coffee') b.waitTimer = 0;
    } else if (b.spotAct !== 'none' && d > 0.3) {
      // Pushed off his place: back to it.
      b.phase = 0;
      b.waitTimer = 0;
      c.act = 'none';
    }
    c.moveSpeed = 0;
    c.heading = moveAngleTowards(c.heading, b.spotYaw, 4 * dt);
    if (b.phase === 1 && Math.abs(angleDiff(c.heading, b.spotYaw)) < 0.02) c.act = b.spotAct;
    if (b.phase === 1 && b.elm === 'coffee' && !b.takeaway) {
      // A passerby gets to the awning first. Only start the short wait for an order in earshot.
      if (this.sim.distToPlayer(b.spotX, b.spotZ) <= 21 && (b.waitTimer += dt) >= 0) {
        b.phase = PICK_UP_COFFEE;
        c.act = 'none';
        b.waitTimer = 0;
      }
      return;
    }
    b.modeTimer -= dt;
    if (b.modeTimer <= 0) this.walkOn(c, b);
  }
}

/** Walking pace into a place: slowing over the last metre to a stop on it. */
function d2speed(d: number, walk: number): number {
  return Math.max(0.5, Math.min(walk, d * 1.6));
}
