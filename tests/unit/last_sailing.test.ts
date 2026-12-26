import { describe, expect, it } from 'vitest';
import { CameraController } from '../../src/render/camera';
import type { SimEvents } from '../../src/sim/events';
import { bellSwing, CROSSING_SEC, ferryPose } from '../../src/sim/lastSailing';
import { WATER_Y } from '../../src/world/constants';
import { FERRY_BELL } from '../../src/world/country/southCove';
import { input, makeSim, step, teleport, world } from './helpers';

const w = world();
const dt = 1 / 30;

function stopAtBell(startHour: number, multiplayer = false) {
  const sim = makeSim({ world: w, startHour, multiplayer, police: false });
  sim.clock.rate = 0;
  teleport(sim, FERRY_BELL.x, FERRY_BELL.z - 1.05);
  const signals: SimEvents['ferrySignal'][] = [];
  sim.events.on('ferrySignal', e => signals.push(e));
  const press = () => sim.update(dt, input({ interact: true }));
  return { sim, press, signals };
}

describe('The last sailing from South Cove', () => {
  it('gives a daytime visitor the advertised time, a single strike and two spatial replies', () => {
    const { sim, press, signals } = stopAtBell(11);
    expect(sim.interactions.prompt()).toMatch(/E.*7:50 PM/);
    press();
    expect(sim.clock.hours).toBe(11);
    expect(sim.controlLock).toBeGreaterThan(0);
    step(sim, 1.3, input(), dt);
    expect(sim.clock.label()).toBe('19:50');
    expect(signals).toHaveLength(0);
    step(sim, 0.5, input(), dt);
    expect(sim.controlLock).toBe(0);
    expect(signals).toEqual([{ kind: 'bell', ...FERRY_BELL }]);
    expect(sim.interactions.lastSailing).toBeCloseTo(0.25, 1);
    press();
    step(sim, 4, input(), dt);
    expect(signals[1]?.kind).toBe('horn');
    expect(signals[1]!.x).toBeGreaterThan(FERRY_BELL.x);
    expect(signals[1]!.z).toBeGreaterThan(FERRY_BELL.z + 80);
    teleport(sim, -2024, 504);
    step(sim, 17, input(), dt);
    expect(signals[2]?.kind).toBe('horn');
    expect(signals[2]!.x).toBeLessThan(FERRY_BELL.x);
    step(sim, 16, input(), dt);
    expect(signals).toHaveLength(3);
    expect(sim.interactions.lastSailing).toBeUndefined();
    expect(sim.interactions.prompt()).toBeNull();
    teleport(sim, FERRY_BELL.x, FERRY_BELL.z - 1.05);
    expect(sim.interactions.prompt()).toMatch(/E to ring/);
    press();
    expect(signals.at(-1)?.kind).toBe('bell');
  });

  it('offers a view at the gate and gives the camera back on E, movement or the end of the crossing', () => {
    const { sim, press } = stopAtBell(21);
    press();
    expect(sim.interactions.prompt()).toBeNull();
    teleport(sim, -2024, 504);
    expect(sim.interactions.prompt()).toContain('watch the crossing');
    press();
    expect(sim.interactions.watchingFerry).toBe(true);
    expect(sim.interactions.prompt()).toContain('step back');
    press();
    expect(sim.interactions.watchingFerry).toBe(false);
    press();
    step(sim, 0.2, input({ moveX: -1 }), dt);
    expect(sim.interactions.watchingFerry).toBe(false);
    step(sim, 1, input(), dt);
    press();
    expect(sim.interactions.watchingFerry).toBe(true);
    step(sim, 36, input(), dt);
    expect(sim.interactions.watchingFerry).toBe(false);
    expect(sim.interactions.prompt()).toBeNull();
  });

  it('opens while approaching, points radar and sound at the ship, then releases on the next walk', () => {
    const { sim, press } = stopAtBell(22);
    press();
    teleport(sim, -2024, 502);
    sim.update(dt, input({ moveZ: 1, interact: true }));
    step(sim, 0.25, input({ moveZ: 1 }), dt);
    expect(sim.interactions.watchingFerry).toBe(true);
    step(sim, 12, input(), dt);
    const ctl = new CameraController(16 / 9);
    ctl.mode = 'play';
    ctl.reset(sim);
    ctl.yaw = -1.53;
    ctl.update(dt, sim, false);
    const { camera } = ctl;
    const target = ferryPose(sim.interactions.lastSailing!);
    expect(ctl.yaw).toBeCloseTo(Math.atan2(target.x - camera.position.x, target.z - camera.position.z));
    const yaw = ctl.yaw;
    ctl.look(310, -300);
    expect(ctl.yaw).toBeCloseTo(yaw);
    expect(ctl.pitch).toBeLessThan(0);
    step(sim, 0.1, input({ moveZ: -1 }), dt);
    expect(sim.interactions.watchingFerry).toBe(false);
    ctl.update(dt, sim, false);
    expect(camera.fov).toBeGreaterThan(50);
  });

  it('rings immediately after dark without moving the clock, even with a parked car', () => {
    const { sim, signals, press } = stopAtBell(0.25);
    sim.spawnVehicle('sedan', FERRY_BELL.x, FERRY_BELL.z - 3.1, Math.PI / 2);
    expect(sim.interactions.prompt()).toMatch(/E to ring/);
    press();
    expect(signals[0]?.kind).toBe('bell');
    expect(sim.clock.hours).toBe(0.25);
    expect(sim.controlLock).toBe(0);
    expect(sim.player.vehicle).toBeNull();
    expect(sim.activities.busy).toBe(false);
    expect(sim.interactions.markers.some(m => m.label.includes('Juniper'))).toBe(false);
  });

  it('leaves active jobs, the roof and online play alone', () => {
    const { sim, signals, press } = stopAtBell(13);
    expect(sim.activities.startExport()).toBe(true);
    expect(sim.interactions.prompt()).toContain('Finish');
    press();
    expect(signals).toHaveLength(0);
    expect(sim.activities.busy).toBe(true);
    const roof = stopAtBell(13);
    roof.sim.player.pos.y = 3.6;
    expect(roof.sim.interactions.prompt()).toBeNull();
    const mp = stopAtBell(13, true);
    mp.press();
    expect(mp.signals).toHaveLength(0);
    expect(mp.sim.interactions.prompt()).toBeNull();
  });

  it('keeps an entire 42 by 11 m hull in deep water as it turns west', () => {
    let shoal = -Infinity, nearest = Infinity;
    for (let t = 0; t <= CROSSING_SEC; t += 0.25) {
      const p = ferryPose(t), c = Math.cos(p.yaw), s = Math.sin(p.yaw);
      for (let u = -5.5; u <= 5.5; u += 2.75) for (let v = -21; v <= 21; v += 3) {
        shoal = Math.max(shoal, w.groundHeight(p.x + u * c + v * s, p.z - u * s + v * c));
      }
      nearest = Math.min(nearest, Math.hypot(p.x - FERRY_BELL.x, p.z - FERRY_BELL.z));
    }
    expect(shoal).toBeLessThan(WATER_Y - 1.8);
    expect(nearest).toBeLessThan(80);
    expect(ferryPose(0).x).toBeGreaterThan(ferryPose(CROSSING_SEC).x);
  });

  it('swings on the strike and settles on its pivot within six seconds', () => {
    expect(bellSwing()).toBe(0);
    expect(bellSwing(0.17)).toBeGreaterThan(0.25);
    expect(bellSwing(0.63)).toBeLessThan(-0.15);
    expect(bellSwing(6.05)).toBe(0);
  });
});
