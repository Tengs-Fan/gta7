// A new game's opening (src/sim/missions/opening.ts): the bus, the look down the street, Lou on the phone; short, over at
// a key, and nothing of it left behind.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CameraController } from '../../src/render/camera';
import { BUS_DOOR } from '../../src/sim/streetLife';
import { BusExit } from '../../src/render/people/busExit';
import { beginOpening, endOpening } from '../../src/sim/missions/opening';
import { missionSpots } from '../../src/sim/missions/spots';
import { gpsRoute } from '../../src/ui/mapRender';
import { callers } from '../../src/sim/witnesses';
import { laneDX, laneDZ, laneX, laneZ } from '../../src/world/roads';
import { input, makeSim, step } from './helpers';

const DT = 1 / 60;

function begun(ambient = false) {
  const sim = makeSim({ ambient, police: false });
  const home = { ...sim.player.pos };
  expect(beginOpening(sim)).toBe(true);
  return { sim, home, o: sim.missions.opening! };
}

describe("a new game's opening", () => {
  it('plays each footfall once even with two renders per tick', () => {
    const { sim } = begun();
    const foot = new BusExit();
    const cues: string[] = [];
    foot.onStep = (_bus, cue) => cues.push(cue);
    for (let n = 0; n < 90; n++) {
      sim.update(DT, input());
      foot.sync(sim);
      foot.sync(sim);
    }
    expect(cues).toEqual(['tread', 'kerb', 'kerb']);
  });

  it('holds the bus with both leaves open, clears the step, then shuts it before departure', () => {
    const { sim, home, o } = begun();
    const { bus, dx, dz, kerb } = o;
    expect((kerb.x - bus.pos.x) * dx + (kerb.z - bus.pos.z) * dz).toBeCloseTo(BUS_DOOR.z, 4);
    expect(bus.doorOpen).toBe(true);
    step(sim, 1.28);
    expect(sim.player.pos.x).toBeCloseTo(kerb.x, 3);
    expect(sim.player.pos.z).toBeCloseTo(kerb.z, 3);
    expect(bus.doorOpen).toBe(true);
    step(sim, 0.8);
    expect(bus.doorOpen).toBe(false);
    expect(bus.speed).toBe(0);
    step(sim, 1.8);
    expect(bus.speed).toBeGreaterThan(1);
    // He must arrive by walking. The cut used to move him nearly two metres.
    expect(Math.hypot(sim.player.pos.x - home.x, sim.player.pos.z - home.z)).toBeLessThan(0.18);
  });

  it('lets him off a bus that drives away, and is over within 12 s with him where a new game puts him', () => {
    const { sim, home, o } = begun(true);
    const at = { ...o.bus.pos };
    expect(Math.hypot(sim.player.pos.x - home.x, sim.player.pos.z - home.z)).toBeGreaterThan(1);
    const shots = new Set<string>();
    let t = 0;
    for (; t < 20 && sim.missions.opening; t += DT) {
      shots.add(o.shot);
      sim.update(DT, input());
      expect(sim.player.state).toBe('normal');
    }
    expect([...shots]).toEqual(['bus', 'street', 'phone']);
    expect(t).toBeLessThan(12);
    expect(Math.hypot(o.bus.pos.x - at.x, o.bus.pos.z - at.z)).toBeGreaterThan(20);
    expect(sim.player.pos.x).toBeCloseTo(home.x, 1);
    expect(sim.player.pos.z).toBeCloseTo(home.z, 1);
    expect(sim.player.phoneTimer).toBe(0);
    expect(sim.player.health).toBe(sim.player.maxHealth);
    const x = sim.player.pos.x;
    step(sim, 1, input({ moveZ: 1, cameraYaw: Math.PI / 2 }));
    expect(Math.abs(sim.player.pos.x - x)).toBeGreaterThan(1);
  });

  it.each(['jump', 'interact', 'firePressed', 'enterExit'] as const)('is over at once with %s, and the bus still leaves', (k) => {
    const { sim, home, o } = begun();
    step(sim, 1);
    const at = { ...o.bus.pos };
    sim.update(DT, input({ [k]: true }));
    expect(sim.missions.opening).toBeNull();
    expect(o.bus.doorOpen).toBe(false);
    expect(sim.player.vehicle).toBeNull();
    expect(Math.hypot(sim.player.pos.x - home.x, sim.player.pos.z - home.z)).toBeLessThan(0.1);
    step(sim, 6);
    expect(Math.hypot(o.bus.pos.x - at.x, o.bus.pos.z - at.z)).toBeGreaterThan(10);
  });

  it.each([false, true])('keeps him in every picture and hands the view over behind him with reduced motion %s', (still) => {
    const { sim } = begun();
    const cam = new CameraController(16 / 9);
    cam.mode = 'play';
    cam.reducedMotion = still;
    cam.reset(sim);
    let frames = 0;
    while (sim.missions.opening && frames < 900) {
      sim.update(DT, input());
      if (!sim.missions.opening) break;
      cam.update(DT, sim, false);
      cam.camera.updateMatrixWorld(true);
      const view = cam.camera.getWorldDirection(new THREE.Vector3());
      expect(Math.cos(cam.listenerYaw - Math.atan2(view.x, view.z))).toBeCloseTo(1, 6);
      const p = new THREE.Vector3(sim.player.pos.x, sim.player.pos.y + 1.5, sim.player.pos.z).project(cam.camera);
      expect(p.z, `frame ${frames}`).toBeLessThan(1);
      expect(Math.max(Math.abs(p.x), Math.abs(p.y)), `frame ${frames}`).toBeLessThan(0.9);
      frames++;
    }
    cam.update(DT, sim, false);
    expect(Math.cos(cam.yaw - sim.player.heading)).toBeGreaterThan(0.7);
  });

  it('takes the strollers off his stretch of pavement, on the side the lens is, and nobody else', () => {
    const sim = makeSim({ ambient: false, police: false });
    const home = { ...sim.player.pos };
    const road = sim.roads.nearestLane(home.x, home.z);
    const lane = { dx: laneDX(road.lane, road.s), dz: laneDZ(road.lane, road.s) };
    const away = { x: (home.x - laneX(road.lane, road.s)) / road.dist, z: (home.z - laneZ(road.lane, road.s)) / road.dist };
    const put = (along: number, across = 0) => {
      // (Along the kerb lane there, and across to the pavement's far side.)
      const c = sim.spawnCharacter('civilian', home.x + lane.dx * along + away.x * across, home.z + lane.dz * along + away.z * across);
      c.owner = 'ped';
      return c;
    };
    const [near, behind, far, porch] = [put(6), put(-6), put(24), put(3, 9)];
    expect(beginOpening(sim)).toBe(true);
    const o = sim.missions.opening!;
    expect(o.dx * lane.dx + o.dz * lane.dz).toBeGreaterThan(0.99);
    expect([near.removed, behind.removed, far.removed, porch.removed]).toEqual([true, true, false, false]);
    while (sim.missions.opening!.shot === 'bus') step(sim, DT);
    // The cut to the street, from behind him: one coming up from there would be in the lens.
    const [later, ahead] = [put(-7), put(8)];
    while (sim.missions.opening!.shot === 'street') step(sim, DT);
    expect([later.removed, ahead.removed]).toEqual([false, true]);
    while (sim.missions.opening) step(sim, DT);
    expect(later.removed).toBe(true);
  });

  it('is no witness on the phone, and none in a multiplayer room', () => {
    const { sim } = begun();
    step(sim, 9);
    expect(sim.player.phoneTimer).toBeGreaterThan(0);
    expect(callers(sim)).toEqual([]);
    endOpening(sim);
    expect(sim.player.phoneTimer).toBe(0);
    expect(beginOpening(makeSim({ ambient: false, police: false, multiplayer: true }))).toBe(false);
  });
});

describe('the first car of the game', () => {
  it('is an empty one within 25 m of him, ahead and plain in view, with none nearer that has somebody in it', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const sim = makeSim({ seed, ambient: true });
      const { player: p } = sim;
      beginOpening(sim);
      sim.missions.start('wheels');
      // The camera behind him, as he stands and looks down the street when the bus has gone.
      const [view] = sim.players;
      let told = Infinity;
      for (let t = 0; t < told + 14; t += DT) {
        const h = p.heading;
        Object.assign(view!.cam, { x: p.pos.x - Math.sin(h) * 5, y: p.pos.y + 2.4, z: p.pos.z - Math.cos(h) * 5 });
        Object.assign(view!.camDir, { x: Math.sin(h), y: 0, z: Math.cos(h) });
        sim.update(DT, input());
        if (told === Infinity && sim.missions.active!.objectiveText === 'Steal a car') told = t;
        expect(t, `seed ${seed}: never told`).toBeLessThan(60);
      }
      const near = sim.vehicles
        .filter((v) => !v.removed && v.drivable && v.speed < 1.5 && v.spec.class === 'car' && !v.spec.police)
        .map((v) => ({ v, d: Math.hypot(v.pos.x - p.pos.x, v.pos.z - p.pos.z) }))
        .sort((a, b) => a.d - b.d);
      // (The cars parked along the kerb behind him are no nearer to hand: he looks down the street.)
      const ahead = (v: (typeof near)[number]['v']) => (v.pos.x - p.pos.x) * Math.sin(p.heading) + (v.pos.z - p.pos.z) * Math.cos(p.heading);
      const { v, d } = near.find((n) => !n.v.driver && ahead(n.v) > 0)!;
      expect(d, `seed ${seed}`).toBeLessThan(25);
      const seen = sim.world.lineOfSight(p.pos.x, p.pos.y + 1.7, p.pos.z, v.pos.x, v.pos.y + 1, v.pos.z);
      console.log(`[opening] seed ${seed}: ${v.kind} at ${d.toFixed(0)} m${v === sim.missions.active!.markers[0]?.vehicle ? ', Walt\'s' : ''}, seen ${seen}, somebody\'s car at ${near.find((n) => n.v.driver)?.d.toFixed(0) ?? '-'} m`);
      expect(seen, `seed ${seed}`).toBe(true);
      expect(near.filter((n) => n.v.driver && n.d < d).length, `seed ${seed}: somebody's car stands nearer`).toBe(0);
    }
  }, 400_000);

  it('is led down Azur Ave to her garage in the city that has the tower at its end, and by no longer way than another', () => {
    const sim = makeSim({});
    const { layout } = sim.world;
    if (!layout.sights.some((q) => q.id === 'tower')) return;
    const by = sim.roads.node(5, 8);
    const to = missionSpots(sim.world).louBay;
    const len = (r: Array<{ x: number; z: number }>) => r.slice(1).reduce((l, q, i) => l + Math.hypot(q.x - r[i]!.x, q.z - r[i]!.z), 0);
    const [plain, led] = [gpsRoute(sim, to.x, to.z, 0, true), gpsRoute(sim, to.x, to.z, 0, true, by)];
    expect(led.some((q) => Math.hypot(q.x - by.x, q.z - by.z) < 1)).toBe(true);
    expect(len(led)).toBeLessThan(len(plain) + 60);
  });
});
