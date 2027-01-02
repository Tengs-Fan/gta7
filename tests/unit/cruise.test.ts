// W (or Up) alone drives at a normal speed; Shift with it gives the whole engine.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cruiseThrottle, Input } from '../../src/input/input';
import type { VehicleKind } from '../../src/sim/specs';
import { input, makeSim } from './helpers';

const DT = 1 / 60;

/** The speed (m/s) after each second of holding W on a long straight, with or without Shift. */
function speeds(kind: VehicleKind, shift: boolean, secs: number): number[] {
  const sim = makeSim({ police: false });
  const v = sim.spawnVehicle(kind, 0, 0, 0);
  sim.seat(sim.player, v, 0);
  const out: number[] = [];
  const at = { x: v.pos.x, y: v.pos.y, z: v.pos.z };
  for (let i = 1; i <= secs * 60; i++) {
    sim.update(DT, input({ throttle: shift ? 1 : cruiseThrottle(v.forwardSpeed, v.spec.maxSpeed) }));
    // A rolling road: back to the same flat spot each step, so nothing is in the way.
    Object.assign(v.pos, at);
    if (i % 60 === 0) out.push(v.forwardSpeed);
  }
  return out;
}

describe('driving with and without Shift', () => {
  it('W alone settles at 80 km/h in a sedan and a sports car; with Shift both go on well past it', () => {
    for (const kind of ['sedan', 'sports'] as const) {
      const calm = speeds(kind, false, 15);
      const hard = speeds(kind, true, 15);
      console.log(`${kind}: W ${calm.map((s) => (s * 3.6).toFixed(0)).join(' ')} | Shift ${hard.map((s) => (s * 3.6).toFixed(0)).join(' ')} km/h`);
      expect(calm[14]! * 3.6).toBeGreaterThan(70);
      expect(calm[14]! * 3.6).toBeLessThan(81);
      expect(Math.abs(calm[14]! - calm[13]!)).toBeLessThan(0.2);
      expect(hard[1]!).toBeGreaterThan(calm[1]! * 1.5);
      expect(hard[14]! * 3.6).toBeGreaterThan(125);
    }
  });

  it('asks less of a slow vehicle, and brakes as hard as ever when rolling backwards', () => {
    expect(cruiseThrottle(12, 15)).toBe(0);
    expect(cruiseThrottle(5, 15)).toBeGreaterThan(0.5);
    expect(cruiseThrottle(-3, 42)).toBe(1);
  });

  describe('on the keyboard', () => {
    let inp: Input;
    beforeEach(() => {
      const el = () => Object.assign(new EventTarget(), { requestPointerLock: () => undefined, exitPointerLock: () => undefined, pointerLockElement: null, visibilityState: 'visible' });
      vi.stubGlobal('window', el());
      vi.stubGlobal('document', el());
      inp = new Input(el() as unknown as HTMLCanvasElement);
      inp.attach();
    });
    afterEach(() => {
      inp.detach();
      vi.unstubAllGlobals();
    });
    const key = (type: string, code: string) => window.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code, key: code, repeat: false, getModifierState: () => false }));
    const throttle = () => {
      const t = inp.poll(DT).player.throttle;
      inp.endFrame();
      return t;
    };

    it('Up and W pull gently, Shift with them fully, either Shift, and not on foot', () => {
      inp.inVehicle = true;
      inp.driveMax = 42;
      for (const k of ['KeyW', 'ArrowUp']) for (const shift of ['ShiftLeft', 'ShiftRight']) {
        key('keydown', k);
        expect(throttle()).toBe(0.55);
        key('keydown', shift);
        expect(throttle()).toBe(1);
        key('keyup', shift);
        expect(throttle()).toBe(0.55);
        key('keyup', k);
        expect(throttle()).toBe(0);
      }
      // Shift on its own is no throttle.
      key('keydown', 'ShiftLeft');
      expect(throttle()).toBe(0);
    });
  });
});
