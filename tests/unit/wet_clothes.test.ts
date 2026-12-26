import { describe, expect, it } from 'vitest';
import { playerAppearance } from '../../src/sim/appearance';
import { Character, Vehicle } from '../../src/sim/entities';
import { WATER_Y } from '../../src/world/constants';
import { rainOnClothes, WetClothes } from '../../src/render/people/wetClothes';

const wearer = () => new Character(3, 'player', 10, 0, 15, playerAppearance(0, 'Lee'));

describe('clothing after coming ashore', () => {
  it('keeps the high water mark on waders, then dries from the top down', () => {
    const c = wearer();
    const w = new WetClothes();
    c.onGround = true;
    c.pos.y = WATER_Y - 0.74;
    w.step(c, 1 / 60, 0);
    expect(w.soaked).toBe(0);
    const high = w.line;
    expect(high * c.appearance.height).toBeCloseTo(0.795);
    c.pos.y += 0.6;
    w.step(c, 2, 0);
    expect(w.line).toBeGreaterThan(0.58);
    expect(w.line).toBeLessThan(high);
    c.pos.y = 0;
    w.step(c, 43, 0);
    expect(w.line).toBe(0);
  });

  it('soaks both shirt and trousers at once, carries water onto the boat and dries independently of frame rate', () => {
    const c = wearer();
    const w = new WetClothes();
    const boat = new Vehicle(4, 'dinghy', 20, WATER_Y, 14, 0, 0);
    c.pos.y = WATER_Y - 1.3;
    c.state = 'swimming';
    w.step(c, 1 / 60, 0);
    expect(w.soaked).toBe(1);
    c.state = 'entering';
    c.enterTarget = boat;
    w.step(c, 1, 0);
    c.state = 'inVehicle';
    c.vehicle = boat;
    for (let i = 0; i < 30 * 25; i++) w.step(c, 1 / 30, 0);
    expect(w.soaked).toBeCloseTo(0.6);
    w.step(c, 40, 0);
    expect(w.soaked).toBe(0);
    expect(w.line).toBe(0);
  });

  it('stays dry under the canopy, the shop roof and a car roof, outdoors in snow and on a dry road', () => {
    const c = wearer();
    const roof = { data: new Float32Array([3.5]), width: 1, height: 1, minX: 9, minZ: 14, cell: 2 };
    expect(rainOnClothes(c, 1, roof)).toBe(0);
    expect(rainOnClothes(c, 1, undefined, 1)).toBe(0);
    expect(rainOnClothes(c, 1, undefined, 0.6)).toBeCloseTo(0.4);
    expect(rainOnClothes(c, 0)).toBe(0);
    c.vehicle = new Vehicle(1, 'sedan', 10, 0, 15, 0, 0);
    expect(rainOnClothes(c, 1)).toBe(0);
    c.vehicle = new Vehicle(2, 'sportbike', 10, 0, 15, 0, 0);
    expect(rainOnClothes(c, 1)).toBe(1);
    Object.assign(c.pos, { x: -2660, y: 156, z: -862 });
    expect(rainOnClothes(c, 1)).toBe(0);
    c.pos.y = 116;
    expect(rainOnClothes(c, 0.4)).toBeCloseTo(0.2);
  });

  it('wets shoulders during a shower and dries under cover without soaking the whole body', () => {
    const c = wearer();
    const w = new WetClothes();
    w.step(c, 1, 0.7);
    expect(w.rain).toBeCloseTo(0.1);
    expect(w.soaked).toBe(0);
    w.step(c, 17, 1);
    expect(w.rain).toBe(1);
    w.step(c, 19, 0);
    expect(w.rain).toBeCloseTo(0.5);
    w.step(c, 20, 0);
    expect(w.rain).toBe(0);
  });
});
