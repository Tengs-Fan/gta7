// Pedestrian population (civilians and street gang members) and their AI.

import { circleVsObb, makeContact } from '../core/collision';
import { clamp, moveAngleTowards } from '../core/math';
import { SWIM_DEPTH, WATER_Y } from '../world/constants';
import { onPilotRock } from '../world/country/pilotRock';
import { inSecondCity } from '../world/country/westCity';
import { isRavenHead } from '../world/country/raven';
import { isKestrel } from '../world/country/kestrel';
import { hashInts } from '../world/layout';
import type { WalkEdge } from '../world/sidewalks';
import { makeBrain, type PedBrain } from './brains';
import { workwear } from './appearance';
import { atWork, edgeKey, lack, MOST, pull, shut, wantedRound, type Wanted } from './pavements';
import { MAX_STEP } from './characterPhysics';
import type { Character, Vehicle } from './entities';
import { gangAt, setGang } from './gangs';
import type { PlayerSlot } from './playerSlot';
import { crouchDrop } from './pose';
import type { Sim } from './sim';
import { clusterTarget, mpBudget, playerClusters } from './traffic';
import { isGun } from './specs';
import { StreetLife } from './streetLife';
import { GasGrits } from './gasGrits';
import { KestrelLife } from './kestrelLife';
import { ElmLife } from './elmLife';
import { SouthbankLife } from './southbankLife';
import { vehicleObb } from './vehiclePhysics';
import { laneDX, laneDZ } from '../world/roads';

const contact = makeContact();
const obb = { x: 0, z: 0, hw: 0, hl: 0, h: 0 };

/** A hash of a few integers as a fraction in [0, 1). */
function hash01(...xs: number[]): number {
  return (hashInts(...xs) >>> 0) / 4294967296;
}

/**
 * Should a cowering ped put his hands up: the player is aiming a gun at him, or he is a clerk held up (shops.ts; shopAct 2: one of his hands on its way down to the alarm, bank.ts). Otherwise he crouches with his hands over
 * his head (cowerCrouched). CrowdView draws him by this rule, and combat hits him by it.
 */
export function cowerHandsUp(c: Character, p: Character | null): boolean {
  if (c.surrendered || c.shopAct === 1 || c.shopAct === 2) return true;
  if (!p || p === c || !p.aiming || p.state !== 'normal' || !isGun(p.inventory.current)) return false;
  if (c.brain?.threat === p) return true;
  // Peds that freeze when a gun is pointed at them keep no threat: judge by the aim line instead.
  const dx = c.pos.x - p.pos.x;
  const dz = c.pos.z - p.pos.z;
  const d = Math.hypot(dx, dz);
  if (d > 20) return false;
  const off = Math.atan2(dx, dz) - p.aimYaw;
  return d < 1 || Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < 0.5;
}

/** A cowering ped crouched with his hands over his head: not held at gunpoint by `player` (see cowerHandsUp). */
export function cowerCrouched(c: Character, player: Character | null): boolean {
  return c.brain?.mode === 'cower' && c.state === 'normal' && !(c.staggerTimer > 0) && !cowerHandsUp(c, player);
}

/** Of ordinary people hit by a player, the share who hit back, and with those who crouch down where they are (PedSystem.struckBy). */
const FIGHTS_BACK = 0.25;
const COWERS = 0.45;
/** Those who hit back run once they are down to this share of their health. */
const HAD_ENOUGH = 0.45;
/** Someone just struck runs no faster than this (m/s) until he has got his wind back (Character.meleeComboTimer). */
const HURT_RUN = 4.6;

/** Dry ground to run on, at a ground height: not the sea, nor the wet sand at its edge (within 0.2 m of the water). */
function dryGround(y: number): boolean {
  return y >= WATER_Y + 0.2;
}

/**
 * Turns from the escape direction a fleeing ped tries in turn when the way ahead runs into the sea, the least first:
 * either side in steps of 22.5 degrees, then straight back. Fine enough to find the way along a 4 m finger pier, whatever
 * the angle he flees at.
 */
/** How far ahead (m) a fleeing ped makes sure of dry ground (see doFlee). */
const FLEE_PROBES: readonly number[] = [1.5, 3, 6];

const FLEE_TURNS: readonly number[] = (() => {
  const turns = [0];
  for (let k = 1; k < 8; k++) turns.push((k * Math.PI) / 8, (-k * Math.PI) / 8);
  turns.push(Math.PI);
  return turns;
})();

/**
 * A player driving faster than AHEAD_SPEED m/s outruns the crowd streamed round him (it walks at 1.5 m/s) and would
 * drive down empty pavements: the crowd streams ahead of him instead. New people appear within AHEAD_RING m of the
 * point AHEAD_LEAD s of travel ahead of him (AHEAD_REACH m at most), in his view no nearer than AHEAD_SEEN m (on foot:
 * NEAR_SEEN), and those he has left more than AHEAD_BEHIND m behind, out of view, make room for them. Single player
 * only: a room streams its crowd round each group of players.
 */
const AHEAD_SPEED = 6;
const AHEAD_LEAD = 3;
const AHEAD_REACH = 70;
const AHEAD_RING = 60;
const AHEAD_SEEN = 75;
const AHEAD_BEHIND = 60;
const NEAR_SEEN = 55;

/**
 * People get out of the way of a car a player is driving at them. Someone walking, waiting to cross or standing about
 * who is in the path of one going faster than DODGE_SPEED m/s (23 km/h: slower than that it is a car creeping round a
 * corner, whose driver can stop for him and for whom he need not run; when he ran from those too, a driver who
 * stopped for him and he for the driver did it six times over at one crossing) and within DODGE_MARGIN m of its
 * flanks notices it
 * DODGE_NOTICE m ahead of its bumper, up to DODGE_NOTICE_SPREAD m sooner by who he is, and dashes DODGE_TIME s at
 * DODGE_RUN m/s to the side he is on, never into the sea, and stands there DODGE_REST s and until the car has gone
 * DODGE_CLEAR m by or stopped (DODGE_REST_MAX s at most). The notice is a distance and not a time: at a crawl everyone steps clear,
 * at 70 km/h it is half a second's warning and some are clipped, and flat out nobody makes it. (They walked their
 * routes into the bonnet until round 8 put half as many again on the pavements, where every one of them hit is a call
 * to the police.) Not while a job or a mission's clock runs: those are tuned on the streets as they were.
 */
const DODGE_SPEED = 6.5;
const DODGE_NOTICE = 7;
const DODGE_NOTICE_SPREAD = 4;
const DODGE_MARGIN = 0.55;
/** A car turning faster than this (rad/s) is judged by the ring it sweeps, not by the line it is on (see PedSystem.dodge). */
const DODGE_TURN = 0.12;
/** Within this far (m) of a lane's centre line he is on the carriageway, and dashes across the lane for a kerb. */
const DODGE_LANE = 2;
const DODGE_RUN = 5.4;
const DODGE_TIME = 0.55;
const DODGE_REST = 2.5;
const DODGE_CLEAR = 6;
const DODGE_REST_MAX = 8;

/**
 * At a signalised crossing people wait at the kerb, WAIT_KERB m back from it (a second row WAIT_ROW m further), facing
 * across, and set off WAIT_REACT s or so after the walk signal comes on, not as one. Someone on the crossing who would
 * not be over at his walk before the crossed road's traffic gets its green goes at what pace gets him over a second and
 * a half before it, up to JOG m/s; and some, with time in hand after the walk signal has gone, cross late at that jog
 * rather than wait out the cycle (HURRIER of them, LATE_SPARE s or more before that green). Not while a clock runs.
 */
const WAIT_KERB = 0.55;
const WAIT_ROW = 0.6;
const WAIT_REACT = 0.7;
const JOG = 3.4;
const HURRIER = 0.22;
const LATE_SPARE = 3;
const SALT_CROSS = 0x5eed10;

/** People who are just out (walking, or stopped on their walk), whom the streaming may let go out of view. */
function justOut(c: Character): boolean {
  const m = c.brain?.mode;
  return (m === 'wander' || m === 'sit' || m === 'chat' || m === 'browse') && !c.brain!.angryCar;
}

/** As a clock starts, people over the count go from this far (m) out, out of view. */
const CLOCK_NEAR = 30;
/**
 * With the pavements' plan (pavements.ts): those over a stretch's number go out of sight from this far (m) off, at most
 * LET_GO at a time; new ones come from out of sight no nearer than COME_NEAR m, and are left be for BOUND s on their way.
 */
const LET_GO_FAR = 26;
/** Off the line of his pavement by more than this (m) a walker comes back to it, at most this far (m) on. */
const LINE_OFF = 0.7;
const LINE_STEPS = 1.6;
/** How far (m) from him the pavement he joins may lie. */
const JOIN = 12;
/** How long (s) someone stands who finds trouble both ways along his pavement. */
const BARRED = 3;
/** How far off (m) someone looks for a way round what stands between him and his pavement. */
const ROUND = [1.5, 3, 6, 12, 20] as const;
const LET_GO = 5;
const COME_NEAR = 18;
const BOUND = 45;
/** Whoever is this near (m) to where people are missing goes there. */
const REDIRECT = 70;
/** On foot the plan's middle lies this far (m) ahead of him, the way he looks. */
const AFOOT_LEAD = 25;
/** How much a street short of people draws those who come to its corner (against its people a metre, pull). */
const LACK_PULL = 5;
const SHORT = 0.12;
/** This share of those who come are out with somebody, and this share of these with two; they walk so far apart (m). */
const IN_COMPANY = 0.3;
const IN_THREES = 0.25;
const ABREAST = 0.78;
/** populate(): nobody starts nearer the arriving player than this (m), and those further than ARRIVE_FAR m from him are let go first. */
const ARRIVE_NEAR = 9;
const ARRIVE_FAR = 110;

export class PedSystem {
  /** True while populate() fills the pavements: a spawn then takes no account of the players' view. */
  private arriving = false;
  /** Whether a clock was running at the last refresh (TrafficSystem.onTheClock), to act on the moment one starts. */
  private onTheClock = false;
  /** The cars players are driving faster than DODGE_SPEED this step, with the unit direction they travel in (see dodge). */
  private readonly oncoming: Array<{ v: Vehicle; ux: number; uz: number }> = [];
  private timer = 0;
  private screamCooldown = 0;
  density = 1;
  /** Those on their way to where they are wanted, where that is, and until when they are left be. */
  private readonly bound = new Map<Character, { until: number; x: number; z: number }>();
  /** The walk edges in his view that are short of people, and of how many a metre (edgeKey). */
  private readonly short = new Map<number, number>();
  /** Turns through a group's players for its spawns (multiplayer). */
  private turn = 0;
  /** The benches, the people standing together and the shop windows. */
  readonly life: StreetLife;
  readonly kestrel?: KestrelLife;
  readonly gasGrits?: GasGrits;
  readonly elm?: ElmLife;
  private readonly southbank?: SouthbankLife;

  constructor(private readonly sim: Sim) {
    this.life = new StreetLife(sim);
    if (!sim.multiplayer && sim.world.layout.plan.name === 'lakefront') {
      this.kestrel = new KestrelLife(sim);
      this.southbank = new SouthbankLife(sim);
      this.gasGrits = new GasGrits(sim);
    }
    if (!sim.multiplayer && sim.world.eastElm.size) this.elm = new ElmLife(sim, this.life);
    // Once per trigger pull (a shotgun blast is one bang, not nine), from the muzzle.
    sim.events.on('weaponFired', (e) => {
      if (e.shooter && e.weapon !== 'fists') this.onViolence(e.x, e.z, e.shooter, e.weapon === 'pistol' ? 34 : 45);
    });
    sim.events.on('explosion', (e) => this.onViolence(e.x, e.z, null, 60));
    // Bystanders run from a killer whose blow they saw land; from the body when he only answers for the death (the
    // flames of a car he set alight dealt the fatal hit, whoever hit him before): the fire is what they see.
    sim.events.on('characterKilled', (e) => {
      const seen = e.killer !== null && e.victim.lastHitBy === e.killer;
      sim.crowd.body(e.victim, seen ? e.killer : null);
      this.onViolence(e.victim.pos.x, e.victim.pos.z, seen ? e.killer : null, 16, e.victim);
    });
  }

  get targetCount(): number {
    const h = this.sim.clock.hours;
    // A room keeps the crowd its server's tick and bandwidth are sized for, and a job or a mission against the clock
    // the one it was tuned on (TrafficSystem.onTheClock).
    if (this.sim.multiplayer || this.sim.traffic.onTheClock) return Math.round((h < 6 ? 14 : h < 8 ? 26 : h < 20 ? 40 : h < 23 ? 28 : 16) * this.density);
    return Math.round((h < 6 ? 18 : h < 8 ? 38 : h < 20 ? 60 : h < 23 ? 42 : 22) * this.density);
  }

  /** How far ahead of `slot` (m, along the unit vector written to `dir`) the crowd streams: 0 on foot or driving slowly. */
  private lead(slot: PlayerSlot, dir: { x: number; z: number }): number {
    const v = slot.character.vehicle;
    const speed = v ? Math.hypot(v.vel.x, v.vel.z) : 0;
    // (Not on the clock: a run or a timed mission is tuned on the crowd as it stood round him, not gathered ahead.)
    if (!v || speed <= AHEAD_SPEED || this.sim.multiplayer || this.sim.traffic.onTheClock) return 0;
    dir.x = v.vel.x / speed;
    dir.z = v.vel.z / speed;
    return Math.min(AHEAD_REACH, speed * AHEAD_LEAD);
  }

  /**
   * Fills the pavements round the one player at once, in his view too, from ARRIVE_NEAR m of him: for the moment he
   * arrives somewhere he could not see a moment ago (see TrafficSystem.populate). Single player only.
   */
  populate(): void {
    const sim = this.sim;
    if (sim.multiplayer || sim.players.length > 1) return;
    const me = sim.activePlayers()[0] ?? sim.players[0]!;
    this.arriving = true;
    try {
      // The crowd streamed round where he was a moment ago is out of his reach now, and would fill the count: those
      // further off than the crowd streams (ARRIVE_FAR) go, as streaming lets them go over the next seconds.
      const pp = me.pos();
      this.kestrel?.stream(pp);
      this.gasGrits?.stream(pp);
      let count = 0;
      for (const c of [...sim.characters]) {
        if (c.removed || c.persistent || c.isPlayer || !c.alive || c.owner !== 'ped') continue;
        if (Math.hypot(c.pos.x - pp.x, c.pos.z - pp.z) > ARRIVE_FAR) sim.removeCharacter(c);
        else count++;
      }
      const plan = this.planned(me) ? this.plan(me) : null;
      if (this.elm) count += this.elm.stream(pp, MOST - count, true);
      if (this.southbank) count += this.southbank.stream(pp, MOST - count, true);
      // Some of Elm's regulars may already be here when he arrives again.
      let target = plan ? Math.round(plan.reduce((n, w) => n + w.want, 0)) + this.elmResidents : this.targetCount;
      const addExtra = (came: number) => {
        count += came;
        target = Math.min(MOST, target + came);
      };
      const fill = (among: Wanted[]) => {
        this.tally(among);
        for (let tries = target * 3; count < target && tries > 0; tries--) {
          const w = this.pickWanted(among, (o) => Math.max(0, o.want - o.have));
          if (!w) return;
          count += this.comeTo(w, sim.rng.chance(0.5), ARRIVE_NEAR, true, MOST - count);
        }
      };
      if (plan) {
        // Those on the squares and along East Elm, over and above the strollers.
        for (let came = 1; came > 0; ) {
          came = this.life.spawnThere(ARRIVE_NEAR, true, count);
          addExtra(came);
        }
        while (count < MOST && this.life.spawnPosted(ARRIVE_NEAR, true, 'elm')) addExtra(1);
        // What he sees first.
        fill(plan.filter((w) => w.seen));
      }
      // Some of them sat on the benches round him (a fifth of the crowd at most).
      for (let k = Math.round(target / 5); k > 0 && count < target && this.life.spawnSeated(ARRIVE_NEAR, true); k--) count++;
      // The sellers at a market's stalls, over and above the strollers.
      while (count < MOST && this.life.spawnPosted(ARRIVE_NEAR, true, 'stall')) addExtra(1);
      // An eighth at most stood against the walls and at the bus stops.
      for (let k = Math.round(target / 8); k > 0 && count < target && this.life.spawnPosted(ARRIVE_NEAR, true); k--) count++;
      if (plan) {
        for (const w of plan) w.have = 0;
        fill(plan);
        // The next ones are on their way already.
        this.fillPlan(me, count);
        return;
      }
      for (let tries = target * 3; count < target && tries > 0; tries--) if (this.trySpawn(me)) count++;
    } finally {
      this.arriving = false;
    }
  }

  updateStreaming(dt: number): void {
    this.screamCooldown -= dt;
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 0.5;
    const sim = this.sim;
    const active = sim.activePlayers();
    if (active.length > 1) {
      this.streamMulti(active);
      return;
    }
    const me = active[0] ?? sim.players[0]!;
    const pp = me.pos();
    this.kestrel?.stream(pp);
    this.gasGrits?.stream(pp);
    const dir = { x: 0, z: 0 };
    const driving = this.lead(me, dir) > 0;
    let count = 0;
    for (const c of sim.characters) {
      if (c.removed || c.persistent || c.isPlayer) continue;
      if (c.owner !== 'ped' && !(c.owner === 'traffic' && c.state !== 'inVehicle')) continue;
      const d = Math.hypot(c.pos.x - pp.x, c.pos.z - pp.z);
      if (!c.alive) {
        if ((c.deadTime > 30 && (d > 40 || !sim.isVisible(c.pos.x, c.pos.y, c.pos.z))) || d > 170) sim.removeCharacter(c);
        continue;
      }
      // Far away, or out of view and either well off or left behind by a player driving on (see AHEAD_SPEED): those
      // just out walking, not one with business in hand (a driver he has angered, on his way back to his car).
      // Keep the few people working a local shift if he drives past and immediately turns back.
      const behind = driving && d > AHEAD_BEHIND && !c.brain?.elmJob && !c.brain?.southbank && justOut(c) && (c.pos.x - pp.x) * dir.x + (c.pos.z - pp.z) * dir.z < 0;
      if (d > 150 || ((d > 110 || behind) && !sim.isVisible(c.pos.x, c.pos.y, c.pos.z))) {
        sim.removeCharacter(c);
        continue;
      }
      if (c.owner === 'ped') count++;
    }
    // A clock has just started (TrafficSystem.onTheClock): those over the smaller crowd it runs on who are out of his
    // view and just out walking go at once, the furthest first, as the traffic over its count does.
    const clock = sim.traffic.onTheClock;
    if (clock && !this.onTheClock && count > this.targetCount) {
      const out: Array<{ c: Character; d: number }> = [];
      for (const c of sim.characters) {
        if (c.removed || c.persistent || c.isPlayer || !c.alive || c.owner !== 'ped' || !justOut(c)) continue;
        const d = Math.hypot(c.pos.x - pp.x, c.pos.z - pp.z);
        if (d > CLOCK_NEAR && !sim.isVisible(c.pos.x, c.pos.y, c.pos.z)) out.push({ c, d });
      }
      out.sort((a, b) => b.d - a.d);
      for (const o of out) {
        if (count <= this.targetCount) break;
        sim.removeCharacter(o.c);
        count--;
      }
    }
    this.onTheClock = clock;
    this.life.sweep();
    if (this.life.boardwalks) this.life.boardwalks.homeward = count > this.targetCount;
    if (this.elm) count += this.elm.stream(pp, MOST - count, false);
    if (this.southbank) count += this.southbank.stream(pp, MOST - count, false);
    if (this.planned(me)) {
      this.fillPlan(me, count);
      return;
    }
    if (this.life.atCedarMarket()) while (count < MOST && this.life.spawnPosted(COME_NEAR, false, 'stall')) count++;
    let spawned = 0;
    while (count < this.targetCount && spawned < 4) {
      if (!this.trySpawn(me)) break;
      spawned++;
      count++;
    }
  }

  /** Whether the crowd round `me` follows the pavements' plan (pavements.ts): alone in either city, and not on a clock. */
  private planned(me: PlayerSlot): boolean {
    const sim = this.sim;
    if (!sim.streetCrime.pavements || sim.multiplayer || sim.players.length > 1 || sim.traffic.onTheClock) return false;
    const p = me.pos();
    return p.x > sim.world.layout.bounds.landMinX || (sim.world.layout.plan.name === 'lakefront' && inSecondCity(p.x, p.z) && !isRavenHead(p.x, p.z));
  }

  /** The stretches round `me` (ahead of him as he drives) and how many each should have. */
  private plan(me: PlayerSlot): Wanted[] {
    const sim = this.sim;
    const p = me.pos();
    const dir = { x: 0, z: 0 };
    let lead = this.lead(me, dir);
    if (!me.character.vehicle) {
      const l = Math.hypot(me.camDir.x, me.camDir.z) || 1;
      [dir.x, dir.z, lead] = [me.camDir.x / l, me.camDir.z / l, AFOOT_LEAD];
    }
    return wantedRound(sim.world, p.x + dir.x * lead, p.z + dir.z * lead, sim.clock.hours, sim.weather.state.rain, this.density, (x, z) => sim.isVisible(x, sim.world.groundHeight(x, z) + 1, z));
  }

  private get elmResidents(): number {
    let count = 0;
    if (this.sim.world.eastElm.size) for (const c of this.sim.characters) if (this.life.isElmResident(c)) count++;
    return count;
  }

  /** Counts who is on which stretch of `plan`; returns each one's. */
  private tally(plan: Wanted[]): Map<Character, Wanted> {
    const on = new Map<Character, Wanted>();
    const there = this.life.there;
    for (const c of this.sim.characters) {
      if (c.removed || c.persistent || c.isPlayer || !c.alive || c.owner !== 'ped' || there.has(c) || this.life.isElmResident(c)) continue;
      let best: Wanted | null = null;
      let bd = 11;
      for (const w of plan) {
        const d = Math.hypot(w.cell.x - c.pos.x, w.cell.z - c.pos.z);
        if (d < bd) {
          bd = d;
          best = w;
        }
      }
      if (!best) continue;
      best.have++;
      on.set(c, best);
    }
    return on;
  }

  /** The crowd towards its plan: out of his sight, those over a stretch's number go and others set out for where they are wanted. */
  private fillPlan(me: PlayerSlot, count: number): void {
    const sim = this.sim;
    const plan = this.plan(me);
    const on = this.tally(plan);
    const p = me.pos();
    // A walker who stops at an Elm post along the way no longer counts towards the street that wanted him.
    for (const [c, k] of this.bound) {
      const goal = plan.find((w) => w.cell.x === k.x && w.cell.z === k.z);
      if (c.removed || sim.time > k.until || !goal?.seen || this.life.isElmResident(c) || Math.hypot(c.pos.x - k.x, c.pos.z - k.z) < 12) this.bound.delete(c);
      else goal.due++;
    }
    const hidden = [...on].filter(([c]) => justOut(c) && c.brain!.mode === 'wander' && !this.bound.has(c) && !sim.isVisible(c.pos.x, c.pos.y, c.pos.z));
    // Whoever is out of his sight already and near enough turns to where people are missing.
    const short = plan.filter((w) => w.seen);
    const draws = (x: number, z: number, w: Wanted) => lack(w) / (12 + Math.hypot(w.cell.x - x, w.cell.z - z)) ** 1.5;
    const best = (x: number, z: number) => short.reduce<Wanted | null>((m, w) => (lack(w) > 0.2 && (!m || draws(x, z, w) > draws(x, z, m)) ? w : m), null);
    const nodes = sim.world.walk.nodes;
    for (const [c] of hidden) {
      const b = c.brain!;
      if (b.mate !== 0 || !nodes[b.fromNode] || !nodes[b.toNode]) continue;
      const goal = best(c.pos.x, c.pos.z);
      if (!goal) break;
      if ((goal.cell.kind === 'works') !== b.docker) continue;
      if (Math.hypot(goal.cell.x - c.pos.x, goal.cell.z - c.pos.z) > REDIRECT) continue;
      this.bound.set(c, { until: sim.time + BOUND, x: goal.cell.x, z: goal.cell.z });
      goal.due++;
      const left = (n: number) => Math.hypot(nodes[n]!.x - goal.cell.x, nodes[n]!.z - goal.cell.z) + Math.hypot(nodes[n]!.x - c.pos.x, nodes[n]!.z - c.pos.z);
      if (left(b.fromNode) < left(b.toNode)) [b.fromNode, b.toNode] = [b.toNode, b.fromNode];
    }
    // Of the rest out of his sight, those over the number there go, the ones furthest from where he is making for first.
    const spare = hidden.filter(([c]) => !this.bound.has(c) && !c.removed && Math.hypot(c.pos.x - p.x, c.pos.z - p.z) > LET_GO_FAR);
    let over = hidden.reduce((n, [c]) => n + (this.bound.has(c) ? 0 : 1), 0) - plan.reduce((n, w) => n + (w.seen ? 0 : w.want), 0);
    spare.sort((a, b) => b[1].d - a[1].d);
    for (const [c, w] of spare.slice(0, this.arriving ? spare.length : LET_GO)) {
      if (over < 1) break;
      sim.removeCharacter(c);
      w.have--;
      count--;
      over--;
    }
    this.short.clear();
    for (const w of short) {
      const key = edgeKey(w.cell.a, w.cell.b);
      if (lack(w) > 0) this.short.set(key, (this.short.get(key) ?? 0) + lack(w) / w.cell.length);
    }
    const wanted = plan.reduce((n, w) => n + w.want, 0) + 2 * short.reduce((n, w) => n + lack(w), 0) + this.life.sellers + this.life.there.size;
    count += this.life.spawnThere(COME_NEAR, false, count);
    if (count < MOST && this.life.spawnPosted(COME_NEAR, false, 'work')) count++;
    while (count < MOST && this.life.spawnPosted(COME_NEAR, false, 'stall')) count++;
    while (count < MOST && this.life.spawnPosted(COME_NEAR, false, 'elm')) count++;
    // Include both the club queue and the posts filled this tick.
    const target = Math.min(MOST, Math.round(wanted) + this.elmResidents);
    // Out of the shops on a stretch that is short, by how much it is.
    if (count < MOST) {
      const w = this.pickWanted(short, (o) => (lack(o) > 0.35 ? lack(o) : 0));
      if (w && this.life.comeOut(w.cell.a, w.cell.b, w.cell.x, w.cell.z, 16)) {
        w.have++;
        count++;
      }
    }
    if (count >= target) return;
    // How well each stretch out of his view lies to walk from it to where people are missing.
    const score = new Map<Wanted, number>();
    const to = new Map<Wanted, Wanted>();
    for (const w of plan) {
      if (w.seen || (w.cell.kind === 'quay' && w.want === 0)) continue;
      let sum = Math.max(0, w.want - w.have) * 0.02;
      for (const s of short) sum += draws(w.cell.x, w.cell.z, s);
      const goal = best(w.cell.x, w.cell.z);
      if (goal) to.set(w, goal);
      // (Not all out of the one side street.)
      score.set(w, sum / (1 + w.have));
    }
    for (let tries = 0; tries < 6 && count < target; tries++) {
      const w = this.pickWanted(plan, (o) => score.get(o) ?? 0);
      if (!w) return;
      const near = to.get(w);
      const goal = near && (near.cell.kind === 'works') === (w.cell.kind === 'works') ? near : undefined;
      const [a, b] = [nodes[w.cell.a]!, nodes[w.cell.b]!];
      const forth = goal ? Math.hypot(b.x - goal.cell.x, b.z - goal.cell.z) < Math.hypot(a.x - goal.cell.x, a.z - goal.cell.z) : sim.rng.chance(0.5);
      const came = this.comeTo(w, forth, COME_NEAR, false, MOST - count, goal);
      count += came;
      if (goal) goal.due += came;
    }
  }

  /** Whether the pavement a-b, in his view, is well short of people (SHORT a metre). */
  isShort(a: number, b: number): boolean {
    return (this.short.get(edgeKey(a, b)) ?? 0) > SHORT;
  }

  private pickWanted(plan: readonly Wanted[], weight: (w: Wanted) => number): Wanted | null {
    let total = 0;
    for (const w of plan) total += weight(w);
    if (total <= 0) return null;
    let u = this.sim.rng.next() * total;
    for (const w of plan) if ((u -= weight(w)) < 0) return w;
    return null;
  }

  /** Somebody, or two or three together, on the stretch `w`, walking from its a to its b (`forth`) or back; how many came. */
  private comeTo(w: Wanted, forth: boolean, near: number, inView: boolean, room: number, goal: Wanted = w): number {
    const sim = this.sim;
    const rng = sim.rng;
    const nodes = sim.world.walk.nodes;
    const [a, b] = forth ? [w.cell.a, w.cell.b] : [w.cell.b, w.cell.a];
    const l = Math.hypot(nodes[b]!.x - nodes[a]!.x, nodes[b]!.z - nodes[a]!.z) || 1;
    const ux = (nodes[b]!.x - nodes[a]!.x) / l;
    const uz = (nodes[b]!.z - nodes[a]!.z) / l;
    const s = rng.range(-0.5, 0.5) * w.cell.length;
    const x = w.cell.x + ux * s;
    const z = w.cell.z + uz * s;
    if (sim.distToPlayer(x, z) < near || (!inView && sim.isVisible(x, sim.world.groundHeight(x, z) + 1, z))) return 0;
    if (sim.world.waterDepth(x, z) > -0.2 || !sim.world.isFree(x, z, 0.4) || !sim.traffic.isClear(x, z, 2.5)) return 0;
    const first = this.makeWalker(x, z, a, b);
    const party = [first];
    w.have++;
    if (first.role === 'civilian' && !first.brain!.docker && rng.chance(IN_COMPANY)) {
      const n = rng.chance(IN_THREES) ? 2 : 1;
      const lead = first.brain!;
      for (let k = 0; k < n && party.length < room; k++) {
        const side = k === 0 ? 1 : -1;
        const mx = x + uz * side * ABREAST;
        const mz = z - ux * side * ABREAST;
        if (!sim.world.isFree(mx, mz, 0.4) || sim.world.isOnRoad(mx, mz)) continue;
        const c = this.makeWalker(mx, mz, a, b, true);
        c.brain!.mate = first.id;
        c.brain!.mateSide = side;
        c.brain!.speedMul = lead.speedMul;
        party.push(c);
        w.have++;
      }
      if (party.length > 1) lead.speedMul = Math.min(lead.speedMul, 0.95);
    }
    if (!inView && goal !== w) for (const c of party) this.bound.set(c, { until: sim.time + BOUND, x: goal.cell.x, z: goal.cell.z });
    return party.length;
  }

  /**
   * Multiplayer streaming: a pedestrian goes only far from every player and out of everyone's view; each group of
   * players (playerClusters) keeps its share of the crowd (clusterTarget), spawned round its players in turn.
   */
  private streamMulti(active: readonly PlayerSlot[]): void {
    const sim = this.sim;
    const groups = playerClusters(active);
    const groupOf = new Map<PlayerSlot, number>();
    groups.forEach((g, i) => g.forEach((s) => groupOf.set(s, i)));
    const target = clusterTarget(this.targetCount, groups.length);
    // Groups near each other share the crowd (the nearest player's group counts each): the total holds the budget too.
    const cap = Math.round(this.targetCount * mpBudget(groups.length));
    const counts = groups.map(() => 0);
    for (const c of sim.characters) {
      if (c.removed || c.persistent || c.isPlayer) continue;
      if (c.owner !== 'ped' && !(c.owner === 'traffic' && c.state !== 'inVehicle')) continue;
      const near = sim.nearestPlayer(c.pos.x, c.pos.z);
      const np = near.pos();
      const d = Math.hypot(c.pos.x - np.x, c.pos.z - np.z);
      // With several players nobody goes while any of them may see him, alive or dead.
      if (!c.alive) {
        if (((c.deadTime > 30 && d > 40) || d > 170) && !sim.isVisible(c.pos.x, c.pos.y, c.pos.z)) sim.removeCharacter(c);
        continue;
      }
      if (d > 110 && !sim.isVisible(c.pos.x, c.pos.y, c.pos.z)) {
        sim.removeCharacter(c);
        continue;
      }
      if (c.owner === 'ped') counts[groupOf.get(near) ?? 0]!++;
    }
    let total = counts.reduce((x, y) => x + y, 0);
    this.life.sweep();
    groups.forEach((g, gi) => {
      let count = counts[gi]!;
      let spawned = 0;
      while (count < target && total < cap && spawned < 4) {
        if (!this.trySpawn(g[this.turn++ % g.length]!)) break;
        spawned++;
        count++;
        total++;
      }
    });
  }

  private trySpawn(around: PlayerSlot): Character | null {
    const sim = this.sim;
    const pp = around.pos();
    const others = sim.players.length > 1;
    const dir = { x: 0, z: 0 };
    const lead = this.lead(around, dir);
    for (let tries = 0; tries < 6; tries++) {
      // Keep the crowd close: hidden spots (behind the camera or buildings) may be near. Ahead of a player driving,
      // round the point he is making for (see AHEAD_SPEED).
      const near = this.arriving ? ARRIVE_NEAR : 22;
      const pt = lead > 0 ? sim.world.walk.randomPointNear(sim.rng, pp.x + dir.x * lead, pp.z + dir.z * lead, 0, AHEAD_RING) : sim.world.walk.randomPointNear(sim.rng, pp.x, pp.z, near, sim.rng.range(45, 100));
      if (!pt) return null;
      const d = Math.hypot(pt.x - pp.x, pt.z - pp.z);
      if (d < near) continue;
      const west = sim.world.layout.plan.name === 'lakefront';
      const summit = west && isKestrel(pt.x, pt.z);
      const island = west && onPilotRock(pt.x, pt.z);
      const trail = summit || island || (west && isRavenHead(pt.x, pt.z));
      const eye = trail ? sim.world.groundHeight(pt.x, pt.z) + 1 : 1;
      if (!this.arriving && d < (lead > 0 ? AHEAD_SEEN : NEAR_SEEN) && sim.isVisible(pt.x, eye, pt.z)) continue;
      // Never closer to another player, or nearer in his view, than the spawn ring allows round this one.
      if (others && (sim.distToPlayer(pt.x, pt.z) < Math.min(d, 22) || (sim.distToPlayer(pt.x, pt.z) < 55 && sim.isVisible(pt.x, eye, pt.z)))) continue;
      if (sim.world.waterDepth(pt.x, pt.z) > -0.2) continue;
      if (!sim.traffic.isClear(pt.x, pt.z, 2.5)) continue;
      // The whole county population would otherwise fill the only trail in reach, all walking uphill.
      if (trail) {
        const h = sim.clock.hours;
        const quiet = h < 6 || h >= 21 || sim.weather.state.rain > 0.4;
        if (island && quiet) return null;
        if (summit && this.kestrel?.fullTrail(quiet)) return null;
        const gap = island ? 52 : summit ? (quiet ? 58 : 31) : (quiet ? 40 : 17);
        if (sim.characters.some((c) => !c.removed && c.owner === 'ped' && Math.hypot(c.pos.x - pt.x, c.pos.z - pt.z) < gap)) continue;
        const reverse = sim.rng.chance(0.5);
        const c = this.makeWalker(pt.x, pt.z, reverse ? pt.b : pt.a, reverse ? pt.a : pt.b);
        if (summit || island) this.kestrel?.hiker(c);
        return c;
      }
      // All four of Dry Creek's walks are laid out west to east. Start in both directions
      // and let someone stop on this first stretch as he would after turning a corner.
      if (this.life.boardwalks?.onDeck(pt.a) && sim.streetCrime.pavements && !sim.traffic.onTheClock) {
        const reverse = hash01(sim.seed, pt.a, Math.round(pt.x * 100)) < 0.5;
        const c = this.makeWalker(pt.x, pt.z, reverse ? pt.b : pt.a, reverse ? pt.a : pt.b);
        this.life.choose(c, c.brain!);
        return c;
      }
      return this.makeWalker(pt.x, pt.z, pt.a, pt.b);
    }
    return null;
  }

  /** Somebody new on the walk from node `from` to node `to`, at (x, z): one of the gang's, in its streets, now and then (never `civilian`). */
  private makeWalker(x: number, z: number, from: number, to: number, civilian = false): Character {
    const sim = this.sim;
    const zone = sim.world.zoneName(x, z);
    // With the gangs (sim.streetCrime.gangs) each turf has its own gang (GANG_TURFS); without, the Requins all over.
    const turfGang = sim.streetCrime.gangs ? gangAt(sim.world.layout, x, z) : null;
    const gangTurf = sim.streetCrime.gangs ? turfGang !== null : zone === 'Port Azur Docks' || zone === 'Westside' || zone === 'Southgate';
    // (No gang on the squares.)
    const square = sim.world.walk.squareNodes.has(from) || sim.world.walk.squareNodes.has(to);
    const role = !civilian && !square && gangTurf && sim.rng.chance(0.14) ? 'gang' : 'civilian';
    const c = sim.spawnCharacter(role, x, z);
    if (role === 'gang' && turfGang) setGang(c, turfGang);
    c.owner = 'ped';
    const b = makeBrain('wander');
    b.fromNode = from;
    b.toNode = to;
    b.lateral = sim.rng.range(-0.4, 0.6);
    b.speedMul = sim.rng.range(0.85, 1.15);
    b.brave = role === 'gang' ? true : sim.rng.chance(0.12);
    b.accuracy = role === 'gang' ? 0.35 : 0.2;
    c.brain = b;
    if (role === 'civilian' && sim.streetCrime.pavements && !sim.multiplayer && !sim.traffic.onTheClock && atWork(sim.world, from, to)) {
      b.docker = true;
      c.appearance = workwear(sim.rng, c.appearance);
    }
    c.cash = role === 'gang' ? sim.rng.int(20, 120) : sim.rng.int(4, 60);
    if (role === 'gang' && sim.rng.chance(0.6)) {
      c.inventory.infinite = true;
      c.inventory.give('pistol', 999);
      c.inventory.current = 'fists';
    }
    const na = sim.world.walk.nodes[from]!;
    const nb = sim.world.walk.nodes[to]!;
    c.heading = Math.atan2(nb.x - na.x, nb.z - na.z);
    return c;
  }

  // ---------------------------------------------------------------------------
  // Reactions

  /** Something violent happened at (x, z): nearby civilians panic. */
  onViolence(x: number, z: number, attacker: Character | null, radius: number, victim: Character | null = null): void {
    for (const c of this.sim.characters) {
      if (c.removed || !c.brain || c.isLaw || c.isPlayer || !c.alive) continue;
      if (c.state === 'inVehicle' || c === attacker) continue;
      const b = c.brain;
      if (b.mode === 'stand' || b.indoors || c.contact) continue;
      const d = Math.hypot(c.pos.x - x, c.pos.z - z);
      if (d > radius) continue;
      if (attacker && this.allied(c, attacker)) {
        // A crewmate opened fire: back him up against the player, never turn on him or run from him.
        const t = attacker.brain?.target;
        if (b.hostile && b.mode !== 'fight' && t && t.isPlayer && t.alive) this.fight(c, t);
        continue;
      }
      // Hostiles only go after the player (or whoever hurts them, see onAttacked) and don't run from gunfire.
      if (attacker && attacker.isPlayer && (b.hostile || (b.brave && c.role === 'gang' && d < 25))) {
        this.fight(c, attacker);
      } else if (b.mode !== 'fight' && !(b.hostile && attacker)) {
        if (this.sim.crowd.on && c.role === 'civilian' && !c.persistent && !c.contact && c.missionTag === '') this.sim.crowd.hears(c, x, z, attacker, victim);
        else this.flee(c, attacker ? attacker.pos.x : x, attacker ? attacker.pos.z : z, attacker);
      }
    }
  }

  /** A character was hurt by `attacker`. */
  onAttacked(victim: Character, attacker: Character | null): void {
    if (!victim.brain || victim.isLaw || victim.isPlayer || !victim.alive) return;
    const b = victim.brain;
    if (b.mode === 'stand' && !b.hostile) return;
    // Friendly fire: take the hit and keep the current target.
    if (attacker && this.allied(victim, attacker)) return;
    if (attacker && (b.brave || b.hostile)) this.fight(victim, attacker);
    else if (attacker?.isPlayer && victim.staggerTimer > 0 && victim.role === 'civilian') this.struckBy(victim, b, attacker);
    // Hurt by nothing in particular (fire, a fall) while already running: keep running from the known threat.
    else if (attacker || b.mode !== 'flee') this.flee(victim, attacker ? attacker.pos.x : victim.pos.x, attacker ? attacker.pos.z : victim.pos.z, attacker);
  }

  /**
   * What an ordinary person does about a player's fists, once he has done reeling: some hit back until they have had
   * enough, some go down in a crouch, most run. Which is his nature (his id), not a draw.
   */
  private struckBy(c: Character, b: PedBrain, by: Character): void {
    const nature = hash01(c.id, 77);
    if (nature < FIGHTS_BACK && c.health > c.maxHealth * HAD_ENOUGH) {
      if (b.mode !== 'fight') this.fight(c, by);
      b.modeTimer = 9;
    } else if (nature < COWERS && b.mode !== 'cower') {
      b.mode = 'cower';
      b.threat = by;
      b.modeTimer = 3.5 + 2 * hash01(c.id, 78);
    } else if (b.mode !== 'cower') this.flee(c, by.pos.x, by.pos.z, by);
  }

  /**
   * One crew, who never fight, or run from, each other: gang members, and a mission's enemies (its own gangsters, and
   * the guards it hires, such as the bank's in The Big Score).
   */
  allied(a: Character, b: Character): boolean {
    return a !== b && ((a.role === 'gang' && b.role === 'gang' && (a.gang ?? 'tiburones') === (b.gang ?? 'tiburones')) || (a.missionTag === 'enemy' && b.missionTag === 'enemy'));
  }

  /** A street gang member's brain, walking the sidewalks from (x, z): he fights instead of running. */
  makeGangBrain(x: number, z: number): PedBrain {
    const b = makeBrain('wander');
    b.toNode = this.sim.world.walk.nearestNode(x, z);
    b.fromNode = b.toNode;
    b.brave = true;
    b.accuracy = 0.35;
    b.speedMul = 1;
    return b;
  }

  /** `victim` was pulled out of his car (or left a sinking one) by player `by` (slot 0's by default). */
  onJacked(victim: Character, by: Character = this.sim.player): void {
    if (!victim.brain) victim.brain = makeBrain('flee');
    victim.owner = victim.owner === 'traffic' ? 'ped' : victim.owner;
    const p = by;
    if (victim.isLaw) return;
    if (victim.brain.brave || victim.role === 'gang') this.fight(victim, p);
    else this.flee(victim, p.pos.x, p.pos.z, p);
  }

  flee(c: Character, fromX: number, fromZ: number, threat: Character | null): void {
    if (c.isPlayer) return;
    if (!c.brain) {
      // NPCs spawned without AI (traffic drivers) still need one to run away.
      c.brain = makeBrain('wander');
      c.brain.speedMul = this.sim.rng.range(0.85, 1.15);
    }
    const b = c.brain;
    const was = b.mode;
    b.mode = 'flee';
    c.crouching = false;
    b.threat = threat;
    b.threatX = fromX;
    b.threatZ = fromZ;
    b.modeTimer = this.sim.rng.range(8, 14);
    b.lateral = this.sim.rng.range(-0.6, 0.6);
    if (was !== 'flee' && this.screamCooldown <= 0) {
      this.screamCooldown = 1.2;
      this.sim.events.emit('scream', { x: c.pos.x, y: c.pos.y + 1.6, z: c.pos.z });
    }
  }

  fight(c: Character, target: Character): void {
    const b = c.brain;
    if (!b || target === c) return;
    b.mode = 'fight';
    b.target = target;
    b.modeTimer = 25;
    if (c.inventory.has('pistol') && c.inventory.current === 'fists') c.inventory.current = 'pistol';
  }

  // ---------------------------------------------------------------------------
  // Behaviour

  updateAI(dt: number): void {
    const sim = this.sim;
    // Civilians react to a gun being pointed at them (by any player: in slot order, the first one aiming at him).
    const aiming = sim.players.filter((s) => {
      const p = s.character;
      return !s.parked && p.aiming && isGun(p.inventory.current) && p.state === 'normal';
    });
    // Not on the clock (TrafficSystem.onTheClock): a run's medals and a delivery's countdown are set on streets whose
    // people stood their ground, and the bots that guard those numbers brake for anyone who moves.
    this.oncoming.length = 0;
    for (const s of sim.traffic.onTheClock ? [] : sim.players) {
      const v = s.parked ? null : s.character.vehicle;
      const speed = v ? Math.hypot(v.vel.x, v.vel.z) : 0;
      if (v && v.driver === s.character && speed > DODGE_SPEED) this.oncoming.push({ v, ux: v.vel.x / speed, uz: v.vel.z / speed });
    }
    this.life.serveBuses(dt);
    for (const c of sim.characters) {
      if (c.removed || !c.brain || c.isLaw || c.isPlayer) continue;
      this.life.leavePost(c, c.brain);
      if (c.brain.elmJob && (c.state !== 'normal' || c.staggerTimer > 0)) this.elm?.release(c, c.brain);
      if (c.state !== 'normal' && c.state !== 'swimming') {
        c.moveSpeed = 0;
        c.brain.dodge = 0;
        if (c.seatProp >= 0) this.life.downed(c, c.brain, dt);
        continue;
      }
      // Whatever has taken someone off his bench (running from gunfire, a witness's call, a fight), he gets up first.
      if (c.seatProp >= 0 && c.brain.mode !== 'sit' && this.life.rise(c, c.brain, dt)) continue;
      // Reeling from a blow, he can do nothing else.
      if (c.staggerTimer > 0) {
        c.moveSpeed = 0;
        c.aiming = false;
        continue;
      }
      if (c.state === 'normal' && this.dodge(c, c.brain, dt)) continue;
      // The story's contacts think for themselves (missions/people.ts).
      if (c.contact) continue;
      if (c.state === 'normal' && sim.crowd.on && sim.crowd.giveWay(c, c.brain, dt)) continue;
      for (const s of aiming) {
        const m = c.brain.mode;
        if (m !== 'wander' && m !== 'idle' && m !== 'cross' && m !== 'sit' && m !== 'chat' && m !== 'browse' && m !== 'watch') break;
        this.checkAimedAt(c, s);
      }
      this.think(c, c.brain, dt);
    }
  }

  private checkAimedAt(c: Character, slot: PlayerSlot): void {
    const sim = this.sim;
    const dir = slot.input.aimDir;
    const o = slot.input.aimOrigin;
    const dx = c.pos.x - o.x;
    const dy = c.pos.y + 1.2 - o.y;
    const dz = c.pos.z - o.z;
    const d = Math.hypot(dx, dy, dz);
    if (d > 16 || d < 0.5) return;
    const cos = (dx * dir.x + dy * dir.y + dz * dir.z) / d;
    if (cos < 0.985) return;
    // Only someone who can see the gun: not round a corner, through a wall or from outside a garage he is in
    // (from his eyes, as the police judge it: the camera can sit beyond a corner he cannot see past).
    const p = slot.character;
    if (!sim.world.lineOfSight(p.pos.x, p.pos.y + 1.5, p.pos.z, c.pos.x, c.pos.y + 1.2, c.pos.z)) return;
    const b = c.brain!;
    if (c.role === 'gang') {
      // With turf (sim.streetCrime.gangs), a gun pointed at a member outside his gang's turf is no cause to fight.
      if (!sim.streetCrime.gangs || !c.gang || sim.gangs.inOwnTurf(c)) {
        this.fight(c, p);
        if (sim.streetCrime.gangs) b.turfAggroAt = sim.time;
      }
    } else if (sim.rng.chance(0.5)) {
      b.mode = 'cower';
      b.modeTimer = sim.rng.range(2.5, 4.5);
    } else this.flee(c, p.pos.x, p.pos.z, p);
  }

  /**
   * Out of the way of a car a player is driving at him (see DODGE_SPEED); true while he dashes and while he stands
   * clear after it, which is all he does then. PedBrain.dodge is the dash's seconds left while positive, and minus the
   * seconds he has stood clear while negative.
   */
  private dodge(c: Character, b: PedBrain, dt: number): boolean {
    const sim = this.sim;
    if (b.dodge < 0) {
      // Standing clear: DODGE_REST s at least (a driver who has stopped for him has that long to go on by: let go at
      // once he walked back into the path of a car that set off again as he stood, to dash and walk back again,
      // six times at one corner), and for as long as a player's car is still moving within DODGE_CLEAR m of him
      // (up to DODGE_REST_MAX s).
      b.dodge -= dt;
      let passing = false;
      for (const s of sim.players) {
        const v = s.parked ? null : s.character.vehicle;
        if (v && Math.hypot(v.vel.x, v.vel.z) > 1 && Math.hypot(v.pos.x - c.pos.x, v.pos.z - c.pos.z) < DODGE_CLEAR) passing = true;
      }
      if (-b.dodge < DODGE_REST || (passing && -b.dodge < DODGE_REST_MAX)) {
        c.moveSpeed = 0;
        return true;
      }
      b.dodge = 0;
      return false;
    }
    if (b.dodge === 0) {
      const m = b.mode;
      if (this.oncoming.length === 0 || (m !== 'wander' && m !== 'cross' && m !== 'idle' && m !== 'sit' && m !== 'chat' && m !== 'browse' && m !== 'watch')) return false;
      const notice = DODGE_NOTICE + ((c.id % 5) / 4) * DODGE_NOTICE_SPREAD;
      const reach = DODGE_RUN * DODGE_TIME;
      for (const o of this.oncoming) {
        const dx = c.pos.x - o.v.pos.x;
        const dz = c.pos.z - o.v.pos.z;
        const front = dx * o.ux + dz * o.uz;
        if (front < 0 || front > notice + o.v.halfL + 2) continue;
        // How far to the side of its line he is: positive to the side (uz, -ux) points to, the side a rising heading turns to.
        const off = dx * o.uz - dz * o.ux;
        let nx: number;
        let nz: number;
        if (Math.abs(o.v.angVel) > DODGE_TURN) {
          // The car is turning: its path is the ring its body sweeps round the centre of its turn, and the way out of
          // it is along the ring's radius, inwards from inside its line and outwards from outside. (Judged by the
          // straight line it is on at the moment, he would dash to the side it is turning to, into its way.)
          const turn = Math.sign(o.v.angVel);
          const speed = Math.hypot(o.v.vel.x, o.v.vel.z);
          const r = Math.max(3, speed / Math.abs(o.v.angVel));
          // From the centre of the turn to him, and to the car.
          const px = dx - o.uz * turn * r;
          const pz = dz + o.ux * turn * r;
          const d = Math.hypot(px, pz);
          if (d < 1e-3 || Math.abs(d - r) > o.v.halfW + DODGE_MARGIN) continue;
          // How far round the ring ahead of the car's bumper he is.
          const ahead = r * Math.atan2(front, r - off * turn) - o.v.halfL;
          if (ahead < 0 || ahead > notice) continue;
          const way = d < r ? -1 : 1;
          nx = (px / d) * way;
          nz = (pz / d) * way;
        } else {
          if (front - o.v.halfL > notice || Math.abs(off) > o.v.halfW + DODGE_MARGIN) continue;
          // To the side he is on (dead ahead of it: one or the other, by who he is).
          const side = Math.abs(off) > 0.15 ? Math.sign(off) : c.id % 2 ? 1 : -1;
          nx = o.uz * side;
          nz = -o.ux * side;
        }
        // On a carriageway he makes for a kerb: across the lane he stands in, whichever way lies nearer the way out of
        // the car's path. (Out of a turning car's path alone, he dashed down the street it was turning into.)
        const on = sim.roads.nearestLane(c.pos.x, c.pos.z);
        if (on.dist < DODGE_LANE) {
          const [dx, dz] = [laneDX(on.lane, on.s), laneDZ(on.lane, on.s)];
          const way = dz * nx - dx * nz >= 0 ? 1 : -1;
          nx = dz * way;
          nz = -dx * way;
        }
        // Unless that way lies the sea: then the other way, if that is dry.
        if (sim.world.waterDepth(c.pos.x + nx * reach, c.pos.z + nz * reach) > -0.2) {
          nx = -nx;
          nz = -nz;
          if (sim.world.waterDepth(c.pos.x + nx * reach, c.pos.z + nz * reach) > -0.2) continue;
        }
        // Someone on a bench gets up and runs from it instead (he would need longer than a dash to be out of its way).
        if (this.life.seated(c)) {
          this.flee(c, o.v.pos.x, o.v.pos.z, o.v.driver);
          c.moveSpeed = 0;
          return true;
        }
        b.dodge = DODGE_TIME;
        b.dodgeX = nx;
        b.dodgeZ = nz;
        sim.events.emit('pedDodge', { x: c.pos.x, y: c.pos.y + 1.6, z: c.pos.z, who: c.id });
        break;
      }
      if (b.dodge === 0) return false;
    }
    b.dodge -= dt;
    c.moveX = b.dodgeX;
    c.moveZ = b.dodgeZ;
    c.moveSpeed = DODGE_RUN;
    c.heading = moveAngleTowards(c.heading, Math.atan2(b.dodgeX, b.dodgeZ), 14 * dt);
    // The dash done, he stands clear (from the next step on).
    if (b.dodge <= 0) b.dodge = -1e-6;
    return true;
  }

  think(c: Character, b: PedBrain, dt: number): void {
    if ((b.elmJob || b.elmExit) && this.elm?.atPost(c, b, dt)) return;
    if (b.southbank && this.southbank?.atPost(c, b, dt)) return;
    if (b.mechanic && this.gasGrits?.atPost(c, b, dt)) return;
    if (b.kestrel && b.kestrel !== 'hiker' && this.kestrel?.atPost(c, b, dt)) return;
    switch (b.mode) {
      case 'wander':
        this.wander(c, b, dt);
        break;
      case 'cross':
        this.crossWait(c, b, dt);
        break;
      case 'idle': {
        // On his way back to the car he ran from (panic.ts).
        const car = this.sim.panic.returning.get(c);
        if (car) {
          this.steer(c, car.x, car.z, 2.8, dt);
          break;
        }
        c.moveSpeed = 0;
        b.modeTimer -= dt;
        if (b.modeTimer <= 0) b.mode = 'wander';
        break;
      }
      case 'flee':
        this.doFlee(c, b, dt);
        break;
      case 'cower':
        c.moveSpeed = 0;
        b.modeTimer -= dt;
        if (b.modeTimer <= 0) {
          const near = this.sim.players.length > 1 ? this.sim.nearestPlayer(c.pos.x, c.pos.z).character : this.sim.player;
          this.flee(c, near.pos.x, near.pos.z, near);
        }
        break;
      case 'fight':
        this.doFight(c, b, dt);
        break;
      case 'guard':
        this.doGuard(c, b, dt);
        break;
      case 'phone':
        // On the phone to the police (witnesses.ts): he stands and talks until the call is over.
        if (this.sim.crowd.on) {
          this.sim.witnesses.think(c, b, dt);
          break;
        }
        c.moveSpeed = 0;
        b.modeTimer -= dt;
        if (c.phoneTimer <= 0 || b.modeTimer <= 0) b.mode = 'wander';
        break;
      case 'sit':
        this.life.sit(c, b, dt);
        break;
      case 'chat':
        this.life.chat(c, b, dt);
        break;
      case 'browse':
        this.life.browse(c, b, dt);
        break;
      case 'watch':
        this.sim.crowd.watch(c, b, dt);
        break;
      case 'shop':
        break;
      case 'stand':
      case 'chase':
      case 'return':
      default:
        c.moveSpeed = 0;
        break;
    }
  }

  /** Walks or runs `c` towards (tx, tz) at `speed`, turning to it; the distance left (StreetLife's people use it too). */
  steerTo(c: Character, tx: number, tz: number, speed: number, dt: number): number {
    return this.steer(c, tx, tz, speed, dt);
  }

  private steer(c: Character, tx: number, tz: number, speed: number, dt: number): number {
    const dx = tx - c.pos.x;
    const dz = tz - c.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-3) {
      c.moveSpeed = 0;
      return 0;
    }
    // Into, out of and about a shop's room by its door (world/shops.ts).
    const via = this.sim.world.places.way(c.pos.x, c.pos.z, tx, tz);
    const wx = via ? via.x - c.pos.x : dx;
    const wz = via ? via.z - c.pos.z : dz;
    const w = via ? Math.hypot(wx, wz) || 1 : d;
    c.moveX = wx / w;
    c.moveZ = wz / w;
    c.moveSpeed = speed;
    c.heading = moveAngleTowards(c.heading, Math.atan2(wx, wz), 9 * dt);
    return d;
  }

  /** As `steer`, round whoever is in his way (CrowdSystem.course). */
  private steerRound(c: Character, b: PedBrain, tx: number, tz: number, speed: number, dt: number): number {
    const dx = tx - c.pos.x;
    const dz = tz - c.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-3) return this.steer(c, tx, tz, speed, dt);
    const pace = this.sim.crowd.course(c, b, dx / d, dz / d, speed, dt);
    const cos = Math.cos(b.aside);
    const sin = Math.sin(b.aside);
    c.moveX = (dx / d) * cos + (dz / d) * sin;
    c.moveZ = (dz / d) * cos - (dx / d) * sin;
    c.moveSpeed = pace;
    c.heading = moveAngleTowards(c.heading, Math.atan2(c.moveX, c.moveZ), 9 * dt);
    return d;
  }

  private nodeTarget(b: PedBrain): { x: number; z: number } {
    const walk = this.sim.world.walk;
    const to = walk.nodes[b.toNode]!;
    const from = walk.nodes[b.fromNode] ?? to;
    const ex = to.x - from.x;
    const ez = to.z - from.z;
    const el = Math.hypot(ex, ez) || 1;
    // Offset to the right of the walking direction.
    return { x: to.x + (-ez / el) * b.lateral, z: to.z + (ex / el) * b.lateral };
  }

  /**
   * Where he steers for on his way to `t`: to it, or, more than LINE_OFF m off the line he walks by (he counts a corner as
   * reached before he is round it, and steps aside for others), back onto it. Straight for the far end from
   * there he would walk past the parapet of a bridge, on the water's side.
   */
  private onLine(c: Character, b: PedBrain, t: { x: number; z: number }): { x: number; z: number } {
    const from = this.sim.world.walk.nodes[b.fromNode];
    const to = this.sim.world.walk.nodes[b.toNode]!;
    if (!from || from === to) return t;
    const el = Math.hypot(to.x - from.x, to.z - from.z) || 1;
    const ux = (to.x - from.x) / el;
    const uz = (to.z - from.z) / el;
    const dx = c.pos.x - from.x;
    const dz = c.pos.z - from.z;
    const along = dx * ux + dz * uz;
    const off = Math.abs(dz * ux - dx * uz - b.lateral);
    if (off < LINE_OFF || along > el - LINE_STEPS) return t;
    // On the narrow boardwalk a step straight back into line can point at a
    // sitter beside him. If held up there, try the clear way ahead again.
    const byBench = b.waits && this.sim.streetCrime.pavements && this.life.boardwalks?.onDeck(b.fromNode) && this.life.boardwalks.onDeck(b.toNode);
    if (b.asideTo !== 0 || this.sim.time < b.sideUntil || byBench) {
      const l = Math.hypot(t.x - c.pos.x, t.z - c.pos.z) || 1;
      const open = (d: number) => this.sim.world.isFree(c.pos.x + ((t.x - c.pos.x) * d) / l, c.pos.z + ((t.z - c.pos.z) * d) / l, 0.36);
      if (open(1.5) && open(3)) return t;
    }
    // (The further off, the straighter back: round the corner, not across it.)
    const s = Math.max(0, along + Math.max(0, LINE_STEPS - off));
    return { x: from.x + ux * s - uz * b.lateral, z: from.z + uz * s + ux * b.lateral };
  }

  private wander(c: Character, b: PedBrain, dt: number): void {
    const sim = this.sim;
    const walk = sim.world.walk;
    if (b.toNode < 0 || !walk.nodes[b.toNode]) {
      b.toNode = walk.nearestNode(c.pos.x, c.pos.z);
      b.fromNode = b.toNode;
    }
    if (b.mate !== 0 && this.along(c, b, dt)) return;
    const crowd = sim.crowd.on;
    if (b.round) {
      const left = this.steerRound(c, b, b.round.x, b.round.z, this.pace(c, b), dt);
      if (left > 0.5 && sim.time < b.round.until && !(!b.waits && this.held(c, b, dt))) return;
      // Onto the pavement nearest to him there.
      b.round = undefined;
      b.fromNode = b.toNode;
    }
    if (crowd && b.toNode === b.fromNode) {
      // From a door, a bench or a flight he has a corner to make for and no pavement yet. Straight to the corner he would
      // walk into the houses and what stands by them: onto the pavement he is on, first.
      const walkway = walk.nearestWalk(c.pos.x, c.pos.z, JOIN);
      if (walkway) {
        const [p, q] = walkway;
        const near = (i: number) => Math.hypot(walk.nodes[i]!.x - c.pos.x, walk.nodes[i]!.z - c.pos.z);
        [b.fromNode, b.toNode] = p === b.toNode || (q !== b.toNode && near(p) < near(q)) ? [q, p] : [p, q];
      }
    }
    const t = this.nodeTarget(b);
    if (crowd && b.toNode !== b.fromNode && sim.crowd.bars(c, t.x, t.z)) {
      const back = b.fromNode;
      b.fromNode = b.toNode;
      b.toNode = back;
      // That way is barred too, or he is at the corner already and may find another from there: he stands a while first.
      const home = this.nodeTarget(b);
      if (Math.hypot(home.x - c.pos.x, home.z - c.pos.z) < 0.8 || sim.crowd.bars(c, home.x, home.z)) {
        b.mode = 'idle';
        b.modeTimer = BARRED;
        c.moveSpeed = 0;
      }
      return;
    }
    const d = Math.hypot(t.x - c.pos.x, t.z - c.pos.z);
    if (crowd) {
      const aim = this.onLine(c, b, t);
      this.steerRound(c, b, aim.x, aim.z, this.pace(c, b), dt);
    } else this.steer(c, t.x, t.z, this.pace(c, b), dt);
    if (!b.waits) this.unstick(c, b, dt, crowd);
    // (Someone standing on the very corner he makes for: past him is there.)
    if (d < 0.8 || (d < 2.2 && b.asideTo !== 0 && b.kestrel !== 'hiker')) {
      b.hurry = false;
      const node = walk.nodes[b.toNode]!;
      const options = node.edges.filter((e) => e.to !== b.fromNode);
      const pool = options.length > 0 ? options : node.edges;
      if (pool.length === 0) return;
      const e = this.onward(c, b.toNode, pool);
      b.fromNode = b.toNode;
      b.toNode = e.to;
      const clock = sim.traffic.onTheClock;
      if (e.crosswalk) {
        b.lateral = sim.rng.range(-1.1, 1.1);
        if (!sim.roads.pedCanCross(e.roadNode, e.axis!, sim.time) && (clock || !this.crossLate(c, e))) {
          b.mode = 'cross';
          b.waitTimer = 0;
          b.phase = -1;
        }
      } else {
        if (b.kestrel !== 'hiker') b.lateral = sim.rng.range(-0.4, 0.6);
        if (sim.rng.chance(0.06)) {
          b.mode = 'idle';
          b.modeTimer = sim.rng.range(2, 6);
        } else if (!clock) this.life.choose(c, b);
      }
    }
  }

  /** Which way he goes on from `node`: any, or, with the pavements' plan, sooner where there are more people. */
  private onward(c: Character, node: number, pool: readonly WalkEdge[]): WalkEdge {
    const sim = this.sim;
    if (!sim.streetCrime.pavements || sim.multiplayer || sim.traffic.onTheClock || pool.length < 2) return sim.rng.pick(pool);
    const goal = this.bound.get(c);
    if (goal) {
      const left = (e: WalkEdge) => Math.hypot(sim.world.walk.nodes[e.to]!.x - goal.x, sim.world.walk.nodes[e.to]!.z - goal.z);
      return pool.reduce((m, e) => (left(e) < left(m) ? e : m));
    }
    const hour = sim.clock.hours;
    const rain = sim.weather.state.rain;
    // (Nobody strolls into the docks, and the men there stay.)
    const docker = c.brain!.docker;
    const weight = pool.map((e) => {
      const draw = e.crosswalk ? 0.03 : this.life.boardwalks?.pull(node, e.to) || pull(sim.world, node, e.to, hour, rain);
      const open = e.crosswalk || (atWork(sim.world, node, e.to) === docker && !shut(sim.world, node, e.to, hour, rain));
      return (open ? 1 : 0.02) * (0.012 + draw + LACK_PULL * (this.short.get(edgeKey(node, e.to)) ?? 0));
    });
    let u = sim.rng.next() * weight.reduce((x, y) => x + y, 0);
    for (let i = 0; i < pool.length; i++) if ((u -= weight[i]!) < 0) return pool[i]!;
    return pool[pool.length - 1]!;
  }

  /**
   * Out with somebody: beside that one, at that one's pace and way, looking over now and then; over the road with them
   * too. False once they have parted (the other gone, or busy with something else): he goes on alone.
   */
  private along(c: Character, b: PedBrain, dt: number): boolean {
    const l = this.sim.characters.find((o) => o.id === b.mate);
    const m = l?.brain;
    const d = l ? Math.hypot(l.pos.x - c.pos.x, l.pos.z - c.pos.z) : Infinity;
    if (!l || !m || l.removed || !l.alive || l.state !== 'normal' || (m.mode !== 'wander' && m.mode !== 'cross' && m.mode !== 'idle') || d > 9) {
      b.mate = 0;
      return false;
    }
    b.fromNode = m.fromNode;
    b.toNode = m.toNode;
    b.lateral = m.lateral;
    const talks = Math.floor(this.sim.time / 3 + c.id * 0.37) % 3 !== 0;
    c.regard = talks ? l : null;
    if (l.speed < 0.2 && l.moveSpeed < 0.2) {
      c.moveSpeed = 0;
      c.heading = moveAngleTowards(c.heading, Math.atan2(l.pos.x - c.pos.x, l.pos.z - c.pos.z), 3 * dt);
      return true;
    }
    const sx = Math.sin(l.heading);
    const sz = Math.cos(l.heading);
    // Beside (behind, where there is no room beside), a step on.
    let side = b.mateSide * ABREAST;
    let back = 0;
    const world = this.sim.world;
    if (!world.isFree(l.pos.x + sz * side, l.pos.z - sx * side, 0.36) || (world.isOnRoad(l.pos.x + sz * side, l.pos.z - sx * side) && !world.isOnRoad(l.pos.x, l.pos.z))) [side, back] = [0, 1];
    const gx = l.pos.x + sz * side - sx * back - c.pos.x;
    const gz = l.pos.z - sx * side - sz * back - c.pos.z;
    const ahead = gx * sx + gz * sz;
    const speed = clamp(l.moveSpeed + ahead * 1.2, 0.3, Math.max(l.moveSpeed + 1, 2.4));
    let [wx, wz] = [gx + sx * 1.6, gz + sz * 1.6];
    const l1 = Math.hypot(wx, wz) || 1;
    // Where that takes him into a wall or off the bank, after the other.
    if (!world.isFree(c.pos.x + (wx / l1) * 0.8, c.pos.z + (wz / l1) * 0.8, 0.3)) [wx, wz] = [l.pos.x - c.pos.x, l.pos.z - c.pos.z];
    this.steer(c, c.pos.x + wx, c.pos.z + wz, speed, dt);
    this.unstick(c, b, dt);
    return true;
  }

  private crossWait(c: Character, b: PedBrain, dt: number): void {
    const sim = this.sim;
    c.moveSpeed = 0;
    b.waitTimer += dt;
    const e = sim.world.walk.edge(b.fromNode, b.toNode);
    const go = !e || !e.crosswalk || sim.roads.pedCanCross(e.roadNode, e.axis!, sim.time);
    // Tired of a broken light, a pedestrian crosses anyway; not at a junction held for a racer coming through.
    const tired = !go && b.waitTimer > 40 && sim.roads.signalHold(e!.roadNode) === null;
    if (sim.traffic.onTheClock) {
      // Where he stopped, as people waited before round 10. (One who came to the crossing on the clock has no place at
      // the kerb yet, phase -1: he takes it below if he is still waiting as the clock stops.)
      if (go || tired) b.mode = 'wander';
      return;
    }
    if (go) {
      // The walk signal: he sets off a moment after it, by who he is.
      if (b.phase !== 1) {
        b.phase = 1;
        b.modeTimer = WAIT_REACT * (0.2 + hash01(sim.seed, SALT_CROSS, c.id, 1));
      }
      b.modeTimer -= dt;
      if (b.modeTimer <= 0) b.mode = 'wander';
    } else if (tired) b.mode = 'wander';
    if (b.mode !== 'cross') {
      b.phase = 0;
      return;
    }
    // Up to the kerb, and facing across.
    if (b.phase < 0) {
      this.waitSpot(c, b);
      b.phase = 0;
    }
    const d = Math.hypot(b.spotX - c.pos.x, b.spotZ - c.pos.z);
    if (d > 0.25 && b.phase === 0) {
      this.steer(c, b.spotX, b.spotZ, Math.max(0.5, Math.min(1.2 * b.speedMul, d * 1.6)), dt);
      // Somebody stands in his place, or as good as: he waits beside him.
      if (this.held(c, b, dt)) [b.spotX, b.spotZ] = [c.pos.x, c.pos.z];
    } else c.heading = moveAngleTowards(c.heading, b.spotYaw, 4 * dt);
  }

  /**
   * Where `c`, stopped at the crossing b.fromNode to b.toNode, waits for his signal (b.spotX, spotZ, facing spotYaw):
   * at the kerb, WAIT_KERB m back from it (or a row behind), as far along it as his line over the crossing is; where he
   * stands if that is not clear.
   */
  private waitSpot(c: Character, b: PedBrain): void {
    const sim = this.sim;
    const walk = sim.world.walk;
    const from = walk.nodes[b.fromNode]!;
    const to = walk.nodes[b.toNode]!;
    const ex = to.x - from.x;
    const ez = to.z - from.z;
    const el = Math.hypot(ex, ez) || 1;
    const ux = ex / el;
    const uz = ez / el;
    b.spotYaw = Math.atan2(ux, uz);
    b.spotX = c.pos.x;
    b.spotZ = c.pos.z;
    let kerb = -1;
    for (let s = 0.25; s <= 4; s += 0.25) {
      if (sim.world.isOnRoad(from.x + ux * s, from.z + uz * s)) {
        kerb = s;
        break;
      }
    }
    if (kerb < 0) return;
    const back = WAIT_KERB + (hash01(sim.seed, SALT_CROSS, c.id, 2) < 0.35 ? WAIT_ROW : 0);
    const along = Math.max(0, kerb - back);
    const x = from.x + ux * along - uz * b.lateral * 0.9;
    const z = from.z + uz * along + ux * b.lateral * 0.9;
    if (!sim.world.isFree(x, z, 0.36) || sim.world.isOnRoad(x, z)) return;
    b.spotX = x;
    b.spotZ = z;
  }

  /**
   * Someone come to a crossing whose walk signal has gone who crosses late at a jog all the same (HURRIER of people,
   * with LATE_SPARE s in hand at JOG before the crossed road's green): true if he goes.
   */
  private crossLate(c: Character, e: WalkEdge): boolean {
    const sim = this.sim;
    const roads = sim.roads;
    if (!roads.nodes[e.roadNode]?.signal || hash01(sim.seed, SALT_CROSS, c.id, 3) >= HURRIER) return false;
    if (roads.signalState(e.roadNode, e.axis!, sim.time) !== 'red') return false;
    const left = roads.signalTimeLeft(e.roadNode, e.axis!, sim.time);
    return left !== null && left >= e.length / JOG + LATE_SPARE;
  }

  /**
   * His walking pace; on a signalised crossing, off the clock, as fast as gets him over (up to JOG) a second and a half
   * before the crossed road's traffic gets its green.
   */
  private pace(c: Character, b: PedBrain): number {
    const sim = this.sim;
    const walkPace = 1.45 * b.speedMul;
    if (b.kestrel === 'hiker') return walkPace * (b.toNode > b.fromNode ? 0.78 : 0.93);
    // (One already hurrying over when a clock starts finishes his crossing as he began it, not slowed to a walk on the
    // road: b.hurry until the far side.)
    if (sim.traffic.onTheClock && !b.hurry) return walkPace;
    const e = sim.world.walk.edge(b.fromNode, b.toNode);
    if (!e || !e.crosswalk || !sim.roads.nodes[e.roadNode]?.signal) return walkPace;
    const roads = sim.roads;
    const left = roads.signalState(e.roadNode, e.axis!, sim.time) === 'red' ? roads.signalTimeLeft(e.roadNode, e.axis!, sim.time) : 0;
    const to = sim.world.walk.nodes[b.toNode]!;
    const rest = Math.hypot(to.x - c.pos.x, to.z - c.pos.z);
    if (left === null) return b.hurry ? JOG : walkPace;
    if (rest / walkPace <= left - 1.5 && !b.hurry) return walkPace;
    b.hurry = true;
    return clamp(rest / Math.max(0.8, left - 1.5), walkPace, JOG);
  }

  private doFlee(c: Character, b: PedBrain, dt: number): void {
    const sim = this.sim;
    const room = sim.world.places.containing(c.pos.x, c.pos.z);
    if (room) {
      // Out by the door first.
      this.steer(c, 2 * room.outside.x - room.door.x, 2 * room.outside.z - room.door.z, 5.6 * b.speedMul, dt);
      this.unstick(c, b, dt);
      return;
    }
    if (b.threat && !b.threat.removed) {
      const tp = b.threat.vehicle ? b.threat.vehicle.pos : b.threat.pos;
      b.threatX = tp.x;
      b.threatZ = tp.z;
    }
    let dx = c.pos.x - b.threatX;
    let dz = c.pos.z - b.threatZ;
    const d = Math.hypot(dx, dz);
    if (d > 1e-3) {
      dx /= d;
      dz /= d;
    } else {
      // The threat is right here (hurt with no known source): turn back the way we came.
      dx = -Math.sin(c.heading);
      dz = -Math.cos(c.heading);
    }
    // Bend the escape direction a little per ped so crowds scatter. Never off a quay, a seawall or a pier into the sea:
    // the direction nearest it (see FLEE_TURNS) whose ground 1.5, 3 and 6 m ahead is dry (1.5 m keeps him from cutting
    // across the water where a coast turns inward, as round Azur Point), and no higher than he can step up
    // (not the side of a deck from the sand). When that way out lies back towards what he runs from (the end of a pier),
    // he is cornered and stays where he is, rather than pace back and forth at the edge. Off dry ground himself, on the
    // wet sand at the water's edge of the beach or wading in its shallows, every way along the beach is as wet as where
    // he stands: a way that leads no lower than that will do there (one that leads higher, in the water), so he runs
    // along the beach or up it, and is never cornered. Already swimming, or with water all round, he makes for the
    // nearest sidewalk instead, to climb out.
    const ang = Math.atan2(dx, dz) + b.lateral * 0.8;
    let tx = c.pos.x;
    let tz = c.pos.z;
    let way = false;
    let cornered = false;
    if (c.state !== 'swimming') {
      const own = sim.world.groundHeight(c.pos.x, c.pos.z);
      // On the wet sand or wading, the lowest ground ahead that will do as well as dry ground: as high as his own on the
      // sand, higher in the water.
      const shore = !dryGround(own) && own >= WATER_Y - SWIM_DEPTH;
      const low = !shore ? Infinity : own < WATER_Y ? own + 0.01 : own - 0.01;
      // On his feet, no higher than he steps up (in the air, cutting a corner of a deck, he may land back on it).
      const high = c.onGround ? own + MAX_STEP : Infinity;
      const open = (g: number) => g <= high && (dryGround(g) || g >= low);
      for (const turn of FLEE_TURNS) {
        const sx = Math.sin(ang + turn);
        const sz = Math.cos(ang + turn);
        let dry = true;
        for (const d of FLEE_PROBES) if (!open(sim.world.groundHeight(c.pos.x + sx * d, c.pos.z + sz * d)) || sim.world.slideAt(c.pos.x + sx * d, c.pos.z + sz * d)) dry = false;
        if (dry) {
          tx = c.pos.x + sx * 6;
          tz = c.pos.z + sz * 6;
          way = true;
          cornered = !shore && Math.abs(turn) > Math.PI / 2;
          break;
        }
      }
    }
    if (!way) {
      const n = sim.world.walk.nodes[sim.world.walk.nearestNode(c.pos.x, c.pos.z)]!;
      tx = n.x;
      tz = n.z;
    }
    if (cornered) c.moveSpeed = 0;
    else {
      this.steer(c, tx, tz, c.staggerHits > 0 && c.meleeComboTimer > 0 ? HURT_RUN : 6.3 * b.speedMul, dt);
      this.unstick(c, b, dt);
    }
    b.modeTimer -= dt;
    if (b.modeTimer <= 0 && d > 28) {
      b.mode = 'wander';
      b.threat = null;
      b.toNode = sim.world.walk.nearestNode(c.pos.x, c.pos.z);
      b.fromNode = b.toNode;
    }
  }

  private doFight(c: Character, b: PedBrain, dt: number): void {
    const sim = this.sim;
    const t = b.target;
    b.modeTimer -= dt;
    if (!t || t.removed || !t.alive || b.modeTimer <= 0 || (t.isPlayer && (sim.players.length > 1 ? !!sim.slotOf(t)?.down : sim.playerDown))) {
      b.target = null;
      if (b.hostile && b.homeX !== 0) {
        b.mode = 'guard';
      } else {
        b.mode = 'wander';
        b.toNode = sim.world.walk.nearestNode(c.pos.x, c.pos.z);
        b.fromNode = b.toNode;
      }
      c.aiming = false;
      c.crouching = false;
      return;
    }
    const tp = t.vehicle ? t.vehicle.pos : t.pos;
    const d = Math.hypot(tp.x - c.pos.x, tp.z - c.pos.z);
    if (d > 60 && !b.hostile) {
      b.modeTimer = 0;
      return;
    }
    const armed = isGun(c.inventory.current);
    c.aiming = false;
    c.crouching = false;
    if (armed) {
      const canSee = d < 38 && sim.world.lineOfSight(c.pos.x, c.pos.y + 1.5, c.pos.z, tp.x, tp.y + 1.2 - (t.vehicle ? 0 : crouchDrop(t)), tp.z);
      if (canSee && d < 30) {
        const yaw = Math.atan2(tp.x - c.pos.x, tp.z - c.pos.z);
        c.moveSpeed = 0;
        sim.combat.holdAim(c, t);
        c.heading = moveAngleTowards(c.heading, yaw, 10 * dt);
        // Don't shoot through a crewmate, or into a van that hides the target: side-step for a clear line. With no way
        // left to step (in a narrow gap between a wall and a bus, say), he fires all the same when the shot itself
        // clears the vehicle in the way, which only the margin kept round it for the spread of his shot reaches (a
        // round of that spread may graze it).
        const spare = (o: Character) => this.allied(c, o);
        const block = sim.combat.inLineOfFire(c, t, spare, true);
        // Low behind a car, he waits there until he is up again.
        const low = sim.combat.keepLow(c, d);
        const side = block && !(low && 'kind' in block) ? this.stepSide(c, b, tp, d) : 0;
        if (!block) b.stepTurned = false;
        if (!block || (side === 0 && !low && 'kind' in block && !sim.combat.inLineOfFire(c, t, spare, true, 0))) sim.combat.npcFire(c, t, b.accuracy);
        else if (side !== 0) {
          c.moveX = (-(tp.z - c.pos.z) / d) * side;
          c.moveZ = ((tp.x - c.pos.x) / d) * side;
          c.moveSpeed = 2.5;
        }
      } else {
        b.stepTurned = false;
        this.steer(c, tp.x, tp.z, 5.8, dt);
        this.unstick(c, b, dt);
      }
    } else {
      if (d > 1.15) {
        this.steer(c, tp.x, tp.z, d > 6 ? 6.2 : 4.5, dt);
        this.unstick(c, b, dt);
      } else {
        c.moveSpeed = 0;
        c.heading = moveAngleTowards(c.heading, Math.atan2(tp.x - c.pos.x, tp.z - c.pos.z), 12 * dt);
        const side = this.elbowRoom(c, t);
        if (side !== 0) {
          c.moveX = (-(tp.z - c.pos.z) / (d || 1)) * side;
          c.moveZ = ((tp.x - c.pos.x) / (d || 1)) * side;
          c.moveSpeed = 1.8;
        }
        // A man on the ground is let up first (and his first moments up do not count, see GET_UP_GRACE).
        if (c.fireCooldown <= 0 && !t.vehicle && t.state !== 'knocked') {
          // An ordinary person shoves first.
          if (c.role === 'civilian' && !b.hostile && !(c.meleeCombo > 0)) sim.combat.shove(c, t);
          else sim.combat.melee(c);
          // (Nor is he a boxer.)
          if (c.role === 'civilian' && !b.hostile) c.fireCooldown += 0.35;
        }
      }
    }
  }

  /**
   * Which way (1 or -1, across his line to `t`) a man fighting `t` with his fists steps round him to be off someone else
   * who does (the one who came to the city first stands): 0 where he has room.
   */
  private elbowRoom(c: Character, t: Character): number {
    for (const o of this.sim.characters) {
      if (o.id >= c.id || o.removed || o.state !== 'normal' || o.brain?.mode !== 'fight' || o.brain.target !== t) continue;
      const ox = c.pos.x - o.pos.x;
      const oz = c.pos.z - o.pos.z;
      if (Math.hypot(ox, oz) > 0.9) continue;
      const across = -(t.pos.z - c.pos.z) * ox + (t.pos.x - c.pos.x) * oz;
      return Math.abs(across) > 0.02 ? Math.sign(across) : c.id % 2 ? 1 : -1;
    }
    return 0;
  }

  /**
   * Which way (1 or -1, across his line to `tp`, `d` m away) a gunman side-steps for a clear line of fire: the way he
   * last went (at first, the way his id picks) while it is open, else back the other way, once (to and fro across a
   * narrow passage would get him nowhere); 0 when there is no way to go. Open is ground at his level 1 m that way,
   * clear of walls, vehicles and the sea.
   */
  private stepSide(c: Character, b: PedBrain, tp: { x: number; z: number }, d: number): number {
    const sim = this.sim;
    const sx = -(tp.z - c.pos.z) / d;
    const sz = (tp.x - c.pos.x) / d;
    const open = (k: number) => {
      const x = c.pos.x + sx * k;
      const z = c.pos.z + sz * k;
      if (!sim.world.isFree(x, z, 0.4) || Math.abs(sim.world.groundHeight(x, z) - c.pos.y) > 0.4) return false;
      for (const v of sim.vehicles) {
        if (v.removed || Math.hypot(v.pos.x - x, v.pos.z - z) > v.halfL + v.halfW + 0.4) continue;
        vehicleObb(v, obb);
        if (circleVsObb(x, z, 0.4, obb, contact)) return false;
      }
      return true;
    };
    const side = b.stepSide || (c.id % 2 === 0 ? 1 : -1);
    if (open(side)) return (b.stepSide = side);
    if (b.stepTurned || !open(-side)) return 0;
    b.stepTurned = true;
    return (b.stepSide = -side);
  }

  private doGuard(c: Character, b: PedBrain, dt: number): void {
    const sim = this.sim;
    // The nearest player is the one a guard watches.
    const slot = sim.players.length > 1 ? sim.nearestPlayer(c.pos.x, c.pos.z) : sim.players[0]!;
    const p = slot.character;
    const pp = slot.pos();
    const dp = Math.hypot(pp.x - c.pos.x, pp.z - c.pos.z);
    if (b.hostile && p.alive && !slot.down && dp < 16 && sim.world.lineOfSight(c.pos.x, c.pos.y + 1.5, c.pos.z, pp.x, pp.y + 1.2, pp.z)) {
      this.fight(c, p);
      return;
    }
    const dh = Math.hypot(b.homeX - c.pos.x, b.homeZ - c.pos.z);
    if (dh > 2.5) this.steer(c, b.homeX, b.homeZ, 1.6, dt);
    else {
      c.moveSpeed = 0;
      c.heading = moveAngleTowards(c.heading, Math.atan2(pp.x - c.pos.x, pp.z - c.pos.z), 1.5 * dt);
    }
  }

  /** True once a ped has been pushing against something for a while without getting on. */
  private held(c: Character, b: PedBrain, dt: number): boolean {
    const moved = Math.hypot(c.pos.x - b.lastX, c.pos.z - b.lastZ);
    b.lastX = c.pos.x;
    b.lastZ = c.pos.z;
    if (c.moveSpeed >= 0.5 && moved < c.moveSpeed * dt * 0.25) b.stuckTimer += dt;
    else b.stuckTimer = Math.max(0, b.stuckTimer - dt);
    if (b.stuckTimer <= 0.8) return false;
    b.stuckTimer = 0;
    return true;
  }

  /**
   * The nearest point from which the way back onto a pavement is clear, and the way there. Someone who ran from a shot or
   * comes from a door can have a bench, a railing or a house between him and his line, and is held by it whichever way along it he goes.
   */
  private wayRound(c: Character): { x: number; z: number } | null {
    const { world } = this.sim;
    const { nodes } = world.walk;
    const { x: x0, z: z0 } = c.pos;
    for (const r of ROUND) for (let k = 0; k < 16; k++) {
      const x = x0 + Math.sin((k * Math.PI) / 8) * r;
      const z = z0 + Math.cos((k * Math.PI) / 8) * r;
      if (!world.isFree(x, z, 0.36) || !this.life.open(x0, z0, x, z)) continue;
      const walkway = world.walk.nearestWalk(x, z, JOIN);
      if (!walkway) continue;
      const [a, q] = [nodes[walkway[0]]!, nodes[walkway[1]]!];
      const [ex, ez] = [q.x - a.x, q.z - a.z];
      const t = clamp(((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez || 1), 0, 1);
      if (this.life.open(x, z, a.x + ex * t, a.z + ez * t)) return { x, z };
    }
    return null;
  }

  /** Whether he is LINE_OFF m or more off the line he walks by, or has none. */
  private offLine(c: Character, b: PedBrain): boolean {
    const { nodes } = this.sim.world.walk;
    const [from, to] = [nodes[b.fromNode], nodes[b.toNode]];
    if (!from || !to || from === to) return true;
    const el = Math.hypot(to.x - from.x, to.z - from.z) || 1;
    return Math.abs(((c.pos.z - from.z) * (to.x - from.x) - (c.pos.x - from.x) * (to.z - from.z)) / el - b.lateral) >= LINE_OFF;
  }

  /** Detects a ped pushing against a wall and nudges its path sideways; `round`: off his pavement, he goes round it. */
  private unstick(c: Character, b: PedBrain, dt: number, round = false): void {
    if (this.held(c, b, dt)) {
      const by = round && b.mode === 'wander' && this.offLine(c, b) ? this.wayRound(c) : null;
      if (by) {
        b.round = { ...by, until: this.sim.time + Math.hypot(by.x - c.pos.x, by.z - c.pos.z) + 3 };
        return;
      }
      b.lateral = clamp(-b.lateral + (this.sim.rng.next() - 0.5) * 2, -1.5, 1.5);
      if (b.mode === 'wander') {
        // Give up on this edge.
        const tmp = b.toNode;
        b.toNode = b.fromNode >= 0 ? b.fromNode : tmp;
        b.fromNode = tmp;
      }
    }
  }
}
