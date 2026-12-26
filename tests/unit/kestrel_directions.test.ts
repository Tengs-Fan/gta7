import { describe, expect, it, vi } from 'vitest';
import type { V2 } from '../../src/core/math';
import { TRAM_START } from '../../src/sim/activities/tramRun';
import { Sim } from '../../src/sim/sim';
import { exploration } from '../../src/ui/exploration';
import { Hud, routeMetres, trimRoute } from '../../src/ui/hud';
import { gpsRoute, MAP_SCALE, MapImage, ROUTE_NEAR, waypointReach } from '../../src/ui/mapRender';
import { MARKET, MARKET_BAY } from '../../src/world/country/harbour';
import {
  BRIDGE_BOX, KESTREL_LENGTH, kestrelPoint, kestrelProjection, kestrelTrailEdge, SUMMIT, TURNOUTS,
} from '../../src/world/country/kestrel';
import { FIREPLACE, PLATFORMS } from '../../src/world/country/kestrelVenues';
import { PAVILION, seawallPoint, SUMMIT_TRAILS, trailEdge } from '../../src/world/country/raven';
import { rectCX } from '../../src/world/layout';
import { lineLength, pointAt } from '../../src/world/outline';
import { FakeElement, installPage } from './fake_dom';
import { input, makeSim, placeInCar, step, teleport, world } from './helpers';

const w = world();
const fresh = () => new Sim({ world: w, ambient: false, police: false });
const x = rectCX(BRIDGE_BOX);
const gap = (a: V2, b: V2) => Math.hypot(a.x - b.x, a.z - b.z);
const length = (route: V2[]) => route.slice(1).reduce((s, p, i) => s + gap(route[i]!, p), 0);
const xy = (p: V2) => ({ x: p.x, z: p.z });

function route(a: V2, b: V2, sim = fresh()): V2[] {
  teleport(sim, a.x, a.z);
  const path = gpsRoute(sim, b.x, b.z, 0, true);
  expect(path[0]).toEqual(xy(a));
  expect(path.at(-1)).toEqual(xy(b));
  return path;
}

// Check every metre between knots too. A chord across the cove or the inside
// of a switchback can have both ends on sound pavement.
function clear(path: V2[]): boolean {
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!, b = path[i]!, n = Math.ceil(gap(a, b));
    for (let j = 0; j <= n; j++) {
      const u = a.x + (b.x - a.x) * j / n, v = a.z + (b.z - a.z) * j / n;
      if (w.groundHeight(u, v) < 0 || w.slideAt(u, v) || !w.isFree(u, v, 0.43)) return false;
      if (v < -65 && v > BRIDGE_BOX.maxZ && trailEdge(u, v) > 0.2) return false;
    }
  }
  return true;
}

describe('Last stretch on foot', () => {
  const layby = { x: -1360, z: 75 }, van = { x: -1484, z: 78.2 };
  const counter = { x: -3554.15, z: 92 };

  function walk(sim: Sim, path: V2[]): void {
    const p = sim.player.pos;
    for (const node of path.slice(1)) {
      for (let i = 0; i < 220 && gap(p, node) > 0.45; i++) {
        step(sim, 0.05, input({ moveZ: 1, sprint: gap(p, node) > 1.8, cameraYaw: Math.atan2(node.x - p.x, node.z - p.z) }));
      }
      expect(gap(p, node)).toBeLessThan(0.45);
      expect(sim.player.state).toBe('normal');
    }
  }

  it('takes the open shoulder at Coyote Pass on foot while keeping driving and marked junctions on the road', () => {
    const sim = fresh(), via = { x: -1330, z: 84 };
    expect(route(layby, van, sim)).toEqual([layby, van]);
    expect(gpsRoute(sim, van.x, van.z, 0, true, via)).toContainEqual(via);
    placeInCar(sim, sim.spawnVehicle('van', layby.x, layby.z, -Math.PI / 2));
    expect(route(layby, van, sim)).toContainEqual({ x: van.x, z: 82 });
  });

  it('walks around a short obstacle on the north bank without a detour to the junction in the east', () => {
    const sim = makeSim({ police: false }), bank = { x: -1452, z: 38.5 };
    sim.world.grid.addBox(bank.x - 1.2, 39.35, bank.x + 1.2, 40.65, 0, 30, 'wall');
    const near = { x: bank.x - 9, z: bank.z + 13 };
    expect(gap(bank, near)).toBeLessThan(ROUTE_NEAR);
    expect(route(bank, near, sim)).toHaveLength(3);
    const path = route(bank, van, sim);
    expect(path).toHaveLength(3);
    expect(path[1]!.x).toBeLessThan(bank.x - 1.5);
    expect(length(path)).toBeLessThan(gap(bank, van) + 3);
    walk(sim, path);
  });

  it('walks straight up the market aisle, rounding the van if its driver steps out on the far side', () => {
    const sim = fresh(), bay = { x: -3555.5, z: 113 };
    expect(route(bay, counter, sim)).toEqual([bay, counter]);
    const car = sim.spawnVehicle('van', bay.x, bay.z, -Math.PI / 2);
    placeInCar(sim, car);
    step(sim, 1 / 60, input({ enterExit: true }));
    step(sim, 1.4);
    expect(sim.player.vehicle).toBeNull();
    expect(sim.player.pos.z).toBeGreaterThan(car.pos.z + car.halfW);
    const path = gpsRoute(sim, counter.x, counter.z, 0, true);
    expect(path.at(-1)).toEqual(counter);
    expect(path).toHaveLength(3);
    expect(Math.abs(path[1]!.x - car.pos.x)).toBeGreaterThan(car.halfL);
    expect(length(path)).toBeLessThan(30);
    walk(sim, path);
  });

  it('keeps the bridge over Cartier Canal and the cross street around a Cedar block', () => {
    for (const [a, b] of [
      [{ x: -265, z: 92 }, { x: -155, z: 92 }],
      [{ x: -3408, z: 56 }, { x: -3308, z: 56 }],
    ] as const) {
      expect(clear([a, b])).toBe(false);
      const path = route(a, b);
      expect(path.length).toBeGreaterThan(2);
      expect(clear(path)).toBe(true);
    }
  });
});

describe('Kestrel free-roam GPS', () => {
  it('draws the shorter continuation across Maple Causeway and reverses the radar line when walking back', () => {
    installPage();
    try {
      const sim = fresh();
      teleport(sim, -684, -266);
      const map = new MapImage(w);
      const hud = new Hud(new FakeElement('div') as unknown as HTMLElement, map);
      hud.bind(sim);
      const view = hud as unknown as { radarCtx: CanvasRenderingContext2D; el: Record<string, FakeElement> };
      let path: V2[] = [], purple: V2[] = [];
      const point = (x: number, z: number) => path.push({ x: map.minX + x / MAP_SCALE, z: map.minZ + z / MAP_SCALE });
      const record = {
        beginPath: () => { path = []; }, moveTo: point, lineTo: point,
        stroke: () => { if (view.radarCtx.strokeStyle === '#c04fff') purple = path; },
      };
      view.radarCtx = new Proxy(view.radarCtx, { get: (ctx, key) => Reflect.get(record, key) ?? Reflect.get(ctx, key) });
      const frame = (dt: number, sign: number) => {
        purple = [];
        hud.update(dt, sim, Math.PI, false, null, sim.time);
        expect(purple[0]!.x).toBeCloseTo(sim.playerPos().x, 6);
        expect(purple.at(-1)).toEqual(hud.waypoint);
        for (let i = 1; i < purple.length; i++) expect((purple[i]!.x - purple[i - 1]!.x) * sign).toBeGreaterThanOrEqual(0);
        const metres = Math.round(length(purple));
        expect(view.el.navDistance!.textContent).toBe(`${metres} m`);
        return metres;
      };
      hud.waypoint = { x: -470, z: -268 };
      expect(frame(1 / 60, 1)).toBe(214);
      step(sim, 0.6, input({ cameraYaw: Math.PI / 2, moveZ: 1 }));
      const closer = frame(0.6, 1);
      expect(closer).toBeLessThan(214);
      step(sim, 1, input({ cameraYaw: -Math.PI / 2, moveZ: 1 }));
      expect(frame(1, 1)).toBeGreaterThan(closer);
      hud.waypoint = { x: -840, z: -268 };
      expect(frame(1 / 60, -1)).toBeLessThan(158);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('replans west across Maple without retracing the canal crossing or clipping a turn', () => {
    const sim = makeSim({ police: false });
    const shop = sim.world.layout.pois.find(p => p.kind === 'gunshop' && p.x < -800)!;
    let last = Infinity;
    for (const x of [-194, -199, -204, -209, -214, -219, -224, -229]) {
      const path = route({ x, z: -284.5 }, shop, sim);
      expect(path[1]!.x).toBeLessThan(x);
      expect(length(path)).toBeLessThan(last - 4);
      last = length(path);
    }
    const corner = route({ x: -191, z: -292 }, shop, sim)[1]!;
    expect(corner.x).toBeCloseTo(-191, 0);
    expect(corner.z).toBeCloseTo(-285, 0);
    // Offset from the line by a pace, with a wall between here and the next bend.
    const here = { x: -219, z: -283 };
    expect(route(here, shop, sim)[1]!.x).toBeLessThan(here.x);
    sim.world.grid.addBox(-222.15, -283.45, -221.85, -283.15, -5, 10, 'wall');
    expect(route(here, shop, sim)[1]).toEqual(corner);
  });

  it('stops at a pin partway across Coyote Pass instead of turning back from the far end', () => {
    const pass = { x: -1626, z: 86 }, junction = { x: -1330, z: 84 }, lookout = { x: -1490, z: 82 };
    expect(length(route(pass, junction))).toBeLessThan(298);
    expect(length(route(pass, lookout))).toBeLessThan(138);
    expect(length(route(lookout, pass))).toBeLessThan(138);
  });

  it('connects Cedar Market to the summit via Cedar Street, the shorter eastern arc, bridge and trail in both directions', () => {
    const path = route(MARKET_BAY, SUMMIT);
    const back = route(SUMMIT, MARKET_BAY);
    expect(path).toHaveLength(back.length);
    expect(path.every((p, i) => gap(p, back[back.length - 1 - i]!) < 1e-6)).toBe(true);
    expect(path).toContainEqual({ x: -3508, z: 16 });
    expect(path).toContainEqual({ x, z: BRIDGE_BOX.maxZ });
    expect(path).toContainEqual({ x, z: BRIDGE_BOX.minZ });
    expect(path.some(p => p.x > -3368 && p.z > -300 && p.z < -150)).toBe(true);
    expect(length(path)).toBeGreaterThan(2600);
    expect(length(path)).toBeLessThan(2630);
    expect(clear(path)).toBe(true);
    for (const p of path) if (p.z < BRIDGE_BOX.minZ) {
      expect(Math.min(kestrelProjection(p.x, p.z).d, kestrelTrailEdge(p.x, p.z))).toBeLessThan(0.1);
    }
  });

  it('stays on the current side of the Seawall when approaching from either shore and leaves a boat alone', () => {
    for (const t of [0.25, 0.75]) {
      const a = seawallPoint(t);
      const path = route(a, TRAM_START);
      expect(path[1]!.z).toBeLessThan(a.z);
      expect(path.every(p => p.z <= a.z)).toBe(true);
      expect(clear(path)).toBe(true);
    }
    const start = { x, z: -470 };
    const onDeck = route(start, TRAM_START);
    expect(onDeck[1]).toEqual({ x, z: BRIDGE_BOX.minZ });
    const sim = fresh();
    placeInCar(sim, sim.spawnVehicle('speedboat', start.x, start.z, 0));
    expect(route(start, TRAM_START, sim)).toEqual([start, xy(TRAM_START)]);
  });

  it('trims the radar through the next hairpin without returning to the bridge or skipping a traverse', () => {
    for (const dir of [-1, 1]) {
      const a = kestrelPoint(740 - dir * 40), b = kestrelPoint(740 + dir * 200);
      const path = route(a, b);
      const next = kestrelPoint(740 - dir * 10);
      const shown = trimRoute(path, next.x, next.z);
      expect(shown[0]).toEqual(xy(next));
      expect(shown.at(-1)).toEqual(xy(b));
      expect(length(shown)).toBeCloseTo(210, 0);
      expect(length(route(next, b))).toBeCloseTo(length(shown), 1);
      expect(clear(shown)).toBe(true);
    }
  });

  it('walks through Raven Pavilion between trails and takes the beach exit towards the bridge', () => {
    const [a, b] = SUMMIT_TRAILS.map(line => pointAt(line, lineLength(line) - 29));
    for (const [from, to] of [[a!, b!], [b!, a!]] as const) {
      const sim = fresh();
      const path = route(from, to, sim);
      expect(length(path)).toBeCloseTo(58, 2);
      expect(path.some(p => gap(p, PAVILION) < 0.01)).toBe(true);
      expect(clear(path)).toBe(true);
      const p = sim.player.pos;
      for (const node of path.slice(1)) {
        for (let i = 0; i < 120 && gap(p, node) > 0.6; i++) {
          step(sim, 0.05, input({ moveZ: 1, sprint: true, cameraYaw: Math.atan2(node.x - p.x, node.z - p.z) }));
        }
        expect(gap(p, node)).toBeLessThan(0.6);
        expect(trailEdge(p.x, p.z)).toBeLessThan(0);
      }
    }
    const north = route(PAVILION, TRAM_START);
    expect(north.some(p => p.x < -3668)).toBe(true);
    expect(clear(north)).toBe(true);
  });

  it('continues south then west to the market on each replan after leaving Raven Head', () => {
    for (const driving of [false, true]) {
      const sim = fresh();
      const car = driving ? sim.spawnVehicle('sports', -3508, 0, 0) : null;
      if (car) placeInCar(sim, car);
      let last = Infinity;
      for (let s = 0; s <= 170; s += 5) {
        const p = { x: -3508 - Math.max(0, s - 116), z: Math.min(s, 116) };
        if (car && s >= 116) car.heading = -Math.PI / 2;
        const path = route(p, MARKET_BAY, sim);
        expect(length(path)).toBeLessThan(last);
        expect(clear(path)).toBe(true);
        last = length(path);
      }
      const near = { x: -3557, z: 116 };
      expect(length(route(near, MARKET_BAY, sim))).toBeCloseTo(gap(near, MARKET_BAY));
      expect(length(route(near, MARKET, sim))).toBeLessThan(30);
    }
  });

  it('follows the parking spurs, station entrances and the open side of the lodge', () => {
    for (const point of [...TURNOUTS, ...PLATFORMS.map(p => p.board), FIREPLACE]) {
      const path = route(TRAM_START, point);
      expect(clear(path)).toBe(true);
      expect(length(route(point, TRAM_START))).toBeCloseTo(length(path), 3);
      expect(waypointReach(point.x, point.z)).toBe(6);
    }
    const behind = kestrelPoint(KESTREL_LENGTH - 14);
    expect(gap(behind, FIREPLACE)).toBeLessThan(ROUTE_NEAR);
    const toFire = route(behind, FIREPLACE);
    expect(clear(toFire)).toBe(true);
    expect(toFire.some(p => p.z > -867)).toBe(true);
    expect(waypointReach(MARKET_BAY.x, MARKET_BAY.z)).toBe(ROUTE_NEAR);
  });

  it('counts the remaining switchbacks and lodge entrance walk on the same scale as the paper map', () => {
    const full = route(MARKET_BAY, SUMMIT);
    expect(Math.round(routeMetres(full))).toBe(2614);
    const steps = route({ x, z: -510 }, SUMMIT);
    const forward = trimRoute(steps, x, -540);
    expect(routeMetres(forward)).toBeCloseTo(routeMetres(steps) - 30, 3);
    const rear = kestrelPoint(KESTREL_LENGTH - 14);
    expect(Math.round(gap(rear, FIREPLACE))).toBe(16);
    expect(Math.round(routeMetres(route(rear, FIREPLACE)))).toBe(90);
  });

  it('records the places visited, leaving the planned route under mist until then', () => {
    const sim = fresh();
    const chart = exploration(sim, sim.players[0]!);
    chart.visit(MARKET_BAY);
    const path = route(MARKET_BAY, SUMMIT, sim);
    expect(chart.size).toBe(1);
    expect(chart.known(TRAM_START)).toBe(false);
    for (const p of path) {
      chart.visit(p);
      if (p.z === BRIDGE_BOX.minZ) {
        expect(chart.known(TRAM_START)).toBe(true);
        expect(chart.known(SUMMIT)).toBe(false);
      }
    }
    expect(chart.known(SUMMIT)).toBe(true);
  });
});
