// Streams ambient traffic and parked cars in and out around the player.

import { axisOf, laneAlong, laneDist, laneDX, laneDZ, laneHeading, laneRight, laneX, laneZ, SIGNAL_CYCLE, SIGNAL_GREEN, type Lane, type RoadNetwork, type Turn } from '../world/roads';
import { Rng } from '../core/rng';
import { WATER_Y } from '../world/constants';
import { kerbParking } from '../world/kerbParking';
import { CROWN_BOX } from '../world/country/crown';
import { WEST_BOX } from '../world/country/westCity';
import { COUNTY_BOUNDS } from '../world/country';
import { hashInts, rectContains } from '../world/layout';
import { showtime } from './driveIn';
import { STOP_GAP, STOP_MARGIN, throughAvenues } from './driver';
import type { Vehicle } from './entities';
import type { PlayerSlot } from './playerSlot';
import type { Sim } from './sim';
import { countryKind, PARKED_MIX, parkedBike, TRAFFIC_MIX, trafficBike, VEHICLE_SPECS, type VehicleKind } from './specs';
import { bodiesMeet, clearOfVehicles } from './vehicleRoom';

/**
 * Out on Les Collines County's roads, oncoming traffic for a fast player comes from the oncoming lanes along his road this
 * far ahead (m), out of his sight, or else from this far, beyond the 320 m the never-pop-in rule looks (see refreshAhead).
 * A car coming his way on a county lane stays within ONCOMING_KEEP m, seen or not.
 */
const ONCOMING_NEAR: readonly [number, number] = [120, 220];
const ONCOMING_FAR: readonly [number, number] = [330, 420];
export const ONCOMING_KEEP = 520;
/** At most this many cars come his way at a time from them: a country road, not a convoy. */
const ONCOMING_CARS = 2;
/**
 * In the city the road ahead of a fast player is in plain view for blocks, where the never-pop-in rule lets nothing
 * spawn: he would drive down an empty avenue with the traffic for ever turning in behind him. So that road fills from
 * its far end: cars going his way and coming towards him start ROAD_AHEAD m ahead of him along it, where one is a few
 * pixels wide and shows up unnoticed (the rule looks no further than the band's near edge for them), never within
 * ROAD_AHEAD_STOP m of the lane's end (a light to stop at), and no more than ROAD_AHEAD_CARS per lane each way, plus
 * one, within the band's far edge at a time.
 */
const ROAD_AHEAD: readonly [number, number] = [170, 320];
const ROAD_AHEAD_STOP = 28;
const ROAD_AHEAD_CARS = 3;
/** As a clock starts, traffic over the count goes from this far (m) out, out of view (the nearest a car starts at). */
const CLOCK_NEAR = 45;
/** populate(): no moving car starts nearer the arriving player than this (m), no parked one nearer than ARRIVE_PARKED. */
const ARRIVE_NEAR = 28;
const ARRIVE_PARKED = 10;
/** populate(): traffic further than this (m) from where he arrives is let go first (it streams no further out than 165 m). */
const ARRIVE_FAR = 175;
/** Half the width (m) of the strip along his road that counts as it (see roadAheadCars). */
const ROAD_AHEAD_HALF = 12;
/**
 * Seen from the city's land within LINK_REACH m of the Maple Causeway or the Southgate Bridge, LINK_CARS cars at a time
 * come in over them, spawned out of view up to LINK_FAR m off by a generator of the links' own (LINK_SALT): see
 * streamLinks. LINK_REACH keeps every street run's course in the city out of reach (Dockside's comes within 210 m of the
 * bridge's landfall, and the 8 s before its start would have reshuffled the city's traffic for the lap); the Les Collines
 * Loop runs out over the causeway and home over the bridge, so its laps meet the cars coming in.
 */
export const LINK_REACH = 200;
export const LINK_CARS = 2;
export const LINK_FAR = 520;
const LINK_SALT = 0x11a5;
/**
 * No car is spawned at speed within this far (m) of a county junction on its lane, nor on a lane with right of way into
 * one within as far as it covers in STOP_GAP s at its speed limit, through the bends before it (see spawnClearance).
 */
const JUNCTION_CLEAR = 50;
/**
 * Les Collines County's traffic is this share of the city's, while the player is there: the 10 cars at noon it had when
 * the city had 26 (0.4 of them), which its stop signs and its one set of lights are tuned for.
 */
const COUNTY_DENSITY = 0.275;
/** The same 10 cars as a share of the sparse city's 26 (see TrafficSystem.sparse). */
const COUNTY_SPARSE = 0.4;
/** Above this speed (m/s) the player outruns the traffic streamed around him: spawn ahead too. */
const AHEAD_SPEED = 8;
/** Spawn tries (of 12) taken first from the lanes ahead, and their distance band from the player (m). */
const AHEAD_TRIES = 7;
const AHEAD_MIN = 45;
const AHEAD_MAX = 200;
/** Cars this far behind a fast player (m), out of view, make room for cars ahead. */
const RECYCLE_BEHIND = 120;
/** Junctions ahead whose cross streets get traffic. */
const AHEAD_JUNCTIONS = 3;
/** Cross traffic waits this far (m) before the stop line, just round the corner. */
const QUEUE_NEAR = 6;
const QUEUE_FAR = 10;
/**
 * The ordinary 11 m centre spacing is shorter than a Citybus. A diagonal keeps two
 * clear at any angle. In line, allow 4 m between bumpers to brake from an avenue
 * spawn (9.35 m/s at 12 m/s²).
 */
const BUS_DIAGONAL = Math.hypot(VEHICLE_SPECS.bus.length, VEHICLE_SPECS.bus.width);
const BUS_SPACING = VEHICLE_SPECS.bus.length + 4;
/** Seconds the cross street needs a green before the player arrives for its cars to be out in front of him. */
const CROSS_LEAD = 3;
/**
 * A parked car streams into a bay only with no other vehicle's centre within BAY_SPACING m of the bay's centre
 * (neighbouring bays are 3.2 m apart, so a lot fills every other bay at most) and no vehicle's footprint within
 * vehicleRoom's ROOM_GAP (0.3 m) of its own: a long or crooked car standing over the bay from further off (a bus,
 * a car left across the bays) keeps it empty. One above or below it (in the air) does not, as vehicles at
 * different heights do not collide (see collideVehicles).
 */
const BAY_SPACING = 3.5;
/** Cars parked at a kerb stand in the world from this near a player, until they are this far (m) off; a place somebody emptied is taken again when everybody is this far away. */
export const KERB_NEAR = 110;
const KERB_KEEP = 140;
const KERB_TOWED = 45;
const KERB_REFILL = 260;
/** The share (%) of the drive-in's bays a show fills. */
const DRIVE_IN_FILL = 90;
/**
 * A driver wedged in a junction (DriverAI.wedged) goes, unseen, from this far (m) from the player: his own street is not to
 * be jammed when he turns round. With several players, from as far as other traffic with a driver may go.
 */
const WEDGED_GONE = 25;
const WEDGED_GONE_MP = 90;
/**
 * A vehicle nobody is in, standing in a junction, that has held up traffic for TOW_BLOCK s is towed away out of the
 * player's view, as drivers that cannot detour round it would otherwise wait for good. Drivers held up by it back off,
 * re-plan and wait out red lights in between (an approach waits up to SIGNAL_CYCLE - SIGNAL_GREEN = 21 s for green):
 * the hold-up only ends once nobody has stood held up by it for TOW_GAP s, a little longer than that wait.
 * The car the player left is kept while he is within TOW_KEEP_NEAR m of it, in view or not, and a car someone is
 * getting into, a police unit or a mission car is never towed.
 */
const TOW_BLOCK = 30;
const TOW_GAP = SIGNAL_CYCLE - SIGNAL_GREEN + 4;
const TOW_KEEP_NEAR = 20;
/** Multiplayer: nothing is towed this near (m) any player. */
const TOW_FAR_MP = 40;

/** A stretch of lane to spawn on: distances s0-s1 along it, and the band of distances from the player a car spawns in there (AHEAD_MIN-AHEAD_MAX otherwise). */
interface SpawnSpan {
  lane: Lane;
  s0: number;
  s1: number;
  band?: readonly [number, number];
  /** On the road ahead in the city (see ROAD_AHEAD): a car may start here in view, beyond the band's near edge, and at speed. */
  open?: boolean;
}

/**
 * Multiplayer: players within CLUSTER_RADIUS m of a group's first player share its traffic and pedestrians. Each group
 * streams its own ring round its players, its share of the budget: n groups together get the single-player target
 * count times mpBudget(n) (1.6 for two, 2.2 for three, 2.8 for four, at most 3), split evenly between them.
 */
export const CLUSTER_RADIUS = 150;
export function mpBudget(groups: number): number {
  return Math.min(1 + 0.6 * (groups - 1), 3);
}

/** Groups the players (slot order; a player joins the first group whose first player is within CLUSTER_RADIUS m). */
export function playerClusters(players: readonly PlayerSlot[]): PlayerSlot[][] {
  const out: PlayerSlot[][] = [];
  for (const s of players) {
    const p = s.pos();
    const g = out.find((c) => {
      const q = c[0]!.pos();
      return Math.hypot(p.x - q.x, p.z - q.z) <= CLUSTER_RADIUS;
    });
    if (g) g.push(s);
    else out.push([s]);
  }
  return out;
}

/** Each group's share of a single-player target count. */
export function clusterTarget(target: number, groups: number): number {
  return groups <= 1 ? target : Math.round((target * mpBudget(groups)) / groups);
}

/** What the spawner knows about the roads round one player (see refreshNearLanes and refreshAhead). */
class Ring {
  /** Whether a clock was running at the last refresh (see TrafficSystem.onTheClock), to act on the moment one starts. */
  onTheClock = false;
  nearLanes: Lane[] = [];
  /** Running totals of the near lanes' pick weights. */
  nearCum: number[] = [];
  /** Where cross traffic queues at the junctions ahead of a fast player (see refreshAhead). */
  aheadSpans: SpawnSpan[] = [];
  aheadCum: number[] = [];
  aheadTime = -Infinity;
  /** The lanes of the road a fast player is about to drive down, his way (see refreshAhead). */
  aheadPath = new Set<Lane>();
  /**
   * Every cross-street lane into those junctions (and the one he is driving through), whether or not its green comes in
   * time for aheadSpans: while he is wanted no car spawns on one at a red light, where it would wait right in his way.
   */
  aheadCross = new Set<Lane>();
}

export class TrafficSystem {
  private timer = 0;
  private parkedTimer = 0;
  private laneTimer = 0;
  /** Each player's Ring, by slot id; `ring` and `anchor` are the ones the spawner works round right now (slot 0's between calls). */
  private readonly rings = new Map<number, Ring>();
  private ring = new Ring();
  private anchor: PlayerSlot;
  /** Turns through a group's players for its spawns (multiplayer). */
  private turn = 0;
  readonly parkedBySpot = new Map<number, Vehicle>();
  /** The cars standing at the kerbs, by their place in kerbParking(world).cars. */
  readonly kerbCars = new Map<number, Vehicle>();
  /** The places there whose car has been taken or removed: they stay empty until the players have left the quarter. */
  readonly kerbGone = new Set<number>();
  /** Those of them that stay away while a mission drives there (see clearWay). */
  private readonly kerbHeld = new Set<number>();
  /** Since when each vehicle nobody is in has held up traffic in a junction, and when it last did (see TOW_BLOCK). */
  private readonly blockTime = new Map<Vehicle, { since: number; last: number }>();
  /** Multiplier for traffic density (settings / tests). */
  density = 1;
  /** True while populate() fills the streets: a spawn then takes no account of the players' view. */
  private arriving = false;
  /** The links' lanes into the city, and the generator their incoming traffic draws from (see streamLinks). */
  private readonly linkLanes: readonly Lane[];
  private readonly linkRng: Rng;
  /** How far short of each lane's end (m) no car is spawned at speed, by lane id (see spawnClearance). */
  private readonly clearance: readonly number[];

  constructor(private readonly sim: Sim) {
    this.anchor = sim.players[0]!;
    this.rings.set(0, this.ring);
    const roads = sim.roads;
    this.linkLanes = roads.lanes.filter((l) => l.to < roads.gridNodeCount && l.from >= roads.gridNodeCount);
    this.linkRng = new Rng(hashInts(sim.seed, LINK_SALT));
    this.clearance = roads.lanes.map((lane) => spawnClearance(roads, lane));
  }

  private get nearLanes(): Lane[] { return this.ring.nearLanes; }
  private set nearLanes(v: Lane[]) { this.ring.nearLanes = v; }
  private get nearCum(): number[] { return this.ring.nearCum; }
  private set nearCum(v: number[]) { this.ring.nearCum = v; }
  private get aheadSpans(): SpawnSpan[] { return this.ring.aheadSpans; }
  private set aheadSpans(v: SpawnSpan[]) { this.ring.aheadSpans = v; }
  private get aheadCum(): number[] { return this.ring.aheadCum; }
  private set aheadCum(v: number[]) { this.ring.aheadCum = v; }
  private get aheadTime(): number { return this.ring.aheadTime; }
  private set aheadTime(v: number) { this.ring.aheadTime = v; }
  private get aheadPath(): Set<Lane> { return this.ring.aheadPath; }
  private get aheadCross(): Set<Lane> { return this.ring.aheadCross; }

  /** Works round player `slot` until the next call (see ring). */
  private use(slot: PlayerSlot): void {
    this.anchor = slot;
    let r = this.rings.get(slot.id);
    if (!r) {
      r = new Ring();
      this.rings.set(slot.id, r);
    }
    this.ring = r;
  }

  private anchorPos(): { x: number; y: number; z: number } {
    return this.anchor.pos();
  }

  /**
   * The streets as they were before round 8 filled them: fewer cars, and none started in view on the road ahead (see
   * ROAD_AHEAD). In a room, whose server's tick and bandwidth are sized for those numbers and where somebody else may be
   * looking; with the police after him, on a job (a street run, a fare) and while a story mission's clock is running
   * (a delivery's countdown), all of which are tuned on them.
   */
  private get sparse(): boolean {
    return this.sim.multiplayer || this.anchor.wanted.level > 0 || this.onTheClock;
  }

  /**
   * A job (a street run, a fare) or a story mission's clock is running: the streets go back to the numbers those are
   * tuned on at once, traffic and crowd (PedSystem.targetCount) both. Left to thin out as its cars drove away, the
   * traffic of a moment before cost a driver on Hot Delivery's 64 s clock a quarter of it.
   */
  get onTheClock(): boolean {
    return this.sim.activities.job !== null || !!this.sim.missions.active?.timer;
  }

  get targetCount(): number {
    const h = this.sim.clock.hours;
    const base = this.sparse ? (h < 5 ? 14 : h < 7 ? 20 : h < 10 ? 30 : h < 16 ? 26 : h < 20 ? 30 : 20) : h < 5 ? 18 : h < 7 ? 28 : h < 10 ? 42 : h < 16 ? 38 : h < 20 ? 42 : 28;
    const p = this.anchorPos();
    const rural = rectContains(COUNTY_BOUNDS, p.x, p.z) || rectContains(CROWN_BOX, p.x, p.z);
    return Math.round(base * this.density * (rural ? (this.sparse ? COUNTY_SPARSE : COUNTY_DENSITY) : 1));
  }

  updateStreaming(dt: number): void {
    const active = this.sim.activePlayers();
    this.laneTimer -= dt;
    if (this.laneTimer <= 0) {
      this.laneTimer = 1.5;
      if (active.length <= 1) this.refreshNearLanes();
      else {
        for (const s of active) {
          this.use(s);
          this.refreshNearLanes();
        }
        this.use(this.sim.players[0]!);
      }
    }
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 0.4;
      if (active.length <= 1) this.streamTraffic();
      else this.streamTrafficMulti(active);
      this.towBlockers();
    }
    this.parkedTimer -= dt;
    if (this.parkedTimer <= 0) {
      this.parkedTimer = 1.1;
      this.streamParked();
    }
  }

  /**
   * Fills the streets round the one player at once, in his view too: for the moment he arrives somewhere he could not
   * see a moment ago (a new game, a loaded one, the hospital's door, the station's), where the never-pop-in rule would
   * leave him in an empty city until traffic had driven in from round the corners. Moving cars from ARRIVE_NEAR m of
   * him, parked ones in every bay. Single player only: in a room somebody else may be looking.
   */
  populate(): void {
    const sim = this.sim;
    if (sim.multiplayer || sim.players.length > 1) return;
    this.use(sim.activePlayers()[0] ?? sim.players[0]!);
    this.refreshNearLanes();
    this.arriving = true;
    try {
      // The traffic streamed round where he was a moment ago (the street he died in) is out of his reach now, and
      // would fill the count: it goes, as streaming lets it go over the next seconds, to make room here.
      const pp = this.anchorPos();
      let count = 0;
      for (const v of [...sim.vehicles]) {
        if (v.removed || v.persistent || v.owner !== 'traffic' || !v.driver) continue;
        if (Math.hypot(v.pos.x - pp.x, v.pos.z - pp.z) > ARRIVE_FAR) sim.removeVehicle(v);
        else count++;
      }
      if (count < this.targetCount && sim.buses.cedar.stream(sim, true)) count++;
      for (let tries = this.targetCount * 3; count < this.targetCount && tries > 0; tries--) if (this.trySpawnTraffic(ARRIVE_NEAR, 165)) count++;
      this.streamParked();
    } finally {
      this.arriving = false;
    }
  }

  private streamTraffic(): void {
    const sim = this.sim;
    // The one player in the world (slot 0 in single player).
    this.use(sim.activePlayers()[0] ?? sim.players[0]!);
    const me = this.anchor.character;
    const pp = this.anchorPos();
    const pv = this.playerVel();
    const fast = this.outrunsTraffic(pv);
    let count = 0;
    for (const v of sim.vehicles) {
      if (v.removed || v.persistent || v.owner === 'police' || v.owner === 'mission') continue;
      if (v.driver === me) continue;
      const d = Math.hypot(v.pos.x - pp.x, v.pos.z - pp.z);
      // Sunk cars go before the wreck rule: sinking marks them destroyed after 4 s. One resting in
      // the surf, partly above the water, only goes out of view (or later as an ordinary wreck).
      if (v.inWater && v.sinkTimer > 6 && (v.pos.y + v.spec.height < WATER_Y || !sim.isVisible(v.pos.x, v.pos.y, v.pos.z))) {
        sim.removeVehicle(v);
        continue;
      }
      if (v.destroyed) {
        if ((v.wreckTime > 40 && (d > 60 || !sim.isVisible(v.pos.x, v.pos.y, v.pos.z))) || d > 280) sim.removeVehicle(v);
        continue;
      }
      if (v.owner === 'parked') continue; // handled by streamParked
      // Far cars only vanish out of view (the fog does not hide them at this range). A fast player is
      // about to reach the ones in front of him, as far out as the cross traffic spawned for him.
      const comingUp = fast && d <= AHEAD_MAX && (v.pos.x - pp.x) * pv.x + (v.pos.z - pp.z) * pv.z > 0;
      if (d > 175 && !comingUp && !oncoming(v, pp, d) && !sim.isVisible(v.pos.x, v.pos.y, v.pos.z)) {
        sim.removeVehicle(v);
        continue;
      }
      if (v.owner === 'traffic' && v.driver) {
        if ((d > 130 ? v.stuckTime > 14 : d > WEDGED_GONE && v.ai?.wedged) && !sim.isVisible(v.pos.x, v.pos.y, v.pos.z)) {
          sim.removeVehicle(v);
          continue;
        }
        count++;
      } else if (!v.driver && d > 200 && !sim.isVisible(v.pos.x, v.pos.y, v.pos.z)) {
        // Abandoned cars (bailed-out drivers, old player cars).
        sim.removeVehicle(v);
      }
    }
    // A fast player leaves the cars streamed around him behind, and at the target count none spawn
    // where he is going: retire the furthest one well behind him, out of view, to make room.
    let recycled = false;
    if (count >= this.targetCount && fast) {
      const behind: Array<{ v: Vehicle; d: number }> = [];
      for (const v of sim.vehicles) {
        if (v.removed || v.persistent || v.owner !== 'traffic' || !v.driver || v.driver === me) continue;
        const dx = v.pos.x - pp.x;
        const dz = v.pos.z - pp.z;
        const d = Math.hypot(dx, dz);
        if (d > RECYCLE_BEHIND && dx * pv.x + dz * pv.z < 0) behind.push({ v, d });
      }
      behind.sort((a, b) => b.d - a.d);
      const gone = behind.find((b) => !sim.isVisible(b.v.pos.x, b.v.pos.y, b.v.pos.z));
      if (gone) {
        sim.removeVehicle(gone.v);
        count--;
        recycled = true;
      }
    }
    // A clock has just started (see onTheClock): every car over the count that is out of his view (and no nearer than
    // a car may start) or far down it goes at once, the furthest first, so the clock runs on the streets it was set
    // for from its first second.
    const clock = this.onTheClock;
    if (clock && !this.ring.onTheClock && count > this.targetCount) {
      const out: Array<{ v: Vehicle; d: number }> = [];
      for (const v of sim.vehicles) {
        if (v.removed || v.persistent || v.owner !== 'traffic' || !v.driver || v.driver === me) continue;
        const d = Math.hypot(v.pos.x - pp.x, v.pos.z - pp.z);
        // (Or in his view from as far off as a car on the road ahead may start in it: what round 8 put down his road
        // is what stands in a run's way, and at that distance one goes as unnoticed as it came.)
        if (d > CLOCK_NEAR && (d > ROAD_AHEAD[0] || !sim.isVisible(v.pos.x, v.pos.y, v.pos.z))) out.push({ v, d });
      }
      out.sort((a, b) => b.d - a.d);
      for (const o of out) {
        if (count <= this.targetCount) break;
        sim.removeVehicle(o.v);
        count--;
      }
    }
    this.ring.onTheClock = clock;
    // Over the count round a player who is not driving fast (the streets have just gone sparse, see `sparse`, as he
    // lines up for a run, or the hour has turned): the furthest car out of view that is as far off as one recycled,
    // whichever way, goes too, one a refresh, so the streets thin out to their number in a few seconds and not over
    // the minutes its cars take to drive away. (Driving fast, the cars ahead of him are the ones he is about to meet.)
    if (!recycled && !fast && count > this.targetCount) {
      let gone: Vehicle | null = null;
      let far = RECYCLE_BEHIND;
      for (const v of sim.vehicles) {
        if (v.removed || v.persistent || v.owner !== 'traffic' || !v.driver || v.driver === me) continue;
        const d = Math.hypot(v.pos.x - pp.x, v.pos.z - pp.z);
        if (d > far && !sim.isVisible(v.pos.x, v.pos.y, v.pos.z)) {
          far = d;
          gone = v;
        }
      }
      if (gone) {
        sim.removeVehicle(gone);
        count--;
      }
    }
    let spawned = 0;
    while (count < this.targetCount && spawned < 2) {
      if (!this.trySpawnTraffic()) break;
      spawned++;
      count++;
    }
    this.streamLinks();
  }

  /**
   * Traffic coming in to the city over the Maple Causeway and the Southgate Bridge, for a player on the city's land
   * within LINK_REACH m of where they land, whose own spawns keep to the city's lanes (refreshNearLanes): up to LINK_CARS
   * cars on the links' lanes into the city, out of his view as far as LINK_FAR m (nothing on the open water hides one).
   * Where, which kind, its colour, its driver's looks and cruising speed come from the links' own generator (linkRng);
   * once on its way the car's driving (its turns, its honks) draws from the sim's, as every car's does.
   */
  private streamLinks(): void {
    const sim = this.sim;
    const pp = this.anchorPos();
    if (pp.x < sim.world.bounds.landMinX || !this.linkLanes.some((l) => Math.hypot(l.ex - pp.x, l.ez - pp.z) < LINK_REACH)) return;
    let n = 0;
    for (const v of sim.vehicles) if (!v.removed && v.owner === 'traffic' && v.ai && this.linkLanes.includes(v.ai.currentLane()!)) n++;
    if (n >= LINK_CARS) return;
    const rng = this.linkRng;
    const lane = rng.pick(this.linkLanes);
    const s = rng.range(6, lane.length / 2);
    const x = laneX(lane, s);
    const z = laneZ(lane, s);
    const d = Math.hypot(x - pp.x, z - pp.z);
    if (d > LINK_FAR || sim.roadVisible(x, z, LINK_FAR) || !this.isClear(x, z, 11)) return;
    const k = countryKind(trafficBike(rng.weighted(TRAFFIC_MIX), x, z), x, z);
    if (k === 'bus' && !this.hasBusGap(lane, x, z)) return;
    const v = sim.spawnVehicle(k, x, z, laneHeading(lane, s), rng.pick(VEHICLE_SPECS[k].colors));
    v.owner = 'traffic';
    sim.addDriver(v, 'civilian', 'traffic', rng).owner = 'traffic';
    v.ai!.setLane(lane, s);
    v.vel.x = laneDX(lane, s) * lane.speedLimit * 0.55;
    v.vel.z = laneDZ(lane, s) * lane.speedLimit * 0.55;
  }

  /**
   * Multiplayer streaming: what goes, goes only far from every player and out of everyone's view; each group of
   * players (playerClusters) keeps its share of the cars (clusterTarget) streaming round its players in turn.
   */
  private streamTrafficMulti(active: readonly PlayerSlot[]): void {
    const sim = this.sim;
    const groups = playerClusters(active);
    const groupOf = new Map<PlayerSlot, number>();
    groups.forEach((g, i) => g.forEach((s) => groupOf.set(s, i)));
    const target = clusterTarget(this.targetCount, groups.length);
    // Groups near each other share cars (the nearest player's group counts each): the total holds the budget too.
    const cap = Math.round(this.targetCount * mpBudget(groups.length));
    const counts = groups.map(() => 0);
    const vels = active.map((s) => this.playerVel(s));
    for (const v of sim.vehicles) {
      if (v.removed || v.persistent || v.owner === 'police' || v.owner === 'mission') continue;
      if (sim.slotOf(v.driver)) continue;
      const near = sim.nearestPlayer(v.pos.x, v.pos.z);
      const np = near.pos();
      const d = Math.hypot(v.pos.x - np.x, v.pos.z - np.z);
      // With several players nothing goes while any of them may see it, sunk or burnt out.
      if (v.inWater && v.sinkTimer > 6 && d > 60 && !sim.isVisible(v.pos.x, v.pos.y, v.pos.z)) {
        sim.removeVehicle(v);
        continue;
      }
      if (v.destroyed) {
        if (((v.wreckTime > 40 && d > 60) || d > 280) && !sim.isVisible(v.pos.x, v.pos.y, v.pos.z)) sim.removeVehicle(v);
        continue;
      }
      if (v.owner === 'parked') continue;
      // A fast player is about to reach the cars in front of him.
      const comingUp = active.some((s, i) => {
        const pv = vels[i]!;
        if (!this.outrunsTraffic(pv)) return false;
        const p = s.pos();
        return Math.hypot(v.pos.x - p.x, v.pos.z - p.z) <= AHEAD_MAX && (v.pos.x - p.x) * pv.x + (v.pos.z - p.z) * pv.z > 0;
      });
      if (d > 175 && !comingUp && !oncoming(v, np, d) && !sim.isVisible(v.pos.x, v.pos.y, v.pos.z)) {
        sim.removeVehicle(v);
        continue;
      }
      if (v.owner === 'traffic' && v.driver) {
        if ((d > 130 ? v.stuckTime > 14 : d > WEDGED_GONE_MP && v.ai?.wedged) && !sim.isVisible(v.pos.x, v.pos.y, v.pos.z)) {
          sim.removeVehicle(v);
          continue;
        }
        counts[groupOf.get(near) ?? 0]!++;
      } else if (!v.driver && d > 200 && !sim.isVisible(v.pos.x, v.pos.y, v.pos.z)) {
        sim.removeVehicle(v);
      }
    }
    let total = counts.reduce((x, y) => x + y, 0);
    groups.forEach((g, gi) => {
      let count = counts[gi]!;
      // A group whose fast player leaves its cars behind retires the furthest one behind him, far from everyone.
      const fast = g.find((s) => this.outrunsTraffic(this.playerVel(s)));
      if (count >= target && fast) {
        const fp = fast.pos();
        const fv = this.playerVel(fast);
        let gone: Vehicle | null = null;
        let gd = 0;
        for (const v of sim.vehicles) {
          if (v.removed || v.persistent || v.owner !== 'traffic' || !v.driver || sim.slotOf(v.driver)) continue;
          const dx = v.pos.x - fp.x;
          const dz = v.pos.z - fp.z;
          const d = sim.distToPlayer(v.pos.x, v.pos.z);
          if (d > RECYCLE_BEHIND && dx * fv.x + dz * fv.z < 0 && d > gd && !sim.isVisible(v.pos.x, v.pos.y, v.pos.z)) {
            gone = v;
            gd = d;
          }
        }
        if (gone) {
          sim.removeVehicle(gone);
          count--;
          total--;
        }
      }
      let spawned = 0;
      while (count < target && total < cap && spawned < 2) {
        const at = g[this.turn++ % g.length]!;
        if (!this.trySpawnTraffic(undefined, undefined, undefined, at)) break;
        spawned++;
        count++;
        total++;
      }
    });
  }

  /** Tow away vehicles nobody is in that have stood in a junction holding up traffic for TOW_BLOCK s. */
  private towBlockers(): void {
    const sim = this.sim;
    const held = new Set<Vehicle>();
    for (const v of sim.vehicles) {
      const b = !v.removed && v.driver ? v.ai?.heldUpBy : null;
      if (b && !b.removed && !b.driver) held.add(b);
    }
    const now = sim.time;
    for (const [v, b] of this.blockTime) if (v.removed || now - b.last > TOW_GAP) this.blockTime.delete(v);
    const pp = sim.playerPos();
    for (const v of held) {
      if (v.persistent || v.owner === 'police' || v.owner === 'mission' || v.occupants().length > 0) continue;
      const n = sim.roads.nearestNode(v.pos.x, v.pos.z);
      if (sim.world.layout.shape ? Math.hypot(v.pos.x - n.x, v.pos.z - n.z) > Math.max(n.halfX, n.halfZ) + 2 : Math.abs(v.pos.x - n.x) > n.halfX + 2 || Math.abs(v.pos.z - n.z) > n.halfZ + 2) continue;
      const b = this.blockTime.get(v) ?? { since: now, last: now };
      b.last = now;
      this.blockTime.set(v, b);
      if (now - b.since < TOW_BLOCK) continue;
      if (v.usedByPlayer && (this.sim.players.length > 1 ? sim.distToPlayer(v.pos.x, v.pos.z) : Math.hypot(v.pos.x - pp.x, v.pos.z - pp.z)) <= TOW_KEEP_NEAR) continue;
      // Several players: never towed from under anyone's nose, in view or not.
      if (this.sim.players.length > 1 && sim.distToPlayer(v.pos.x, v.pos.z) <= TOW_FAR_MP) continue;
      if (sim.characters.some((c) => !c.removed && c.enterTarget === v)) continue;
      if (sim.isVisible(v.pos.x, v.pos.y, v.pos.z)) continue;
      this.blockTime.delete(v);
      sim.removeVehicle(v);
    }
  }

  private refreshNearLanes(): void {
    const pp = this.anchorPos();
    // Off the city's land, Les Collines County's lanes too: on it the grid's alone, as they ever were.
    const roads = this.sim.roads;
    const pool = pp.x < this.sim.world.bounds.landMinX ? roads.lanes : roads.gridLanes;
    // The short chords of Cedar's S-bends cannot take a car. Keep them out of the weighted street draw.
    const island = rectContains(WEST_BOX, pp.x, pp.z);
    this.nearLanes = pool.filter((l) => (!island || l.length >= 16) && laneDist(l, pp.x, pp.z) < 235);
    this.nearCum = runningWeights(this.nearLanes.map((l) => l.lanesInDir));
  }

  private playerVel(slot: PlayerSlot = this.anchor): { x: number; z: number } {
    const p = slot.character;
    return p.vehicle ? p.vehicle.vel : p.vel;
  }

  /** The player (moving at `pv`) outruns the traffic streamed around him, so it streams ahead of him instead. */
  private outrunsTraffic(pv: { x: number; z: number }): boolean {
    return Math.hypot(pv.x, pv.z) > AHEAD_SPEED;
  }

  /**
   * Where a fast player is about to be. The straight road ahead is in plain view, where nothing may
   * spawn, so its traffic has to come in from the side streets, and in time: a car queued round the
   * corner only pulls out in front of him if its light turns green early enough. Takes the next
   * junctions along his lane (it and its straight continuation) and, at each, the cross-street lanes
   * arriving from either side whose green comes at least CROSS_LEAD s before he gets there. Notes the
   * lanes his way along that road too (see trySpawnTraffic).
   */
  private refreshAhead(): void {
    this.aheadSpans = [];
    this.aheadCum = [];
    this.aheadPath.clear();
    this.aheadCross.clear();
    this.aheadTime = this.sim.time;
    const pv = this.playerVel();
    const speed = Math.hypot(pv.x, pv.z);
    if (!this.outrunsTraffic(pv)) return;
    const roads = this.sim.roads;
    const pp = this.anchorPos();
    const at = roads.nearestLane(pp.x, pp.z, Math.atan2(pv.x, pv.z));
    let lane: Lane | null = at.lane;
    // Only along a lane, not across a plaza or the beach.
    if (laneDX(lane, at.s) * pv.x + laneDZ(lane, at.s) * pv.z < 0.7 * speed) return;
    // On a county road, oncoming traffic too, a couple of cars at a time; in the city, the road ahead from its far end.
    if (lane.line.index < 0) {
      if (this.oncomingCars(pp) < ONCOMING_CARS) this.oncomingSpans(lane, at.s);
    } else if (!this.sparse && this.roadAheadCars(pp, lane, at.s) < ROAD_AHEAD_CARS * lane.lanesInDir + 1) this.roadAheadSpans(lane, pp);
    const from = roads.nodes[lane.from]!;
    // A county road's bend is no junction: no side street there, and it does not count as one of the junctions ahead.
    for (const turn of [1, 3]) {
      const side = from.neighbors[(lane.dir + turn) % 4]!;
      if (side >= 0 && !roads.isBend(from)) for (const l of roads.lanesBetween(side, from.id)) this.aheadCross.add(l);
    }
    for (let n = 0; n < AHEAD_JUNCTIONS && lane; ) {
      for (const l of roads.lanesBetween(lane.from, lane.to)) this.aheadPath.add(l);
      const node = roads.nodes[lane.to]!;
      if (roads.isBend(node)) {
        lane = lane.turns[0]!.to;
        continue;
      }
      n++;
      const lead = Math.hypot(node.x - pp.x, node.z - pp.z) / speed - CROSS_LEAD;
      for (const turn of [1, 3]) {
        const side = node.neighbors[(lane.dir + turn) % 4]!;
        if (side < 0) continue;
        for (const l of roads.lanesBetween(side, node.id)) {
          this.aheadCross.add(l);
          if (lead < 0 || !this.greenWithin(node.id, l, lead)) continue;
          // At a stop sign only the road that stops has a queue: the highway's traffic would pull in at speed.
          if (node.stops && !roads.stopsAt(l)) continue;
          const a = Math.max(6, l.length - QUEUE_FAR);
          const b = l.length - QUEUE_NEAR;
          if (b > a) this.aheadSpans.push({ lane: l, s0: a, s1: b });
        }
      }
      lane = lane.turns.find((t) => t.kind === 'straight')?.to ?? null;
    }
    this.aheadCum = runningWeights(this.aheadSpans.map((sp) => sp.lane.lanesInDir));
  }

  /** How many traffic cars are coming towards (p) on county lanes (see oncoming). */
  private oncomingCars(p: { x: number; z: number }): number {
    let n = 0;
    for (const v of this.sim.vehicles) if (!v.removed && v.owner === 'traffic' && oncoming(v, p, Math.hypot(v.pos.x - p.x, v.pos.z - p.z))) n++;
    return n;
  }

  /**
   * On a county road: spans on the lanes coming the other way along his road (straight on through its junctions, while
   * it stays in the county) ONCOMING_NEAR and ONCOMING_FAR m ahead of `at` on `first`, each spawning within its band of
   * distances from him. The open fields hide little, so the near band yields only where something does (a bend out of
   * his view, a barn, a ridge) and the far one, beyond what the never-pop-in rule looks at, the rest.
   */
  private oncomingSpans(first: Lane, at: number): void {
    const roads = this.sim.roads;
    let lane: Lane | null = first;
    // Distance along his road at the start of `lane`.
    let base = -at;
    while (lane && lane.line.index < 0 && base < ONCOMING_FAR[1]) {
      for (const band of [ONCOMING_NEAR, ONCOMING_FAR]) {
        const a = Math.max(band[0], base) - base;
        const b = Math.min(band[1], base + lane.length) - base;
        if (b - a < 4) continue;
        // The oncoming lane runs the other way: a distance p along `lane` is length - p along it.
        for (const r of roads.lanesBetween(lane.to, lane.from)) {
          const s0 = Math.max(6, r.length - b);
          const s1 = Math.min(r.length - 6, r.length - a);
          if (s1 > s0) this.aheadSpans.push({ lane: r, s0, s1, band });
        }
      }
      base += lane.length;
      lane = (lane.turns.find((t) => t.kind === 'straight') ?? (roads.isBend(roads.nodes[lane.to]!) ? lane.turns[0] : undefined))?.to ?? null;
    }
  }

  /** How many traffic cars are on the road `lane` runs along, within ROAD_AHEAD's far edge ahead of (p) (see ROAD_AHEAD). */
  private roadAheadCars(p: { x: number; z: number }, lane: Lane, s: number): number {
    const [ux, uz] = [laneDX(lane, s), laneDZ(lane, s)];
    let n = 0;
    for (const v of this.sim.vehicles) {
      if (v.removed || v.owner !== 'traffic' || !v.driver) continue;
      const dx = v.pos.x - p.x;
      const dz = v.pos.z - p.z;
      const along = dx * ux + dz * uz;
      // On a road that bends, by its name rather than straight on.
      if (along > 0 && along <= ROAD_AHEAD[1] && (this.sim.world.layout.shape ? v.ai?.currentLane()?.line === lane.line : Math.abs(dx * uz - dz * ux) <= ROAD_AHEAD_HALF)) n++;
    }
    return n;
  }

  /**
   * In the city: spans on the lanes of his road, both ways, ROAD_AHEAD m ahead of him (at `p`) along `first` and straight
   * on through its junctions, while it stays in the city, short of each lane's end by ROAD_AHEAD_STOP.
   */
  private roadAheadSpans(first: Lane, p: { x: number; z: number }): void {
    const roads = this.sim.roads;
    let lane: Lane | null = first;
    const bent = !!this.sim.world.layout.shape;
    let start = -laneAlong(first, p.x, p.z);
    while (lane && lane.line.index >= 0) {
      // How far ahead of him, along his road, `lane` starts (the junctions between the lanes count too).
      const base = bent ? start : (lane.sx - p.x) * first.dx + (lane.sz - p.z) * first.dz;
      if (base >= ROAD_AHEAD[1]) break;
      const a = Math.max(ROAD_AHEAD[0], base) - base;
      const b = Math.min(ROAD_AHEAD[1], base + lane.length) - base;
      if (b - a >= 4) {
        for (const l of roads.lanesBetween(lane.from, lane.to)) {
          const s0 = Math.max(6, a);
          const s1 = Math.min(l.length - ROAD_AHEAD_STOP, b);
          if (s1 > s0) this.aheadSpans.push({ lane: l, s0, s1, band: ROAD_AHEAD, open: true });
        }
        // The oncoming lane runs the other way: a distance q along `lane` is length - q along it.
        for (const r of roads.lanesBetween(lane.to, lane.from)) {
          const s0 = Math.max(6, r.length - b);
          const s1 = Math.min(r.length - ROAD_AHEAD_STOP, r.length - a);
          if (s1 > s0) this.aheadSpans.push({ lane: r, s0, s1, band: ROAD_AHEAD, open: true });
        }
      }
      const on: Turn | undefined = lane.turns.find((t) => t.kind === 'straight');
      start += lane.length + (on?.length ?? 0);
      lane = on?.to ?? null;
    }
  }

  /** Whether the light for `lane` at its junction shows green at some point in the next `secs` seconds. */
  private greenWithin(nodeId: number, lane: Lane, secs: number): boolean {
    const t = this.sim.time;
    const axis = axisOf(lane.dir);
    for (let dt = 0; dt <= secs; dt += 0.5) if (this.sim.roads.signalState(nodeId, axis, t + dt) === 'green') return true;
    return false;
  }

  /**
   * Spawns one moving car on a lane out of the player's view, minDist-maxDist from him (default
   * 45-165 m). When he drives fast, the first 7 of the 12 tries go to the cross streets ahead
   * (45-200 m, narrowed to the band a caller passes) and no car spawns behind him. Lanes are weighted
   * by their count per direction, so an avenue lane is twice as likely as a street lane.
   * While the police are after him, no car spawns to wait at a red light in his way: neither on the
   * cross streets ahead, where it would pull out across his road just as he gets there, nor on the road
   * ahead his way, where it would queue at the stop line. Cross traffic with a green light, oncoming
   * traffic and cars moving his way still come.
   */
  trySpawnTraffic(minDist?: number, maxDist?: number, kind?: VehicleKind, around?: PlayerSlot): Vehicle | null {
    if (around && around !== this.anchor) {
      const was = this.anchor;
      this.use(around);
      try {
        return this.trySpawnTraffic(minDist, maxDist, kind);
      } finally {
        this.use(was);
      }
    }
    const sim = this.sim;
    const others = sim.players.length > 1;
    const nearMin = minDist ?? 45;
    const nearMax = maxDist ?? 165;
    const aheadMin = Math.max(AHEAD_MIN, nearMin);
    const aheadMax = Math.min(AHEAD_MAX, maxDist ?? AHEAD_MAX);
    if (this.nearLanes.length === 0 || nearMax > 230) this.refreshNearLanes();
    if (this.nearLanes.length === 0) return null;
    // Missions spawn through here too, with or without the streaming that refreshes these.
    if (sim.time - this.aheadTime >= 0.4) this.refreshAhead();
    const pp = this.anchorPos();
    const pv = this.playerVel();
    const fast = this.outrunsTraffic(pv);
    for (let tries = 0; tries < 12; tries++) {
      const ahead = this.aheadSpans.length > 0 && aheadMax > aheadMin && tries < AHEAD_TRIES;
      let lane: Lane;
      let s: number;
      let approach = Infinity;
      // An oncoming span's own band of distances, unless the caller asked for one.
      let band: readonly [number, number] | undefined;
      // On the road ahead in the city (see ROAD_AHEAD): in view is fine that far off.
      let open = false;
      if (ahead) {
        const span = pickWeighted(sim.rng, this.aheadSpans, this.aheadCum);
        lane = span.lane;
        s = sim.rng.range(span.s0, span.s1);
        if (maxDist === undefined) band = span.band;
        open = span.open === true && maxDist === undefined;
      } else {
        lane = pickWeighted(sim.rng, this.nearLanes, this.nearCum);
        if (lane.length < 16) continue;
        s = sim.rng.range(6, lane.length - 6);
        // Not at speed just short of a county junction, where it would meet whoever is crossing it with no time to stop.
        if (lane.length - s < this.clearance[lane.id]!) {
          // A short signal block barely fits the county's cruising-speed margin. Start slower,
          // leaving a full STOP_GAP for a driver already committed to a turn across this street.
          if (lane.length - s < 15 || !sim.roads.nodes[lane.to]!.signal || !rectContains(WEST_BOX, lane.sx, lane.sz)) continue;
          approach = lane.length - s;
        }
      }
      let x = laneX(lane, s);
      let z = laneZ(lane, s);
      // Nobody is sent into a shootout (sim/panic.ts).
      if (sim.streetCrime.panic && sim.panic.closed(x, z, laneDX(lane, s), laneDZ(lane, s))) continue;
      const d = Math.hypot(x - pp.x, z - pp.z);
      if (ahead ? d < (band?.[0] ?? aheadMin) || d > (band?.[1] ?? aheadMax) : d < nearMin || d > nearMax) continue;
      // Not into another player's lap either.
      if (others && sim.distToPlayer(x, z) < Math.min(d, ahead ? aheadMin : nearMin)) continue;
      // A car spawned behind a fast player is left behind at once (and recycled): pure churn.
      if (!ahead && fast && (x - pp.x) * pv.x + (z - pp.z) * pv.z < 0) continue;
      // (A stop sign holds its traffic like a red light.)
      const red = sim.roads.signalState(lane.to, axisOf(lane.dir), sim.time) !== 'green' || sim.roads.stopsAt(lane);
      if (red && this.anchor.wanted.level > 0 && (ahead || this.aheadPath.has(lane) || this.aheadCross.has(lane))) continue;
      // Test at the height where spawnVehicle places the car. A ray to sea level
      // hits a rising bridge deck and hides even a lane in plain sight.
      if (!this.arriving && sim.roadVisible(x, z, open ? ROAD_AHEAD[0] - 12 : undefined)) continue;
      if (!this.isClear(x, z, 11)) continue;
      let k = kind ?? countryKind(trafficBike(sim.rng.weighted(TRAFFIC_MIX), x, z), x, z);
      if (k === 'bus' && !throughAvenues(sim.roads).has(lane)) k = 'sedan';
      // Queued at a light that is not green, the front bumper waits STOP_MARGIN short of the line (see DriverAI). A bus
      // queued nearer than that would already be in the junction for its driver and pull out against the light: it
      // waits further back (with half a metre to spare), where it has to be out of sight and clear too.
      const queueAt = lane.length - (VEHICLE_SPECS[k].length / 2 + STOP_MARGIN + 0.5);
      if (ahead && !open && red && s > queueAt) {
        if (queueAt < 6) continue;
        s = queueAt;
        x = laneX(lane, s);
        z = laneZ(lane, s);
        const dq = Math.hypot(x - pp.x, z - pp.z);
        if (dq < aheadMin || dq > aheadMax || (!this.arriving && sim.roadVisible(x, z)) || !this.isClear(x, z, 11)) continue;
        if (others && sim.distToPlayer(x, z) < aheadMin) continue;
      }
      if (k === 'bus' && !this.hasBusGap(lane, x, z)) continue;
      const v = sim.spawnVehicle(k, x, z, laneHeading(lane, s));
      v.owner = 'traffic';
      const driver = sim.addDriver(v, 'civilian', 'traffic');
      driver.owner = 'traffic';
      v.ai!.setLane(lane, s);
      // Cross traffic queued at a light that is not green waits there: a few metres from the line it
      // could not stop from cruising speed.
      let sp = ahead && !open && red ? 0 : Math.min(lane.speedLimit * 0.55, (approach - v.halfL) / STOP_GAP);
      // (Nor any other so fast that he would have to stand on the brake for it.)
      if (red && sim.tempers) sp = Math.min(sp, Math.sqrt(2 * 2.2 * Math.max(0, queueAt - s)));
      v.vel.x = laneDX(lane, s) * sp;
      v.vel.z = laneDZ(lane, s) * sp;
      return v;
    }
    return null;
  }

  /** Like trySpawnTraffic but ignores visibility; scans every lane deterministically. */
  spawnTrafficAnywhere(minDist: number, maxDist: number, kind: VehicleKind): Vehicle | null {
    const sim = this.sim;
    const pp = sim.playerPos();
    for (const lane of sim.roads.lanes) {
      for (let s = 8; s < lane.length - 8; s += 12) {
        const x = laneX(lane, s);
        const z = laneZ(lane, s);
        const d = Math.hypot(x - pp.x, z - pp.z);
        if (d < minDist || d > maxDist || !this.isClear(x, z, 8)) continue;
        if (kind === 'bus' && !this.hasBusGap(lane, x, z)) continue;
        const v = sim.spawnVehicle(kind, x, z, laneHeading(lane, s));
        v.owner = 'traffic';
        const driver = sim.addDriver(v, 'civilian', 'traffic');
        driver.owner = 'traffic';
        v.ai!.setLane(lane, s);
        return v;
      }
    }
    return null;
  }

  /** Check after the kind is drawn and the position adjusted for a red light. */
  hasBusGap(lane: Lane, x: number, z: number): boolean {
    for (const v of this.sim.vehicles) {
      if (v.kind !== 'bus' || v.removed) continue;
      const d = Math.hypot(v.pos.x - x, v.pos.z - z);
      if (d < BUS_DIAGONAL || (d < BUS_SPACING && Math.abs(laneRight(lane, v.pos.x, v.pos.z)) < v.spec.width)) return false;
    }
    return true;
  }

  /** Nothing within r m: nobody on foot, and no vehicle but those parked at a kerb, beside the lanes. */
  isClear(x: number, z: number, r: number): boolean {
    for (const v of this.sim.vehicles) {
      if (!v.removed && !v.atKerb && Math.hypot(v.pos.x - x, v.pos.z - z) < r) return false;
    }
    for (const c of this.sim.characters) {
      if (!c.removed && c.state !== 'inVehicle' && Math.hypot(c.pos.x - x, c.pos.z - z) < 3) return false;
    }
    return true;
  }

  /**
   * The cars parked along the kerbs round the players. In sight too: the renderer draws those farther off than KERB_NEAR
   * itself (render/kerbCars.ts), so one that comes to life here was seen standing there all along.
   */
  private streamKerbs(): void {
    const { sim, kerbCars, kerbGone } = this;
    const { cars, near } = kerbParking(sim.world);
    if (!cars.length) return;
    for (const [i, v] of kerbCars) {
      const d = sim.distToPlayer(v.pos.x, v.pos.z);
      if (v.removed || v.usedByPlayer || v.driver || v.owner !== 'parked') {
        kerbCars.delete(i);
        kerbGone.add(i);
        if (!v.removed && v.owner === 'parked') v.owner = 'none';
      } else if (d > KERB_KEEP) {
        sim.removeVehicle(v);
        kerbCars.delete(i);
      } else if (!v.atKerb && d > KERB_TOWED && !sim.isVisible(v.pos.x, v.pos.y + 0.5, v.pos.z)) {
        // Shoved out into the road by a chase: towed once nobody sees it, or the street would stay half shut.
        sim.removeVehicle(v);
        kerbCars.delete(i);
        kerbGone.add(i);
      }
    }
    for (const i of kerbGone) {
      const c = cars[i]!;
      if (this.kerbHeld.has(i)) continue;
      if (sim.distToPlayer(c.x, c.z) > KERB_REFILL && clearOfVehicles(sim, c.kind, c.x, c.z, c.heading)) kerbGone.delete(i);
    }
    for (const slot of sim.activePlayers()) {
      const p = slot.character.vehicle?.pos ?? slot.character.pos;
      near(p.x, p.z, KERB_NEAR, (i) => {
        if (kerbCars.has(i) || kerbGone.has(i)) return;
        const c = cars[i]!;
        if (!clearOfVehicles(sim, c.kind, c.x, c.z, c.heading)) return;
        const v = sim.spawnVehicle(c.kind, c.x, c.z, c.heading, c.color);
        v.owner = 'parked';
        v.kerb = { x: c.x, z: c.z };
        kerbCars.set(i, v);
        kerbGone.delete(i);
      });
    }
  }

  /** A vehicle put where a car is parked at the kerb (a roadblock's cruiser, a mission's van) has the place: that car is gone. */
  makeRoom(v: Vehicle): void {
    const { cars, near } = kerbParking(this.sim.world);
    near(v.pos.x, v.pos.z, 9, (i) => {
      if (!bodiesMeet(v, cars[i]!)) return;
      const c = this.kerbCars.get(i);
      if (c && c !== v) this.sim.removeVehicle(c);
      this.kerbCars.delete(i);
      this.kerbGone.add(i);
    });
  }

  /** No car stands at the kerbs of the streets from `from` to `to` by the shortest way, until the mission that drives there lets go. */
  clearWay(from: { x: number; z: number }, to: { x: number; z: number }): () => void {
    const { world, roads } = this.sim;
    const { near } = kerbParking(world);
    const route = roads.findRoute(roads.nearestNode(from.x, from.z).id, roads.nearestNode(to.x, to.z).id) ?? [];
    const free = (x: number, z: number, r: number) =>
      near(x, z, r, (i) => {
        const c = this.kerbCars.get(i);
        if (c) this.sim.removeVehicle(c);
        this.kerbCars.delete(i);
        this.kerbGone.add(i);
        this.kerbHeld.add(i);
      });
    free(from.x, from.z, 45);
    for (let k = 1; k < route.length; k++) {
      const lane = roads.lanesBetween(route[k - 1]!, route[k]!)[0]!;
      for (let s = 0; s < lane.length + 6; s += 6) free(laneX(lane, s), laneZ(lane, s), 11);
    }
    return () => this.kerbHeld.clear();
  }

  private streamParked(): void {
    this.streamKerbs();
    const sim = this.sim;
    const pp = sim.playerPos();
    // With several players a bay streams by its distance to the nearest of them.
    const multi = sim.players.length > 1;
    const spots = sim.world.layout.parking;
    for (const [i, v] of this.parkedBySpot) {
      if (v.removed || v.usedByPlayer || v.driver || v.owner !== 'parked') {
        this.parkedBySpot.delete(i);
        if (!v.removed && v.owner === 'parked') v.owner = 'none';
        continue;
      }
      const d = multi ? sim.distToPlayer(v.pos.x, v.pos.z) : Math.hypot(v.pos.x - pp.x, v.pos.z - pp.z);
      if (d > 235 && !sim.isVisible(v.pos.x, v.pos.y, v.pos.z)) {
        sim.removeVehicle(v);
        this.parkedBySpot.delete(i);
      }
    }
    // The Moonbeam Drive-In's bays fill, nearly all of them, only while its lot is open for the show (sim/driveIn.ts).
    const show = sim.world.layout.country.places.driveIn.bays;
    const open = showtime(sim.clock.hours);
    for (let i = 0; i < spots.length; i++) {
      if (this.parkedBySpot.has(i)) continue;
      const s = spots[i]!;
      const d = multi ? sim.distToPlayer(s.x, s.z) : Math.hypot(s.x - pp.x, s.z - pp.z);
      if (d > 175 || d < (this.arriving ? ARRIVE_PARKED : 35)) continue;
      if (i >= show.first && i < show.end ? !open || hash(i) % 100 >= DRIVE_IN_FILL : hash(i) % 100 >= 55) continue;
      // Several players: no higher than a moving car's check either (a roof can show over a wall).
      if (!this.arriving) {
        const y = sim.world.groundHeight(s.x, s.z);
        if (sim.isVisible(s.x, y + 0.5, s.z) || (multi && sim.isVisible(s.x, y + 1, s.z))) continue;
      }
      if (!this.isClear(s.x, s.z, BAY_SPACING)) continue;
      const kind = countryKind(parkedBike(PARKED_MIX[hash(i * 7 + 3) % PARKED_MIX.length]![0], i), s.x, s.z);
      if (!clearOfVehicles(sim, kind, s.x, s.z, s.heading)) continue;
      const v = sim.spawnVehicle(kind, s.x, s.z, s.heading);
      v.owner = 'parked';
      this.parkedBySpot.set(i, v);
    }
  }
}

/**
 * How far short of `lane`'s end (m) trySpawnTraffic starts no car at speed. On a county lane that ends at a junction,
 * JUNCTION_CLEAR. On one with right of way into a county junction, which a left turn there crosses, as far as it covers
 * in STOP_GAP s at its speed limit, the time the turn across it takes from a stand: a turner that judged its gap before
 * such a car was spawned would be hit by it (99 m on the highway; the Coyote T's turners were, by cars spawned 60-105 m
 * up it). The lanes through the bends before such a lane keep what is left of that, so none comes out of the bend before
 * the Coyote T's 21.5 m approach at speed either. Nothing on the city's lanes (0).
 */
function spawnClearance(roads: RoadNetwork, lane: Lane): number {
  if (lane.line.index >= 0) return 0;
  let into = lane;
  let past = 0;
  while (roads.isBend(roads.nodes[into.to]!)) {
    const turn = into.turns[0]!;
    into = turn.to;
    past += turn.length + into.length;
  }
  if (roads.nodes[into.to]!.i < 0 && !roads.stopsAt(into)) return Math.max(JUNCTION_CLEAR, STOP_GAP * into.speedLimit) - past;
  return into === lane ? JUNCTION_CLEAR : 0;
}

/** Whether the car is moving towards (p). */
export function approaching(v: Vehicle, p: { x: number; z: number }): boolean {
  return (p.x - v.pos.x) * v.vel.x + (p.z - v.pos.z) * v.vel.z > 0;
}

/** A car on a county lane coming towards (p) within ONCOMING_KEEP m (`d` off): it is about to be met, seen or not. */
function oncoming(v: Vehicle, p: { x: number; z: number }, d: number): boolean {
  return d <= ONCOMING_KEEP && !!v.ai && (v.ai.currentLane()?.line.index ?? 0) < 0 && approaching(v, p);
}

/** Running totals of `weights`, for pickWeighted. */
function runningWeights(weights: number[]): number[] {
  let t = 0;
  return weights.map((w) => (t += w));
}

/** An item of `items` drawn with probability proportional to its weight (`cum`: running totals). */
function pickWeighted<T>(rng: Rng, items: readonly T[], cum: readonly number[]): T {
  const r = rng.next() * cum[cum.length - 1]!;
  let lo = 0;
  let hi = cum.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid]! > r) hi = mid;
    else lo = mid + 1;
  }
  return items[lo]!;
}

function hash(i: number): number {
  let x = (i + 0x9e3779b9) | 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  x ^= x >>> 16;
  return x >>> 0;
}
