import { describe, expect, it } from 'vitest';
import { AudioEngine } from '../../src/audio/audio';
import type { CabinSample } from '../../src/audio/driverCabin';

// Capture target levels and source lifetimes at render-frame boundaries.
class Param {
  value = 0;
  setValueAtTime(v: number) { this.value = v; }
  setTargetAtTime(v: number) { this.value = v; }
  linearRampToValueAtTime(v: number) { this.value = v; }
}

class Node {
  gain = new Param();
  pan = new Param();
  frequency = new Param();
  Q = new Param();
  playbackRate = new Param();
  to?: Node;
  connect(dest: Node) { return this.to = dest; }
  disconnect() { this.to = undefined; }
}

function rig() {
  const engine = new AudioEngine();
  const vehicleBus = new Node();
  const output: Node[] = [], pans: Node[] = [], filters: Node[] = [];
  const taps: number[] = [];
  const sources = new Set<Source>();
  class Source extends Node {
    loop = false;
    end = Infinity;
    onended?: () => void;
    start(t: number) {
      sources.add(this);
      if (!this.loop) taps.push(t);
    }
    stop(t: number) { this.end = t; }
  }
  const ctx = {
    state: 'running', currentTime: 0, sampleRate: 48000,
    createBuffer(channels: number, size: number) {
      const data = Array.from({ length: channels }, () => new Float32Array(size));
      return { getChannelData: (n: number) => data[n] };
    },
    createBufferSource: () => new Source(),
    createGain() { const n = new Node(); output.push(n); return n; },
    createBiquadFilter() { const n = new Node(); filters.push(n); return n; },
    createStereoPanner() { const n = new Node(); pans.push(n); return n; },
  };
  const mixer = { setVolumes() {}, setPaused() {} };
  Object.assign(engine, { ctx, mixer, vehicleBus, noise: { duration: 2 } });
  function frame(t: number, sample: CabinSample | null = null) {
    ctx.currentTime = t;
    for (const src of sources) if (src.end <= t) {
      src.onended?.();
      sources.delete(src);
    }
    engine.updateCabin(sample);
  }
  return { frame, engine, vehicleBus, output, pans, filters, sources, taps };
}

const storm = (stroke: number): CabinSample => ({ stroke, wet: 1, rain: 1 });

describe('rain in the driving seat', () => {
  it.each([15, 30, 60, 144])('clicks only at the reversal and return, even across the short dwell at %i Hz', fps => {
    const { engine, frame, taps } = rig();
    // Full-speed sweep plus the 40 ms dwell, shorter than a frame at 15 Hz.
    for (let i = 0; i <= fps * 18; i++) {
      const t = i / fps;
      frame(t, storm((t % 0.9) / 0.43));
      expect(engine.nodes.total).toBeLessThanOrEqual(6);
    }
    expect(taps.length).toBe(40);
    for (const [i, t] of taps.entries()) {
      const expected = Math.floor(i / 2) * 0.9 + (i % 2 === 0 ? 0.43 : 0.86);
      expect(t).toBeGreaterThanOrEqual(expected - 1e-7);
      expect(t).toBeLessThan(expected + 1 / fps + 1e-7);
    }
    frame(18.01);
    frame(18.2);
    expect(engine.nodes.total).toBe(0);
  });

  it('keeps roof patter but cuts a sweep without a false stop when the windscreen tears', () => {
    const { engine, frame, taps } = rig();
    frame(0, storm(1.5));
    frame(0.02, { stroke: 12, wet: 0, rain: 1, open: true });
    frame(0.16, { stroke: 12.1, wet: 0, rain: 1, open: true });
    expect(taps).toEqual([]);
    expect(engine.nodes.total).toBe(1);
    frame(0.2);
    frame(0.4);
    expect(engine.nodes.total).toBe(0);
  });

  it('sweeps the two blades to the left, finishes the return under cover and parks silently', () => {
    const { engine, frame, pans, taps, sources } = rig();
    frame(0, storm(0.1));
    expect(pans).toHaveLength(2);
    const start = pans.map(p => p.pan.value);
    frame(0.32, storm(0.89));
    for (const [i, p] of pans.entries()) expect(p.pan.value).toBeLessThan(start[i]! - 0.3);
    expect(pans[0]!.pan.value).toBeLessThan(0);
    expect(pans[1]!.pan.value).toBeGreaterThan(0);
    frame(0.42, { stroke: 1.1, wet: 0.9, rain: 0 });
    frame(0.71, { stroke: 1.81, wet: 0.5, rain: 0 });
    expect(engine.nodes.total).toBe(2);
    frame(0.82, { stroke: 2.04, wet: 0.4, rain: 0 });
    frame(1, { stroke: 2.41, wet: 0.3, rain: 0 });
    expect(taps).toEqual([0.42, 0.82]);
    expect(sources.size).toBe(0);
  });

  it('keeps one roof bed in the dwell, lets more rain through a missing pane and yields to speech', () => {
    const { engine, vehicleBus, frame, filters, output } = rig();
    frame(0, { stroke: 12, wet: 0, rain: 0 });
    expect(output).toHaveLength(0);
    frame(1, storm(2));
    const mix = output[0]!, level = mix.gain.value;
    expect(mix.to).toBe(vehicleBus);
    const closed = filters[0]!.frequency.value;
    Object.assign(engine, { subtitleTimer: 1 });
    frame(1.5, { ...storm(3), open: true });
    expect(filters[0]!.frequency.value).toBeGreaterThan(closed);
    expect(mix.gain.value).toBeLessThan(level * 0.6);
    expect(engine.nodes.total).toBe(1);
    expect(engine.nodes.started.cabin).toBe(1);
    frame(2);
    frame(2.2);
    expect(engine.nodes.total).toBe(0);
  });

  it('leaves no idling loops through pause, mute or changing views and never replays skipped stops', () => {
    const { engine, frame, taps } = rig();
    frame(0, storm(0.9));
    engine.setPaused(true);
    frame(0.2, storm(1.5));
    expect(engine.nodes.total).toBe(0);
    engine.setPaused(false);
    frame(0.3, storm(1.5));
    expect(engine.nodes.total).toBe(3);
    for (const [time, master, sfx] of [[0.5, 0, 1], [0.9, 1, 0]] as const) {
      engine.setVolumes(master, 0, sfx);
      frame(time, storm(2.01));
      expect(engine.nodes.total).toBe(0);
      engine.setVolumes(1, 0, 1);
      frame(time + 0.1, storm(1.75));
      expect(engine.nodes.total).toBe(3);
    }
    frame(2);
    frame(2.25, storm(0.5));
    expect(taps).toEqual([]);
    frame(2.41);
    frame(2.63);
    expect(engine.nodes.total).toBe(0);
  });
});
