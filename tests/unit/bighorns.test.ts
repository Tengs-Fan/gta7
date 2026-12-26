import { describe, expect, it } from 'vitest';
import { Bighorns, type Visitor } from '../../src/render/country/life/herd';
import { RAM_LEDGE } from '../../src/world/country/crown';
import { OPAL_SCOPE } from '../../src/world/country/opalScope';
import { localX, toWorld } from '../../src/world/frame';
import { world } from './helpers';

const w = world();
const dt = 1 / 30;

function byLedge(u: number, v: number): Visitor {
  const { x, z } = toWorld(RAM_LEDGE, u, v);
  return { x, z, y: w.groundHeight(x, z), horn: false, shot: false };
}

function run(herd: Bighorns, seconds: number, visitors: Visitor[] = []) {
  for (let tick = 0; tick < Math.round(seconds / dt); tick++) herd.update(dt, visitors);
}

const deck: Visitor = { ...OPAL_SCOPE.pivot, shot: false, horn: false };

describe('Opal Lake bighorns', () => {
  it('grazes at the same pace with visitors watching from the deck, and pauses with the camera', () => {
    const herd = new Bighorns(), other = new Bighorns();
    const [ram, ewe] = herd.family;
    run(herd, 2, [deck]);
    expect(ram.graze).toBe(0);
    expect(ewe.graze).toBeGreaterThan(0.95);
    run(herd, 9, [deck]);
    run(other, 11);
    expect(ram.graze).toBeGreaterThan(0.9);
    expect(herd.target).toEqual(other.target);
    const held = structuredClone(herd.family);
    herd.update(0, [{ ...deck, shot: true }]);
    expect(structuredClone(herd.family)).toEqual(held);
    expect(herd.target).toEqual(other.target);
    run(herd, 9);
    expect(Math.abs(herd.target.x - other.target.x)).toBeGreaterThan(2);
  });

  it('raises heads at the horn, bolts at a close approach or a shot and settles again', () => {
    const herd = new Bighorns();
    const [ram, ewe] = herd.family;
    run(herd, 2);
    run(herd, 1, [{ ...deck, horn: true }]);
    expect(ewe.alert).toBeGreaterThan(0.99);
    expect(ewe.graze).toBeLessThan(0.02);
    expect(ram.speed).toBe(0);
    run(herd, 1, [byLedge(2, 1)]);
    expect(ram.speed).toBeGreaterThan(4);
    run(herd, 44);
    expect(ram.alert).toBeLessThan(0.01);
    expect(ram.speed).toBeLessThan(1);
    run(herd, 0.1, [{ ...deck, shot: true }]);
    run(herd, 1);
    expect(ram.speed).toBeGreaterThan(4);
  });

  it.each([-22, 6])('keeps separate paths from a scare at %i m all the way back to the feeding spots', u => {
    const herd = new Bighorns();
    const visitor = { ...byLedge(u, -8), shot: true };
    let nearest = Infinity, worst = 0, blocked = false, peakSpeed = 0;
    const { family } = herd;
    for (let tick = 0; tick < 30 * 160; tick++) {
      herd.update(dt, tick % 1495 === 776 ? [visitor] : []);
      for (let i = 0; i < family.length; i++) {
        const { pos: p, speed } = family[i];
        peakSpeed = Math.max(peakSpeed, speed);
        blocked ||= !w.isFree(p.x, p.z, 0.38);
        worst = Math.max(worst, Math.abs(p.y - w.groundHeight(p.x, p.z)));
        const q = family[(i + 1) % family.length].pos;
        nearest = Math.min(nearest, Math.hypot(p.x - q.x, p.z - q.z));
      }
      if (tick % 1495 === 946) {
        const x = localX(RAM_LEDGE, herd.target.x, herd.target.z);
        expect(u < 0 ? x > 6 : x < -16).toBe(true);
      }
    }
    expect(peakSpeed).toBeGreaterThan(5);
    expect(worst).toBe(0);
    expect(blocked).toBe(false);
    expect(nearest).toBeGreaterThan(1.85);
  });
});
