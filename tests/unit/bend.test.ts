// Saint-Azur as the player has it: the game, the server and a multiplayer client on one street plan, and what a job, a
// robbery, a gang war and an old save must find in it. (Every other unit test stands on the straight grid.)

import { describe, expect, it } from 'vitest';
import { bentShoreInfo } from '../../src/audio/ambience';
import { Predictor } from '../../src/net/predictor';
import { places } from '../../src/sim/activities/places';
import { completionRows } from '../../src/sim/completion';
import { gangAt, turfBorders } from '../../src/sim/gangs';
import { applySave, parseSave, serialize } from '../../src/sim/progress';
import { applyExt, saveCodecKeys, serializeExt } from '../../src/sim/saveExt';
import { Sim } from '../../src/sim/sim';
import { gpsRoute } from '../../src/ui/mapRender';
import { WATER_Y } from '../../src/world/constants';
import { CAUSEWAY } from '../../src/world/country';
import { toWorld } from '../../src/world/frame';
import { rectContains } from '../../src/world/layout';
import { reachesStreet } from '../../src/world/onFoot';
import { nearestOnLine } from '../../src/world/outline';
import { laneHeading, laneX, laneZ } from '../../src/world/roads';
import { StaticWorld } from '../../src/world/staticWorld';
import { GRID_PLAN } from '../../src/world/streets';
import { diveSpot } from '../../src/world/terrain';
import { input, step, teleport } from './helpers';

const W = new StaticWorld();
const game = (seed: number, opts = {}) => new Sim({ world: new StaticWorld(), ambient: true, police: true, serviceVehicles: true, streetCrime: true, seed, ...opts });

it("is the city of the game, of a server and of its client", () => {
  expect(['bend', 'lakefront']).toContain(W.layout.plan.name);
  const sum = (w: StaticWorld) => JSON.stringify([w.layout.buildings.map((b) => [b.frame, b.tiers]), w.layout.props.map((p) => [p.kind, p.x, p.z, p.rot]), w.roads.nodes.map((n) => [n.x, n.z]), w.roads.lanes.map((l) => [l.from, l.to, l.length]), w.layout.parking]);
  expect(sum(new Predictor().sim.world)).toBe(sum(W));
});

it('runs the same twice from one seed', () => {
  const run = () => {
    const sim = game(5);
    teleport(sim, sim.roads.node(5, 5).x + 12, sim.roads.node(5, 5).z + 12);
    sim.wanted.setLevel(2);
    const trace: number[] = [];
    for (let t = 0; t < 40; t++) {
      step(sim, 0.5, input({ moveZ: 1, cameraYaw: t / 9 }));
      for (const o of [...sim.vehicles, ...sim.characters]) trace.push(o.id, o.pos.x, o.pos.z, o.heading);
    }
    return trace;
  };
  const a = run();
  expect(a.length).toBeGreaterThan(5000);
  expect(run()).toEqual(a);
});

it("leaves the bank's alley and the ready vehicles' stands clear", () => {
  const bank = W.layout.buildings.find((b) => b.id === W.places.bank!.spec.building)!;
  const { maxX, minZ, maxZ } = bank.tiers[0]!;
  // Along the middle of the alley, a car wide, from the loading bay out over the pavement at its north end; on foot to the south.
  for (let z = minZ - 2; z < maxZ; z += 0.5) {
    const p = toWorld(bank.frame, maxX + 1.3, z);
    expect(W.isFree(p.x, p.z, z < minZ + 24 ? 1 : 0.45), `${z}`).toBe(true);
  }
  for (const d of places(W).depots) for (const a of [-3, 0, 3]) expect(W.isFree(d.x + Math.sin(d.heading) * a, d.z + Math.cos(d.heading) * a, 1.2), d.kind).toBe(true);
});

it('lays every package and pickup where one can walk to it from a street, none in a closed yard', () => {
  // (Smuggler's Isle, with its stash, is an island.)
  const { pickups } = game(1, { ambient: false });
  expect(pickups.filter((p) => p.kind === 'package').length).toBe(20);
  expect(pickups.filter((p) => !p.tag.startsWith('key:') && !reachesStreet(W, p.pos.x, p.pos.z)).map((p) => [p.kind, p.pos.x, p.pos.z])).toEqual([]);
  // (There are such yards, with room for one: the open spots that fall in them are passed over.)
  expect(W.layout.openSpots.filter((s) => W.isFree(s.x, s.z, 0.6) && !reachesStreet(W, s.x, s.z)).length).toBeGreaterThan(0);
});

it('rechecks the way out of a yard when its obstacles change', () => {
  const w = new StaticWorld();
  const { x, z } = w.layout.openSpots.find((s) => {
    const goal = w.walk.nodes[w.walk.nearestNode(s.x, s.z)]!;
    return Math.hypot(goal.x - s.x, goal.z - s.z) > 1 && !w.isOnRoad(s.x, s.z) && w.isFree(s.x, s.z, 0.6) && reachesStreet(w, s.x, s.z);
  })!;
  const y = w.groundHeight(x, z);
  const around = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
  const trees = around.map(([dx, dz]) => w.grid.addCircle(x + dx, z + dz, 0.3, y, y + 2, 'tree'));
  expect(w.isFree(x, z, 0.6)).toBe(true);
  expect(reachesStreet(w, x, z)).toBe(false);
  for (const tree of trees) tree.broken = true;
  expect(reachesStreet(w, x, z)).toBe(true);
});

it('keeps the exact canal banks and uses the nearest block centre beyond the ring road', () => {
  const s = W.layout.shape!;
  const p = s.canal;
  // Halfway along each segment, test both banks and a tenth of a millimetre either side.
  for (let i = 2; i < p.length; i += 2) {
    const dx = p[i]! - p[i - 2]!, dz = p[i + 1]! - p[i - 1]!;
    for (const side of [-1, 1]) for (const offset of [-0.0001, 0, 0.0001]) {
      const r = side * (s.canalHalf + offset) / Math.hypot(dx, dz);
      const x = p[i - 2]! + dx / 2 + dz * r;
      const z = p[i - 1]! + dz / 2 - dx * r;
      expect(s.onCanal(x, z)).toBe(nearestOnLine(p, x, z).d < s.canalHalf);
    }
  }
  const centres = Array.from({ length: s.n * s.n }, (_, k) => s.cellCentre(k % s.n, Math.floor(k / s.n)));
  for (const [x, z] of [[-700, 125], [700, 0], [-120, 700], [250, -700]] as const) {
    const d = centres.map((c) => Math.hypot(c.x - x, c.z - z));
    expect(s.cellNear(x, z)).toBe(d.indexOf(Math.min(...d)));
  }
});

it('sounds the surf from the shore it has: loud on the sand, over the canal none, and the way it points there is water', () => {
  const at = (x: number, z: number) => bentShoreInfo(W.layout, x, z, { dist: 0, dirX: 0, dirZ: 0 });
  const shape = W.layout.shape!;
  let looked = 0;
  for (let x = -520; x <= 600; x += 20) {
    for (let z = -520; z <= 560; z += 20) {
      const s = at(x, z);
      if (W.baseGround(x, z) < WATER_Y) expect(s.dist, `${x}, ${z}`).toBe(0);
      // (On the quay's very edge there is no way to point.)
      else if (x >= W.layout.bounds.landMinX && (s.dirX || s.dirZ)) {
        // The beach's waterline, or a wall that counts 60 m farther; where the causeway leaves the city it covers the quay.
        // (Or a hand's breadth to the side: into a corner where a pier leaves the shore the way runs along the pier's edge.)
        const wet = [0, 60].flatMap((extra) => [-0.3, 0, 0.3].map((aside) => [extra, aside] as const)).some(([extra, aside]) => {
          const [px, pz] = [x + s.dirX * (s.dist - extra + 1.5) - s.dirZ * aside, z + s.dirZ * (s.dist - extra + 1.5) + s.dirX * aside];
          return W.baseGround(px, pz) < WATER_Y || rectContains(CAUSEWAY, px, pz);
        });
        expect(wet, `${x}, ${z}: ${s.dist} m`).toBe(true);
        looked++;
      }
    }
  }
  expect(looked).toBeGreaterThan(1000);
  expect(at(shape.sandTop(100) + 20, 100).dist).toBeLessThan(60);
});

it('draws the way to a place along the streets where they bend, not across the houses', () => {
  const sim = new Sim({ world: W, ambient: false, police: false, seed: 3 });
  const car = sim.spawnVehicle('sedan', 0, 0, 0);
  sim.seat(sim.player, car, 0);
  let bent = 0;
  for (const lane of sim.roads.lanes.filter((l) => l.pts && l.length > 60 && l.id % 7 === 0)) {
    const s = lane.length * 0.4;
    [car.pos.x, car.pos.z, car.heading] = [laneX(lane, s), laneZ(lane, s), laneHeading(lane, s)];
    for (const to of [sim.roads.node(1, 8), sim.roads.node(9, 2)]) {
      const way = gpsRoute(sim, to.x, to.z, 0, true);
      bent += way.length - gpsRoute(sim, to.x, to.z).length;
      way.slice(1).forEach((b, i) => {
        const a = way[i]!;
        const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 5));
        for (let k = 0; k <= n; k++) expect(W.isOnRoad(a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n), `lane ${lane.id}: ${a.x}, ${a.z} to ${b.x}, ${b.z}`).toBe(true);
      });
    }
  }
  expect(bent).toBeGreaterThan(100);
});

describe('the traffic lights', () => {
  it('stand at every approach of a junction that has them, on dry ground off the road, at a bridge head too', () => {
    const { roads } = new Sim({ world: W });
    const lights = W.layout.props.filter((p) => p.kind === 'signal');
    const missing: string[] = [];
    for (const l of roads.lanes) {
      const node = roads.nodes[l.to]!;
      if (node.signal && !lights.some((p) => p.node === node.id && p.dir === l.dir)) missing.push(`${node.id} from ${l.dir}`);
    }
    expect(missing).toEqual([]);
    for (const p of lights) {
      expect(W.waterDepth(p.x, p.z), `${p.node} ${p.dir}`).toBeLessThan(0);
      expect(W.isOnRoad(p.x, p.z), `${p.node} ${p.dir}`).toBe(false);
      expect(Math.abs(W.groundHeight(p.x, p.z) - p.y), `${p.node} ${p.dir}`).toBeLessThan(0.02);
    }
  });
});

describe('the gangs', () => {
  it('meet somewhere: a war breaks out where their turfs touch, each on his own side', () => {
    const borders = turfBorders(W.layout);
    expect(borders.length).toBeGreaterThan(0);
    for (const b of borders) {
      const sim = game(1, { ambient: false });
      sim.cheats.godMode = true;
      const at = sim.world.findFreeSpot((b.ax + b.bx) / 2 + 35, (b.az + b.bz) / 2, 0.5, 20)!;
      teleport(sim, at.x, at.z);
      const war = sim.gangs.startWar(b, true)!;
      expect(war, `${b.ax}, ${b.az}`).not.toBeNull();
      for (const c of war.members) expect(gangAt(sim.world.layout, c.pos.x, c.pos.z)).toBe(c.gang);
      let hits = 0;
      sim.events.on('damage', (e) => void (e.attacker?.gang && e.victim.gang && e.attacker.gang !== e.victim.gang && hits++));
      step(sim, 40);
      expect(hits).toBeGreaterThan(0);
    }
  });
});

describe('a game saved in the old, straight city', () => {
  // A save holds no place: money, jobs done, indices of packages and ramps, what stands in the garage by its kind.
  const grid = new StaticWorld(undefined, GRID_PLAN);
  const old = new Sim({ world: grid, ambient: false, police: false });
  old.progress.money = 5000;
  old.progress.packages.push(0, 3, 7);
  old.progress.stunts = grid.layout.ramps.filter(r => r.stunt).map(r => r.id);
  old.progress.markDone('wheels');
  const KINDS = ['sedan', 'bus', 'sports', 'pickup'];
  const ext: Record<string, unknown> = { ...serializeExt(old) };
  for (const k of saveCodecKeys()) if (/garage/i.test(k)) ext[k] = { owned: true, cars: KINDS.map((kind) => ({ kind, color: 1 })) };
  const save = parseSave(JSON.parse(JSON.stringify(serialize(old.progress, [{ id: 'pistol', ammo: 50 }], 50, 9, 3, ext))))!;

  it('keeps the old package count and all ramp ids, with Glass Gap appended on the lakefront', () => {
    const packages = (w: StaticWorld) => new Sim({ world: w, ambient: false, police: false }).pickups.filter((p) => p.kind === 'package').length;
    expect(packages(W)).toBe(packages(grid));
    const legacy = grid.layout.ramps;
    const ids = ({ id, stunt }: typeof legacy[number]) => [id, stunt];
    expect(W.layout.ramps.slice(0, legacy.length).map(ids)).toEqual(legacy.map(ids));
    const extra = W.layout.ramps.slice(legacy.length);
    expect(extra.map(r => r.gap?.name)).toEqual(W.layout.plan.name === 'lakefront' ? ['Glass Gap'] : []);
    const restored = new Sim({ world: W, ambient: false, police: false });
    applySave(restored.progress, save);
    expect(restored.progress.stunts).toEqual([0, 1, 2, 3, 4, 5]);
    expect(completionRows(restored, restored.players[0]!).find(r => r.id === 'stunts')).toMatchObject({ done: 6, total: 6 });
  });

  it('wakes him at the safehouse, on dry free ground off the road', () => {
    for (let seed = 1; seed <= 4; seed++) {
      // (As Game.startSim does.)
      const sim = game(seed, { startHour: save.hours });
      sim.resetSystems();
      applySave(sim.progress, save);
      sim.pickupSys.syncCollected();
      applyExt(sim, save.ext);
      sim.populate();
      const { x, z } = sim.player.pos;
      const home = W.layout.pois.find((p) => p.id === 'safehouse')!;
      expect(Math.hypot(x - home.x, z - home.z)).toBeLessThan(6);
      expect(W.isFree(x, z, 0.4)).toBe(true);
      expect(W.waterDepth(x, z)).toBeLessThan(0);
      expect(W.isOnRoad(x, z)).toBe(false);
      expect(sim.progress.money).toBe(5000);
      expect(sim.pickups.filter((p) => p.kind === 'package' && !p.active).length).toBe(3);
    }
  });

  it('has room for his cars in the bays', () => {
    for (const b of places(W).garageBays) {
      expect(W.waterDepth(b.x, b.z)).toBeLessThan(0);
      expect(W.isOnRoad(b.x, b.z)).toBe(false);
      expect(W.isFree(b.x, b.z, 1)).toBe(true);
    }
  });
});

it('pays for a dive off Azur Point, from the sign that forbids it, and lets him swim to where he can climb out', () => {
  const at = diveSpot(W.layout)!;
  for (const [side, jump] of [[-1.5, true], [0, false], [1.5, true]] as const) {
    const sim = game(1, { ambient: false, police: false });
    const p = sim.player;
    const said: string[] = [];
    sim.events.on('big', (e) => said.push(e.text));
    const money = sim.progress.money;
    teleport(sim, at.x + side, at.z + 6);
    step(sim, 0.2);
    expect(p.pos.y - WATER_Y).toBeGreaterThan(9.5);
    // Straight at the water: over the edge at a run, with a leap at the brink or without.
    for (let t = 0; t < 6 && p.state !== 'swimming'; t += 1 / 60) step(sim, 1 / 60, input({ moveZ: 1, sprint: true, cameraYaw: Math.PI, jump: jump && W.waterDepth(p.pos.x, p.pos.z - 1.2) > 0 }));
    expect(p.state).toBe('swimming');
    expect(p.health).toBe(p.maxHealth);
    expect(said).toContain('CLIFF DIVE');
    expect(sim.progress.money - money).toBe(100);
  }
});
