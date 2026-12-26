import { describe, expect, it } from 'vitest';
import { wrapAngle } from '../../src/core/math';
import { places } from '../../src/sim/activities/places';
import { activityRecords } from '../../src/sim/activities/records';
import { depotVehicles } from '../../src/sim/activities/serviceVehicles';
import { TRAM_TIME } from '../../src/sim/activities/skyTram';
import { TRAM_GATE_R, TRAM_GATES, TRAM_START, TRAM_TIMES } from '../../src/sim/activities/tramRun';
import { statRows } from '../../src/sim/completion';
import { applySave, parseSave, serialize } from '../../src/sim/progress';
import { applyExt, serializeExt } from '../../src/sim/saveExt';
import { Sim } from '../../src/sim/sim';
import { collectBlips, gpsRoute } from '../../src/ui/mapRender';
import { KESTREL_HALF, kestrelPoint, kestrelProjection } from '../../src/world/country/kestrel';
import { PLATFORMS } from '../../src/world/country/kestrelVenues';
import { input, placeInCar, step, teleport, world } from './helpers';

const w = world();
const fresh = () => new Sim({ world: w, police: false, ambient: false, serviceVehicles: true });
const pressT = (sim: Sim) => step(sim, 1 / 60, input({ job: true }));

function load(sim: Sim): Sim {
  const data = parseSave(JSON.parse(JSON.stringify(serialize(sim.progress, [], 0, 12, 1, serializeExt(sim)))))!;
  const next = fresh();
  applySave(next.progress, data);
  applyExt(next, data.ext);
  return next;
}

function rideThenMount(sim: Sim, from: 0 | 1) {
  const { board } = PLATFORMS[from]!;
  teleport(sim, board.x, board.z);
  step(sim, 0.1);
  step(sim, 1 / 60, input({ interact: true }));
  expect(sim.activities.job?.kind).toBe('skyTram');
  for (let i = 0; i < TRAM_TIME + 8 && sim.activities.busy; i++) step(sim, 1);
  expect(sim.activities.busy).toBe(false);

  // Jog directly from the exit to the depot. Check both the bike streaming in
  // during the trip and the clear path past the posts and the waiting cabins.
  const name = from === 0 ? 'Kestrel Lodge' : 'Beat the Tram';
  const i = places(w).depots.findIndex(d => d.name === name);
  const bike = depotVehicles(sim)[i]!;
  expect(bike?.kind).toBe('sportbike');
  const { x, z } = bike.pos, p = sim.player.pos;
  for (let f = 0; f < 140 && Math.hypot(x - p.x, z - p.z) > 1.5; f++) {
    step(sim, 0.05, input({ moveZ: 1, cameraYaw: Math.atan2(x - p.x, z - p.z) }));
  }
  step(sim, 1 / 60, input({ enterExit: true }));
  step(sim, 1.2);
  expect(sim.player.vehicle).toBe(bike);
  return bike;
}

// A/D taps and W/S held for six simulation frames. Look 17 m ahead and brake on
// approach to a hairpin. The car and the bike use the same steering rules.
function race(sim: Sim, straight: number, bend: number): number {
  const j = sim.activities.job;
  if (j?.kind !== 'tramRun' || j.stage !== 'countdown') throw new Error('Beat the Tram did not launch');
  expect(sim.activities.objectives()).toEqual([]);
  for (let i = 0; i < 185 && j.stage === 'countdown'; i++) step(sim, 1 / 60);
  expect(j.stage).toBe('racing');
  const v = j.vehicle;
  const hp = v.health;
  const passed: number[] = [];
  sim.events.on('streetRunCheckpoint', e => passed.push(e.index));
  let worst = 0, gate = -1, airborne = false;
  for (let t = 0; t <= TRAM_TIMES.bronze && sim.activities.busy; t += 0.1) {
    if (gate !== j.gate) {
      gate = j.gate;
      const next = sim.activities.objectives()[0]!;
      const route = gpsRoute(sim, next.x, next.z);
      expect(route.at(-1)).toEqual(TRAM_GATES[gate]);
      expect(route.length).toBeGreaterThan(3);
      expect(route.every(p => w.isOnRoad(p.x, p.z))).toBe(true);
    }
    const { x, z } = v.pos;
    const { s, d } = kestrelProjection(x, z);
    worst = Math.max(worst, d);
    airborne ||= v.airborne;
    const aim = kestrelPoint(s + 17);
    const turn = wrapAngle(v.heading + 0.08 * v.angVel - Math.atan2(aim.x - x, aim.z - z));
    const steer = Math.abs(turn) > 0.045 ? Math.sign(turn) : 0;
    let limit = straight;
    for (let a = s; a <= s + 36; a += 4) {
      if (Math.abs(wrapAngle(kestrelPoint(a + 12).heading - kestrelPoint(a).heading)) > 0.25) limit = bend;
    }
    step(sim, 0.1, input({ steer, steerDigital: !!steer, throttle: v.speed < limit - 0.5 ? 1 : 0, brake: v.speed > limit + 1 ? 1 : 0 }));
  }
  expect(passed).toEqual(TRAM_GATES.map((_, i) => i + 1));
  expect(sim.activities.busy).toBe(false);
  expect(worst).toBeLessThan(KESTREL_HALF);
  expect(airborne).toBe(false);
  // Leave one third of a second to react to the finish before getting on the brakes.
  step(sim, 1 / 3, input({ throttle: 1 }));
  for (let i = 0; i < 180 && v.speed > 0.7; i++) step(sim, 1 / 60, input({ brake: 1 }));
  expect(v.speed).toBeLessThan(1);
  expect(v.health).toBe(hp);
  expect(sim.player.vehicle).toBe(v);
  expect(w.isOnRoad(v.pos.x, v.pos.z)).toBe(true);
  return Math.round(j.elapsed * 1000);
}

describe('Beat the Tram', () => {
  it('covers both lanes through left and right hairpins without overlapping gates', () => {
    let prev = TRAM_START, right = 0, left = 0;
    for (const p of TRAM_GATES) {
      const turn = wrapAngle(p.heading - prev.heading);
      if (turn > 0.7) left++;
      if (turn < -0.7) right++;
      expect(Math.hypot(p.x - prev.x, p.z - prev.z)).toBeGreaterThan(2 * TRAM_GATE_R);
      for (const side of [-4, 4]) {
        const x = p.x - side * Math.cos(p.heading), z = p.z + side * Math.sin(p.heading);
        expect(w.isOnRoad(x, z)).toBe(true);
        expect(Math.hypot(x - p.x, z - p.z)).toBeLessThan(TRAM_GATE_R);
        expect(w.isFree(x, z, 0.5)).toBe(true);
      }
      prev = p;
    }
    expect(Math.min(left, right)).toBeGreaterThan(0);
  });

  it('rides down, mounts the station bike with F, presses T and beats the cable car back up', () => {
    const sim = fresh();
    const bike = rideThenMount(sim, 1);
    const money = sim.progress.money;
    let result = '';
    sim.events.on('big', e => { if (e.style === 'passed') result = e.sub ?? ''; });
    const countdown: number[] = [];
    sim.events.on('streetRunCountdown', e => countdown.push(e.count));
    expect(sim.activities.jobPrompt()).toContain('race the Sky Tram');
    pressT(sim);
    expect(sim.activities.job).toMatchObject({ kind: 'tramRun', stage: 'approach' });
    for (let f = 0; f < 165; f++) {
      step(sim, 1 / 60, input(f < 99 ? { throttle: 1 } : { brake: 1 }));
      expect(w.isOnRoad(bike.pos.x, bike.pos.z)).toBe(true);
    }
    const ms = race(sim, 36, 20);
    expect(countdown).toEqual([3, 2, 1, 0]);
    expect(ms).toBeLessThan(TRAM_TIME * 1000);
    expect(activityRecords(sim.progress).tramBest).toBe(ms);
    const time = '0:' + (ms / 1000).toFixed(3);
    expect(result).toContain(`Beat the Tram · ${time} · Gold`);
    const row = statRows().find(r => r.id === 'tramBest')!;
    expect(row.value({ sim, player: sim.players[0]! })).toBe(`${time} (gold)`);
    expect(sim.progress.money).toBe(money + 1450);
  });

  it('allows a car to race, saves the fastest time and pays only the medal difference on retries', () => {
    let sim = fresh();
    const money = sim.progress.money;
    const { x, z, heading } = TRAM_START;
    expect(activityRecords(sim.progress).tramBest).toBeUndefined();
    let best = Infinity;
    for (const [straight, bend, paid, medal] of [[22, 15, 653, 'bronze'], [28, 18, 1015, 'silver'], [36, 20, 1450, 'gold'], [28, 18, 1450, 'gold']] as const) {
      placeInCar(sim, sim.spawnVehicle('sports', x, z, heading));
      pressT(sim);
      best = Math.min(best, race(sim, straight, bend));
      sim = load(sim);
      expect(activityRecords(sim.progress).tramBest).toBe(best);
      expect(sim.progress.money).toBe(money + paid);
      const row = statRows().find(r => r.id === 'tramBest')!;
      const stat = row.value({ sim, player: sim.players[0]! });
      expect(stat).toContain('(' + medal + ')');
      expect(collectBlips(sim, 0, 0, { map: true }).find(b => b.kind === 'activity:tramRun')?.detail).toContain(stat);
    }
  });

  it('gives tram passengers a clear ride out from the upper stop', () => {
    const sim = fresh();
    const bike = rideThenMount(sim, 0);
    const hp = bike.health, start = bike.pos.x;
    step(sim, 2.5, input({ throttle: 1 }));
    expect(start - bike.pos.x).toBeGreaterThan(30);
    expect(w.isOnRoad(bike.pos.x, bike.pos.z)).toBe(true);
    expect(bike.health).toBe(hp);
    expect(sim.player.vehicle).toBe(bike);
  });
});
