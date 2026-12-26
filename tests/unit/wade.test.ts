import { Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { Effects } from '../../src/render/effects';
import { FoamRings, type SwimContact } from '../../src/render/foamRings';
import { ARMS, LEGS, N } from '../../src/render/people/rig';
import { seaWaveUniforms } from '../../src/render/sea';
import { playerAppearance } from '../../src/sim/appearance';
import { Character, Vehicle } from '../../src/sim/entities';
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

function runoff() {
  const c = new Character(2, 'player', 20, WATER_Y - 1.3, 13, playerAppearance(0, 'Lee'));
  const joints = Array.from({ length: N }, () => new Vector3(20, WATER_Y - 0.2, 13));
  const avatars = { jointsOf: vi.fn(() => joints) };
  const sea = seaWaveUniforms();
  sea.uDisplace.value = 0;
  const fx = new Effects();
  let now = 0;
  function frame(dt = 1 / 30) {
    fx.runoff(c, avatars, sea, dt);
    now += dt;
    fx.update(dt, now);
    return fx.particleCount;
  }
  return { fx, c, joints, avatars, frame };
}

describe('water draining from clothes', () => {
  it.each(['dinghy', 'speedboat'] as const)('sheds drops as each sleeve and cuff clears the water on the %s', kind => {
    const { fx, c, joints, frame } = runoff();
    c.state = 'swimming';
    expect(frame()).toBe(0);
    c.state = 'entering';
    c.enterTarget = new Vehicle(4, kind, 22, WATER_Y, 13, 0, 0);
    expect(frame(0.1)).toBe(0);
    joints[ARMS[0] + 2]!.y = WATER_Y + 0.75;
    expect(frame(0)).toBe(0);
    const cuffs = frame(0.05);
    expect(cuffs).toBeGreaterThan(0);
    joints[LEGS[1] + 2]!.y = WATER_Y + 0.46;
    expect(frame(0.05)).toBeGreaterThan(cuffs);
    expect(fx.glowCount).toBe(0);
    expect(fx.foam.active).toBe(0);
    c.state = 'inVehicle';
    expect(frame(0.45)).toBe(0);
  });

  it('leaves a short trail ashore, then runs dry until the sleeve dips back under', () => {
    const { fx, c, joints, frame } = runoff();
    fx.setTier('medium');
    c.state = 'swimming';
    frame();
    c.state = 'normal';
    c.pos.y = WATER_Y - 0.6;
    const wrist = joints[ARMS[1] + 2]!;
    wrist.y = WATER_Y + 0.32;
    expect(frame(0.12)).toBeGreaterThan(0);
    for (let i = 0; i < 60; i++) frame();
    expect(frame()).toBe(0);
    wrist.y = WATER_Y - 0.17;
    expect(frame()).toBe(0);
    wrist.y = WATER_Y + 0.26;
    expect(frame(0.08)).toBeGreaterThan(0);
  });

  it('skips the pose lookup on dry land, dock boarding, low detail and session reset', () => {
    const { fx, c, frame, avatars } = runoff();
    c.pos.y = 0;
    frame();
    c.enterTarget = new Vehicle(4, 'dinghy', 22, WATER_Y, 13, 0, 0);
    c.state = 'swimming';
    frame();
    c.state = 'entering';
    c.pos.y = 0;
    frame();
    c.pos.y = WATER_Y - 1.3;
    for (const tier of ['low', 'software', 'high'] as const) {
      fx.setTier(tier);
      c.state = 'swimming';
      frame();
      if (tier === 'high') fx.reset();
      c.state = 'entering';
      expect(frame()).toBe(0);
    }
    expect(avatars.jointsOf).not.toHaveBeenCalled();
  });
});
