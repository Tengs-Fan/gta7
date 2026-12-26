import { describe, expect, it } from 'vitest';
import type { V2 } from '../../src/core/math';
import { AIR_FARE, boardingPoint } from '../../src/sim/activities/westwind';
import { gpsRoute, waypointReach } from '../../src/ui/mapRender';
import { CEDAR_LANDING } from '../../src/world/country/harbour';
import { SUMMIT } from '../../src/world/country/kestrel';
import { FLIGHT_TIME, GANGWAY, WESTWIND, flightAt } from '../../src/world/westwind';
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
