import { describe, expect, it } from 'vitest';
import { SwimmerSounds, waterSample, type Stroke } from '../../src/audio/swimmer';
import { NodeTally } from '../../src/audio/tally';

// Keep the gain, pan and clip of each source so the test can follow the point
// on the water through the mix without an audio device or a wall clock.
function rig() {
  const active = new Set<() => void>();
  const events: Array<{ pan: number; gain: number; buffer: Float32Array }> = [];
  let listener = 0;
  const ctx = {
    currentTime: 0,
    createBuffer(_channels: number, frames: number) {
      const data = new Float32Array(frames);
      return { getChannelData: () => data };
    },
    createGain() {
      return { gain: { value: 0 }, pan: 0, connect(dest: { pan: number }) { this.pan = dest.pan; } };
    },
    createBufferSource() {
      return {
        onended: null as (() => void) | null,
        buffer: null as ReturnType<typeof ctx.createBuffer> | null,
        playbackRate: { value: 1 },
        dest: null as ReturnType<typeof ctx.createGain> | null,
        connect(dest: ReturnType<typeof ctx.createGain>) { this.dest = dest; },
        disconnect() {},
        start() {
          events.push({ pan: this.dest!.pan, gain: this.dest!.gain.value, buffer: this.buffer!.getChannelData() });
          active.add(() => this.onended!());
        },
      };
    },
  };
  const nodes = new NodeTally();
  const sound = new SwimmerSounds(ctx as unknown as BaseAudioContext,
    (x, y, z, ref, max) => {
      const d = Math.hypot(x - listener, y, z);
      return d > max ? null : { gain: ref / (ref + d), pan: Math.sign(x - listener), cutoff: 12000 };
    }, pan => ({ pan } as unknown as AudioNode), nodes);
  function finish() {
    for (const callback of active) callback();
    active.clear();
  }
  return { ctx, sound, nodes, events, finish, listenAt: (x: number) => { listener = x; } };
}

describe('surface swimming sound', () => {
  it('uses the camera at the end of the frame, hears each touch once and removes ended sources', () => {
    const { sound, nodes, events, listenAt, finish } = rig();
    sound.touch(1, 'hand', 0.8, -1, 4, 1);
    sound.touch(1, 'kick', 1.1, -1, 2, 0.68);
    sound.touch(2, 'scull', 2, -1, 3, 0.24);
    sound.touch(3, 'hand', 24, -1, 3, 1);
    listenAt(1);
    sound.play(1, false);
    expect(nodes.started).toEqual({ swimHand: 1, swimKick: 1, swimScull: 1 });
    expect(events.map(e => e.pan)).toEqual([-1, 1, 1]);
    expect(events[0]!.gain).toBeGreaterThan(events[1]!.gain);
    sound.play(1, false);
    expect(events).toHaveLength(3);
    finish();
    expect(nodes.total).toBe(0);
  });

  it('lets the original entry splash speak first without muting another swimmer', () => {
    const { sound, ctx, nodes } = rig();
    sound.splash(0, 4, false);
    for (const when of [0, 0.2]) {
      ctx.currentTime = when;
      sound.touch(1, 'hand', 0.2, -1, 5, 1);
      sound.touch(1, 'kick', 0.1, -1, 3, 1);
      sound.play(1, false);
    }
    expect(nodes.total).toBe(0);
    sound.touch(2, 'hand', 6, -1, 4, 1);
    sound.play(1, false);
    expect(nodes.total).toBe(1);
    ctx.currentTime = 0.4;
    sound.touch(1, 'kick', 0.1, -1, 3, 1);
    sound.play(1, false);
    expect(nodes.started.swimKick).toBe(1);
    sound.touch(1, 'hand', 0, -1, 4, 1);
    sound.clear();
    sound.play(1, false);
    expect(nodes.total).toBe(2);
  });

  it('keeps dialogue clear, softer kicks soft and repeated contact samples bounded', () => {
    const { sound, events, finish } = rig();
    function play(kind: Stroke, strength: number, speech = false, id = 1) {
      sound.touch(id, kind, 0, -1, 4, strength);
      sound.play(1, speech);
      finish();
      return events.at(-1)!.gain;
    }
    const full = play('hand', 1);
    expect(play('hand', 1, true)).toBeLessThan(full * 0.7);
    expect(play('hand', 1, false, 2)).toBeLessThan(full * 0.72);
    const kick = play('kick', 0.8);
    expect(play('kick', 0.2)).toBeLessThan(kick * 0.4);
    for (let i = 0; i < 100; i++) play('kick', 1);
    const samples = new Set(events.map(e => e.buffer));
    expect(samples.size).toBeGreaterThan(3);
    expect(samples.size).toBeLessThanOrEqual(8);
  });

  it('lands on the distinct hulls and pushes off more lightly', () => {
    const { sound, nodes, events } = rig();
    for (const kind of ['speedboat', 'dinghy'] as const) {
      sound.board(kind, 0, -1, 4, true);
      sound.board(kind, 0, -1, 4, false);
      expect(events.at(-2)!.gain).toBeGreaterThan(events.at(-1)!.gain);
    }
    expect(nodes.started.boatStep).toBe(4);
    expect(waterSample('dinghy', 0)).not.toEqual(waterSample('speedboat', 0));
  });

  it('gives the longer scull a gentle attack and tapers every variation to silence', () => {
    for (let v = 0; v < 4; ++v) {
      const clips = (['hand', 'kick', 'scull', 'speedboat', 'dinghy'] as const).map(k => waterSample(k, v));
      for (const d of clips) {
        const peak = d.reduce((a, b) => Math.max(a, Math.abs(b)), 0);
        expect(peak).toBeLessThan(0.8);
        expect(peak).toBeGreaterThan(0.08);
        expect(Math.abs(d.at(-1)!)).toBe(0);
      }
      expect(clips[2]!.length).toBeGreaterThan(clips[0]!.length);
      expect(clips[0]!.length).toBeGreaterThan(clips[1]!.length);
    }
  });
});
