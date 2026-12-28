import { clamp } from '../core/math';
import { assets } from '../render/assets';
import type { installDebugApi } from '../debug';
import type { Vehicle } from '../sim/entities';
import type { FrameInput } from '../input/input';
import { DWELL, TRAM_TIME } from '../sim/activities/skyTram';
import { neutralInput } from '../sim/input';
import { MERIDIAN_DOOR } from '../world/country/meridian';
import { HALL_X, PASSAGE_Z } from '../world/country/windward';
import { HOP_STOPS } from '../world/harbourHop';
import { crownPoint } from '../world/country/crownRoute';
import { BRIDGE_BOX } from '../world/country/kestrelBridge';
import { LODGE } from '../world/country/kestrelRoute';
import { LIFT_ANGLE, PLATFORMS } from '../world/country/kestrelVenues';
import { frameStats } from './stats';

export type Api = ReturnType<typeof installDebugApi>;
type DriverCar = 'sedan' | 'sports';
type Stop = [label: string, name: string, x: number, z: number, yaw: number, hour: number, weather?: 'clear' | 'rain', pitch?: number, seat?: DriverCar];

const bridgeX = (BRIDGE_BOX.minX + BRIDGE_BOX.maxX) / 2;
const lower = PLATFORMS[0]!.board;
// The last straight on the climb, looking north past Opal Lookout.
const summit = crownPoint(743, -2.2);
const streets: Stop[] = [
  ['hillcrest-dusk', 'Hillcrest at dusk', 118, -292, Math.PI, 19.35],
  ['east-elm-day', 'East Elm by day', 222, -162, -1.12, 14],
  ['east-elm-night', 'East Elm at night', 222, -162, -1.12, 23],
  ['east-elm-rain', 'East Elm in rain', 222, -162, -1.12, 21, 'rain'],
  ['prairie-day', 'Dry Creek', -909, -266, -2.12, 15],
  ['coyote-pass-drive', 'Coyote Pass drive', -1345, 82, -Math.PI / 2, 12],
  ['cedar-harbour', 'Cedar Harbour', -3418, 116, -Math.PI / 2, 22],
  ['market-day', 'Public Market', -3578, 119, Math.PI, 14],
  ['raven-head', 'Raven Head', -3508, -221, 0.24, 17],
  ['kestrel-drive', 'Kestrel Bridge', bridgeX + 1.7, BRIDGE_BOX.maxZ - 5, Math.PI, 14],
  ['kestrel-tram', 'Kestrel Sky Tram', lower.x, lower.z, LIFT_ANGLE, 17],
  ['kestrel-lodge', 'Snow at Kestrel Lodge', LODGE.x - 12, LODGE.z + 15, 2.1, 20, 'rain', 0.12],
  ['kiln-point', 'Kiln Point', -3544, 400, 1.84, 14],
  ['tideglass-rain', 'Tideglass in rain', -3282, 308, 1.91, 20, 'rain'],
  ['inside-passage', 'Inside Passage', -3249, 298, Math.PI / 2, 21],
  ['narrows-drive', 'Cedar Narrows drive', -3037, 114, -Math.PI / 2, 18],
  ['southbank-yard', 'Southbank · Rivet Yard', -3496, 639, 0, 8, 'clear', 0.025],
  ['southbank-hall', 'Southbank · farmers’ market', -3496, 769, 0, 13, 'clear', 0.035],
  ['southbank-rain', 'Southbank · Cordage Avenue', -3398, 843.8, -1.45, 20, 'rain', 0.035],
  ['southbank-drive', 'Southbank · Douglas Avenue', -3446, 943.75, -Math.PI / 2, 16],
  ['cedar-reflections', 'Harbour lights', -3864, 58, 1.43, 20],
  ['sable-reflections', 'Sable Beach lights', 676, 44, -2, 19.5],
  // Park facing the wet junction, then drive into the sunset through both towers.
  ['driver-east-elm', 'Driver’s seat · East Elm', 264, -157.3, -1.34, 20, 'rain', undefined, 'sedan'],
  ['driver-narrows', 'Driver’s seat · Cedar Narrows', -3037, 114, -Math.PI / 2, 18.6, 'rain', undefined, 'sports'],
  ['crown-drive', 'Crown Range climb', summit.x, summit.z, summit.heading - Math.PI, 15.7],
  ['opal-lake', 'Opal Lake', -2444, 117, 3, 14, 'clear', 0.19],
];
const flight: [string, string, number, number][] = [
  ['flight-takeoff', 'Westwind takeoff', 15, 18.1],
  ['flight-skyline', 'Above Saint-Azur', 36, 19.25],
  ['flight-valley', 'Above Les Collines', 61, 14],
  ['flight-crown', 'Over the Crown', 83, 15.8],
  ['flight-harbour', 'Cedar approach', 95, 22],
];
export const COUNT = streets.length + flight.length;

// A shorter run for the coast. Use the same settings, motion and timing as
// the original route so reports from that route stay directly comparable.
const pier = HOP_STOPS[0].board;
const pacificStops: Stop[] = [
  ['pacific-drive', 'Pacific Way · market drive', -3340, 113.6, -Math.PI / 2, 17.68],
  ['saltworks', 'Steam clock in rain', -3515.66, 36.2, -2.966, 18.69, 'rain', 0.085],
  ['meridian', 'Meridian · glass lift', MERIDIAN_DOOR.x, MERIDIAN_DOOR.z, Math.PI, 17.4],
  ['windward', 'Windward Hall at dusk', HALL_X - 52, PASSAGE_Z + 88, Math.atan2(52, -88), 19.75, 'clear', 0.11],
  ['harbour-hop', 'Harbour Hop · underway', pier.x, pier.z, 0, 17.5],
  ['pilot-rock', 'Pilot Rock · light station', -4013, 403, 0.279, 19.9, 'clear', 0.19],
  ['alder-day', 'Alder Beach · shoreline', -3750, 841, 3.1, 16.5],
  ['alder-night', 'Southbank · pickup at night', -3718, 854, -1.71, 22.34, 'clear', -0.063],
];
export const PACIFIC_COUNT = pacificStops.length;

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
    hdr: r.postProcessing,
    assets: { loaded: assets.report.loaded, total: assets.report.manifest, skipped: assets.report.skipped },
  };
}

/** Feed the same controls as a driver holding W, tapping V, or a passenger pressing E or F. */
export class Driver {
  accelerating = false;
  /** Hold 90 km/h on the mountain climb and in both views of the bridge. */
  crossing: Vehicle | null = null;
  board = false;
  leave = false;
  camera = false;

  readonly read = (): FrameInput => {
    const player = neutralInput();
    if (this.accelerating) {
      const error = this.crossing ? 25 - this.crossing.forwardSpeed : 25;
      player.throttle = player.moveZ = clamp(error * 0.46 + 0.1, 0, 1);
      player.brake = clamp((-error - 0.25) * 0.7, 0, 1);
    }
    player.interact = this.board;
    player.enterExit = this.leave;
    const camera = this.camera;
    this.board = this.leave = this.camera = false;
    return {
      player, lookX: 0, lookY: 0, device: 'kb',
      ui: { pause: false, map: false, camera, radioNext: false, radioPrev: false, confirm: false, back: false, up: false, down: false, left: false, right: false },
    };
  };
}

const tick = (signal: AbortSignal) => new Promise<number>((resolve, reject) => {
  requestAnimationFrame(now => signal.aborted ? reject(signal.reason) : resolve(now));
});
type Progress = (scene: string, fraction: number, fps?: number) => void;

async function measure(g: Api, label: string, name: string, duration: number, progress: Progress, signal: AbortSignal, seat?: DriverCar) {
  const { game, sim } = g;
  const { x, y, z } = sim.playerPos();
  const { renderer } = game;
  const car = sim.player.vehicle;
  const driver = seat && {
    car: seat, seatFrames: 0, movingFrames: 0, mirrorCaptures: 0, wiperSweeps: 0,
    nearbyTraffic: sim.vehicles.filter(v => !v.removed && v.driver && v.owner === 'traffic' &&
      Math.hypot(v.pos.x - x, v.pos.z - z) < 120).length,
  };
  const captures = renderer.driverMirrorCaptures;
  let stroke = renderer.cabinSound?.stroke ?? 0;
  let frame = game.frames, elapsed = 0, next = 0;
  const intervals: number[] = [], cpu: number[] = [];
  while (elapsed < duration) {
    await tick(signal);
    if (game.frames === frame) continue;
    frame = game.frames;
    if (driver) {
      const glass = renderer.cabinSound;
      if (car && car.kind === driver.car && renderer.cameraCtl.atWheel === car && glass) {
        driver.seatFrames++;
        if (car.forwardSpeed > 5) driver.movingFrames++;
        // A wet blade reaches its turning point once per full sweep.
        if (glass.wet > 0 && stroke < 1 && glass.stroke >= 1) driver.wiperSweeps++;
        stroke = glass.stroke;
      }
    }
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
  const end = sim.playerPos();
  const metres = Math.round(Math.hypot(x - end.x, z - end.z));
  const westMetres = Math.round(x - end.x);
  const northMetres = Math.round(z - end.z);
  const climbMetres = Math.round(end.y - y);
  let valid = true;
  let problem: string | undefined;
  if (label === 'kestrel-drive') valid = northMetres >= 140;
  else if (label === 'crown-drive') valid = northMetres >= 100 && climbMetres >= 8;
  else if (label === 'meridian') valid = sim.activities.job?.kind === 'meridian' && climbMetres >= 35;
  else if (label === 'harbour-hop') valid = sim.activities.job?.kind === 'coastalFerry' && sim.activities.job.hop && metres >= 23;
  else if (label === 'alder-night') valid = sim.player.vehicle?.kind === 'pickup' && metres < 3;
  else if (label === 'pilot-rock') valid = y > 15 && sim.player.onGround;
  else if (label === 'opal-lake') valid = sim.player.state === 'swimming';
  else if (label === 'kestrel-tram') valid = sim.activities.job?.kind === 'skyTram' && metres >= 14 && climbMetres >= 7;
  else if (label.endsWith('-drive')) valid = westMetres >= 100;
  else if (label.startsWith('flight-')) valid = metres >= 70;
  if (driver) {
    driver.mirrorCaptures = renderer.driverMirrorCaptures - captures;
    if (driver.seatFrames !== stats.frames) problem = 'The driver’s seat was not active throughout the sample.';
    else if (driver.mirrorCaptures < 2) problem = 'The door mirror did not refresh. Use a wide window and hardware with HDR rendering.';
    else if (driver.wiperSweeps < 2) problem = 'The wipers did not sweep in the rain.';
    else if (label === 'driver-east-elm' && (!driver.nearbyTraffic || metres > 3)) problem = 'The car must stay at the junction with traffic nearby.';
    else if (label === 'driver-narrows' && (westMetres < 150 || driver.movingFrames < stats.frames / 2)) problem = 'The drive across Cedar Narrows was cut short.';
    valid = !problem;
  }
  return {
    label, name, ...stats, valid, problem, driver, metres, westMetres, northMetres, climbMetres,
    render, perf, vehicles, characters, heapMB: memory ? Math.round(memory.usedJSHeapSize / 1048576) : null,
  };
}

export type Segment = Awaited<ReturnType<typeof measure>>;

export async function driveRoute(g: Api, driver: Driver, progress: Progress, record: (segment: Segment) => void, signal: AbortSignal, pacific = false): Promise<void> {
  const { game, sim } = g;
  g.godMode();
  g.setClockRate(1);
  const settle = async (ms: number) => {
    const until = performance.now() + ms;
    while (await tick(signal) < until) { /* The normal game loop runs under each view. */ }
  };
  const place = (x: number, z: number, heading: number, car?: DriverCar | 'pickup', pitch = -0.08) => {
    if (sim.player.vehicle) sim.playerCtl.ejectPlayer(true);
    g.setWanted(0);
    g.place(x, z, heading);
    if (car) {
      g.spawnVehicle(car);
      g.place(x, z, heading);
    }
    game.renderer.cameraCtl.reset(sim);
    g.setCamera(heading, pitch);
    sim.populate();
  };
  const douglas = [-3496, -3564].map(x => sim.roads.nearestNode(x, 946).id);
  const releaseDouglas = () => douglas.forEach(id => sim.roads.releaseSignal(id));
  for (const [label, name, x, z, heading, hour, weather = 'clear', pitch, seat] of pacific ? pacificStops : streets) {
    progress(name, 0);
    g.setWeather(weather, { instant: true });
    g.setTime(hour);
    if (label === 'southbank-rain') {
      // Give cross traffic a block's worth of time to clear Wren and Kiln before
      // the timed drive. Use the same green lights as a Street Run.
      for (const id of douglas) sim.roads.holdSignal(id, 'EW');
      signal.addEventListener('abort', releaseDouglas, { once: true });
    }
    const drive = label.endsWith('-drive') || label === 'driver-narrows';
    place(x, z, heading, label === 'alder-night' ? 'pickup' : seat ?? (drive ? 'sports' : undefined), pitch);
    if (label === 'pacific-drive' || label === 'narrows-drive' || label === 'driver-narrows' || label === 'crown-drive' || label === 'southbank-drive') {
      // Stage only the initial gap in our lane, before the warm-up. Otherwise
      // full-throttle runs measure a random rear-end crash halfway up the bridge.
      // Oncoming traffic, spawning, collision and the normal driver AI stay on.
      driver.crossing = sim.player.vehicle;
      for (const v of sim.vehicles) {
        if (v.owner !== 'traffic') continue;
        const dx = v.pos.x - x, dz = v.pos.z - z;
        const ahead = dx * Math.sin(heading) + dz * Math.cos(heading);
        const across = dx * Math.cos(heading) - dz * Math.sin(heading);
        if (ahead > -12 && ahead < 150 && Math.abs(across) < 2.75) sim.removeVehicle(v);
      }
    }
    if (seat) {
      // Let the car spawn. Tap V for far chase, then V for the seat. Keep
      // both cuts and the first frames of the glass and rear view out of the timing.
      await settle(250);
      driver.camera = true;
      await settle(250);
      driver.camera = true;
    }
    await settle(2000);
    if (drive) {
      driver.accelerating = true;
      await settle(1000);
    } else if (label === 'meridian' || label === 'harbour-hop') {
      driver.board = true;
      await settle(600);
      const job = sim.activities.job;
      if (label === 'meridian' && job?.kind === 'meridian') {
        job.elapsed = 3;
      } else if (label === 'harbour-hop' && job?.kind === 'coastalFerry' && job.hop) {
        // Keep the observer's timetable and the passenger on the same boat.
        // Start after the longer swing clear of the new pier.
        const underway = 15;
        sim.activities.hopEpoch! -= underway - job.elapsed;
        job.elapsed = underway;
      } else throw new Error('The passenger could not board at ' + name + '.');
      await settle(1100);
    } else if (label === 'kestrel-tram') {
      driver.board = true;
      await settle(500);
      const job = sim.activities.job;
      if (job?.kind !== 'skyTram') throw new Error('The passenger could not board at Kestrel Base.');
      // Look down the valley as the descending cabin passes the middle tower.
      job.elapsed = DWELL + TRAM_TIME / 2 - 4;
      await settle(1500);
    }
    // Stop before the two mountain bends and the end of Douglas Avenue.
    const duration = drive && !pacific && label !== 'kestrel-drive' && label !== 'crown-drive' && label !== 'southbank-drive' ? 8000 : 5000;
    record(await measure(g, label, name, duration, progress, signal, seat));
    driver.accelerating = false;
    driver.crossing = null;
    if (label === 'southbank-drive') {
      signal.removeEventListener('abort', releaseDouglas);
      releaseDouglas();
    }
    if (label === 'kestrel-tram' || label === 'meridian' || label === 'harbour-hop') {
      driver.leave = true;
      await settle(500);
      if (sim.activities.busy) throw new Error('The passenger could not disembark at ' + name + '.');
    }
  }
  if (pacific) return;
  g.setWeather('clear', { instant: true });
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
