// The third chapter (src/sim/missions/whitlock.ts) played through by a scripted player: on foot over a grid of free ground,
// at the wheel along the roads and for the last stretch over the same grid, at the helm of a boat, and with a gun. He reads
// what the player reads: the objective, the markers and what the HUD counts.

import { clamp, wrapAngle } from '../../src/core/math';
import type { Character, Vehicle } from '../../src/sim/entities';
import type { PlayerInput } from '../../src/sim/input';
import { cedarSpots } from '../../src/sim/missions/cedarSpots';
import { HAIRPINS, upTheRoad } from '../../src/sim/missions/hunt';
import type { MissionCtx } from '../../src/sim/missions/runner';
import { Sim } from '../../src/sim/sim';
import { CEDAR_LANDING } from '../../src/world/country/harbour';
import { kestrelPoint } from '../../src/world/country/kestrelRoute';
import type { StaticWorld } from '../../src/world/staticWorld';
import { wayOver } from './angels_bot';
import { aimAt, input, teleport } from './helpers';
import { routeBot } from './story2_bots';

const DT = 1 / 60;
interface P {
  x: number;
  z: number;
}
const gap = (a: P, b: P) => Math.hypot(a.x - b.x, a.z - b.z);

export const CHAPTER3 = ['light_goods', 'gross_weight', 'counterweight', 'dead_weight', 'pound_for_pound', 'thin_air'] as const;
const BEFORE = ['wheels', 'delivery', 'repo', 'loose_lips', 'heatwave', 'big_score', 'shadow_play', 'room_service', 'showroom', 'off_the_road', 'rush_hour', 'last_call'];

/** The game as it is when `id` is offered. */
export function westSim(world: StaticWorld, id: string, opts: { seed?: number; god?: boolean; busy?: boolean; hour?: number } = {}): Sim {
  const sim = new Sim({ world, ambient: opts.busy ?? false, police: true, streetCrime: false, seed: opts.seed ?? 1, startHour: opts.hour ?? 14 });
  for (const m of [...BEFORE, ...CHAPTER3.slice(0, CHAPTER3.indexOf(id as never))]) sim.progress.markDone(m);
  sim.cheats.godMode = opts.god ?? true;
  for (const gun of ['pistol', 'smg'] as const) sim.player.inventory.give(gun, 900);
  sim.update(DT, input());
  return sim;
}

/** To the mission's marker, and E. */
export function begin(sim: Sim, id: string): MissionCtx {
  const marker = sim.interactions.markers.find((m) => m.kind === 'mission' && m.ref === id);
  if (!marker) throw new Error(`No marker for ${id}`);
  teleport(sim, marker.x, marker.z);
  for (let i = 0; i < 20; i++) sim.update(DT, input());
  sim.update(DT, input({ interact: true }));
  const m = sim.missions.active;
  if (m?.def.id !== id) throw new Error(`${id} did not start`);
  return m;
}

export interface Hands {
  /** On foot to `to`. */
  walk(to: P, sprint?: boolean): PlayerInput;
  /** At the wheel to `to`; within `stop` m of it he brakes. */
  drive(to: P, stop?: number, most?: number): PlayerInput;
  /** After somebody on the road, as fast as it will go. */
  chase(v: Vehicle): PlayerInput;
  /** At the helm to `to`. */
  sail(to: P, shun?: P | null): PlayerInput;
  /** Shoots at the nearest of `at` in sight; goes after them where none is. Null with nobody left. */
  fight(at: readonly Character[], closes?: boolean): PlayerInput | null;
  /** Into `v`, from where he stands. */
  board(v: Vehicle): PlayerInput;
  /** Stands still, in a vehicle or out of one. */
  halt(): PlayerInput;
  /** Key presses, a few times a second. */
  tap(): boolean;
}

export function hands(sim: Sim): Hands {
  const w = sim.world;
  const p = sim.player;
  let f = 0;
  let way: P[] = [];
  let goal: P | null = null;
  let kind = '';
  let again = 0;
  let was = { x: 0, z: 0, t: 0 };
  const along = (k: string, to: P, open: (x: number, z: number) => boolean, cell: number, near: number, renew: number): P => {
    const me = sim.playerPos();
    if (k !== kind || !goal || gap(goal, to) > 1.2 || sim.time > again) {
      [goal, kind] = [{ ...to }, k];
      const from = (x: number, z: number) => gap({ x, z }, me) < cell * 1.5 || open(x, z);
      const found = wayOver(from, me, to, cell);
      if (!found && process.env.WAYS) console.log(`no way: ${k} ${me.x.toFixed(1)},${me.z.toFixed(1)} -> ${to.x.toFixed(1)},${to.z.toFixed(1)}`);
      way = found ?? [to];
      again = sim.time + renew;
    }
    while (way.length > 1 && gap(way[0]!, me) < near) way.shift();
    return way[0]!;
  };
  const tap = () => Math.round(sim.time * 60) % 20 === 0;
  const halt = () => input(p.vehicle && p.vehicle.speed > 1 ? { brake: 1 } : { handbrake: true });
  const cars = (x: number, z: number, r: number, own: Vehicle | null) =>
    sim.vehicles.some((v) => {
      if (v === own || v.removed || v.speed > 2) return false;
      const [dx, dz] = [x - v.pos.x, z - v.pos.z];
      if (Math.abs(dx) + Math.abs(dz) > 12) return false;
      const [a, b] = [dx * Math.sin(v.heading) + dz * Math.cos(v.heading), dx * Math.cos(v.heading) - dz * Math.sin(v.heading)];
      return Math.abs(a) < v.halfL + r && Math.abs(b) < v.halfW + r;
    });
  // (Nobody climbs on to the dock at the lake from the beach beside it, and nobody walks along its edge.)
  const level = (x: number, z: number) => {
    const y = w.groundHeight(x, z);
    return w.groundHeight(x, z + 0.8) > y - 0.55 && w.groundHeight(x, z - 0.8) > y - 0.55 && w.groundHeight(x, z + 0.8) < y + 0.55 && w.groundHeight(x, z - 0.8) < y + 0.55;
  };
  let shot: { at: Character | null; health: number; t: number } = { at: null, health: 0, t: 0 };
  let bot: ReturnType<typeof routeBot> | null = null;
  let botOf: Vehicle | null = null;
  let roadTo: P = { x: 0, z: 0 };
  let back = 0;
  let still = 0;
  let waits = 0;
  const self: Hands = {
    tap,
    halt,
    walk(to, sprint = true) {
      f++;
      if (sim.time - was.t > 2.5) {
        if (gap(was, p.pos) < 0.6) goal = null;
        was = { x: p.pos.x, z: p.pos.z, t: sim.time };
      }
      const q = along('walk', to, (x, z) => w.waterDepth(x, z) < 0 && w.isFree(x, z, 0.45) && level(x, z) && !cars(x, z, 0.5, null), 1, 1, 6);
      const d = gap(q, p.pos);
      return input({ moveZ: gap(to, p.pos) < 0.5 ? 0 : 1, cameraYaw: Math.atan2(q.x - p.pos.x, q.z - p.pos.z), sprint: sprint && (d > 2 || gap(to, p.pos) > 5) });
    },
    drive(to, stop = 4, most = 60) {
      f++;
      const v = p.vehicle!;
      const d = gap(v.pos, to);
      if (botOf !== v) [bot, botOf] = [routeBot(sim, v, () => roadTo), v];
      roadTo = to;
      if (d < stop) return halt();
      if (d > 85) {
        kind = '';
        bot!.ai.maxSpeed = Math.min(most, v.spec.maxSpeed);
        const inp = bot!();
        const slow = v.speed > 9 + d * 0.16;
        return slow ? { ...inp, throttle: 0, brake: 0.7 } : inp;
      }
      // The last of it where no lane goes.
      if ((back -= DT) > 0) return input({ brake: 1, steer: f % 200 < 100 ? 0.6 : -0.6 });
      still = v.speed < 0.6 ? still + DT : 0;
      if (still > 1.8) {
        [still, back] = [0, 1.4];
        goal = null;
      }
      const q = along('drive', to, (x, z) => w.waterDepth(x, z) < 0 && w.isFree(x, z, v.halfW + 0.55) && !cars(x, z, v.halfW + 0.4, v), 1.5, 4 + v.speed * 0.25, 3);
      const off = wrapAngle(Math.atan2(q.x - v.pos.x, q.z - v.pos.z) - v.heading);
      let bend = Math.abs(off);
      for (const r of way.slice(0, 10)) if (gap(r, v.pos) < 6 + v.speed) bend = Math.max(bend, Math.abs(wrapAngle(Math.atan2(r.x - v.pos.x, r.z - v.pos.z) - v.heading)));
      const pace = Math.min(most, bend > 0.8 ? 4.5 : bend > 0.35 ? 7 : 13, 2.5 + d * 0.5);
      if (Math.abs(off) > 2.2 && d < 14) return input({ brake: 1 });
      return input({ throttle: v.speed < pace ? 0.8 : 0, brake: v.speed > pace + 2 ? 0.8 : 0, steer: clamp(-off * 2.2, -1, 1) });
    },
    chase(target) {
      const v = p.vehicle!;
      if (botOf !== v) [bot, botOf] = [routeBot(sim, v, () => roadTo), v];
      roadTo = target.pos;
      kind = '';
      bot!.ai.maxSpeed = v.spec.maxSpeed;
      return bot!();
    },
    sail(to, shun = null) {
      f++;
      const v = p.vehicle!;
      const d = gap(v.pos, to);
      const deep = (x: number, z: number) => w.waterDepth(x, z) > 0.9 && w.isFree(x, z, 4, true) && (!shun || gap({ x, z }, shun) > 82 || gap(v.pos, shun) < 82);
      let q = along(shun ? 'shun' : 'sail', to, deep, 4, 6, shun ? 1.5 : 6);
      if (shun && way.length === 1 && d > 15) {
        // No way past them now: he waits, for a while, and then goes all the same.
        if ((waits += DT) < 25) return halt();
        shun = null;
        q = along('sail', to, deep, 4, 6, 6);
      }
      if (d < 7) return halt();
      if ((back -= DT) > 0) return input({ brake: 1 });
      still = v.speed < 0.5 ? still + DT : 0;
      if (still > 2.5) [still, back] = [0, 2];
      const off = wrapAngle(Math.atan2(q.x - v.pos.x, q.z - v.pos.z) - v.heading);
      const pace = Math.min(Math.abs(off) > 0.8 ? 6 : 40, 4 + d * 0.35);
      return input({ throttle: v.speed < pace ? 1 : 0, brake: v.speed > pace + 2 ? 0.5 : 0, steer: clamp(-off * 2.4, -1, 1) });
    },
    fight(at, closes = true) {
      f++;
      let best: Character | null = null;
      let far = Infinity;
      let next: Character | null = null;
      let nd = Infinity;
      const me = sim.playerPos();
      for (const c of at) {
        if (!c.alive || c.removed) continue;
        const d = gap(c.pos, me);
        if (d < nd) [next, nd] = [c, d];
        if (d < far && d < 42 && w.lineOfSight(me.x, me.y + 1.5, me.z, c.pos.x, c.pos.y + 1.2, c.pos.z)) [best, far] = [c, d];
      }
      if (!next) return null;
      if (!best) {
        if (!closes) return input();
        return self.walk(next.pos);
      }
      // (Nothing hit for a while: there is something between them, and he goes closer.)
      if (shot.at !== best || best.health < shot.health) shot = { at: best, health: best.health, t: sim.time };
      if (sim.time - shot.t > 5 && far > 4) return sim.time - shot.t > 8 ? ((shot.t = sim.time), input()) : self.walk(best.pos);
      p.inventory.current = 'smg';
      const go = f % 40 < 22;
      return aimAt(sim, { x: best.pos.x, y: best.pos.y + 1.15, z: best.pos.z }, { aim: true, fire: go, firePressed: go && f % 40 === 0, reload: false });
    },
    board(v) {
      f++;
      const d = gap(v.pos, p.pos);
      const ready = d < v.halfL + 1.6;
      const side = { x: v.pos.x + Math.cos(v.heading) * (v.halfW + 0.7), z: v.pos.z - Math.sin(v.heading) * (v.halfW + 0.7) };
      if (v.spec.class === 'boat' || p.state === 'swimming') return input({ moveZ: d < 2.5 ? 0 : 1, sprint: true, cameraYaw: Math.atan2(v.pos.x - p.pos.x, v.pos.z - p.pos.z), enterExit: d < v.halfL + 3 && tap() });
      if (ready && gap(side, p.pos) < 1.2) return input({ enterExit: tap() });
      return gap(side, p.pos) < 2 ? input({ moveZ: 1, cameraYaw: Math.atan2(side.x - p.pos.x, side.z - p.pos.z), enterExit: ready && tap() }) : self.walk(side);
    },
  };
  return self;
}

export interface Way {
  /** Gross Weight: with the papers, and so many pallets; or by the water. */
  by?: 'gate' | 'water';
  pallets?: number;
  /** Counterweight. */
  down?: 'with' | 'without';
  /** Thin Air. */
  to?: 'vera' | 'whitlock';
}

/** What he does each frame of `m`. */
export function player(sim: Sim, m: MissionCtx, how: Way = {}): () => PlayerInput {
  const h = hands(sim);
  const p = sim.player;
  const spots = cedarSpots(sim.world);
  const says = (re: RegExp) => re.test(m.objectiveText);
  const mine = (kind: string) => m.vehicles.find((v) => v.kind === kind && !v.removed && !v.driver && v.drivable);
  const gangs = () => m.characters.filter((c) => c.role === 'gang' && c.alive && !c.removed);
  const out = () => (p.vehicle && p.vehicle.speed > 1 ? h.halt() : input({ enterExit: h.tap(), handbrake: true }));
  /** One of the job's own people. */
  const known = (id: string) => sim.characters.find((c) => c.contact === id && !c.removed);
  const marker = (re: RegExp) => m.markers.find((k) => re.test(k.label ?? ''));
  /** Whoever is in a car close by, where there is no driving on before they are dealt with. */
  const carCrew = () => gangs().filter((c) => gap(c.pos, p.pos) < 45 && Math.abs(c.pos.y - p.pos.y) < 5);
  const E = () => input({ interact: h.tap() });
  /** To a place by car, and the last of it on foot. */
  const gets = (to: P, near: number): PlayerInput => {
    const v = p.vehicle;
    if (v) return gap(v.pos, to) < near ? out() : h.drive(to, near);
    return h.walk(to);
  };
  const crumbs: P[] = [];

  const lightGoods = (): PlayerInput => {
    const courier = known('courier');
    const bike = m.vehicles.find((v) => v.kind === 'scooter' && v.driver && !v.driver.isPlayer);
    if (says(/Follow the courier|She has stopped/) && courier) {
      if (crumbs.length === 0 || gap(crumbs.at(-1)!, courier.pos) > 1) crumbs.push({ x: courier.pos.x, z: courier.pos.z });
      if (says(/stopped/)) return input();
      const d = gap(courier.pos, p.pos);
      if (d < 13) return input();
      return h.walk(crumbs[Math.max(0, crumbs.length - 14)]!, d > 24);
    }
    if (says(/Take the scooter|Ride beside/)) {
      if (!p.vehicle) return h.board(mine('scooter') ?? p.vehicle ?? m.vehicles[1]!);
      if (!bike) return h.halt();
      const d = gap(bike.pos, p.pos);
      // By the way he came, as one follows anybody.
      if (crumbs.length === 0 || gap(crumbs.at(-1)!, bike.pos) > 3) crumbs.push({ x: bike.pos.x, z: bike.pos.z });
      if (d > 14) {
        const me = p.vehicle;
        let at = 0;
        for (let i = 0; i < crumbs.length; i++) if (gap(crumbs[i]!, me.pos) <= gap(crumbs[at]!, me.pos)) at = i;
        const aim = crumbs[Math.min(crumbs.length - 1, at + 2 + Math.round(me.speed * 0.2))]!;
        const turn = wrapAngle(Math.atan2(aim.x - me.pos.x, aim.z - me.pos.z) - me.heading);
        const ok = Math.abs(turn) > 0.5 ? 9 : 24;
        return input({ throttle: me.speed < ok ? 1 : 0, brake: me.speed > ok + 2 ? 0.7 : 0, steer: clamp(-turn * 2, -1, 1) });
      }
      const v = p.vehicle;
      const k = d < 9 ? 1.6 : 0;
      const ahead = { x: bike.pos.x + Math.sin(bike.heading) * 4 - Math.cos(bike.heading) * k, z: bike.pos.z + Math.cos(bike.heading) * 4 + Math.sin(bike.heading) * k };
      const off = wrapAngle(Math.atan2(ahead.x - v.pos.x, ahead.z - v.pos.z) - v.heading);
      const pace = bike.speed + (d > 5 ? 5 : 0.6);
      return input({ throttle: v.speed < pace ? 1 : 0, brake: v.speed > pace + 2 ? 0.6 : 0, steer: clamp(-off * 2, -1, 1) });
    }
    if (says(/Pick up/)) {
      const at = marker(/case/i)!;
      return p.vehicle ? out() : h.walk(at);
    }
    if (says(/Take the case/)) return gets(spots.clock, 14);
    return input();
  };

  const grossWeight = (): PlayerInput => {
    const { kiln, scales } = spots;
    const crew = carCrew();
    const air = () => m.vehicles.filter((v) => v.kind === 'van' && !v.removed).sort((a, b) => gap(a.pos, p.pos) - gap(b.pos, p.pos))[0]!;
    if (!p.vehicle && m.checkpointReached >= 2 && crew.length > 0) return h.fight(crew)!;
    if (says(/Take the delivery van/)) return h.board(how.by === 'water' ? mine('dinghy')! : mine('van')!);
    if (says(/Get in the (delivery )?van|Get back in the (delivery )?van/)) return p.vehicle ? out() : h.board(air());
    if (says(/to the gate on Kiln/)) return h.drive(kiln.gate, 3);
    if (says(/Stop at the doors/)) return h.drive(kiln.doors, 2.5);
    if (says(/Wait while|Wait for more/)) {
      const n = Number(/(\d+) PALLETS/.exec(m.counter ?? '')?.[1] ?? 0);
      return n < (how.pallets ?? 4) ? input({ handbrake: true }) : h.drive({ x: kiln.gate.x + 9, z: kiln.gate.z }, 1);
    }
    if (says(/out of the gate/)) return h.drive({ x: kiln.gate.x + 9, z: kiln.gate.z }, 1);
    if (says(/Land on Kiln/)) return p.vehicle ? (gap(p.pos, kiln.landing) < 20 && p.vehicle.speed < 2 ? out() : h.sail({ x: kiln.landing.x - 14, z: kiln.landing.z })) : p.state === 'swimming' ? input({ moveZ: 1, sprint: true, jump: h.tap(), cameraYaw: Math.atan2(kiln.landing.x - p.pos.x, kiln.landing.z - p.pos.z) }) : h.walk(kiln.landing);
    if (says(/Get to the loaded van unseen|They have seen you/)) {
      const van = air();
      if (says(/They have seen/)) {
        const near = gangs().filter((c) => gap(c.pos, p.pos) < 24);
        return h.fight(near, false) && near.length ? h.fight(near)! : h.board(van);
      }
      const inp = h.board(van);
      // Low, and not while somebody looks this way.
      return m.counter ? input({ crouch: true }) : { ...inp, sprint: false, crouch: true };
    }
    if (says(/Shake off|weighbridge/)) {
      if (gap(p.pos, scales) < 20 && carCrew().length > 0) return p.vehicle ? out() : h.fight(carCrew())!;
      return p.vehicle ? h.drive(scales, 3) : h.board(air());
    }
    return h.halt();
  };

  let back = 0;
  let still = 0;
  let lean = 0.6;
  const downhill = (): PlayerInput => {
    const v = p.vehicle!;
    const s = upTheRoad(v.pos.x, v.pos.z);
    // (Over the bridge it is straight on.)
    const { over } = spots.top;
    if (s < 12 && gap(v.pos, over) < 7) return h.halt();
    if ((back -= DT) > 0) return input({ brake: 1, steer: lean });
    still = v.speed < 0.6 ? still + DT : 0;
    if (still > 1.8) [still, back, lean] = [0, 1.5, -lean];
    const at = s < 12 ? { x: over.x, z: Math.min(over.z, v.pos.z + 14), heading: Math.PI } : kestrelPoint(s - 6 - v.speed * 0.55);
    const van = s > 395 && s < 480;
    const side = van ? -2.1 : 1.3;
    const off = wrapAngle(Math.atan2(at.x + Math.cos(at.heading) * side - v.pos.x, at.z - Math.sin(at.heading) * side - v.pos.z) - v.heading);
    const bend = HAIRPINS.some(([a, b]) => s - v.speed * 1.6 < b + 14 && s > a - 8);
    const pace = bend ? 8.5 : van ? 12 : 17;
    return input({ throttle: v.speed < pace ? 1 : 0, brake: v.speed > pace + 1.5 ? 0.8 : 0, steer: clamp(-off * 1.9, -1, 1) });
  };
  const counterweight = (): PlayerInput => {
    if (says(/Board the Sky Tram/)) return gap(p.pos, spots.board) < 1.6 ? E() : h.walk(spots.board, false);
    if (says(/Get rid of/)) return h.fight(gangs()) ?? input();
    if (says(/Take Finch's car/)) return h.board(mine('sedan')!);
    const who = known('whitlock')!;
    if (says(/Stop beside/)) {
      if (how.down !== 'without') return gap(p.pos, who.pos) < 9 ? h.halt() : h.drive(who.pos, 6, 6);
      return gap(p.pos, kestrelPoint(1e6)) < 60 && upTheRoad(p.pos.x, p.pos.z) > 1e6 ? input() : downTop();
    }
    if (says(/Drive down/)) return downTop();
    return h.halt();
  };
  /** From the lodge's forecourt onto the road, and down it. */
  const downTop = (): PlayerInput => {
    const s = upTheRoad(p.pos.x, p.pos.z);
    const on = kestrelPoint(s);
    return p.pos.z < -600 && p.pos.z < -640 + 15 && gap(on, p.pos) > 7 ? h.drive(kestrelPoint(s - 14), 1, 7) : downhill();
  };

  const deadWeight = (): PlayerInput => {
    const { ship, lighthouse } = spots;
    const patrol = m.vehicles.find((v) => v.spec.class === 'boat' && v.driver && !v.driver.isPlayer);
    if (says(/Take a boat/)) {
      const boat = mine('dinghy')!;
      return gap(p.pos, CEDAR_LANDING) < 14 || gap(p.pos, boat.pos) < 9 ? h.board(boat) : h.walk(CEDAR_LANDING);
    }
    if (says(/Cross to|They hear|Get out of their/)) {
      if (gap(p.pos, ship.ladder) < 8) return { ...h.halt(), interact: h.tap() };
      return h.sail(ship.ladder, patrol?.pos ?? null);
    }
    if (says(/Go forward|They have seen/)) {
      if (gap(p.pos, ship.slip) < 2) return E();
      const near = gangs().filter((c) => gap(c.pos, p.pos) < 30);
      if (says(/They have seen/) && near.length) return h.fight(near)!;
      const inp = h.walk(ship.slip, false);
      return m.counter ? input({ crouch: true }) : { ...inp, crouch: true };
    }
    if (says(/Jump over/)) return gap(p.pos, ship.rail) > 4 && p.pos.y > 3 ? h.walk(ship.rail) : input({ moveZ: 1, sprint: true, jump: h.tap(), cameraYaw: Math.atan2(ship.below.x - p.pos.x, ship.below.z - p.pos.z) });
    if (says(/Swim to/)) return h.board(mine('speedboat')!);
    if (says(/Get to the lighthouse/)) return h.sail(lighthouse);
    return input();
  };

  const poundForPound = (): PlayerInput => {
    const { yard, clock } = spots;
    const who = known('whitlock');
    if (says(/Go to the rivet/)) {
      if (!p.vehicle) {
        const car = sim.nearestVehicle(p.pos.x, p.pos.z, 60, (v) => v.spec.class === 'car' && !v.driver && v.drivable);
        return car ? h.board(car) : input();
      }
      return h.drive(yard.arrive, 5);
    }
    if (says(/Fight your way|Stop them/)) return p.vehicle ? out() : (h.fight(gangs()) ?? h.walk({ x: who!.pos.x, z: who!.pos.z - 1.4 }));
    if (says(/Get in a car/)) return h.board(mine('sports') ?? mine('van')!);
    if (says(/Stop for/)) return p.vehicle ? (gap(p.pos, who!.pos) > 14 ? h.drive(who!.pos, 8, 8) : h.halt()) : input();
    if (says(/Take Whitlock/)) {
      if (gap(p.pos, clock) < 30 && carCrew().some((c) => gap(c.pos, p.pos) < 42)) return p.vehicle ? out() : h.fight(carCrew())!;
      return p.vehicle ? h.drive(clock, 11) : h.board(mine('sports') ?? who!.vehicle!);
    }
    return h.halt();
  };

  const thinAir = (): PlayerInput => {
    const { lake } = spots;
    const finch = known('finch');
    const her = finch?.vehicle;
    if (says(/Get in the Nightjar|Get a car/)) return h.board(mine('sports') ?? sim.nearestVehicle(p.pos.x, p.pos.z, 80, (v) => v.drivable && !v.driver)!);
    if (says(/Stay with|escort/) && her) return gap(her.pos, lake.dock) < 60 && gap(p.pos, lake.dock) < 90 ? h.drive({ x: lake.dock.x + 44, z: lake.dock.z }, 6) : gap(her.pos, p.pos) > 20 ? h.chase(her) : h.halt();
    if (says(/last of her people|Walk out/)) {
      if (p.vehicle) return out();
      const near = gangs().filter((c) => !c.vehicle);
      return (near.length ? h.fight(near) : null) ?? h.walk(finch!.pos);
    }
    if (says(/Walk Isolde/)) {
      const to = how.to === 'vera' ? lake.vera : lake.whitlock;
      const turned = gap(p.pos, lake.whitlock) > 6 || walked;
      walked ||= turned;
      return h.walk(how.to === 'vera' || turned ? to : { x: lake.dock.x - 14, z: lake.dock.z }, false);
    }
    return h.halt();
  };
  let walked = false;

  const by: Record<string, () => PlayerInput> = { light_goods: lightGoods, gross_weight: grossWeight, counterweight, dead_weight: deadWeight, pound_for_pound: poundForPound, thin_air: thinAir };
  return by[m.def.id]!;
}

/** Plays on until the job is over, or `max` seconds have gone. True if it was done. */
export function play(sim: Sim, m: MissionCtx, how: Way = {}, max = 600, each?: (t: number) => void): boolean | null {
  const acts = player(sim, m, how);
  let done: boolean | null = null;
  const off = sim.events.on('missionEnded', (e) => (done = e.passed));
  let t = 0;
  for (; t < max && done === null; t += DT) {
    sim.update(DT, acts());
    each?.(t);
  }
  // And what is said at the end of it.
  for (let k = 0; done && k < 40 && sim.missions.active === m; k += DT) sim.update(DT, input());
  off();
  return done;
}
