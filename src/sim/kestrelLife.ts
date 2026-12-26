// Kestrel's open-air venues have no shop rooms or city pavement to post people on.
// Their staff and guests come and go together. Hikers still stream on the ordinary walk graph.
import { moveAngleTowards, wrapAngle, type V2 } from '../core/math';
import { Rng } from '../core/rng';
import { KESTREL_BOX } from '../world/country/kestrel';
import { KESTREL_VIEWPOINTS } from '../world/country/kestrelSafety';
import { HALL, PLATFORMS } from '../world/country/kestrelVenues';
import { toWorld } from '../world/frame';
import { hashInts, rectContains } from '../world/layout';
import { randomAppearance } from './appearance';
import { makeBrain, type PedBrain } from './brains';
import type { Character } from './entities';
import type { Sim } from './sim';

interface Post extends V2 {
  role: Exclude<PedBrain['kestrel'], 'hiker' | undefined>;
  yaw: number;
}

const SERVER: Post = { ...toWorld(HALL, -3.72, 0), role: 'barista', yaw: Math.PI / 2 };
const COUNTER = [SERVER];
const STOPS: Post[][] = [
  COUNTER,
  ...PLATFORMS.map(({ frame, out }): Post[] => [
    { ...toWorld(frame, out * 2.5, out * 3.4), role: 'host', yaw: frame.rot - out * Math.PI / 2 },
  ]),
  // Alongside the east end of the hearth, clear of both benches and the aisle to the fire.
  [
    { ...toWorld(HALL, 2.9, -5.03), role: 'local', yaw: -0.73 },
    { ...toWorld(HALL, 2.69, -3.42), role: 'local', yaw: -2.99 },
  ],
  ...KESTREL_VIEWPOINTS.map(({ x, z }, i): Post[] => {
    // Inside the two log bumpers, off the gravel. The east side falls away quickly beyond 8 m.
    const side = i ? 1 : -1;
    return [
      { x: x + side * 7.11, z: z - side * 1.15, role: 'photographer', yaw: side * 1.41 },
      { x: x + side * 7.6, z: z + side * 0.95, role: 'friend', yaw: side * 1.76 },
    ];
  }),
];
const COATS = [0xd85924, 0x2875ac, 0xe7a83b, 0x198174, 0xbc3c4d, 0x566bab];
const ARRIVE = 92;
const LEAVE = 127;
const distance = (a: V2, b: V2) => Math.hypot(a.x - b.x, a.z - b.z);
const posted = (c: Character) => !c.removed && c.alive && c.state === 'normal' &&
  (c.brain?.mode === 'browse' || c.brain?.mode === 'chat');

export class KestrelLife {
  private readonly here = new Map<Post[], Character[]>();
  private readonly friend = new WeakMap<Character, Character>();

  constructor(private readonly sim: Sim) {}

  get barista(): Character | null {
    const c = this.here.get(COUNTER)?.[0];
    return c && posted(c) && c.staggerTimer <= 0 && distance(c.pos, SERVER) < 0.65 ? c : null;
  }

  /** A line can outlast the opening gesture at the cups or towards the path past the fireplace. */
  serve(speaking = 0, tip = false): void {
    const c = this.barista;
    if (!c) return;
    const b = c.brain!;
    b.waitTimer = 2.1;
    b.modeTimer = Math.max(b.waitTimer, speaking);
    b.phase = tip ? 1 : 0;
    c.shopAct = 3;
    c.regard = this.sim.player;
  }

  /** A gap alone lets new hikers fill in behind every pair who meet at a bend. */
  fullTrail(quiet: boolean): boolean {
    let n = 0;
    for (const c of this.sim.characters) if (!c.removed && c.alive && c.brain?.kestrel === 'hiker') n++;
    return n >= (quiet ? 2 : 5);
  }

  hiker(c: Character): void {
    // The summit path's nodes run in order uphill. When the trail is quiet avoid
    // sending every walker the same way. Leave the initial coin toss on a tie.
    const b = c.brain!;
    let uphill = 0;
    for (const other of this.sim.characters) {
      const w = other.brain;
      if (!other.removed && other.alive && w?.kestrel === 'hiker' && w.mode === 'wander') uphill += Math.sign(w.toNode - w.fromNode);
    }
    if ((b.toNode - b.fromNode) * uphill > 0) {
      [b.fromNode, b.toNode] = [b.toNode, b.fromNode];
      c.heading = wrapAngle(c.heading + Math.PI);
    }
    b.kestrel = 'hiker';
    // Keep right so two packs pass without having to step off the trail on a bend.
    b.lateral = 0.56 + b.lateral * 0.1;
    c.appearance.shirt = COATS[c.id % COATS.length]!;
    c.appearance.hat = 0;
  }

  /** At the half-second population tick. A party cannot reappear while the player is still there. */
  stream(player: V2): void {
    if (!this.here.size && !rectContains(KESTREL_BOX, player.x, player.z, ARRIVE)) return;
    const sim = this.sim;
    for (const stop of STOPS) {
      const at = stop[0]!;
      const d = distance(at, player);
      const guests = this.here.get(stop);
      if (guests) {
        if (d > LEAVE && guests.every(c => c.removed || distance(c.pos, player) > ARRIVE)) {
          for (const c of guests) if (!c.removed) sim.removeCharacter(c);
          this.here.delete(stop);
        }
        continue;
      }
      if (d > ARRIVE) continue;
      const h = sim.clock.hours;
      if ((at.role === 'photographer' && (h < 6 || h >= 21 || sim.weather.state.rain > 0.4)) ||
          (at.role === 'local' && (h < 6 || h >= 23))) {
        this.here.set(stop, []);
        continue;
      }
      if (stop.some(p => sim.characters.some(c => !c.removed && distance(p, c.pos) < 0.95) ||
          sim.vehicles.some(v => !v.removed && distance(p, v.pos) < 2.9))) continue;
      const group = stop.map(p => this.arrive(p));
      if (group.length === 2) {
        const a = group[0]!, b = group[1]!;
        this.friend.set(a, b);
        this.friend.set(b, a);
        // Share CrowdView's alternating speaker, in a different group from conversations on city streets.
        a.brain!.group = b.brain!.group = 1000000 + a.id;
      }
      this.here.set(stop, group);
    }
  }

  private arrive(p: Post): Character {
    const rng = new Rng(hashInts(this.sim.seed, Math.round(p.x * 10), Math.round(p.z * 10)));
    const look = randomAppearance(rng, 'civilian');
    look.shirt = p.role === 'host' ? 0xcb3e29 : p.role === 'barista' ? 0x186655 : rng.pick(COATS);
    look.pants = rng.pick([0x323e4e, 0x312c2b, 0x434e55]);
    look.hat = 0;
    const c = this.sim.spawnCharacter('civilian', p.x, p.z, look);
    c.woman = p.role === 'barista' || (p.role === 'host' && p.yaw > 0);
    c.man = p.role === 'host' && !c.woman;
    c.heading = p.yaw;
    const b = c.brain = makeBrain('browse');
    b.kestrel = p.role;
    b.spotX = p.x;
    b.spotZ = p.z;
    b.spotYaw = p.yaw;
    return c;
  }

  /** Let normal civilian reactions take over on a threat. In the lodge or station duck under cover. */
  atPost(c: Character, b: PedBrain, dt: number): boolean {
    const role = b.kestrel;
    c.hailTimer = Math.max(0, c.hailTimer - dt);
    if ((role === 'barista' || role === 'local' || role === 'host') && (b.mode === 'flee' || b.mode === 'cower')) {
      b.mode = 'cower';
      b.modeTimer -= dt;
      c.moveSpeed = c.shopAct = c.hailTimer = 0;
      c.regard = null;
      if (b.modeTimer > 0) return true;
      b.mode = 'browse';
      b.threat = null;
    }
    if (b.mode === 'wander' && Math.hypot(b.spotX - c.pos.x, b.spotZ - c.pos.z) < 3) b.mode = 'browse';
    if (b.mode !== 'browse' && b.mode !== 'chat') {
      c.shopAct = c.hailTimer = 0;
      return false;
    }
    c.moveSpeed = 0;
    const player = this.sim.player;
    const near = distance(c.pos, player.pos);
    if (role !== 'barista' && Math.hypot(b.spotX - c.pos.x, b.spotZ - c.pos.z) > 0.22 && near > 1.7) {
      c.act = 'none';
      this.sim.peds.steerTo(c, b.spotX, b.spotZ, 1.24, dt);
      return true;
    }
    let yaw = b.spotYaw;
    if (role === 'barista') {
      b.modeTimer = Math.max(0, b.modeTimer - dt);
      b.waitTimer = Math.max(0, b.waitTimer - dt);
      if (b.modeTimer === 0) c.shopAct = 0;
      c.regard = near < 4.3 ? player : null;
    } else if (role === 'host') {
      // One wave as passengers arrive. Keep the boarding line clear.
      if (near > 9 || player.state === 'inFlight') b.phase = 0;
      if (near < 5.5 && player.state === 'normal' && b.phase !== 1) {
        b.phase = 1;
        c.hailTimer = 1.55;
      }
      c.act = 'wait';
      c.regard = near < 6 ? player : null;
      if (c.regard) yaw = moveAngleTowards(yaw, Math.atan2(player.pos.x - c.pos.x, player.pos.z - c.pos.z), 0.84);
    } else {
      const other = this.friend.get(c);
      const pair = other && posted(other) && distance(c.pos, other.pos) < 3;
      // Sunrise Point: take a portrait too. Give the friend time to turn, then wave into the lens.
      const t = (this.sim.time + b.group % 7) % 26;
      const portrait = pair && role !== 'local' && b.spotYaw > 0 && t >= 9 && t < 16;
      const talk = pair && !portrait && (role === 'local' || t >= 10);
      b.mode = talk ? 'chat' : 'browse';
      c.act = b.spotAct = 'none';
      if (talk || portrait) {
        yaw = Math.atan2(other.pos.x - c.pos.x, other.pos.z - c.pos.z);
        if (portrait && role === 'friend' && t > 11.6 && t < 13.1) c.hailTimer = 13.1 - t;
      }
      if (role === 'photographer' && !talk) {
        // A slow pan across the water before lowering the phone and turning back to a friend.
        if (!portrait) yaw += Math.sin(t * 0.56) * 0.27;
        const lift = portrait ? Math.min(t - 10.1, 15.5 - t) : Math.min(t - 0.8, 8.6 - t);
        if (lift > 0) {
          c.act = b.spotAct = 'film';
          b.phase = Math.min(1, lift / 0.76);
        }
      }
    }
    c.heading = moveAngleTowards(c.heading, yaw, 2.5 * dt);
    return true;
  }
}
