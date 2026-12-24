// Traffic and danger: what the drivers of everyday traffic do about gunfire, explosions, a gun pointed at them, a car
// ramming about and the bodies a fight leaves. Dangers close together make one Zone. Those inside its reach act each by
// his temperament (a hash of his id, so he is the same man every time): out backwards and away, round in the road, past
// it with his foot down, down behind the wheel, or out of the door and off on foot. Those further back turn off, stop
// short or turn round (KeepOut), and no new traffic is made where it is going on. Once it falls quiet the zone closes in
// over CALM_IN s, and the street comes back from the outside.
//
// Runs only while sim.streetCrime.panic is on, from its own random generator.

import { clamp } from '../core/math';
import { Rng } from '../core/rng';
import { hashInts } from '../world/layout';
import { makeBrain } from './brains';
import { DriverAI, type KeepOut } from './driver';
import type { Character, Vehicle } from './entities';
import { arcRoom, Manoeuvre, type ManoeuvreKind, leftOfMiddle } from './panicDriving';
import type { Sim } from './sim';
import { isGun } from './specs';
import type { SimSystem } from './systems';
import { Weave } from './weave';
import { laneDX, laneDZ } from '../world/roads';

/** Dangers this near each other (m) are one zone. */
const MERGE = 40;
/** A shootout's reach (m): drivers this near are in it. One car ramming about, or one body, reaches less far. */
export const GUN_REACH = 38;
const RAM_REACH = 24;
/** How long (s) a zone stays at its full size after the last shot, and then takes to close in to nothing. */
export const QUIET_FOR = 7;
export const CALM_IN = 24;
/** A zone may not wander or go on for ever: it follows the shooting, this share of the way at each shot. */
const FOLLOW = 0.12;
/** Drivers with the zone ahead of them look out for it this far (m) beyond its reach; new traffic keeps this far off. */
const SEEN_FROM = 60;
const NO_SPAWN = 75;
/** This many hard hits by players' cars, within this time (s) and MERGE m, are a car ramming about. */
const RAMS = 2;
const RAM_MEMORY = 12;
/** A gun held on a driver nearer than this (m), for this long (s), frightens him. */
const AIM_RANGE = 22;
const AIM_TIME = 0.35;
/** Fleeing by car: until this far (m) from the zone's edge, for this long (s) at most. */
const FLED = 70;
const FLEE_MAX = 22;
/** One who left his car comes back to it from this near (m), once the zone is this small a share of its size. */
const BACK_FROM = 45;
/** ...or from this near when he can see it from where he stands. */
const BACK_IN_SIGHT = 80;
/**
 * What a fight leaves standing in the road (a car its driver ran from and does not come back to, one whose driver is
 * dead, one wedged for WEDGED s) is cleared away once the street has calmed down, when no player has had it in sight for
 * UNSEEN s or is within CLEAR_NEAR m of it. Where a player is by it or looking at it, its driver comes back for it
 * instead, on foot from a place out of sight FETCH_FROM m off. A car a player has driven stays.
 */
const WEDGED = 20;
const UNSEEN = 4;
const CLEAR_NEAR = 25;
/** Looked for this far (m) beyond the reach of the fight. */
const LEFT_WITHIN = 125;
const FETCH_FROM = [28, 75] as const;
/** Times he sets out for it before it is left where it is. */
const FETCH_GOES = 3;
/** Someone held up trying to flee for this long (s) with the fight still on gets out. */
const TRAPPED = 5;

export type PanicMove = 'reverse' | 'turn' | 'flee' | 'freeze' | 'bail' | 'back' | 'about';

export interface Zone extends KeepOut {
  x: number;
  z: number;
  r: number;
  reach: number;
  since: number;
  last: number;
}

type Temper = 'bold' | 'nervous' | 'timid' | 'panicky';

interface Scare {
  driver: Character;
  car: Vehicle;
  zone: Zone;
  /** When he does the next thing. */
  at: number;
  move: PanicMove | 'notice';
  /** What he has tried already. */
  tried: number;
  since: number;
  /** Held up, moving on (s). */
  held: number;
  honked: number;
}

interface Bailed {
  driver: Character;
  car: Vehicle;
  zone: Zone;
  at: number;
  back: boolean;
}

/** A car a fight left in the road. */
interface Stray {
  car: Vehicle;
  zone: Zone;
  /** Seconds out of every player's sight. */
  unseen: number;
  /** Times its driver has set out to fetch it, and when he may next. */
  goes: number;
  next: number;
}

export class PanicSystem implements SimSystem {
  readonly id = 'panic';
  // Before the vehicle AI runs, so what he decides is what he drives this frame.
  readonly slot = 'afterPlayers' as const;
  readonly zones: Zone[] = [];
  readonly scares = new Map<Character, Scare>();
  readonly bailed: Bailed[] = [];
  readonly strays: Stray[] = [];
  /** Those walking back to their cars, and the door each makes for (PedSystem walks them). */
  readonly returning = new Map<Character, { x: number; z: number }>();
  /** Telemetry: strays cleared away. */
  cleared = 0;
  /** Telemetry: every move begun. */
  readonly counts: Record<PanicMove, number> = { reverse: 0, turn: 0, flee: 0, freeze: 0, bail: 0, back: 0, about: 0 };
  private readonly rng: Rng;
  private readonly rams: Array<{ x: number; z: number; at: number }> = [];
  private readonly aimed = new Map<Character, number>();
  private scan = 0;
  private sirens = 0;

  constructor(private readonly sim: Sim) {
    this.rng = new Rng(((sim.seed * 2654435789) ^ 0x70616e63) >>> 0);
    const on = () => sim.streetCrime.panic;
    sim.events.on('weaponFired', (e) => {
      if (on() && isGun(e.weapon)) this.danger(e.x, e.z, GUN_REACH);
    });
    sim.events.on('explosion', (e) => {
      if (on()) this.danger(e.x, e.z, GUN_REACH + 6);
    });
    sim.events.on('vehicleRammed', (e) => {
      if (!on() || e.deltaV < 3) return;
      const { x, z } = e.vehicle.pos;
      this.rams.push({ x, z, at: sim.time });
      if (this.rams.filter((r) => sim.time - r.at < RAM_MEMORY && Math.hypot(r.x - x, r.z - z) < MERGE).length >= RAMS) this.danger(x, z, RAM_REACH);
    });
    sim.events.on('characterKilled', (e) => {
      // Run over or shot, whoever sees it does not wait to see the next one; the police's own dead come with gunfire.
      if (on() && e.killer?.isPlayer) this.danger(e.victim.pos.x, e.victim.pos.z, RAM_REACH);
    });
  }

  reset(): void {
    this.zones.length = 0;
    this.scares.clear();
    this.bailed.length = 0;
    this.strays.length = 0;
    this.returning.clear();
    this.rams.length = 0;
    this.aimed.clear();
  }

  /** Something frightening at (x, z), felt `reach` m round. */
  danger(x: number, z: number, reach: number): Zone {
    const now = this.sim.time;
    for (const k of this.zones) {
      if (Math.hypot(k.x - x, k.z - z) > MERGE) continue;
      k.x += (x - k.x) * FOLLOW;
      k.z += (z - k.z) * FOLLOW;
      k.reach = Math.max(k.reach, reach);
      k.r = k.reach;
      k.last = now;
      return k;
    }
    const k: Zone = { x, z, r: reach, reach, since: now, last: now };
    this.zones.push(k);
    return k;
  }

  /** Whether no new traffic should start at (x, z), heading (dx, dz): in a fight or on its way into one. */
  closed(x: number, z: number, dx: number, dz: number): boolean {
    for (const k of this.zones) {
      const ex = k.x - x;
      const ez = k.z - z;
      const d = Math.hypot(ex, ez);
      if (d < k.r + NO_SPAWN * (k.r / k.reach) * (ex * dx + ez * dz > 0 ? 1 : 0.4)) return true;
    }
    return false;
  }

  /** Whether he is acting out of fear just now (an angry driver does not get out to fight in a shootout). */
  frightened(c: Character): boolean {
    return this.scares.has(c);
  }

  /** `d` runs from the player whose car has been pushing his: foot down, and through the traffic. */
  chased(d: Character, v: Vehicle, by: Character): void {
    const at = by.vehicle?.pos ?? by.pos;
    this.scare(d, v, { x: at.x, z: at.z, r: 12, reach: 12, since: this.sim.time, last: this.sim.time }, 0);
    this.move(this.scares.get(d)!, 'flee');
  }

  private temper(c: Character): Temper {
    const h = (hashInts(c.id, 0x7e39) >>> 0) % 100;
    return h < 30 ? 'bold' : h < 62 ? 'nervous' : h < 82 ? 'timid' : 'panicky';
  }

  /** Someone in everyday traffic, in his car, whom this system may drive. */
  private everyday(v: Vehicle): Character | null {
    const d = v.driver;
    if (!d || d.isPlayer || !d.alive || d.role !== 'civilian' || v.removed || v.owner !== 'traffic' || v.persistent || v.missionTag !== '' || !v.ai || !v.drivable) return null;
    if (v.ai.policy !== 'traffic' && !this.scares.has(d)) return null;
    for (const p of v.passengers) if (p?.isPlayer) return null;
    return d;
  }

  update(sim: Sim, dt: number): void {
    if (sim.streetCrime.pursuit) {
      this.sirens -= dt;
      if (this.sirens <= 0) {
        this.sirens = 0.25;
        sim.police.tactics.makeWay();
      }
    }
    if (!sim.streetCrime.panic) {
      if (this.zones.length > 0) this.zones.length = 0;
      return;
    }
    this.watchAim(dt);
    if (this.zones.length === 0 && this.scares.size === 0 && this.bailed.length === 0 && this.strays.length === 0) return;
    const now = sim.time;
    while (this.rams.length > 0 && now - this.rams[0]!.at > RAM_MEMORY) this.rams.shift();
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const k = this.zones[i]!;
      const quiet = now - k.last - QUIET_FOR;
      k.r = k.reach * clamp(1 - quiet / CALM_IN, 0, 1);
      if (k.r > 0.5) continue;
      this.zones.splice(i, 1);
      // Over: nobody keeps out of it any more.
      for (const v of sim.vehicles)
        if (v.ai && v.ai.keepOut === k) {
          v.ai.keepOut = null;
          v.ai.replan();
        }
    }
    this.scan -= dt;
    if (this.scan <= 0) {
      this.scan = 0.2;
      this.look();
      this.clearAway(0.2);
    }
    for (const s of [...this.scares.values()]) this.act(s, dt);
    for (let i = this.bailed.length - 1; i >= 0; i--) {
      const b = this.bailed[i]!;
      if (!this.walkBack(b)) continue;
      this.returning.delete(b.driver);
      this.bailed.splice(i, 1);
    }
  }

  /** A player's gun held on someone at the wheel. */
  private watchAim(dt: number): void {
    const sim = this.sim;
    let any = false;
    for (const slot of sim.players) {
      const p = slot.character;
      if (slot.parked || !p.aiming || p.state !== 'normal' || !isGun(p.inventory.current)) continue;
      any = true;
      const o = slot.input.aimOrigin;
      const a = slot.input.aimDir;
      for (const v of sim.vehicles) {
        const dx = v.pos.x - o.x;
        const dz = v.pos.z - o.z;
        if (Math.abs(dx) > AIM_RANGE + 6 || Math.abs(dz) > AIM_RANGE + 6) continue;
        const d = this.everyday(v);
        if (!d || this.scares.has(d)) continue;
        const away = Math.hypot(v.pos.x - p.pos.x, v.pos.z - p.pos.z);
        const l = Math.hypot(dx, dz) || 1;
        const cos = (dx * a.x + dz * a.z) / l / (Math.hypot(a.x, a.z) || 1);
        const seen = away < AIM_RANGE && cos > Math.cos(Math.atan2(v.halfW + 0.3, l)) && sim.world.lineOfSight(p.pos.x, p.pos.y + 1.5, p.pos.z, v.pos.x, v.pos.y + 1.1, v.pos.z);
        if (!seen) {
          this.aimed.delete(d);
          continue;
        }
        const t = (this.aimed.get(d) ?? 0) + dt;
        this.aimed.set(d, t);
        if (t < AIM_TIME) continue;
        this.aimed.delete(d);
        // His own fright, not the street's: a zone no bigger than the two of them, that nobody else keeps out of.
        const reach = away + 6;
        this.scare(d, v, { x: p.pos.x, z: p.pos.z, r: reach, reach, since: sim.time, last: sim.time }, 0.1);
      }
    }
    if (!any && this.aimed.size > 0) this.aimed.clear();
  }

  private scare(d: Character, v: Vehicle, zone: Zone, delay: number): void {
    const now = this.sim.time;
    this.scares.set(d, { driver: d, car: v, zone, at: now + delay, move: 'notice', tried: 0, since: now, held: 0, honked: now + this.rng.range(0.5, 4) });
  }

  /** Who is in a zone now, and who is on his way to one. */
  private look(): void {
    const sim = this.sim;
    for (const v of sim.vehicles) {
      const d = this.everyday(v);
      if (!d || this.scares.has(d)) continue;
      const ai = v.ai!;
      let nearest: Zone | null = null;
      let gap = SEEN_FROM;
      for (const k of this.zones) {
        const g = Math.hypot(v.pos.x - k.x, v.pos.z - k.z) - k.r;
        if (g < gap) {
          gap = g;
          nearest = k;
        }
      }
      if (nearest && gap < 0 && sim.time - nearest.last < QUIET_FOR) {
        // How soon it gets through to him: at once beside it, a moment later at its edge.
        const near = 1 + gap / nearest.r;
        this.scare(d, v, nearest, this.rng.range(0.15, 0.5) + near * this.rng.range(0.2, 1.1));
        continue;
      }
      if (ai.keepOut !== nearest) {
        ai.keepOut = nearest;
        // On his way in: another way, if there is one.
        if (nearest) ai.replan();
      }
      // Stood short of it long enough for him: round, and off the other way (a bus waits).
      const patience = 2.5 + ((hashInts(d.id, 0x51) >>> 0) % 100) / 14;
      if (nearest && ai.heldBack > patience && v.kind !== 'bus' && !ai.manoeuvre) {
        ai.heldBack = 0;
        if (this.rng.chance(0.4)) sim.onHorn(v);
        if (v.spec.class === 'car' && this.begin(v, 'turn', false)) this.counts.about++;
      }
    }
  }

  /** Finds what the fights leave in the road, and has it gone once they are over and nobody is looking. */
  private clearAway(dt: number): void {
    const sim = this.sim;
    const now = sim.time;
    // A police car whose crew is dead or gone is left behind like any other.
    const crewless = (v: Vehicle) => v.occupants().length === 0 && !sim.roadblocks.isParked(v) && !sim.characters.some((c) => !c.removed && c.alive && c.brain?.car === v);
    const inTheWay = (v: Vehicle) =>
      !v.removed && !v.destroyed && !v.usedByPlayer && !v.persistent && v.missionTag === '' && (v.owner === 'traffic' ? !v.driver || !v.driver.alive || v.stuckTime > WEDGED : v.owner === 'police' && crewless(v));
    for (const k of this.zones)
      for (const v of sim.vehicles)
        if (inTheWay(v) && Math.hypot(v.pos.x - k.x, v.pos.z - k.z) < k.reach + LEFT_WITHIN && !this.strays.some((s) => s.car === v)) this.strays.push({ car: v, zone: k, unseen: 0, goes: 0, next: 0 });
    for (let i = this.strays.length - 1; i >= 0; i--) {
      const s = this.strays[i]!;
      const v = s.car;
      if (!inTheWay(v)) {
        this.strays.splice(i, 1);
        continue;
      }
      // Its driver on his way back to it, or somebody getting in.
      const wanted = this.bailed.some((b) => b.car === v) || sim.characters.some((c) => !c.removed && c.enterTarget === v) || v.occupants().some((c) => c.isPlayer);
      const calm = now - s.zone.last > QUIET_FOR + CALM_IN;
      if (wanted || !calm || sim.distToPlayer(v.pos.x, v.pos.z) < CLEAR_NEAR || sim.isVisible(v.pos.x, v.pos.y, v.pos.z)) {
        s.unseen = 0;
        if (!wanted && calm && v.owner === 'traffic' && !v.driver && v.drivable && s.goes < FETCH_GOES && now >= s.next) {
          s.next = now + 1;
          if (this.fetch(s)) s.goes++;
        }
        continue;
      }
      s.unseen += dt;
      if (s.unseen < UNSEEN) continue;
      this.strays.splice(i, 1);
      sim.removeVehicle(v);
      this.cleared++;
    }
  }

  /** Its driver sets out to fetch the car, from a spot on its street that no player sees; false when there is none now. */
  private fetch(s: Stray): boolean {
    const sim = this.sim;
    const v = s.car;
    let c = v.lastDriver && !v.lastDriver.removed ? v.lastDriver : null;
    // Dead, he does not come; in somebody's sight, he is not to be moved.
    if (c && (!c.alive || c.isPlayer || c.role !== 'civilian' || c.vehicle || sim.isVisible(c.pos.x, c.pos.y, c.pos.z))) return false;
    const { lane, s: at } = sim.roads.nearestLane(v.pos.x, v.pos.z);
    const [dx, dz] = [laneDX(lane, at), laneDZ(lane, at)];
    for (let tries = 0; tries < 12; tries++) {
      const along = this.rng.range(FETCH_FROM[0], FETCH_FROM[1]) * (this.rng.chance(0.5) ? 1 : -1);
      const side = (lane.line.width / 2 + 2) * (this.rng.chance(0.5) ? 1 : -1);
      const mid = leftOfMiddle(lane, v.pos.x, v.pos.z);
      const mx = v.pos.x - dz * mid;
      const mz = v.pos.z + dx * mid;
      const x = mx + dx * along + dz * side;
      const z = mz + dz * along - dx * side;
      if (sim.distToPlayer(x, z) < CLEAR_NEAR || sim.isVisible(x, 1, z) || !sim.world.isFree(x, z, 0.5) || !sim.world.lineOfSight(x, 1.2, z, v.pos.x, 1.1, v.pos.z)) continue;
      c ??= sim.spawnCharacter('civilian', x, z);
      c.pos.x = x;
      c.pos.z = z;
      c.pos.y = sim.world.groundHeight(x, z);
      c.state = 'normal';
      c.owner = 'ped';
      c.brain ??= makeBrain('wander');
      c.brain.mode = 'idle';
      c.brain.modeTimer = 1;
      c.brain.toNode = c.brain.fromNode = sim.world.walk.nearestNode(x, z);
      this.bailed.push({ driver: c, car: v, zone: s.zone, at: sim.time, back: false });
      return true;
    }
    return false;
  }

  private begin(v: Vehicle, kind: ManoeuvreKind, hurried: boolean, wait = 0): boolean {
    const m = new Manoeuvre(this.sim, v, kind, hurried, wait);
    v.ai!.manoeuvre = m;
    return true;
  }

  /** What he does next, by his temperament and by what the road leaves him. */
  private decide(s: Scare): void {
    const sim = this.sim;
    const v = s.car;
    const k = s.zone;
    const dx = k.x - v.pos.x;
    const dz = k.z - v.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    const ahead = (Math.sin(v.heading) * dx + Math.cos(v.heading) * dz) / d;
    const temper = this.temper(s.driver);
    const n = s.tried++;
    const bike = v.spec.class !== 'car';
    const long = v.kind === 'bus' || v.spec.length > 7;
    if (n === 0 && temper === 'timid') return this.move(s, 'freeze');
    if (n === 0 && temper === 'panicky' && !long && d < 26 && ahead > -0.2) return this.move(s, 'bail');
    if (n >= 4) return this.move(s, long || bike || sim.time - k.last > QUIET_FOR ? 'freeze' : 'bail');
    if (s.move === 'flee' && !bike && !long) {
      // Hemmed in with his foot down: back out of it, or round.
      return this.move(s, arcRoom(sim, v, 0, -1, 9, false) > 4 ? 'reverse' : n < 3 ? 'turn' : 'bail');
    }
    // It is behind him, or he is level with it: away, forwards.
    if (ahead < 0.25 || (temper === 'bold' && d < 14)) {
      if (arcRoom(sim, v, 0, 1, 7, false) > 5 || n > 1) return this.move(s, 'flee');
      return this.move(s, bike || long ? 'freeze' : n === 0 ? 'turn' : 'reverse');
    }
    if (bike || long) return this.move(s, bike ? 'turn' : n === 0 ? 'reverse' : 'freeze');
    const back = arcRoom(sim, v, 0, -1, 9, false);
    if (temper === 'bold' ? n % 2 === 1 && back > 5 : back > 5 && n % 2 === 0) return this.move(s, 'reverse');
    this.move(s, 'turn');
  }

  private move(s: Scare, move: PanicMove): void {
    const sim = this.sim;
    const v = s.car;
    const ai = v.ai!;
    s.move = move;
    s.at = sim.time;
    s.held = 0;
    this.counts[move]++;
    s.driver.act = move === 'freeze' ? 'duck' : 'none';
    ai.keepOut = null;
    if (move === 'reverse' || move === 'turn') this.begin(v, move, true);
    else if (move === 'freeze') this.begin(v, 'stop', true, this.rng.range(5, 13));
    else if (move === 'bail') this.begin(v, 'stop', true, 0.25);
    else if (move === 'flee') {
      ai.manoeuvre = null;
      ai.setPolicy('flee', this.rng);
      ai.fleeFrom = s.zone;
      if (v.spec.class === 'car' && v.kind !== 'bus') ai.weave = new Weave();
      ai.replan();
    }
  }

  private act(s: Scare, dt: number): void {
    const sim = this.sim;
    const v = s.car;
    const c = s.driver;
    if (c.removed || !c.alive || c.vehicle !== v || v.driver !== c || this.everyday(v) !== c) {
      c.act = 'none';
      this.scares.delete(c);
      return;
    }
    const ai = v.ai!;
    const k = s.zone;
    const now = sim.time;
    const over = now - k.last > QUIET_FOR;
    const away = Math.hypot(v.pos.x - k.x, v.pos.z - k.z);
    if (s.honked < now) {
      s.honked = now + this.rng.range(2.5, 8);
      if (s.move !== 'freeze' && s.move !== 'notice' && v.speed < 6) sim.onHorn(v);
    }
    if (s.move === 'notice') {
      if (now >= s.at) this.decide(s);
      return;
    }
    if (s.move === 'flee') {
      s.held = v.speed < 0.8 ? s.held + dt : Math.max(0, s.held - dt * 2);
      if (away > k.reach + FLED || now - s.at > FLEE_MAX || (over && away > k.reach)) return this.calm(s);
      if (s.held > TRAPPED * 0.5 && away < k.reach) this.decide(s);
      return;
    }
    const m = ai.manoeuvre;
    if (m) return;
    // It is over: what next.
    if (s.move === 'bail') return this.getOut(s);
    if (s.move === 'freeze') {
      if (over || away > k.reach) return this.calm(s);
      s.tried = Math.max(1, Math.min(s.tried, 3));
      c.act = 'none';
      return this.decide(s);
    }
    if (over || away > k.reach + 12) {
      if (s.move === 'reverse' && !over) return this.move(s, 'turn');
      return this.calm(s, !over);
    }
    // Backed off or come round: away, if that is the way he faces now.
    const facing = (Math.sin(v.heading) * (k.x - v.pos.x) + Math.cos(v.heading) * (k.z - v.pos.z)) / (away || 1);
    if (facing < 0.2) return this.move(s, 'flee');
    this.decide(s);
  }

  /** He drives on as he did before. */
  private calm(s: Scare, wary = false): void {
    const ai = s.car.ai!;
    s.driver.act = 'none';
    this.scares.delete(s.driver);
    ai.fleeFrom = null;
    if (ai.policy === 'flee') ai.setPolicy('traffic', this.rng);
    // (A fright of his own, a gun held on him, is no place the street keeps out of.)
    if (wary && this.zones.includes(s.zone)) ai.keepOut = s.zone;
    ai.replan();
  }

  /** Out of the door on the side away from it and off on foot, the door left open. */
  private getOut(s: Scare): void {
    const sim = this.sim;
    const c = s.driver;
    const v = s.car;
    this.scares.delete(c);
    c.act = 'none';
    leaveCar(sim, c, v);
    v.doorOpen = true;
    sim.peds.flee(c, s.zone.x, s.zone.z, null);
    this.bailed.push({ driver: c, car: v, zone: s.zone, at: sim.time, back: false });
  }

  /** He comes back for his car once it is quiet, if he has not run too far; true when that is settled. */
  private walkBack(b: Bailed): boolean {
    const sim = this.sim;
    const c = b.driver;
    const v = b.car;
    const brain = c.brain;
    if (c.removed || !c.alive || !brain || c.vehicle || v.removed || !v.drivable || v.driver || v.usedByPlayer || v.occupants().length > 0) return true;
    if (sim.time - b.zone.last < QUIET_FOR + CALM_IN * 0.4 || brain.mode === 'flee' || brain.mode === 'cower') return sim.time - b.at > 120;
    const x = v.pos.x + Math.cos(v.heading) * (v.halfW + 0.6);
    const z = v.pos.z - Math.sin(v.heading) * (v.halfW + 0.6);
    const dx = x - c.pos.x;
    const dz = z - c.pos.z;
    const d = Math.hypot(dx, dz);
    if (!b.back) {
      if (d > BACK_FROM && (d > BACK_IN_SIGHT || !sim.world.lineOfSight(c.pos.x, c.pos.y + 1.5, c.pos.z, v.pos.x, v.pos.y + 1.1, v.pos.z))) return true;
      b.back = true;
      this.counts.back++;
      b.at = sim.time;
    }
    if (c.state !== 'normal' || (brain.mode !== 'idle' && brain.mode !== 'wander') || sim.time - b.at > 30) return true;
    if (d > 1) {
      brain.mode = 'idle';
      brain.modeTimer = 1;
      this.returning.set(c, { x, z });
      return false;
    }
    sim.seat(c, v, 0);
    c.owner = 'traffic';
    v.owner = 'traffic';
    v.doorOpen = false;
    v.controls.handbrake = false;
    v.ai = new DriverAI(sim, v, 'traffic', this.rng);
    return true;
  }
}

/** Puts `c`, at the wheel of `v`, on his feet on the road beside his door, a pedestrian from now on. */
export function leaveCar(sim: Sim, c: Character, v: Vehicle): void {
  sim.unseat(c);
  const sx = Math.cos(v.heading);
  const sz = -Math.sin(v.heading);
  const spot = sim.world.findFreeSpot(v.pos.x + sx * (v.halfW + 0.7), v.pos.z + sz * (v.halfW + 0.7), 0.4, 5) ?? { x: v.pos.x + sx * 2, z: v.pos.z + sz * 2 };
  c.pos.x = spot.x;
  c.pos.z = spot.z;
  c.pos.y = sim.world.groundHeight(spot.x, spot.z);
  c.state = 'normal';
  c.heading = v.heading;
  c.owner = 'ped';
  if (!c.brain) {
    c.brain = makeBrain('wander');
    c.brain.speedMul = 1;
  }
  c.brain.toNode = sim.world.walk.nearestNode(c.pos.x, c.pos.z);
  c.brain.fromNode = c.brain.toNode;
}
