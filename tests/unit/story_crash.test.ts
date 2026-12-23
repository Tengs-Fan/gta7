// How a car the player drives slides, and how hard a crash is (sim/vehiclePhysics.ts SLIP_* and JOLT_*).
import { describe, expect, it } from 'vitest';
import type { Vehicle } from '../../src/sim/entities';
import { Input } from '../../src/input/input';
import type { Sim } from '../../src/sim/sim';
import { input, makeSim } from './helpers';

const DT = 1 / 60;

/** A sedan of the player's on the open beach, up to `speed` m/s along its nose. */
function driven(speed: number): { sim: Sim; v: Vehicle } {
  const sim = makeSim({ ambient: false, police: false });
  const b = sim.world.layout.bounds;
  const v = sim.spawnVehicle('sedan', b.beachStartX + 45, (b.landMinZ + b.landMaxZ) / 2, 0);
  sim.seat(sim.player, v, 0);
  v.vel.z = speed;
  return { sim, v };
}

const slip = (v: Vehicle) => Math.abs(Math.atan2(v.vel.x * Math.cos(v.heading) - v.vel.z * Math.sin(v.heading), v.vel.x * Math.sin(v.heading) + v.vel.z * Math.cos(v.heading)));

describe('a car at speed', () => {
  it('runs a few degrees off its nose in a hard corner, and straight again right after it', () => {
    const { sim, v } = driven(24);
    let most = 0;
    for (let t = 0; t < 0.8; t += DT) {
      sim.update(DT, input({ throttle: 1, steer: 1 }));
      most = Math.max(most, slip(v));
    }
    expect(most).toBeGreaterThan(0.03);
    // A little: no drift, which is the handbrake's.
    expect(most).toBeLessThan(0.2);
    for (let t = 0; t < 0.5; t += DT) sim.update(DT, input({ throttle: 1 }));
    expect(slip(v)).toBeLessThan(0.02);
  });

  it('keeps to its line at town speed', () => {
    const { sim, v } = driven(7);
    let most = 0;
    for (let t = 0; t < 1; t += DT) {
      sim.update(DT, input({ throttle: 0.2, steer: 1 }));
      most = Math.max(most, slip(v));
    }
    expect(most).toBeLessThan(0.03);
  });
});

describe('a crash', () => {
  /** Into the side of a parked pickup, `off` m from its middle: how far that was thrown (m) and turned (rad), and the driver's speed after. */
  function ram(speed: number, off: number) {
    const { sim, v } = driven(speed);
    const pickup = sim.spawnVehicle('pickup', v.pos.x + off, v.pos.z + 12, Math.PI / 2);
    pickup.persistent = true;
    const from = { x: pickup.pos.x, z: pickup.pos.z, h: pickup.heading };
    let turned = 0;
    let hit = 0;
    sim.events.on('impact', (e) => e.vehicle === v && (hit = Math.max(hit, e.strength)));
    for (let t = 0; t < 3; t += DT) {
      sim.update(DT, input());
      turned = Math.max(turned, Math.abs(pickup.heading - from.h));
    }
    return { thrown: Math.hypot(pickup.pos.x - from.x, pickup.pos.z - from.z), turned, hit, health: v.condition };
  }

  it('at 85 km/h throws a parked pickup several metres and turns it, and is felt', () => {
    const r = ram(23.6, 1.6);
    expect(r.thrown).toBeGreaterThan(4);
    expect(r.turned).toBeGreaterThan(0.6);
    expect(r.hit).toBeGreaterThan(9);
    expect(r.health).toBeGreaterThan(0.2);
  });

  it('at a crawl stays a nudge', () => {
    const r = ram(5, 1.6);
    expect(r.thrown).toBeLessThan(1);
    expect(r.turned).toBeLessThan(0.3);
  });
});

describe('the look-back key', () => {
  function held(setup: (i: Input) => void): Input {
    const i = new Input({ addEventListener() {} } as unknown as HTMLCanvasElement);
    setup(i);
    return i;
  }
  it('is C held, in a vehicle only', () => {
    const i = held((n) => (n as unknown as { held: Set<string> }).held.add('KeyC'));
    expect(i.poll(DT).lookBack).toBe(false);
    i.inVehicle = true;
    expect(i.poll(DT).lookBack).toBe(true);
    i.enabled = false;
    expect(i.poll(DT).lookBack).toBe(false);
  });

  it('is R3 held on the pad in a vehicle; a tap of it is still the camera distance', () => {
    const i = held(() => undefined);
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    (i as unknown as { standardPad: () => unknown }).standardPad = () => ({ axes: [0, 0, 0, 0], buttons });
    i.inVehicle = true;
    const run = (secs: number) => Array.from({ length: Math.round(secs / DT) }, () => i.poll(DT));
    buttons[11]!.pressed = true;
    const tap = run(0.1);
    buttons[11]!.pressed = false;
    expect([...tap, ...run(0.1)].filter((f) => f.ui.camera).length).toBe(1);
    expect(tap.some((f) => f.lookBack)).toBe(false);
    buttons[11]!.pressed = true;
    const long = run(0.6);
    expect(long.at(-1)!.lookBack).toBe(true);
    buttons[11]!.pressed = false;
    const after = run(0.1);
    expect([...long, ...after].some((f) => f.ui.camera)).toBe(false);
    expect(after.at(-1)!.lookBack).toBe(false);
    i.inVehicle = false;
    buttons[11]!.pressed = true;
    expect(i.poll(DT).ui.camera).toBe(true);
  });
});
