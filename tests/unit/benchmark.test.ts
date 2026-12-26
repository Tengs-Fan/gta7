import { describe, expect, it, vi } from 'vitest';
import { COUNT, Driver, driveRoute } from '../../src/benchmark/route';
import { frameStats } from '../../src/benchmark/stats';
import { installDebugApi } from '../../src/debug';
import type { Game } from '../../src/game';
import { CameraController } from '../../src/render/camera';
import { neutralInput } from '../../src/sim/input';
import { Sim } from '../../src/sim/sim';
import { BRIDGE_BOX, kestrelSnow, LODGE } from '../../src/world/country/kestrel';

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

  it('drives the full route at a simulated 30 Hz, including a downhill view from the climbing tram', async () => {
    const sim = new Sim({ serviceVehicles: true, streetCrime: true });
    const cameraCtl = new CameraController(16 / 9);
    cameraCtl.mode = 'play';
    const { camera } = cameraCtl;
    const driver = new Driver();
    const dt = 1 / 30;
    const game = {
      sim, view: sim, frames: 0, menus: { open: false }, renderer: { cameraCtl, stats: () => ({}) },
      perf: { frameIntervalMs: 1000 * dt, frameMs: 0 },
    };
    let elapsed = 0;
    // Keep the production input, placement, camera and activity code. Substitute only the browser clock and GL.
    vi.stubGlobal('window', {});
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => elapsed);
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      if (elapsed >= 180_000) throw new Error('High test exceeded three minutes.');
      const input = driver.read().player;
      input.cameraYaw = cameraCtl.yaw;
      sim.update(dt, input);
      cameraCtl.update(dt, sim, false);
      game.frames++;
      elapsed += game.perf.frameIntervalMs;
      cb(elapsed);
      return game.frames;
    });
    const labels: string[] = [];
    try {
      const api = installDebugApi(game as unknown as Game);
      await driveRoute(api, driver, () => {}, segment => {
        const { label } = segment;
        labels.push(label);
        expect(segment.valid, label).toBe(true);
        const { x, y, z } = camera.position;
        const dir = camera.getWorldDirection(camera.position.clone());
        if (label === 'kestrel-drive') {
          expect(segment.northMetres).toBeGreaterThan(185);
          expect(sim.playerPos().z).toBeGreaterThan(BRIDGE_BOX.minZ + 20);
          expect(sim.player.vehicle!.health).toBe(sim.player.vehicle!.spec.health);
        } else if (label === 'kestrel-tram') {
          expect(sim.activities.job).toMatchObject({ kind: 'skyTram', from: 0 });
          expect(segment.climbMetres).toBeGreaterThan(10);
          expect(dir.z).toBeGreaterThan(0.8);
          expect(dir.y).toBeLessThan(-0.2);
        } else if (label === 'kestrel-lodge') {
          expect(sim.activities.busy).toBe(false);
          expect(sim.weather.state).toMatchObject({ rain: 1, wet: 1 });
          expect(kestrelSnow(x, y, z)).toBe(1);
          // Centre the open hall in the view, with room above the player for the gable.
          expect(Math.abs(x + dir.x * (LODGE.z + 8 - z) / dir.z - LODGE.x)).toBeLessThan(2);
          expect(dir.y).toBeGreaterThan(0);
        }
      }, new AbortController().signal);
      expect(labels).toHaveLength(COUNT);
      expect(labels).toEqual(expect.arrayContaining(['kestrel-drive', 'kestrel-tram', 'kestrel-lodge']));
      expect(labels.filter(l => l.startsWith('flight-'))).toHaveLength(4);
      expect(sim.activities.busy).toBe(false);
    } finally {
      clock.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});
