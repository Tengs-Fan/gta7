import { describe, expect, it } from 'vitest';
import { cabinLevels, SkyTramVoice } from '../../src/audio/skyTram';
import { NodeTally } from '../../src/audio/tally';
import { Emitter } from '../../src/core/emitter';
import { RideGuide } from '../../src/sim/activities/rideGuide';
import { DWELL, liftFraction, openDoors, TRAM_TIME, type SkyTramJob } from '../../src/sim/activities/skyTram';
import { TRAM_LENGTH } from '../../src/world/country/kestrelLift';
import { LIFT_ANGLE, PYLONS } from '../../src/world/country/kestrelVenues';

const end = TRAM_TIME + 2 * DWELL;
const guide = new RideGuide(new Emitter(), 'Mira', []);
const job = (elapsed: number, from = 0): SkyTramJob =>
  ({ kind: 'skyTram', t: liftFraction(elapsed - DWELL), from, elapsed, guide });

// Record the Web Audio schedule without an audio device or a wall clock.
function bench(sampleRate = 48000) {
  const hits: number[] = [];
  const playing = new Set<ReturnType<typeof source>>();
  const param = () => ({
    value: 0,
    setValueAtTime(v: number) { this.value = v; },
    setTargetAtTime(v: number) { this.value = v; },
    linearRampToValueAtTime(v: number) { this.value = v; },
  });
  const node = () => ({ gain: param(), pan: param(), frequency: param(), Q: param(), connect() {} });
  function source() {
    return {
      loop: false, playbackRate: param(), until: Infinity,
      onended: null as (() => void) | null,
      ended: () => {},
      addEventListener(_name: string, fn: () => void) { this.ended = fn; },
      connect() {}, disconnect() {},
      start(at: number) {
        if (!this.loop) hits.push(at);
        playing.add(this);
      },
      stop(at: number) { this.until = at; },
    };
  }
  const gains: ReturnType<typeof node>[] = [];
  const ctx = {
    currentTime: 0, sampleRate, createBufferSource: source, createBiquadFilter: node, createChannelMerger: node, createStereoPanner: node,
    createGain() { const gain = node(); gains.push(gain); return gain; },
  };
  const tally = new NodeTally();
  const voice = new SkyTramVoice(ctx as unknown as BaseAudioContext, {} as AudioNode, {} as AudioBuffer, tally);
  function advance(t: number) {
    ctx.currentTime = t;
    for (const s of playing) if (t >= s.until) {
      s.onended?.();
      s.ended();
      playing.delete(s);
    }
  }
  return { hits, tally, voice, advance, output: gains[0]!.gain };
}

describe('Kestrel cabin sound', () => {
  it.each([0, 1])('follows acceleration, door travel and wind from platform %i', from => {
    const at = (t: number) => cabinLevels(job(t, from), LIFT_ANGLE);
    for (const t of [0, DWELL, end - DWELL, end]) {
      expect(at(t)).toMatchObject({ speed: 0, roll: 0, wind: 0, passing: 0, door: openDoors(job(t, from)) });
    }
    expect(at(1.48).door).toBeGreaterThan(0);
    expect(at(1.48).door).toBeLessThan(1);
    expect(at(1.48).door).toBeCloseTo(at(end - 1.48).door);
    const cruise = at(12).speed;
    expect(at(DWELL + 1).speed).toBeLessThan(at(DWELL + 2).speed);
    expect(at(end - DWELL - 2).speed).toBeLessThan(cruise);
    expect(at(end - DWELL - 1).speed).toBeCloseTo(at(DWELL + 1).speed);
    expect(at(from ? 11 : end - 11).wind).toBeGreaterThan(at(from ? end - 11 : 11).wind);
  });

  it('passes once on the opposite track and follows the direction of the camera', () => {
    const meeting = end / 2;
    const up = cabinLevels(job(meeting), LIFT_ANGLE);
    expect(up.passing).toBe(1);
    expect(up.pan).toBeGreaterThan(0.5);
    expect(cabinLevels(job(meeting, 1), LIFT_ANGLE).pan).toBeCloseTo(-up.pan);
    expect(cabinLevels(job(meeting), LIFT_ANGLE + Math.PI).pan).toBeCloseTo(-up.pan);
    for (const sign of [-1, 1]) {
      expect(cabinLevels(job(meeting + sign * 0.75), 0).passing).toBeGreaterThan(0);
      expect(cabinLevels(job(meeting + sign * 3), 0).passing).toBe(0);
    }
  });

  it.each([0, 1])('hears four rollers at every saddle in order from platform %i and only latches at the ends', from => {
    const { voice, hits, advance, tally } = bench();
    for (let frame = 0; frame / 30 < end; frame++) {
      const now = frame / 30;
      advance(now);
      voice.update(now, job(now, from), LIFT_ANGLE);
    }
    const departure = hits.filter(t => t < DWELL);
    expect(departure).toHaveLength(3);
    expect(openDoors(job(departure[1]!))).toBe(0);
    expect(hits.filter(t => t > end - DWELL)).toHaveLength(2);
    const overhead = hits.filter(t => t >= DWELL && t <= end - DWELL);
    expect(overhead).toHaveLength(4 * PYLONS.length);
    for (const [i, support] of (from ? [...PYLONS].reverse() : PYLONS).entries()) {
      const rollers = overhead.slice(i * 4, i * 4 + 4);
      for (const t of rollers) {
        const gap = (job(t, from).t - (from ? 1 - support.t : support.t)) * TRAM_LENGTH;
        expect(Math.abs(gap)).toBeLessThan(0.8);
      }
      // The contacts should remain evenly spaced even between frame boundaries.
      const interval = (rollers[3]! - rollers[0]!) / 3;
      expect(interval).toBeGreaterThan(0.07);
      for (let n = 1; n < 4; n++) expect(rollers[n]! - rollers[n - 1]!).toBeCloseTo(interval, 4);
    }
    expect(tally.total).toBe(4);
    voice.close();
    advance(end + 0.09);
    expect(tally.total).toBe(0);
  });

  it('keeps the same filtered noise power under a recording across output rates', () => {
    const power = (rate: number) => {
      const { voice, output } = bench(rate);
      voice.update(0, job(17), 0, true);
      const level = output.value;
      voice.close();
      return level ** 2 / rate;
    };
    expect(power(24000)).toBeCloseTo(power(96000), 10);
  });

  it('resumes mid-span without replaying clacks, ducks for speech and cuts a ringing latch on skip', () => {
    const { voice, tally, hits, advance, output } = bench();
    voice.update(0, job(25), 0);
    const full = output.value;
    expect(full).toBeGreaterThan(0);
    voice.update(0.1, job(25.1), 0, true);
    expect(output.value).toBeLessThan(full * 0.6);
    voice.update(0.2, job(59), 0);
    expect(output.value).toBe(full);
    expect(hits).toEqual([]);
    advance(0.3);
    voice.update(0.3, job(end - 1.25), 0);
    expect(hits).toHaveLength(1);
    expect(tally.total).toBe(5);
    voice.close();
    advance(0.4);
    expect(tally.total).toBe(0);
  });
});
