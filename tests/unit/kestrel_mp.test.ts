import { expect, it, vi } from 'vitest';
import type { V2 } from '../../src/core/math';
import type { NetClient } from '../../src/net/client';
import { DEFAULT_SETTINGS, type Settings } from '../../src/settings';
import { places } from '../../src/sim/activities/places';
import { depotVehicles } from '../../src/sim/activities/serviceVehicles';
import type { PlayerInput } from '../../src/sim/input';
import { playerOf } from '../../src/sim/viewState';
import { collectBlips, gpsRoute, MAP_CATEGORIES, MapImage, packageClues } from '../../src/ui/mapRender';
import { Menus, type MenuHost } from '../../src/ui/menus';
import { bridgeHeight, SUMMIT } from '../../src/world/country/kestrel';
import { CURB_H } from '../../src/world/constants';
import { FakeElement, installPage, ui } from './fake_dom';
import { behind } from './mp_helpers';
import { makeClient, run, testManager, VirtualClock } from './net_client_helpers';

it('streams the two Kestrel bikes into a real room without offering the single-player tram or race', () => {
  const clock = new VirtualClock();
  const mgr = testManager({ dev: true, sim: { weather: 'clear', startHour: 12 } });
  const base = makeClient(mgr, clock, { name: 'Base' });
  const top = makeClient(mgr, clock, { name: 'Top' });
  const clients = [base, top];
  run(mgr, clock, clients, 1.5);
  const sim = mgr.room('r')!.sim;
  const depots = places(sim.world).depots;
  const lower = depots.findIndex(d => d.name === 'Beat the Tram');
  const upper = depots.findIndex(d => d.name === 'Kestrel Lodge');
  const me = (c: NetClient) => playerOf(c.mirror, c.mirror.playerId);
  const go = (c: NetClient, p: V2) => c.command('debug', JSON.stringify({ teleport: [p.x, p.z] }));
  function play(seconds: number, keys: (c: NetClient, frame: number) => Partial<PlayerInput> = () => ({})) {
    const start = clock.t;
    run(mgr, clock, clients, seconds, {
      input: (c, _, t) => behind(me(c).character, keys(c, Math.floor((t - start) * 0.06))),
    });
  }

  // Simultaneous arrivals from opposite sides of the hill. Keep the normal room settings.
  expect(sim.serviceVehicles).toBe(false);
  expect(top.mirror.slot).toBe(1);
  const arrive = () => {
    go(base, { x: -3480, z: -535 });
    go(top, SUMMIT);
    play(1.3);
  };
  arrive();
  const a = depotVehicles(sim)[lower]!, b = depotVehicles(sim)[upper]!;
  expect(depotVehicles(sim).filter(Boolean)).toHaveLength(2);
  for (const [client, bike, y] of [[base, a, 10], [top, b, 132]] as const) {
    const m = client.mirror;
    expect(m.vehicle(bike.id)?.kind).toBe('sportbike');
    expect(m.vehicle(bike.id)?.pos.y).toBeCloseTo(y, 2);
    const blips = collectBlips(m, sim.time, m.playerId, { map: true });
    const hidden = ['tramRun', 'seawall', 'highline', 'scramble', 'regatta', 'hillClimb', 'carExport'].map(id => 'activity:' + id);
    hidden.push('skyTram', 'lodge');
    expect(blips.some(p => hidden.includes(p.kind))).toBe(false);
    expect(blips.some(p => p.kind === 'activity:courier')).toBe(true);
    expect(m.interactions.markers.some(p => p.kind === 'streetRun')).toBe(true);
    expect(m.interactions.markers.some(p => ['skyTram', 'lookout', 'lodge'].includes(p.kind))).toBe(false);
  }
  expect(gpsRoute(base.mirror, SUMMIT.x, SUMMIT.z, base.mirror.playerId, true)).toContainEqual({ x: -3480, z: -628 });

  go(base, { x: a.pos.x + 1.2, z: a.pos.z });
  go(top, { x: b.pos.x, z: b.pos.z + 1.2 });
  play(1.2);
  for (const c of clients) expect(c.mirror.interactions.prompt(me(c))).toContain('Press F');
  play(1.4, (_, frame) => ({ enterExit: !frame }));
  expect(me(base).character.vehicle?.id).toBe(a.id);
  expect(me(top).character.vehicle?.id).toBe(b.id);
  play(0.5, (c, frame) => ({ job: c === base && !frame }));
  expect(base.mirror.activities.busy).toBe(false);

  // Slot one rides well beyond the 30 m take-away radius. The depot still tracks the rider.
  play(3.1, c => ({ throttle: c === top ? 1 : 0 }));
  expect(depots[upper]!.x - b.pos.x).toBeGreaterThan(40);
  expect(depotVehicles(sim)[upper]?.id).toBe(b.id);
  const p = me(top).pos();
  expect(p.y).toBeCloseTo(sim.world.groundHeight(p.x, p.z), 2);

  // The bridge rail stops the runner above the water on both the server and the predicted client.
  go(base, { x: -3480, z: -490 });
  play(1);
  play(2, c => ({ moveZ: c === base ? 1 : 0, sprint: true, cameraYaw: Math.PI / 2 }));
  for (const at of [me(base).pos(), sim.players[base.mirror.slot]!.pos()]) {
    expect(at.x).toBeGreaterThan(-3475.7);
    expect(at.x).toBeLessThan(-3474.5);
    expect(at.y).toBeCloseTo(bridgeHeight(at.z) + CURB_H, 2);
  }

  go(base, { x: 0, z: 0 });
  go(top, { x: -350, z: 250 });
  play(2.5);
  expect(a.removed && b.removed).toBe(true);
  arrive();
  for (const [i, old] of [[lower, a], [upper, b]] as const) {
    const next = depotVehicles(sim)[i]!;
    expect(next.kind).toBe('sportbike');
    expect(next.id).not.toBe(old.id);
  }
  mgr.closeAll();
});

it('keeps shared package clues local as another player collects one and the map moves to Kestrel', () => {
  const clock = new VirtualClock();
  const mgr = testManager({ dev: true });
  const a = makeClient(mgr, clock, { name: 'Local' });
  const b = makeClient(mgr, clock, { name: 'Friend' });
  const play = () => run(mgr, clock, [a, b], 1);
  play();
  const sim = mgr.room('r')!.sim;
  const p = sim.pickups.find(p => p.kind === 'package')!.pos;
  const go = (c: NetClient, x: number, z: number) => c.command('debug', JSON.stringify({ teleport: [x, z] }));
  go(a, p.x + 3, p.z);
  go(b, p.x + 5, p.z);
  play();
  const m = a.mirror;
  const clues = () => [...packageClues(m, m.playerId).values()].reduce((a, b) => a + b, 0);
  const rings = () => collectBlips(m, sim.time, m.playerId, { map: true }).filter(b => b.kind === 'packageFound');
  const count = clues();
  expect(count).toBeGreaterThan(0);
  expect(rings()).toEqual([]);
  const { storage } = installPage();
  try {
    let settings = DEFAULT_SETTINGS;
    const host = {
      settings: () => settings, applySettings: (s: Settings) => { settings = s; },
      sim: () => m, localPlayerId: () => m.playerId, waypoint: () => null, click: () => {},
    } as unknown as MenuHost;
    const menus = new Menus(new FakeElement('div') as unknown as HTMLElement, host, new MapImage(m.world));
    menus.showMap();
    const screen = menus.top!.el as unknown as FakeElement;
    const panel = screen.all().find(e => e.classList.contains('check-body'))!;
    const frame = (keys = {}) => menus.input(ui(keys), 1 / 60, 'pad');
    for (let i = 0; i < 15; i++) frame();
    for (const c of MAP_CATEGORIES) {
      frame({ padY: true });
      if (c.id === 'collectibles') break;
    }
    frame();
    const before = panel.textContent;
    expect(before).toContain('NEARBY PACKAGES');
    go(b, p.x, p.z);
    play();
    frame();
    expect(panel.textContent).not.toBe(before);
    expect(clues()).toBe(count - 1);
    expect(rings()).toHaveLength(1);
    expect(rings()[0]!.x).toBeCloseTo(p.x, 1);
    go(a, SUMMIT.x, SUMMIT.z);
    play();
    frame();
    expect(panel.textContent).toContain('No unclaimed packages nearby');
    expect(panel.textContent).not.toContain('All packages found');
    expect(rings()).toHaveLength(0);
    // The uphill trip belongs to the room and cannot uncover the single-player map.
    expect(storage.keys.some(k => k.startsWith('gta7.chart.'))).toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
});
