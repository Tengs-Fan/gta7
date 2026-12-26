import { describe, expect, it, vi } from 'vitest';
import { wrapAngle, type V2 } from '../../src/core/math';
import { DEFAULT_SETTINGS } from '../../src/settings';
import { DOWNHILL_GATE_R, DOWNHILL_GATES, DOWNHILL_START, DOWNHILL_TIMES } from '../../src/sim/activities/highline';
import { places } from '../../src/sim/activities/places';
import { activityRecords } from '../../src/sim/activities/records';
import { depotVehicles } from '../../src/sim/activities/serviceVehicles';
import { completionRows, statRows } from '../../src/sim/completion';
import { applySave, parseSave, serialize } from '../../src/sim/progress';
import { applyExt, serializeExt } from '../../src/sim/saveExt';
import { Sim } from '../../src/sim/sim';
import { Exploration } from '../../src/ui/exploration';
import { Hud } from '../../src/ui/hud';
import { blipKind, collectBlips, drawRegattaCourse, gpsRoute, MapImage, waypointReach } from '../../src/ui/mapRender';
import { Menus, type MenuHost } from '../../src/ui/menus';
import { TRAIL_RACES } from '../../src/ui/trailRaces';
import { WATER_Y } from '../../src/world/constants';
import { crownPoint } from '../../src/world/country/crownRoute';
import {
  HIGHLINE_BIKE, HIGHLINE_FINISH, HIGHLINE_HALF, HIGHLINE_LENGTH, HIGHLINE_START, highlinePoint, highlineProjection, highlineSpot,
} from '../../src/world/country/highline';
import { PAVILION } from '../../src/world/country/raven';
import { FakeElement, installPage, ui } from './fake_dom';
import { aimAt, input, placeInCar, step, teleport, world } from './helpers';

const w = world();
const fresh = () => new Sim({ world: w, ambient: false, police: false, serviceVehicles: true });
const pressT = (sim: Sim) => step(sim, 1 / 60, input({ job: true }));
const pins = (sim: Sim) => collectBlips(sim, 0, 0, { map: true });
const flag = (sim: Sim) => pins(sim).find(b => b.kind === 'activity:highline');
const { x, z, heading } = DOWNHILL_START;
const distance = (p: V2, q: V2) => Math.hypot(p.x - q.x, p.z - q.z);

function reload(sim: Sim): Sim {
  const data = parseSave(JSON.parse(JSON.stringify(serialize(sim.progress, [], 0, 12, 1, serializeExt(sim)))))!;
  const next = fresh();
  applySave(next.progress, data);
  applyExt(next, data.ext);
  return next;
}

// Digital inputs sampled every six physics ticks. Look further ahead with speed
// and let the bike's yaw settle while taking the S on the way down.
function descend(sim: Sim, limit: number): number {
  const j = sim.activities.job;
  if (j?.kind !== 'highline' || j.stage !== 'countdown') throw new Error('Missing Highline countdown');
  expect(sim.activities.objectives()).toEqual([]);
  const bike = j.vehicle, health = bike.health;
  const passed: number[] = [];
  sim.events.on('streetRunCheckpoint', e => passed.push(e.index));
  for (let i = 0; i < 185 && j.stage === 'countdown'; i++) step(sim, 1 / 60);
  expect(j.stage).toBe('racing');
  let gate = -1, worst = 0, airborne = false;
  for (let t = 0; sim.activities.busy && t <= DOWNHILL_TIMES.bronze; t += 0.1) {
    if (gate !== j.gate) {
      gate = j.gate;
      const next = sim.activities.objectives()[0]!;
      expect(next.radius).toBe(DOWNHILL_GATE_R);
      const route = gpsRoute(sim, next.x, next.z);
      expect(route.at(-1)).toEqual(DOWNHILL_GATES[gate]);
      expect(route.length).toBeGreaterThan(3);
      expect(route.every(p => highlineProjection(p.x, p.z).d <= HIGHLINE_HALF)).toBe(true);
    }
    const p = bike.pos;
    const { s, d } = highlineProjection(p.x, p.z);
    worst = Math.max(worst, d);
    airborne ||= bike.airborne;
    const aim = highlinePoint(s - 4 - 0.31 * bike.speed);
    const turn = wrapAngle(bike.heading + 0.09 * bike.angVel - Math.atan2(aim.x - p.x, aim.z - p.z));
    const steer = Math.abs(turn) > 0.035 ? Math.sign(turn) : 0;
    step(sim, 0.1, input({ steer, steerDigital: !!steer, throttle: bike.speed < limit ? 1 : 0, brake: bike.speed > limit + 1 ? 1 : 0 }));
  }
  expect(passed).toEqual(DOWNHILL_GATES.map((_, i) => i + 1));
  expect(sim.activities.busy).toBe(false);
  expect(worst).toBeLessThan(HIGHLINE_HALF);
  expect(airborne).toBe(false);
  // Allow a reaction before braking. The clock stops well short of Seawall traffic.
  step(sim, 0.3, input({ throttle: 1 }));
  for (let f = 0; f < 120 && bike.speed > 0.7; f++) step(sim, 1 / 60, input({ brake: 1 }));
  expect(bike.speed).toBeLessThan(1);
  expect(highlineProjection(bike.pos.x, bike.pos.z).s).toBeGreaterThan(5);
  expect(bike.health).toBe(health);
  expect(sim.player.vehicle).toBe(bike);
  return Math.round(j.elapsed * 1000);
}

describe('Highline Downhill', () => {
  it('points west from the line, covers the width at each gate and leaves braking room', () => {
    expect(highlineProjection(x, z).s).toBeCloseTo(HIGHLINE_START);
    let previous = DOWNHILL_START;
    DOWNHILL_GATES.forEach((gate, i) => {
      const yaw = Math.atan2(gate.x - previous.x, gate.z - previous.z);
      expect(Math.abs(wrapAngle(yaw - previous.heading))).toBeLessThan(Math.PI / 2);
      expect(distance(gate, previous)).toBeGreaterThan(2 * DOWNHILL_GATE_R);
      expect(TRAIL_RACES.highline.section(i)).toBeTruthy();
      previous = gate;
    });
    expect(DOWNHILL_GATE_R).toBeGreaterThan(HIGHLINE_HALF);
    expect(highlineProjection(previous.x, previous.z).s).toBeCloseTo(HIGHLINE_FINISH);
  });

  it('reveals one flag after discovery and routes along the survey only for a trail pin or rider', () => {
    const sim = fresh();
    const chart = new Exploration(w);
    const site = flag(sim)!;
    expect(site).toMatchObject({ x, z, label: 'flag' });
    expect(blipKind(site.kind).name).toBe('Highline Downhill');
    expect(pins(sim).filter(b => distance(b, site) < 80)).toEqual([site]);
    expect(chart.shows(site)).toBe(false);
    chart.visit(HIGHLINE_BIKE);
    expect(chart.shows(site)).toBe(true);
    expect(waypointReach(x, z)).toBeLessThan(distance(site, HIGHLINE_BIKE));
    const road = crownPoint(420), crest = highlinePoint(290), bottom = highlinePoint(0), top = highlinePoint(HIGHLINE_LENGTH);
    const via = (from: V2, to: V2, pin: V2) => {
      teleport(sim, from.x, from.z);
      const path = gpsRoute(sim, to.x, to.z, 0, true);
      expect(path.at(-1)).toEqual({ x: to.x, z: to.z });
      return path.some(p => distance(p, pin) < 2);
    };
    expect(via(road, site, top)).toBe(true);
    expect(via(site, road, top)).toBe(true);
    expect(via(PAVILION, crest, bottom)).toBe(true);
    expect(via(bottom, site, crest)).toBe(true);
    expect(via(site, bottom, crest)).toBe(true);
    expect(via(bottom, road, crest)).toBe(false);
    placeInCar(sim, sim.spawnVehicle('sedan', road.x, road.z, road.heading));
    expect(via(road, bottom, crest)).toBe(false);
    expect(via(bottom, highlineSpot(HIGHLINE_LENGTH - 4, -6), crest)).toBe(false);
  });

  it('keeps near misses on either side of the shelf on the survey in both directions', () => {
    const sim = fresh();
    const check = (from: V2, to: V2, length: number) => {
      teleport(sim, from.x, from.z);
      const path = gpsRoute(sim, to.x, to.z, 0, true);
      expect(path.at(-1)).toEqual({ x: to.x, z: to.z });
      expect(waypointReach(to.x, to.z)).toBe(6);
      expect(path.slice(1, -1).every(p => highlineProjection(p.x, p.z).d < 0.1)).toBe(true);
      const metres = path.slice(1).reduce((sum, p, i) => sum + distance(path[i]!, p), 0);
      expect(metres).toBeCloseTo(length, 0);
    };
    for (const d of [4.5, -4.5, 6, -6]) {
      check(highlinePoint(300), highlineSpot(340, d), 40 + Math.abs(d));
      check(highlineSpot(300, d), highlinePoint(100), 200 + Math.abs(d));
    }
  });

  it('remembers whether the same map pin was placed for the Highline or the channel below it', () => {
    installPage();
    try {
      const sim = fresh();
      const parent = new FakeElement('div') as unknown as HTMLElement;
      const map = new MapImage(w), hud = new Hud(parent, map);
      hud.bind(sim);
      const { el } = hud as unknown as { el: Record<string, FakeElement> };
      const tick = () => hud.update(1 / 60, sim, 0, false, null, sim.time);
      const menus = new Menus(parent, {
        sim: () => sim, settings: () => DEFAULT_SETTINGS, waypoint: () => hud.waypoint,
      } as unknown as MenuHost, map);
      const { x, z } = highlinePoint(200);
      expect(w.groundHeight(x, z)).toBeGreaterThan(40);
      expect(w.waterDepth(x, z, WATER_Y)).toBeGreaterThan(5);
      const from = highlinePoint(300);
      teleport(sim, from.x, from.z);
      hud.waypoint = { x, z };
      tick();
      menus.showMap();
      const screen = menus.top!.el as unknown as FakeElement;
      const badge = screen.all().find(e => e.classList.contains('map-route'))!;
      const chart = () => menus.input(ui(), 1 / 60, 'kb');
      chart();
      expect(badge.textContent).toContain('100 m');
      const boat = sim.spawnVehicle('speedboat', x, z, 0);
      placeInCar(sim, boat);
      tick();
      chart();
      expect(hud.waypoint).toMatchObject({ x, z });
      expect(el.navDistance!.textContent).toBe('ABOVE');
      expect(badge.textContent).toContain('ABOVE');
      sim.unseat(sim.player);
      teleport(sim, x, z);
      tick();
      expect(hud.waypoint).toBeNull();
      placeInCar(sim, boat);
      boat.pos.z -= 38;
      hud.waypoint = { x, z };
      tick();
      expect(gpsRoute(sim, x, z, 0, true)).toEqual([{ x, z: z - 38 }, { x, z }]);
      sim.unseat(sim.player);
      teleport(sim, x, z);
      tick();
      chart();
      expect(hud.waypoint).toMatchObject({ x, z });
      expect(el.navDistance!.textContent).toBe('BELOW');
      expect(badge.textContent).toContain('BELOW');
      placeInCar(sim, boat);
      for (let i = 0; i < 80 && hud.waypoint; i++) {
        step(sim, 0.1, input({ throttle: 1 }));
        tick();
      }
      expect(boat.pos.y).toBe(WATER_Y);
      expect(distance(boat.pos, { x, z })).toBeLessThan(6);
      expect(hud.waypoint).toBeNull();
      expect(el.toast!.textContent).toBe('Waypoint reached');
      chart();
      expect(badge.classList.contains('hidden')).toBe(true);
      step(sim, 1 / 60, input({ enterExit: true }));
      step(sim, 1.6);
      expect(sim.player.state).toBe('swimming');
      const goal = highlinePoint(175), p = sim.player.pos;
      hud.waypoint = { x: goal.x, z: goal.z };
      expect(hud.waypoint).toMatchObject({ levelY: WATER_Y });
      expect(gpsRoute(sim, goal.x, goal.z, 0, true)).toEqual([{ x: p.x, z: p.z }, { x: goal.x, z: goal.z }]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('streams in a Viper from Pacific Way and earns gold from the lay-by through all gates in the rain', () => {
    const sim = fresh();
    sim.weather.override('rain', 0);
    sim.weather.setFields({ wet: 1 });
    const money = sim.progress.money, d = HIGHLINE_BIKE, road = crownPoint(420);
    teleport(sim, road.x, road.z);
    step(sim, 0.2, aimAt(sim, { ...d, y: w.groundHeight(d.x, d.z) }));
    const bike = depotVehicles(sim)[places(w).depots.findIndex(p => p.name === 'Highline Downhill')]!;
    expect(bike?.kind).toBe('sportbike');
    teleport(sim, d.x + Math.cos(d.heading) * 1.1, d.z - Math.sin(d.heading) * 1.1);
    step(sim, 1 / 60, input({ enterExit: true }));
    step(sim, 1.2);
    expect(sim.player.vehicle).toBe(bike);
    expect(sim.activities.jobPrompt()).toContain('Highline Downhill');
    const countdown: number[] = [];
    sim.events.on('streetRunCountdown', e => countdown.push(e.count));
    pressT(sim);
    expect(sim.activities.job).toMatchObject({ stage: 'approach' });
    expect(flag(sim)).toBeUndefined();
    expect(sim.activities.objectives()).toMatchObject([{ x, z, label: 'Start line' }]);
    step(sim, 1.1, input({ throttle: 1 }));
    step(sim, 0.8, input({ brake: 1 }));
    expect(bike.heading).toBe(heading);
    expect(descend(sim, 14)).toBeLessThan(DOWNHILL_TIMES.gold * 1000);
    expect(countdown).toEqual([3, 2, 1, 0]);
    expect(sim.progress.money).toBe(money + 1100);
    expect(flag(sim)?.detail).toContain('(gold)');
  });

  it('shows one cue beside the radar and keeps the remaining gate rings legible at region scale', () => {
    installPage();
    try {
      const sim = fresh();
      placeInCar(sim, sim.spawnVehicle('sportbike', x, z, heading));
      const map = new MapImage(w), hud = new Hud(new FakeElement('div') as unknown as HTMLElement, map);
      hud.bind(sim);
      pressT(sim);
      step(sim, 3.1);
      hud.update(1 / 60, sim, heading, false, null, sim.time);
      const { el } = hud as unknown as { el: Record<string, FakeElement> };
      expect(el.navLabel!.textContent).toBe('GATE 1 / 16');
      expect(el.navName!.textContent).toBe(TRAIL_RACES.highline.section(0));
      expect(el.navDetail!.textContent).toBe('GOLD 0:43.0');
      expect(el.objective!.classList.contains('show')).toBe(false);
      for (const zoom of [0.2, 0.45]) {
        const rings: V2[] = [];
        const ctx = new Proxy({ arc: (x: number, z: number) => rings.push({ x: x * zoom, z: z * zoom }) },
          { get: (o, k) => Reflect.get(o, k) ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
        drawRegattaCourse(ctx, sim, map, zoom);
        for (const [i, p] of rings.entries()) {
          for (const q of rings.slice(0, i)) expect(distance(p, q)).toBeGreaterThan(11);
        }
        if (zoom === 0.45) expect(rings).toHaveLength(DOWNHILL_GATES.length);
        else expect(rings.length).toBeGreaterThan(3);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('accepts a scooter and saves the fastest finish, paying only medal upgrades across retries', () => {
    let sim = fresh();
    activityRecords(sim.progress).tramBest = 75_000;
    const money = sim.progress.money, before = completionRows(sim, sim.players[0]!);
    sim = reload(sim);
    expect(activityRecords(sim.progress)).not.toHaveProperty('highlineBest');
    let best = Infinity;
    for (const [speed, earned, medal] of [[9, 495, 'bronze'], [11, 770, 'silver'], [14, 1100, 'gold'], [11, 1100, 'gold']] as const) {
      placeInCar(sim, sim.spawnVehicle('scooter', x, z, heading));
      pressT(sim);
      best = Math.min(best, descend(sim, speed));
      sim = reload(sim);
      expect(sim.progress.money).toBe(money + earned);
      expect(activityRecords(sim.progress)).toMatchObject({ highlineBest: best, tramBest: 75_000 });
      expect(completionRows(sim, sim.players[0]!)).toEqual(before);
      const stat = statRows().find(r => r.id === 'highlineBest')!.value({ sim, player: sim.players[0]! });
      expect(stat).toContain('(' + medal + ')');
      expect(flag(sim)?.detail).toContain(stat);
    }
  });

  it('declines cars, allows cancellation during countdown and gives no credit for skipping ahead', () => {
    const car = fresh();
    placeInCar(car, car.spawnVehicle('sedan', x, z, heading));
    expect(car.activities.jobPrompt()).toContain('motorbike');
    pressT(car);
    expect(car.activities.busy).toBe(false);
    const sim = fresh(), money = sim.progress.money;
    const bike = sim.spawnVehicle('sportbike', x, z, heading);
    placeInCar(sim, bike);
    pressT(sim);
    step(sim, 0.5);
    expect(sim.controlLock).toBeGreaterThan(0);
    pressT(sim);
    expect(sim.controlLock).toBe(0);
    expect(bike.controls.handbrake).toBe(false);
    pressT(sim);
    step(sim, 3.1);
    expect(sim.activities.job).toMatchObject({ stage: 'racing' });
    teleport(sim, DOWNHILL_GATES[0]!.x, DOWNHILL_GATES[0]!.z);
    step(sim, 1 / 60);
    expect(sim.activities.busy).toBe(false);
    expect(sim.progress.money).toBe(money);
    expect(activityRecords(sim.progress).highlineBest).toBeUndefined();
  });
});
