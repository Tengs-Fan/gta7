import { describe, expect, it } from 'vitest';
import { NodeTally } from '../../src/audio/tally';
import { waveStats } from '../../src/audio/vehicleProfiles';
import { flightLevels, radialWave, WestwindVoice } from '../../src/audio/westwind';
import { WATER_Y } from '../../src/world/constants';
import { FLIGHT_TIME, flightAt, propellerRPM } from '../../src/world/westwind';

describe('Westwind radial and float noise', () => {
  it('couples nine exhaust pulses to six blade passes per four-stroke cycle', () => {
    const { real, imag } = radialWave();
    const strength = (i: number) => Math.hypot(real[i]!, imag[i]!);
    const strongest = Array.from(real.keys()).sort((a, b) => strength(b) - strength(a));
    expect(strongest.slice(0, 2)).toEqual([9, 6]);
    expect(strength(0)).toBe(0);
    const { peak, rms } = waveStats(real, imag);
    expect(rms).toBeGreaterThan(0.95);
    expect(rms).toBeLessThan(1.35);
    expect(peak).toBeLessThan(5);
    const takeoff = flightLevels(flightAt(0, 18));
    expect(takeoff.cycleHz * 9).toBeCloseTo(168.75);
    expect(takeoff.cycleHz * 6).toBeCloseTo(112.5);
  });

  it('can lose engine power without losing the slipstream, and loses spray as the keels clear', () => {
    const run = { throttle: 1, speed: 30, bank: 0, y: WATER_Y };
    const full = flightLevels(run);
    const idle = flightLevels({ ...run, throttle: 0.22 });
    expect(full.engine).toBeGreaterThan(idle.engine);
    expect(full.cutoff).toBeGreaterThan(idle.cutoff);
    expect(full.wobble).toBeLessThan(idle.wobble);
    expect(idle.spray).toBe(full.spray);
    const glide = flightLevels({ ...run, y: 12, throttle: 0 });
    expect(glide.cycleHz).toBe(0);
    expect(glide.engine).toBe(0);
    expect(glide.air).toBeGreaterThan(0);
    expect(glide.spray).toBe(0);
    const half = flightLevels({ ...run, y: WATER_Y + 0.175 });
    expect(half.spray).toBeCloseTo(full.spray / 2);
    expect(flightLevels({ ...run, y: WATER_Y + 0.33 }).spray).toBe(0);
  });

  it.each([0, 1])('follows both water runs from pier %i and is silent at both berths', (from) => {
    for (const t of [0, FLIGHT_TIME]) {
      expect(flightLevels(flightAt(from, t))).toMatchObject({ cycleHz: 0, engine: 0, air: 0, spray: 0 });
    }
    let starts = 0;
    let rpmError = 0;
    let drySpray = 0;
    let biggestStep = 0;
    let previous = 0;
    for (let frame = 0; frame <= 30 * FLIGHT_TIME; frame++) {
      const pose = flightAt(from, frame / 30);
      const v = flightLevels(pose);
      if (v.spray > 0 && previous === 0) starts++;
      biggestStep = Math.max(biggestStep, Math.abs(v.spray - previous));
      previous = v.spray;
      rpmError = Math.max(rpmError, Math.abs(v.cycleHz * 120 - propellerRPM(pose.throttle)));
      if (pose.y > WATER_Y + 0.32) drySpray = Math.max(drySpray, v.spray);
    }
    expect(rpmError).toBeLessThan(1e-6);
    expect(drySpray).toBe(0);
    expect(starts).toBe(2);
    expect(biggestStep).toBeLessThan(0.02);
    expect(flightLevels(flightAt(from, 19)).spray).toBeGreaterThan(0.09);
    expect(flightLevels(flightAt(from, 64)).spray).toBe(0);
    expect(flightLevels(flightAt(from, FLIGHT_TIME - 20)).spray).toBeGreaterThan(0.09);
  });

  it('schedules no new automation at steady cruise and releases every source on exit', () => {
    let writes = 0;
    const stops: number[] = [];
    const param = () => ({ value: 0, setTargetAtTime() { writes++; } });
    const node = () => ({
      gain: param(), frequency: param(), Q: param(), playbackRate: param(), detune: param(),
      connect() {}, disconnect() {}, setPeriodicWave() {}, start() {},
      onended: null as (() => void) | null,
      stop(t: number) { stops.push(t); this.onended?.(); },
    });
    const ctx = {
      currentTime: 0, sampleRate: 48000, createGain: node, createOscillator: node,
      createBiquadFilter: node, createChannelMerger: node, createBufferSource: node, createPeriodicWave() {},
    };
    const tally = new NodeTally();
    const cruise = flightAt(0, 60);
    const voice = new WestwindVoice(ctx as unknown as BaseAudioContext, {} as AudioNode, {} as AudioBuffer, tally, cruise.throttle);
    voice.update(0, cruise);
    const initial = writes;
    expect(initial).toBeGreaterThan(0);
    for (let i = 1; i <= 600; i++) voice.update(i / 60, cruise);
    expect(writes).toBe(initial);
    expect(tally.started.westwind).toBe(4);
    expect(tally.total).toBe(4);
    ctx.currentTime = 10;
    voice.close();
    expect(stops).toHaveLength(4);
    expect(stops.every((t) => t > 10 && t < 10.1)).toBe(true);
    expect(tally.total).toBe(0);
  });
});
