import { describe, expect, it } from 'vitest';
import { serializeExt } from '../../src/sim/saveExt';
import { WEST_END } from '../../src/sim/westEnd';
import { regionName } from '../../src/ui/hud';
import { OPAL_TRAIL } from '../../src/world/country/opalTrail';
import { crownGround } from '../../src/world/country/crown';
import { bridgeSpot, FALLS_BRIDGE, FALLS_SPAN, FALLS_START, FALLS_TRAIL } from '../../src/world/country/fallsWalk';
import { underfoot } from '../../src/world/country/kestrelBoots';
import { officer } from './r2_police_helpers';
import { input, makeSim, placeInCar, step, teleport, world } from './helpers';

describe('from the Opal parking bay to the head of the falls', () => {
  it('supports both feet through the sag, leaving the whole ravine open below the planks', () => {
    const w = world();
    let drop = 0, error = 0;
    for (let s = 0.05; s < FALLS_SPAN; s += 0.25) for (const side of [0, 0.66, -0.66]) {
      const { x, y, z } = bridgeSpot(s, side);
      error = Math.max(error, Math.abs(w.groundHeight(x, z, y) - y));
      expect(w.slideAt(x, z, y)).toBeNull();
      expect(w.isFree(x, z, 0.4)).toBe(true);
      expect(underfoot(x, y, z)).toBe('boards');
      const floor = crownGround(x, z);
      drop = Math.max(drop, y - floor);
      if (y - floor > 2) {
        expect(w.groundHeight(x, z, floor)).toBe(floor);
        expect(underfoot(x, floor, z)).toBe('grit');
      }
    }
    expect(error).toBeLessThan(0.001);
    expect(drop).toBeGreaterThan(45);
    const middle = bridgeSpot(FALLS_SPAN / 2);
    expect(w.zoneName(middle.x, middle.z)).toBe(FALLS_BRIDGE);
    expect(middle.y).toBeCloseTo(51.7);
  });

  it('uses the West Coast label and keeps the West End Hotel as the resume point', () => {
    const sim = makeSim({ world: world() });
    const spot = bridgeSpot(FALLS_SPAN / 2);
    teleport(sim, spot.x, spot.z);
    expect(regionName(sim.world.zoneName(spot.x, spot.z))).toBe('WEST COAST');
    expect(serializeExt(sim)?.lodging).toBe(WEST_END.id);
  });

  it.each([-4, FALLS_SPAN + 4])('lets an officer chase across the sag from station %f', s => {
    const sim = makeSim({ world: world(), police: true, ambient: false });
    const start = bridgeSpot(s), middle = bridgeSpot(FALLS_SPAN / 2);
    teleport(sim, middle.x, middle.z);
    sim.wanted.setLevel(1);
    const c = officer(sim, start.x, start.z);
    step(sim, 8.5);
    expect(Math.hypot(c.pos.x - middle.x, c.pos.z - middle.z)).toBeLessThan(5);
    expect(c.pos.y).toBeCloseTo(middle.y, 1);
  });

  it.each([-1, FALLS_SPAN + 4, 60])('lets cars use the upper and lower grades independently from station %f', s => {
    const sim = makeSim({ world: world(), police: false });
    const under = s === 60;
    const start = bridgeSpot(s, under ? -8 : 0);
    const heading = start.heading + (under ? -Math.PI / 2 : s < 0 ? 0 : Math.PI);
    const v = sim.spawnVehicle('sports', start.x, start.z, heading);
    placeInCar(sim, v);
    const health = v.health;
    for (let i = 0; i < (under ? 150 : 660); i++) {
      sim.update(1 / 60, input({ throttle: v.speed < 10 ? 1 : 0 }));
    }
    const distance = (v.pos.x - start.x) * Math.sin(heading) + (v.pos.z - start.z) * Math.cos(heading);
    expect(distance).toBeGreaterThan(under ? 18 : FALLS_SPAN + 4);
    expect(v.health).toBe(health);
    if (under) expect(v.pos.y).toBeLessThan(10);
    else expect(v.pos.y).toBeGreaterThan(56);
  });

  it.each([-1, 1])('holds the player at the rail on side %i without pushing them through the deck', side => {
    const sim = makeSim({ world: world(), police: false });
    const start = bridgeSpot(FALLS_SPAN / 2);
    teleport(sim, start.x, start.z);
    step(sim, 1.25, input({ cameraYaw: start.heading - side * Math.PI / 2, moveZ: 1, sprint: true }));
    const { x, y, z } = sim.player.pos;
    const offset = (x - start.x) * -Math.cos(start.heading) + (z - start.z) * Math.sin(start.heading);
    expect(offset * side).toBeGreaterThan(0.6);
    expect(offset * side).toBeLessThan(1.04);
    expect(y).toBeCloseTo(start.y, 2);
    expect(sim.player.onGround).toBe(true);
  });

  it('leaves a two metre corridor between the rocks and marker posts from the landing to the car park', () => {
    const w = world();
    for (let s = 5; s < OPAL_TRAIL.length - 1; s += 0.5) {
      const p = OPAL_TRAIL.point(s);
      for (const side of [-1, 0, 1]) {
        const x = p.x - p.dz * side, z = p.z + p.dx * side;
        expect(w.slideAt(x, z, crownGround(x, z))).toBeNull();
        expect(w.isFree(x, z, 0.45, true)).toBe(true);
      }
    }
  });

  it.each([
    ['lookout to falls', FALLS_TRAIL, 1],
    ['falls to lookout', FALLS_TRAIL, -1],
    ['swim to shore and climb to lookout', OPAL_TRAIL, 1],
    ['lookout to shore and swim out', OPAL_TRAIL, -1],
  ] as const)('traverses the trail in one sprint without slides or injury — %s', (_, trail, direction) => {
    const sim = makeSim({ world: world(), police: false });
    const p = sim.player, { length, point } = trail;
    let s = direction === 1 ? 0 : length;
    const start = point(s);
    const stop = length - s;
    const lake = trail === OPAL_TRAIL;
    teleport(sim, start.x + (lake && direction === 1 ? 12 : 0), start.z);
    if (lake) {
      step(sim, 0.8);
      expect(p.state === 'swimming').toBe(direction === 1);
    }
    const distance = (t: number) => {
      const q = point(t);
      return (p.pos.x - q.x) ** 2 + (p.pos.z - q.z) ** 2;
    };
    let furthest = 0, gap = 0;
    for (let i = 0; i < 30 * (lake ? 39 : 31) && Math.abs(stop - s) > 0.2; i++) {
      const next = point(s + direction * 2.9);
      sim.update(1 / 30, input({ cameraYaw: Math.atan2(next.x - p.pos.x, next.z - p.pos.z), moveZ: 1, sprint: true }));
      while (distance(s + 0.1 * direction) < distance(s)) s += 0.1 * direction;
      if (lake && s < 5.5) continue;
      furthest = Math.max(furthest, distance(s));
      if (lake) {
        expect(p.onGround).toBe(true);
        expect(sim.world.slideAt(p.pos.x, p.pos.z, p.pos.y)).toBeNull();
      } else if (s > FALLS_START && s < FALLS_START + FALLS_SPAN) {
        gap = Math.max(gap, Math.abs(p.pos.y - bridgeSpot(s - FALLS_START).y));
      }
    }
    expect(s).toBeCloseTo(stop, 0);
    expect(Math.sqrt(furthest)).toBeLessThan(1.1);
    expect(gap).toBeLessThan(0.1);
    expect(p.health).toBe(100);
    expect(p.state === 'swimming').toBe(lake && direction === -1);
    if (p.state !== 'swimming') expect(p.onGround).toBe(true);
  });
});
