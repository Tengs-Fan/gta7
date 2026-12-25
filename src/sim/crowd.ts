// People on foot and what goes on round them. Two things:
//
// Room: someone walking sees who is in his way 3 to 8 m ahead and goes by on one side of him, on the pavement, looking
// at a player who stands there; one a player is about to run into steps out of his way; one he has walked into says so.
// (PedSystem.steer asks `course` for the way round and `giveWay` for the step aside.)
//
// Trouble: a shot, a blast, a body, a burning or burnt-out car is a Scene. Each who sees it does what he would do (a
// hash of his id and the scene, so not all alike) when he has taken it in (nor all at once): runs, each his own way,
// crouches, stares and then runs, films it, rings for help, kneels by someone lying there, or walks on with a look. They
// keep back from a fire, and nobody strolls through one.
//
// Runs only while sim.streetCrime.crowd is on, and not while a clock runs (TrafficSystem.onTheClock: a run's medals and a
// countdown are set on streets of people who only walk). Everything here comes from hashes, not from a random stream.

import { clamp, moveAngleTowards } from '../core/math';
import { hashInts } from '../world/layout';
import type { PedBrain } from './brains';
import type { Character, CharacterAct, Vehicle } from './entities';
import type { Sim } from './sim';
import type { SimSystem } from './systems';

/** He minds people this far (m) ahead, a player further, and who he will meet within this long (s). */
const SEE = 5.5;
const SEE_PLAYER = 8;
const MEET = 3.4;
/** The room (m, middle to middle) he leaves someone he passes: another walker (who gives as much), a player. */
const ROOM = 1.05;
const ROOM_PLAYER = 1.3;
/** He looks where he is going this often (s). */
const GLANCE = 0.1;
/** Seconds he keeps to the side he has chosen. */
const KEEP_SIDE = 1.6;
/** Someone in the way of a player on foot faster than RUSH m/s, due within RUSH_TIME s, steps aside for STEP_TIME s. */
const RUSH = 3;
const RUSH_TIME = 0.75;
const RUSH_WIDTH = 0.85;
const STEP_TIME = 0.42;
const STEP_SPEED = 2.7;
/** Walked into, he has something to say, once in BUMP_AGAIN s, and stands looking after the player for BUMP_STAND s. */
const BUMP_AGAIN = 5;
const BUMP_STAND = 1.5;
/** A brave one walked into this often within BUMP_MEMORY s puts his fists up. */
const BUMP_ENOUGH = 3;
const BUMP_MEMORY = 25;

/** What there is to see, how near (m) people go to it, from how far they notice it, and how many stop for it. */
export type SceneKind = 'shots' | 'body' | 'fire' | 'wreck';
const KEEP: Record<SceneKind, number> = { shots: 27, body: 2.6, fire: 12, wreck: 8 };
const NOTICE: Record<SceneKind, number> = { shots: 0, body: 22, fire: 45, wreck: 42 };
const STOP: Record<SceneKind, number> = { shots: 9, body: 6, fire: 10, wreck: 10 };
/** Shots are one scene within this far (m) of each other, and over this long (s) after the last. */
const SAME = 30;
const SHOTS_FOR = 12;
/** Nobody gathers round a body until it has been quiet near it this long (s). */
const HUSH = 7;
/** A wreck is news for this long (s); somebody lying there as long as he lies there. */
const NEWS = 100;
/** A car left standing in this condition or worse smokes for all to see (the renderer begins at 0.45). */
const SMOKING = 0.3;
const HELP_NEAR = 16;
/** Going over to look he stands no nearer than this (m) to anyone else who does, and tries these ways round (rad) off his own. */
const ELBOWS = 0.95;
const ROUND = [0, 0.25, -0.25, 0.5, -0.5, 0.8, -0.8, 1.1, -1.1] as const;
/** He gives up getting there after this long (s). */
const GO_OVER = 22;

export interface Scene {
  id: number;
  kind: SceneKind;
  x: number;
  z: number;
  since: number;
  /** The last shot, or when he was killed before people's eyes: nobody goes near for HUSH s after it. */
  last: number;
  body: Character | null;
  car: Vehicle | null;
  /** Who has made up his mind about it. */
  readonly minds: Set<number>;
  helper: Character | null;
  /** Somebody has rung for help. */
  called: boolean;
}

export type Doing = 'flee' | 'cower' | 'freeze' | 'film' | 'gawk' | 'call' | 'help' | 'hurry' | 'on';

interface Watch {
  scene: Scene;
  doing: Doing;
  /** Until when. */
  until: number;
  /** His own distance to keep (m). */
  keep: number;
  /** Which way he runs when he does, off the straight line away. */
  threat: Character | null;
  /** Where he goes over to look from, and how long (s) he stays there once he has got to it (null: he has, or stands where he was). */
  spot: { x: number; z: number } | null;
  stay: number;
}

interface Mind {
  who: Character;
  scene: Scene;
  doing: Doing;
  at: number;
  threat: Character | null;
}

const ACT: Partial<Record<Doing, CharacterAct>> = { film: 'film', gawk: 'gawk', freeze: 'gawk', call: 'call', help: 'help' };

function chance(...xs: number[]): number {
  return (hashInts(...xs) >>> 0) / 4294967296;
}

/** Picks by shares that add up to 1. */
function pick<T>(h: number, shares: ReadonlyArray<readonly [T, number]>): T {
  let k = h;
  for (const [what, share] of shares) if ((k -= share) < 0) return what;
  return shares[shares.length - 1]![0];
}

const SALT = 0x63726f77;

export class CrowdSystem implements SimSystem {
  readonly id = 'crowd';
  readonly slot = 'afterPlayers' as const;
  readonly scenes: Scene[] = [];
  readonly watching = new Map<Character, Watch>();
  private minds: Mind[] = [];
  private readonly walkers: Character[] = [];
  private readonly bumps = new Map<Character, { at: number; since: number; times: number }>();
  private scan = 0;
  private ids = 0;
  /** Telemetry: what people have done. */
  readonly counts: Record<Doing, number> = { flee: 0, cower: 0, freeze: 0, film: 0, gawk: 0, call: 0, help: 0, hurry: 0, on: 0 };

  constructor(private readonly sim: Sim) {
  }

  get on(): boolean {
    return this.sim.streetCrime.crowd && !this.sim.traffic.onTheClock;
  }

  reset(): void {
    this.scenes.length = 0;
    this.minds.length = 0;
    this.watching.clear();
    this.bumps.clear();
  }

  // ---------------------------------------------------------------------------
  // Room

  /**
   * The way `c` goes for (ux, uz) at `speed`: the angle (rad) off it that takes him round whoever he would walk into, in
   * brain.aside; his pace comes back (0: he waits for the way to clear).
   */
  course(c: Character, b: PedBrain, ux: number, uz: number, speed: number, dt: number): number {
    b.glance -= dt;
    if (b.glance <= 0) {
      b.glance += GLANCE;
      if (b.glance <= 0) b.glance = GLANCE * (0.5 + chance(SALT, c.id) * 0.5);
      this.look(c, b, ux, uz, speed);
    }
    b.aside += clamp(b.asideTo - b.aside, -5 * dt, 5 * dt);
    if (Math.abs(b.aside) < 0.01 && b.asideTo === 0) b.aside = 0;
    return b.waits ? 0 : speed;
  }

  private look(c: Character, b: PedBrain, ux: number, uz: number, speed: number): void {
    const sim = this.sim;
    b.asideTo = 0;
    b.waits = false;
    c.regard = null;
    let soonest = MEET;
    let who: Character | null = null;
    let ahead = 0;
    let off = 0;
    for (const o of this.walkers) {
      // (Not round the one he is out with, who goes as he goes.)
      if (o === c || o.removed || o.id === b.mate || o.brain?.mate === c.id) continue;
      const dx = o.pos.x - c.pos.x;
      const dz = o.pos.z - c.pos.z;
      const see = o.isPlayer ? SEE_PLAYER : SEE;
      const a = dx * ux + dz * uz;
      if (a < 0.1 || a > see || Math.abs(o.pos.y - c.pos.y) > 1.2) continue;
      // To his left (uz, -ux).
      const s = dx * uz - dz * ux;
      if (Math.abs(s) > 4) continue;
      if (o.isPlayer && Math.abs(s) < 2.4 && a < 5.5 && o.state === 'normal') c.regard = o;
      const closing = speed - (o.vel.x * ux + o.vel.z * uz);
      if (closing < 0.2) continue;
      const t = Math.max(0, a - 0.5) / closing;
      if (t > soonest) continue;
      const lat = s + (o.vel.x * uz - o.vel.z * ux) * t;
      if (Math.abs(lat) >= (o.isPlayer ? ROOM_PLAYER : ROOM)) continue;
      soonest = t;
      who = o;
      ahead = a;
      off = lat;
    }
    if (!who) return;
    const room = who.isPlayer ? ROOM_PLAYER : ROOM;
    // By the side he is on already; dead ahead, each keeps right (-1), and so they pass.
    const keeps = b.passing === who.id && sim.time < b.sideUntil;
    const over = !!sim.world.walk.edge(b.fromNode, b.toNode)?.crosswalk;
    const first = keeps ? b.side : Math.abs(off) > 0.25 ? -Math.sign(off) : -1;
    for (const way of [first, -first]) {
      const shift = room + off * way;
      const angle = Math.atan2(Math.max(0.15, shift), Math.max(0.55, ahead - 0.35));
      const turn = clamp(angle, 0, 1.25) * way;
      if (!this.clear(c, ux, uz, turn, Math.min(1.8, Math.max(0.9, ahead)), over)) continue;
      b.asideTo = turn;
      if (b.passing !== who.id || b.side !== way) b.sideUntil = sim.time + KEEP_SIDE;
      b.passing = who.id;
      b.side = way;
      return;
    }
    // No room on either side: he stops short of him. Of two who stop for each other the elder (by id) goes on.
    if (ahead < 1.6 && !(who.brain?.waits && c.id < who.id)) b.waits = true;
  }

  /** Whether he can walk `far` m at `turn` rad to the left of (ux, uz): clear of walls and water, and on the pavement if he is and is not crossing (`over`). */
  private clear(c: Character, ux: number, uz: number, turn: number, far: number, over: boolean): boolean {
    const world = this.sim.world;
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    const x = c.pos.x + (ux * cos + uz * sin) * far;
    const z = c.pos.z + (uz * cos - ux * sin) * far;
    return world.isFree(x, z, 0.32) && (over || world.isOnRoad(c.pos.x, c.pos.z) || !world.isOnRoad(x, z));
  }

  /** Out of the way of a player running at him, whatever he was doing; true while he steps. */
  giveWay(c: Character, b: PedBrain, dt: number): boolean {
    if (b.step > 0) {
      b.step -= dt;
      c.moveX = b.dodgeX;
      c.moveZ = b.dodgeZ;
      c.moveSpeed = STEP_SPEED;
      const p = c.regard;
      if (p) c.heading = moveAngleTowards(c.heading, Math.atan2(p.pos.x - c.pos.x, p.pos.z - c.pos.z), 6 * dt);
      return true;
    }
    const m = b.mode;
    if (m !== 'wander' && m !== 'idle' && m !== 'chat' && m !== 'browse' && m !== 'cross' && m !== 'watch') return false;
    if (b.angryCar || this.sim.panic.returning.has(c) || this.watching.get(c)?.doing === 'help') return false;
    for (const s of this.sim.players) {
      const p = s.character;
      if (s.parked || p.state !== 'normal') continue;
      const v = Math.hypot(p.vel.x, p.vel.z);
      if (v < RUSH) continue;
      const ux = p.vel.x / v;
      const uz = p.vel.z / v;
      const dx = c.pos.x - p.pos.x;
      const dz = c.pos.z - p.pos.z;
      const a = dx * ux + dz * uz;
      if (a < 0 || a > 0.7 + v * RUSH_TIME || Math.abs(c.pos.y - p.pos.y) > 1) continue;
      const off = dx * uz - dz * ux;
      if (Math.abs(off) > RUSH_WIDTH) continue;
      const side = Math.abs(off) > 0.12 ? Math.sign(off) : c.id % 2 ? 1 : -1;
      for (const way of [side, -side]) {
        const nx = uz * way;
        const nz = -ux * way;
        if (!this.clear(c, nx, nz, 0, 1.1, false)) continue;
        b.dodgeX = nx;
        b.dodgeZ = nz;
        b.step = STEP_TIME;
        c.regard = p;
        return this.giveWay(c, b, dt);
      }
    }
    return false;
  }

  /** Those a player walks into: a word, a look after him, and once too often, fists. */
  private bumped(): void {
    const sim = this.sim;
    for (const s of sim.players) {
      const p = s.character;
      if (s.parked || p.state !== 'normal' || Math.hypot(p.vel.x, p.vel.z) < 1.5) continue;
      for (const c of this.walkers) {
        const b = c.brain;
        if (!b || c.isLaw || c.role !== 'civilian' || c.state !== 'normal' || c.missionTag !== '' || c.persistent || c.contact) continue;
        const dx = c.pos.x - p.pos.x;
        const dz = c.pos.z - p.pos.z;
        if (dx * dx + dz * dz > 0.74 * 0.74 || Math.abs(c.pos.y - p.pos.y) > 1) continue;
        if (p.vel.x * dx + p.vel.z * dz < 0.8) continue;
        const m = b.mode;
        if (m !== 'wander' && m !== 'idle' && m !== 'chat' && m !== 'browse' && m !== 'cross' && m !== 'watch') continue;
        const was = this.bumps.get(c);
        if (was && sim.time - was.at < BUMP_AGAIN) continue;
        const kept = was && sim.time - was.since < BUMP_MEMORY ? was : { at: 0, since: sim.time, times: 0 };
        kept.at = sim.time;
        kept.times++;
        this.bumps.set(c, kept);
        c.regard = p;
        sim.events.emit('pedBumped', { x: c.pos.x, y: c.pos.y + 1.6, z: c.pos.z, who: c.id });
        if (b.brave && kept.times >= BUMP_ENOUGH) sim.peds.fight(c, p);
        else if (m === 'wander') {
          b.mode = 'idle';
          b.modeTimer = BUMP_STAND;
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Trouble

  private scene(kind: SceneKind, x: number, z: number, body: Character | null, car: Vehicle | null): Scene {
    const s: Scene = { id: ++this.ids, kind, x, z, since: this.sim.time, last: kind === 'shots' ? this.sim.time : -Infinity, body, car, minds: new Set(), helper: null, called: false };
    this.scenes.push(s);
    return s;
  }

  /** The shooting (or blast) going on round (x, z). */
  private shots(x: number, z: number): Scene {
    const s = this.scenes.find((s) => s.kind === 'shots' && Math.hypot(s.x - x, s.z - z) < SAME) ?? this.scene('shots', x, z, null, null);
    s.last = this.sim.time;
    return s;
  }

  /** `victim` has died: there is a body, and, if they saw who did it, someone to run from. */
  body(victim: Character, killer: Character | null): void {
    if (!this.on) return;
    const s = this.scene('body', victim.pos.x, victim.pos.z, victim, null);
    if (killer) s.last = this.sim.time;
  }

  /**
   * `c` hears a shot or a blast at (x, z), or sees `victim` killed there: what he does about it, and when he has taken it
   * in. (PedSystem.onViolence, for those who would all run at once without it.)
   */
  hears(c: Character, x: number, z: number, attacker: Character | null, victim: Character | null): void {
    const sim = this.sim;
    const s = victim ? this.scenes.find((s) => s.body === victim) : this.shots(x, z);
    // Someone who drops dead with nobody by him is something to look at (survey), not to run from.
    if (!s || (victim && !attacker)) return;
    const d = Math.hypot(c.pos.x - x, c.pos.z - z);
    const w = this.watching.get(c);
    const h = chance(sim.seed, SALT, c.id, s.id);
    // Seen enough: a shot nearer than he likes, or one more than his nerves stand.
    if (w && w.scene.kind === 'shots') {
      if (d > 19 && chance(SALT, c.id, Math.floor(sim.time * 2)) > 0.12) return;
    } else if (s.minds.has(c.id) && c.brain!.mode !== 'wander' && c.brain!.mode !== 'idle' && !w) return;
    else if (this.minds.some((m) => m.who === c)) return;
    const again = s.minds.has(c.id);
    s.minds.add(c.id);
    const doing: Doing = again
      ? 'flee'
      : d < 12
        ? pick(h, [['flee', 0.72], ['cower', 0.28]] as const)
        : d < 26
          ? pick(h, [['flee', 0.6], ['cower', 0.15], ['freeze', 0.25]] as const)
          : pick(h, [['flee', 0.36], ['gawk', 0.24], ['film', 0.2], ['hurry', 0.14], ['freeze', 0.06]] as const);
    const r = chance(sim.seed, SALT, c.id, s.id, 1);
    const wait = d < 12 ? 0.05 + r * 0.35 : d < 26 ? 0.15 + r * 0.8 : 0.3 + r * 1.6;
    this.minds.push({ who: c, scene: s, doing, at: sim.time + wait, threat: attacker });
  }

  /** Keep new bystanders out of the same danger zone that cleared the pavement. */
  clearAt(x: number, z: number): boolean {
    for (const s of this.scenes) if (Math.hypot(s.x - x, s.z - z) < KEEP[s.kind]) return false;
    return true;
  }

  /** Whether the way from where `c` is towards (tx, tz) runs into a scene people keep out of: he turns back there. */
  bars(c: Character, tx: number, tz: number): boolean {
    for (const s of this.scenes) {
      if (s.kind === 'body') continue;
      const near = s.kind === 'shots' ? 22 : KEEP[s.kind] - 2;
      const d = Math.hypot(c.pos.x - s.x, c.pos.z - s.z);
      if (d > near + 3) continue;
      const l = Math.hypot(tx - c.pos.x, tz - c.pos.z);
      if (l < 0.1) continue;
      // Straight at it, and not merely past it on the far side.
      if (((s.x - c.pos.x) * (tx - c.pos.x) + (s.z - c.pos.z) * (tz - c.pos.z)) / (l * Math.max(d, 0.1)) > 0.3) return true;
    }
    return false;
  }

  update(sim: Sim, dt: number): void {
    if (!sim.streetCrime.crowd) return;
    this.walkers.length = 0;
    for (const c of sim.characters) if (!c.removed && c.alive && c.onFoot && c.state === 'normal') this.walkers.push(c);
    if (!this.on) {
      if (this.scenes.length > 0 || this.watching.size > 0) {
        for (const c of [...this.watching.keys()]) this.leave(c);
        this.reset();
      }
      return;
    }
    this.bumped();
    this.scan -= dt;
    if (this.scan <= 0) {
      this.scan = 0.25;
      this.survey();
    }
    for (const m of this.minds) if (sim.time >= m.at) this.act(m);
    this.minds = this.minds.filter((m) => sim.time < m.at);
    // Whatever else has got hold of someone watching (gunfire, a car, a fight), he watches no more.
    for (const [c, w] of this.watching) if (c.removed || !c.alive || c.state !== 'normal' || c.brain?.mode !== 'watch' || !this.scenes.includes(w.scene)) this.leave(c);
  }

  private leave(c: Character): void {
    const w = this.watching.get(c);
    if (!w) return;
    this.watching.delete(c);
    c.act = 'none';
    if (w.scene.helper === c) w.scene.helper = null;
    const b = c.brain;
    if (b?.mode === 'watch') {
      b.mode = 'wander';
      b.toNode = this.sim.world.walk.nearestNode(c.pos.x, c.pos.z);
      b.fromNode = b.toNode;
    }
  }

  /** What there is to see, and who sees it. */
  private survey(): void {
    const sim = this.sim;
    for (const v of sim.vehicles) {
      if (v.removed || v.inWater || v.persistent) continue;
      const kind = v.burning ? 'fire' : v.destroyed || (v.condition < SMOKING && !v.driver) ? 'wreck' : null;
      if (!kind) continue;
      let s = this.scenes.find((s) => s.car === v);
      if (!s) s = this.scene(kind, v.pos.x, v.pos.z, null, v);
      // A burnt-out shell goes on burning a while.
      s.kind = v.burning || (v.destroyed && v.wreckTime < 25) ? 'fire' : 'wreck';
      s.x = v.pos.x;
      s.z = v.pos.z;
    }
    for (let i = this.scenes.length - 1; i >= 0; i--) {
      const s = this.scenes[i]!;
      const over =
        s.kind === 'shots'
          ? sim.time - s.last > SHOTS_FOR
          : sim.time - s.since > NEWS || (s.car !== null && s.car.removed) || (s.body !== null && (s.body.removed || (s.body.alive && s.body.state === 'normal')));
      if (over) this.scenes.splice(i, 1);
    }
    const shooting = this.scenes.filter((s) => s.kind === 'shots' && sim.time - s.last < HUSH);
    for (const s of this.scenes) {
      if (s.kind === 'shots') continue;
      if (s.kind === 'body' && sim.time - s.last < HUSH) continue;
      if (s.kind === 'body' && shooting.some((o) => Math.hypot(o.x - s.x, o.z - s.z) < 45)) continue;
      let here = 0;
      for (const w of this.watching.values()) if (w.scene === s) here++;
      for (const m of this.minds) if (m.scene === s && m.doing !== 'on' && m.doing !== 'hurry') here++;
      for (const c of this.walkers) {
        const b = c.brain;
        if (!b || s.minds.has(c.id) || (b.mode !== 'wander' && b.mode !== 'idle' && b.mode !== 'chat' && b.mode !== 'browse') || !sim.peds.life.eligible(c, b)) continue;
        const d = Math.hypot(c.pos.x - s.x, c.pos.z - s.z);
        // He stops at his own distance, or where he is nearest it on his way.
        if (d > NOTICE[s.kind] || sim.world.isOnRoad(c.pos.x, c.pos.z)) continue;
        if (!sim.world.lineOfSight(c.pos.x, c.pos.y + 1.6, c.pos.z, s.x, sim.world.groundHeight(s.x, s.z) + 1, s.z)) continue;
        const mine = this.own(c, s);
        const leaving = (s.x - c.pos.x) * c.vel.x + (s.z - c.pos.z) * c.vel.z < 0.1;
        if (d > mine + 3 && !leaving) continue;
        s.minds.add(c.id);
        const h = chance(sim.seed, SALT, c.id, s.id);
        const full = here >= STOP[s.kind];
        let doing: Doing = full ? 'on' : pick(h, [['gawk', 0.36], ['film', 0.27], ['call', 0.12], ['hurry', 0.08], ['on', 0.17]] as const);
        if (s.kind === 'body' && !s.helper && d < HELP_NEAR && !this.menaced(s) && (h < 0.4 || here >= 2)) doing = 'help';
        if (doing === 'call' && s.called) doing = 'gawk';
        // Someone rings within the first few: a fire nobody reports is the odd thing.
        if (!s.called && here >= 2 && doing !== 'help' && !full) doing = 'call';
        if (doing === 'call') s.called = true;
        if (doing === 'help') s.helper = c;
        if (doing !== 'on' && doing !== 'hurry') here++;
        this.minds.push({ who: c, scene: s, doing, at: sim.time + 0.2 + chance(sim.seed, SALT, c.id, s.id, 1) * 1.8, threat: null });
      }
    }
  }

  /** The distance (m) `c` keeps from `s`. */
  private own(c: Character, s: Scene): number {
    return KEEP[s.kind] + chance(SALT, c.id, s.id, 2) * (s.kind === 'body' ? 1.8 : 6);
  }

  /** A player with a gun out near someone lying there: nobody kneels down beside him. */
  private menaced(s: Scene): boolean {
    return this.sim.players.some((p) => !p.parked && p.character.alive && Math.hypot(p.character.pos.x - s.x, p.character.pos.z - s.z) < 14 && p.character.inventory.current !== 'fists');
  }

  /** He has taken it in: he does it. */
  private act(m: Mind): void {
    const sim = this.sim;
    const c = m.who;
    const b = c.brain;
    const was = b?.mode;
    const free = !!b && !c.removed && c.alive && c.state === 'normal' && (was === 'wander' || was === 'idle' || was === 'cross' || was === 'sit' || was === 'chat' || was === 'browse' || was === 'watch' || (was === 'cower' && m.doing === 'flee'));
    if (!free) {
      if (m.scene.helper === c) m.scene.helper = null;
      return;
    }
    this.counts[m.doing]++;
    const s = m.scene;
    const h = chance(sim.seed, SALT, c.id, s.id, 3);
    switch (m.doing) {
      case 'flee':
        this.run(c, s, m.threat);
        return;
      case 'cower':
        b.mode = 'cower';
        b.modeTimer = 2 + h * 4;
        return;
      case 'hurry':
        // On his way, quicker, and not that way.
        if (was === 'idle' || was === 'chat' || was === 'browse') b.mode = 'wander';
        b.speedMul = Math.min(1.6, b.speedMul * 1.4);
        c.regard = null;
        return;
      case 'on':
        return;
      default: {
        b.mode = 'watch';
        const long = m.doing === 'freeze' ? 0.8 + h * 1.6 : m.doing === 'help' ? 18 + h * 14 : s.kind === 'shots' ? 5 + h * 8 : s.car ? 14 + h * 26 : 10 + h * 20;
        const spot = s.car ? this.place(c, s) : null;
        this.watching.set(c, { scene: s, doing: m.doing, until: sim.time + (spot ? GO_OVER : long), keep: this.own(c, s), threat: m.threat, spot, stay: long });
      }
    }
  }

  /**
   * Where `c` goes to look at `s` from: at his own distance from it, on his side and off the road, beside the others who
   * look on; null if he stands well already or cannot walk there straight.
   */
  private place(c: Character, s: Scene): { x: number; z: number } | null {
    const world = this.sim.world;
    const keep = this.own(c, s);
    const from = Math.atan2(c.pos.x - s.x, c.pos.z - s.z);
    if (Math.hypot(c.pos.x - s.x, c.pos.z - s.z) < keep + 2) return null;
    for (const round of ROUND) {
      const x = s.x + Math.sin(from + round) * keep;
      const z = s.z + Math.cos(from + round) * keep;
      if (world.isOnRoad(x, z) || !world.isFree(x, z, 0.4)) continue;
      if ([...this.watching.values()].some((w) => w.scene === s && w.spot && Math.hypot(w.spot.x - x, w.spot.z - z) < ELBOWS)) continue;
      if (this.walkers.some((o) => o !== c && o.speed < 0.3 && Math.hypot(o.pos.x - x, o.pos.z - z) < ELBOWS)) continue;
      const dx = x - c.pos.x;
      const dz = z - c.pos.z;
      const n = Math.ceil(Math.hypot(dx, dz) / 1.2);
      let open = true;
      for (let k = 1; k < n && open; k++) open = world.isFree(c.pos.x + (dx * k) / n, c.pos.z + (dz * k) / n, 0.35) && !world.isOnRoad(c.pos.x + (dx * k) / n, c.pos.z + (dz * k) / n);
      if (open) return { x, z };
    }
    return null;
  }

  /** Away from it, each his own way. */
  private run(c: Character, s: Scene, threat: Character | null): void {
    this.sim.peds.flee(c, threat ? threat.pos.x : s.x, threat ? threat.pos.z : s.z, threat);
    c.brain!.lateral = (chance(SALT, c.id, s.id, 4) - 0.5) * 3.2;
  }

  /** Someone stopped for what there is to see (PedSystem.think, mode 'watch'). */
  watch(c: Character, b: PedBrain, dt: number): void {
    const sim = this.sim;
    const w = this.watching.get(c);
    if (!w) {
      b.mode = 'wander';
      return;
    }
    const s = w.scene;
    if (sim.time >= w.until) {
      this.leave(c);
      if (w.doing === 'freeze') this.run(c, s, w.threat);
      return;
    }
    const dx = s.x - c.pos.x;
    const dz = s.z - c.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    const yaw = Math.atan2(dx, dz);
    c.moveSpeed = 0;
    if (w.doing === 'help' && s.body) {
      if (this.menaced(s)) {
        this.leave(c);
        this.run(c, s, null);
        return;
      }
      const bx = s.body.pos.x - c.pos.x;
      const bz = s.body.pos.z - c.pos.z;
      const l = Math.hypot(bx, bz);
      if (l > 0.95) {
        c.act = 'none';
        sim.peds.steerTo(c, s.body.pos.x, s.body.pos.z, l > 4 ? 3.2 : 1.6, dt);
        // He cannot get to him: he looks on from there.
        if ((w.keep -= dt * 0.5) < -4) w.doing = 'gawk';
      } else {
        c.heading = moveAngleTowards(c.heading, Math.atan2(bx, bz), 6 * dt);
        c.act = 'help';
      }
      return;
    }
    if (w.spot) {
      c.act = 'none';
      if (sim.peds.steerTo(c, w.spot.x, w.spot.z, 1.5 + (c.id % 5) * 0.25, dt) > 0.5) return;
      w.spot = null;
      w.until = sim.time + w.stay;
    }
    if (d < w.keep - 1 && w.doing !== 'freeze') {
      // Too near for his liking: back, still facing it unless he has to go far.
      const far = w.keep - d > 3;
      const nx = -dx / d;
      const nz = -dz / d;
      if (this.clear(c, nx, nz, 0, 1, false)) {
        c.act = far ? 'none' : ACT[w.doing] ?? 'none';
        c.moveX = nx;
        c.moveZ = nz;
        c.moveSpeed = far ? 3.6 : 0.8;
        c.heading = moveAngleTowards(c.heading, far ? Math.atan2(nx, nz) : yaw, 8 * dt);
        return;
      }
    }
    c.act = ACT[w.doing] ?? 'none';
    c.heading = moveAngleTowards(c.heading, yaw, 5 * dt);
  }
}
