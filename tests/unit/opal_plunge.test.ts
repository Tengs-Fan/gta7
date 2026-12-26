import { describe, expect, it, vi } from 'vitest';
import { MarkerView } from '../../src/render/markers';
import { PLUNGE_GATES, PLUNGE_NAME, PLUNGE_PRIZE } from '../../src/sim/activities/opalPlunge';
import { activityRecords } from '../../src/sim/activities/records';
import { CLIFF_DIVE, SWIM_FLOAT } from '../../src/sim/characterPhysics';
import { completionRows, statRows } from '../../src/sim/completion';
import { applySave, parseSave, serialize } from '../../src/sim/progress';
import { applyExt, serializeExt } from '../../src/sim/saveExt';
import { Sim } from '../../src/sim/sim';
import { formatKeys, padGlyph } from '../../src/ui/glyphs';
import { Hud } from '../../src/ui/hud';
import { collectBlips, drawRegattaCourse, gpsRoute, MapImage } from '../../src/ui/mapRender';
import { PhoneLog } from '../../src/ui/widgets/phone';
import { WATER_Y } from '../../src/world/constants';
import { PLUNGE_START, PLUNGE_TIMES } from '../../src/world/country/opalTrail';
import { FakeElement, installPage } from './fake_dom';
import { input, placeInCar, step, teleport, world } from './helpers';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});

const { x, z, heading } = PLUNGE_START;
const clock = (multiplayer = false) => {
  const sim = new Sim({ world: world(), police: false, ambient: false, multiplayer });
  teleport(sim, x, z);
  return sim;
};
const pressT = (sim: Sim) => sim.update(1 / 60, input({ job: true }));
const stat = () => statRows().find(r => r.id === 'plungeBest')!;
const pins = (sim: Sim) => collectBlips(sim, 0, 0, { map: true });

function start(sim: Sim) {
  pressT(sim);
  const j = sim.activities.job;
  if (j?.kind !== 'opalPlunge' || j.stage !== 'countdown') throw new Error('Missing trail countdown');
  expect(sim.activities.objectives()).toEqual([]);
  step(sim, 3.1);
  expect(sim.controlLock).toBe(0);
  expect(j.stage).toBe('racing');
  return j;
}

// Aim directly at the visible gate, without consulting the surveyed route.
// This catches a cue that cuts across a slide, a post or a hairpin.
function run(sim: Sim, pace: 'sprint' | 'mixed' | 'jog', hz: number): number {
  const beats: number[] = [], gates: number[] = [];
  sim.events.on('streetRunCountdown', e => beats.push(e.count));
  sim.events.on('streetRunCheckpoint', e => gates.push(e.index));
  const j = start(sim);
  const c = sim.player;
  const p = c.pos;
  let air = 0, swimming = 0, crossed = 0, jumped = false, gate = -1;
  for (let i = 0; i < hz * PLUNGE_TIMES.bronze && sim.activities.busy; i++) {
    const g = j.gates[j.gate]!;
    if (j.gate !== gate) {
      gate = j.gate;
      const target = sim.activities.objectives()[0]!;
      expect(target).toMatchObject({ x: g.x, z: g.z, label: g.label });
      const route = gpsRoute(sim, target.x, target.z);
      expect(route[0]).toMatchObject({ x: p.x, z: p.z });
      expect(route.at(-1)).toMatchObject({ x: g.x, z: g.z });
    }
    const jump: boolean = !jumped && g.leg === 'dive' && p.z > -56;
    jumped ||= jump;
    const sprint = pace === 'sprint' || (pace === 'mixed' && !swimming);
    sim.update(1 / hz, input({ cameraYaw: Math.atan2(g.x - p.x, g.z - p.z), moveZ: 1, sprint, jump }));
    if (g.leg === 'dive' && !c.onGround) air += 1 / hz;
    if (c.state === 'swimming') swimming += 1 / hz;
    if (p.x > -2540 && p.x < -2510 && p.y > 50 && p.z < -50) crossed += 1 / hz;
  }
  expect(c.health).toBe(100);
  expect(crossed).toBeGreaterThan(3);
  expect(air).toBeGreaterThan(2);
  expect(swimming).toBeGreaterThan(40);
  expect(swimming).toBeLessThan(48);
  expect(Math.hypot(p.x - x, p.z - z)).toBeLessThan(2.4);
  expect(beats).toEqual([3, 2, 1, 0]);
  expect(gates).toEqual(PLUNGE_GATES.map((_, i) => i + 1));
  expect(sim.activities.busy).toBe(false);
  return Math.round(j.elapsed * 1000);
}

describe('Opal Plunge', () => {
  it('takes the first stride on GO even when the start key was pressed in a long frame', () => {
    const sim = clock();
    sim.update(0.092, input({ job: true }));
    const j = sim.activities.job;
    if (j?.kind !== 'opalPlunge') throw new Error('Missing Opal Plunge');
    const stride = input({ moveZ: 1, sprint: true, cameraYaw: heading });
    for (let i = 0; i < 200 && j.stage === 'countdown'; i++) sim.update(1 / 60, stride);
    expect(j.stage).toBe('racing');
    expect(j.elapsed).toBe(0);
    expect(sim.controlLock).toBe(0);
    expect(sim.player.pos.z).toBeCloseTo(z, 3);
    sim.update(1 / 60, stride);
    expect(sim.player.pos.z).toBeLessThan(z);
    expect(j.elapsed).toBeCloseTo(1 / 60);
  });

  it('times a continuous sprint, running cliff jump, swim and climb with ordinary movement at 60 Hz', () => {
    const sim = clock(), phone = new PhoneLog();
    phone.bind(sim);
    const money = sim.progress.money;
    const ms = run(sim, 'sprint', 60);
    expect(ms).toBeGreaterThan(100_000);
    expect(ms).toBeLessThan(PLUNGE_TIMES.gold * 1000);
    expect(activityRecords(sim.progress).plungeBest).toBe(ms);
    expect(sim.progress.money - money).toBe(PLUNGE_PRIZE + CLIFF_DIVE.pay);
    expect(phone.entries[0]).toMatchObject({ text: 'Opal Plunge prize', amount: PLUNGE_PRIZE });
    expect(sim.activities.jobPrompt()).toContain(PLUNGE_NAME);
    phone.unbind();
  });

  it('persists one optional personal best and pays only medal upgrades across saves and retries', () => {
    let sim = clock(), best = Infinity, total = 0;
    const before = completionRows(sim, sim.players[0]!);
    activityRecords(sim.progress).tramBest = 75_000;
    expect(stat().visible!({ sim, player: sim.players[0]! })).toBe(false);
    expect(activityRecords(sim.progress)).not.toHaveProperty('plungeBest');
    for (const [pace, medal, earned] of [['jog', 'bronze', 675], ['mixed', 'silver', 1050], ['sprint', 'gold', 1500], ['jog', 'gold', 1500]] as const) {
      sim.events.on('activityMilestone', e => { if (e.kind === 'opalPlunge') total += e.reward; });
      best = Math.min(best, run(sim, pace, 30));
      expect(total).toBe(earned);
      const data = parseSave(JSON.parse(JSON.stringify(serialize(sim.progress, [], 0, 12, 1, serializeExt(sim)))))!;
      sim = clock();
      applySave(sim.progress, data);
      applyExt(sim, data.ext);
      teleport(sim, x, z);
      expect(activityRecords(sim.progress)).toMatchObject({ plungeBest: best, tramBest: 75_000 });
      expect(stat().value({ sim, player: sim.players[0]! })).toContain('(' + medal + ')');
      expect(stat().visible!({ sim, player: sim.players[0]! })).toBe(true);
      expect(completionRows(sim, sim.players[0]!)).toEqual(before);
    }
  });

  it('keeps the clock local and the empty trail unmarked, including in multiplayer and from a parked car', () => {
    const sim = clock(), mp = clock(true);
    expect(pins(sim).some(b => b.kind === 'activity:opalPlunge')).toBe(false);
    expect(mp.activities.jobPrompt()).toBeNull();
    pressT(mp);
    expect(mp.activities.busy).toBe(false);
    teleport(sim, x, z + 5);
    expect(sim.activities.jobPrompt()).toBeNull();
    teleport(sim, x - 2, z);
    expect(formatKeys(sim.activities.jobPrompt()!, 'pad')).toContain(padGlyph('down'));
    const car = sim.spawnVehicle('sedan', x, z, heading);
    expect(sim.activities.jobPrompt()).toContain('Move the vehicle');
    pressT(sim);
    expect(sim.activities.busy).toBe(false);
    placeInCar(sim, car);
    expect(sim.activities.jobPrompt()).not.toContain(PLUNGE_NAME);
  });

  it('frees the player on cancellation and refuses a pursuit, an interrupted dive and skipped gates', () => {
    const sim = clock();
    pressT(sim);
    step(sim, 0.5);
    expect(sim.controlLock).toBeGreaterThan(0);
    pressT(sim);
    expect(sim.activities.busy).toBe(false);
    expect(sim.controlLock).toBe(0);
    start(sim);
    pressT(sim);
    expect(sim.activities.busy).toBe(false);
    start(sim);
    sim.wanted.setLevel(1);
    step(sim, 0.1);
    expect(sim.activities.busy).toBe(false);
    pressT(sim);
    expect(sim.activities.busy).toBe(false);
    sim.wanted.clear();
    const late = start(sim);
    late.elapsed = PLUNGE_TIMES.bronze;
    step(sim, 0.1);
    expect(sim.activities.busy).toBe(false);
    start(sim);
    const first = PLUNGE_GATES[0]!;
    teleport(sim, first.x, first.z);
    step(sim, 0.1);
    expect(sim.activities.busy).toBe(false);
    teleport(sim, x, z);
    const dropped = start(sim);
    dropped.gate = PLUNGE_GATES.findIndex(g => g.leg === 'dive');
    const g = dropped.gates[dropped.gate]!;
    teleport(sim, g.x, g.z);
    sim.player.pos.y = WATER_Y - SWIM_FLOAT;
    sim.player.state = 'swimming';
    Object.assign(dropped.previous, sim.player.pos);
    step(sim, 0.1);
    expect(sim.activities.busy).toBe(false);
    expect(activityRecords(sim.progress).plungeBest).toBeUndefined();
  });

  it('shows only the next turn and keeps the water gates clear for the buoys', () => {
    installPage();
    try {
      const sim = clock();
      const map = new MapImage(sim.world), hud = new Hud(new FakeElement('div') as unknown as HTMLElement, map);
      const markers = new MarkerView();
      hud.bind(sim);
      const j = start(sim);
      const { el } = hud as unknown as { el: Record<string, FakeElement> };
      for (const [i, gate] of PLUNGE_GATES.entries()) {
        j.gate = i;
        hud.update(1 / 60, sim, heading, false, null, sim.time);
        expect(el.navName!.textContent).toBe(gate.label);
        expect(el.navDetail!.textContent).toBe('GOLD 2:00.0');
        expect(el.objective!.classList.contains('show')).toBe(false);
        let rings = 0;
        const ctx = new Proxy({ arc: () => { rings++; } }, { get: (o, k) => Reflect.get(o, k) ?? (() => {}) });
        drawRegattaCourse(ctx as unknown as CanvasRenderingContext2D, sim, map, 1);
        expect(rings).toBeGreaterThan(0);
        expect(rings).toBeLessThanOrEqual(2);
        const floor = (x: number, z: number) => Math.max(WATER_Y, sim.world.groundHeight(x, z));
        markers.syncObjectives(sim.activities.objectives(), floor, sim.time);
        const marker = markers.group.children.find(o => o.visible);
        if (gate.leg === 'swim' || gate.leg === 'dive') {
          expect(marker).toBeUndefined();
          expect(sim.world.waterDepth(gate.x, gate.z)).toBeGreaterThan(2);
        } else {
          expect(marker!.position.y).toBeCloseTo(floor(gate.x, gate.z), 3);
          if (gate.leg === 'landing') expect(Math.abs(marker!.position.y - WATER_Y)).toBeLessThan(0.3);
          if (gate.label === 'Opal Crossing') expect(marker!.position.y).toBeCloseTo(51.7, 2);
        }
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
