// Daily rounds through the market, grove, saltwater baths and working docks.
// Everyone enters and leaves by the surrounding pavements.
import { moveAngleTowards, type V2 } from '../core/math';
import { Rng } from '../core/rng';
import { WATER_Y } from '../world/constants';
import { ALDER_POOL, POOL_LANES } from '../world/country/westCoast';
import { CRANE, DRY_DOCK } from '../world/country/southPlaces';
import { MARKET, MARKET_PARK, MARKET_STALLS, PARK_PATHS } from '../world/country/westPlaza';
import { hashInts, rectContains } from '../world/layout';
import { randomAppearance, workwear } from './appearance';
import { SWIM_FLOAT } from './characterPhysics';
import { makeBrain, type PedBrain } from './brains';
import type { Character } from './entities';
import type { Sim } from './sim';

type Role = 'vendor' | 'shopper' | 'jogger' | 'walker' | 'swimmer' | 'dockhand';
type Stop = V2 & { counter?: number; inspect?: V2 };
interface Round {
  role: Role;
  route: Stop[];
  start: number;
  end: number;
  first: number;
  speed: number;
  door: V2;
  priority: number;
}
export interface SouthbankDuty {
  role: Role;
  index: number;
  next: number;
  leaving: boolean;
}

const { x: X, z: Z } = MARKET;
const distance = (a: V2, b: V2) => Math.hypot(a.x - b.x, a.z - b.z);
const facing = (a: V2, b: V2) => Math.atan2(b.x - a.x, b.z - a.z);
const shirts = { fish: 0x34517c, books: 0x863759, flowers: 0x20684f, fruit: 0xb74931 };
const point = (s: typeof MARKET_STALLS[number], customer: boolean): V2 => ({
  x: s.x + (s.stock === 'books' ? 2.21 : customer ? 0.46 : -0.5),
  z: s.z + s.dir * (customer ? 2.04 : -1.75),
});

// The first waypoint in each round is on a straight, clear path to a sidewalk.
// A seller reaches it down the nearest side aisle, never through the counter.
const rounds: Round[] = MARKET_STALLS.map((stall, i) => {
  const counter = point(stall, false), x = X + Math.sign(stall.x - X) * 22;
  const end = Math.sign(stall.z - Z);
  return {
    role: 'vendor', route: [{ x, z: counter.z }, counter], first: 1, speed: 1.33,
    start: 6.75 + (i % 4) * 0.24, end: 20 + (i % 5) * 0.31, door: { x, z: Z + end * 43.5 },
    priority: (i * 7 % 12) / 12,
  };
});
for (let i = 0; i < 4; i++) {
  const side = i < 2 ? -1 : 1, end = i % 2 ? 1 : -1;
  const at = (x: number, z: number) => ({ x: X + side * x, z: Z + end * z });
  const stop = (j: number) => {
    const counter = i * 3 + j;
    return { ...point(MARKET_STALLS[counter]!, true), counter };
  };
  const flowers = stop(2), outer = stop(1), inner = stop(0);
  const aisle = (p: V2) => ({ x: X + side * 22, z: p.z });
  const route = [at(22, 24.5), at(16, 24.5), flowers, aisle(flowers), aisle(outer), outer,
    aisle(outer), aisle(inner), inner, at(16, 2), at(5.2, 2), at(5.2, 24.5)];
  rounds.push({
    role: 'shopper', route, first: [2, 9, 5, 8][i]!, speed: 1.18 + i * 0.094, priority: i / 4,
    start: 7.75 + i * 0.2, end: 19 + i * 0.25, door: at(22, 43.5),
  });
}
// Opposing walkers keep right on each path. A turn at each end in the
// afternoon, or a brisk morning run before the market opens.
for (let i = 0; i < 3; i++) {
  const path = PARK_PATHS[i % 2]!;
  const oneWay = (half: V2[]) => half.map((p, k) => {
    const a = half[Math.max(k - 1, 0)]!, b = half[Math.min(k + 1, half.length - 1)]!;
    const yaw = facing(a, b);
    return { x: p.x - 0.55 * Math.cos(yaw), z: p.z + 0.55 * Math.sin(yaw) };
  });
  const route = oneWay(path).concat(oneWay([...path].reverse()));
  rounds.push({
    role: i === 1 ? 'walker' : 'jogger', route, first: [8, 26, 53][i]!, speed: [2.77, 1.31, 2.38][i]!,
    start: 5.5 + i * 0.87, end: 20.25 + i * 0.61, priority: i / 3, door: route[0]!,
  });
}

// Stagger the arrivals and the turns. Leave the odd lanes open for the player.
for (const [i, lane] of [0, 2, 4].entries()) {
  const z = POOL_LANES[lane]!, { minX, maxX } = ALDER_POOL;
  rounds.push({
    role: 'swimmer', start: 6.2 + i * 0.8, end: 19.5 - 0.5 * i, first: i === 1 ? 3 : 1,
    route: [{ x: minX + 0.9, z }, { x: minX + 16 + i * 9, z }, { x: maxX - 0.9, z }, { x: maxX - 18, z }],
    door: { x: minX - 4, z }, priority: i / 3, speed: 1.6 + 0.19 * i,
  });
}

// One shipwright checks the shutters. Another passes under the crane to the pier head.
const apron = DRY_DOCK.frame.x - DRY_DOCK.maxZ - 2;
rounds.push({
  role: 'dockhand', start: 5.5, end: 17.45, first: 1, speed: 1.21, priority: 0.05, door: { x: -2846.5, z: 747.5 },
  route: [{ x: apron, z: 742 }, { x: apron, z: 737, inspect: { x: apron + 2, z: 737 } },
    { x: apron, z: 725, inspect: { x: apron + 2, z: 725 } }, { x: apron - 5, z: 717 }, { x: apron - 5, z: 740 }],
}, {
  role: 'dockhand', start: 7.2, end: 20.8, first: 2, speed: 1.38, priority: 0.35, door: { x: -2827, z: CRANE.z },
  route: [{ x: -2816, z: CRANE.z }, { x: CRANE.x, z: CRANE.z, inspect: { x: CRANE.x, z: CRANE.z - 4 } },
    { x: -2784, z: CRANE.z, inspect: { x: -2770, z: CRANE.z } }],
});

const available = (c: Character) => !c.removed && c.alive &&
  (c.state === 'normal' || (c.state === 'swimming' && c.brain?.southbank?.role === 'swimmer')) &&
  (c.brain?.mode === 'browse' || c.brain?.mode === 'chat') && c.staggerTimer <= 0;

export class SouthbankLife {
  // Keep a frightened or injured person's place empty for the rest of this visit.
  private readonly people: (Character | undefined)[] = [];
  constructor(private readonly sim: Sim) {}

  stream(player: V2, room: number, arriving: boolean): number {
    const sim = this.sim;
    const { x, z } = player;
    if (!rectContains(MARKET.rect, x, z, 135) && !rectContains(MARKET_PARK, x, z, 135) &&
      !rectContains(ALDER_POOL, x, z, 135) && distance(player, DRY_DOCK.frame) > 140 && distance(player, CRANE) > 140) {
      if (this.people.length && this.people.every(c => !c || c.removed || !c.brain?.southbank)) this.people.length = 0;
      return 0;
    }
    const enabled = sim.ambient && sim.streetCrime.pavements && !sim.traffic.onTheClock && sim.players.length === 1;
    let came = 0;
    for (const [index, round] of rounds.entries()) {
      const { role, route, start, end, first, priority, door } = round;
      const p = route[first]!, d = distance(p, player);
      const active = enabled && sim.clock.hours >= start && sim.clock.hours < end && priority < sim.peds.density &&
        !(role === 'walker' && sim.weather.state.rain > 0.5);
      const existing = this.people[index];
      if (existing) {
        const duty = existing.brain?.southbank;
        if (duty && !existing.removed) {
          if (!active) duty.leaving = true;
          continue;
        }
        // A clerk streamed out while the player drove across the inlet
        // can return immediately. Someone chased away stays away this visit.
        if ((!duty || !existing.alive) && d <= 120 && active) continue;
        this.people[index] = undefined;
      }
      if (!active || d > 106 || came >= room || !sim.crowd.clearAt(p.x, p.z)) continue;
      const visible = (q: V2) => sim.roadVisible(q.x, q.z, 87);
      const walkIn = !arriving && visible(p);
      // Looking north at opening time from a counter, the player often sees
      // both the vendor's post and the north entrance. The opposite end of
      // the same aisle has a clear path to that post, too.
      let from = walkIn ? door : p;
      if (walkIn && visible(door) && (role === 'vendor' || role === 'shopper')) {
        from = { x: door.x, z: 2 * Z - door.z };
      }
      if ((walkIn && visible(from)) || distance(player, from) < 1.6 ||
        sim.characters.some(c => !c.removed && distance(c.pos, from) < 0.99) ||
        sim.vehicles.some(v => !v.removed && distance(v.pos, from) < 2.94)) continue;
      const rng = new Rng(hashInts(sim.seed, 0x51d3, index));
      const look = randomAppearance(rng, 'civilian');
      if (role === 'swimmer') {
        look.shirt = look.pants = rng.pick([0x1b2837, 0x253644, 0x202229]);
        look.hat = 0;
      } else if (role === 'vendor') {
        look.shirt = shirts[MARKET_STALLS[index]!.stock];
        look.hat = rng.chance(0.44) ? look.shirt : 0;
      }
      const c = this.people[index] = sim.spawnCharacter('civilian', from.x, from.z, role === 'dockhand' ? workwear(rng, look) : look);
      if (role === 'swimmer' && !walkIn) {
        c.state = 'swimming';
        c.pos.y = WATER_Y - SWIM_FLOAT;
      }
      c.owner = 'ped';
      const b = c.brain = makeBrain('browse');
      const next = walkIn ? 0 : first;
      b.southbank = { role, index, next, leaving: false };
      c.heading = facing(from, walkIn ? route[0]! : role === 'vendor' ? MARKET_STALLS[index]! : route[(first + 1) % route.length]!);
      came++;
    }
    return came;
  }

  atPost(c: Character, b: PedBrain, dt: number): boolean {
    const duty = b.southbank!;
    const round = rounds[duty.index]!;
    if (!available(c)) {
      // Let the normal fight, flight, witness and recovery behaviours take over.
      b.southbank = undefined;
      c.hailTimer = 0;
      c.regard = null;
      return false;
    }
    const { next, leaving, role } = duty;
    const stop = round.route[next];
    const target = stop ?? round.door;
    if (distance(c.pos, target) > (role === 'vendor' ? 0.14 : 0.24)) {
      c.regard = null;
      c.hailTimer = 0;
      c.act = 'none';
      b.group = 0;
      b.mode = 'browse';
      this.sim.peds.steerTo(c, target.x, target.z, round.speed, dt);
      return true;
    }
    c.moveSpeed = 0;
    if (!stop) {
      this.people[duty.index] = undefined;
      b.southbank = undefined;
      [b.fromNode, b.toNode] = this.sim.world.walk.nearestWalk(c.pos.x, c.pos.z, 8)!;
      b.mode = 'wander';
      return false;
    }
    if (leaving && next === 0) {
      duty.next = round.route.length;
      return true;
    }
    if (role === 'vendor' && next === 1 && !leaving) {
      const player = this.sim.player;
      const pitch = MARKET_STALLS[duty.index]!;
      const greeting = player.state === 'normal' && distance(c.pos, player.pos) < 4.55;
      const buyer = this.people[MARKET_STALLS.length + Math.floor(duty.index / 3)];
      const chat = buyer && available(buyer) && buyer.regard === c;
      c.regard = chat ? buyer : greeting ? player : null;
      b.mode = chat ? 'chat' : 'browse';
      b.group = chat ? 2000000 + c.id : 0;
      c.act = chat ? 'none' : 'wait';
      if (greeting && !chat && b.waitTimer <= 0) {
        c.hailTimer = 1.21;
        b.waitTimer = 14;
      }
      c.hailTimer = Math.max(0, c.hailTimer - dt);
      b.waitTimer = Math.max(0, b.waitTimer - dt);
      c.heading = moveAngleTowards(c.heading, facing(c.pos, c.regard?.pos ?? pitch), 3 * dt);
      return true;
    }
    if (stop.inspect && !leaving) {
      c.act = 'wait';
      c.heading = moveAngleTowards(c.heading, facing(c.pos, stop.inspect), 3 * dt);
      if ((b.waitTimer += dt) < 4.62) return true;
      b.waitTimer = 0;
    }
    if (stop.counter !== undefined && !leaving) {
      const trader = this.people[stop.counter];
      const talk = trader && available(trader) && distance(c.pos, trader.pos) < 5;
      b.mode = talk ? 'chat' : 'browse';
      b.group = talk ? 2000000 + trader.id : 0;
      c.regard = talk ? trader : null;
      c.heading = moveAngleTowards(c.heading, facing(c.pos, c.regard?.pos ?? MARKET_STALLS[stop.counter]!), 3.4 * dt);
      if ((b.waitTimer += dt) < 6.3 + stop.counter % 5) return true;
      b.waitTimer = 0;
    }
    duty.next = (next + 1) % round.route.length;
    return true;
  }
}
