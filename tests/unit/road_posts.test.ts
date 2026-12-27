import type * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { Mirror } from '../../src/net/mirror';
import { decodeMessage, encodeMessage, toNetEvent } from '../../src/net/protocol';
import { FallingPosts } from '../../src/render/country/fallingPosts';
import { roadsideGeometry } from '../../src/render/country/mountainSafety';
import { Reflectors } from '../../src/render/country/reflectors';
import { brokenProps } from '../../src/sim/snapshot';
import { collideVehicleStatic } from '../../src/sim/vehiclePhysics';
import { signPosts } from '../../src/world/country/mountainSafety';
import { StaticWorld } from '../../src/world/staticWorld';
import { input, makeSim, placeInCar, step, world } from './helpers';

const w = world();
const { crown, kestrel, county } = w.roadPosts!;
const sign = crown.signs.find(s => s.face === 'left')!.prop!;
const marker = crown.delineators[1]!.prop!;
const prop = (i: number) => w.layout.props[i]!;
const collider = (i: number) => w.grid.colliders[w.propColliders[i]!]!;
const pair = (world: StaticWorld) => world.grid.colliders.filter(c => c.propIndex === sign);
afterEach(() => w.resetBroken());

describe('breakaway roadside hardware', () => {
  it('links only the light signs and freestanding posts, preserving rigid guide boards, barriers and their tabs', () => {
    const ids: number[] = [];
    for (const road of [crown, kestrel]) {
      for (const s of road.signs) {
        if (signPosts(s.face).length === 1) {
          expect(prop(s.prop!).kind).toBe('roadSign');
          expect(collider(s.prop!).tag).toBe('pillar');
          ids.push(s.prop!);
        } else expect(s.prop).toBeUndefined();
      }
      expect(road.rails.every(r => r.posts.every(p => p.prop === undefined))).toBe(true);
      const [a, b] = road.rails[0]!.posts;
      const x = (a!.x + b!.x) / 2, z = (a!.z + b!.z) / 2;
      let solid = false;
      w.grid.query(x, z, x, z, c => { if (c.tag === 'wall' && !c.breakable) solid = true; });
      expect(solid).toBe(true);
    }
    for (const p of [...county, ...crown.delineators, ...kestrel.delineators]) {
      const id = p.prop!;
      expect(collider(id)).toMatchObject({ tag: 'delineator', breakable: true, cx: p.x, cz: p.z });
      ids.push(id);
    }
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each([0, 1.11])('drives through the Pacific Way chevron at %s m offset, including a panel-only strike', offset => {
    const sim = makeSim({ world: w, police: false });
    const p = prop(sign), h = p.rot + Math.PI, dx = Math.sin(h), dz = Math.cos(h);
    const car = sim.spawnVehicle('sedan', p.x - 13 * dx - offset * dz, p.z - 13 * dz + offset * dx, h);
    placeInCar(sim, car);
    if (offset) expect(offset).toBeGreaterThan(car.halfW + collider(sign).r);
    car.vel.x = 19 * dx;
    car.vel.z = 19 * dz;
    const hits: number[] = [];
    sim.events.on('propBroken', e => hits.push(e.index));
    step(sim, 0.8, input({ throttle: 1 }));
    expect(hits).toEqual([sign]);
    expect((car.pos.x - p.x) * dx + (car.pos.z - p.z) * dz).toBeGreaterThan(car.halfL);
    expect(car.speed).toBeGreaterThan(19);
    expect(pair(w).map(c => c.broken)).toEqual([true, true]);
    expect(brokenProps(sim)).toEqual([sign]);
    expect(w.restoreProps('roadSign')).toEqual([sign]);
    expect(pair(w).map(c => c.broken)).toEqual([false, false]);
  });

  it.each([marker, county[0]!.prop!, sign])('leaves %i up on a gentle tap, then yields with little loss of momentum', id => {
    const sim = makeSim({ world: w, police: false });
    const p = prop(id), h = p.rot, dx = Math.sin(h), dz = Math.cos(h);
    const car = sim.spawnVehicle('sedan', p.x, p.z, h);
    placeInCar(sim, car);
    function hit(speed: number) {
      car.pos.x = p.x - car.halfL * dx;
      car.pos.z = p.z - car.halfL * dz;
      car.pos.y = p.y;
      car.vel.x = speed * dx;
      car.vel.z = speed * dz;
      car.speed = speed;
      expect(collideVehicleStatic(car, sim)).toBe(true);
    }
    hit(0.9);
    expect(collider(id).broken).toBe(false);
    const speed = id === sign ? 12 : 2.3;
    hit(speed);
    expect(collider(id).broken).toBe(true);
    expect(Math.hypot(car.vel.x, car.vel.z)).toBeGreaterThan(speed * 0.95);
    expect(collideVehicleStatic(car, sim)).toBe(false);
  });

  it('replays a late join from the packet once, with no live collider left, and restores independently', () => {
    const sim = makeSim({ world: w, police: false });
    w.breakCollider(collider(marker));
    w.breakCollider(collider(sign));
    const welcome = decodeMessage(encodeMessage({
      type: 'welcome', playerId: 2, slot: 1, roomId: 'x', roomSeed: 1, tick: 0, tickRate: 60, snapshotRate: 20,
      brokenProps: brokenProps(sim), signalHolds: [], pickups: [],
    }));
    if (welcome.type !== 'welcome') throw Error('expected welcome');
    expect(welcome.brokenProps).toEqual([sign, marker]);
    const mirror = new Mirror({ world: new StaticWorld() });
    mirror.applyWelcome(welcome);
    w.resetBroken();
    expect(pair(w).every(c => !c.broken)).toBe(true);
    expect(pair(mirror.world).map(c => c.broken)).toEqual([true, true]);
    mirror.world.resetBroken();
    const replay: number[][] = [];
    mirror.events.on('propBroken', e => replay.push([e.index, e.dirX, e.dirZ]));
    mirror.replayBroken();
    expect(replay).toEqual([[sign, 0, 0], [marker, 0, 0]]);
    expect(pair(mirror.world).every(c => c.broken)).toBe(true);
    const id = kestrel.delineators[0]!.prop!;
    mirror.queueEvents({ type: 'event', tick: 3, events: [toNetEvent('propBroken', { index: id, dirX: 1, dirZ: 0 })] });
    mirror.flushEvents();
    expect(replay.at(-1)).toEqual([id, 1, 0]);
    expect(mirror.world.grid.colliders[mirror.world.propColliders[id]!]!.broken).toBe(true);
  });
});

describe('road shoulder batches', () => {
  it('tumbles the panel with the pole, lands on the grade, and restores the same vertices and normals', () => {
    const motion = new FallingPosts();
    const { hardware, film } = roadsideGeometry(crown, true, motion);
    const attrs = [hardware, film].flatMap(g => [g.getAttribute('position'), g.getAttribute('normal')] as THREE.BufferAttribute[]);
    const old = attrs.map(a => a.array.slice());
    const p = prop(sign);
    const fall = motion.fall(w, sign, -Math.sin(p.rot), -Math.cos(p.rot), 0)!;
    expect(fall(0.21)).toBe(false);
    for (const a of attrs) {
      expect(a.updateRanges).toHaveLength(1);
      expect(a.updateRanges[0]!.count).toBeLessThan(300);
    }
    expect(fall(1)).toBe(true);
    for (const g of [hardware, film]) {
      const a = g.getAttribute('position') as THREE.BufferAttribute;
      const { start, count } = a.updateRanges[0]!;
      for (let i = start / 3; i < (start + count) / 3; i++) {
        const clearance = a.getY(i) - w.groundHeight(a.getX(i), a.getZ(i));
        expect(clearance).toBeGreaterThan(-0.001);
        expect(clearance).toBeLessThan(0.3);
      }
    }
    motion.restore(sign);
    expect(motion.fall(w, sign, 0, 0, 0)).toBeUndefined();
    motion.restoreAll();
    attrs.forEach((a, i) => expect(a.array.every((v, j) => v === old[i]![j])).toBe(true));
  });

  it('folds under a direct strike before the bonnet arrives and extinguishes only the downed reflectors', () => {
    const motion = new FallingPosts();
    roadsideGeometry(crown, true, motion);
    const reflectors = new Reflectors({ world: w, roadside: motion, add() {} });
    const sim = makeSim({ world: w, police: false });
    for (const id of [marker, county[0]!.prop!]) {
      const p = prop(id), dx = Math.sin(p.rot), dz = Math.cos(p.rot);
      const car = sim.spawnVehicle('sedan', p.x - 2.2 * dx, p.z - 2.2 * dz, p.rot);
      car.speed = 21; car.vel.x = dx * car.speed; car.vel.z = dz * car.speed;
      const lit = () => {
        let seen = false;
        reflectors.glow({ addReflector(x, _y, z) { if (x === p.x && z === p.z) seen = true; return true; } }, car, 1);
        return seen;
      };
      expect(lit()).toBe(true);
      w.breakCollider(collider(id));
      expect(lit()).toBe(false);
      expect(motion.fall(w, id, dx, dz, 0, [car])!(0.08)).toBe(true);
    }
    motion.restoreAll();
  });
});
