import { describe, expect, it } from 'vitest';
import { NodeTally } from '../../src/audio/tally';
import { soundlineLevels, SoundlineVoice } from '../../src/audio/soundline';
import { boardingTime, COASTAL_LEGS, crossingAt, FERRY_DWELL, FERRY_RAMP, soundlineAt } from '../../src/world/coastalFerry';

function voyage(index: number, elapsed: number) {
  return { index, elapsed, pose: crossingAt(index, elapsed) };
}

describe('Soundline on deck and ashore', () => {
  it.each([0, 1, 2, 3])('runs the winch through both ends of leg %i and only loads up at sea', (i) => {
    const { duration } = COASTAL_LEGS[i]!;
    const at = (t: number) => soundlineLevels(voyage(i, t));
    const dock = at(0);
    const cruise = at(60);
    expect(dock.ramp).toBe(0);
    expect(at(1).ramp).toBe(1);
    expect(at(FERRY_RAMP).ramp).toBe(0);
    expect(at(duration - 1.5).ramp).toBe(1);
    expect(at(duration)).toEqual(dock);
    expect(at(FERRY_RAMP).hz).toBeGreaterThan(dock.hz);
    expect(at(FERRY_RAMP).wash).toBe(dock.wash);
    expect(cruise.hz).toBeGreaterThan(dock.hz * 2);
    expect(cruise.wash).toBeGreaterThan(dock.wash * 20);
    expect(cruise.ramp).toBe(0);
    // The shore clock changes to the return sailing as soon as the hull stops.
    for (let t = 0; t < duration; t += 0.125) {
      const s = soundlineLevels(soundlineAt(boardingTime(i) + t));
      const j = at(t);
      if (Math.abs(s.wash - j.wash) + Math.abs(s.hz - j.hz) + Math.abs(s.ramp - j.ramp) > 1e-6) {
        throw new Error(`Shore and passenger hear different manoeuvres at ${t}s`);
      }
    }
    expect(soundlineLevels(soundlineAt(boardingTime(i) - FERRY_DWELL / 2))).toEqual(dock);
  });

  it('sounds the horn once on departure, not on skip or resume, and releases the engines and wakes', () => {
    const starts: number[] = [];
    let writes = 0;
    const param = () => ({
      value: 0, setTargetAtTime() { writes++; }, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {},
    });
    const node = () => ({
      gain: param(), frequency: param(), Q: param(), playbackRate: param(), detune: param(), pan: param(),
      connect(next: unknown) { return next; }, disconnect() {}, setPeriodicWave() {},
      start(t: number) { starts.push(t); }, onended: null as (() => void) | null,
      stop() { this.onended?.(); },
    });
    const ctx = {
      currentTime: 0, sampleRate: 48000, createGain: node, createOscillator: node, createStereoPanner: node,
      createBiquadFilter: node, createChannelMerger: node, createBufferSource: node, createPeriodicWave() {},
    };
    const tally = new NodeTally();
    const ear = { gain: 0.34, pan: 0.76, cutoff: 6000, dist: 68.6 };
    const board = (t: number) => new SoundlineVoice(ctx as unknown as BaseAudioContext, {} as AudioNode, {} as AudioBuffer, tally, voyage(0, t));
    const v = board(0);
    expect(tally.total).toBe(4);
    const signal = FERRY_RAMP - 0.72;
    for (const t of [signal - 0.05, signal, signal + 0.05, 60]) v.update(t, voyage(0, t), ear, false, false);
    expect(tally.started.soundline).toBe(5);
    expect(starts[4]).toBeCloseTo(signal + 0.2);
    const n = writes;
    for (let i = 1; i <= 600; i++) v.update(60 + i / 60, voyage(0, 60), ear, false, false);
    expect(writes).toBe(n);
    v.close();
    expect(tally.total).toBe(0);
    for (const at of [0, 30]) {
      const v = board(at);
      v.update(0, voyage(0, 32), ear, true, false);
      v.close();
    }
    expect(tally.started.soundline).toBe(13);
    expect(tally.total).toBe(0);
  });
});
