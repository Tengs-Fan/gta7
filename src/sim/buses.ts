// The city's buses call at its bus stops (world/busStops.ts): a bus in the lane by the kerb that comes to a stop with a
// player near slows down, draws in to the kerb with its front door just short of the sign, stands there with its doors open
// (Vehicle.atStop) and goes on. Trouble cuts it short: shots near it, a siren behind it, somebody at its wheel.
//
// Runs only while sim.streetCrime.buses is on, and not while a clock runs (TrafficSystem.onTheClock), whose times are set
// on traffic that does not stand about. A player who waits by a stop has a bus come within a minute or two: one is sent
// from out of his sight when none is on its way.

import { clamp } from '../core/math';
import { busStops, type BusStop } from '../world/busStops';
import { LANE_W } from '../world/constants';
import { hashInts } from '../world/layout';
import { type Lane, laneAlong, laneDX, laneDZ, laneHeading, laneOffset, laneRight, laneX, laneZ } from '../world/roads';
import { throughAvenues } from './driver';
import { CedarService } from './cedarLoop';
import type { Vehicle } from './entities';
import type { Sim } from './sim';
import { BUS_DOOR } from './streetLife';
import type { SimSystem } from './systems';

/** A player this near (m) to a stop can see who calls at it: elsewhere buses drive by, and the traffic flows. */
const NEAR = 90;
/** The bus's middle comes to rest this far (m) short of the sign: its front door 1 m short of it, clear of the post. */
const SHORT = BUS_DOOR.z + 1;
/** It brakes at this rate (m/s2), harder up to BRAKE_MOST when it sees its stop late, and looks for it this far (m) ahead. */
const BRAKE = 1.8;
const BRAKE_MOST = 3.2;
const LOOK = 90;
/** The room (m) between its side and the kerb, and from where to where (m before its place) it draws in; from a narrow lane it has farther to go, past the cars parked short of the stop, and has to come straight again. */
const DRAW_IN = { kerb: 0.25, from: 26, to: 0 };
const DRAW_IN_PARKED = { kerb: 0.35, from: 24, to: 12 };
/** How long (s) it stands: at least, and at most while somebody is getting on or off. */
const LEAST = 6;
const MOST = 12;
/** Held up on the way in for longer (s) than this, it drives on. */
const GIVE_UP = 75;
/** Shots this near (m) and this fresh (s) send it off. */
const SHOTS = 50;
const SHOTS_FRESH = 6;

/** A bus calls at a stop with a player by it every HEADWAY s or so (up to half as long again); after a try that found no room, the next is RETRY s later. */
const HEADWAY = 70;
const RETRY = 5;
/** One is sent in from this far (m) from the player: further off, the streets are emptied behind him (traffic.ts). */
const SENT_FROM = [70, 165] as const;
const WAY_BACK = 3;

interface Call {
  stop: number;
  lane: Lane;
  /** Where on the lane (m from its start) the bus's middle comes to rest. */
  at: number;
  brake: number;
  ease: { cap: number; shift: number };
  /** Time on the way in, and time stood. */
  coming: number;
  stood: number;
}

export class BusSystem implements SimSystem {
  readonly id = 'buses';
  // Before the vehicle AI runs, which drives by what is set here.
  readonly slot = 'afterPlayers' as const;
  readonly stops: BusStop[];
  readonly cedar = new CedarService();
  private readonly cityStops: number;
  readonly calls = new Map<Vehicle, Call>();
  /** The lanes with a stop, and per stop when a bus is next due. */
  private readonly round: ReadonlySet<Lane>;
  private readonly due = new Map<number, number>();
  private look = 0;
  /** Telemetry. */
  called = 0;

  constructor(private readonly sim: Sim) {
    this.stops = busStops(sim.world);
    this.cityStops = this.stops.length;
    this.round = new Set(this.stops.filter((p) => !p.streetcarOnly).map((p) => p.lane));
  }

  get localService(): boolean {
    return !this.sim.multiplayer;
  }

  /** Register the western queues once on first approach. Keep city stop IDs stable. */
  addStops(stops: readonly BusStop[]): void {
    this.sim.peds.life.addBusStops(stops, this.stops.length);
    this.stops.push(...stops);
  }

  reset(): void {
    this.cedar.reset();
    this.calls.clear();
    this.due.clear();
  }

  update(sim: Sim, dt: number): void {
    if (!sim.streetCrime.buses) return;
    const clock = sim.traffic.onTheClock;
    for (const [v, c] of this.calls) {
      // (Taken off its way by a siren, tactics.ts gives it another ease.)
      if (clock || v.removed || !v.ai || !v.drivable || v.driver?.isPlayer !== false || v.ai.ease !== c.ease || v.ai.manoeuvre || this.trouble(sim, v) || !this.call(v, c, dt)) this.leave(v, c);
    }
    this.look -= dt;
    if (this.look > 0 || clock) return;
    this.look = 0.25;
    for (const v of sim.vehicles) {
      if (v.kind !== 'bus' || v.owner !== 'traffic' || v.removed || v.persistent || v.missionTag !== '' || !v.ai) continue;
      v.ai.round ??= this.round;
      if (v.ai.ease || v.ai.manoeuvre || !v.driver || v.driver.isPlayer || v.speed < 2 || this.calls.has(v)) continue;
      const c = this.next(sim, v);
      if (!c || this.trouble(sim, v)) continue;
      v.ai.ease = c.ease;
      this.calls.set(v, c);
    }
    if (sim.traffic.density > 0) {
      this.send(sim);
      this.cedar.stream(sim, false);
    }
  }

  /** Sends a bus to a stop some player is by, when one is due there and none is coming. */
  private send(sim: Sim): void {
    for (let i = 0; i < this.cityStops; i++) {
      const p = this.stops[i]!;
      // (The streetcar's own: sim/streetcars.ts.)
      if (p.streetcarOnly) continue;
      const by = sim.activePlayers().some((s) => s.wanted.level === 0 && Math.hypot(s.pos().x - p.x, s.pos().z - p.z) < NEAR);
      if (!by) {
        this.due.delete(i);
        continue;
      }
      const due = this.due.get(i);
      // (The first one does not wait for him: a while after he has come.)
      if (due === undefined) this.due.set(i, sim.time + HEADWAY * chance(sim.seed, i, 0));
      if (due === undefined || sim.time < due) continue;
      const coming = [...this.calls.values()].some((c) => c.stop === i) || sim.vehicles.some((v) => v.kind === 'bus' && !v.removed && v.ai && v.ai.currentLane() === p.lane && (v.pos.x - p.x) * laneDX(p.lane, p.s) + (v.pos.z - p.z) * laneDZ(p.lane, p.s) < -30);
      this.due.set(i, sim.time + (coming || this.spawn(sim, p) ? HEADWAY * (1 + chance(sim.seed, i, Math.floor(sim.time)) / 2) : RETRY));
    }
  }

  /** Puts a bus on the way to `p`, out of sight: on its lane, or up to WAY_BACK lanes back along the avenues. */
  private spawn(sim: Sim, p: BusStop): boolean {
    const avenues = throughAvenues(sim.roads);
    /** Each lane found and the way on from it to the stop. */
    const from: Array<{ lane: Lane; way: readonly Lane[] }> = [{ lane: p.lane, way: [p.lane] }];
    for (const { lane, way } of from) {
      for (let s = lane === p.lane ? p.s - 60 : lane.length - 25; s > 8; s -= 10) {
        const x = laneX(lane, s);
        const z = laneZ(lane, s);
        const d = sim.distToPlayer(x, z);
        if (d < SENT_FROM[0] || d > SENT_FROM[1] || sim.roadVisible(x, z) || !sim.traffic.isClear(x, z, 13)) continue;
        if (!sim.traffic.hasBusGap(lane, x, z)) continue;
        const v = sim.spawnVehicle('bus', x, z, laneHeading(lane, s));
        v.owner = 'traffic';
        sim.addDriver(v, 'civilian', 'traffic').owner = 'traffic';
        v.ai!.round = new Set(way);
        v.ai!.setLane(lane, s);
        v.vel.x = laneDX(lane, s) * lane.speedLimit * 0.55;
        v.vel.z = laneDZ(lane, s) * lane.speedLimit * 0.55;
        return true;
      }
      if (way.length > WAY_BACK) continue;
      for (const l of avenues) if (l.turns.some((t) => t.to === lane && t.legal) && !from.some((f) => f.lane === l)) from.push({ lane: l, way: [l, ...way] });
    }
    return false;
  }

  /** The stop `v` comes to next on its way, near a player and still far enough off to draw up at. */
  private next(sim: Sim, v: Vehicle): Call | null {
    let best: Call | null = null;
    let nearest = LOOK;
    const end = v.cedarLoop ? this.stops.length : this.cityStops;
    for (let i = v.cedarLoop ? this.cityStops : 0; i < end; i++) {
      const p = this.stops[i]!;
      if (p.streetcarOnly) continue;
      if (Math.abs(p.x - v.pos.x) > LOOK || Math.abs(p.z - v.pos.z) > LOOK || sim.distToPlayer(p.x, p.z) > NEAR) continue;
      const left = v.ai!.wayTo(p.lane, p.s - SHORT);
      if (left === null || left > nearest || left < (v.speed * v.speed) / (2 * BRAKE_MOST) + 2) continue;
      if ([...this.calls.values()].some((c) => c.stop === i) || this.taken(sim, v, p.lane, p.s - SHORT)) continue;
      nearest = left;
      best = { stop: i, lane: p.lane, at: p.s - SHORT, brake: Math.max(BRAKE, (v.speed * v.speed) / (2 * (left - 1))), ease: { cap: Infinity, shift: 0 }, coming: 0, stood: 0 };
    }
    return best;
  }

  /** Something stands at the stop already. */
  private taken(sim: Sim, v: Vehicle, lane: Lane, at: number): boolean {
    return sim.vehicles.some((o) => {
      if (o === v || o.removed || o.atKerb || o.speed > 1 || (o.driver && !o.driver.isPlayer)) return false;
      const along = laneAlong(lane, o.pos.x, o.pos.z) - at;
      const right = laneRight(lane, o.pos.x, o.pos.z);
      return along > -22 && along < 10 && Math.abs(right) < 3;
    });
  }

  /** Drives `v` in and has it stand; false once it is done there. */
  private call(v: Vehicle, c: Call, dt: number): boolean {
    const left = v.ai!.wayTo(c.lane, c.at);
    // (Another way after all.)
    if (left === null) return false;
    const there = v.ai!.currentLane() === c.lane;
    // To the kerb from the middle of its lane.
    const { kerb, from, to } = c.lane.width < LANE_W ? DRAW_IN_PARKED : DRAW_IN;
    c.ease.shift = (there ? clamp((from - left) / (from - to), 0, 1) : 0) * Math.max(0, kerbRoom(c.lane, v) - kerb);
    c.ease.cap = left < 0.4 ? 0 : Math.sqrt(2 * c.brake * left);
    if (v.atStop < 0) {
      c.coming += dt;
      if (left < 0.8 && v.speed < 0.15) {
        v.atStop = c.stop;
        this.called++;
      }
      return left > -2.5 && c.coming < GIVE_UP;
    }
    c.stood += dt;
    // Shoved off its place, it does not stand on with its doors open.
    return v.speed < 1.5 && (c.stood < LEAST || (c.stood < MOST && this.sim.peds.life.boarding(v)));
  }

  private leave(v: Vehicle, c: Call): void {
    this.calls.delete(v);
    v.atStop = -1;
    if (v.ai?.ease === c.ease) v.ai.ease = null;
  }

  private trouble(sim: Sim, v: Vehicle): boolean {
    return sim.panic.frightened(v.driver!) || sim.crowd.scenes.some((s) => s.kind === 'shots' && sim.time - s.last < SHOTS_FRESH && Math.hypot(s.x - v.pos.x, s.z - v.pos.z) < SHOTS);
  }
}

function chance(...xs: number[]): number {
  return (hashInts(0xb05e, ...xs) >>> 0) / 4294967296;
}

/** The room (m) between the edge of the road and the right side of `v` in the middle of `lane`. */
export function kerbRoom(lane: Lane, v: Vehicle): number {
  // (By its number among the lanes: a country lane's line has no `pos`.)
  return lane.line.width / 2 - laneOffset(lane) - v.halfW;
}
