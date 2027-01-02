// Police roadblocks and spike strips (3 stars and up): two cruisers parked across the road ahead of the player on the
// way he is driving, out of his sight, where the road is narrow and he comes on them down a straight stretch of it, their
// officers posted behind them, and a spike strip short of them that bursts the tyres that cross it. The strip lies over the
// lane the cruisers leave open and stops short of one kerb: round its end and back into the opening is the way through. Removed once well behind him, and all cleared when the stars drop below 3.
// Runs only while sim.streetCrime.roadblocks is on, from its own random generator.

import { circleVsObb, makeContact, type OBB } from '../core/collision';
import { Rng } from '../core/rng';
import { LANE_W } from '../world/constants';
import { type Lane, laneDX, laneDZ, laneHeading, laneX, laneZ } from '../world/roads';
import { DriverAI } from './driver';
import type { Character, Vehicle } from './entities';
import type { PlayerSlot } from './playerSlot';
import type { Sim } from './sim';
import type { SimSystem } from './systems';
import { vehicleObb } from './vehiclePhysics';

/** From this many stars. */
export const ROADBLOCK_LEVEL = 3;
/** Placed this far ahead (m) along the player's way, never nearer than ROADBLOCK_MIN_AHEAD. */
export const ROADBLOCK_AHEAD_MIN = 110;
// Down a straight road in plain view the first spot out of his sight lies past the sight range (Sim.isVisible, 320 m).
export const ROADBLOCK_AHEAD_MAX = 340;
export const ROADBLOCK_MIN_AHEAD = 80;
/** Removed once behind the player and this far (m) from him. */
export const ROADBLOCK_REMOVE_BEHIND = 250;
/** ...and wherever it is, once it is farther than this (m) from him. */
export const ROADBLOCK_REMOVE_FAR = 400;
/** First try this long (s) after the stars reach 3, then every ROADBLOCK_RETRY s while none stands; the next one waits ROADBLOCK_GAP s. */
const ROADBLOCK_FIRST = 4;
const ROADBLOCK_RETRY = 1.5;
const ROADBLOCK_GAP = 60;
/** The same per level with sim.streetCrime.pursuit: at four and five stars they come one after another. */
const GAP_BY_LEVEL = [60, 60, 60, 55, 30, 20] as const;
/** The strip lies this far (m) short of the cruisers, STRIP_DEPTH m deep, and leaves STRIP_GAP m of the road free at one kerb. */
export const STRIP_SHORT = 20;
export const STRIP_DEPTH = 0.9;
export const STRIP_GAP = 3.6;
/** He should have it before him for this long (m) down the road; a place round a bend counts as SEEN_COST samples further off. */
const SEEN_FROM = 90;
const SEEN_COST = 12;
/** ...and one on a road wider than two lanes as this many more per lane. */
const WIDE_COST = 2;
/** A strip is picked up after this long (s) even if its roadblock still stands. */
export const STRIP_LIFE = 90;
/** Posted officers stay at the cruisers until the player comes this close (m), or for at most POST_MAX s. */
const POST_RANGE = 55;
const POST_MAX = 45;
/** The opening a roadblock leaves on the player's lane (m), and half a cruiser's length. */
export const LANE_OPENING = 4;
const CRUISER_HALF_LENGTH = 2.45;
/** An officer stands this far (m) from the side of the cruiser he is behind. */
const BEHIND_CAR = 0.65;
/** The player counts as through a roadblock this far (m) past its cruisers along the road. */
const PASSED = 30;
const PASSED_FAR = 90;
/**
 * A roadblock holding up a police unit this long (s) drives off to make way. A unit it once stopped counts as held up while
 * it is this near (m) to one of the cruisers: it backs off and comes on again, to look for a way round.
 */
const MAKE_WAY = 2.5;
const HELD_NEAR = 14;

export interface SpikeStrip {
  id: number;
  /** Centre, the unit along the road (the way traffic crosses it) and the half-length across the road. */
  x: number;
  y: number;
  z: number;
  ux: number;
  uz: number;
  halfLen: number;
  createdAt: number;
  removed: boolean;
  /** Tyres it burst. */
  bursts: number;
  /** The player slot whose roadblock laid it (absent: slot 0). */
  slot?: number;
}

/** A place down the player's way, `ahead` m from him; `from`: the one SEEN_FROM m before it, where it is near enough to tell. */
interface RouteSpot {
  lane: Lane;
  s: number;
  ahead: number;
  from?: RouteSpot;
}

/** Each player's roadblock timing: every wanted player gets his own roadblocks. */
interface SlotState {
  timer: number;
  lastPlaced: number;
  wasLevel: number;
}

export interface Roadblock {
  id: number;
  x: number;
  z: number;
  /** Unit along the road towards the player's side (the way he comes from). */
  ux: number;
  uz: number;
  cars: Vehicle[];
  officers: Character[];
  strip: SpikeStrip | null;
  createdAt: number;
  level: number;
  /** Route distance ahead of the player (m) and whether it was in his view when placed (never, see place). */
  ahead: number;
  visibleAtSpawn: boolean;
  removedAt: number;
  /** Seconds it has been behind the player without a break, and holding up a police unit; and that unit. */
  behindFor: number;
  blockedFor: number;
  blocked: Vehicle | null;
  /** The player slot it was placed for. */
  slot: number;
}

const contact = makeContact();
const obb: OBB = { x: 0, z: 0, hw: 0, hl: 0, h: 0 };

export class RoadblockSystem implements SimSystem {
  readonly id = 'roadblocks';
  readonly slot = 'afterPhysics' as const;
  readonly roadblocks: Roadblock[] = [];
  readonly strips: SpikeStrip[] = [];
  /** Every roadblock placed (also the removed ones), for tests and telemetry. */
  readonly log: Roadblock[] = [];
  private readonly rng: Rng;
  private ids = 0;
  /** Timing by slot id, and the player (and timing) the code below works for: the one updating, else slot 0. */
  private readonly states = new Map<number, SlotState>();
  private cur: PlayerSlot;
  private st: SlotState = { timer: ROADBLOCK_FIRST, lastPlaced: -Infinity, wasLevel: 0 };
  /** Cruisers parked in a roadblock (see isParked). */
  private readonly parked = new WeakSet<Vehicle>();
  /**
   * Where each vehicle stood (and faced) at the last check, for strips crossed between two frames.
   * The wheel points are a function of that pose, so they are computed only for a vehicle near a strip.
   */
  private readonly lastPose = new WeakMap<Vehicle, { x: number; z: number; heading: number }>();
  /** Scratch for the strips that are live in this check, and the wheel points before and after the frame. */
  private readonly live: SpikeStrip[] = [];
  private readonly prevWheels = new Float64Array(8);
  private readonly curWheels = new Float64Array(8);
  /** Officers that wait at their cruisers, and until when; and how near he comes before they stop waiting, if not POST_RANGE. */
  private readonly posted = new Map<Character, number>();
  private readonly ranges = new WeakMap<Character, number>();

  constructor(private readonly sim: Sim) {
    this.rng = new Rng(((sim.seed * 3266489917) ^ 0x726f6164) >>> 0);
    this.cur = sim.players[0]!;
    this.states.set(0, this.st);
  }

  private get timer(): number { return this.st.timer; }
  private set timer(v: number) { this.st.timer = v; }
  private get lastPlaced(): number { return this.st.lastPlaced; }
  private set lastPlaced(v: number) { this.st.lastPlaced = v; }
  private get wasLevel(): number { return this.st.wasLevel; }
  private set wasLevel(v: number) { this.st.wasLevel = v; }

  /** Works for player `slot` until the next call. */
  private use(slot: PlayerSlot): void {
    this.cur = slot;
    let st = this.states.get(slot.id);
    if (!st) {
      st = { timer: ROADBLOCK_FIRST, lastPlaced: -Infinity, wasLevel: 0 };
      this.states.set(slot.id, st);
    }
    this.st = st;
  }

  /** The current player's standing roadblocks. */
  private mine(): Roadblock[] {
    const id = this.cur.id;
    return this.sim.players.length > 1 ? this.roadblocks.filter((rb) => rb.slot === id) : this.roadblocks;
  }

  /** A cruiser parked across the road in a roadblock that still stands. */
  isParked(v: Vehicle): boolean {
    return this.parked.has(v);
  }

  /** Is this officer posted at a roadblock (waiting there, not after the player yet)? */
  isPosted(c: Character): boolean {
    return this.posted.has(c);
  }

  /**
   * An officer of a roadblock that still stands. Its cruisers (isParked) and officers stay until the roadblock itself is
   * taken down (remove), never by the police's generic distance cleanup: it stands up to 340 m ahead, out of sight.
   */
  holds(c: Character): boolean {
    for (const rb of this.roadblocks) if (rb.removedAt < 0 && rb.officers.includes(c)) return true;
    return false;
  }

  reset(): void {
    this.roadblocks.length = 0;
    this.strips.length = 0;
    this.posted.clear();
    for (const st of this.states.values()) {
      st.timer = ROADBLOCK_FIRST;
      st.lastPlaced = -Infinity;
    }
  }

  /** Every wanted player gets his own roadblocks, in slot order. */
  update(sim: Sim, dt: number): void {
    this.checkStrips();
    this.releaseOfficers();
    for (const slot of sim.activePlayers()) {
      this.use(slot);
      this.updateFor(sim, dt);
    }
    this.use(sim.players[0]!);
  }

  private updateFor(sim: Sim, dt: number): void {
    const on = sim.streetCrime.roadblocks && sim.policeEnabled;
    const slot = this.cur;
    const level = !on || slot.down ? 0 : slot.wanted.level;
    const multi = sim.players.length > 1;
    if (level < ROADBLOCK_LEVEL) {
      if (this.mine().length > 0 || this.strips.some((s) => !s.removed && (!multi || (s.slot ?? 0) === slot.id))) this.clearAll();
      this.wasLevel = level;
      return;
    }
    if (this.wasLevel < ROADBLOCK_LEVEL) this.timer = ROADBLOCK_FIRST;
    this.wasLevel = level;
    this.removeBehind(dt);
    this.dropEmpty();
    this.makeWay(dt);
    for (const s of this.strips) if (!s.removed && sim.time - s.createdAt > STRIP_LIFE) s.removed = true;
    this.compact();
    if (this.mine().length >= 1 || sim.police.boxing(slot.id) || sim.time - this.lastPlaced < (sim.streetCrime.pursuit ? GAP_BY_LEVEL[level]! : ROADBLOCK_GAP)) return;
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = ROADBLOCK_RETRY;
    this.place(level);
  }

  /**
   * The way the player is driving: his lane, then straight on through the junctions (or the one turn there is), as
   * (lane, s, distance ahead) samples every 10 m from ROADBLOCK_AHEAD_MIN to ROADBLOCK_AHEAD_MAX m.
   */
  private route(): RouteSpot[] {
    const sim = this.sim;
    const pv = this.cur.character.vehicle;
    if (!pv) return [];
    const start = sim.roads.nearestLane(pv.pos.x, pv.pos.z, pv.heading);
    if (start.dist > 8) return [];
    const out: RouteSpot[] = [];
    const way: RouteSpot[] = [];
    let lane: Lane | null = start.lane;
    let s = start.s;
    let ahead = 0;
    let next = 0;
    for (let hops = 0; lane && hops < 8 && next <= ROADBLOCK_AHEAD_MAX; ) {
      // A county road's bends are no junctions: they do not count.
      if (!sim.roads.isBend(sim.roads.nodes[lane.to]!)) hops++;
      while (next <= ROADBLOCK_AHEAD_MAX && next - ahead <= lane.length - s) {
        const sp: RouteSpot = { lane, s: s + (next - ahead), ahead: next };
        sp.from = way[way.length - SEEN_FROM / 10];
        way.push(sp);
        if (next >= ROADBLOCK_AHEAD_MIN) out.push(sp);
        next += 10;
      }
      ahead += lane.length - s;
      s = 0;
      const turns: Lane['turns'] = lane.turns;
      lane = (turns.find((t) => t.kind === 'straight') ?? (turns.length === 1 ? turns[0] : undefined))?.to ?? null;
    }
    return out;
  }

  /**
   * Places a roadblock on the player's way (or at one of `spots`, a mission's, which must be within ROADBLOCK_REMOVE_FAR m
   * of him to stay): mid-block (16 m clear of either junction), at least ROADBLOCK_MIN_AHEAD m from him and out of his
   * view, the two cruisers clear of buildings, other vehicles and him. Returns it, or null.
   */
  place(level = this.cur.wanted.level, spots: RouteSpot[] = this.route()): Roadblock | null {
    const sim = this.sim;
    const pp = this.cur.pos();
    const slotId = this.cur.id;
    // Nearer spots first, a little shuffled so they do not always stand at the same distance; rather on a narrow road than
    // on a wide one, and where he has them before him in time.
    const order = spots.map((sp, i) => ({ sp, k: i + this.rng.range(0, 3) + Math.max(0, sp.lane.line.width / LANE_W - 2) * WIDE_COST + (sp.from && !this.seenFrom(sp) ? SEEN_COST : 0) })).sort((a, b) => a.k - b.k);
    for (const { sp } of order) {
      const { lane } = sp;
      if (sp.s < 16 || sp.s > lane.length - 16) continue;
      const lx = laneX(lane, sp.s);
      const lz = laneZ(lane, sp.s);
      if (Math.hypot(lx - pp.x, lz - pp.z) < ROADBLOCK_MIN_AHEAD) continue;
      // The road's centre line through this point (a county lane's or one that may bend, its own offset back to its left), and the way across it.
      const [dx, dz] = [laneDX(lane, sp.s), laneDZ(lane, sp.s)];
      const along = Math.abs(dx) > 0.5;
      const off = LANE_W * (lane.index + 0.5);
      const outer = lane.line.index < 0 || !!sim.world.layout.shape;
      const cx = outer ? lx + dz * off : along ? lx : lane.line.pos;
      const cz = outer ? lz - dx * off : along ? lane.line.pos : lz;
      if (sim.roadVisible(cx, cz)) continue;
      // Across the road, positive towards the curb of the player's side. The cruisers block the road but for an opening
      // the width of his lane, where it runs on through the roadblock; the spike strip covers that too.
      let ax = -dz;
      let az = dx;
      const laneOff = (lx - cx) * ax + (lz - cz) * az;
      if (laneOff < 0) {
        ax = -ax;
        az = -az;
      }
      const half = lane.line.width / 2;
      const ux = -dx;
      const uz = -dz;
      const way = laneHeading(lane, sp.s);
      const carSpots = cruiserLayout(half, Math.abs(laneOff)).map((c) => ({ x: cx + ax * c.off - ux * c.back, z: cz + az * c.off - uz * c.back, heading: c.cross ? way + Math.PI / 2 : way, cross: c.cross }));
      const heads = carSpots.map((c) => c.heading);
      if (!carSpots.every((c) => sim.traffic.isClear(c.x, c.z, 6.5) && Math.hypot(c.x - pp.x, c.z - pp.z) > 30 && this.bodyClear(c.x, c.z, c.heading))) continue;
      // Nor on top of another player.
      if (sim.players.length > 1 && carSpots.some((c) => sim.distToPlayer(c.x, c.z) <= 30)) continue;
      const rb: Roadblock = { id: ++this.ids, x: cx, z: cz, ux, uz, cars: [], officers: [], strip: null, createdAt: sim.time, level, ahead: sp.ahead, visibleAtSpawn: sim.roadVisible(cx, cz), removedAt: -1, behindFor: 0, blockedFor: 0, blocked: null, slot: slotId };
      const man = (i: number, x: number, z: number) => {
        const spot = sim.world.findFreeSpot(x, z, 0.4, 4) ?? { x, z };
        const o = sim.spawnCharacter(rb.cars[i]!.kind === 'swat' ? 'swat' : 'cop', spot.x, spot.z);
        sim.police.equipOfficer(o, null, slotId);
        o.heading = Math.atan2(rb.ux, rb.uz);
        rb.officers.push(o);
        this.posted.set(o, sim.time + POST_MAX);
      };
      carSpots.forEach((c, i) => {
        const v = sim.spawnVehicle(level >= 5 && i === 0 ? 'swat' : 'police', c.x, c.z, heads[i]!);
        v.owner = 'police';
        v.siren = true;
        this.parked.add(v);
        rb.cars.push(v);
        if (slotId !== 0) sim.police.assign(v, slotId);
        // His officer stands behind the cruiser, at its bonnet, off the opening.
        const behind = (c.cross ? 1 : 2.6) + BEHIND_CAR;
        man(i, c.x - rb.ux * behind - ax * (c.cross ? 1.3 : 0), c.z - rb.uz * behind - az * (c.cross ? 1.3 : 0));
      });
      // The strip STRIP_SHORT m on the player's side of the cruisers, from one kerb over the lane they leave open. Its end is
      // on the far side of the road where that leaves room for a car, else (a wide road) at either kerb.
      const gapAt = half < 7 || this.rng.chance(0.5) ? -1 : 1;
      const mid = -gapAt * (STRIP_GAP / 2);
      const sx = cx + rb.ux * STRIP_SHORT + ax * mid;
      const sz = cz + rb.uz * STRIP_SHORT + az * mid;
      const strip: SpikeStrip = { id: rb.id, x: sx, y: sim.world.groundHeight(sx, sz), z: sz, ux: rb.ux, uz: rb.uz, halfLen: half - STRIP_GAP / 2, createdAt: sim.time, removed: false, bursts: 0 };
      if (slotId !== 0) strip.slot = slotId;
      rb.strip = strip;
      this.strips.push(strip);
      this.roadblocks.push(rb);
      this.log.push(rb);
      this.lastPlaced = sim.time;
      sim.events.emit('roadblock', { x: cx, z: cz, strip: true });
      return rb;
    }
    return null;
  }

  /** Whether he has a roadblock at `sp` before him from SEEN_FROM m down the road. */
  private seenFrom(sp: RouteSpot): boolean {
    const [a, b] = [sp.from!, sp];
    const [ax, az] = [laneX(a.lane, a.s), laneZ(a.lane, a.s)];
    const [bx, bz] = [laneX(b.lane, b.s), laneZ(b.lane, b.s)];
    const w = this.sim.world;
    return w.lineOfSight(ax, w.groundHeight(ax, az) + 1.5, az, bx, w.groundHeight(bx, bz) + 1.3, bz);
  }

  /**
   * One cruiser across a way out that is no street (the alley behind the bank), its officers behind it facing (`ux`, `uz`),
   * who wait there until `slot`'s player is within `range` m. False while there is no room, or he would see it come.
   */
  post(car: { x: number; z: number; heading: number }, officers: ReadonlyArray<{ x: number; z: number }>, face: { x: number; z: number }, slot: PlayerSlot, range: number): boolean {
    const sim = this.sim;
    if (sim.roadVisible(car.x, car.z) || !sim.traffic.isClear(car.x, car.z, 4)) return false;
    const v = sim.spawnVehicle('police', car.x, car.z, car.heading);
    v.owner = 'police';
    v.siren = true;
    this.parked.add(v);
    const rb: Roadblock = { id: ++this.ids, x: car.x, z: car.z, ux: face.x, uz: face.z, cars: [v], officers: [], strip: null, createdAt: sim.time, level: slot.wanted.level, ahead: 0, visibleAtSpawn: false, removedAt: -1, behindFor: 0, blockedFor: 0, blocked: null, slot: slot.id };
    if (slot.id !== 0) sim.police.assign(v, slot.id);
    for (const at of officers) {
      const o = sim.spawnCharacter('cop', at.x, at.z);
      sim.police.equipOfficer(o, null, slot.id);
      o.heading = Math.atan2(face.x, face.z);
      rb.officers.push(o);
      this.posted.set(o, Infinity);
      this.ranges.set(o, range);
    }
    this.roadblocks.push(rb);
    this.log.push(rb);
    return true;
  }

  /** Room for a cruiser's body at (x, z) facing `heading`: no building, wall or prop under it. */
  private bodyClear(x: number, z: number, heading: number): boolean {
    const w = this.sim.world;
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    for (const k of [-2.1, -1, 0, 1, 2.1]) if (!w.isFree(x + fx * k, z + fz * k, 1)) return false;
    return true;
  }

  /** Lets posted officers go after the player once he is near, or once they have waited long enough. */
  private releaseOfficers(): void {
    const sim = this.sim;
    const pp = sim.playerPos();
    const multi = sim.players.length > 1;
    for (const [o, until] of this.posted) {
      // His own player, the one his roadblock was placed for.
      const op = multi ? sim.playerPos(sim.police.targetSlotOf(o)) : pp;
      if (o.removed || !o.alive || sim.time > until || Math.hypot(o.pos.x - op.x, o.pos.z - op.z) < (this.ranges.get(o) ?? POST_RANGE)) this.posted.delete(o);
    }
  }

  private removeBehind(dt: number): void {
    const sim = this.sim;
    const p = this.cur.character;
    const pp = this.cur.pos();
    const vx = p.vehicle ? p.vehicle.vel.x : p.vel.x;
    const vz = p.vehicle ? p.vehicle.vel.z : p.vel.z;
    const sp = Math.hypot(vx, vz);
    const hx = sp > 1 ? vx / sp : Math.sin(p.vehicle?.heading ?? p.heading);
    const hz = sp > 1 ? vz / sp : Math.cos(p.vehicle?.heading ?? p.heading);
    for (const rb of this.mine()) {
      const dx = rb.x - pp.x;
      const dz = rb.z - pp.z;
      const d = Math.hypot(dx, dz);
      // Behind him for a moment, not just while a crash spins his car round.
      if (dx * hx + dz * hz < 0) rb.behindFor += dt;
      else rb.behindFor = 0;
      if ((rb.behindFor > 2 && d > ROADBLOCK_REMOVE_BEHIND) || d > ROADBLOCK_REMOVE_FAR) {
        this.remove(rb);
        continue;
      }
      // Once he is through (past the cruisers along the road), the strip is pulled in and the cruisers are taken off the
      // road where he cannot see it, so the units on his tail do not pile up behind them.
      const past = (pp.x - rb.x) * -rb.ux + (pp.z - rb.z) * -rb.uz;
      if (past > PASSED) {
        if (rb.strip && !rb.strip.removed) rb.strip.removed = true;
        for (const o of rb.officers) this.posted.delete(o);
        // Well past it, it goes even in his mirror: his chasers come through it.
        for (const v of rb.cars) {
          if (v.removed || v.driver || (past < PASSED_FAR && sim.isVisible(v.pos.x, v.pos.y, v.pos.z))) continue;
          this.parked.delete(v);
          sim.removeVehicle(v);
        }
      }
    }
  }

  /** A roadblock whose cruisers and officers are all gone (removed some other way, or dead) no longer stands. */
  private dropEmpty(): void {
    for (const rb of this.roadblocks) {
      if (rb.removedAt < 0 && rb.cars.every((v) => v.removed) && rb.officers.every((o) => o.removed || !o.alive)) this.remove(rb);
    }
  }

  /**
   * A roadblock that holds up one of their own pursuit units, by a cruiser or an officer posted at one, for MAKE_WAY s: its
   * officers drive the cruisers off to join the chase, and it is down, so the units coming through are never stuck behind it.
   */
  private makeWay(dt: number): void {
    const units = this.sim.vehicles.filter((v) => !v.removed && v.owner === 'police' && v.driver?.isLaw && v.ai && !this.parked.has(v));
    for (const rb of this.mine()) {
      const stands = (c: Vehicle) => this.parked.has(c) && !c.removed;
      const near = (v: Vehicle) => rb.cars.some((c) => stands(c) && Math.hypot(c.pos.x - v.pos.x, c.pos.z - v.pos.z) < HELD_NEAR);
      if (!rb.blocked || !units.includes(rb.blocked) || !near(rb.blocked)) {
        rb.blockedFor = 0;
        rb.blocked = units.find((v) => {
          const b = v.ai!.standsBehind;
          return b !== null && ('kind' in b ? rb.cars.includes(b) && stands(b) : rb.officers.includes(b) && this.posted.has(b));
        }) ?? null;
      }
      if (!rb.blocked) continue;
      rb.blockedFor += dt;
      if (rb.blockedFor < MAKE_WAY) continue;
      rb.blockedFor = 0;
      rb.blocked = null;
      if (rb.strip) rb.strip.removed = true;
      rb.cars.forEach((v, i) => this.driveOff(v, rb.officers[i] ?? null, rb.slot));
    }
  }

  /** The officer posted at a cruiser takes its wheel (he stands beside it) and chases the player in it. */
  private driveOff(v: Vehicle, o: Character | null, slotId = 0): void {
    const sim = this.sim;
    this.parked.delete(v);
    if (o) this.posted.delete(o);
    if (v.removed || v.destroyed || v.driver) return;
    // Only while the pursuit it joins has fewer units than its stars send (PoliceSystem.hasRoom); else it goes unseen.
    if (!sim.police.hasRoom(slotId) || !o || o.removed || !o.alive || o.state !== 'normal' || Math.hypot(o.pos.x - v.pos.x, o.pos.z - v.pos.z) > 8) {
      if (!sim.isVisible(v.pos.x, v.pos.y, v.pos.z)) sim.removeVehicle(v);
      return;
    }
    sim.seat(o, v, 0);
    if (o.brain) o.brain.car = v;
    v.ai = new DriverAI(sim, v, 'chase');
    v.ai.target = sim.players.find((s) => s.id === slotId)?.character ?? sim.player;
    v.siren = true;
    if (slotId !== 0) sim.police.assign(v, slotId);
  }

  /** Takes a roadblock down: its strip at once; its cruisers and officers too, where the player cannot see them go. */
  private remove(rb: Roadblock): void {
    const sim = this.sim;
    rb.removedAt = sim.time;
    if (rb.strip) rb.strip.removed = true;
    for (const v of rb.cars) {
      this.parked.delete(v);
      if (!v.removed && !v.driver && !sim.isVisible(v.pos.x, v.pos.y, v.pos.z)) sim.removeVehicle(v);
    }
    for (const o of rb.officers) {
      this.posted.delete(o);
      if (!o.removed && o.state !== 'inVehicle' && !sim.isVisible(o.pos.x, o.pos.y, o.pos.z)) sim.removeCharacter(o);
    }
  }

  /** Takes down the current player's roadblocks and strips (all of them in single player). */
  private clearAll(): void {
    const multi = this.sim.players.length > 1;
    for (const rb of this.mine()) if (rb.removedAt < 0) this.remove(rb);
    for (const s of this.strips) if (!multi || (s.slot ?? 0) === this.cur.id) s.removed = true;
    this.compact();
  }

  private compact(): void {
    for (let i = this.roadblocks.length - 1; i >= 0; i--) if (this.roadblocks[i]!.removedAt >= 0) this.roadblocks.splice(i, 1);
    for (let i = this.strips.length - 1; i >= 0; i--) if (this.strips[i]!.removed) this.strips.splice(i, 1);
  }

  /** Bursts the tyres of every vehicle (but a strip's own roadblock cruisers) whose wheel crossed a strip since the last frame. */
  private checkStrips(): void {
    const sim = this.sim;
    const live = this.live;
    live.length = 0;
    for (const s of this.strips) if (!s.removed) live.push(s);
    const prevW = this.prevWheels;
    const curW = this.curWheels;
    for (const v of sim.vehicles) {
      if (v.removed) continue;
      let pose = this.lastPose.get(v);
      const had = pose !== undefined;
      if (!pose) {
        pose = { x: 0, z: 0, heading: 0 };
        this.lastPose.set(v, pose);
      }
      const px = pose.x;
      const pz = pose.z;
      const ph = pose.heading;
      pose.x = v.pos.x;
      pose.z = v.pos.z;
      pose.heading = v.heading;
      if (!had || live.length === 0 || v.airborne || v.inWater || this.parked.has(v)) continue;
      let wheelsKnown = false;
      for (const s of live) {
        if (Math.abs(v.pos.x - s.x) > s.halfLen + 8 && Math.abs(v.pos.z - s.z) > s.halfLen + 8) continue;
        if (Math.hypot(v.pos.x - s.x, v.pos.z - s.z) > s.halfLen + 8) continue;
        if (!wheelsKnown) {
          wheelPointsAt(prevW, px, pz, ph, v);
          wheelPointsAt(curW, v.pos.x, v.pos.z, v.heading, v);
          wheelsKnown = true;
        }
        for (let w = 0; w < 4; w++) {
          if (v.flat[w]) continue;
          if (crosses(s, prevW[w * 2]!, prevW[w * 2 + 1]!, curW[w * 2]!, curW[w * 2 + 1]!)) {
            v.flat[w] = true;
            s.bursts++;
            sim.events.emit('tyreBurst', { vehicle: v, wheel: w, x: curW[w * 2]!, y: v.pos.y, z: curW[w * 2 + 1]! });
          }
        }
      }
    }
  }

  /** Anything (a vehicle's body) overlapping a strip's rectangle right now, for tests. */
  stripUnder(v: Vehicle): SpikeStrip | null {
    vehicleObb(v, obb);
    for (const s of this.strips) if (!s.removed && circleVsObb(s.x, s.z, 0.5, obb, contact)) return s;
    return null;
  }
}

/** The four wheel contact points of `v` (x, z pairs): front left, front right, rear left, rear right. */
export function wheelPoints(v: Vehicle): Float64Array {
  const out = new Float64Array(8);
  wheelPointsAt(out, v.pos.x, v.pos.z, v.heading, v);
  return out;
}

/** The wheel points of `v`'s body (its size) standing at (x, z) facing `heading`, written into `out`. */
function wheelPointsAt(out: Float64Array, x: number, z: number, heading: number, v: Vehicle): void {
  const fx = Math.sin(heading);
  const fz = Math.cos(heading);
  // Left of the heading (see vehiclePhysics: right is (-fz, fx)).
  const lx = fz;
  const lz = -fx;
  const a = v.halfL * 0.62;
  const b = v.halfW * 0.85;
  out[0] = x + fx * a * 1 + lx * b * 1;
  out[1] = z + fz * a * 1 + lz * b * 1;
  out[2] = x + fx * a * 1 + lx * b * -1;
  out[3] = z + fz * a * 1 + lz * b * -1;
  out[4] = x + fx * a * -1 + lx * b * 1;
  out[5] = z + fz * a * -1 + lz * b * 1;
  out[6] = x + fx * a * -1 + lx * b * -1;
  out[7] = z + fz * a * -1 + lz * b * -1;
}

/** Did a wheel going from (ax, az) to (bx, bz) cross, or stand on, strip `s`? */
function crosses(s: SpikeStrip, ax: number, az: number, bx: number, bz: number): boolean {
  // Strip frame: along the road (u) and across it (w).
  const wx = -s.uz;
  const wz = s.ux;
  const ua = (ax - s.x) * s.ux + (az - s.z) * s.uz;
  const ub = (bx - s.x) * s.ux + (bz - s.z) * s.uz;
  const h = STRIP_DEPTH / 2;
  if ((ua > h && ub > h) || (ua < -h && ub < -h)) return false;
  // Where the path is within the strip's depth, across the road.
  const t = Math.abs(ub - ua) < 1e-9 ? 0.5 : Math.max(0, Math.min(1, (0 - ua) / (ub - ua)));
  const px = ax + (bx - ax) * t;
  const pz = az + (bz - az) * t;
  return Math.abs((px - s.x) * wx + (pz - s.z) * wz) <= s.halfLen;
}

/**
 * Where a roadblock's two cruisers stand on a road `half` m wide each side of its centre line, the player's lane centred
 * `laneOff` m to his side of it: `off` m across (positive to his curb), `back` m further along the road from him, and
 * whether parked across it. They block the road but for an opening LANE_OPENING m wide on his lane: across it on the
 * far side of the opening while there is room (two abreast, 5 m apart), else one across there and the other parked along
 * the road on his curb side of the opening or, without room there either, across behind the first.
 */
export function cruiserLayout(half: number, laneOff: number): Array<{ off: number; back: number; cross: boolean }> {
  const open0 = laneOff - LANE_OPENING / 2;
  const open1 = laneOff + LANE_OPENING / 2;
  const reach = CRUISER_HALF_LENGTH + 0.1;
  const out: Array<{ off: number; back: number; cross: boolean }> = [];
  // Across, from the opening's far edge out towards the far curb.
  for (let c = open0 - reach; c - reach >= -half - 0.3 && out.length < 2; c -= 2 * reach + 0.2) out.push({ off: c, back: 0, cross: true });
  if (out.length === 0) out.push({ off: Math.max(-half + reach, open0 - reach), back: 0, cross: true });
  if (out.length < 2) {
    if (half - open1 >= 2.2) out.push({ off: (open1 + half) / 2, back: 0, cross: false });
    else out.push({ off: out[0]!.off, back: 5.5, cross: true });
  }
  return out;
}
