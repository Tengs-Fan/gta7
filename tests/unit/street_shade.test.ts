import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CURB_H } from '../../src/world/constants';
import { frameAt, IDENTITY } from '../../src/world/frame';
import { wallField, wallFieldTexture } from '../../src/render/interiorLight';
import { Overhangs } from '../../src/render/overhangs';
import { shadePavement, skyBlocked } from '../../src/render/streetShade';

describe('the patch of sky behind each awning', () => {
  it('matches a numerical integral for an off-centre point and adds across shop bays', () => {
    let sum = 0;
    const h = 1.2, step = 0.02;
    for (let x = -1.99; x < 4; x += step) for (let z = 0.21; z < 1.6; z += step) {
      sum += (step * h) ** 2 / (Math.PI * (x * x + z * z + h * h) ** 2);
    }
    const whole = skyBlocked(-2, 4, 0.2, 1.6, h);
    expect(whole).toBeCloseTo(sum, 4);
    expect(skyBlocked(-2, 0, 0.2, 1.6, h) + skyBlocked(0, 4, 0.2, 1.6, h)).toBeCloseTo(whole, 8);
  });

  it('keeps wall distances intact, follows a turned frontage and leaves the opposite pavement alone', () => {
    const f = wallField([{ minX: 0, maxX: 10, minZ: 0, maxZ: 12 }], -16, -16, 32);
    const t = wallFieldTexture(f);
    const over = new Overhangs();
    over.add(-4, 0, 4, 1.5, CURB_H + 3, frameAt(0, 0, 0, 5.25, -Math.PI / 2));
    shadePavement(t, f, over, []);
    expect(t.format).toBe(THREE.RGBAFormat);
    const data = t.image.data as Uint8Array;
    expect(data.filter((_, i) => i % 4 === 0)).toEqual(f.data);
    const at = (x: number, z: number) => 4 * (Math.floor((z + 16) * 2) * f.size + Math.floor((x + 16) * 2));
    const i = at(-0.75, 5.25);
    expect(data[i + 1]! / 255).toBeCloseTo(skyBlocked(-4, 4, -0.75, 0.75, 3), 2);
    expect(data[i + 2]!).toBeGreaterThan(2 * data[i + 1]!);
    expect(8 * data[i + 3]! / data[i + 2]!).toBeCloseTo(3, 1);
    expect(data[at(-8, 5.25) + 1]).toBe(0);
    expect(data[at(0, -5.25) + 2]).toBe(0);
  });

  it('keeps the shadows of a tent and a cart down at their feet', () => {
    const f = wallField([], -8, -8, 16);
    const t = wallFieldTexture(f);
    shadePavement(t, f, [], [{ frame: IDENTITY, width: 9, name: 'Inn', ink: 0, tag: '', stands: [['tent', -2], ['cart', 2]] }]);
    const data = t.image.data as Uint8Array;
    const tent = 4 * (17 * f.size + 12), cart = 4 * (16 * f.size + 20);
    expect(data[tent + 1]).toBeGreaterThan(data[cart + 1]!);
    expect(data[cart + 1]).toBeGreaterThan(65);
    expect(data[tent + 2]).toBe(0);
    expect(data[cart + 2]).toBe(0);
  });
});
