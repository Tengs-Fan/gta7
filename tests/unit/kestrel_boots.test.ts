import { describe, expect, it } from 'vitest';
import { BootContacts, underfoot } from '../../src/world/country/kestrelBoots';
import { kestrelGround, LODGE, SUMMIT, TURNOUTS } from '../../src/world/country/kestrel';
import { FIREPLACE } from '../../src/world/country/kestrelVenues';

describe('Mount Kestrel boot contacts', () => {
  it('distinguishes the road, a cleared apron, the lodge, the snow and a trodden path at the same height', () => {
    const at = (x: number, z: number) => underfoot(x, kestrelGround(x, z), z);
    expect(at(-3438, -895)).toBe('pavement');
    expect(at(LODGE.x, LODGE.z + 10)).toBe('pavement');
    expect(at(FIREPLACE.x, FIREPLACE.z)).toBe('boards');
    expect(at(-3450, -905)).toBe('grit');
    expect(at(-3453, -905)).toBe('snow');
    expect(at(SUMMIT.x, SUMMIT.z)).toBe('snow');
    for (const bay of TURNOUTS) expect(at(bay.x, bay.z)).toBe('pavement');
  });

  it('follows actual animation crossings in both directions and ignores restarts and turn jitter', () => {
    const boots = new BootContacts();
    const step = (phase: number | undefined, dt = 0.2, speed = 2) => boots.update(dt, phase, true, speed, 0);
    expect([step(0.41), step(0.53), step(0.49, 0.02), step(0.51, 0.03)]).toEqual([null, 'right', null, null]);
    expect([step(0.81), step(0.05), step(0.98), step(0.61), step(0.42)]).toEqual([null, 'left', 'right', null, 'left']);
    expect([step(undefined), step(0.89), step(0.04, 0.2, 0), step(0.92)]).toEqual([null, null, null, null]);
  });

  it('keeps airborne strides silent and lands once without doubling the first step', () => {
    const boots = new BootContacts();
    expect(boots.update(0.2, 0.45, true, 4, 0)).toBeNull();
    expect(boots.update(0.2, 0.7, false, 4, 5)).toBeNull();
    expect(boots.update(0.2, 0.1, false, 4, -5)).toBeNull();
    expect(boots.update(0.2, 0.46, true, 4, 0)).toBe('land');
    expect(boots.update(0.05, 0.54, true, 4, 0)).toBeNull();
    expect(boots.update(0.2, 0.02, true, 4, 0)).toBe('left');
    expect(boots.update(0.2, 0.24, false, 0, -0.8)).toBeNull();
    expect(boots.update(0.2, 0.48, true, 0, 0)).toBeNull();
  });
});
