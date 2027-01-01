import { describe, expect, it } from 'vitest';
import { soundlineLevels } from '../../src/audio/soundline';
import { wrapAngle } from '../../src/core/math';
import { Sim } from '../../src/sim/sim';
import { gpsRoute, waypointReach } from '../../src/ui/mapRender';
import { WATER_Y } from '../../src/world/constants';
import { CEDAR_LANDING } from '../../src/world/country/harbour';
import { PILOT_FORK, PILOT_LANDING } from '../../src/world/country/pilotRock';
import { PILOT_LIGHT } from '../../src/world/country/pilotStation';
import {
  HOP_BOW, HOP_DECK, HOP_HALF_LENGTH, HOP_HALF_WIDTH, HOP_LEGS, HOP_PERIOD, HOP_STOPS,
  hopAt, hopBoarding, hopCrossing,
} from '../../src/world/harbourHop';
import { input, step, teleport, world } from './helpers';

const w = world();

function atStop(i: number, multiplayer = false) {
  const sim = new Sim({ world: w, ambient: false, police: false, multiplayer });
  const { board } = HOP_STOPS[i]!;
  teleport(sim, board.x, board.z);
  step(sim, 0.1);
  return sim;
}

describe('Harbour Hop', () => {
  it('keeps the entire hull off the stone and wood through the cove turn and all three berths', () => {
    let depth = Infinity, yawRate = 0, accel = 0;
    for (const [index, leg] of HOP_LEGS.entries()) {
      let p = hopCrossing(index, 0);
      for (let i = 1; i <= leg.duration * 20; i++) {
        const q = hopCrossing(index, i / 20);
        const sin = Math.sin(q.heading), cos = Math.cos(q.heading);
        for (const x of [-HOP_HALF_WIDTH, 0, HOP_HALF_WIDTH]) for (const z of [-HOP_HALF_LENGTH, 0, HOP_HALF_LENGTH]) {
          depth = Math.min(depth, w.waterDepth(q.x + x * cos + z * sin, q.z - x * sin + z * cos));
        }
        yawRate = Math.max(yawRate, Math.abs(wrapAngle(p.heading - q.heading)) * 20);
        accel = Math.max(accel, Math.abs(p.speed - q.speed) * 20);
        p = q;
      }
    }
    expect(depth).toBeGreaterThan(1.5);
    expect(yawRate).toBeLessThan(0.6);
    expect(accel).toBeLessThan(1.1);
  });

  it.each([0, 1, 2])('keeps the timetable, sound, deck and exit aligned for leg %i', i => {
    const sim = atStop(i);
    const leg = HOP_LEGS[i]!, destination = HOP_STOPS[leg.to]!;
    const money = sim.progress.money;
    expect(sim.interactions.prompt()).toMatch(new RegExp(`^Press E to board the free Harbour Hop to ${destination.name} • \\d:\\d\\d crossing$`));
    const soundline = sim.activities.ferryEpoch;
    step(sim, 1 / 60, input({ interact: true }));
    const job = sim.activities.job;
    if (job?.kind !== 'coastalFerry' || !job.hop) throw new Error('Not aboard');
    expect(job.index).toBe(i);
    expect(sim.activities.status()).toContain('HARBOUR HOP');
    let error = 0;
    for (let k = 0; k < (leg.duration + 1) * 30 && sim.activities.busy; k++) {
      step(sim, 1 / 30, input(), 1 / 30);
      if (job.elapsed < 0 || !sim.activities.busy) continue;
      const time = sim.time - sim.activities.hopEpoch!;
      const ship = hopAt(time), p = ship.pose, feet = sim.player.pos;
      error = Math.max(error, Math.hypot(feet.x - p.x - HOP_BOW * Math.sin(p.heading),
        feet.z - p.z - HOP_BOW * Math.cos(p.heading), feet.y - WATER_Y - HOP_DECK),
        Math.abs(wrapAngle(p.heading - sim.player.heading)));
      if (!(k % 30)) {
        expect(soundlineLevels(ship).ramp).toBeCloseTo(soundlineLevels(job).ramp, 5);
        expect(hopAt(time - HOP_PERIOD).pose.x).toBeCloseTo(p.x, 6);
      }
    }
    expect(error).toBeLessThan(1e-5);
    expect(sim.activities.job).toBeNull();
    expect(sim.player.state).toBe('normal');
    expect(sim.player.pos).toEqual({ ...destination.exit, y: w.groundHeight(destination.exit.x, destination.exit.z) });
    expect(w.isFree(destination.exit.x, destination.exit.z, 0.56)).toBe(true);
    expect(sim.interactions.current()).toBeNull();
    expect(sim.progress.money).toBe(money);
    expect(sim.activities.ferryEpoch).toBe(soundline);
    expect(sim.controlLock).toBe(0);
  });

  it.each([0, 1, 2])('skips only one hop from stop %i and leaves Kingfisher tied up at the same landing', i => {
    const sim = atStop(i);
    sim.activities.hopEpoch = sim.time - hopBoarding((i + 2) % 3);
    step(sim, 1 / 60, input({ interact: true }));
    step(sim, 2);
    step(sim, 1 / 60, input({ enterExit: true }));
    const { exit, x, z } = HOP_STOPS[(i + 1) % 3]!;
    expect(sim.player.pos).toMatchObject(exit);
    expect(sim.activities.job).toBeNull();
    expect(hopAt(sim.time - sim.activities.hopEpoch!).pose).toMatchObject({ x, z, speed: 0 });
  });

  it('keeps a pin on the lighthouse through the transfer and shrinks the sailing line as the boat moves', () => {
    const sim = atStop(2);
    const goal = { x: PILOT_LIGHT.x - 5, z: PILOT_LIGHT.z };
    const path = () => gpsRoute(sim, goal.x, goal.z);
    const full = path();
    expect(full).toContainEqual(HOP_STOPS[0].board);
    expect(full).toContainEqual(HOP_STOPS[1].exit);
    expect(full).toContainEqual(PILOT_FORK);
    expect(full.at(-1)).toEqual(goal);
    expect(waypointReach(HOP_STOPS[2].board.x, HOP_STOPS[2].board.z)).toBeLessThan(2);
    step(sim, 1 / 60, input({ interact: true }));
    step(sim, 26, input(), 1 / 30);
    const aboard = path();
    expect(aboard.length).toBeLessThan(full.length);
    expect(aboard).toContainEqual(HOP_STOPS[0].board);
    expect(aboard).toContainEqual(PILOT_FORK);
    expect(aboard.at(-1)).toEqual(goal);
    step(sim, 1 / 60, input({ enterExit: true }));
    expect(path()).not.toContainEqual(CEDAR_LANDING);
    expect(path()).toContainEqual(HOP_STOPS[1].exit);
  });

  it('leads an island hiker straight to Southbank but keeps the speedboat route at the outer pier', () => {
    const sim = atStop(1);
    const { x, z } = HOP_STOPS[2].board;
    expect(gpsRoute(sim, x, z)).toContainEqual(HOP_STOPS[2].exit);
    teleport(sim, CEDAR_LANDING.x, CEDAR_LANDING.z);
    const route = gpsRoute(sim, PILOT_LIGHT.x - 5, PILOT_LIGHT.z);
    expect(route).toContainEqual(PILOT_LANDING);
    expect(route).not.toContainEqual(HOP_STOPS[0].board);
  });

  it('does not advertise a solo crossing online', () => {
    const sim = atStop(0, true);
    expect(sim.interactions.markers.some(m => m.kind === 'harbourHop')).toBe(false);
    expect(sim.activities.hopEpoch).toBeUndefined();
  });
});
