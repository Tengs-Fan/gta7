// Opt-in CPU trip, run with node --import tsx scripts/playtests/exploration.ts.
// Follow each leg of the full map's line on foot, without ambient vehicles or police.
import assert from 'node:assert/strict';
import type { V2 } from '../../src/core/math';
import { loadGame, storeGame } from '../../src/settings';
import { DWELL, TRAM_TIME } from '../../src/sim/activities/skyTram';
import { AIR_FARE, boardingPoint } from '../../src/sim/activities/westwind';
import { pocketClues } from '../../src/sim/bookClues';
import { neutralInput, type PlayerInput } from '../../src/sim/input';
import { applySave, serialize } from '../../src/sim/progress';
import { applyExt, serializeExt } from '../../src/sim/saveExt';
import { Sim } from '../../src/sim/sim';
import { exploration } from '../../src/ui/exploration';
import { collectBlips, gpsRoute } from '../../src/ui/mapRender';
import { MARKET_BAY } from '../../src/world/country/harbour';
import { SUMMIT } from '../../src/world/country/kestrel';
import { FIREPLACE, PLATFORMS } from '../../src/world/country/kestrelVenues';
import { FLIGHT_TIME } from '../../src/world/westwind';

// Exercise the real save and chart codecs. The process owns an empty, temporary save slot.
const slot = new Map<string, string>();
Object.assign(globalThis, { window: { localStorage: {
  getItem: (k: string) => slot.get(k) ?? null,
  setItem: (k: string, v: string) => slot.set(k, v),
  removeItem: (k: string) => slot.delete(k),
} } });
const options = { ambient: false, police: false, serviceVehicles: true };
const sim = new Sim(options);
const chart = exploration(sim, sim.players[0]!);
const initialCash = sim.progress.money;
const fps = 30;
let frames = 0;
let legs = 0;
function tick(keys: Partial<PlayerInput> = {}) {
  sim.update(1 / fps, Object.assign(neutralInput(), keys));
  if (frames++ % Math.ceil(0.35 * fps) === 0) chart.visit(sim.player.pos);
}
function wait(seconds: number) {
  for (let i = 0; i < Math.ceil(seconds * fps); i++) tick();
}
const distance = (p: V2) => Math.hypot(sim.player.pos.x - p.x, sim.player.pos.z - p.z);
const coords = (p: V2) => `(${Math.round(p.x)}, ${Math.round(p.z)})`;
function walk(name: string, goal: V2) {
  const path = gpsRoute(sim, goal.x, goal.z, 0, true);
  assert(path.length >= 2 && distance(path[0]!) < 0.01, `${name} route missing at ${coords(sim.player.pos)}`);
  assert.deepEqual(path.at(-1), { x: goal.x, z: goal.z }, name);
  for (const p of path.slice(1)) {
    const limit = frames + fps * (distance(p) / 3 + 3);
    while (distance(p) > 0.5) {
      if (frames > limit || sim.player.state !== 'normal') {
        throw Error(`${name} blocked at ${coords(sim.player.pos)} going to ${coords(p)} (${sim.player.state})`);
      }
      const { x, z } = sim.player.pos;
      tick({ moveZ: 1, sprint: distance(goal) > 3, cameraYaw: Math.atan2(p.x - x, p.z - z) });
    }
  }
  wait(0.4);
  assert(distance(goal) < 2 && sim.player.state === 'normal', `${name} missed at ${coords(sim.player.pos)}`);
  assert(chart.known(goal), `${name} still in mist`);
  legs++;
}
function ride(kind: 'skyTram' | 'westwind', destination: V2, seconds: number) {
  const walked = sim.progress.stats.distanceOnFoot;
  tick({ interact: true });
  assert.equal(sim.activities.job?.kind, kind, sim.interactions.prompt() ?? kind);
  if (seconds) wait(seconds);
  else tick({ enterExit: true }); // skip the return lift with F
  wait(0.4);
  assert.equal(sim.activities.job, null, kind);
  assert(sim.player.state === 'normal' && distance(destination) < 4 && chart.known(destination), `${kind} did not arrive`);
  assert(Math.abs(sim.progress.stats.distanceOnFoot - walked) < 1, `${kind} counted as walking`);
}

const elm = { x: 222, z: -162 };
const pass = { x: -1626, z: 86 };
const shop = collectBlips(sim, 0, 0, { map: true }).find(b => b.kind === 'gunshop' && b.x < -800)!;
const books = sim.interactions.markers.find(m => m.kind === 'books')!;
const home = sim.interactions.markers.find(m => m.id === 'safehouse')!;
const stops = [elm, shop, pass, MARKET_BAY, SUMMIT, boardingPoint(0), boardingPoint(1)];
tick();
assert(stops.every(p => !chart.known(p)), 'The fresh map already shows distant stops');
walk('East Elm', elm);
walk('7th Hand Books', books);
tick({ interact: true });
const notes = pocketClues(sim.progress);
assert.equal(notes.length, 1, 'No clue in the pocket');
walk('Dry Creek', shop);
walk('Coyote Pass', pass);
walk('Cedar Market', MARKET_BAY);
walk('Kestrel base', PLATFORMS[0].board);
ride('skyTram', PLATFORMS[1].exit, TRAM_TIME + 2 * DWELL);
walk('Kestrel Lodge', FIREPLACE);
assert.equal(sim.interactions.current()?.kind, 'lodge');
tick({ interact: true });
walk('Summit trail', SUMMIT);
walk('Upper station', PLATFORMS[1].board);
ride('skyTram', PLATFORMS[0].exit, 0);
walk('Cedar Pier', boardingPoint(1));
ride('westwind', boardingPoint(0), FLIGHT_TIME);
walk('East Elm return', elm);
walk('Safehouse', home);

let saved = false;
sim.events.on('saveRequested', e => { if (e.poi === home.ref) saved = true; });
tick({ interact: true });
assert(saved, 'Safehouse did not offer to save');
assert.equal(storeGame(serialize(sim.progress, [], sim.player.armor, sim.clock.hours, sim.clock.day, serializeExt(sim))), null);
const data = loadGame();
assert(data, 'Save not found');
const next = new Sim({ ...options, world: sim.world, startHour: data.hours });
applySave(next.progress, data);
applyExt(next, data.ext);
const reloaded = exploration(next, next.players[0]!);
assert.equal(reloaded.size, chart.size);
assert(stops.every(p => reloaded.known(p)), 'A visited stop vanished from the map');
assert(!reloaded.known({ x: -1560, z: 440 }), 'Unvisited southern fields lost their mist');
assert.deepEqual(pocketClues(next.progress), notes);
assert.equal(next.progress.money, initialCash - AIR_FARE);
const stats = next.progress.stats;
assert.equal(stats.moneySpent, AIR_FARE);
assert.equal(stats.distanceOnFoot, sim.progress.stats.distanceOnFoot);
assert.equal(stats.playTime, sim.progress.stats.playTime);
console.log(`Exploration passed · ${legs} legs · ${Math.round(stats.distanceOnFoot)} m on foot · Sky Tram both ways · Westwind $${AIR_FARE}`);
console.log(`Safehouse reloaded · ${reloaded.size} chart cells · ${notes.length} book clue · $${next.progress.money} remaining`);
