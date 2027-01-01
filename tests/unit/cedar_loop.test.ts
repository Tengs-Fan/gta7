import { expect, it } from 'vitest';
import { StreetcarRiders } from '../../src/render/people/streetcarRiders';
import { CameraController } from '../../src/render/camera';
import { Sim } from '../../src/sim/sim';
import { applyExt, parseExt, serializeExt } from '../../src/sim/saveExt';
import { WEST_END } from '../../src/sim/westEnd';
import { VEHICLE_SPECS } from '../../src/sim/specs';
import { busStops } from '../../src/world/busStops';
import { cedarLoop, CEDAR_SEAT } from '../../src/world/cedarLoop';
import { laneOffset, laneRight } from '../../src/world/roads';
import { input, teleport, world } from './helpers';

const DT = 1 / 60;

function fresh(multiplayer = false, seed = 37): Sim {
  return new Sim({ world: world(), seed, ambient: true, police: false, streetCrime: true, multiplayer });
}

it('connects both bridges, the pier and the market over legal turns, with two kerbs per stop', () => {
  const w = world();
  const { ways, stops } = cedarLoop(w);
  expect(new Set(stops.map(s => s.prop)).size).toBe(12);
  for (const way of [0, 1] as const) {
    const legs = [...ways[way]];
    const names = new Set(legs.map(l => l.line.name));
    for (const name of ['Gull Bridge', 'Orca Bridge', 'Keel St', 'Marine Pde', 'Cordage Ave']) expect(names.has(name)).toBe(true);
    let length = 0;
    for (const [i, lane] of legs.entries()) {
      const turns = lane.turns.filter(t => t.legal && ways[way].has(t.to));
      expect(turns).toHaveLength(1);
      expect(turns[0]!.to.id).toBe(legs[(i + 1) % legs.length]!.id);
      length += lane.length + turns[0]!.length;
    }
    expect(length).toBeGreaterThan(2400);
    expect(length).toBeLessThan(2500);
    const calls = stops.filter(s => s.way === way);
    expect(new Set(calls.map(s => s.name)).size).toBe(6);
    for (const s of calls) {
      expect(ways[way].has(s.lane)).toBe(true);
      expect(w.layout.props[s.prop]!.kind).toBe('lamp');
      expect(laneRight(s.lane, s.x, s.z) + laneOffset(s.lane)).toBeCloseTo(6, 0);
      expect(s.s).toBeGreaterThan(30);
      expect(s.lane.length - s.s).toBeGreaterThan(12);
      for (const d of [-1, 1.15, 1.95, 2.9]) expect(w.isFree(s.x + d * s.lane.dx, s.z + d * s.lane.dz, 0.4)).toBe(true);
    }
  }
});

it('registers queues once on approach in single player, leaving multiplayer and the original lines alone', () => {
  const base = busStops(world());
  for (const mp of [false, true]) {
    const sim = fresh(mp);
    expect(sim.buses.localService).toBe(!mp);
    expect(sim.buses.cedar.stream(sim, true)).toBe(false);
    expect(sim.buses.stops).toHaveLength(base.length);
    teleport(sim, -3807, 12);
    expect(sim.buses.cedar.stream(sim, true)).toBe(!mp);
    sim.buses.cedar.stream(sim, true);
    expect(sim.buses.stops).toHaveLength(base.length + (mp ? 0 : 12));
    expect(busStops(sim.world)).toHaveLength(base.length);
    expect(sim.buses.stops.slice(0, base.length).map(s => s.prop)).toEqual(base.map(s => s.prop));
  }
});

it('drives the two full circuits under its own steering without damage or crossing the kerb', () => {
  const { ways } = cedarLoop(world());
  for (const way of [0, 1] as const) {
    const sim = fresh();
    teleport(sim, -3572, 119);
    // Spawn the two departures, retaining just the one we are following.
    for (let i = 0; i <= way; i++) expect(sim.buses.cedar.stream(sim, true)).toBe(true);
    const bus = sim.vehicles.find(v => v.ai?.round === ways[way])!;
    for (const v of sim.vehicles.slice()) if (v !== bus) sim.removeVehicle(v);
    sim.ambient = false;
    expect(bus.spec).toBe(VEHICLE_SPECS.bus);
    expect(bus.ai!.steering.steer).toBeGreaterThan(bus.spec.steer);
    const start = bus.ai!.currentLane()!;
    const seen = new Set<number>();
    let completed = false;
    let outside = 0;
    const keys = input();
    for (let i = 0; i < 440 / DT; i++) {
      sim.update(DT, keys);
      if (!sim.world.isOnRoad(bus.pos.x, bus.pos.z)) outside++;
      const lane = bus.ai!.currentLane();
      if (!lane) continue;
      if (lane === start && seen.size > 1) { completed = true; break; }
      seen.add(lane.id);
    }
    expect(completed).toBe(true);
    expect(seen).toEqual(new Set([...ways[way]].map(l => l.id)));
    expect(outside).toBe(0);
    expect(bus.health).toBe(bus.spec.health);
  }
}, 30_000);

it('pulls in at the market, lets people off and on, then rejoins traffic', () => {
  // (A seed in which nobody crossing the road holds the bus up until those waiting give it up.)
  const sim = fresh(false, 41);
  const s = cedarLoop(sim.world).stops.find(p => p.name === 'Public Market' && p.way === 0)!;
  teleport(sim, s.x - s.lane.dx * 9, s.z - Math.cos(s.rot) * 2.3);
  sim.populate();
  const bus = sim.vehicles.find(v => v.cedarLoop)!;
  const stop = sim.buses.stops.indexOf(s);
  const waiting = sim.characters.filter(c => c.act === 'wait' && Math.hypot(c.pos.x - s.x, c.pos.z - s.z) < 4);
  const riders = new StreetcarRiders();
  let on = false, off = false, stood = 0, extra = 0;
  for (let t = 0; t < 45; t += DT) {
    sim.update(DT, input());
    const drawn = riders.update(sim.characters, [bus], s.x, s.z, DT, 'high');
    extra += drawn.length - sim.characters.length - riders.people.size;
    if (bus.atStop !== stop) {
      if (stood > 0 && bus.speed > 1) break;
      continue;
    }
    stood += DT;
    for (const c of sim.characters) {
      if (c.vehicle !== bus || c === bus.driver) continue;
      if (waiting.includes(c)) on = true;
      else off = true;
    }
  }
  expect(stood).toBeGreaterThan(5);
  expect(extra).toBe(0);
  expect(on).toBe(true);
  expect(off).toBe(true);
  expect(bus.atStop).toBe(-1);
  expect(bus.speed).toBeGreaterThan(1);
  expect(bus.health).toBe(bus.spec.health);
  const through = [...riders.people].find(c => waiting.some(w => w.id === c.id && w.appearance === c.appearance));
  expect(through).toBeDefined();
  for (let i = 0; i < 10 / DT; i++) riders.update([], [bus], bus.pos.x, bus.pos.z, DT, 'high');
  expect(through!.sit).toBe(1);
  expect(bus.passengers).toHaveLength(0);
  bus.ai = null;
  riders.update([], [bus], bus.pos.x, bus.pos.z, DT, 'high');
  expect(riders.people.size).toBe(0);
}, 15_000);

/** A real arrival at the pier, with pedestrians and the other traffic disabled. */
function arrival() {
  const sim = fresh();
  const pier = cedarLoop(sim.world).stops.find(p => p.way === 0 && p.name === 'Cedar Pier')!;
  teleport(sim, pier.x + 1.4, pier.z + 1.4);
  expect(sim.buses.cedar.stream(sim, true)).toBe(true);
  sim.ambient = false;
  const bus = sim.vehicles.find(v => v.cedarLoop)!;
  expect(sim.interactions.prompt()).toContain('front door');
  for (let i = 0; i < 30 / DT && bus.atStop < 0; i++) sim.update(DT, input());
  expect(bus.atStop).toBe(sim.buses.stops.indexOf(pier));
  expect(sim.interactions.prompt()).toContain('Press E to ride');
  return { sim, bus, p: sim.player };
}

it('rides from the pier without taking controls, using fuel, starting a job or claiming a car', () => {
  const { sim, bus, p } = arrival();
  const driver = bus.driver;
  const energy = bus.energy;
  const money = sim.progress.money;
  const initial = sim.progress.stats.distanceDriven;
  const cam = new CameraController(16 / 9);
  cam.mode = 'play';
  cam.reset(sim);
  sim.update(DT, input({ interact: true }));
  expect(p.vehicle?.id).toBe(bus.id);
  expect(p.seat).toBe(1);
  expect(bus.passengers[0]?.id).toBe(p.id);
  expect(sim.interactions.prompt()).toContain('Cedar Pier');
  cam.update(DT, sim, false);
  expect(cam.inside?.id).toBe(bus.id);
  const eye = cam.camera.position.clone();
  const dx = eye.x - bus.pos.x, dz = eye.z - bus.pos.z;
  expect(dx * Math.cos(bus.heading) - dz * Math.sin(bus.heading)).toBeCloseTo(CEDAR_SEAT.x);
  expect(eye.y - bus.pos.y).toBeGreaterThan(1.6);
  cam.look(100, -100);
  cam.update(DT, sim, false);
  expect(cam.camera.position.distanceTo(eye)).toBeLessThan(0.001);
  cam.cameraKey(sim);
  cam.update(DT, sim, false);
  expect(cam.inside).toBeNull();
  cam.cameraKey(sim);
  cam.update(DT, sim, false);
  expect(cam.inside?.id).toBe(bus.id);

  const saved = parseExt(serializeExt(sim));
  const restored = fresh();
  applyExt(restored, saved);
  expect(restored.player.vehicle).toBeNull();
  expect(Math.hypot(restored.player.pos.x - WEST_END.x, restored.player.pos.z - WEST_END.z)).toBeLessThan(5);

  const keys = input({ throttle: 1, steer: 1, fire: true, handbrake: true, horn: true, job: true });
  for (let i = 0; i < 15 / DT && bus.speed < 3; i++) sim.update(DT, keys);
  expect(sim.interactions.prompt()).toContain('Next stop Inlet');
  expect(bus.horn).toBe(false);
  expect(sim.activities.job).toBeNull();
  sim.update(DT, input({ enterExit: true }));
  expect(sim.interactions.prompt()).toContain('Stop requested');
  for (let i = 0; i < 140 / DT && p.vehicle; i++) sim.update(DT, input());
  expect(p.vehicle).toBeNull();
  expect(sim.buses.stops[bus.atStop]?.prop).toBe(cedarLoop(sim.world).stops.find(s => !s.way && s.name === 'Inlet')!.prop);
  expect(sim.world.isOnRoad(p.pos.x, p.pos.z)).toBe(false);
  expect(sim.world.isFree(p.pos.x, p.pos.z, 0.38)).toBe(true);
  expect(p.health).toBe(p.maxHealth);
  expect(bus.driver?.id).toBe(driver!.id);
  expect(bus.owner).toBe('traffic');
  expect(bus.energy).toBe(energy);
  expect(bus.passengers).toHaveLength(0);
  expect(sim.progress.stats.carsStolen).toBe(0);
  expect(sim.progress.stats.distanceDriven).toBe(initial);
  expect(sim.progress.money).toBe(money);
  expect(sim.wanted.level).toBe(0);
  cam.update(DT, sim, false);
  expect(cam.inside).toBeNull();
});

it('keeps the window clear and the riders across the aisle seated as people step off', () => {
  const { sim, bus, p } = arrival();
  sim.update(DT, input({ interact: true }));
  const riders = new StreetcarRiders();
  const alighting = sim.spawnCharacter('civilian', bus.pos.x, bus.pos.z);
  alighting.state = 'inVehicle';
  alighting.vehicle = bus;
  const draw = () => riders.update(sim.characters, [bus], p.pos.x, p.pos.z, DT, 'high');
  draw();
  const front = [...riders.people].filter(c =>
    (c.pos.x - bus.pos.x) * Math.sin(bus.heading) + (c.pos.z - bus.pos.z) * Math.cos(bus.heading) > 0);
  expect(front.length).toBeGreaterThan(0);
  alighting.vehicle = null;
  alighting.state = 'normal';
  draw();
  for (const c of front) {
    expect(riders.people.has(c)).toBe(true);
    expect(Math.hypot(p.pos.x - c.pos.x, p.pos.z - c.pos.z)).toBeGreaterThan(1.3);
  }
});

it('reserves the seat for free roam and keeps the normal driver-side F carjack', () => {
  const { sim, bus, p } = arrival();
  sim.wanted.setLevel(1);
  expect(sim.interactions.prompt()).toContain('Lose the police');
  sim.interactions.interact();
  expect(p.vehicle).toBeNull();
  sim.wanted.setLevel(0);
  teleport(sim, bus.pos.x + Math.cos(bus.heading) * 1.95, bus.pos.z - Math.sin(bus.heading) * 1.95);
  expect(sim.interactions.prompt()).toContain('carjack');
  sim.update(DT, input({ enterExit: true }));
  for (let i = 0; i < 140 && !p.vehicle; i++) sim.update(DT, input());
  expect(bus.driver?.id).toBe(p.id);
  expect(bus.ai).toBeNull();
  expect(sim.progress.stats.carsStolen).toBe(1);
  const other = arrival();
  expect(other.sim.missions.start('wheels')).toBe(true);
  expect(other.sim.buses.cedar.offer(other.sim, other.sim.players[0]!)?.accept).toBeUndefined();
});

it('can step off a blocked bus, and gets clear of one its driver abandons', () => {
  for (const abandoned of [false, true]) {
    const { sim, bus, p } = arrival();
    sim.update(DT, input({ interact: true }));
    for (let i = 0; i < 9 / DT && bus.atStop >= 0; i++) sim.update(DT, input());
    expect(bus.atStop).toBe(-1);
    if (abandoned) sim.removeCharacter(bus.driver!);
    else {
      sim.update(DT, input({ enterExit: true }));
      for (let i = 0; i < 4 / DT; i++) {
        bus.ai!.hold = true;
        sim.update(DT, input());
      }
      expect(sim.interactions.prompt()).toContain('again');
    }
    sim.update(DT, input({ enterExit: !abandoned }));
    expect(p.vehicle).toBeNull();
    expect(sim.world.isOnRoad(p.pos.x, p.pos.z)).toBe(false);
    expect(sim.world.isFree(p.pos.x, p.pos.z, 0.38)).toBe(true);
  }
});
