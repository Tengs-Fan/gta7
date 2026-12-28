import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { COUNT, PACIFIC_COUNT, Driver, driveRoute } from '../../src/benchmark/route';
import { frameStats } from '../../src/benchmark/stats';
import { installDebugApi } from '../../src/debug';
import type { Game } from '../../src/game';
import { CameraController } from '../../src/render/camera';
import { neutralInput } from '../../src/sim/input';
import { Sim } from '../../src/sim/sim';
import { BRIDGE_BOX, LODGE } from '../../src/world/country/kestrel';
import { mountainSnow } from '../../src/world/country/mountainSnow';
import { HALL_X, PASSAGE_Z } from '../../src/world/country/windward';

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

  it('holds acceleration and taps camera, boarding and skip for one frame each', () => {
    const d = new Driver();
    d.accelerating = true;
    for (let i = 0; i < 3; i++) expect(d.read().player).toEqual({ ...neutralInput(), throttle: 1, moveZ: 1 });
    d.accelerating = false;
    d.camera = true;
    expect(d.read().ui.camera).toBe(true);
    expect(d.read().ui.camera).toBe(false);
    d.board = true;
    expect(d.read().player).toEqual({ ...neutralInput(), interact: true });
    expect(d.read().player).toEqual(neutralInput());
    d.leave = true;
    expect(d.read().player).toEqual({ ...neutralInput(), enterExit: true });
    expect(d.read().player).toEqual(neutralInput());
  });

  it.each(['high', 'pacific'])('completes the %s route at a simulated 30 Hz with the right vehicles and views', async route => {
    const pacific = route === 'pacific';
    const sim = new Sim({ serviceVehicles: true, streetCrime: true });
    const cameraCtl = new CameraController(16 / 9);
    cameraCtl.mode = 'play';
    const { camera } = cameraCtl;
    const frame = new THREE.Matrix4();
    const wheel = { x: 0.44, y: 1.1, z: 0.36, radius: 0.16, tilt: 0.45 };
    cameraCtl.driverMount = v => ({ frame: frame.makeRotationY(v.heading).setPosition(v.pos.x, v.pos.y, v.pos.z), wheel });
    const driver = new Driver();
    const dt = 1 / 30;
    let elapsed = 0;
    const game = {
      sim, view: sim, frames: 0, menus: { open: false }, renderer: {
        cameraCtl, stats: () => ({}),
        get driverMirrorCaptures() { return cameraCtl.atWheel ? Math.floor(elapsed * 15 / 1000) : 0; },
        get cabinSound() { return cameraCtl.atWheel ? { wet: sim.weather.state.rain, stroke: elapsed / 500 % 2 } : null; },
      },
      perf: { frameIntervalMs: 1000 * dt, frameMs: 0 },
    };
    // Keep the production input, placement, camera and activity code. Substitute only the browser clock and GL.
    vi.stubGlobal('window', {});
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => elapsed);
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      if (elapsed >= (pacific ? 65_000 : 247_000)) throw new Error('Graphics test ran longer than advertised.');
      const { player: input, ui } = driver.read();
      if (ui.camera) cameraCtl.cameraKey(sim);
      const aim = cameraCtl.rayFor();
      input.aimOrigin = aim.origin;
      input.aimDir = aim.dir;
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
        if (label === 'meridian') {
          expect(sim.activities.job?.kind).toBe('meridian');
          expect(segment.climbMetres).toBeGreaterThan(60);
        }
        if (label === 'harbour-hop') {
          expect(sim.activities.job).toMatchObject({ kind: 'coastalFerry', hop: true, from: 0 });
          expect(segment.metres).toBeGreaterThan(26);
        }
        if (label === 'pilot-rock') expect(sim.world.zoneName(sim.playerPos().x, sim.playerPos().z)).toBe('Pilot Rock');
        if (label === 'alder-night') expect(sim.player.vehicle?.kind).toBe('pickup');
        if (label === 'cedar-reflections') expect(sim.roads.heldSignals.size).toBe(0);
        if (label === 'southbank-drive') {
          for (const x of [-3496, -3564]) expect(sim.roads.signalHold(sim.roads.nearestNode(x, 946).id)).toBe('EW');
          expect(segment.westMetres).toBeGreaterThan(105);
          expect(sim.world.zoneName(sim.playerPos().x, sim.playerPos().z)).toBe('Southbank');
        }
        if (label === 'narrows-drive' || label === 'driver-narrows') {
          expect(segment.westMetres).toBeGreaterThan(185);
          expect(segment.westMetres).toBeLessThan(210);
          expect(sim.playerPos().x).toBeLessThan(-3218);
          expect(sim.player.vehicle!.forwardSpeed).toBeCloseTo(25, 0);
        }
        const { x, y, z } = camera.position;
        const dir = camera.getWorldDirection(camera.position.clone());
        if (label === 'windward') {
          const toward = new THREE.Vector3(HALL_X - x, 17 - y, PASSAGE_Z - z).normalize();
          expect(dir.dot(toward)).toBeGreaterThan(0.96);
        }
        if (label.startsWith('driver-')) expect(segment.driver).toBeDefined();
        if (segment.driver) {
          expect(cameraCtl.atWheel).toBe(sim.player.vehicle);
          expect(sim.weather.state).toMatchObject({ rain: 1, wet: 1 });
          expect(segment.driver.seatFrames).toBe(segment.frames);
          expect(segment.driver.mirrorCaptures).toBeGreaterThan(70);
          expect(segment.driver.wiperSweeps).toBeGreaterThan(3);
          if (label === 'driver-east-elm') {
            expect(cameraCtl.atWheel!.kind).toBe('sedan');
            expect(segment.driver.nearbyTraffic).toBeGreaterThan(0);
            expect(segment.metres).toBeLessThan(2);
            expect(segment.driver.movingFrames).toBe(0);
          } else {
            expect(cameraCtl.atWheel!.kind).toBe('sports');
            expect(segment.westMetres).toBeGreaterThan(180);
            expect(segment.driver.movingFrames).toBeGreaterThan(segment.frames * 0.8);
            expect(dir.x).toBeLessThan(-0.9);
          }
        } else if (label.startsWith('flight-')) {
          expect(cameraCtl.atWheel).toBeNull();
          expect(sim.weather.state.rain).toBe(0);
        } else if (label === 'crown-drive') {
          expect(segment.northMetres).toBeGreaterThan(100);
          expect(segment.climbMetres).toBeGreaterThan(9);
          expect(sim.player.vehicle!.health).toBe(sim.player.vehicle!.spec.health);
          expect(sim.playerPos().z).toBeGreaterThan(0);
          expect(dir.z).toBeLessThan(-0.9);
        } else if (label === 'opal-lake') {
          expect(sim.player.state).toBe('swimming');
          expect(dir.y).toBeGreaterThan(0);
        } else if (label === 'kestrel-drive') {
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
          expect(mountainSnow(x, y, z)).toBe(1);
          // Centre the open hall in the view, with room above the player for the gable.
          expect(Math.abs(x + dir.x * (LODGE.z + 8 - z) / dir.z - LODGE.x)).toBeLessThan(2);
          expect(dir.y).toBeGreaterThan(0);
        }
      }, new AbortController().signal, pacific);
      if (pacific) {
        expect(labels).toHaveLength(PACIFIC_COUNT);
        expect(labels).toEqual(['pacific-drive', 'saltworks', 'meridian', 'windward', 'harbour-hop', 'pilot-rock', 'alder-day', 'alder-night']);
        expect(sim.activities.busy).toBe(false);
        return;
      }
      expect(labels).toHaveLength(COUNT);
      expect(labels.slice(-9, -5)).toEqual(['driver-east-elm', 'driver-narrows', 'crown-drive', 'opal-lake']);
      expect(labels).toEqual(expect.arrayContaining(['kestrel-drive', 'kestrel-tram', 'kestrel-lodge']));
      expect(labels.filter(l => l.startsWith('southbank-'))).toEqual(['southbank-yard', 'southbank-hall', 'southbank-rain', 'southbank-drive']);
      expect(labels.filter(l => l.startsWith('flight-'))).toHaveLength(5);
      expect(sim.activities.busy).toBe(false);
    } finally {
      clock.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});
