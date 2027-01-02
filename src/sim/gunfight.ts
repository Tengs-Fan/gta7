// How men with guns fight on foot (with sim.streetCrime.gunfights): officers, gang members and a job's gunmen alike. One
// makes for something to get behind, works from there (up or round the end of it for a few rounds, then down again), and
// closes in from one piece of cover to the next while somebody else keeps the other man's head down; one goes round his
// side when he has dug himself in; a badly hurt man falls back. His aim settles on a man he can see and who stands still,
// and is thrown off by a hit, by a man who runs, rolls or gets down: the first rounds go wide and then they come nearer.
// Only so many of a crew take aim at once; the others fire to keep his head down, or move.
//
// Who may fire and from where he comes is the caller's business (police.ts, peds.ts): `drive` moves one man for one step.
// Draws from its own generator.

import { clamp, moveAngleTowards, wrapAngle } from '../core/math';
import { Rng } from '../core/rng';
import type { CoverSpot } from './cover';
import type { Character } from './entities';
import { crouchDrop } from './pose';
import type { Sim } from './sim';
import { isGun } from './specs';

export interface FightOrders {
  /** How good a shot he is when his aim has settled, 0..1. */
  accuracy: number;
  /** How many of his crew may take aim at the same time. */
  shooters: number;
  /** Nearest he goes to his man, and the range he likes best (m). */
  near: number;
  range: number;
  /** Whether his crew closes in on a man who stays behind cover. */
  press: boolean;
  /** Runs him towards a point for this step (round shop walls, by doors). */
  run(c: Character, x: number, z: number, speed: number, dt: number): void;
}

/** What one shouts to the others, for whoever gives him a voice. */
export type CallOut = 'moving' | 'reloading' | 'hit' | 'flanking' | 'contact' | 'lost' | 'doubt' | 'boxed';

type Phase =
  /** Nothing to get behind: he fights where he stands. */
  | 'open'
  | 'run'
  | 'down'
  /** Out from behind it, taking aim, firing. */
  | 'up'
  | 'back';

interface Fighter {
  foe: Character;
  at: number;
  phase: Phase;
  spot: CoverSpot | null;
  /** Sim time this phase has lasted since, and may last until. */
  since: number;
  until: number;
  /** When he next looks round for cover. */
  look: number;
  /** 0..1: how far his aim has settled. */
  focus: number;
  /** Rounds left of this burst, and whether he means to hit (else he keeps the other's head down). */
  rounds: number;
  aimed: boolean;
  /** When he got behind this cover, and when he was last hit. */
  behind: number;
  hurt: number;
  fled: boolean;
  /** Going round his man's side. */
  flank: boolean;
  /** Times up in a row without a sight of him. */
  blind: number;
  health: number;
  clip: number;
  /** Seconds a friend has been in his line of fire, and when he last moved for it. */
  shut: number;
  moved: number;
}

/** Seconds a good shot's aim takes to settle on a man who stands still, and to be lost when he is out of sight. */
const SETTLE = 2.4;
const UNSETTLE = 1.6;
/** What a hit takes off it. */
const HIT_SHAKE = 0.6;
/** How good a shot he is before it has settled, as a share. */
const WILD = 0.1;
/** Out of cover he takes this long (s) to bring the gun up before the first round. */
const BRING_UP = 0.4;
/** Seconds he stays down between two bursts. */
const DOWN_MIN = 0.8;
const DOWN_MAX = 2.2;
/** After this long (s) behind one piece of cover he thinks of the next, if his crew presses. */
const STAY_MIN = 6;
const STAY_MAX = 11;
/** Below this share of his health he falls back, once. */
const BADLY_HURT = 0.4;
/** How far (m) he runs for cover, at most. */
const REACH = 13;
/** Nobody takes a spot this near (m) to another man's. */
const ELBOW = 1.15;
/** How far (rad) to either side of his line a friend may not be when his aim has not settled, and when he only fires to keep a head down. */
const WIDE_AIMED = 0.09;
const WIDE_BLIND = 0.14;
/** What a place costs (m of running) from which a friend stands in the line of fire, or which is in a friend's. */
const IN_LINE = 20;
/** Somebody in his line of fire this long (s), he goes for another place; and no sooner again than this. */
const SHUT_OUT = 0.7;
const SHUT_AGAIN = 3;
/** In the open they stand no nearer to each other than this (m). */
const APART = 2.6;
/** A man not driven for this long (s) has left the fight. */
const FORGET = 1.5;
/** Running between covers (m/s), and the step out from one. */
const RUN = 5.9;
const STEP = 3;

export class Gunfight {
  /** Everyone in a fight, in the order they joined it. */
  readonly men = new Map<Character, Fighter>();
  private readonly rng: Rng;
  private pruned = 0;

  constructor(private readonly sim: Sim) {
    this.rng = new Rng(((sim.seed * 2654435789) ^ 0x67756e66) >>> 0);
  }

  get on(): boolean {
    return this.sim.streetCrime.gunfights;
  }

  /** How far his aim has settled on his man (1: as good as he gets); for tests and pictures. */
  focusOf(c: Character): number {
    return this.men.get(c)?.focus ?? 0;
  }

  private prune(): void {
    const { time } = this.sim;
    if (this.pruned === time) return;
    this.pruned = time;
    for (const [c, f] of this.men) {
      if (c.removed || !c.alive || time - f.at > FORGET) {
        c.cover = 0;
        this.men.delete(c);
      }
    }
  }

  private join(c: Character, foe: Character): Fighter {
    let f = this.men.get(c);
    if (!f || f.foe !== foe) {
      const { time } = this.sim;
      f = { foe, at: time, phase: 'open', spot: null, since: time, until: 0, look: time + this.rng.range(0, 0.5), focus: 0, rounds: 0, aimed: false, behind: 0, hurt: -Infinity, fled: false, flank: false, blind: 0, health: c.health, clip: 0, shut: 0, moved: -Infinity };
      this.men.set(c, f);
      this.say(c, 'contact');
    }
    return f;
  }

  private say(c: Character, line: CallOut): void {
    this.sim.events.emit('callOut', { speaker: c, line });
  }

  private enter(f: Fighter, phase: Phase, seconds = Infinity): void {
    f.phase = phase;
    f.since = this.sim.time;
    f.until = this.sim.time + seconds;
  }

  /** One step of `c`'s fight with `foe`. He may fire; the caller sees to it that he is on his feet and awake. */
  drive(c: Character, foe: Character, orders: FightOrders, dt: number): void {
    const { sim } = this;
    this.prune();
    const f = this.join(c, foe);
    f.at = sim.time;
    const fv = foe.vehicle;
    const fp = fv ? fv.pos : foe.pos;
    /** The muzzle and the eyes of his man, as he stands. */
    const eye = { x: fp.x, y: fp.y + (fv ? 1.1 : 1.5 - crouchDrop(foe)), z: fp.z };
    const d = Math.hypot(fp.x - c.pos.x, fp.z - c.pos.z);
    const yaw = Math.atan2(fp.x - c.pos.x, fp.z - c.pos.z);
    const sees = d < 60 && sim.world.lineOfSight(c.pos.x, c.pos.y + 1.55 - crouchDrop(c), c.pos.z, eye.x, eye.y - 0.25, eye.z);
    this.settle(c, f, foe, d, sees, dt);

    if (f.spot && (f.phase === 'down' || f.phase === 'run') && !sim.cover.holds(f.spot, eye)) {
      // He came round it, or it drove off.
      f.spot = null;
      this.enter(f, 'open');
      f.look = Math.min(f.look, sim.time + 0.25);
    }
    if (!f.fled && c.health < c.maxHealth * BADLY_HURT && f.phase !== 'run') {
      f.fled = true;
      if (this.choose(c, f, eye, orders, true)) this.say(c, 'hit');
    }
    c.cover = 0;
    c.aiming = false;
    c.crouching = false;

    switch (f.phase) {
      case 'open':
        this.inTheOpen(c, f, foe, orders, eye, d, yaw, sees, dt);
        break;
      case 'run': {
        const s = f.spot!;
        const off = Math.hypot(s.x - c.pos.x, s.z - c.pos.z);
        if (off < 0.3) {
          this.enter(f, 'down', this.rest(c, f));
          f.behind = sim.time;
          f.flank = false;
        } else if (sim.time > f.until) {
          f.spot = null;
          this.enter(f, 'open');
        } else if (off < 1.2) this.walk(c, s.x, s.z, Math.min(RUN, 1.2 + off * 3.5), dt, yaw);
        else {
          const w = sim.cover.way(c.pos.x, c.pos.z, s.x, s.z, c.pos.y);
          orders.run(c, w.x, w.z, RUN, dt);
        }
        break;
      }
      case 'down':
        this.behindIt(c, f, orders, eye, d, yaw, dt);
        break;
      case 'up':
        this.upAndFire(c, f, foe, orders, yaw, sees, dt);
        break;
      case 'back': {
        const s = f.spot!;
        const off = Math.hypot(s.x - c.pos.x, s.z - c.pos.z);
        if (off < 0.12 || sim.time > f.until) this.enter(f, 'down', this.rest(c, f));
        else {
          c.crouching = s.low;
          this.walk(c, s.x, s.z, STEP, dt, yaw);
        }
        break;
      }
    }
  }

  /** How long he stays down: longer when he has just been hit, or is badly hurt. */
  private rest(c: Character, f: Fighter): number {
    const shaken = this.sim.time - f.hurt < 2 ? 1.2 : 0;
    return this.rng.range(DOWN_MIN, DOWN_MAX) + shaken + (c.health < c.maxHealth * BADLY_HURT ? 1.5 : 0);
  }

  private settle(c: Character, f: Fighter, foe: Character, d: number, sees: boolean, dt: number): void {
    if (c.health < f.health - 0.5) {
      f.hurt = this.sim.time;
      f.focus = Math.max(0, f.focus - HIT_SHAKE);
    }
    f.health = c.health;
    // What he does across the line of fire, as an angle, is what is hard to follow.
    const v = foe.vehicle ? foe.vehicle.vel : foe.vel;
    const fp = foe.vehicle ? foe.vehicle.pos : foe.pos;
    const across = Math.abs(v.x * (fp.z - c.pos.z) - v.z * (fp.x - c.pos.x)) / Math.max(d, 1) / Math.max(d, 6);
    if (foe.rollTimer > 0) f.focus = Math.min(f.focus, 0.15);
    const want = sees ? clamp(1 - across * 3, 0.25, 1) * (1 - 0.35 * foe.crouch) : 0;
    f.focus = want > f.focus ? Math.min(want, f.focus + dt / SETTLE) : Math.max(want, f.focus - dt / UNSETTLE);
  }

  /** Steps him sideways or back a little, his eyes on his man. */
  private walk(c: Character, x: number, z: number, speed: number, dt: number, yaw: number): void {
    const dx = x - c.pos.x;
    const dz = z - c.pos.z;
    const l = Math.hypot(dx, dz);
    if (l < 1e-3) {
      c.moveSpeed = 0;
      return;
    }
    c.moveX = dx / l;
    c.moveZ = dz / l;
    c.moveSpeed = Math.min(speed, l / Math.max(dt, 1e-3));
    c.heading = moveAngleTowards(c.heading, yaw, 10 * dt);
  }

  private behindIt(c: Character, f: Fighter, orders: FightOrders, eye: { x: number; y: number; z: number }, d: number, yaw: number, dt: number): void {
    const { sim } = this;
    const s = f.spot!;
    c.moveSpeed = 0;
    // Nudged out of place (a car that rocked, somebody running by).
    const off = Math.hypot(s.x - c.pos.x, s.z - c.pos.z);
    if (off > 0.25) this.walk(c, s.x, s.z, 2.4, dt, yaw);
    c.cover = s.low ? 1 : 2;
    c.coverYaw = Math.atan2(s.nx, s.nz);
    c.coverSide = s.peek === 'left' ? 1 : s.peek === 'right' ? -1 : 0;
    c.crouching = s.low;
    // Low he keeps facing his man; against a wall he has his back to it and looks along it to its end.
    c.heading = moveAngleTowards(c.heading, s.low ? yaw : c.coverYaw + c.coverSide * 0.5, 9 * dt);
    const slot = c.inventory.slot();
    if (c.reloadTimer <= 0 && slot.clip < c.inventory.spec().mag * 0.35) {
      sim.combat.startReload(c);
      if (c.reloadTimer > 0) this.say(c, 'reloading');
    }
    if (sim.time < f.until || c.reloadTimer > 0 || c.staggerTimer > 0) return;
    const crew = this.crewOf(c, f);
    // On to the next cover: one at a time, and only while another is there to fire.
    const held = sim.time - f.behind;
    const stuck = f.blind >= 2;
    if ((orders.press || stuck) && held > (stuck ? 2 : this.stay(c)) && !crew.some(([, o]) => o.phase === 'run') && (crew.length === 0 || crew.some(([, o]) => o.phase === 'up' || o.phase === 'down'))) {
      f.flank = crew.length > 0 && !crew.some(([, o]) => o.flank) && (stuck || d < 30);
      if (this.choose(c, f, eye, orders, false)) {
        this.say(c, f.flank ? 'flanking' : 'moving');
        return;
      }
      f.behind = sim.time - STAY_MIN * 0.5;
      f.flank = false;
      if (stuck) {
        // Nothing nearer to get behind and nothing to see from here: in the open then, until there is.
        f.spot = null;
        f.blind = 0;
        this.enter(f, 'open');
        f.look = sim.time + 1.5;
        return;
      }
    }
    f.aimed = crew.filter(([, o]) => o.phase === 'up' && o.aimed).length < orders.shooters;
    // Somebody else's turn to take aim: now and then he keeps the other man's head down instead.
    if (!f.aimed && this.rng.chance(0.5)) {
      f.until = sim.time + this.rng.range(0.4, 0.9);
      return;
    }
    const auto = c.inventory.spec().auto;
    f.rounds = auto ? this.rng.int(3, 7) : this.rng.int(2, 4);
    this.enter(f, 'up', 3.2);
  }

  /** Seconds he is content behind one piece of cover: his own, the same each time. */
  private stay(c: Character): number {
    return STAY_MIN + (STAY_MAX - STAY_MIN) * ((c.id * 0.618) % 1);
  }

  private upAndFire(c: Character, f: Fighter, foe: Character, orders: FightOrders, yaw: number, sees: boolean, dt: number): void {
    const { sim } = this;
    const s = f.spot!;
    const off = Math.hypot(s.px - c.pos.x, s.pz - c.pos.z);
    c.moveSpeed = 0;
    if (off > 0.15) {
      this.walk(c, s.px, s.pz, STEP, dt, yaw);
      c.cover = s.low ? 1 : 2;
      c.coverYaw = Math.atan2(s.nx, s.nz);
      c.coverSide = s.peek === 'left' ? 1 : -1;
    } else c.heading = moveAngleTowards(c.heading, yaw, 12 * dt);
    // Only to keep his head down: the gun up over the top, himself not.
    const blind = !f.aimed && s.low && s.peek === 'over';
    if (blind) {
      c.cover = 1;
      c.coverYaw = Math.atan2(s.nx, s.nz);
      c.coverSide = 0;
      c.crouching = true;
      c.blindTimer = 0.3;
    }
    sim.combat.holdAim(c, foe);
    // Hit, or dry: down again.
    const over = sim.time > f.until || f.rounds <= 0 || sim.time - f.hurt < 0.1 || c.reloadTimer > 0 || c.inventory.slot().clip <= 0;
    if (over) {
      f.blind = sees || f.rounds <= 0 ? 0 : f.blind + 1;
      this.enter(f, 'back', 1.2);
      return;
    }
    if (off > 0.25 || sim.time - f.since < BRING_UP || (blind ? c.blind < 0.9 : c.crouch > 0.25)) return;
    if (!sees && !blind) {
      if (sim.time - f.since > 1.4) f.until = sim.time;
      return;
    }
    if (this.fire(c, f, foe, orders, yaw)) f.shut = 0;
    else if ((f.shut += dt) > SHUT_OUT) this.elsewhere(c, f, { x: foe.pos.x, y: foe.pos.y + 1.5 - crouchDrop(foe), z: foe.pos.z }, orders);
  }

  /** A friend stays in his line of fire: another place, if there is one, else down and a turn later. */
  private elsewhere(c: Character, f: Fighter, eye: { x: number; y: number; z: number }, orders: FightOrders): boolean {
    f.shut = 0;
    if (this.sim.time - f.moved > SHUT_AGAIN) {
      f.moved = this.sim.time;
      if (this.choose(c, f, eye, orders, false, true)) return true;
    }
    if (f.spot) this.enter(f, 'back', 1.2);
    return false;
  }

  /**
   * Which way he steps (1: to his left, -1: to his right) to get out from behind a friend in his line of fire, or away from
   * one at his elbow; 0 when neither.
   */
  private aside(c: Character, f: Fighter, foe: Character): -1 | 0 | 1 {
    const dx = foe.pos.x - c.pos.x;
    const dz = foe.pos.z - c.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    let push = 0;
    for (const [o] of this.crewOf(c, f)) {
      const ox = o.pos.x - c.pos.x;
      const oz = o.pos.z - c.pos.z;
      const along = (ox * dx + oz * dz) / d;
      // (Positive: to his left.)
      const left = (ox * dz - oz * dx) / d;
      const room = along > 0 && along < d ? 1.1 + along * 0.08 : Math.abs(along) < APART ? APART : 0;
      if (Math.abs(left) < room) push -= (left === 0 ? (c.id < o.id ? 1 : -1) : Math.sign(left)) * (room - Math.abs(left));
    }
    return Math.abs(push) < 0.15 ? 0 : push > 0 ? 1 : -1;
  }

  /** A round at him, unless somebody is in the way. Returns whether it was clear. */
  private fire(c: Character, f: Fighter, foe: Character, orders: FightOrders, yaw: number): boolean {
    const { combat, peds } = this.sim;
    if (Math.abs(wrapAngle(yaw - c.heading)) > 0.3) return true;
    const friend = (o: Character) => c.isLaw || peds.allied(c, o);
    if (combat.inLineOfFire(c, foe, friend) || (c.isLaw && combat.bystanderInFire(c, foe))) return false;
    // A round fired wide needs more room than one that is aimed.
    const wide = f.aimed ? WIDE_AIMED * (1 - f.focus) : WIDE_BLIND;
    const d = Math.hypot(foe.pos.x - c.pos.x, foe.pos.z - c.pos.z);
    for (const [o] of this.crewOf(c, f)) {
      const od = Math.hypot(o.pos.x - c.pos.x, o.pos.z - c.pos.z);
      if (od < d + 8 && Math.abs(wrapAngle(Math.atan2(o.pos.x - c.pos.x, o.pos.z - c.pos.z) - yaw)) < wide + 0.4 / Math.max(od, 0.5)) return false;
    }
    const before = c.inventory.slot().clip;
    combat.npcFire(c, foe, f.aimed ? orders.accuracy * (WILD + (1 - WILD) * f.focus) : -0.25);
    if (c.inventory.slot().clip < before && --f.rounds <= 0 && f.phase === 'open') f.until = this.sim.time + this.rng.range(0.5, 1.3);
    return true;
  }

  /** Nothing to get behind: bursts from where he stands, low in turns, a step aside for a clear line, nearer when he is far or does not see him. */
  private inTheOpen(c: Character, f: Fighter, foe: Character, orders: FightOrders, eye: { x: number; y: number; z: number }, d: number, yaw: number, sees: boolean, dt: number): void {
    const { sim } = this;
    if (sim.time >= f.look) {
      f.look = sim.time + this.rng.range(0.7, 1.3);
      if (d > 5 && this.choose(c, f, eye, orders, false)) return;
    }
    if (!sees || d > orders.range * 1.6) {
      const w = sim.cover.way(c.pos.x, c.pos.z, eye.x, eye.z, c.pos.y);
      if (d > orders.near || !sees) orders.run(c, w.x, w.z, d > 30 ? RUN : 4.6, dt);
      return;
    }
    c.moveSpeed = 0;
    sim.combat.holdAim(c, foe);
    c.heading = moveAngleTowards(c.heading, yaw, 10 * dt);
    sim.combat.keepLow(c, d);
    if (sim.time > f.until) {
      // The next burst (`fire` gives him a breath after it).
      f.aimed = this.crewOf(c, f).filter(([, o]) => o.rounds > 0 && o.aimed && (o.phase === 'up' || o.phase === 'open')).length < orders.shooters;
      f.rounds = c.inventory.spec().auto ? this.rng.int(3, 7) : this.rng.int(2, 4);
      f.until = sim.time + 2.2;
    }
    const shut = f.rounds > 0 && sim.time - f.since > BRING_UP && !this.fire(c, f, foe, orders, yaw);
    f.shut = shut ? f.shut + dt : 0;
    if (f.shut > SHUT_OUT && this.elsewhere(c, f, eye, orders)) return;
    // Out from behind his friends, and not shoulder to shoulder with them: a step aside while he fires, a quicker one when he cannot.
    const side = this.aside(c, f, foe) || (shut ? (c.id % 2 ? 1 : -1) : 0);
    if (side) {
      for (const k of [side, -side]) {
        if (k !== side && !shut) break;
        const sx = Math.cos(yaw) * k;
        const sz = -Math.sin(yaw) * k;
        if (!sim.world.isFree(c.pos.x + sx, c.pos.z + sz, 0.4, false, true) || Math.abs(sim.world.groundHeight(c.pos.x + sx, c.pos.z + sz, c.pos.y) - c.pos.y) > 0.4) continue;
        c.moveX = sx;
        c.moveZ = sz;
        c.moveSpeed = shut ? 3.4 : 1.8;
        break;
      }
    }
  }

  /** The others after the same man who are with him. */
  private crewOf(c: Character, f: Fighter): Array<[Character, Fighter]> {
    const out: Array<[Character, Fighter]> = [];
    for (const [o, g] of this.men) {
      if (o === c || g.foe !== f.foe || o.removed || !o.alive) continue;
      if (o.isLaw !== c.isLaw) continue;
      if (Math.hypot(o.pos.x - c.pos.x, o.pos.z - c.pos.z) < 60) out.push([o, g]);
    }
    return out;
  }

  /**
   * Picks the cover he goes to next (`back`: one further off, for a man who has had enough; `aside`: one no nearer will do,
   * as long as nobody is in his line of fire from there) and sends him there.
   */
  private choose(c: Character, f: Fighter, eye: { x: number; y: number; z: number }, orders: FightOrders, back: boolean, aside = false): boolean {
    const { sim } = this;
    if (!isGun(c.inventory.current)) return false;
    const d = Math.hypot(eye.x - c.pos.x, eye.z - c.pos.z);
    const crew = this.crewOf(c, f);
    // The side the others fire from.
    let bx = 0;
    let bz = 0;
    for (const [o] of crew) {
      const l = Math.hypot(o.pos.x - eye.x, o.pos.z - eye.z) || 1;
      bx += (o.pos.x - eye.x) / l;
      bz += (o.pos.z - eye.z) / l;
    }
    const bl = Math.hypot(bx, bz) || 1;
    let best: CoverSpot | null = null;
    let score = Infinity;
    for (const s of sim.cover.spots(c.pos.x, c.pos.y, c.pos.z, f.spot ? REACH + 4 : REACH, eye)) {
      const run = Math.hypot(s.x - c.pos.x, s.z - c.pos.z);
      const sd = Math.hypot(s.x - eye.x, s.z - eye.z);
      if (sd < orders.near * 0.7 || (back ? sd < d + 2 : sd > d + 7)) continue;
      if (f.spot && !back && (run < 1.5 || sd > d - 1.5 && !f.flank && !aside)) continue;
      if (crew.some(([, o]) => o.spot && Math.hypot(o.spot.x - s.x, o.spot.z - s.z) < ELBOW)) continue;
      const w = sim.cover.way(c.pos.x, c.pos.z, s.x, s.z, c.pos.y);
      const round = w.x === s.x && w.z === s.z ? 0 : Math.hypot(w.x - c.pos.x, w.z - c.pos.z) + Math.hypot(w.x - s.x, w.z - s.z) - run + 0.5;
      let k = run + round + Math.abs(sd - orders.range) * (back ? 0 : 0.6);
      // Round the side of him, or at least not all on one line.
      const off = crew.length ? ((s.x - eye.x) * bx + (s.z - eye.z) * bz) / (sd || 1) / bl : 0;
      k += f.flank ? Math.max(0, off) * 14 : Math.max(0, off - 0.94) * 30;
      for (const [o, g] of crew) {
        const at = g.spot ?? o.pos;
        const od = Math.hypot(at.x - eye.x, at.z - eye.z);
        // How far the nearer of the two stands off the other's line, which widens from his muzzle on (combat.ts inLineOfFire).
        const far = Math.max(od, sd) || 1;
        const off = Math.abs((at.x - eye.x) * (s.z - eye.z) - (at.z - eye.z) * (s.x - eye.x)) / far;
        if (Math.abs(od - sd) > 0.6 && off < 1 + Math.abs(od - sd) * 0.08 && (at.x - eye.x) * (s.x - eye.x) + (at.z - eye.z) * (s.z - eye.z) > 0) k += IN_LINE;
      }
      if (aside && k > IN_LINE) continue;
      // Not past his man.
      if (!back && ((s.x - c.pos.x) * (eye.x - c.pos.x) + (s.z - c.pos.z) * (eye.z - c.pos.z)) / (d || 1) > d - 2) continue;
      if (k < score) {
        score = k;
        best = s;
      }
    }
    if (!best) return false;
    f.spot = best;
    f.blind = 0;
    f.behind = sim.time;
    this.enter(f, 'run', 1.5 + Math.hypot(best.x - c.pos.x, best.z - c.pos.z) / 3);
    return true;
  }
}
