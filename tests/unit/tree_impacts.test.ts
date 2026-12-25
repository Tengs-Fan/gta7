import { describe, expect, it } from 'vitest';
import { brokenProps } from '../../src/sim/snapshot';
import { collideVehicleStatic } from '../../src/sim/vehiclePhysics';
import { isTrunk, lightProp } from '../../src/world/colliders';
import { makeSim, world } from './helpers';

describe('vehicle impacts on trees', () => {
  it('links every trunk to its prop and keeps it solid to low-speed AI manoeuvres', () => {
    const w = world();
    const kinds = new Set(['tree', 'pine', 'palm', 'orchardTree', 'cypress']);
    const trunks = w.grid.colliders.filter(isTrunk);
    expect(trunks.length).toBeGreaterThan(100);
    expect(trunks.length).toBe(w.layout.props.filter(p => kinds.has(p.kind)).length);
    expect(trunks.every(c => {
      const p = w.layout.props[c.propIndex];
      return c.breakable && !lightProp(c) && w.propColliders[c.propIndex] === c.id && p && kinds.has(p.kind) && p.x === c.cx && p.z === c.cz;
    })).toBe(true);
  });

  function hit(speed: number, kind: 'sedan' | 'pickup' | 'sportbike' = 'sedan', radius = 0.32, side = 0) {
    const sim = makeSim({ world: world() });
    const w = sim.world;
    const c = w.grid.colliders.find(t => isTrunk(t) && Math.abs(t.r - radius) < 0.012 && w.isFree(t.cx, t.cz - 3.8, 3.3))!;
    const v = sim.spawnVehicle(kind, c.cx, c.cz - 3, 0);
    v.pos.y = c.y0;
    v.pos.z = c.cz - v.halfL - c.r + 0.02;
    v.vel.x = side;
    v.vel.z = speed;
    v.speed = Math.hypot(side, speed);
    const falls: number[] = [];
    sim.events.on('propBroken', e => falls.push(e.index));
    const health = v.health;
    expect(collideVehicleStatic(v, sim)).toBe(true);
    return { sim, v, c, falls, health };
  }

  it('breaks once, dents the car, leaves a clear route and resets with the world', () => {
    const { sim, v, c, falls, health } = hit(23);
    expect(falls).toEqual([c.propIndex]);
    expect(brokenProps(sim)).toContain(c.propIndex);
    expect(v.vel.z).toBeGreaterThan(0);
    expect(v.vel.z).toBeLessThan(21);
    expect(v.health).toBeLessThan(health);
    expect(collideVehicleStatic(v, sim)).toBe(false);
    expect(falls).toHaveLength(1);
    sim.world.resetBroken();
    expect(c.broken).toBe(false);
    expect(brokenProps(sim)).not.toContain(c.propIndex);
  });

  it('keeps trunks standing on gentle bumps, fast side scrapes and bike impacts', () => {
    expect(hit(7).falls).toEqual([]);
    expect(hit(2, 'sedan', 0.32, 35).falls).toEqual([]);
    expect(hit(38, 'sportbike').falls).toEqual([]);
  });

  it('lets a heavier vehicle or a smaller trunk bring the threshold down', () => {
    expect(hit(16).falls).toEqual([]);
    expect(hit(16, 'pickup').falls).toHaveLength(1);
    expect(hit(16, 'sedan', 0.22).falls).toHaveLength(1);
    world().resetBroken();
  });
});
