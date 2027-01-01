import { describe, expect, it, vi } from 'vitest';
import type { V2 } from '../../src/core/math';
import { DEFAULT_SETTINGS, type Settings } from '../../src/settings';
import { AIR_FARE, boardingPoint } from '../../src/sim/activities/westwind';
import { gpsRoute, MAP_CATEGORIES, MapImage, waypointReach } from '../../src/ui/mapRender';
import { Menus, type MenuHost } from '../../src/ui/menus';
import { CEDAR_LANDING } from '../../src/world/country/harbour';
import { SUMMIT } from '../../src/world/country/kestrel';
import { FLIGHT_TIME, GANGWAY, WESTWIND, flightAt } from '../../src/world/westwind';
import { FakeElement, installPage, ui } from './fake_dom';
import { input, makeSim, step, teleport } from './helpers';

function atGate(from: number, multiplayer = false) {
  const sim = makeSim({ police: false, multiplayer });
  const { x, z } = boardingPoint(from);
  teleport(sim, x, z);
  step(sim, 0.1);
  return sim;
}

function press(sim: ReturnType<typeof atGate>, key: 'interact' | 'enterExit') {
  step(sim, 1 / 60, input({ [key]: true }));
}

describe('Westwind boarding and travel', () => {
  it('pins the selected pier icon with the stick or mouse, respecting mist, layers and controls', () => {
    const sim = makeSim({ police: false, ambient: true });
    installPage();
    try {
      let settings = DEFAULT_SETTINGS;
      let pin: V2 | null = null;
      const host = {
        settings: () => settings, applySettings: (s: Settings) => { settings = s; },
        sim: () => sim, click: () => {}, waypoint: () => pin, setWaypoint: (p: V2 | null) => { pin = p; },
      } as unknown as MenuHost;
      const menus = new Menus(new FakeElement('div') as unknown as HTMLElement, host, new MapImage(sim.world));
      const frame = (keys = {}) => menus.input(ui(keys), 1 / 60, 'pad');
      const aim = (startX: number, frames: number) => {
        teleport(sim, startX, WESTWIND[1].z + 19);
        step(sim, 0.6); // stream the moored speedboat on approach
        menus.showMap();
        for (let i = 0; i < 17; i++) frame();
        for (let i = 0; i < frames; i++) frame({ panX: -1 });
        for (let i = 0; i < 2; i++) frame({ panY: -1 });
        frame();
        return menus.top!.el as unknown as FakeElement;
      };
      const raw = () => {
        const p = host.waypoint()!;
        expect(sim.world.waterDepth(p.x, p.z)).toBeGreaterThan(5);
        host.setWaypoint(null);
      };
      // First aim through mist, then repeat from the foot of the pier where the terminal is visible.
      aim(WESTWIND[1].x + 219, 36);
      frame({ confirm: true });
      raw();
      frame({ back: true });
      const screen = aim(WESTWIND[1].x + 109, 18);
      const canvas = screen.children[0]!;
      const click = (x: number, y: number) => {
        for (const type of ['pointerdown', 'pointerup']) canvas.dispatchEvent(Object.assign(new Event(type), { button: 0, pointerId: 1, clientX: x, clientY: y }));
      };
      const control = (cls: string) => screen.all().find(e => e.classList.contains(cls))!;
      expect(control('map-tip').textContent).toContain('Westwind Air');
      const { x, z } = boardingPoint(1);
      frame({ confirm: true });
      expect(host.waypoint()).toEqual({ x, z });
      click(640, 360);
      expect(host.waypoint()).toBeNull();
      click(640, 360);
      expect(host.waypoint()).toEqual({ x, z });
      // The nearby anchor and plane overlap at the next zoom. Either can replace the other.
      frame({ zoomOut: true });
      frame({ zoomOut: true });
      frame();
      click(638, 374);
      expect(host.waypoint()).toEqual(CEDAR_LANDING);
      frame({ confirm: true });
      expect(host.waypoint()).toEqual({ x, z });
      host.setWaypoint(null);
      const legend = control('map-legend');
      const bounds = legend.getBoundingClientRect;
      legend.getBoundingClientRect = () => ({ left: 642, top: 362, right: 675, bottom: 390, width: 33, height: 28 });
      click(644, 365);
      expect(host.waypoint()).toBeNull();
      click(640, 360); // exposed edge of an icon underneath the panel
      raw();
      legend.getBoundingClientRect = bounds;
      frame({ digit: MAP_CATEGORIES.findIndex(c => c.id === 'places') + 1 });
      frame({ confirm: true });
      raw();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('leads pedestrians the length of both decks in either direction, including transfers to the boat and Kestrel', () => {
    const sim = makeSim({ police: false, ambient: false });
    const start = { ...sim.playerPos() }, azur = boardingPoint(0), cedar = boardingPoint(1);
    const dry = (a: V2, b: V2) => {
      teleport(sim, a.x, a.z);
      const path = gpsRoute(sim, b.x, b.z, 0, true);
      expect(path[0]).toEqual({ x: a.x, z: a.z });
      expect(path.at(-1)).toEqual({ x: b.x, z: b.z });
      for (let i = 1; i < path.length; i++) {
        const u = path[i - 1]!, v = path[i]!;
        const n = Math.ceil(Math.hypot(u.x - v.x, u.z - v.z));
        for (let j = 0; j < n; j++) {
          const x = u.x + (v.x - u.x) * j / n, z = u.z + (v.z - u.z) * j / n;
          if (sim.world.waterDepth(x, z) > 0 || !sim.world.isFree(x, z, 0.32, false, true)) throw Error(`Blocked at ${x}, ${z}`);
        }
      }
    };
    for (const [a, b] of [[start, azur], [start, cedar], [azur, cedar], [cedar, CEDAR_LANDING], [cedar, SUMMIT]] as const) {
      dry(a, b);
      dry(b, a);
    }
    // The anchor and plane are close together. Reaching one does not clear the other's pin.
    expect(waypointReach(cedar.x, cedar.z)).toBeLessThan(Math.abs(cedar.z - CEDAR_LANDING.z));
    expect(waypointReach(CEDAR_LANDING.x, CEDAR_LANDING.z)).toBeLessThan(Math.abs(cedar.z - CEDAR_LANDING.z));
  });

  it.each([0, 1])('keeps the pier and its gangway walkable to the plane at %i', from => {
    const sim = atGate(from);
    const p = WESTWIND[from]!;
    const { x, z } = boardingPoint(from);
    expect(sim.interactions.prompt()).toContain(WESTWIND[1 - from]!.name);
    expect(sim.interactions.prompt()).toContain('$' + AIR_FARE);
    for (let at = z; at >= p.z + GANGWAY.end; at -= 0.25) {
      expect(sim.world.groundHeight(x, at)).toBe(p.deck);
      teleport(sim, x, at);
      expect(sim.interactions.current()?.kind).toBe('westwind');
    }
    press(sim, 'interact');
    expect(sim.activities.job?.kind).toBe('westwind');
  });

  it('does not sell a ticket with a wanted level, without funds or online', () => {
    const sim = atGate(0);
    const price = sim.progress.money;
    sim.wanted.setLevel(1);
    press(sim, 'interact');
    expect(sim.interactions.prompt()).toMatch(/cops/);
    expect(sim.progress.money).toBe(price);
    expect(sim.activities.job).toBeNull();
    const broke = atGate(1);
    broke.progress.money = AIR_FARE - 1;
    press(broke, 'interact');
    expect(broke.interactions.prompt()).toContain('$' + AIR_FARE);
    expect(broke.activities.job).toBeNull();
    expect(broke.progress.money).toBe(AIR_FARE - 1);
    const multi = atGate(1, true);
    expect(multi.interactions.markers.some(m => m.kind === 'westwind')).toBe(false);
    press(multi, 'interact');
    expect(multi.activities.job).toBeNull();
  });

  it.each([0, 1])('F in the air goes straight to the other pier and only charges once from %i', from => {
    const sim = atGate(from);
    const { money } = sim.progress;
    press(sim, 'interact');
    expect(sim.activities.status()).toContain('WESTWIND');
    expect(sim.player.state).toBe('inFlight');
    press(sim, 'interact');
    step(sim, 2, input({ fire: true, moveZ: 1, job: true }));
    expect(sim.player.state).toBe('inFlight');
    const job = sim.activities.job;
    if (job?.kind !== 'westwind') throw Error('Lost the passenger');
    job.elapsed = 72;
    step(sim, 1 / 60);
    expect(sim.player.pos.x).toBeCloseTo(flightAt(from, job.elapsed).x);
    expect(sim.player.pos.y).toBeGreaterThan(100);
    press(sim, 'enterExit');
    step(sim, 0.1);
    const to = boardingPoint(1 - from);
    expect(sim.player.pos).toMatchObject({ x: to.x, y: to.y, z: to.z + 2.65 });
    expect(sim.controlLock).toBe(0);
    expect(sim.player.onGround).toBe(true);
    expect(sim.player.state).toBe('normal');
    expect(sim.activities.job).toBeNull();
    expect(sim.interactions.current()).toBeNull();
    expect(sim.progress.money).toBe(money - AIR_FARE);
  });

  it('sets him down on the pier after a blast beside the plane, and does not throw him up off it', () => {
    const sim = atGate(0);
    press(sim, 'interact');
    step(sim, 1);
    const { x, y, z } = sim.player.pos;
    sim.combat.explosion(x + 3, y, z, 7, 40, null, null);
    step(sim, 1);
    expect(sim.player.state).toBe('inFlight');
    press(sim, 'enterExit');
    const pier = boardingPoint(1).y;
    for (let i = 0; i < 60; i++) {
      step(sim, 1 / 60);
      expect(sim.player.pos.y).toBeCloseTo(pier, 2);
    }
  });

  it('follows the full route without damage or counting it as distance on foot', () => {
    const sim = atGate(0);
    const { distanceOnFoot, distanceDriven } = sim.progress.stats;
    const { health } = sim.player;
    press(sim, 'interact');
    step(sim, FLIGHT_TIME - 0.1, input(), 1 / 30);
    expect(sim.player.state).toBe('inFlight');
    step(sim, 0.25);
    expect(sim.activities.job).toBeNull();
    expect(sim.player.health).toBe(health);
    expect(sim.player.state).toBe('normal');
    expect(sim.player.pos.x).toBe(boardingPoint(1).x);
    expect(sim.progress.stats.distanceOnFoot).toBeCloseTo(distanceOnFoot);
    expect(sim.progress.stats.distanceDriven).toBeCloseTo(distanceDriven);
    step(sim, 0.4, input({ moveZ: 1, cameraYaw: Math.PI / 2 }));
    expect(sim.progress.stats.distanceOnFoot).toBeGreaterThan(distanceOnFoot);
  });
});
