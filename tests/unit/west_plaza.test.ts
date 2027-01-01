import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { CountryView } from '../../src/render/country';
import { buildWestPlaza } from '../../src/render/country/westPlaza';
import { Overhangs } from '../../src/render/overhangs';
import { buildCoverMap, coverAt } from '../../src/render/rainCover';
import { WetGround } from '../../src/render/wetGround';
import { collideCharacters, stepCharacter } from '../../src/sim/characterPhysics';
import { MOST } from '../../src/sim/pavements';
import { Sim, type SimOptions } from '../../src/sim/sim';
import { CURB_H } from '../../src/world/constants';
import { ALDER_POOL, POOL_LANES } from '../../src/world/country/westCoast';
import {
  MARKET, MARKET_PARK, MARKET_POSTS, MARKET_STALLS, MARKET_WALKS, PARK_PATHS, PLAZA_TREES, SUNWARD,
} from '../../src/world/country/westPlaza';
import { rectContains } from '../../src/world/layout';
import { installCanvasStubs } from '../support/canvasStub';
import { aimAt, step, teleport, world } from './helpers';

installCanvasStubs();
const w = world();
const meshes = new Map<string, THREE.Mesh>();
const overhangs = new Overhangs();
const hour = { value: 12 };
const update = buildWestPlaza({
  city: {
    overhangs, wet: new WetGround(), kitTextures: [], materials: { facadeWalls: [] }, nightU: { hour },
    ground: { tile: () => 7, material: () => new THREE.MeshStandardMaterial(), patch: (m: THREE.Material) => m },
  } as unknown as CountryView['city'],
  add: (geo, mat, opts) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = !!opts?.shadow;
    meshes.set(opts!.name!, mesh);
  },
} as CountryView);
const camera = { x: MARKET.x, y: 1.9, z: MARKET.photo.z };

describe('Southbank Public Market and the grove', () => {
  it('retains six through routes, two continuous gravel paths, the job space and the view of the clock', () => {
    for (const { ax, az, bx, bz } of MARKET_WALKS) {
      for (let i = 0; i <= 220; i++) {
        const x = ax + (bx - ax) * i / 220, z = az + (bz - az) * i / 220;
        expect(w.isFree(x, z, 0.94), 'passage at ' + x + ',' + z).toBe(true);
        expect(w.groundHeight(x, z)).toBeCloseTo(CURB_H);
      }
    }
    for (const path of PARK_PATHS) for (const { x, z } of path) expect(w.isFree(x, z, 1.49)).toBe(true);
    for (const { x, z } of [...MARKET_POSTS, ...MARKET_STALLS, ...PLAZA_TREES]) expect(w.isFree(x, z, 0.25)).toBe(false);
    // The old reserved space now hosts the post office. Keep its apron clear.
    expect(w.isFree(MARKET.job.x, MARKET.job.z, 1.2)).toBe(true);
    const dial = MARKET.clock;
    expect(w.lineOfSight(camera.x, camera.y, camera.z, dial.x, dial.y, dial.z - 0.05)).toBe(true);
  });

  it('keeps each batch in its own block, with one shadow caster, sound normals and matching attributes', () => {
    let tris = 0;
    for (const [name, mesh] of meshes) {
      const bounds = /lawn|gravel|ferns/.test(name) ? MARKET_PARK : MARKET.rect;
      const g = mesh.geometry;
      g.computeBoundingBox();
      for (const p of [g.boundingBox!.min, g.boundingBox!.max]) expect(rectContains(bounds, p.x, p.z, 0.001), name).toBe(true);
      const pos = g.getAttribute('position');
      for (const attr of Object.values(g.attributes)) expect(attr.count, name).toBe(pos.count);
      const n = g.getAttribute('normal');
      const idx = g.getIndex()!;
      tris += idx.count / 3;
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
      let minimum = 1;
      for (let i = 0; i < idx.count; i += 3) {
        const j = idx.getX(i);
        a.fromBufferAttribute(pos, j);
        b.fromBufferAttribute(pos, idx.getX(i + 1)).sub(a);
        c.fromBufferAttribute(pos, idx.getX(i + 2)).sub(a);
        minimum = Math.min(minimum, b.cross(c).normalize().dot(a.fromBufferAttribute(n, j)));
      }
      expect(minimum, name).toBeGreaterThan(0.98);
    }
    expect(tris).toBeLessThan(40000);
    expect(meshes.size).toBeLessThanOrEqual(8);
    expect([...meshes.values()].filter(m => m.castShadow)).toHaveLength(1);
  });

  it('shelters the sellers and leaves the forecourt open to rain', () => {
    const cover = buildCoverMap(w, undefined, overhangs);
    expect(coverAt(cover, MARKET.x, MARKET.z)).toBeGreaterThan(8);
    expect(coverAt(cover, MARKET.job.x, MARKET.job.z)).toBeLessThan(1);
    for (const { x, z, dir } of MARKET_STALLS) {
      expect(coverAt(cover, x, z - dir * 1.75)).toBeGreaterThan(2.5);
      const aim = { x, y: 1.56, z: z + dir * 1.8 };
      expect(overhangs.ceiling(aim, aim, 0.1, 0.2)).toBeCloseTo(2.55);
    }
  });

  it('moves only the eight clock hands when the minute changes and lights the hall at dusk', () => {
    const pos = meshes.get('southbank-market')!.geometry.getAttribute('position') as THREE.BufferAttribute;
    const pools = meshes.get('southbank-pools')!.material as THREE.Material;
    update(0, 0, null, camera);
    const noon = pos.array.slice(), version = pos.version;
    expect(pools.visible).toBe(false);
    hour.value = 12.008;
    update(0, 0, null, camera);
    expect(pos.version).toBe(version);
    hour.value = 19.25;
    update(1, 0, null, camera);
    expect(pools.visible).toBe(true);
    expect(pools.opacity).toBeGreaterThan(0);
    let moved = 0;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getX(i) === noon[3 * i] && pos.getY(i) === noon[3 * i + 1] && pos.getZ(i) === noon[3 * i + 2]) continue;
      moved++;
      expect(Math.abs(pos.getY(i) - MARKET.clock.y)).toBeLessThan(1.8);
    }
    expect(moved).toBe(8 * 4);
  });
});

const onDuty = (sim: Sim) => sim.characters.filter(c => !c.removed && c.alive && c.brain?.southbank);
function visit(x: number, z: number, opts: SimOptions = {}) {
  const sim = new Sim({ world: w, seed: 7, ambient: true, streetCrime: true, startHour: 14, police: false, ...opts });
  sim.clock.rate = 0;
  teleport(sim, x, z - 3.5);
  const look = aimAt(sim, { x, y: 1.5, z });
  Object.assign(sim.cam, look.aimOrigin);
  Object.assign(sim.camDir, look.aimDir);
  sim.populate();
  return { sim, look };
}

describe('Local life around the counters and on the paths', () => {
  it.each([['market', MARKET.x, MARKET.z, 16], ['park', -3661, 982.5, 3]] as const)(
    'fills the %s inside the existing crowd budget, walks a complete circuit and leaves for the sidewalk',
    (_name, x, z, n) => {
      const { sim, look } = visit(x, z);
      step(sim, 0.6, look);
      const actors = onDuty(sim);
      expect(actors).toHaveLength(n);
      expect(sim.characters.filter(c => !c.removed && c.owner === 'ped').length).toBeLessThanOrEqual(sim.peds.targetCount);
      const steps = actors.map(() => new Set<number>());
      const sales = new Set<number>();
      // Exercise actual steering, acceleration and collision for each route.
      // No need to advance the rest of the city through another four minutes.
      const run = (seconds: number) => {
        const dt = 1 / 30;
        for (let t = 0; t < seconds * 30; t++) {
          for (const [i, c] of actors.entries()) {
            const b = c.brain!, duty = b.southbank;
            if (!duty) continue;
            steps[i]!.add(duty.next);
            sim.peds.think(c, b, dt);
            stepCharacter(c, dt, sim);
            if (duty.role === 'vendor' && b.mode === 'chat' && c.regard?.regard === c) sales.add(c.id);
          }
          collideCharacters(actors, w);
        }
      };
      run(128);
      for (const [i, c] of actors.entries()) {
        const role = c.brain!.southbank!.role;
        expect(steps[i]!.size).toBe(role === 'vendor' ? 1 : role === 'shopper' ? 12 : 82);
        expect(w.isFree(c.pos.x, c.pos.z, c.radius * 0.98)).toBe(true);
      }
      expect(sales.size).toBe(n > 3 ? 12 : 0);
      sim.clock.set(23);
      sim.peds.updateStreaming(1);
      run(118);
      expect(onDuty(sim)).toHaveLength(0);
      for (const c of actors) {
        expect(c.removed).toBe(false);
        expect(c.brain?.mode).toBe('wander');
        expect(w.walk.nearestWalk(c.pos.x, c.pos.z, 8)).not.toBeNull();
      }
    });

  it.each([['swimmer', -3680, 750, 3], ['dockhand', -2838, 794, 2]] as const)(
    'keeps the %s routes clear through a full shift and returns everyone to dry pavement',
    (role, x, z, count) => {
      const { sim, look } = visit(x, z);
      step(sim, 0.65, look);
      const actors = onDuty(sim).filter(c => c.brain!.southbank!.role === role);
      expect(actors).toHaveLength(count);
      const stops = actors.map(() => new Set<number>());
      const circuit = (seconds: number) => {
        for (let n = 0; n < seconds * 30; n++) {
          for (const [i, c] of actors.entries()) {
            const b = c.brain!, duty = b.southbank;
            if (!duty) continue;
            stops[i]!.add(duty.next);
            sim.peds.think(c, b, 1 / 30);
            stepCharacter(c, 1 / 30, sim);
          }
          collideCharacters(actors, w);
        }
      };
      circuit(106);
      for (const [i, c] of actors.entries()) {
        expect(stops[i]!.size).toBeGreaterThanOrEqual(role === 'swimmer' ? 4 : 3);
        expect(w.isFree(c.pos.x, c.pos.z, 0.27, true)).toBe(true);
        if (role === 'swimmer') {
          expect(c.state).toBe('swimming');
          expect(c.pos.z).toBeCloseTo(POOL_LANES[i * 2]!, 2);
          expect(rectContains(ALDER_POOL, c.pos.x, c.pos.z)).toBe(true);
        }
      }
      sim.clock.set(23);
      sim.peds.updateStreaming(1);
      circuit(120);
      for (const c of actors) {
        expect(c.state).toBe('normal');
        expect(['wander', 'idle']).toContain(c.brain?.mode);
        expect(w.walk.nearestWalk(c.pos.x, c.pos.z, 8)).not.toBeNull();
      }
    });

  it('lets threats clear the counters without replacing a frightened person in sight', () => {
    const { sim, look } = visit(MARKET.x, MARKET.z);
    const first = onDuty(sim)[0]!;
    sim.peds.onViolence(first.pos.x, first.pos.z, sim.player, 24);
    step(sim, 0.77, look);
    expect(first.brain!.southbank).toBeUndefined();
    expect(['flee', 'cower']).toContain(first.brain!.mode);
    sim.populate();
    expect(onDuty(sim).some(c => c.brain?.southbank?.index === 0)).toBe(false);
    expect(sim.characters.filter(c => !c.removed && c.owner === 'ped').length).toBeLessThanOrEqual(MOST);
  });

  it('reopens the orchard stall on returning from the bridge after its seller streamed out', () => {
    const { sim } = visit(MARKET.x, MARKET.z);
    const seller = onDuty(sim)[0]!;
    const { x, z } = seller.pos;
    teleport(sim, x, z - 114);
    Object.assign(sim.cam, { x, y: 2, z: z - 114 });
    Object.assign(sim.camDir, { x: 0, y: 0, z: -1 });
    sim.peds.updateStreaming(1);
    expect(seller.removed).toBe(true);
    teleport(sim, x, z - 18);
    Object.assign(sim.cam, { z: z - 18 });
    sim.peds.updateStreaming(1);
    expect(onDuty(sim).filter(c => c.brain?.southbank?.index === 0)).toHaveLength(1);
  });

  it('brings the orchard seller down an aisle when both their post and the north entrance are in view', () => {
    const { sim } = visit(SUNWARD.x, SUNWARD.z + 3.5, { startHour: 6.4 });
    expect(w.isFree(SUNWARD.x, SUNWARD.z, sim.player.radius)).toBe(true);
    const post = { x: -3512.5, y: 1.7, z: 791.85 };
    const look = aimAt(sim, post);
    sim.clock.set(6.8);
    step(sim, 0.75, look);
    const seller = onDuty(sim).find(c => c.brain?.southbank?.index === 0)!;
    expect(sim.roadVisible(post.x, post.z)).toBe(true);
    expect(seller.pos.z).toBeGreaterThan(MARKET.rect.maxZ);
    expect(sim.roadVisible(seller.pos.x, seller.pos.z)).toBe(false);
    for (let i = 0; i < 49 * 30; i++) {
      sim.peds.think(seller, seller.brain!, 1 / 30);
      stepCharacter(seller, 1 / 30, sim);
    }
    expect(Math.hypot(seller.pos.x - post.x, seller.pos.z - post.z)).toBeLessThan(0.16);
    expect(seller.regard).toBe(sim.player);
  });

  it('keeps remote streets, room play, disabled ambient life and time trials untouched', () => {
    for (const options of [{ multiplayer: true }, { ambient: false }, { startHour: 2 }]) {
      expect(onDuty(visit(MARKET.x, MARKET.z, options).sim)).toHaveLength(0);
    }
    const { sim } = visit(-3466, 164);
    expect(onDuty(sim)).toHaveLength(0);
    Object.defineProperty(sim.traffic, 'onTheClock', { get: () => true });
    teleport(sim, MARKET.x, MARKET.z);
    sim.populate();
    expect(onDuty(sim)).toHaveLength(0);
  });
});
