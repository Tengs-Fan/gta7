import { describe, expect, it } from 'vitest';
import { Driver } from '../../src/benchmark/route';
import { frameStats } from '../../src/benchmark/stats';
import { neutralInput } from '../../src/sim/input';

describe('High graphics test', () => {
  it('retains stalls in the delivered FPS and separates CPU time from wall time', () => {
    const intervals = [360, ...Array(18).fill(80), 200];
    const cpu = [...Array(18).fill(8), 27, 16];
    expect(frameStats(intervals, cpu)).toEqual({
      frames: 20, avgFps: 10, p50ms: 80, p95ms: 200, p99ms: 360,
      worstMs: 360, cpuP95ms: 16, overBudget: 20,
    });
  });

  it('accepts a 30 Hz frame rounded up by the browser clock, counts a dropped frame', () => {
    const stats = frameStats([33.3, 33.3, 33.40000000001, 66.7], [9, 5, 3, 2]);
    expect(stats.overBudget).toBe(1);
    expect(stats.avgFps).toBe(24);
    expect(stats.p95ms).toBe(66.7);
  });

  it('holds acceleration and taps the boarding and skip buttons for one frame each', () => {
    const d = new Driver();
    d.accelerating = true;
    for (let i = 0; i < 3; i++) expect(d.read().player).toEqual({ ...neutralInput(), throttle: 1, moveZ: 1 });
    d.accelerating = false;
    d.board = true;
    expect(d.read().player).toEqual({ ...neutralInput(), interact: true });
    expect(d.read().player).toEqual(neutralInput());
    d.leave = true;
    expect(d.read().player).toEqual({ ...neutralInput(), enterExit: true });
    expect(d.read().player).toEqual(neutralInput());
  });
});
