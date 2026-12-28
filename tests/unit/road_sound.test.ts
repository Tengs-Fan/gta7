import { describe, expect, it } from 'vitest';
import { EngineVoice } from '../../src/audio/engineVoice';
import { dbToGain, driveParams, engineParams, engineProfile, engineWave, motorWave } from '../../src/audio/vehicleProfiles';
import { playerAppearance } from '../../src/sim/appearance';
import { Character, Vehicle } from '../../src/sim/entities';
import type { VehicleKind } from '../../src/sim/specs';
import { updateDerived } from '../../src/sim/vehiclePhysics';

function vehicle(kind: VehicleKind) {
  const v = new Vehicle(1, kind, 0, 0, 0, 0, 0);
  v.isElectric = false;
  v.driver = new Character(2, 'player', 0, 0, 0, playerAppearance(0, 'driver'));
  return v;
}

/** Give the real tachometer and gearbox a second to settle at this speed. */
function run(v: Vehicle, speed: number, throttle: number) {
  v.vel.z = speed;
  v.controls.throttle = throttle;
  for (let i = 0; i < 60; i++) updateDerived(v, 1 / 60, throttle);
  return driveParams(v, false);
}

describe('road engines', () => {
  it('the electric sedan is silent at rest and follows wheel speed across the combustion gearbox’s shift points', () => {
    const v = vehicle('sedan');
    v.isElectric = true;
    expect(run(v, 0, 0)).toMatchObject({ rpm: 0, level: 0, intakeLevel: 0, exhaustLevel: 0, pressure: 0, jitterHz: 0, wanderHz: 0 });
    const creep = run(v, 3, 0.15);
    const cruise = run(v, 17, 0.15);
    const pulling = run(v, 17, 1);
    expect(v.gear).toBe(1);
    expect(creep.cycleHz).toBeGreaterThan(100);
    expect(cruise.cycleHz).toBeGreaterThan(creep.cycleHz);
    expect(pulling.cycleHz).toBe(cruise.cycleHz);
    expect(pulling.level).toBeGreaterThan(cruise.level);
    expect(cruise.treadLevel).toBeGreaterThan(0);
    expect(cruise.exhaustLevel).toBe(0);
    expect(motorWave('electric', 160).imag).not.toEqual(motorWave('sedan', 160).imag);
    v.isElectric = false;
    run(v, 0, 0);
    expect(driveParams(v, false, cruise).exhaustLevel).toBeGreaterThan(0);
  });

  it.each(['sedan', 'sportbike', 'firetruck'] as const)('%s reaches idle, pulls away and takes progressively closer ratios', (kind) => {
    const v = vehicle(kind);
    const idle = run(v, 0, 0);
    expect(idle.rpm).toBe(engineProfile(kind).idleRpm);
    expect(idle.treadLevel).toBe(0);
    const limit = v.spec.maxSpeed;
    let previous = Infinity;
    for (let gear = 1; gear < 5; gear++) {
      const up = run(v, (gear / 5 - 0.001) * limit, 1);
      const down = run(v, (gear / 5 + 0.001) * limit, 1);
      expect(up.rpm).toBeGreaterThan(down.rpm);
      expect(up.rpm - down.rpm).toBeLessThan(previous);
      previous = up.rpm - down.rpm;
    }
    const on = run(v, 0.7 * limit, 1);
    const off = run(v, 0.7 * limit, 0);
    expect(off.rpm).toBeGreaterThan(idle.rpm);
    expect(on.intakeLevel).toBeGreaterThan(2 * off.intakeLevel);
    expect(on.treadLevel).toBe(off.treadLevel);
    expect(on.intakeHz > idle.intakeHz).toBe(!engineProfile(kind).diesel);
  });

  it('the sedan carries crankshaft rotation beneath its firing frequency', () => {
    const { real, imag } = engineWave(engineProfile('sedan'));
    const amplitude = (i: number) => Math.hypot(real[i]!, imag[i]!);
    expect(amplitude(2)).toBeGreaterThan(0.4 * amplitude(4));
    expect(amplitude(16)).toBeLessThan(amplitude(4) / 2);
  });

  it('keeps a single reverse ratio as the car backs past the first forward gear', () => {
    const v = vehicle('sedan');
    v.reversing = true;
    v.controls.brake = 1;
    const before = run(v, -8.3, 0);
    const after = run(v, -8.5, 0);
    expect(after.rpm).toBeGreaterThan(before.rpm);
    expect(after.rpm - before.rpm).toBeLessThan(100);
  });

  it('changes the contact texture on loose ground, loses it in the air and clears it when switching to a boat', () => {
    const v = vehicle('sedan');
    const hard = run(v, 25, 0.3);
    const soft = driveParams(v, true);
    expect(soft.treadHz).toBeLessThan(hard.treadHz);
    expect(soft.treadLevel).toBeGreaterThan(hard.treadLevel);
    expect(soft.treadDepth).toBeGreaterThan(hard.treadDepth);
    v.airborne = true;
    const air = driveParams(v, true);
    expect(air).toMatchObject({ treadLevel: 0, roar: 0, wind: hard.wind });
    const boat = vehicle('speedboat');
    run(boat, 18, 1);
    expect(driveParams(boat, false, soft)).toBe(soft);
    expect(soft).toMatchObject({ ...engineParams(boat.kind, boat.rpm, 1, boat.speed), treadLevel: 0, intakeLevel: 0, pressure: 0, wanderHz: 0 });
  });

  it('leaves steady cruise alone and changes only the output gain for dialogue and impacts', () => {
    let writes = 0;
    const param = () => ({
      value: 1,
      setTargetAtTime(target: number) { this.value = target; writes++; },
    });
    const bus = {} as AudioNode;
    const outputs: ReturnType<typeof param>[] = [];
    const node = () => ({
      gain: param(), frequency: param(), Q: param(), playbackRate: param(),
      start() {}, setPeriodicWave() {},
      connect(to: unknown) { if (to === bus) outputs.push(this.gain); },
    });
    const ctx = { createGain: node, createOscillator: node, createBiquadFilter: node, createBufferSource: node, createPeriodicWave() {} };
    const voice = new EngineVoice(ctx as unknown as BaseAudioContext, bus, {} as AudioBuffer);
    const v = vehicle('sedan');
    run(v, 25, 0.3);
    voice.update(v, 0, false);
    const startup = writes;
    for (let i = 1; i < 600; i++) voice.update(v, i / 60, false);
    expect(writes).toBe(startup);
    expect(outputs).toHaveLength(1);
    voice.update(v, 10, false, true);
    expect(writes).toBe(startup + 1);
    expect(outputs[0]!.value).toBeCloseTo(dbToGain(-4));
    v.impactTimer = 0.25;
    v.loose = 0.45;
    voice.update(v, 11, false, true);
    expect(outputs[0]!.value).toBeLessThan(dbToGain(-10));
    v.impactTimer = 0;
    voice.update(v, 11.25, false);
    expect(outputs[0]!.value).toBe(1);
    expect(writes).toBe(startup + 3);
  });
});
