// Keep every delivered game frame, including a slow browser callback or a GPU stall.
// CPU time alone misses frames waiting for the graphics driver or compositor.
const round = (n: number) => Math.round(n * 100) / 100;

export const FRAME_BUDGET = 33.4; // A 30 Hz interval may round up to 33.4 ms.

export function frameStats(intervals: number[], cpu: number[]) {
  const elapsed = intervals.reduce((t, n) => t + n, 0);
  const frames = intervals.length;
  intervals.sort((a, b) => a - b);
  cpu.sort((a, b) => a - b);
  const pct = (p: number, values = intervals) => round(values[Math.ceil(p * frames) - 1]);
  return {
    frames, avgFps: round(1000 * frames / elapsed), p50ms: pct(0.50), p95ms: pct(0.95), p99ms: pct(0.99),
    worstMs: pct(1), cpuP95ms: pct(0.95, cpu), overBudget: intervals.filter(ms => ms > FRAME_BUDGET + 1e-6).length,
  };
}

export type FrameStats = ReturnType<typeof frameStats>;
