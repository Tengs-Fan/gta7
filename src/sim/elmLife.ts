// East Elm Kitchen and North Star TV share a pavement. The mechanic finishes work, steps along the
// bench and eats there with two neighbours. Everyone still belongs to the city's pedestrian pool.
import { angleDiff, moveAngleTowards, smoothstep, type V2 } from '../core/math';
import { Rng } from '../core/rng';
import { FOUR_OCLOCK_ID, LANE, NOODLES, noodlesOpen } from '../world/country/lanternLane';
import { KIT_LOOK } from './nightTide';
import { ELM_COFFEE, ELM_COOK, ELM_TECH, elmDinner, KITCHEN_HOURS, REPAIRS, SUPPER } from '../world/eastElm';
import { localX, toWorld, worldHeading, type Frame } from '../world/frame';
import { hashInts } from '../world/layout';
import { randomAppearance } from './appearance';
import { makeBrain, type PedBrain } from './brains';
import type { Character, Vehicle } from './entities';
import { walkAround } from './shortWalk';
import type { Sim } from './sim';
import type { StreetLife } from './streetLife';

interface Place extends V2 {
  job: NonNullable<PedBrain['elmJob']>;
  yaw: number;
  pavement: V2;
  escape: V2;
  edge: readonly [number, number];
}

interface Shift {
  start: number;
  finish: number;
  place: Place;
  supper?: Place;
  shirt: number;
  woman: boolean;
  person?: Character;
  wayIn?: V2[];
}

const distance = (a: V2, b: V2) => Math.hypot(a.x - b.x, a.z - b.z);
const ARRIVE = 104;
const LEAVE = 108;

export class ElmLife {
  private readonly jo: Shift;
  private readonly night: Shift;
  private readonly pickup: V2;
  private readonly shifts: Shift[];

  constructor(private readonly sim: Sim, life: StreetLife) {
    const kitchen = sim.world.eastElm.get('358:N:1')!.frame;
    const tv = sim.world.eastElm.get('358:N:0')!.frame;
    const at = (frame: Frame, job: Place['job'], { x, z, yaw }: V2 & { yaw: number }): Place => {
      const p = toWorld(frame, x, z);
      const { edge, lx, lz } = life.nearestEdge(p.x, p.z);
      // Come and go from the same end of the block. The two guests needn't cross paths at the table.
      const [a, b] = edge!;
      const end = sim.world.walk.nodes[a]!;
      const sameSide = (localX(tv, end.x, end.z) < 0) === (localX(tv, p.x, p.z) < 0);
      const escape = toWorld(frame, x + Math.sign(x) * 1.9, 3.4);
      return { ...p, job, yaw: worldHeading(frame, yaw), edge: sameSide ? [b, a] : [a, b], pavement: { x: lx, z: lz }, escape };
    };
    this.pickup = toWorld(kitchen, ELM_COFFEE.x, ELM_COFFEE.z);
    this.jo = { start: KITCHEN_HOURS.from, finish: KITCHEN_HOURS.until, place: at(kitchen, 'cook', ELM_COOK), shirt: 0xc94c33, woman: true };
    // The window is down a side lane. Its entrance faces the first block of
    // Pacific Way, with a narrow staff aisle on the far side of the counter.
    const { cook, opens, closes } = NOODLES;
    const door = { x: cook.x, z: cook.z + 3.4 };
    this.night = {
      start: opens, finish: closes, shirt: 0x314c65, woman: false,
      place: {
        job: 'cook', x: cook.x, z: cook.z, yaw: cook.heading, pavement: door, escape: door,
        edge: life.nearestEdge(LANE.pacific.x, LANE.pacific.z).edge!,
      },
    };
    this.shifts = [
      this.night,
      this.jo,
      {
        start: REPAIRS.from, finish: SUPPER.until, shirt: 0x1d6c80, woman: false,
        place: at(tv, 'tech', ELM_TECH),
        supper: at(tv, 'diner', { x: -0.93, z: 1.38, yaw: -1.6 }),
      },
      { start: SUPPER.from, finish: SUPPER.until, place: at(tv, 'neighbour', { x: -2.34, z: 1.33, yaw: 1.53 }), shirt: 0xffb546, woman: true },
      { start: SUPPER.from, finish: SUPPER.until, place: at(tv, 'neighbour', { x: 1.24, z: 0.73, yaw: -1.28 }), shirt: 0x795484, woman: false },
    ];
  }

  private get enabled(): boolean {
    const sim = this.sim;
    return sim.ambient && sim.streetCrime.pavements && !sim.traffic.onTheClock && sim.players.length === 1;
  }

  private duty(s: Shift): Place | undefined {
    const h = this.sim.clock.hours;
    if (s === this.night) {
      // During the rescue the window waits for its passenger. Don't spawn a
      // second Kit at the stove when the progress flag changes in the van.
      if (this.sim.missions.active?.def.id === FOUR_OCLOCK_ID || !noodlesOpen(h)) return;
      return s.place;
    }
    if (h < s.start || h >= s.finish) return;
    return s.supper && elmDinner(h) ? s.supper : s.place;
  }

  /** Only offer Jo's line once she is in place, and never to a player who just cleared the street. */
  private working(shift: Shift): Character | undefined {
    const c = shift.person;
    const p = shift.place;
    if (c && !c.removed && c.alive && c.state === 'normal' && c.staggerTimer <= 0 &&
        c.brain?.elmJob === 'cook' && c.brain.mode === 'browse' && c.brain.phase === 1 &&
        this.enabled && this.duty(shift) && distance(c.pos, p) < 0.38 && this.sim.crowd.clearAt(p.x, p.z)) return c;
    return undefined;
  }

  get cook(): Character | undefined { return this.working(this.jo); }
  get nightCook(): Character | undefined { return this.working(this.night); }
  get kitComing(): boolean {
    const c = this.night.person;
    return !!c && !c.removed && c.brain?.windowCook === 'Kit' && c.brain.phase === 0;
  }

  /** Keep the passenger's identity, position and clothes as she walks in from the van. */
  returnToWindow(c: Character, van?: Vehicle): void {
    if (!this.enabled || !this.duty(this.night) || c.removed || !c.alive) return;
    const p = this.night.place;
    const b = c.brain = makeBrain('browse');
    this.night.person = c;
    // The tree beside the kerb can block the diagonal from the van's bumper
    // to the staff aisle. In that case go through the mouth of the lane first.
    const walk = (target: V2) => walkAround(this.sim.world, c.pos, target, van)?.slice(1);
    const z = LANE.pacific.z - 4;
    this.night.wayIn = walk(p.pavement) ?? [
      ...(walk({ x: NOODLES.customer.x, z }) ?? walk({ x: LANE.pacific.x - 3.5, z }) ?? []),
      p.pavement,
    ];
    [b.fromNode, b.toNode] = p.edge;
    this.assign(b, p);
  }

  /** The coffee drinker keeps their spot under North Star's awning during this short walk. */
  collectCoffee(c: Character, b: PedBrain, dt: number): boolean {
    const cook = this.cook;
    c.moveSpeed = 0;
    if (!b.coffee && cook?.shopAct !== 3) b.waitTimer += dt;
    if (!cook) {
      // If the crowd nudged Jo off her mark she can step back before the order times out.
      this.endCoffee(b);
      const jo = this.jo.person;
      return !!jo && !jo.removed && jo.brain?.elmJob === 'cook' && this.enabled;
    }
    const d = distance(c.pos, this.pickup);
    if (d > (b.coffee ? 0.12 : 0.036)) {
      if (b.coffee) {
        this.endCoffee(b);
        if (b.takeaway) return true;
      }
      this.sim.peds.steerTo(c, this.pickup.x, this.pickup.z, Math.min(1.3, 6 * d), dt);
      return true;
    }
    const yaw = Math.atan2(cook.pos.x - c.pos.x, cook.pos.z - c.pos.z);
    c.heading = moveAngleTowards(c.heading, yaw, 4 * dt);
    // Jo takes the player's order first. Leave time to face each other before reaching.
    if (cook.shopAct === 3 || Math.abs(angleDiff(c.heading, yaw)) > 0.04) return true;
    const order = b.coffee ??= { cook, guest: c, elapsed: 0 };
    c.regard = cook;
    cook.brain!.coffee = order;
    const before = order.elapsed;
    order.elapsed += dt;
    if (before < 0.24 && order.elapsed >= 0.24) this.sim.events.emit('coffee', { speaker: cook, line: 'coffee' });
    if (!b.takeaway && order.elapsed >= ELM_COFFEE.take) {
      b.takeaway = true;
      this.sim.events.emit('coffee', { speaker: c, line: 'thanks' });
    }
    if (order.elapsed >= ELM_COFFEE.finish) this.endCoffee(b);
    return true;
  }

  endCoffee(b: PedBrain): void {
    if (!b.coffee) return;
    const { guest, cook } = b.coffee;
    if (guest.brain) guest.brain.coffee = undefined;
    if (cook.brain) cook.brain.coffee = undefined;
    if (guest.regard === cook) guest.regard = null;
    if (cook.regard === guest) cook.regard = null;
  }

  serve(seconds: number, c = this.cook): void {
    if (!c) return;
    const b = c.brain!;
    this.endCoffee(b);
    b.waitTimer = Math.min(2.1, seconds);
    b.modeTimer = seconds;
    c.shopAct = 3;
    c.regard = this.sim.player;
  }

  /** At the half-second crowd tick. Don't replace a frightened or injured worker during the same visit. */
  stream(player: V2, room: number, arriving: boolean): number {
    let came = 0;
    const enabled = this.enabled;
    for (const s of this.shifts) {
      const d = distance(player, s.place);
      const p = this.duty(s);
      if (!enabled || !p || d > LEAVE) {
        if (!s.person?.brain?.elmJob || s.person.removed) s.person = undefined;
        continue;
      }
      if (s.person || d > ARRIVE || came >= room || !this.sim.crowd.clearAt(p.x, p.z)) continue;
      const start = this.start(p, arriving);
      if (!start) continue;
      const rng = new Rng(hashInts(this.sim.seed, s.shirt));
      const kit = s === this.night && this.sim.progress.hasDone(FOUR_OCLOCK_ID);
      const look = randomAppearance(rng, 'civilian');
      look.hat = 0;
      look.shirt = s.shirt;
      look.pants = rng.pick([0x333344, 0x453931, 0x32506a]);
      const c = s.person = this.sim.spawnCharacter('civilian', start.x, start.z, kit ? { ...KIT_LOOK } : look);
      c.woman = kit || s.woman;
      c.man = !c.woman;
      c.owner = 'ped';
      const b = c.brain = makeBrain('browse');
      [b.fromNode, b.toNode] = p.edge;
      s.wayIn = start === p ? undefined : s === this.night ? [LANE.pacific, p.pavement] : [p.pavement];
      this.assign(b, p);
      if (!s.wayIn) {
        b.phase = 1;
        c.heading = p.yaw;
      } else c.heading = Math.atan2(p.pavement.x - start.x, p.pavement.z - start.z);
      came++;
    }
    return came;
  }

  /** A player watching opening time should see arrivals down the pavement, never someone materialising at the stove. */
  private start(p: Place, arriving: boolean): V2 | undefined {
    const sim = this.sim;
    const vacant = (q: V2) => !sim.characters.some(c => !c.removed && distance(q, c.pos) < 0.9) &&
      !sim.vehicles.some(v => !v.removed && distance(q, v.pos) < 2.8);
    const visible = (q: V2) => sim.isVisible(q.x, sim.world.groundHeight(q.x, q.z) + 1, q.z);
    if (!vacant(p)) return;
    if (arriving || sim.distToPlayer(p.x, p.z) > 88 || !visible(p)) return p;
    const from = p === this.night.place ? LANE.pacific : p.pavement;
    for (const node of [p.edge[1], p.edge[0]]) {
      const end = sim.world.walk.nodes[node]!;
      const length = distance(from, end);
      for (let s = 6; s < length - 1; s += 3) {
        const q = { x: from.x + (end.x - from.x) * s / length, z: from.z + (end.z - from.z) * s / length };
        if (!visible(q) && vacant(q) && sim.world.isFree(q.x, q.z, 0.4)) return q;
      }
    }
    return undefined;
  }

  private assign(b: PedBrain, p: Place): void {
    b.elmJob = p.job;
    if (p === this.night.place) b.windowCook = this.sim.progress.hasDone(FOUR_OCLOCK_ID) ? 'Kit' : 'Bao';
    b.spotX = p.x;
    b.spotZ = p.z;
    b.spotYaw = p.yaw;
    b.phase = 0;
  }

  /** Back to ordinary pavement behaviour. Never override a reaction to the player. */
  release(c: Character, b: PedBrain): void {
    const s = this.shifts.find(s => s.person === c);
    const p = b.elmJob === 'diner' ? s?.supper : s?.place;
    if (p && c.alive && distance(c.pos, p) < 0.7) b.elmExit = { walk: p.pavement, run: p.escape, left: 2 };
    this.endCoffee(b);
    b.elmJob = undefined;
    b.windowCook = undefined;
    c.shopAct = 0;
    c.regard = null;
    if (b.mode !== 'browse' && b.mode !== 'chat') return;
    c.moveSpeed = 0;
    b.mode = 'wander';
    b.group = b.phase = b.waitTimer = b.modeTimer = 0;
  }

  /** Turning straight down the block or directly away from a blow would send Jo into the stall. */
  private leave(c: Character, b: PedBrain, dt: number): boolean {
    const exit = b.elmExit;
    if (!exit || b.mode === 'cower') return false;
    const run = b.mode === 'flee';
    const to = run ? exit.run : exit.walk;
    if ((run || b.mode === 'wander') && (exit.left -= dt) > 0 && distance(c.pos, to) > 0.17) {
      this.sim.peds.steerTo(c, to.x, to.z, run ? 5 : 1.4, dt);
      return true;
    }
    b.elmExit = undefined;
    return false;
  }

  atPost(c: Character, b: PedBrain, dt: number): boolean {
    if (b.elmExit) return this.leave(c, b, dt);
    const s = this.shifts.find(s => s.person === c);
    const p = s && this.duty(s);
    if (!s || !p || !this.enabled || (b.mode !== 'browse' && b.mode !== 'chat') || !this.sim.crowd.clearAt(p.x, p.z)) {
      this.release(c, b);
      return this.leave(c, b, dt);
    }
    if (p.job !== b.elmJob) this.assign(b, p);

    if (s.wayIn?.length && distance(c.pos, s.wayIn[0]!) < 0.12) s.wayIn.shift();
    const goal = s.wayIn?.[0] ?? p;
    const d = distance(c.pos, goal);
    if (d > (b.phase === 1 ? 0.14 : 0.025)) {
      this.endCoffee(b);
      b.phase = 0;
      b.mode = 'browse';
      c.regard = null;
      c.shopAct = 0;
      this.sim.peds.steerTo(c, goal.x, goal.z, Math.min(1.4, 6 * d), dt);
      return true;
    }
    c.moveSpeed = 0;
    b.phase = 1;
    let yaw = p.yaw;
    if (p.job === 'cook') {
      b.waitTimer = Math.max(0, b.waitTimer - dt);
      b.modeTimer = Math.max(0, b.modeTimer - dt);
      if (b.modeTimer === 0) c.shopAct = 0;
      const player = this.sim.player;
      if (b.coffee?.guest.removed) this.endCoffee(b);
      c.regard = b.coffee?.guest ?? (distance(player.pos, p) < 4.3 ? player : null);
      if (c.regard && (b.coffee || c.shopAct === 3)) {
        const face = Math.atan2(c.regard.pos.x - p.x, c.regard.pos.z - p.z);
        yaw = b.coffee ? p.yaw + angleDiff(p.yaw, face) * smoothstep(0.5, 1.45, b.coffee.elapsed) : face;
      }
    } else if (p.job !== 'tech') {
      // Face a different guest every few seconds. A late arrival can still join their conversation.
      const other = this.partner(c);
      c.regard = other;
      b.mode = other ? 'chat' : 'browse';
      b.group = other ? 1100000 : 0;
      if (other) yaw = Math.atan2(other.pos.x - c.pos.x, other.pos.z - c.pos.z);
    }
    c.heading = moveAngleTowards(c.heading, yaw, 2.6 * dt);
    return true;
  }

  private partner(c: Character): Character | null {
    let partner: Character | null = null;
    for (const s of this.shifts) {
      const other = s.person;
      const b = other?.brain;
      if (!other || other === c || other.removed || !other.alive || !b || b.phase !== 1 ||
          (b.elmJob !== 'diner' && b.elmJob !== 'neighbour')) continue;
      if (!partner || Math.floor(this.sim.time / 6 + c.id) % 2) partner = other;
    }
    return partner;
  }
}
