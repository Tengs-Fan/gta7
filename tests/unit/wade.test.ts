import { describe, expect, it, vi } from 'vitest';
import { FoamRings, type SwimContact } from '../../src/render/foamRings';
import { seaWaveUniforms } from '../../src/render/sea';
import { playerAppearance } from '../../src/sim/appearance';
import { Character } from '../../src/sim/entities';
import { WATER_Y } from '../../src/world/constants';

function shallows(detail = 1) {
  const sea = { ...seaWaveUniforms(), uSeaNear: { value: detail } };
  sea.uDisplace.value = 0;
  const foam = new FoamRings();
  const c = new Character(3, 'player', 10, WATER_Y - 0.28, 15, playerAppearance(0, 'Lee'));
  const world = { waterDepth: vi.fn(() => WATER_Y - c.pos.y) };
  const hear = vi.fn<SwimContact>();
  c.speed = 3.6;
  function step(phase: number | undefined) {
    foam.wade(c, {
      stridePhaseOf: () => phase,
      feetOf: (_, out) => { out.set(9.8, 14.9, 10.2, 15.1); return true; },
    }, world, sea, 0.2, hear);
  }
  return { c, world, foam, step, hear };
}

describe('from swimming to dry sand', () => {
  it.each([0, 1])('pairs every contact with its own foot, including on sea detail %i', detail => {
    const { c, world, foam, step, hear } = shallows(detail);
    step(0.43);
    expect(world.waterDepth).not.toHaveBeenCalled();
    step(0.52);
    step(0.86);
    step(0.03);
    expect(hear.mock.calls.map(call => call.slice(0, 5))).toEqual([
      [c.id, 'wade', 10.2, WATER_Y, 15.1], [c.id, 'wade', 9.8, WATER_Y, 14.9],
    ]);
    expect(world.waterDepth).toHaveBeenCalledTimes(2);
    foam.update(0.03);
    expect(foam.active).toBe(detail ? 4 : 0);
    foam.update(2);
    expect(foam.active).toBe(0);
    foam.dispose();
  });

  it('keeps the dry side silent, including a boot already on the sand, and disarms on a swim or vehicle', () => {
    const { c, foam, step, hear, world } = shallows();
    c.pos.y = 0;
    step(0.42); step(0.61);
    expect(world.waterDepth).not.toHaveBeenCalled();
    c.pos.y = WATER_Y - 0.25;
    world.waterDepth.mockReturnValueOnce(-0.02);
    step(0.42); step(0.61);
    c.state = 'swimming';
    step(0.23);
    c.state = 'inVehicle';
    step(0.51);
    c.state = 'normal';
    step(0.12);
    step(undefined);
    step(0.74);
    expect(hear).not.toHaveBeenCalled();
    foam.dispose();
  });

  it('lands once with both feet, and waist-deep steps sound softer than shin-deep steps', () => {
    const { c, foam, step, hear } = shallows();
    c.onGround = false;
    c.pos.y = WATER_Y + 0.06;
    c.vel.y = -3;
    step(0.2);
    c.onGround = true;
    c.vel.y = 0;
    c.pos.y = WATER_Y - 0.24;
    step(0.51);
    expect(hear).toHaveBeenCalledExactlyOnceWith(c.id, 'wade', 10, WATER_Y, 15, 1);
    step(0.78); step(0.15);
    c.pos.y = WATER_Y - 1;
    step(0.55);
    expect(hear.mock.calls[1]![5]).toBeGreaterThan(hear.mock.calls[2]![5]);
    foam.dispose();
  });
});
