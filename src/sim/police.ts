// Police response: patrol cars, pursuit units, foot officers, SWAT, the
// helicopter, and arrests ("busted").

import { circleVsObb, makeContact } from '../core/collision';
import { clamp, moveAngleTowards, pointSegDist, wrapAngle } from '../core/math';
import { SWIM_DEPTH, WATER_Y } from '../world/constants';
import { COUNTY_BOUNDS, inValley, pastCitySea } from '../world/country';
import { CAVERN_BOX, cavernTop } from '../world/country/cavern';
import { FALLS_BRIDGE, bridgeLevel } from '../world/country/fallsWalk';
import { CROWN_BOX, crownTop } from '../world/country/crown';
import { PILOT_BOX, pilotTop } from '../world/country/pilotRock';
import { KESTREL_BOX, kestrelTop } from '../world/country/kestrel';
import { inPlanRect, localX, localZ, toWorld } from '../world/frame';
import { rectContains, type Deck } from '../world/layout';
import { type Lane, laneDist, laneDX, laneDZ, laneHeading, laneX, laneZ } from '../world/roads';
import type { StaticWorld } from '../world/staticWorld';
import { makeBrain, type PedBrain } from './brains';
import { roundBlock, siegeCar, siegePost } from './bank';
import { DispatchSystem } from './dispatch';
import { DriverAI } from './driver';
import { drivesTo, type Drives } from './drives';
import { Helicopter, type Character, type Vehicle } from './entities';
import { HELI_ROOF_BLAST, heliCrashHit } from './heliCrash';
import type { PlayerSlot } from './playerSlot';
import { crouchDrop } from './pose';
import type { Sim } from './sim';
import { SearchParty } from './searchParty';
import { Chase, HELI_AWAY, HELI_SHIFT, Tactics } from './tactics';
import { SHERIFF_COLOR } from './specs';
import { vehicleObb } from './vehiclePhysics';
import { COP_SIGHT, policeForce, type WantedSystem } from './wanted';

const postContact = makeContact();
const postObb = { x: 0, z: 0, hw: 0, hl: 0, h: 0 };

const UNITS_BY_LEVEL = [0, 2, 3, 4, 6, 7];
/** Seconds after a shot or a punch by the player during which officers treat him as fighting (no arrest, return fire). */
export const HOSTILE_WINDOW = 4;
/** From 3 stars, officers keep at least this far from an armed or fighting player instead of walking up to him. */
const STANDOFF = 12;
/** An officer whose shot at the player would go on into another player waits for a clear line from this close (m), and closes in from further out. */
const BYSTANDER_WAIT = 12;
/** A wanted player aiming a gun at an officer this close (m) is attacking the police (see aimThreat). */
const AIM_THREAT_RANGE = 15;
/** ...when the crosshair ray passes this close (m) to the officer's chest, before anyone else's. */
const AIM_THREAT_MISS = 1;
/** The others cover an arrester walking up to a still player this long at most (he may be stuck: then they open fire). */
const ARREST_PATIENCE = 12;
/** Once an officer is within reach, cuffing takes the same time regardless of chase or search tuning. */
const LOW_STARS_ARREST_RATE = 0.85;
/**
 * The police on the scene (officers on foot within ARREST_RANGE of him, a helicopter whose crew sees him) hold
 * their fire at a player waiting for the arrest without a fight (see pickArrester) this long at most (s), all told,
 * for an officer who can make it to come: none may be able to get to him.
 */
export const SURRENDER_PATIENCE = 45;
/** The nearest officer within this distance (m) of the player, on his level, walks up to arrest him. */
const ARREST_RANGE = 32;
/**
 * The arrest as it is staged (with sim.streetCrime.pursuit): two go up to him, one to each door, guns up from this near
 * (m); the rest stand off, behind the open doors of their own cars where those stand DOOR_FROM to DOOR_TO m from him,
 * else on a ring RING m out, at least RING_ARC (rad) apart as he sees them.
 */
const GUNS_UP = 9;
const DOOR_FROM = 4.5;
const DOOR_TO = 20;
const RING = [6.5, 11] as const;
const RING_ARC = 0.42;
/**
 * A player on foot (or in a stopped car) this far (m) from every lane is out of the units' reach: they pull up on the road
 * nearest him and their crews come on foot (see roadEnd). Only the coast and the land's far corners lie this far from a road.
 */
const OFF_ROAD = 45;
/** Crews fire from pursuit cars (from 2 stars) at a player within this range and in sight of their window, rechecked this often. */
const CAR_FIRE_RANGE = 35;
const CAR_SIGHT_INTERVAL = 0.35;
/** Accuracy of fire from a car: 0.25 at 2 stars, 0.05 more per star. */
const carAccuracy = (level: number) => 0.25 + 0.05 * (level - 2);
/** Units joining a search start at least this far (m) from the player: well beyond what an officer sees. */
const SEARCH_FLOOR = COP_SIGHT * 1.5;
/** A pursuit unit this far from the player, out of sight and not this much closer than RECYCLE_WINDOW s ago, is replaced by one nearer. */
const RECYCLE_DIST = 150;
const RECYCLE_WINDOW = 4;
const RECYCLE_CLOSING = 5;
/** A unit that has made no progress for this long (s) within this distance (m) of a player on foot or sitting in a stopped car sends its crew on foot. */
const STUCK_DEPLOY_TIME = 2.5;
const STUCK_DEPLOY_DIST = 55;
/** Pulling up before the bank, a unit swings in to its place from this far (m) however it comes. */
const SWING_FROM = 9;
/**
 * With roadblocks and spike strips (sim.streetCrime.roadblocks) a player brought to a stop is common, and the units
 * caught in the traffic queued behind him lie further back: out to this far (m) they send their crews on foot.
 */
const STUCK_DEPLOY_DIST_ROADBLOCKS = 75;
/** A player whose car has not got this far (m) from where it was for STUCK_DEPLOY_TIME s is boxed in if it has driven both ways meanwhile. */
const NOWHERE_RADIUS = 6;
/** A unit that has made no progress for this long (s), out of sight and further than this from the player (m), is replaced by dispatch. */
const HOPELESS_STUCK = 12;
const HOPELESS_DIST = 60;
/** Pursuit units cut off a fast player from lanes this far ahead of him. */
const AHEAD_MIN = 90;
const AHEAD_MAX = 180;
/** Where streets bend, a car is sent from where it is so far (m) to drive, as on the old straight grid; failing that, at most so far. */
const SENT_DRIVE = [170, 280] as const;
const SENT_DRIVE_MOST = 330;
/**
 * From CUT_OFF_LEVEL stars every second pursuit unit sent for a fast player cuts him off from ahead (at one star
 * they only come to arrest him), until one has caught up with him (come within CONTACT m). After that, for a
 * chance to shake them off: below SWARM_LEVEL only once none has been that close for CUT_OFF_GAP s and none
 * is on his tail (within CUT_OFF_CLEAR m); at SWARM_LEVEL as soon as none has been that close for SWARM_GAP s.
 */
const CUT_OFF_LEVEL = 2;
const CONTACT = 40;
const CUT_OFF_GAP = 12;
const CUT_OFF_CLEAR = 60;
const SWARM_LEVEL = 5;
const SWARM_GAP = 1.5;
/** A unit cutting him off from a cross street waits this far (m) before the stop line of the junction ahead. */
const CORNER_NEAR = 8;
const CORNER_FAR = 30;
/**
 * Helicopter: spawn distance from where the police think the player is, and its cruise and dash speeds. On its
 * way out it dashes in until it is on the scene: until its crew first makes the player out (or, while the police
 * search for him, until it is within HELI_CATCH_UP of its spot). After that it dashes only to catch up with a
 * quarry slower than its cruise speed; a getaway car faster than that pulls away from it, out of its sight
 * (wanted.ts HELI_SIGHT).
 */
const HELI_SPAWN_DIST = 150;
export const HELI_SPEED = 30;
export const HELI_DASH_SPEED = 55;
/** On the scene, it dashes after a quarry slower than its cruise speed when this far (m) behind its spot. */
const HELI_CATCH_UP = 40;
/** Its fastest climb or descent (m/s), on top of its speed over the ground. */
const HELI_CLIMB = 20;
/** The spotlight reaches the ground at most this far (m) out from under the helicopter. */
export const SPOT_REACH = 45;
/** No new helicopter for this many seconds after one is shot down. */
export const HELI_RESPAWN_DELAY = 45;
/** While the player is busted or wasted, officers this close (m) to him stand by. */
const STAND_BY = 12;
/** Officers walking off once the stars are gone (see walkOff) walk at this speed (m/s), and get this many seconds more than that takes to reach each sidewalk node. */
const WALK_OFF_SPEED = 1.4;
const WALK_OFF_SLACK = 8;
/** An officer keeping to a deck (see deckWay) heads for a point this far (m) ahead of him along it. */
const DECK_LEAD = 4;
/** Helicopter: horizontal reach of its rotor and tail, and the height it keeps above roofs. */
const HELI_PAD = 7;
const HELI_CLEARANCE = 4;
/** Orbit spots tried in turn while the regular one is over a building: [radius, angle offset]. */
const HELI_SPOTS: ReadonlyArray<readonly [number, number]> = [24, 16, 8]
  .flatMap((r) => [0, 1, -1, 2, -2, 3, -3, 4].map((k) => [r, (k * Math.PI) / 4] as const))
  .concat([[0, 0]]);

/** Multiplayer: a unit on patrol this close (m) to a wanted player joins his pursuit (see claimPatrols). */
const PATROL_JOIN = 200;
/** ...but not for this long (s) after its own pursuit was called off in front of the players. */
const RELEASE_PATROL = 30;

/** One player's police pursuit: what the police know and do about him, apart from everyone else's. */
export class Pursuit {
  dispatchTimer = 0;
  patrolTimer = 3;
  cleanupTimer = 0;
  bustTimer = 0;
  calm = 0;
  wasSearching = false;
  /** Sim time of the player's last shot or punch. */
  hostileAt = -Infinity;
  /** Alternates the pursuit spawns for a fast player between lanes ahead of him and the usual ring. */
  aheadTurn = false;
  /** Sim time a police unit was last within CONTACT of the player. */
  contactAt = -Infinity;
  /** No helicopter is sent before this sim time (one was just shot down). */
  heliCooldownUntil = -Infinity;
  /** The helicopter is off refuelling until this sim time (see Tactics' HELI_SHIFT). */
  heliAwayUntil = -Infinity;
  /** Seconds the player's vehicle has been (nearly) stationary. */
  still = 0;
  /** Seconds the player's vehicle has been stopped (below 1.2 m/s). */
  stopped = 0;
  /** Seconds since the player's vehicle last got NOWHERE_RADIUS m from `idleAt`. */
  idle = 0;
  idleAt = { x: 0, z: 0 };
  /** Directions driven since `idleAt` was set: bit 1 forwards (> 0.5 m/s), bit 2 backwards (< -0.5 m/s). */
  idleDirs = 0;
  /** The officer walking up to arrest the player this frame, and whether everyone else holds fire (see pickArrester). */
  arrester: Character | null = null;
  holdFire = false;
  /** The two who go up to him when he waits for the arrest (see PoliceSystem.stage). */
  party: Character[] = [];
  /** Seconds that arrester has been walking up to the player without a bust under way. */
  arrestWalk = 0;
  /** Seconds the police on the scene have waited for an officer to cuff a player who stopped fighting, since they last lost him (see pickArrester). */
  surrenderTime = 0;
  /** This frame's roadEnd: where the units pull up for a player out of their cars' reach, and how far he is from it. */
  reach: { x: number; z: number; gap: number } | null = null;
  /** Police radio chatter for this player's HUD, updated after everything else in his pursuit. */
  readonly dispatcher: DispatchSystem;
  /** Who does what among the cars after him, and when the next joins (tactics.ts). */
  readonly chase = new Chase();

  constructor(sim: Sim, readonly slot: PlayerSlot) {
    this.dispatcher = new DispatchSystem(sim, slot);
  }
}

/** Outside Les Collines Valley, or on its one road in, the Coyote Pass Road, heading in (see PoliceSystem.passOnly). */
function valleyWayIn(l: Lane): boolean {
  return !(inValley(l.sx, l.sz) || inValley(l.ex, l.ez)) || (l.line.name === 'Coyote Pass Road' && l.dx < 0);
}

/** Officers nearer than this (m) to a man who fights them fight back from cover (gunfight.ts); how close they go, and how many of them take aim at once. */
const FIGHT_RANGE = 58;
const COP_ORDERS = { near: 9, range: 16 } as const;
const SWAT_ORDERS = { near: 6, range: 13 } as const;
const AIMING_BY_LEVEL = [0, 1, 2, 3, 4, 5] as const;

/** See PoliceSystem.carDamage. */
const LIGHT_DAMAGE = 0.33;

export class PoliceSystem {
  /**
   * Last Call holds this on: in Les Collines Valley no police car starts but on the Coyote Pass Road heading in, so the
   * chase comes through the pass behind the player. (Placed on the Valley Loop or the Pass Road ahead of him, cut-off
   * units met a getaway driver head-on at a closing speed of 80 m/s: its bot died so in 9 of the 11 runs that reached
   * the valley.) Off, a chase in the valley starts its units on any of its roads, however far in he is.
   */
  passOnly = false;
  /**
   * Last Call's two set pieces, both as they are found when the job is over. No unit joins the chase before `shutUntil`
   * (sim time: the way to him is closed), and the helicopter is kept `up` over him, its shift never over, whatever he
   * drives and wherever the cars lost him, or is `gone` for good.
   */
  shutUntil = -Infinity;
  heliOrder: 'free' | 'up' | 'gone' = 'free';
  /** Where the helicopter plants itself instead of circling, so high (m) over the ground: low before him, to stop him. */
  heliPost: { x: number; z: number; up: number } | null = null;
  /** Units that got no further than a closed road (see standDown), and where each pulls up. */
  private readonly stood = new WeakMap<Vehicle, { x: number; z: number }>();
  /** How the cars after a player on wheels work together (with sim.streetCrime.pursuit). */
  readonly tactics: Tactics;
  /** Seconds each unit has been waiting for its crew to get back in. */
  private readonly crewWait = new WeakMap<Vehicle, number>();
  /** Destinations handed out to units searching for the player: when, and how far from the last sighting the unit was then. */
  private readonly searchDests = new WeakMap<object, { at: number; from: number }>();
  /** Per officer firing from a car: when he last checked for a line of fire to the player, and the answer. */
  private readonly carSight = new WeakMap<Character, { at: number; clear: boolean }>();
  /** Per pursuit unit: when its recycle window started and how far from the player it was then. */
  private readonly trail = new WeakMap<Vehicle, { t: number; d: number }>();
  /** Helicopters on the scene since they were sent: their crew has made the player out, or, while the police search, they reached their spot (see HELI_SPAWN_DIST). */
  private readonly heliArrived = new WeakSet<Helicopter>();
  /** The sidewalk node each officer without a car walks off to once the stars are gone, the one before, and how long he may take (see walkOff). */
  private readonly walkingOff = new WeakMap<Character, { node: number; prev: number; until: number }>();
  /** The deck each officer keeping to one walks along (see deckWay), and his line along it. */
  private readonly deckLines = new WeakMap<Character, { deck: Deck; w: number }>();

  /** Units on their way to the bank's front (see pullUp), and what they make for first. */
  private readonly pulledUp = new WeakMap<Vehicle, { x: number; z: number }>();
  /** Officers sent out on foot from a stuck unit round a player whose car goes nowhere (see deploy). */
  private readonly sentOut = new WeakSet<Character>();
  /** Where each of the others stands meanwhile, and where the player was when he took it up. */
  private readonly posts = new WeakMap<Character, { x: number; z: number; px: number; pz: number; bearing: number; door: Vehicle | null }>();
  /** One pursuit per player slot, in slot order; pursuits[0] is slot 0's (single player has only that one). */
  readonly pursuits: Pursuit[] = [];
  /** The pursuit the per-player code below works for: the one being updated, else slot 0's. */
  private cur: Pursuit;
  /** The slot id each unit, officer and helicopter works for (targetSlotOf); untagged ones work for slot 0. */
  private readonly targets = new WeakMap<object, number>();
  /** Units whose pursuit was called off in someone's sight (see dismiss): when, as they patrol a while before joining another. */
  private readonly releasedAt = new WeakMap<Vehicle, number>();

  /** Officers on foot who look for somebody they lost, and the sighting each pursuit's officers last called out as lost. */
  private readonly party: SearchParty;
  private readonly lostAt = new WeakMap<WantedSystem, number>();

  constructor(private readonly sim: Sim) {
    this.party = new SearchParty(sim, 0);
    this.cur = new Pursuit(sim, sim.players[0]!);
    this.tactics = new Tactics(sim);
    this.pursuits.push(this.cur);
  }

  // Slot 0's pursuit under the names single-player code and tests use.
  get bustTimer(): number {
    return this.cur.bustTimer;
  }

  set bustTimer(t: number) {
    this.cur.bustTimer = t;
  }

  get heliCooldownUntil(): number {
    return this.cur.heliCooldownUntil;
  }

  set heliCooldownUntil(t: number) {
    this.cur.heliCooldownUntil = t;
  }

  private get heliAwayUntil(): number {
    return this.cur.heliAwayUntil;
  }

  /** Police radio chatter for slot 0's HUD. */
  get dispatcher(): DispatchSystem {
    return this.pursuits[0]!.dispatcher;
  }

  /** The pursuit of player slot `id` (slot 0's when there is none). */
  pursuitOf(id: number): Pursuit {
    return this.pursuits.find((pu) => pu.slot.id === id) ?? this.pursuits[0]!;
  }

  /** The player slot a police unit, officer or helicopter works for: the one it chases once that player is wanted. */
  targetSlotOf(e: Vehicle | Character | Helicopter): number {
    let id = this.targets.get(e);
    if (id === undefined && !(e instanceof Helicopter)) {
      const c = e as Character;
      const car = 'brain' in c ? (c.brain?.car ?? c.vehicle) : null;
      if (car) id = this.targets.get(car);
    }
    if (id === undefined || id === 0) return 0;
    return this.sim.players.some((s) => s.id === id) ? id : 0;
  }

  /** Puts a unit (its crew too), officer or helicopter on slot `id`'s pursuit. */
  assign(e: Vehicle | Character | Helicopter, id: number): void {
    this.targets.set(e, id);
    if ('occupants' in e) for (const c of e.occupants()) if (c.isLaw) this.targets.set(c, id);
  }

  private mine(e: Vehicle | Character | Helicopter): boolean {
    return this.targetSlotOf(e) === this.cur.slot.id;
  }

  /** More than one player: the code paths only multiplayer takes (single player must stay as it was). */
  private get multi(): boolean {
    return this.sim.players.length > 1;
  }

  // The current pursuit's state under the names this file has always used.
  private get p(): Character {
    return this.cur.slot.character;
  }

  private pp(): { x: number; y: number; z: number } {
    return this.cur.slot.pos();
  }

  private get w(): WantedSystem {
    return this.cur.slot.wanted;
  }

  private get down(): boolean {
    return this.cur.slot.down;
  }

  private get dispatchTimer(): number { return this.cur.dispatchTimer; }
  private set dispatchTimer(v: number) { this.cur.dispatchTimer = v; }
  private get patrolTimer(): number { return this.cur.patrolTimer; }
  private set patrolTimer(v: number) { this.cur.patrolTimer = v; }
  private get cleanupTimer(): number { return this.cur.cleanupTimer; }
  private set cleanupTimer(v: number) { this.cur.cleanupTimer = v; }
  private get calm(): number { return this.cur.calm; }
  private set calm(v: number) { this.cur.calm = v; }
  private get wasSearching(): boolean { return this.cur.wasSearching; }
  private set wasSearching(v: boolean) { this.cur.wasSearching = v; }
  private get playerHostileAt(): number { return this.cur.hostileAt; }
  private set playerHostileAt(v: number) { this.cur.hostileAt = v; }
  private get aheadTurn(): boolean { return this.cur.aheadTurn; }
  private set aheadTurn(v: boolean) { this.cur.aheadTurn = v; }
  private get contactAt(): number { return this.cur.contactAt; }
  private set contactAt(v: number) { this.cur.contactAt = v; }
  private get playerStill(): number { return this.cur.still; }
  private set playerStill(v: number) { this.cur.still = v; }
  private get playerStopped(): number { return this.cur.stopped; }
  private set playerStopped(v: number) { this.cur.stopped = v; }
  private get playerIdle(): number { return this.cur.idle; }
  private set playerIdle(v: number) { this.cur.idle = v; }
  private get idleAt(): { x: number; z: number } { return this.cur.idleAt; }
  private set idleAt(v: { x: number; z: number }) { this.cur.idleAt = v; }
  private get idleDirs(): number { return this.cur.idleDirs; }
  private set idleDirs(v: number) { this.cur.idleDirs = v; }
  private get arrester(): Character | null { return this.cur.arrester; }
  private set arrester(v: Character | null) { this.cur.arrester = v; }
  private get holdFire(): boolean { return this.cur.holdFire; }
  private set holdFire(v: boolean) { this.cur.holdFire = v; }
  private get arrestWalk(): number { return this.cur.arrestWalk; }
  private set arrestWalk(v: number) { this.cur.arrestWalk = v; }
  private get surrenderTime(): number { return this.cur.surrenderTime; }
  private set surrenderTime(v: number) { this.cur.surrenderTime = v; }
  private get reach(): { x: number; z: number; gap: number } | null { return this.cur.reach; }
  private set reach(v: { x: number; z: number; gap: number } | null) { this.cur.reach = v; }

  /**
   * Every player has his own pursuit (Pursuit): units, officers and helicopters work for one slot (targetSlotOf) and
   * only chase, shoot at and arrest that player. Pursuits update in slot order; with one player this is the
   * single-player police exactly.
   */
  update(dt: number): void {
    const sim = this.sim;
    if (!sim.policeEnabled) return;
    this.syncPursuits();
    for (const pu of this.pursuits) {
      if (pu.slot.parked) continue;
      this.cur = pu;
      this.updatePursuit(dt);
    }
    this.cur = this.pursuits[0]!;
  }

  /** A pursuit for every slot, none for a slot that left; in multiplayer, idle units near a wanted player join his. */
  private syncPursuits(): void {
    const sim = this.sim;
    if (this.pursuits.length === sim.players.length && this.pursuits.every((pu, i) => pu.slot === sim.players[i])) return;
    const next = sim.players.map((s) => this.pursuits.find((pu) => pu.slot === s) ?? new Pursuit(sim, s));
    this.pursuits.length = 0;
    this.pursuits.push(...next);
  }

  /**
   * Units on patrol for a player with no stars (and none of their crew out on foot) join the pursuit of a wanted player
   * within PATROL_JOIN m, while that pursuit has fewer units than its level sends: they would have joined his chase in
   * single player. Multiplayer only.
   */
  private claimPatrols(): void {
    const sim = this.sim;
    const level = this.down ? 0 : this.w.level;
    if (level === 0) return;
    const pp = this.pp();
    const limit = this.unitLimit(level);
    let n = this.chasingUnits();
    for (const v of sim.vehicles) {
      if (n >= limit) return;
      if (v.owner !== 'police' || v.removed || this.mine(v) || !this.isUnit(v) || !v.ai || v.ai.policy !== 'traffic') continue;
      if (sim.time - (this.releasedAt.get(v) ?? -Infinity) < RELEASE_PATROL) continue;
      const owner = sim.players.find((s) => s.id === this.targetSlotOf(v));
      // Not from a player still wanted, nor from one down (his units stand by him until he is back on his feet).
      if (owner && !owner.parked && (owner.wanted.level > 0 || owner.down)) continue;
      if (Math.hypot(v.pos.x - pp.x, v.pos.z - pp.z) > PATROL_JOIN) continue;
      this.assign(v, this.cur.slot.id);
      for (const c of sim.characters) if (!c.removed && c.isLaw && c.brain?.car === v) this.targets.set(c, this.cur.slot.id);
      n++;
    }
  }

  /**
   * Ends slot `slot`'s pursuit (its player respawned): its units, officers and helicopters go. With other players in the
   * sim, those in sight of one of them stay where they are instead and go back on patrol (their player has no stars).
   * The respawning player's own camera does not count: his view cuts to the hospital or the police station.
   */
  dismiss(slot: PlayerSlot): void {
    const sim = this.sim;
    if (!this.multi) {
      this.dismissAll();
      return;
    }
    const id = slot.id;
    const seen = (x: number, y: number, z: number) => sim.activePlayers().some((s) => s !== slot && sim.seenFrom(s, x, y, z, 320));
    for (const v of sim.vehicles) {
      if (v.owner !== 'police' || v.removed || sim.slotOf(v.driver) || this.targetSlotOf(v) !== id) continue;
      if (!seen(v.pos.x, v.pos.y, v.pos.z)) sim.removeVehicle(v);
      else this.releasedAt.set(v, sim.time);
    }
    for (const c of sim.characters) {
      if (c.removed || !c.isLaw || this.targetSlotOf(c) !== id) continue;
      if (c.state !== 'inVehicle' && !seen(c.pos.x, c.pos.y, c.pos.z)) sim.removeCharacter(c);
    }
    for (const h of sim.helis) if (this.targetSlotOf(h) === id && !h.crashing) h.removed = true;
    this.pursuitOf(id).bustTimer = 0;
  }

  private updatePursuit(dt: number): void {
    const sim = this.sim;
    if (this.multi) this.claimPatrols();
    const p = this.p;
    if (p.shotTimer > 0 || p.punchTimer > 0) this.playerHostileAt = sim.time;
    const level = this.down ? 0 : this.w.level;
    if (level > 0 && this.aimThreat()) {
      // Holding officers at gunpoint: they fire back (at any level) and nobody walks up to cuff him.
      this.playerHostileAt = sim.time;
      this.w.lastCopAssaultAt = sim.time;
    }
    const pv = p.vehicle;
    this.playerStill = pv && pv.speed < 1.5 ? this.playerStill + dt : 0;
    this.playerStopped = pv && pv.speed < 1.2 ? this.playerStopped + dt : 0;
    if (pv && Math.hypot(pv.pos.x - this.idleAt.x, pv.pos.z - this.idleAt.z) <= NOWHERE_RADIUS) {
      this.playerIdle += dt;
      if (pv.forwardSpeed > 0.5) this.idleDirs |= 1;
      if (pv.forwardSpeed < -0.5) this.idleDirs |= 2;
    } else {
      this.idleAt = { x: pv ? pv.pos.x : 0, z: pv ? pv.pos.z : 0 };
      this.playerIdle = 0;
      this.idleDirs = 0;
    }
    this.calm = level === 0 ? this.calm + dt : 0;
    this.reach = this.roadEnd(level);
    this.pickArrester(dt, level);
    this.updateUnits(dt, level);
    this.updateFootCops(dt, level);
    this.updateHelis(dt, level);
    this.updateBust(dt, level);
    this.dispatch(dt, level);
    this.patrols(dt, level);
    this.cleanup(dt, level);
    this.cur.dispatcher.update();
  }

  /**
   * The player's car has been below 1.5 m/s without a break for over STUCK_DEPLOY_TIME s, or is boxed in: it has stayed
   * within NOWHERE_RADIUS m for that long while driving both forwards and backwards (ramming back and forth, often
   * past 1.5 m/s). One moment at walking pace or more restarts the stopped count, so a car pulling away from a near
   * stop never qualifies.
   */
  private goingNowhere(): boolean {
    return !!this.p.vehicle && (this.playerStill > STUCK_DEPLOY_TIME || (this.playerIdle > STUCK_DEPLOY_TIME && this.idleDirs === 3));
  }

  /** How far from a player whose car goes nowhere stuck units send their crews on foot (see STUCK_DEPLOY_DIST_ROADBLOCKS). */
  private stuckDeployDist(): number {
    return this.sim.streetCrime.roadblocks ? STUCK_DEPLOY_DIST_ROADBLOCKS : STUCK_DEPLOY_DIST;
  }

  /** The police have lost sight of the player and look around his last sighting instead. */
  private searching(level: number): boolean {
    return level > 0 && this.w.searching;
  }

  /** The player shot or punched in the last HOSTILE_WINDOW seconds. */
  private playerHostile(): boolean {
    return this.sim.time - this.playerHostileAt < HOSTILE_WINDOW;
  }

  /** The player is on foot with a weapon in hand. */
  private playerArmed(): boolean {
    const p = this.p;
    return !p.vehicle && p.inventory.current !== 'fists';
  }

  /**
   * The player, on foot with a gun, aims it at an officer within AIM_THREAT_RANGE of him whom he can see: the
   * first person the crosshair ray (the aim camera's, see Sim.cam) passes within AIM_THREAT_MISS of is an officer.
   */
  private aimThreat(): boolean {
    const sim = this.sim;
    const p = this.p;
    if (!this.playerArmed() || !p.aiming || p.state !== 'normal') return false;
    const o = this.cur.slot.cam;
    const l = Math.hypot(this.cur.slot.camDir.x, this.cur.slot.camDir.y, this.cur.slot.camDir.z);
    if (l < 1e-6) return false;
    const ax = this.cur.slot.camDir.x / l;
    const ay = this.cur.slot.camDir.y / l;
    const az = this.cur.slot.camDir.z / l;
    // Only beyond the gun: the ray starts at the camera, behind him.
    const gun = (p.pos.x - o.x) * ax + (p.pos.y + 1.5 - o.y) * ay + (p.pos.z - o.z) * az + 0.5;
    let first: Character | null = null;
    let firstAlong = Infinity;
    for (const c of sim.characters) {
      if (c === p || c.removed || !c.alive || (c.state !== 'normal' && c.state !== 'swimming')) continue;
      if (Math.hypot(c.pos.x - p.pos.x, c.pos.z - p.pos.z) > AIM_THREAT_RANGE) continue;
      const dx = c.pos.x - o.x;
      const dy = c.pos.y + 1.2 - o.y;
      const dz = c.pos.z - o.z;
      const along = dx * ax + dy * ay + dz * az;
      if (along <= gun || along >= firstAlong) continue;
      if (Math.hypot(dx - ax * along, dy - ay * along, dz - az * along) > AIM_THREAT_MISS) continue;
      first = c;
      firstAlong = along;
    }
    if (!first?.isLaw) return false;
    return sim.world.lineOfSight(p.pos.x, p.pos.y + 1.5, p.pos.z, first.pos.x, first.pos.y + 1.2, first.pos.z);
  }

  /**
   * May the police take the player in right now (rather than only shoot)? Never one who is fighting,
   * which includes holding an officer at gunpoint (see aimThreat).
   * Up to 2 stars: one who is not getting away (or is unarmed) and not hiding; at 2 stars also not aiming
   * a gun at all (they fire at will then). From 3 stars: an unarmed player on foot, or one who has sat in
   * a stopped car for a while.
   */
  private arrestAllowed(level: number): boolean {
    const sim = this.sim;
    const p = this.p;
    const pv = p.vehicle;
    if (level === 0 || this.down || !p.alive || sim.missions.noBust || this.playerHostile()) return false;
    if (level <= 2) {
      const unarmed = !pv && p.inventory.current === 'fists';
      const aiming = level === 2 && !unarmed && p.state !== 'knocked' && p.aiming;
      const arrestable = pv ? pv.speed < 1.2 : p.speed < 2.2 || p.state === 'knocked';
      return !this.searching(level) && !aiming && (arrestable || unarmed);
    }
    return pv ? pv.speed < 1.2 && this.playerStopped > 2.5 : !this.playerArmed();
  }

  private playerSpeed(): number {
    const p = this.p;
    return p.vehicle ? p.vehicle.speed : p.speed;
  }

  /** Where the police believe the player is. */
  private knownPos(level: number): { x: number; z: number } {
    const w = this.w;
    return this.searching(level) ? { x: w.lastSeenX, z: w.lastSeenZ } : this.pp();
  }

  /**
   * The road point nearest where the police believe the player is (see knownPos) while he is out of their cars' reach
   * there, more than OFF_ROAD m from every lane (on the pier or the marina's decks, on the sand or in the shallows of the
   * beach): on foot at the level of the ground (not swimming, not up on a roof) or in a car that has stopped; while they
   * search, wherever he was last seen. Their crews come on from there on foot. Null otherwise.
   */
  private roadEnd(level: number): { x: number; z: number; gap: number } | null {
    const sim = this.sim;
    const p = this.p;
    const pv = p.vehicle;
    if (level === 0) return null;
    const onFoot = !pv && (p.state === 'normal' || p.state === 'knocked') && p.pos.y < sim.world.groundHeight(p.pos.x, p.pos.z) + 1;
    if (!this.searching(level) && !onFoot && !(pv && pv.speed < 1.5 && this.playerStill > 2.5)) return null;
    const kp = this.knownPos(level);
    let near = sim.roads.nearestLane(kp.x, kp.z);
    if (near.dist < OFF_ROAD) return null;
    // Robbing the bank: before its front, not in the street its alley comes out on (bank.ts).
    const { bank } = sim.world.places;
    if (bank?.contains(kp.x, kp.z)) near = { ...sim.roads.nearestLane(bank.outside.x, bank.outside.z), dist: near.dist };
    return { x: laneX(near.lane, near.s), z: laneZ(near.lane, near.s), gap: near.dist };
  }

  // ---------------------------------------------------------------------------
  // Units (cars)

  /** A police car on duty: crewed by live officers, and not driven by anyone else. */
  private isUnit(v: Vehicle): boolean {
    if (v.owner !== 'police' || v.removed || !v.drivable || (v.driver && !v.driver.isLaw)) return false;
    return v.occupants().some((c) => c.isLaw && c.alive) || this.sim.characters.some((c) => !c.removed && c.isLaw && c.alive && c.brain?.car === v);
  }

  /** A police unit on duty within `r` m of (x, z)? */
  private unitNear(p: { x: number; z: number }, r: number): boolean {
    for (const v of this.sim.vehicles) if (Math.hypot(v.pos.x - p.x, v.pos.z - p.z) < r && this.isUnit(v) && this.mine(v)) return true;
    return false;
  }

  /** Coordinated crews can cut off and rejoin the chase. One such crew per star suffices at low heat. */
  private unitLimit(level: number): number {
    return this.sim.streetCrime.pursuit && level <= 2 ? level : UNITS_BY_LEVEL[level]!;
  }

  /** The same admission rule as dispatch and patrol claiming. No room for a player with no stars, down or gone. */
  hasRoom(id: number): boolean {
    const slot = this.sim.players.find((s) => s.id === id);
    if (!slot || slot.parked) return false;
    const level = slot.down ? 0 : slot.wanted.level;
    let n = 0;
    for (const v of this.sim.vehicles) if (this.isUnit(v) && this.targetSlotOf(v) === id) n++;
    return n < this.unitLimit(level);
  }

  /** Takes a unit out of the chase: it drives up to (x, z) and stays there, its lights on. */
  standDown(v: Vehicle, x: number, z: number): void {
    this.stood.set(v, { x, z });
  }

  /** Whether they are closing player `id` in with their cars, or about to. */
  boxing(id: number): boolean {
    return this.pursuits.find((pu) => pu.slot.id === id)?.chase.boxing ?? false;
  }

  /** The units after the player, those that stood down aside. */
  chasers(): Vehicle[] {
    return this.sim.vehicles.filter((v) => !this.stood.has(v) && this.isUnit(v) && this.mine(v));
  }

  private chasingUnits(): number {
    let n = 0;
    for (const v of this.sim.vehicles) if (!this.stood.has(v) && this.isUnit(v) && this.mine(v)) n++;
    return n;
  }

  private dispatch(dt: number, level: number): void {
    if (level === 0 || !this.sim.ambient || this.sim.time < this.shutUntil) return;
    if (this.reinforce(level)) return;
    this.dispatchTimer -= dt;
    if (this.dispatchTimer > 0) return;
    this.dispatchTimer = 2.4;
    if (this.chasingUnits() < this.unitLimit(level)) this.spawnUnit(level >= 4 && this.sim.rng.chance(0.45) ? 'swat' : 'police', true);
  }

  /**
   * The share of the damage a police ram or bullet does to a player's car: below four stars a chase is to last minutes
   * for someone who drives well, and to end by being boxed in rather than by the car burning under him.
   */
  carDamage(v: Vehicle): number {
    const slot = this.sim.streetCrime.pursuit ? this.sim.slotOf(v.driver) : undefined;
    return slot && slot.wanted.level > 0 && slot.wanted.level < 4 ? LIGHT_DAMAGE * policeForce(slot.wanted.level) : 1;
  }

  /** Below four stars they fire at a car in short bursts with a breather between, each in his own time: a warning, not a hosing. */
  private burst(id: number, level: number): boolean {
    return level >= 4 || !this.sim.streetCrime.pursuit || (this.sim.time + id * 0.7) % 3.5 < 1.1;
  }

  /** The player is on wheels, getting away, and the police have him in sight: the cars after him work as Tactics has them. */
  private running(level: number): boolean {
    const pv = this.p.vehicle;
    return this.sim.streetCrime.pursuit && level > 0 && !!pv && pv.spec.class !== 'boat' && !this.passOnly && !this.searching(level) && !this.reach;
  }

  /**
   * While he runs, the next car joins where and when Tactics says rather than on the dispatcher's clock, in place of the
   * furthest one out of sight when his level's cars are all out. True when that is how it goes just now.
   */
  private reinforce(level: number): boolean {
    const pv = this.p.vehicle;
    if (!pv || pv.speed < 8 || !this.running(level)) return false;
    const sim = this.sim;
    const pp = this.pp();
    const chase = this.cur.chase;
    let near = 0;
    let n = 0;
    let far: Vehicle | null = null;
    // One that has lost touch with him is worth more coming out of a street ahead.
    let fd = 75;
    for (const v of sim.vehicles) {
      if (this.stood.has(v) || !this.isUnit(v) || !this.mine(v) || sim.roadblocks.isParked(v)) continue;
      n++;
      if (Tactics.near(v, pv)) near++;
      const d = this.multi ? sim.distToPlayer(v.pos.x, v.pos.z) : Math.hypot(v.pos.x - pp.x, v.pos.z - pp.z);
      if (d > fd && !sim.isVisible(v.pos.x, v.pos.y, v.pos.z)) {
        fd = d;
        far = v;
      }
    }
    if (this.sendAbreast(level)) return true;
    if (!this.tactics.wantsJoin(chase, near, level)) return true;
    const full = n >= this.unitLimit(level);
    if (full && !far) return true;
    const spot = this.tactics.joinAt(chase, this.cur.slot, level);
    if (!spot) return true;
    if (full && far) this.retire(far);
    const v = this.placeUnit(level >= 4 && sim.rng.chance(0.3) ? 'swat' : 'police', true, false, spot.lane, spot.s);
    v.vel.x = laneDX(spot.lane, spot.s) * spot.speed;
    v.vel.z = laneDZ(spot.lane, spot.s) * spot.speed;
    return true;
  }

  /** Two cars ahead of him side by side, to close him in with those on his tail (Tactics.abreast), in place of two out of touch with him. */
  private sendAbreast(level: number): boolean {
    const sim = this.sim;
    const { chase, slot } = this.cur;
    const spots = this.tactics.abreast(chase, slot, level);
    if (!spots) return false;
    const pp = this.pp();
    const off = (v: Vehicle) => (this.multi ? sim.distToPlayer(v.pos.x, v.pos.z) : Math.hypot(v.pos.x - pp.x, v.pos.z - pp.z));
    const units = this.chasers().filter((v) => !sim.roadblocks.isParked(v));
    const idle = units.filter((v) => off(v) > 75 && !sim.isVisible(v.pos.x, v.pos.y, v.pos.z)).sort((a, b) => off(b) - off(a) || a.id - b.id);
    const over = units.length + spots.length - this.unitLimit(level);
    if (over > idle.length) return false;
    for (let i = 0; i < over; i++) this.retire(idle[i]!);
    this.tactics.sent(chase, spots.map((spot) => {
      const v = this.placeUnit('police', true, false, spot.lane, spot.s);
      v.vel.x = laneDX(spot.lane, spot.s) * spot.speed;
      v.vel.z = laneDZ(spot.lane, spot.s) * spot.speed;
      return v;
    }));
    return true;
  }

  /** A unit out of everyone's sight goes, its crew on foot left to the cleanup. */
  private retire(v: Vehicle): void {
    for (const c of this.sim.characters) if (c.brain?.car === v && c.state !== 'inVehicle') c.brain.car = null;
    this.sim.removeVehicle(v);
  }

  private patrols(dt: number, level: number): void {
    if (level > 0 || !this.sim.ambient) return;
    this.patrolTimer -= dt;
    if (this.patrolTimer > 0) return;
    this.patrolTimer = 7;
    const pp = this.pp();
    let n = 0;
    for (const v of this.sim.vehicles) if (this.isUnit(v) && Math.hypot(v.pos.x - pp.x, v.pos.z - pp.z) < 300) n++;
    if (n < (this.sim.streetCrime.pursuit ? 1 : 2)) this.spawnUnit('police', false);
  }

  /**
   * Spawns a police car on a lane 95-215 m from the player (`forSlot`'s, else the current pursuit's: slot 0's outside
   * an update), preferably out of sight.
   * While the police are searching, pursuit units join the search around the last sighting,
   * heading its way from near it, or at least from its side of that ring.
   * From two stars a player driving off fast is cut off instead (see CUT_OFF_LEVEL): every second pursuit
   * unit comes at him from ahead, round the corner of a junction he is about to reach or down a road
   * towards him.
   */
  spawnUnit(kind: 'police' | 'swat', pursuit: boolean, forSlot?: PlayerSlot): Vehicle | null {
    if (forSlot && forSlot !== this.cur.slot) {
      this.syncPursuits();
      const was = this.cur;
      this.cur = this.pursuitOf(forSlot.id);
      try {
        return this.spawnUnit(kind, pursuit);
      } finally {
        this.cur = was;
      }
    }
    const sim = this.sim;
    const pp = this.pp();
    const w = this.w;
    const searching = pursuit && this.searching(w.level);
    // Until a unit catches up with him; after that, below SWARM_LEVEL only once he has been clear of them
    // for a while (CUT_OFF_GAP) and none is on his tail, at SWARM_LEVEL as soon as he gets away (SWARM_GAP).
    const since = sim.time - this.contactAt;
    const cutOff = w.level >= SWARM_LEVEL ? since >= SWARM_GAP : since >= CUT_OFF_GAP && !this.unitNear(pp, CUT_OFF_CLEAR);
    if (pursuit && !searching && w.level >= CUT_OFF_LEVEL && this.playerSpeed() > 10 && cutOff) {
      this.aheadTurn = !this.aheadTurn;
      const spot = this.aheadTurn ? (this.cornerAhead() ?? this.laneAhead()) : null;
      if (spot && (!this.passOnly || valleyWayIn(spot.lane))) return this.placeUnit(kind, true, false, spot.lane, spot.s);
    }
    const goal = searching ? { x: w.lastSeenX, z: w.lastSeenZ } : pp;
    // Anywhere the world reached before Les Collines County every lane of the grid, as ever; out past it those within reach
    // of him, and no unit (nor any draw) when none is.
    const lanes = pastCitySea(sim.world.layout, pp.x) ? sim.roads.lanes.filter((l) => laneDist(l, pp.x, pp.z) < 215 && (!this.passOnly || valleyWayIn(l))) : sim.world.layout.shape ? sim.roads.gridLanes.filter((l) => laneDist(l, pp.x, pp.z) < 215) : sim.roads.gridLanes;
    if (lanes.length === 0) return null;
    // On streets that bend, a lane that points at him where the car is put may lead away from him, and a car sent down it
    // is as good as none: there, what counts for a pursuit is how far it is to drive (see SENT_DRIVE).
    if (pursuit && !searching && sim.world.layout.shape && !pastCitySea(sim.world.layout, pp.x)) {
      const drives = drivesTo(sim.roads, pp.x, pp.z, SENT_DRIVE_MOST);
      const spot = this.byDrive(drives, pp);
      if (spot) return this.placeUnit(kind, true, false, spot.lane, spot.s);
    }
    // Search reinforcements preferably start a short drive from the search area; failing that, nearer to
    // it than the player is. Either way out of his sight and at least SEARCH_FLOOR from him, well beyond
    // the COP_SIGHT an officer sees, and while he is away from the area, on a lane heading for it and away
    // from him: their way there should not lead past where he hides. (Hiding in the area itself, he is
    // what they come to look for.)
    const reach = w.searchRadius() + 130;
    const seenDist = Math.hypot(pp.x - goal.x, pp.z - goal.z);
    const away = searching && w.outside;
    const floor = searching ? SEARCH_FLOOR : 95;
    const gap = (x: number, z: number, l: Lane) => laneDist(l, x, z);
    const near = searching ? lanes.filter((l) => gap(goal.x, goal.z, l) < reach && gap(pp.x, pp.z, l) < 215) : lanes;
    // The fallback lanes: those reaching into his floor-215 m ring that come nearer the sighting than he is.
    const ring = searching ? lanes.filter((l) => gap(pp.x, pp.z, l) < 215 && Math.max(Math.hypot(l.sx - pp.x, l.sz - pp.z), Math.hypot(l.ex - pp.x, l.ez - pp.z)) > floor && gap(goal.x, goal.z, l) < seenDist) : lanes;
    for (let tries = 0; tries < 30; tries++) {
      const first = tries < 20 && near.length > 0;
      const lane = sim.rng.pick(first ? near : ring.length > 0 ? ring : lanes);
      const s = sim.rng.range(5, Math.max(6, lane.length - 5));
      const x = laneX(lane, s);
      const z = laneZ(lane, s);
      const d = Math.hypot(x - pp.x, z - pp.z);
      if (d < floor || d > 215) continue;
      // Never into another player's lap either.
      if (this.multi && sim.distToPlayer(x, z) < Math.min(floor, 95)) continue;
      if (searching && Math.hypot(x - goal.x, z - goal.z) > (first ? reach : seenDist)) continue;
      if (pursuit && (goal.x - x) * laneDX(lane, s) + (goal.z - z) * laneDZ(lane, s) < 0 && (tries < 20 || searching)) continue;
      if (away && (x - pp.x) * laneDX(lane, s) + (z - pp.z) * laneDZ(lane, s) < 0) continue;
      // In his view: never for a search (the fog at 180 m by day does not hide a car down the street he looks
      // along), and for a pursuit unit only within 160 m while other spots may still turn up.
      if ((searching || (d < 160 && tries < 25)) && sim.roadVisible(x, z)) continue;
      if (!sim.traffic.isClear(x, z, 9)) continue;
      return this.placeUnit(kind, pursuit, searching, lane, s);
    }
    return null;
  }

  /** Where a car sent after him starts: out of his sight, 95 to 215 m from him, clear of traffic and a short drive away. */
  private byDrive(drives: Drives, pp: { x: number; z: number }): { lane: Lane; s: number } | null {
    const sim = this.sim;
    if (drives.lanes.length === 0) return null;
    for (let tries = 0; tries < 60; tries++) {
      const lane = sim.rng.pick(drives.lanes);
      const s = sim.rng.range(5, Math.max(6, lane.length - 5));
      const way = drives.from(lane, s);
      if (way > SENT_DRIVE_MOST || (tries < 40 && (way < SENT_DRIVE[0] || way > SENT_DRIVE[1]))) continue;
      const x = laneX(lane, s);
      const z = laneZ(lane, s);
      const d = Math.hypot(x - pp.x, z - pp.z);
      if (d < 95 || d > 215 || (this.multi && sim.distToPlayer(x, z) < 95)) continue;
      if (sim.roadVisible(x, z) || !sim.traffic.isClear(x, z, 9)) continue;
      return { lane, s };
    }
    return null;
  }

  /** A police car on patrol from `s` m along `lane` (a mission's: missions/onTheWay.ts). */
  patrol(lane: Lane, s: number): Vehicle {
    return this.placeUnit('police', false, false, lane, s);
  }

  /** Puts a crewed police car on `lane` at `s`, on patrol, joining the search, or chasing the player. */
  private placeUnit(kind: 'police' | 'swat', pursuit: boolean, searching: boolean, lane: Lane, s: number): Vehicle {
    const sim = this.sim;
    const x = laneX(lane, s);
    const z = laneZ(lane, s);
    const v = sim.spawnVehicle(kind, x, z, laneHeading(lane, s));
    // In Les Collines County the cruisers are the sheriff's.
    if (kind === 'police' && rectContains(COUNTY_BOUNDS, x, z)) v.color = SHERIFF_COLOR;
    v.owner = 'police';
    const driver = sim.addDriver(v, kind === 'swat' ? 'swat' : 'cop', pursuit ? 'chase' : 'traffic');
    this.equip(driver, v);
    // (Whom he is after first: a driver put on his lane plans his first turns there and then, and would take any. On the
    // straight grid he still does: the runs recorded there are the tests' measure.)
    if (pursuit && !searching && sim.world.layout.shape) v.ai!.target = this.p;
    v.ai!.setLane(lane, s);
    if (pursuit) {
      if (searching) this.assignSearch(v.ai!);
      else v.ai!.target = this.p;
      v.siren = true;
    }
    const crew = kind === 'swat' ? 3 : pursuit ? 1 : 0;
    for (let i = 0; i < crew && i < v.passengers.length; i++) {
      const c = sim.spawnCharacter(kind === 'swat' ? 'swat' : 'cop', x, z);
      this.equip(c, v);
      sim.seat(c, v, i + 1);
    }
    const sp = lane.speedLimit * (pursuit ? 1 : 0.6);
    v.vel.x = laneDX(lane, s) * sp;
    v.vel.z = laneDZ(lane, s) * sp;
    this.assign(v, this.cur.slot.id);
    return v;
  }

  /**
   * A spot AHEAD_MIN-AHEAD_MAX m ahead of a fast player (along his velocity, within 45 degrees of it) on
   * a lane coming his way, out of sight and clear of traffic; null when none turns up.
   */
  private laneAhead(): { lane: Lane; s: number } | null {
    const sim = this.sim;
    const p = this.p;
    const pp = this.pp();
    const vx = p.vehicle ? p.vehicle.vel.x : p.vel.x;
    const vz = p.vehicle ? p.vehicle.vel.z : p.vel.z;
    const sp = Math.hypot(vx, vz);
    if (sp < 1e-6) return null;
    const ux = vx / sp;
    const uz = vz / sp;
    const mid = (AHEAD_MIN + AHEAD_MAX) / 2;
    const cx = pp.x + ux * mid;
    const cz = pp.z + uz * mid;
    // Off the city's land, Les Collines County's lanes too: on it the grid's alone.
    const pool = pp.x < sim.world.bounds.landMinX ? sim.roads.lanes : sim.roads.gridLanes;
    const lanes = pool.filter((l) => l.dx * ux + l.dz * uz < -0.5 && laneDist(l, cx, cz) < mid);
    for (let tries = 0; tries < 16 && lanes.length > 0; tries++) {
      const lane = sim.rng.pick(lanes);
      const s = sim.rng.range(5, Math.max(6, lane.length - 5));
      const x = laneX(lane, s);
      const z = laneZ(lane, s);
      const ahead = (x - pp.x) * ux + (z - pp.z) * uz;
      const side = Math.abs((x - pp.x) * uz - (z - pp.z) * ux);
      if (ahead < AHEAD_MIN || ahead > AHEAD_MAX || side > ahead) continue;
      if (sim.roadVisible(x, z) || !sim.traffic.isClear(x, z, 9)) continue;
      return { lane, s };
    }
    return null;
  }

  /**
   * A spot just round the corner at a junction AHEAD_MIN-AHEAD_MAX m ahead of a fast player, on a cross
   * street heading into the junction, out of his sight and clear of traffic. The road ahead is in plain
   * view of a driver, so this is where a unit can appear unseen: it pulls into the junction a second or
   * two later and comes at him down his road, or goes across it. Null when none turns up.
   */
  private cornerAhead(): { lane: Lane; s: number } | null {
    const sim = this.sim;
    const roads = sim.roads;
    const p = this.p;
    const pp = this.pp();
    const vx = p.vehicle ? p.vehicle.vel.x : p.vel.x;
    const vz = p.vehicle ? p.vehicle.vel.z : p.vel.z;
    const sp = Math.hypot(vx, vz);
    if (sp < 1e-6) return null;
    const on = roads.nearestLane(pp.x, pp.z, Math.atan2(vx, vz));
    let lane: Lane | null = on.lane;
    // Only along a road (not across a plaza or the beach).
    if (laneDX(lane, on.s) * vx + laneDZ(lane, on.s) * vz < 0.7 * sp) return null;
    const spans: Array<{ lane: Lane; s0: number; s1: number }> = [];
    for (let n = 0; n < 4 && lane; ) {
      const node = roads.nodes[lane.to]!;
      const ahead = (node.x - pp.x) * vx / sp + (node.z - pp.z) * vz / sp;
      if (ahead > AHEAD_MAX) break;
      // A county road's bend is no junction: no corner to wait round, and no count.
      const bend = roads.isBend(node);
      if (!bend) n++;
      if (ahead >= AHEAD_MIN && !bend) {
        for (const turn of [1, 3]) {
          const side = node.neighbors[(lane.dir + turn) % 4]!;
          if (side < 0) continue;
          for (const l of roads.lanesBetween(side, node.id)) {
            const s0 = Math.max(5, l.length - CORNER_FAR);
            const s1 = l.length - CORNER_NEAR;
            if (s1 > s0) spans.push({ lane: l, s0, s1 });
          }
        }
      }
      lane = lane.turns.find((t) => t.kind === 'straight')?.to ?? null;
    }
    for (let tries = 0; tries < 12 && spans.length > 0; tries++) {
      const span = sim.rng.pick(spans);
      const s = sim.rng.range(span.s0, span.s1);
      const x = laneX(span.lane, s);
      const z = laneZ(span.lane, s);
      if (sim.roadVisible(x, z) || !sim.traffic.isClear(x, z, 9)) continue;
      return { lane: span.lane, s };
    }
    return null;
  }

  /** Arms and briefs an officer on foot (a roadblock's), with the car he belongs to, if any, for player slot `slot`. */
  equipOfficer(c: Character, car: Vehicle | null, slot = 0): void {
    this.equip(c, car);
    if (slot !== 0) this.targets.set(c, slot);
  }

  private equip(c: Character, car: Vehicle | null): void {
    c.owner = 'police';
    c.inventory.infinite = true;
    c.inventory.give(c.role === 'swat' ? 'smg' : 'pistol', 999);
    c.inventory.current = c.role === 'swat' ? 'smg' : 'pistol';
    const b = makeBrain('chase');
    b.car = car;
    b.accuracy = c.role === 'swat' ? 0.62 : 0.45;
    b.brave = true;
    c.brain = b;
  }

  private updateUnits(dt: number, level: number): void {
    const sim = this.sim;
    const p = this.p;
    const pv = p.vehicle;
    const pp = this.pp();
    const w = this.w;
    const searching = this.searching(level);
    // Spotted again after a search: drop the search routes.
    const resumed = !searching && this.wasSearching;
    this.wasSearching = searching;
    const reach = this.reach;
    const kp = this.knownPos(level);
    const team: Vehicle[] = [];
    const running = this.running(level) && !!pv && pv.speed > 5;
    for (const v of sim.vehicles) {
      // No siren or light bar on any police car once the stars are gone: not on one whose crew is still walking
      // back to it (it drives off as a patrol), nor on one they left behind. (A cruiser the player took is his.)
      // The stars themselves, not `level`: busted or wasted, the player keeps them until he is back on his feet
      // (see Sim.updateDeath), and the cars around him keep flashing.
      if (v.owner === 'police' && !this.mine(v)) continue;
      if (w.level === 0 && v.owner === 'police') v.siren = false;
      if (v.owner !== 'police' || v.removed || !v.drivable || !v.driver || !v.driver.isLaw || !v.ai) continue;
      const ai = v.ai;
      // Keep still while a player climbs in to take the car.
      const boarding = this.multi ? sim.players.some((s) => s.character.state === 'entering' && s.character.enterTarget === v) : p.state === 'entering' && p.enterTarget === v;
      if (level === 0) {
        if (ai.policy === 'chase') {
          ai.setPolicy('traffic');
          ai.target = null;
          ai.dest = null;
          ai.resetPath();
        }
        ai.hold = boarding || this.holdForCrew(v, dt, level);
        continue;
      }
      if (ai.policy !== 'chase') ai.setPolicy('chase');
      v.siren = true;
      const stop = this.stood.get(v);
      if (stop) {
        ai.target = null;
        ai.dest = stop;
        ai.station = null;
        ai.hold = boarding || Math.hypot(v.pos.x - stop.x, v.pos.z - stop.z) < 6 + (v.speed * v.speed) / 16;
        continue;
      }
      // He is robbing the bank: before its front, for their crews to stand behind (bank.ts).
      const front = siegeCar(sim, v, this.cur.slot);
      if (front) {
        this.pullUp(v, front, boarding);
        continue;
      }
      if (this.pulledUp.delete(v) || resumed) {
        // Back to full pursuit speed (see assignSearch).
        ai.setPolicy('chase');
        ai.resetPath();
      }
      // Out of their cars' reach (see roadEnd), every unit no nearer him than the road gets makes for the road point
      // nearest him, pulls up there (on the handbrake, within its stopping distance) and sends its crew on foot; so does
      // one held up near it (in the traffic queued there).
      if (reach && Math.hypot(v.pos.x - kp.x, v.pos.z - kp.z) > reach.gap - 5) {
        ai.target = null;
        ai.dest = reach;
        const left = Math.hypot(v.pos.x - reach.x, v.pos.z - reach.z);
        if ((left < 25 && v.speed < 4.5) || (left < 60 && v.speed < 1)) this.deploy(v);
        else ai.hold = boarding || left < 8 + (v.speed * v.speed) / 16 || this.holdForCrew(v, dt, level);
        continue;
      }
      if (searching) {
        const r = w.searchRadius();
        const dest = ai.dest;
        const job = dest ? this.searchDests.get(dest) : undefined;
        const fromSeen = Math.hypot(v.pos.x - w.lastSeenX, v.pos.z - w.lastSeenZ);
        // A new spot once there, or once the area moved; also when the unit drives away from the
        // area or still is not there after a while, so it comes back instead of wandering off.
        if (!dest || !job || Math.hypot(dest.x - v.pos.x, dest.z - v.pos.z) < 18 || Math.hypot(dest.x - w.lastSeenX, dest.z - w.lastSeenZ) > r || fromSeen > Math.max(job.from, r) + 30 || sim.time - job.at > 20) {
          this.assignSearch(ai);
        }
        ai.hold = boarding || this.holdForCrew(v, dt, level);
        continue;
      }
      if (running && this.tactics.goAhead(this.cur.chase, v, pv)) continue;
      const d = Math.hypot(v.pos.x - pp.x, v.pos.z - pp.z);
      if (d < CONTACT) this.contactAt = sim.time;
      // Pull up behind a player car that is stopped (or being shoved without power) instead of
      // ramming it: heading for its position rather than for the player makes it an obstacle.
      const contact = !!pv && d < v.halfL + pv.halfL + 1.5;
      const yielding = !!pv && pv.controls.throttle < 0.1 && (pv.speed < 4 || contact);
      ai.target = yielding ? null : p;
      ai.dest = yielding && pv ? pv.pos : null;
      // Officers get out to arrest a player on foot, or one sitting in a stopped car.
      const playerStopped = !!pv && pv.speed < 1.5 && this.playerStill > 2.5;
      const close = d < 26 && v.speed < 4.5;
      // A unit stuck behind others near a player on foot, or near one whose car goes nowhere, sends its crew on foot.
      const stuckNear = d < this.stuckDeployDist() && v.stuckTime > STUCK_DEPLOY_TIME && (!pv || this.goingNowhere());
      if (((!pv || playerStopped) && close) || stuckNear) this.deploy(v, stuckNear && !!pv);
      // The hold's handbrake only to stop the last bit of a shove: at speed, braking for the car
      // ahead (no longer the target) keeps the unit steering.
      else {
        ai.hold = boarding || (yielding && contact && v.speed < 4) || this.holdForCrew(v, dt, level);
        if (level >= 2) this.fireFromCar(v, d, level);
        if (running && !ai.hold) team.push(v);
        else if (ai.station) {
          // He has stopped, or left his car: each for himself again, at full pursuit speed.
          ai.station = null;
          ai.setPolicy('chase');
        }
      }
    }
    if (team.length > 0) this.tactics.drive(this.cur.chase, team, pv!, level, dt);
  }

  /** Drives a unit up to `front.at`, in by its second lane, and sends its crew out there, or from where it is held up in that street. */
  private pullUp(v: Vehicle, front: { at: { x: number; z: number }; via: { x: number; z: number }; street: boolean }, boarding: boolean): void {
    const ai = v.ai!;
    let to = this.pulledUp.get(v);
    if (!to) this.pulledUp.set(v, (to = front.via));
    const left = Math.hypot(v.pos.x - front.at.x, v.pos.z - front.at.z);
    if (to !== front.at && (Math.hypot(v.pos.x - to.x, v.pos.z - to.z) < 7 || left < SWING_FROM)) this.pulledUp.set(v, (to = front.at));
    ai.target = null;
    ai.dest = to;
    if (left < 45) ai.maxSpeed = left < 18 ? 6 : 12;
    const there = left < 1.6 + (v.speed * v.speed) / 14;
    if (v.speed < 1 && (there || (front.street && left < 55 && v.stuckTime > STUCK_DEPLOY_TIME))) this.deploy(v);
    else ai.hold = boarding || there;
  }

  /**
   * The crew of a chasing unit (never the driver; SWAT only from 4 stars) shoots out of the windows at
   * a player in range and in sight. Not while the unit rams him (closes in on him fast from near: a
   * unit keeping pace on his tail fires away), nor at a player on foot beside it, nor while a partner
   * makes an arrest.
   */
  private fireFromCar(v: Vehicle, d: number, level: number): void {
    const sim = this.sim;
    const p = this.p;
    const pv = p.vehicle;
    if (d > CAR_FIRE_RANGE || this.down || !p.alive || this.holdFire || (v.kind === 'swat' && level < 4)) return;
    // Nor at one who has stopped and does not fight: he is to be taken in (see stage).
    if (pv && pv.speed < 1.5 && sim.streetCrime.pursuit && !this.playerHostile()) return;
    const pp = this.pp();
    const closing = ((v.vel.x - (pv ? pv.vel.x : p.vel.x)) * (pp.x - v.pos.x) + (v.vel.z - (pv ? pv.vel.z : p.vel.z)) * (pp.z - v.pos.z)) / Math.max(d, 1e-6);
    if ((d < 8 && closing > 4) || (!pv && d < 6)) return;
    // Below four stars a man at the wheel is shot at only from where he can see it coming: from beside him or in front,
    // in bursts, not from behind his back.
    if (pv && level < 4 && sim.streetCrime.pursuit) {
      const along = (v.pos.x - pp.x) * Math.sin(pv.heading) + (v.pos.z - pp.z) * Math.cos(pv.heading);
      if (along < -5 || !this.burst(v.id, level)) return;
    }
    for (const c of v.passengers) {
      if (!c || !c.alive || !c.isLaw) continue;
      // The line of fire from the window the shot leaves by (see CombatSystem.muzzle), which no wall
      // check covers: a shot from a car window must not pass through a wall or pillar beside the car.
      let sight = this.carSight.get(c);
      if (!sight || sim.time - sight.at >= CAR_SIGHT_INTERVAL) {
        const m = sim.combat.muzzle(c, true);
        sight = { at: sim.time, clear: sim.world.lineOfSight(m.x, m.y, m.z, pp.x, pp.y + 1, pp.z) };
        this.carSight.set(c, sight);
      }
      // Nor through anyone on foot in the way (an officer by the car, a bystander).
      if (sight.clear && !sim.combat.inLineOfFire(c, p, () => true) && !sim.combat.bystanderInFire(c, p)) sim.combat.npcFire(c, p, carAccuracy(level), true);
    }
  }

  /**
   * Sends a unit to a road point in the search area around the last sighting: of a few random
   * ones, the one most ahead of it that its route reaches without a U-turn (routes cannot make
   * one), at a speed that lets it look around rather than wreck itself.
   */
  private assignSearch(ai: DriverAI): void {
    const sim = this.sim;
    const roads = sim.roads;
    const w = this.w;
    const r = w.searchRadius();
    const v = ai.vehicle;
    const fx = Math.sin(v.heading);
    const fz = Math.cos(v.heading);
    const roadNear = (x: number, z: number) => {
      const { lane, s } = roads.nearestLane(x, z);
      return { x: laneX(lane, s), z: laneZ(lane, s) };
    };
    // The lane the route starts from (see DriverAI.resetPath).
    const lane = roads.nearestLane(v.pos.x, v.pos.z, v.heading).lane;
    // Failing all else, the road nearest to the sighting itself.
    let dest = roadNear(w.lastSeenX, w.lastSeenZ);
    let best = -Infinity;
    for (let tries = 0; tries < 6; tries++) {
      const a = sim.rng.range(0, Math.PI * 2);
      const k = sim.rng.range(0, r);
      const pt = roadNear(w.lastSeenX + Math.cos(a) * k, w.lastSeenZ + Math.sin(a) * k);
      const d = Math.hypot(pt.x - v.pos.x, pt.z - v.pos.z);
      if (Math.hypot(pt.x - w.lastSeenX, pt.z - w.lastSeenZ) > r || d < 25) continue;
      let score = ((pt.x - v.pos.x) * fx + (pt.z - v.pos.z) * fz) / d;
      const route = roads.findRoute(lane.to, roads.nearestNode(pt.x, pt.z).id);
      if (route && route.length > 1 && route[1] === lane.from) score -= 2;
      if (score > best) {
        best = score;
        dest = pt;
      }
    }
    // All of them behind: turn round in the street instead, slowly, heading for the road a little
    // way back (close enough for the driver to go straight at it) if that is still in the area.
    let turn = false;
    if (best < -1 && best > -Infinity) {
      for (const back of [30, 45]) {
        const pt = roadNear(v.pos.x - fx * back, v.pos.z - fz * back);
        if (Math.hypot(pt.x - w.lastSeenX, pt.z - w.lastSeenZ) <= r && Math.hypot(pt.x - v.pos.x, pt.z - v.pos.z) >= 25) {
          dest = pt;
          turn = true;
          break;
        }
      }
    }
    this.searchDests.set(dest, { at: sim.time, from: Math.hypot(v.pos.x - w.lastSeenX, v.pos.z - w.lastSeenZ) });
    ai.target = null;
    ai.dest = dest;
    ai.speedMul = 1.2;
    ai.maxSpeed = turn ? 8 : 20;
    ai.resetPath();
  }

  /** True while an officer of this car is still walking back to it (and it has a seat for him). */
  private crewOnFoot(v: Vehicle, level: number): boolean {
    if (!v.passengers.includes(null)) return false;
    for (const c of this.sim.characters) {
      const b = c.brain;
      if (c.removed || !c.isLaw || !c.alive || c.state === 'inVehicle' || !b || b.car !== v) continue;
      if (level > 0 && b.mode !== 'return') continue;
      if (Math.hypot(c.pos.x - v.pos.x, c.pos.z - v.pos.z) < 45) return true;
    }
    return false;
  }

  /** Keeps a unit waiting while its crew walks back to it, but not for ever. */
  private holdForCrew(v: Vehicle, dt: number, level: number): boolean {
    if (!this.crewOnFoot(v, level)) {
      this.crewWait.delete(v);
      return false;
    }
    const t = (this.crewWait.get(v) ?? 0) + dt;
    if (t < (level > 0 ? 8 : 30)) {
      this.crewWait.set(v, t);
      return true;
    }
    // Leave the stragglers behind: without a car, cleanup removes them once out of view.
    for (const c of this.sim.characters) if (c.brain?.car === v && c.state !== 'inVehicle') c.brain.car = null;
    this.crewWait.delete(v);
    return false;
  }

  /**
   * Crew leaves the car to pursue on foot. With `sendOut` (a unit stuck round a player whose car goes nowhere), the
   * officers from its other seats keep on at him on foot from further off than usual (see sentOut); the driver goes
   * back to the car under the usual rule.
   */
  private deploy(v: Vehicle, sendOut = false): void {
    const sim = this.sim;
    const sx = Math.cos(v.heading);
    const sz = -Math.sin(v.heading);
    let side = 1;
    for (const c of v.occupants()) {
      if (sendOut && c !== v.driver) this.sentOut.add(c);
      sim.unseat(c);
      const spot = sim.world.findFreeSpot(v.pos.x + sx * side * (v.halfW + 0.8), v.pos.z + sz * side * (v.halfW + 0.8), 0.4, 6) ?? { x: v.pos.x + sx * side * 2, z: v.pos.z + sz * side * 2 };
      c.pos.x = spot.x;
      c.pos.z = spot.z;
      c.pos.y = sim.world.groundHeight(spot.x, spot.z);
      c.state = 'normal';
      c.heading = v.heading;
      if (c.brain) {
        c.brain.mode = 'chase';
        c.brain.car = v;
      }
      side = -side;
    }
    v.controls.handbrake = true;
  }

  onCopAttacked(c: Character, attacker: Character | null): void {
    if (!c.brain) return;
    if (attacker && attacker.isPlayer) {
      c.brain.mode = 'chase';
      c.brain.target = attacker;
    }
  }

  onCopBailed(c: Character): void {
    if (c.brain) {
      c.brain.mode = 'chase';
      c.brain.car = null;
    }
  }

  // ---------------------------------------------------------------------------
  // Officers on foot

  private updateFootCops(dt: number, level: number): void {
    const sim = this.sim;
    const p = this.p;
    const pv = p.vehicle;
    const pp = this.pp();
    const searching = this.searching(level);
    // At 2+ stars officers shoot on sight, and at any level right after an attack on one of them,
    // except the arrester (see pickArrester), while the others hold fire as he makes the arrest.
    // Not while the player fights or holds them off with a gun: they all fire back, and from 3
    // stars nobody walks up to an armed or fighting player.
    const arrester = this.arrester;
    const holdFire = this.holdFire;
    const fireAtWill = level >= 2 || sim.time - this.w.lastCopAssaultAt < HOSTILE_WINDOW;
    const standOff = level >= 3 && (this.playerArmed() || this.playerHostile());
    // Officers walk up to the driver's door: the arrest radius around a long vehicle's centre does not reach its ends.
    const ax = pv ? pv.pos.x + Math.cos(pv.heading) * (pv.halfW + 0.6) : pp.x;
    const az = pv ? pv.pos.z - Math.sin(pv.heading) * (pv.halfW + 0.6) : pp.z;
    // He sits in a stopped car, or waits on foot, and does not fight: he is taken in, not shot at.
    const calm = sim.streetCrime.pursuit && level > 0 && !searching && !this.down && !this.playerHostile() && (pv ? pv.speed < 3 : holdFire);
    const party = calm ? this.pickParty(pp) : (this.cur.party = []);
    for (const c of sim.characters) {
      if (c.removed || !c.isLaw || !c.alive || !c.brain || !this.mine(c)) continue;
      const b = c.brain;
      // A cruiser someone else took (the player stole it) is no longer this officer's car.
      if (b.car && (b.car.owner !== 'police' || (b.car.driver && !b.car.driver.isLaw))) b.car = null;
      if (c.state !== 'normal' && c.state !== 'swimming') {
        c.moveSpeed = 0;
        continue;
      }
      c.aiming = false;
      c.crouching = false;
      // Posted at a roadblock: wait by the cruisers, facing the way he comes, until he is near (roadblocks.ts).
      if (level > 0 && sim.roadblocks.isPosted(c)) {
        c.moveSpeed = 0;
        continue;
      }
      const car = b.car && !b.car.removed && b.car.drivable ? b.car : null;
      const carDist = car ? Math.hypot(car.pos.x - c.pos.x, car.pos.z - c.pos.z) : Infinity;
      if (level === 0) {
        // The player busted or wasted: the officers by him stand by, facing him, until the scene is cleared.
        const dp = Math.hypot(pp.x - c.pos.x, pp.z - c.pos.z);
        if (this.down && dp < STAND_BY) {
          c.moveSpeed = 0;
          c.heading = moveAngleTowards(c.heading, Math.atan2(pp.x - c.pos.x, pp.z - c.pos.z), 10 * dt);
          continue;
        }
        // Get back in (a partner at the wheel waits with the door open); otherwise walk off.
        if (car && carDist < 45 && (!car.driver || (car.speed < 1 && car.passengers.includes(null)))) this.walkToCar(c, car, dt, level);
        else this.walkOff(c, b, dt);
        continue;
      }
      this.walkingOff.delete(c);
      const d = Math.hypot(pp.x - c.pos.x, pp.z - c.pos.z);
      // Run back to the car while the player drives off, as long as the car can still take this officer (not to one
      // that cannot drive up to where he stopped, see roadEnd).
      const ride = car && carDist < 60 && (!car.driver || (car.speed < 3 && car.passengers.includes(null))) ? car : null;
      // Officers sent out of a unit stuck near a player sitting in a stopped car (see updateUnits) keep on at him while he sits there.
      const sentOut = this.sentOut.has(c) && !!pv && this.goingNowhere();
      if (!sentOut) this.sentOut.delete(c);
      if (pv && d > (sentOut ? this.stuckDeployDist() : 34) && ride && carDist < 45 && !this.reach) b.mode = 'return';
      if (b.mode === 'return') {
        if (!ride || this.reach || (!searching && (d < 25 || (!!pv && pv.speed < 1.5 && d < 34)))) b.mode = 'chase';
        else {
          this.walkToCar(c, ride, dt, level);
          continue;
        }
      }
      if (searching) {
        if (sim.streetCrime.gunfights && !this.deckWayOn(c, this.w.lastSeenX, this.w.lastSeenZ)) {
          const w = this.w;
          // The first to lose him says so.
          if (w.lastSeen !== this.lostAt.get(w)) {
            this.lostAt.set(w, w.lastSeen);
            sim.events.emit('callOut', { speaker: c, line: 'lost' });
          }
          this.party.step(c, { x: w.lastSeenX, z: w.lastSeenZ, at: w.lastSeen, vx: w.lastVX, vz: w.lastVZ }, this.footCops(), dt, this.runs);
        } else this.searchOnFoot(c, b, dt);
        continue;
      }
      // He is robbing the bank: they stand round its front with their guns on the door, until he comes out or it goes on too long.
      const post = siegePost(sim, c, this.cur.slot);
      if (post) {
        const off = Math.hypot(post.x - c.pos.x, post.z - c.pos.z);
        if (off > (post.car ? 0.35 : 0.8)) this.runTo(c, post.x, post.z, off > 6 ? 6.2 : 2.6, dt);
        else {
          c.moveSpeed = 0;
          c.aiming = true;
          c.aimYaw = c.heading = moveAngleTowards(c.heading, Math.atan2(post.door.x - c.pos.x, post.door.z - c.pos.z), 9 * dt);
          c.aimPitch = 0;
          if (post.car) post.car.doorOpen = true;
          // At the bank's door he sees who is in there.
          if (post.tries && fireAtWill && d < 20 && !this.down && sim.world.lineOfSight(c.pos.x, c.pos.y + 1.6, c.pos.z, pp.x, pp.y + 1.2, pp.z)) {
            sim.combat.holdAim(c, p);
            c.heading = moveAngleTowards(c.heading, Math.atan2(pp.x - c.pos.x, pp.z - c.pos.z), 9 * dt);
            if (!sim.combat.inLineOfFire(c, p, () => true) && !sim.combat.bystanderInFire(c, p)) sim.combat.npcFire(c, p, b.accuracy);
          }
        }
        continue;
      }
      const canSee = d < 48 && sim.world.lineOfSight(c.pos.x, c.pos.y + 1.6, c.pos.z, pp.x, pp.y + 1.2 - (pv ? 0 : crouchDrop(p)), pp.z);
      if (calm && d < ARREST_RANGE) {
        this.stage(c, party.indexOf(c), dt);
        continue;
      }
      // He fights: so do they, from one piece of cover to the next and in turns (gunfight.ts). A car on the move they shoot
      // at from where they stand, and one on a pier they go after by its end, as below.
      if (sim.gunfight.on && fireAtWill && !holdFire && !calm && !this.down && c !== arrester && d < FIGHT_RANGE && (!pv || pv.speed < 2) && c.state === 'normal' && p.state !== 'swimming' && (canSee || !this.deckWayOn(c, pp.x, pp.z))) {
        sim.gunfight.drive(c, p, { ...(c.role === 'swat' ? SWAT_ORDERS : COP_ORDERS), accuracy: b.accuracy, shooters: AIMING_BY_LEVEL[level]!, press: level >= 3 || !canSee, run: this.runs }, dt);
        continue;
      }
      const shoot = fireAtWill && canSee && d < 32 && !this.down && c !== arrester && !(calm && pv);
      const yaw = Math.atan2(pp.x - c.pos.x, pp.z - c.pos.z);
      if (shoot) {
        c.moveSpeed = 0;
        sim.combat.holdAim(c, p);
        c.heading = moveAngleTowards(c.heading, yaw, 9 * dt);
        // Never through anyone else in the line of fire (a colleague, a bystander): a step aside for a clear line instead.
        const low = !holdFire && d <= 22 && sim.combat.keepLow(c, d);
        const inLine = holdFire ? null : sim.combat.inLineOfFire(c, p, () => true, low);
        const bystander = holdFire || inLine ? null : sim.combat.bystanderInFire(c, p);
        // (Low behind a car, he waits there until he is up again.)
        if (inLine && 'kind' in inLine) c.moveSpeed = 0;
        else if (inLine) this.stepAside(c, inLine, pp);
        else if (bystander) {
          if (d > BYSTANDER_WAIT) this.runTo(c, pp.x, pp.z, 3.2, dt);
          else this.stepAside(c, bystander, pp, bystander.beyond);
        } else {
          if (!holdFire && Math.abs(wrapAngle(yaw - c.heading)) < 0.3 && (!pv || this.burst(c.id, level))) sim.combat.npcFire(c, p, b.accuracy);
          // Close in a bit when far.
          if (d > 22) this.runTo(c, pp.x, pp.z, 3.2, dt);
        }
      } else if (standOff && c !== arrester && d < STANDOFF) {
        // Near an armed or fighting player but without a line of fire: hold here, facing him.
        c.moveSpeed = 0;
        c.heading = moveAngleTowards(c.heading, yaw, 10 * dt);
      } else {
        const da = Math.hypot(ax - c.pos.x, az - c.pos.z);
        const far = da > (pv ? 0.6 : 1.1);
        // Holding their fire, they do not swim after a swimmer: they wait for him at the water's edge (he may swim off).
        const shore = far && !fireAtWill && p.state === 'swimming' && sim.world.waterDepth(c.pos.x + (ax - c.pos.x) / da, c.pos.z + (az - c.pos.z) / da) > SWIM_DEPTH;
        // Onto the deck he stands on by its end (see deckWayOn).
        const via = far && !shore ? this.deckWayOn(c, ax, az) : null;
        if (via) this.runTo(c, via.x, via.z, 6.4, dt);
        else if (far && !shore) this.runTo(c, ax, az, da > 8 ? 6.4 : 4.2, dt);
        else {
          c.moveSpeed = 0;
          c.heading = moveAngleTowards(c.heading, yaw, 10 * dt);
        }
      }
    }
  }

  /** The two nearest to him who can get to him, officers before SWAT; those already on their way keep at it. */
  private pickParty(pp: { x: number; y: number; z: number }): Character[] {
    const was = this.cur.party;
    const near: Array<{ c: Character; d: number }> = [];
    for (const c of this.sim.characters) {
      if (c.removed || !c.isLaw || !c.alive || c.state !== 'normal' || !c.brain || c.brain.mode === 'return' || !this.mine(c)) continue;
      if (Math.abs(c.pos.y - pp.y) >= 1.2 || this.sim.roadblocks.isPosted(c)) continue;
      const d = Math.hypot(c.pos.x - pp.x, c.pos.z - pp.z);
      if (d < ARREST_RANGE) near.push({ c, d: d - (was.includes(c) ? 4 : 0) + (c.role === 'cop' ? 0 : 12) + (c.brain.stuckTimer > 1.5 ? 10 : 0) });
    }
    near.sort((a, b) => a.d - b.d || a.c.id - b.c.id);
    const two = near.slice(0, 2).map((n) => n.c);
    // The same two keep the doors they are making for; else each takes the one on his side.
    if (two.length === was.length && two.every((c) => was.includes(c))) return was;
    const h = this.p.vehicle?.heading ?? this.p.heading;
    const left = (c: Character) => (c.pos.x - pp.x) * Math.cos(h) - (c.pos.z - pp.z) * Math.sin(h);
    return (this.cur.party = two.sort((a, b) => left(b) - left(a)));
  }

  /** `c`'s part in the arrest: to a door of his car (`rank` 0 the driver's, 1 the other; on foot, either side), or his post. */
  private stage(c: Character, rank: number, dt: number): void {
    const p = this.p;
    const pv = p.vehicle;
    const pp = this.pp();
    const yaw = Math.atan2(pp.x - c.pos.x, pp.z - c.pos.z);
    let x: number;
    let z: number;
    let near = 0.5;
    if (rank >= 0) {
      const side = rank === 0 ? 1 : -1;
      const out = pv ? pv.halfW + 0.6 : 1;
      const h = pv ? pv.heading : p.heading;
      x = pp.x + Math.cos(h) * out * side;
      z = pp.z - Math.sin(h) * out * side;
      if (pv) {
        // Round the end of the car, not through it, to the far door.
        const along = (c.pos.x - pp.x) * Math.sin(h) + (c.pos.z - pp.z) * Math.cos(h);
        const across = ((c.pos.x - pp.x) * Math.cos(h) - (c.pos.z - pp.z) * Math.sin(h)) * side;
        if (across < pv.halfW + 0.2 && Math.abs(along) < pv.halfL + 4) {
          const end = (along >= 0 ? 1 : -1) * (pv.halfL + 0.7);
          const over = Math.abs(along) > pv.halfL + 0.4 ? out : across;
          x = pp.x + Math.sin(h) * end + Math.cos(h) * over * side;
          z = pp.z + Math.cos(h) * end - Math.sin(h) * over * side;
          near = 0.3;
        }
      }
    } else {
      const post = this.postOf(c, pp);
      if (!post) {
        c.moveSpeed = 0;
        c.heading = moveAngleTowards(c.heading, yaw, 10 * dt);
        this.sim.combat.holdAim(c, p);
        return;
      }
      x = post.x;
      z = post.z;
      if (post.door && Math.hypot(x - c.pos.x, z - c.pos.z) < 1.2 && post.door.driver === null) post.door.doorOpen = true;
    }
    const d = Math.hypot(x - c.pos.x, z - c.pos.z);
    const up = Math.hypot(pp.x - c.pos.x, pp.z - c.pos.z) < GUNS_UP;
    if (d > near) this.runTo(c, x, z, rank < 0 ? 5 : up ? 3.6 : 6.4, dt);
    else {
      c.moveSpeed = 0;
      c.heading = moveAngleTowards(c.heading, yaw, 10 * dt);
    }
    if (d <= near || (rank >= 0 && up)) this.sim.combat.holdAim(c, p);
  }

  /** Where `c` covers the arrest from: behind the open door of his car, or on the ring round him; null where he stands. */
  private postOf(c: Character, pp: { x: number; y: number; z: number }): { x: number; z: number; door: Vehicle | null } | null {
    const sim = this.sim;
    const was = this.posts.get(c);
    if (was && Math.hypot(was.px - pp.x, was.pz - pp.z) < 2) return was;
    const others: Array<{ x: number; z: number; bearing: number }> = [];
    for (const o of sim.characters) {
      const post = o === c || !o.isLaw || !o.alive || o.removed || this.cur.party.includes(o) ? undefined : this.posts.get(o);
      if (post && Math.hypot(post.px - pp.x, post.pz - pp.z) < 2) others.push(post);
    }
    const free = (x: number, z: number) => {
      if (!sim.world.isFree(x, z, 0.4) || Math.abs(sim.world.groundHeight(x, z) - pp.y) > 0.8) return false;
      if (others.some((o) => Math.hypot(o.x - x, o.z - z) < 1.6)) return false;
      for (const v of sim.vehicles) {
        if (v.removed || Math.hypot(v.pos.x - x, v.pos.z - z) > v.halfL + 1) continue;
        vehicleObb(v, postObb);
        if (circleVsObb(x, z, 0.42, postObb, postContact)) return false;
      }
      return true;
    };
    const take = (x: number, z: number, door: Vehicle | null) => {
      const post = { x, z, px: pp.x, pz: pp.z, bearing: Math.atan2(x - pp.x, z - pp.z), door };
      this.posts.set(c, post);
      return post;
    };
    const car = c.brain!.car;
    if (car && !car.removed && car.speed < 1) {
      const dc = Math.hypot(car.pos.x - pp.x, car.pos.z - pp.z);
      if (dc > DOOR_FROM && dc < DOOR_TO) {
        const lx = Math.cos(car.heading) * (car.halfW + 0.6);
        const lz = -Math.sin(car.heading) * (car.halfW + 0.6);
        const left = (c.pos.x - car.pos.x) * lx + (c.pos.z - car.pos.z) * lz >= 0 ? 1 : -1;
        for (const s of [left, -left]) if (free(car.pos.x + lx * s, car.pos.z + lz * s)) return take(car.pos.x + lx * s, car.pos.z + lz * s, s > 0 ? car : null);
      }
    }
    const from = Math.atan2(c.pos.x - pp.x, c.pos.z - pp.z);
    const r = Math.min(RING[1], Math.max(RING[0], Math.hypot(c.pos.x - pp.x, c.pos.z - pp.z)));
    for (let k = 0; k < 16; k++) {
      const a = from + Math.ceil(k / 2) * (k % 2 ? 1 : -1) * 0.21;
      if (others.some((o) => Math.abs(wrapAngle(o.bearing - a)) < RING_ARC)) continue;
      const x = pp.x + Math.sin(a) * r;
      const z = pp.z + Math.cos(a) * r;
      if (free(x, z) && sim.world.lineOfSight(x, pp.y + 1.5, z, pp.x, pp.y + 1.2, pp.z)) return take(x, z, null);
    }
    return null;
  }

  /**
   * The nearest officer on foot (never SWAT) walks up to arrest a player the police may take in (see
   * arrestAllowed). Everyone else, in the street, in a car or in the air, holds fire while a player who is not
   * getting away (standing still, or sitting in a stopped car) waits for the arrest without a fight: while a
   * bust is under way, while that officer walks up to him (for ARREST_PATIENCE seconds at most: he may be
   * stuck), and until one is near (SURRENDER_PATIENCE seconds at most, all told, of the police on the scene
   * waiting for him: none may be able to get to him). SWAT and the helicopter, who never make the arrest, used
   * to shoot such a player dead before an officer who could came (in 27% of runs at 4 stars).
   */
  private pickArrester(dt: number, level: number): void {
    const p = this.p;
    const pv = p.vehicle;
    const pp = this.pp();
    const arrestable = pv ? pv.speed < 1.2 : p.speed < 2.2 || p.state === 'knocked';
    const allowed = !this.searching(level) && this.arrestAllowed(level);
    const a = allowed ? this.nearestOfficer(pp.x, pp.z, ARREST_RANGE, pp.y) : null;
    const walking = !!a && arrestable && this.bustTimer === 0;
    this.arrestWalk = walking && a === this.arrester ? this.arrestWalk + dt : 0;
    this.arrester = a;
    const waiting = allowed && arrestable;
    // The patience before one who can cuff him comes runs only while the police are on the scene waiting for him
    // (units still on their way do not use it up), and lasts until they lose him: stepping off and back, or a
    // helicopter losing sight of him behind a tower now and then, does not renew it.
    if (level === 0 || this.searching(level)) this.surrenderTime = 0;
    else if (waiting && !a && this.onScene(pp)) this.surrenderTime += dt;
    this.holdFire = this.bustTimer > 0 || (a ? arrestable && this.arrestWalk < ARREST_PATIENCE : waiting && this.surrenderTime < SURRENDER_PATIENCE);
  }

  /**
   * The officer on foot (not SWAT) nearest to (x, z) within `range`, other than those heading back to
   * their car; with `y`, only one on that level (who can get to the player to cuff him).
   */
  private nearestOfficer(x: number, z: number, range: number, y?: number): Character | null {
    let best: Character | null = null;
    let bd = range;
    for (const c of this.sim.characters) {
      if (c.removed || c.role !== 'cop' || !c.alive || c.state !== 'normal' || !c.brain || c.brain.mode === 'return' || !this.mine(c)) continue;
      if (y !== undefined && Math.abs(c.pos.y - y) >= 1.2) continue;
      const d = Math.hypot(c.pos.x - x, c.pos.z - z);
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    return best;
  }

  /**
   * Police on the scene at (x, z), the player's position: an officer on foot (SWAT too) within ARREST_RANGE along
   * the ground, on any level, or a helicopter whose crew sees him.
   */
  private onScene(p: { x: number; z: number }): boolean {
    const sim = this.sim;
    for (const c of sim.characters) {
      if (!c.removed && c.isLaw && c.alive && (c.state === 'normal' || c.state === 'swimming') && Math.hypot(c.pos.x - p.x, c.pos.z - p.z) < ARREST_RANGE && this.mine(c)) return true;
    }
    return sim.helis.some((h) => this.mine(h) && this.w.heliSees(h, p.x, p.z, sim.streetCrime.gunfights ? this.p.pos.y : undefined));
  }

  /** An officer who lost the player runs to where he was last seen, then checks the sidewalks around it. */
  private searchOnFoot(c: Character, b: PedBrain, dt: number): void {
    const sim = this.sim;
    const w = this.w;
    b.modeTimer -= dt;
    if (Math.hypot(b.searchX - w.lastSeenX, b.searchZ - w.lastSeenZ) > 40) {
      b.searchX = w.lastSeenX;
      b.searchZ = w.lastSeenZ;
      b.modeTimer = 25;
    } else if (b.modeTimer <= 0 || Math.hypot(b.searchX - c.pos.x, b.searchZ - c.pos.z) < 2) {
      const pt = sim.world.walk.randomPointNear(sim.rng, w.lastSeenX, w.lastSeenZ, 5, 35);
      b.searchX = pt ? pt.x : w.lastSeenX;
      b.searchZ = pt ? pt.z : w.lastSeenZ;
      b.modeTimer = 12;
    }
    const d = Math.hypot(b.searchX - c.pos.x, b.searchZ - c.pos.z);
    const via = this.deckWayOn(c, b.searchX, b.searchZ);
    this.runTo(c, via ? via.x : b.searchX, via ? via.z : b.searchZ, via || d > 12 ? 6 : 3, dt);
  }

  /** This pursuit's officers on foot. */
  private footCops(): Character[] {
    return this.sim.characters.filter((o) => !o.removed && o.isLaw && o.alive && !o.vehicle && o.state === 'normal' && this.mine(o));
  }

  private readonly runs = (c: Character, x: number, z: number, speed: number, dt: number): void => this.runTo(c, x, z, speed, dt);

  private runTo(c: Character, x: number, z: number, speed: number, dt: number): void {
    // Into and out of a shop's room by its door (world/shops.ts), and to the bank while it is robbed not through the alley.
    const via = roundBlock(this.sim, c, x, z) ?? this.sim.world.places.way(c.pos.x, c.pos.z, x, z);
    const dx = (via ? via.x : x) - c.pos.x;
    const dz = (via ? via.z : z) - c.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    c.moveX = dx / d;
    c.moveZ = dz / d;
    c.moveSpeed = speed;
    c.heading = moveAngleTowards(c.heading, Math.atan2(dx, dz), 9 * dt);
    const b = c.brain!;
    const moved = Math.hypot(c.pos.x - b.lastX, c.pos.z - b.lastZ);
    b.lastX = c.pos.x;
    b.lastZ = c.pos.z;
    if (moved < speed * dt * 0.2) b.stuckTimer += dt;
    else b.stuckTimer = Math.max(0, b.stuckTimer - dt);
    if (b.stuckTimer > 0.7) {
      // Side-step around whatever blocks the way.
      const side = (c.id % 2 === 0 ? 1 : -1) * (b.stuckTimer > 2 ? -1 : 1);
      c.moveX = (dz / d) * side;
      c.moveZ = (-dx / d) * side;
      if (b.stuckTimer > 3.2) b.stuckTimer = 0;
    }
  }

  /**
   * An officer whose line of fire at the player (at `pp`) runs past `by` steps across it, away from `by`, onto open ground
   * on his own level (not off a deck or a quay, into the sea or into a wall), else the other way; where both are shut he
   * stands his ground (holding his fire).
   */
  private stepAside(c: Character, by: { pos: { x: number; z: number } }, pp: { x: number; z: number }, beyondTarget = false): void {
    const world = this.sim.world;
    const d = Math.hypot(pp.x - c.pos.x, pp.z - c.pos.z) || 1;
    let sx = -(pp.z - c.pos.z) / d;
    let sz = (pp.x - c.pos.x) / d;
    // Behind the target the line to him swings the other way: the step towards the one in the way takes the line off him.
    if (((by.pos.x - c.pos.x) * sx + (by.pos.z - c.pos.z) * sz > 0) !== beyondTarget) {
      sx = -sx;
      sz = -sz;
    }
    const open = (k: number) => world.isFree(c.pos.x + sx * k, c.pos.z + sz * k, 0.4) && Math.abs(world.groundHeight(c.pos.x + sx * k, c.pos.z + sz * k) - c.pos.y) < 0.4;
    const side = open(1) ? 1 : open(-1) ? -1 : 0;
    c.moveX = sx * side;
    c.moveZ = sz * side;
    c.moveSpeed = side === 0 ? 0 : 2.5;
  }

  /**
   * An officer with no car to get back into once the stars are gone walks off along the sidewalks, away from the player
   * (cleanup removes him once out of view): to the nearest sidewalk node he reaches without passing the player, then on
   * from node to node, each time the way that leads furthest from the player, not back the way he came, and across a
   * road only where the sidewalk ends. runTo steers him round what stands in the way; one that keeps him from a node
   * for long makes him join the sidewalks afresh.
   */
  private walkOff(c: Character, b: PedBrain, dt: number): void {
    const sim = this.sim;
    const walk = sim.world.walk;
    const pp = this.pp();
    b.car = null;
    if (walk.nodes.length === 0) {
      // No sidewalks at all: straight away from the player.
      this.runTo(c, 2 * c.pos.x - pp.x, 2 * c.pos.z - pp.z, WALK_OFF_SPEED, dt);
      return;
    }
    // Never past the player: the way to a node keeps 2.5 m from him, and an officer nearer than that (an arrester at his
    // side) comes no nearer to him than he is.
    const clear = Math.min(2.5, Math.hypot(pp.x - c.pos.x, pp.z - c.pos.z) - 0.1);
    let w = this.walkingOff.get(c);
    // He stepped into the way to the node the officer walks to: another one.
    if (w && passesBy(pp, c, walk.nodes[w.node]!, clear)) w.until = -Infinity;
    if (!w || sim.time > w.until) {
      const stuck = w ? w.node : -1;
      let best = -1;
      let bd = Infinity;
      for (const n of walk.nodes) {
        const d = Math.hypot(n.x - c.pos.x, n.z - c.pos.z);
        if (d >= bd || n.id === stuck || passesBy(pp, c, n, clear)) continue;
        bd = d;
        best = n.id;
      }
      if (best < 0) {
        best = walk.nearestNode(c.pos.x, c.pos.z);
        bd = Math.hypot(walk.nodes[best]!.x - c.pos.x, walk.nodes[best]!.z - c.pos.z);
      }
      w = { node: best, prev: -1, until: sim.time + bd / WALK_OFF_SPEED + WALK_OFF_SLACK };
      this.walkingOff.set(c, w);
    } else {
      const at = walk.nodes[w.node]!;
      if (Math.hypot(at.x - c.pos.x, at.z - c.pos.z) < 1.2) {
        let next = -1;
        let score = -Infinity;
        // The way on that leads furthest from the player, of those that do not pass him if there are any.
        for (let pass = 0; pass < 2 && next < 0; pass++) {
          for (const e of at.edges) {
            if (e.to === w.prev) continue;
            const m = walk.nodes[e.to]!;
            if (pass === 0 && passesBy(pp, c, m, clear)) continue;
            const sc = Math.hypot(m.x - pp.x, m.z - pp.z) - (e.crosswalk ? 30 : 0) + sim.rng.range(0, 8);
            if (sc > score) {
              score = sc;
              next = e.to;
            }
          }
        }
        if (next < 0) next = w.prev >= 0 ? w.prev : at.id;
        const m = walk.nodes[next]!;
        w = { node: next, prev: at.id, until: sim.time + Math.hypot(m.x - c.pos.x, m.z - c.pos.z) / WALK_OFF_SPEED + WALK_OFF_SLACK };
        this.walkingOff.set(c, w);
      }
    }
    const n = walk.nodes[w.node]!;
    const via = this.deckWay(c, n.x, n.z);
    this.runTo(c, via ? via.x : n.x, via ? via.z : n.z, WALK_OFF_SPEED, dt);
  }

  /**
   * Where an officer on foot on his way to (tx, tz) heads for first while he stands on a deck (the pier, the marina's) from
   * which the straight way there runs off its side into the sea (the sidewalks are all on land): along the deck to its end on
   * land, or from a finger pier to the deck it joins, keeping to his side of it, or to the side away from the player where
   * the player stands in his way. Null off the decks, or where the straight way stays dry.
   */
  private deckWay(c: Character, tx: number, tz: number): { x: number; z: number } | null {
    const world = this.sim.world;
    if (c.state !== 'normal') return null;
    let deck: Deck | null = null;
    let exit: DeckExit | null = null;
    for (const d of world.layout.decks) {
      if (!standingOn(c, d)) continue;
      const e = deckExit(world, d);
      // Where a finger pier meets the main deck he stands on both: the one with the end on land.
      if (e && (!exit || (e.land && !exit.land))) {
        deck = d;
        exit = e;
      }
    }
    if (!deck || !exit || !wetWay(world, c.pos.x, c.pos.z, tx, tz)) {
      this.deckLines.delete(c);
      return null;
    }
    const { rect: r, frame: f } = deck;
    const pp = this.pp();
    const clear = Math.min(2.5, Math.hypot(pp.x - c.pos.x, pp.z - c.pos.z) - 0.1);
    // Along the deck (u) and across it (w), in its plan.
    const alongX = exit.nx !== 0;
    const at = (u: number, w: number) => (alongX ? toWorld(f, u, w) : toWorld(f, w, u));
    const [px, pz] = [localX(f, c.pos.x, c.pos.z), localZ(f, c.pos.x, c.pos.z)];
    const u0 = alongX ? px : pz;
    const w0 = alongX ? pz : px;
    const wMin = alongX ? r.minZ : r.minX;
    const wMax = alongX ? r.maxZ : r.maxX;
    // Just past the end: off the deck on land, or 1 m into the deck it joins.
    const end = (alongX ? exit.nx : exit.nz) < 0 ? (alongX ? r.minX : r.minZ) - 1 : (alongX ? r.maxX : r.maxZ) + 1;
    const ahead = (du: number) => (Math.abs(end - u0) > du ? u0 + Math.sign(end - u0) * du : end);
    // Nothing standing on the deck (a railing lamp, say) over the next DECK_LEAD m of the line across the deck at w.
    const clearLine = (w: number) => {
      const u = ahead(DECK_LEAD);
      for (let k = 1; k <= 4; k++) {
        const p = at(u0 + ((u - u0) * k) / 4, w);
        if (!world.isFree(p.x, p.z, 0.4)) return false;
      }
      return true;
    };
    // The line along the deck he keeps to: at first his own, 1 m in from its edges. One that runs past the player gives way
    // to one on the side of the deck away from him, and one that runs into something to the clear line nearest it (lines
    // a quarter metre apart, 0.5 m in from the edges).
    const kept = this.deckLines.get(c);
    let w = kept && kept.deck === deck ? kept.w : clamp(w0, wMin + 1, wMax - 1);
    if (passesBy(pp, c, at(end, w), clear)) w = (alongX ? localZ(f, pp.x, pp.z) : localX(f, pp.x, pp.z)) > (wMin + wMax) / 2 ? wMin + 1 : wMax - 1;
    if (!clearLine(w)) {
      let best = w;
      let bd = Infinity;
      for (let ww = wMin + 0.5; ww <= wMax - 0.5; ww += 0.25) {
        if (Math.abs(ww - w) < bd && clearLine(ww)) {
          best = ww;
          bd = Math.abs(ww - w);
        }
      }
      w = best;
    }
    this.deckLines.set(c, { deck, w });
    // Off his line, across to it first (along the face of whatever stood in his way), then along it.
    return at(ahead(clamp(DECK_LEAD - 2 * Math.abs(w - w0), 0.5, DECK_LEAD)), w);
  }

  /**
   * Where an officer on foot heads first on his way to (tx, tz) on a deck he is not on (the pier, the marina's): the end
   * by which one walks onto it, off its land end or from the deck it joins (that deck's own end first, from off it), as
   * he cannot climb its sides from the sand or the water. The first of those ends he has not reached yet; null when
   * (tx, tz) is on no deck, he is on its deck, or he has reached them all.
   */
  private deckWayOn(c: Character, tx: number, tz: number): { x: number; z: number } | null {
    const world = this.sim.world;
    const ends: { x: number; z: number }[] = [];
    let x = tx;
    let z = tz;
    for (let i = 0; i < 3; i++) {
      const d = world.layout.decks.find((o) => inPlanRect(o.frame, o.rect, x, z));
      if (!d || standingOn(c, d)) break;
      if (d.name === FALLS_BRIDGE) {
        // Both portals reach dry land. Enter at the one on this side of the gorge.
        const left = localX(d.frame, c.pos.x, c.pos.z) < d.rect.maxX / 2;
        ends.push(toWorld(d.frame, left ? -1 : d.rect.maxX + 1, 0));
        break;
      }
      const e = deckExit(world, d);
      if (!e) break;
      const { rect: r, frame: f } = d;
      const [lx, lz] = [localX(f, x, z), localZ(f, x, z)];
      ({ x, z } = toWorld(
        f,
        e.nx !== 0 ? (e.nx < 0 ? r.minX - 1 : r.maxX + 1) : clamp(lx, r.minX + 1, r.maxX - 1),
        e.nz !== 0 ? (e.nz < 0 ? r.minZ - 1 : r.maxZ + 1) : clamp(lz, r.minZ + 1, r.maxZ - 1),
      ));
      ends.push({ x, z });
    }
    for (let i = ends.length - 1; i >= 0; i--) if (Math.hypot(ends[i]!.x - c.pos.x, ends[i]!.z - c.pos.z) > 1.5) return ends[i]!;
    return null;
  }

  private walkToCar(c: Character, car: Vehicle, dt: number, level: number): void {
    const sim = this.sim;
    const sx = Math.cos(car.heading);
    const sz = -Math.sin(car.heading);
    const tx = car.pos.x + sx * (car.halfW + 0.6);
    const tz = car.pos.z + sz * (car.halfW + 0.6);
    const d = Math.hypot(tx - c.pos.x, tz - c.pos.z);
    if (d < 1.6) {
      if (!car.driver) {
        sim.seat(c, car, 0);
        const ai = new DriverAI(sim, car, level > 0 ? 'chase' : 'traffic');
        car.ai = ai;
        // Back on patrol without the siren once the stars are gone; a unit back in the chase has it on, and so does
        // one whose crew gets in while the player is down with his stars still up (see updateUnits).
        car.siren = this.w.level > 0;
        if (level > 0) {
          if (this.searching(level)) this.assignSearch(ai);
          else ai.target = this.p;
        }
        // Wait for the rest of the crew before driving off.
        ai.hold = this.crewOnFoot(car, level);
      } else {
        // Ride along with a fellow officer only, never in a car someone else has taken.
        const free = car.driver.isLaw ? car.passengers.indexOf(null) : -1;
        if (free >= 0) sim.seat(c, car, free + 1);
        else c.brain!.car = null;
      }
      return;
    }
    const via = this.deckWay(c, tx, tz);
    this.runTo(c, via ? via.x : tx, via ? via.z : tz, level > 0 ? 6 : 1.6, dt);
  }

  // ---------------------------------------------------------------------------
  // Arrest

  private updateBust(dt: number, level: number): void {
    const sim = this.sim;
    const p = this.p;
    if (level === 0 || !this.arrestAllowed(level)) {
      this.bustTimer = 0;
      return;
    }
    const v = p.vehicle;
    let close = false;
    for (const c of sim.characters) {
      if (c.removed || !c.isLaw || !c.alive || c.state !== 'normal' || !this.mine(c)) continue;
      if (v) {
        if (v.speed >= 1.2 || Math.hypot(c.pos.x - v.pos.x, c.pos.z - v.pos.z) >= v.halfW + 1.9) continue;
      } else if (Math.hypot(c.pos.x - p.pos.x, c.pos.z - p.pos.z) >= 1.7 || (p.speed >= 2.2 && p.state !== 'knocked')) continue;
      // Within reach means on his level (not on a roof above him) and with nothing in between.
      if (Math.abs(c.pos.y - p.pos.y) >= 1.2) continue;
      if (!sim.world.lineOfSight(c.pos.x, c.pos.y + c.height * 0.75, c.pos.z, p.pos.x, p.pos.y + p.height * 0.75, p.pos.z)) continue;
      // Not through a shop's window.
      if (sim.world.places.apart(c.pos.x, c.pos.z, p.pos.x, p.pos.z)) continue;
      close = true;
      break;
    }
    if (close) this.bustTimer += dt;
    else this.bustTimer = Math.max(0, this.bustTimer - dt * 2);
    const need = (p.vehicle ? 2.2 : level === 1 ? 1.0 : 1.6) / (level <= 2 ? LOW_STARS_ARREST_RATE : 1);
    if (this.bustTimer > need) {
      this.bustTimer = 0;
      sim.bustPlayer(this.cur.slot);
    }
  }

  // ---------------------------------------------------------------------------
  // Helicopter

  private updateHelis(dt: number, level: number): void {
    const sim = this.sim;
    const pp = this.pp();
    // It circles, and lights up, where the police think the player is.
    const stays = this.heliOrder === 'up';
    const kp = stays ? pp : this.knownPos(level);
    const chase = this.cur.chase;
    if (stays) chase.heliOn = 0;
    const away = this.heliOrder === 'gone' || (!stays && sim.time < this.heliAwayUntil);
    if (level >= 3 && !away && sim.time >= this.heliCooldownUntil && sim.helis.filter((h) => !h.destroyed && this.mine(h)).length === 0 && sim.ambient) {
      const a = sim.rng.range(0, Math.PI * 2);
      const x = kp.x + Math.cos(a) * HELI_SPAWN_DIST;
      const z = kp.z + Math.sin(a) * HELI_SPAWN_DIST;
      const h = new Helicopter(sim.newId(), x, Math.max(sim.world.groundHeight(kp.x, kp.z) + 60, this.skyTop(x, z) + HELI_CLEARANCE), z);
      this.assign(h, this.cur.slot.id);
      sim.helis.push(h);
    }
    for (const h of sim.helis) {
      if (h.removed || !this.mine(h)) continue;
      h.rotor += dt * (h.crashing ? 18 : 32);
      if (!h.destroyed && h.health <= 0) {
        h.destroyed = true;
        h.crashing = true;
        this.heliCooldownUntil = sim.time + HELI_RESPAWN_DELAY;
        sim.events.emit('explosion', { x: h.pos.x, y: h.pos.y, z: h.pos.z, radius: 4 });
        this.w.crime('destroyPolice', h.pos.x, h.pos.z, h.shotBy);
        (sim.slotOf(h.shotBy) ?? sim.players[0]!).progress.stats.vehiclesDestroyed++;
      }
      if (h.crashing) {
        h.vel.y -= 11 * dt;
        h.heading = wrapAngle(h.heading + dt * 4);
        h.pos.x += h.vel.x * dt;
        h.pos.y += h.vel.y * dt;
        h.pos.z += h.vel.z * dt;
        // Over the sea it comes down on the water, not on the seabed far below: it blows up where it hits the
        // surface, with a splash, in sight of the player.
        const gy = sim.world.groundHeight(h.pos.x, h.pos.z);
        const wet = gy < WATER_Y;
        const floor = wet ? WATER_Y : gy;
        // Roofs (garages and the police station included) and structures stop it too (heliCrash.ts).
        const hit = heliCrashHit(sim.world, h.pos.x, h.pos.y, h.pos.z, -h.vel.y * dt);
        if (h.pos.y <= floor + (wet ? 0.3 : 1) || hit) {
          h.removed = true;
          if (hit) h.pos.y = hit.y;
          if (wet && !hit) sim.events.emit('splash', { x: h.pos.x, y: WATER_Y, z: h.pos.z, big: true });
          // On a garage roof the blast is kept small enough to spare the cars parked under it.
          sim.combat.explosion(h.pos.x, Math.max(floor, h.pos.y), h.pos.z, hit?.garageRoof ? HELI_ROOF_BLAST : 9, 450, null, null);
        }
        continue;
      }
      if (level < 3 || away) {
        // Leave the area. Sent back in, it dashes in again.
        this.heliArrived.delete(h);
        h.vel.y = damp1(h.vel.y, 6, dt);
        const ax = h.pos.x - pp.x;
        const az = h.pos.z - pp.z;
        const al = Math.hypot(ax, az) || 1;
        h.vel.x = damp1(h.vel.x, (ax / al) * 25, dt);
        h.vel.z = damp1(h.vel.z, (az / al) * 25, dt);
        this.keepClear(h, dt);
        h.pos.x += h.vel.x * dt;
        h.pos.y += h.vel.y * dt;
        h.pos.z += h.vel.z * dt;
        if (al > 420) h.removed = true;
        continue;
      }
      h.orbit += dt * 0.28;
      const base = Math.max(sim.world.groundHeight(kp.x, kp.z), 0) + 36;
      // Circle low enough to be shot at, but never through a building: when the orbit passes over
      // one, take another spot around the player (above a street) and climb only if none is open.
      let tx = kp.x;
      let tz = kp.z;
      let ty = Infinity;
      for (const [r, da] of HELI_SPOTS) {
        const x = kp.x + Math.cos(h.orbit + da) * r;
        const z = kp.z + Math.sin(h.orbit + da) * r;
        const y = Math.max(base, this.skyTop(x, z) + HELI_CLEARANCE);
        if (y < ty) {
          tx = x;
          tz = z;
          ty = y;
        }
        if (y <= base) break;
      }
      const post = stays ? this.heliPost : null;
      if (post) {
        [tx, tz] = [post.x, post.z];
        ty = Math.max(sim.world.groundHeight(tx, tz) + post.up, this.skyTop(tx, tz) + 4);
      }
      // Towards its spot, and along with the player while the police know where he is: it keeps pace with
      // anything up to its own speed instead of trailing it.
      const p = this.p;
      const searching = !stays && this.searching(level);
      const qv = searching || post ? null : p.vehicle ? p.vehicle.vel : p.vel;
      let dvx = (tx - h.pos.x) * 0.9 + (qv ? qv.x : 0);
      let dvz = (tz - h.pos.z) * 0.9 + (qv ? qv.z : 0);
      // Climb early for anything in the way there, and for anything on its course over the next 2 s.
      ty = Math.max(ty, this.pathTop(h.pos.x, h.pos.z, tx, tz) + HELI_CLEARANCE);
      const course = Math.hypot(dvx, dvz);
      if (course > 1) {
        const ahead = Math.max(40, Math.min(course, HELI_DASH_SPEED) * 2);
        ty = Math.max(ty, this.pathTop(h.pos.x, h.pos.z, h.pos.x + (dvx / course) * ahead, h.pos.z + (dvz / course) * ahead, ahead) + HELI_CLEARANCE);
      }
      // It climbs and sinks as fast as it needs to, apart from its speed over the ground.
      const dvy = clamp((ty - h.pos.y) * 0.9, -HELI_CLIMB, HELI_CLIMB);
      // Dashes in on its way out until it is on the scene (its crew made the player out, or, while the police
      // search, it got to its spot), even after a car faster than its cruise speed; after that only to catch up
      // with a quarry slower than that (one on foot, a car held up, a spot to search) once it lags behind its
      // spot. A faster car outruns it then.
      const lag = Math.hypot(tx - h.pos.x, tz - h.pos.z);
      // On the scene: once its crew makes him out; while the police search, once at its spot over the place. (Being
      // near him is not enough: at night, or high over the towers, the crew may still not see him.)
      if (!this.heliArrived.has(h) && (this.w.heliSees(h, pp.x, pp.z) || (searching && lag <= HELI_CATCH_UP))) this.heliArrived.add(h);
      // At three stars there is the one crew, and it has to go and refuel.
      if (sim.streetCrime.pursuit && level === 3 && this.heliArrived.has(h) && (chase.heliOn += dt) > HELI_SHIFT) {
        chase.heliOn = 0;
        this.cur.heliAwayUntil = sim.time + HELI_AWAY;
      }
      const quarry = searching ? 0 : this.playerSpeed();
      const dash = !this.heliArrived.has(h) || (quarry < HELI_SPEED && lag > HELI_CATCH_UP);
      const maxV = stays ? Math.max(HELI_DASH_SPEED, quarry + (lag > 120 ? 40 : 12)) : dash ? HELI_DASH_SPEED : HELI_SPEED;
      const dl = Math.hypot(dvx, dvz);
      if (dl > maxV) {
        dvx *= maxV / dl;
        dvz *= maxV / dl;
      }
      h.vel.x = damp1(h.vel.x, dvx, dt * 1.6);
      h.vel.y = damp1(h.vel.y, dvy, dt * 1.6);
      h.vel.z = damp1(h.vel.z, dvz, dt * 1.6);
      this.keepClear(h, dt);
      h.pos.x += h.vel.x * dt;
      h.pos.y += h.vel.y * dt;
      h.pos.z += h.vel.z * dt;
      h.heading = moveAngleTowards(h.heading, Math.atan2(kp.x - h.pos.x, kp.z - h.pos.z), dt * 1.5);
      // The beam swings after where the police think the player is, as far out as it reaches.
      const sx = damp1(h.spotlight.x, kp.x, dt * 3) - h.pos.x;
      const sz = damp1(h.spotlight.z, kp.z, dt * 3) - h.pos.z;
      const sl = Math.hypot(sx, sz);
      const k = sl > SPOT_REACH ? SPOT_REACH / sl : 1;
      h.spotlight.x = h.pos.x + sx * k;
      h.spotlight.z = h.pos.z + sz * k;
      if (level >= 4 && !this.down && !this.searching(level) && !this.holdFire) {
        h.fireCooldown -= dt;
        if (h.fireCooldown <= 0) {
          h.fireCooldown = 0.16;
          this.heliShot(h);
          if (sim.rng.chance(0.15)) h.fireCooldown = 2.6;
        }
      }
    }
  }

  /** Top of the highest static obstacle within a helicopter's rotor reach of (x, z). */
  private skyTop(x: number, z: number): number {
    let top = -Infinity;
    if (rectContains(CAVERN_BOX, x, z, HELI_PAD) && this.sim.world.layout.plan.name === 'lakefront') top = Math.max(top, cavernTop(x, z, HELI_PAD));
    if (rectContains(CROWN_BOX, x, z, HELI_PAD) && this.sim.world.layout.plan.name === 'lakefront') top = Math.max(top, crownTop(x, z, HELI_PAD));
    if (rectContains(PILOT_BOX, x, z, HELI_PAD) && this.sim.world.layout.plan.name === 'lakefront') top = pilotTop(x, z, HELI_PAD);
    if (rectContains(KESTREL_BOX, x, z, HELI_PAD) && this.sim.world.layout.plan.name === 'lakefront') top = kestrelTop(x, z, HELI_PAD);
    this.sim.world.grid.query(x - HELI_PAD, z - HELI_PAD, x + HELI_PAD, z + HELI_PAD, (c) => {
      if (c.y1 > top) top = c.y1;
    });
    return top;
  }

  /** Highest obstacle under the next `range` m of a straight flight from (x0, z0) towards (x1, z1). */
  private pathTop(x0: number, z0: number, x1: number, z1: number, range = 40): number {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const reach = Math.min(len, range);
    const n = Math.ceil(reach / 8);
    let top = this.skyTop(x0, z0);
    for (let i = 1; i <= n; i++) {
      const f = (reach * i) / n / len;
      top = Math.max(top, this.skyTop(x0 + (x1 - x0) * f, z0 + (z1 - z0) * f));
    }
    return top;
  }

  /** A helicopter about to fly into a building stops short and climbs over it instead. */
  private keepClear(h: Helicopter, dt: number): void {
    const floor = this.skyTop(h.pos.x + h.vel.x * dt, h.pos.z + h.vel.z * dt) + 2.5;
    if (h.pos.y < floor) {
      h.vel.x = 0;
      h.vel.z = 0;
      h.vel.y = Math.max(h.vel.y, 12);
    } else if (h.pos.y + h.vel.y * dt < floor) {
      h.vel.y = (floor - h.pos.y) / dt;
    }
  }

  private heliShot(h: Helicopter): void {
    const sim = this.sim;
    const pp = this.pp();
    // Only at someone the crew can make out (a car that outran it, or one in the dark, is not fired on).
    if (!this.w.heliSees(h, pp.x, pp.z)) return;
    const tx = pp.x;
    const ty = pp.y + 1;
    const tz = pp.z;
    let dx = tx - h.pos.x;
    let dy = ty - (h.pos.y - 1.5);
    let dz = tz - h.pos.z;
    const d = Math.hypot(dx, dy, dz) || 1;
    if (d > 90) return;
    dx /= d;
    dy /= d;
    dz /= d;
    const err = 0.06 + sim.rng.next() * 0.05;
    dx += (sim.rng.next() - 0.5) * err * 2;
    dy += (sim.rng.next() - 0.5) * err * 2;
    dz += (sim.rng.next() - 0.5) * err * 2;
    const l = Math.hypot(dx, dy, dz) || 1;
    dx /= l;
    dy /= l;
    dz /= l;
    const ox = h.pos.x + dx * 4;
    const oy = h.pos.y - 1.5 + dy * 4;
    const oz = h.pos.z + dz * 4;
    const r = sim.combat.castRay(ox, oy, oz, dx, dy, dz, 110, null);
    if (r.character) sim.combat.damageCharacter(r.character, 9, null, 'bullet', dx, dy, dz);
    else if (r.vehicle) sim.combat.damageVehicle(r.vehicle, 14, null, 'bullet');
    sim.events.emit('shot', { shooter: null, weapon: 'rifle', fx: ox, fy: oy, fz: oz, tx: ox + dx * r.t, ty: oy + dy * r.t, tz: oz + dz * r.t, hit: r.kind, nx: r.nx, ny: r.ny, nz: r.nz, pellet: 0 });
  }

  // ---------------------------------------------------------------------------

  private cleanup(dt: number, level: number): void {
    this.cleanupTimer -= dt;
    if (this.cleanupTimer > 0) return;
    this.cleanupTimer = 1;
    const sim = this.sim;
    const pp = this.pp();
    const w = this.w;
    const searching = this.searching(level);
    // With several players, nothing goes near any of them: `far` is the distance to the nearest, whoever it chases.
    const multi = this.multi;
    for (const v of sim.vehicles) {
      if (v.owner !== 'police' || v.removed || sim.slotOf(v.driver) || !this.mine(v)) continue;
      if (sim.roadblocks.isParked(v) && !v.destroyed) continue;
      // Units sweeping the area around the last sighting are still on duty.
      const d = Math.min(Math.hypot(v.pos.x - pp.x, v.pos.z - pp.z), searching ? Math.hypot(v.pos.x - w.lastSeenX, v.pos.z - w.lastSeenZ) : Infinity);
      const far = multi ? Math.min(d, sim.distToPlayer(v.pos.x, v.pos.z)) : d;
      const visible = sim.isVisible(v.pos.x, v.pos.y, v.pos.z);
      const lagging = this.lagging(v, d, visible, level, searching) && (!multi || far > RECYCLE_DIST);
      const hopeless = level > 0 && !visible && this.hopeless(v) && (!multi || far > HOPELESS_DIST);
      // Crews return to traffic as soon as the stars clear. Thin them back to a local patrol once out of sight.
      const quiet = level === 0 && this.calm > 25 && far > 110 && !visible && v.ai?.policy !== 'route';
      const offDuty = quiet && (v.ai?.policy !== 'traffic' ||
        (sim.streetCrime.pursuit && sim.ambient && !sim.missions.active && this.chasingUnits() > 1));
      if ((far > 290 && !visible) || lagging || hopeless || (v.destroyed && v.wreckTime > 40 && !visible) || offDuty) {
        // Remove the crew of an abandoned unit as well.
        this.retire(v);
      }
    }
    for (const c of sim.characters) {
      if (c.removed || !c.isLaw || c.state === 'inVehicle' || !this.mine(c)) continue;
      if (c.alive && sim.roadblocks.holds(c)) continue;
      const own = Math.hypot(c.pos.x - pp.x, c.pos.z - pp.z);
      const d = multi ? Math.min(own, sim.distToPlayer(c.pos.x, c.pos.z)) : own;
      const visible = sim.isVisible(c.pos.x, c.pos.y, c.pos.z);
      if (!c.alive) {
        if ((c.deadTime > 30 && !visible) || d > 200) sim.removeCharacter(c);
      } else if ((d > 220 && !visible) || (level === 0 && this.calm > 12 && !c.brain?.car && d > 50 && !visible)) {
        sim.removeCharacter(c);
      }
    }
  }

  /**
   * A pursuit unit trailing far behind the player (beyond RECYCLE_DIST, out of sight) that got no
   * RECYCLE_CLOSING m closer over the last RECYCLE_WINDOW seconds: freeing its slot lets dispatch send
   * one from near the player. Sampled on every cleanup tick.
   */
  private lagging(v: Vehicle, d: number, visible: boolean, level: number, searching: boolean): boolean {
    if (level === 0 || searching || v.destroyed || !v.ai || v.ai.policy !== 'chase' || !v.driver?.isLaw) {
      this.trail.delete(v);
      return false;
    }
    const now = this.sim.time;
    const s = this.trail.get(v);
    if (!s || now - s.t >= RECYCLE_WINDOW) this.trail.set(v, { t: now, d });
    if (!s || now - s.t < RECYCLE_WINDOW) return false;
    return d > RECYCLE_DIST && !visible && d > s.d - RECYCLE_CLOSING;
  }

  /**
   * A crewed pursuit unit wedged somewhere (no progress for HOPELESS_STUCK s) further than HOPELESS_DIST m from the
   * player: freeing its slot lets dispatch send a fresh one. Never the player's car, nor one he sits in.
   */
  private hopeless(v: Vehicle): boolean {
    const sim = this.sim;
    const p = this.p;
    if (v.destroyed || !v.ai || !v.driver?.isLaw || v === p.vehicle || v.occupants().includes(p) || v.stuckTime <= HOPELESS_STUCK) return false;
    if (this.multi && v.occupants().some((o) => sim.slotOf(o))) return false;
    const pp = this.pp();
    return Math.hypot(v.pos.x - pp.x, v.pos.z - pp.z) > HOPELESS_DIST;
  }

  /** Removes every police unit (used on respawn). */
  dismissAll(): void {
    const sim = this.sim;
    for (const v of sim.vehicles) if (v.owner === 'police' && !sim.slotOf(v.driver)) sim.removeVehicle(v);
    for (const c of sim.characters) if (c.isLaw) sim.removeCharacter(c);
    for (const h of sim.helis) h.removed = true;
    for (const pu of this.pursuits) pu.bustTimer = 0;
  }
}

/** Whether the straight way from where `c` stands to `n` passes within `clear` of `p` (the player). */
function passesBy(p: { x: number; z: number }, c: Character, n: { x: number; z: number }, clear: number): boolean {
  return pointSegDist(p.x, p.z, c.pos.x, c.pos.z, n.x, n.z) < clear;
}

/** The end of a deck by which one walks off it (see deckWay): the outward normal of that side of its rect, in its plan, and whether it runs onto land rather than onto another deck. */
interface DeckExit {
  nx: number;
  nz: number;
  land: boolean;
}

function standingOn(c: Character, d: Deck): boolean {
  const { x, y, z } = c.pos;
  const top = d.name === FALLS_BRIDGE ? bridgeLevel(localX(d.frame, x, z)) : d.y;
  return y >= top - 0.3 && inPlanRect(d.frame, d.rect, x, z);
}

const DECK_SIDES: ReadonlyArray<readonly [number, number]> = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

/** The side of deck `d` whose middle runs onto land (the pier's and the marina's west ends), else one that runs onto another deck (a finger pier's), else null. */
function deckExit(world: StaticWorld, d: Deck): DeckExit | null {
  const r = d.rect;
  let join: DeckExit | null = null;
  for (const [nx, nz] of DECK_SIDES) {
    const { x, z } = toWorld(
      d.frame,
      nx < 0 ? r.minX - 0.5 : nx > 0 ? r.maxX + 0.5 : (r.minX + r.maxX) / 2,
      nz < 0 ? r.minZ - 0.5 : nz > 0 ? r.maxZ + 0.5 : (r.minZ + r.maxZ) / 2,
    );
    if (world.baseGround(x, z) > WATER_Y) return { nx, nz, land: true };
    if (!join && world.layout.decks.some((o) => o !== d && inPlanRect(o.frame, o.rect, x, z))) join = { nx, nz, land: false };
  }
  return join;
}

/** Whether the straight way from (x0, z0) to (x1, z1) crosses water (sampled every 2 m). */
function wetWay(world: StaticWorld, x0: number, z0: number, x1: number, z1: number): boolean {
  const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 2);
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    if (world.waterDepth(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t) > 0) return true;
  }
  return false;
}

function damp1(cur: number, target: number, k: number): number {
  return cur + (target - cur) * clamp(k, 0, 1);
}
