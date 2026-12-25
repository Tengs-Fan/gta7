import type { installDebugApi } from '../debug';
import type { FrameInput } from '../input/input';
import { neutralInput } from '../sim/input';
import { frameStats } from './stats';

export type Api = ReturnType<typeof installDebugApi>;
type Stop = [label: string, name: string, x: number, z: number, yaw: number, hour: number, weather?: 'clear' | 'rain'];

// The two roads run east to west. Increasing z points south. Drive on the north side.
const streets: Stop[] = [
  ['hillcrest-dusk', 'Hillcrest at dusk', 118, -292, Math.PI, 19.35],
  ['east-elm-day', 'East Elm by day', 222, -162, -1.12, 14],
  ['east-elm-night', 'East Elm at night', 222, -162, -1.12, 23],
  ['east-elm-rain', 'East Elm in rain', 222, -162, -1.12, 21, 'rain'],
  ['prairie-day', 'Dry Creek', -909, -266, -2.12, 15],
  ['coyote-pass-drive', 'Coyote Pass drive', -1345, 82, -Math.PI / 2, 12],
  ['cedar-harbour', 'Cedar Harbour', -2650, 116, -Math.PI / 2, 22],
  ['market-day', 'Public Market', -2810, 119, Math.PI, 14],
  ['raven-head', 'Raven Head', -2740, -221, 0.24, 17],
  ['kiln-point', 'Kiln Point', -2776, 400, 1.84, 14],
  ['tideglass-rain', 'Tideglass in rain', -2514, 308, 1.91, 20, 'rain'],
  ['inside-passage', 'Inside Passage', -2481, 298, Math.PI / 2, 21],
  ['narrows-drive', 'Cedar Narrows drive', -2220, 114, -Math.PI / 2, 18],
  ['cedar-reflections', 'Harbour lights', -2940, 70, 1.43, 20],
  ['sable-reflections', 'Sable Beach lights', 676, 44, -2, 19.5],
];
const flight: [string, string, number, number][] = [
  ['flight-takeoff', 'Westwind takeoff', 15, 18.1],
  ['flight-skyline', 'Above Saint-Azur', 36, 19.25],
  ['flight-valley', 'Above Les Collines', 61, 14],
  ['flight-harbour', 'Cedar approach', 82, 22],
];
export const COUNT = streets.length + flight.length;

export function device(g: Api) {
  const r = g.game.renderer;
  const gl = r.renderer.getContext();
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  return {
    gpu: String(gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER)),
    buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
    viewport: [innerWidth, innerHeight],
    pixelRatio: devicePixelRatio,
    textureUnits: gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) as number,
    quality: r.currentQuality,
    software: r.software,
  };
}

/** Feed the same controls as a driver holding W or a passenger pressing E or F. */
export class Driver {
  accelerating = false;
  board = false;
  leave = false;

  readonly read = (): FrameInput => {
    const player = neutralInput();
    if (this.accelerating) player.throttle = player.moveZ = 1;
    player.interact = this.board;
    player.enterExit = this.leave;
    this.board = this.leave = false;
    return {
      player, lookX: 0, lookY: 0, device: 'kb',
      ui: { pause: false, map: false, camera: false, radioNext: false, radioPrev: false, confirm: false, back: false, up: false, down: false, left: false, right: false },
    };
  };
}

const tick = (signal: AbortSignal) => new Promise<number>((resolve, reject) => {
  requestAnimationFrame(now => signal.aborted ? reject(signal.reason) : resolve(now));
});
type Progress = (scene: string, fraction: number, fps?: number) => void;

async function measure(g: Api, label: string, name: string, duration: number, progress: Progress, signal: AbortSignal) {
  const { game, sim } = g;
  const { x, z } = sim.playerPos();
  let frame = game.frames, elapsed = 0, next = 0;
  const intervals: number[] = [], cpu: number[] = [];
  while (elapsed < duration) {
    await tick(signal);
    if (game.frames === frame) continue;
    frame = game.frames;
    const { frameIntervalMs, frameMs } = game.perf;
    intervals.push(frameIntervalMs);
    cpu.push(frameMs);
    elapsed += frameIntervalMs;
    if (elapsed >= next) {
      next += 250;
      progress(name, elapsed / duration, 1000 * intervals.length / elapsed);
    }
  }
  const stats = frameStats(intervals, cpu);
  const { render, perf, vehicles, characters } = g.state();
  const { memory } = performance as Performance & { memory?: { usedJSHeapSize: number } };
  const metres = Math.round(Math.hypot(x - sim.playerPos().x, z - sim.playerPos().z));
  const westMetres = Math.round(x - sim.playerPos().x);
  const valid = label.endsWith('-drive') ? westMetres >= 100 : !label.startsWith('flight-') || metres >= 70;
  return {
    label, name, ...stats, valid, metres, westMetres,
    render, perf, vehicles, characters, heapMB: memory ? Math.round(memory.usedJSHeapSize / 1048576) : null,
  };
}

export type Segment = Awaited<ReturnType<typeof measure>>;

export async function driveRoute(g: Api, driver: Driver, progress: Progress, record: (segment: Segment) => void, signal: AbortSignal): Promise<void> {
  const { game, sim } = g;
  g.godMode();
  g.setClockRate(1);
  const settle = async (ms: number) => {
    const until = performance.now() + ms;
    while (await tick(signal) < until) { /* The normal game loop runs under each view. */ }
  };
  const place = (x: number, z: number, heading: number, drive = false) => {
    if (sim.player.vehicle) sim.playerCtl.ejectPlayer(true);
    g.setWanted(0);
    g.place(x, z, heading);
    if (drive) {
      g.spawnVehicle('sports');
      g.place(x, z, heading);
    }
    game.renderer.cameraCtl.reset(sim);
    g.setCamera(heading, -0.08);
    sim.populate();
  };
  for (const [label, name, x, z, heading, hour, weather = 'clear'] of streets) {
    progress(name, 0);
    g.setWeather(weather, { instant: true });
    g.setTime(hour);
    const drive = label.endsWith('-drive');
    place(x, z, heading, drive);
    await settle(2000);
    if (drive) {
      driver.accelerating = true;
      await settle(1000);
    }
    record(await measure(g, label, name, drive ? 8000 : 5000, progress, signal));
    driver.accelerating = false;
  }
  const gate = sim.interactions.markers.find(m => m.kind === 'westwind' && Number(m.ref) === 0)!;
  progress('Boarding at Azur Pier', 0);
  place(gate.x, gate.z, Math.PI);
  await settle(950);
  driver.board = true;
  await settle(500);
  const job = sim.activities.job;
  if (job?.kind !== 'westwind') throw new Error('The passenger could not board at Azur Pier.');
  for (const [label, name, seconds, hour] of flight) {
    progress(name, 0);
    g.setTime(hour);
    job.elapsed = seconds;
    await settle(1500);
    record(await measure(g, label, name, 5000, progress, signal));
  }
  driver.leave = true;
  await tick(signal);
}
