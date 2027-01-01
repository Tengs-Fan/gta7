import { describe, expect, it } from 'vitest';
import { circleVsObb, makeContact, obbCorners, obbVsObb } from '../../src/core/collision';
import { formatTime, wrapAngle } from '../../src/core/math';
import { BEACON_LIMIT, BEACONS } from '../../src/sim/activities/beaconRun';
import { FERRY_FARE } from '../../src/sim/activities/coastalFerry';
import { hullDepth } from '../../src/sim/boatPhysics';
import { Sim } from '../../src/sim/sim';
import { gpsRoute, waypointReach } from '../../src/ui/mapRender';
import {
  boardingTime, COASTAL_LEGS, COASTAL_STOPS, crossingAt, FERRY_BOW, FERRY_DECK, FERRY_PERIOD, soundlineAt,
} from '../../src/world/coastalFerry';
import { WATER_Y } from '../../src/world/constants';
import { countyBrush } from '../../src/world/country/brush';
import { CEDAR_LANDING, CEDAR_PIER_HEAD } from '../../src/world/country/harbour';
import { VALLEY_APPROACH } from '../../src/world/ferryTerminals';
import { toWorld } from '../../src/world/frame';
import { nearestOnLine } from '../../src/world/outline';
import { input, step, teleport, world } from './helpers';

const legs = [0, 1, 2, 3];
const w = world();
const press = (sim: Sim, key: 'interact' | 'enterExit' | 'job') => step(sim, 1 / 60, input({ [key]: true }));

function atTicket(index: number, multiplayer = false) {
  const sim = new Sim({ world: w, police: false, ambient: false, multiplayer });
  const { board } = COASTAL_LEGS[index]!;
  teleport(sim, board.x, board.z);
  step(sim, 0.1);
  return sim;
}

function landed(sim: Sim, to: number) {
  const dock = COASTAL_STOPS[to]!;
  const { x, z } = toWorld(dock.frame, 0, -12);
  expect(sim.activities.job).toBeNull();
  expect(sim.interactions.current()).toBeNull();
  expect(sim.controlLock).toBe(0);
  expect(sim.player.state).toBe('normal');
  expect(sim.player.pos).toEqual({ x, z, y: w.groundHeight(x, z) });
  expect(sim.player.onGround).toBe(true);
  expect(w.isFree(x, z, 0.5)).toBe(true);
  expect(soundlineAt(sim.time - sim.activities.ferryEpoch!).pose).toMatchObject({ x: dock.x, z: dock.z, speed: 0 });
}

describe('Soundline passenger service', () => {
  it.each(legs)('boards the advertised sailing and arrives at the next pier on leg %i', (index) => {
    const sim = atTicket(index);
    const { from, to, duration } = COASTAL_LEGS[index]!;
    const ticket = sim.interactions.prompt();
    expect(ticket).toContain(COASTAL_STOPS[to]!.name);
    expect(ticket).toContain('$' + FERRY_FARE);
    // The cut brings the boat to the gate wherever she was: E is the sailing, and what it takes is the crossing.
    expect(ticket).toBe(`Press E to board the ${COASTAL_STOPS[to]!.name} ferry ($${FERRY_FARE}) • ${formatTime(duration)} crossing`);
    sim.time += 90;
    expect(sim.interactions.prompt()).toBe(ticket);
    const initial = sim.progress.money;
    press(sim, 'interact');
    const j = sim.activities.job;
    if (j?.kind !== 'coastalFerry') throw new Error('Missed crossing');
    expect(j).toMatchObject({ index, from, to, duration });
    expect(sim.activities.status()).toContain('SOUNDLINE');
    press(sim, 'interact');
    let error = 0;
    const keys = input({ fire: true, moveZ: 1, job: true });
    for (let n = 0; n < (duration + 1) * 30 && sim.activities.busy; n++) {
      step(sim, 1 / 30, keys, 1 / 30);
      if (!sim.activities.busy || j.elapsed < 0) continue;
      // At the tie-up the timetable already lists the next sailing,
      // but the passenger stays at the end he chose until the cut.
      const s = soundlineAt(sim.time - sim.activities.ferryEpoch!).pose;
      const p = sim.player.pos;
      error = Math.max(error, Math.hypot(p.x - s.x - FERRY_BOW * Math.sin(j.pose.heading),
        p.z - s.z - FERRY_BOW * Math.cos(j.pose.heading), p.y - WATER_Y - FERRY_DECK));
      if (n % 30 === 0) {
        expect(sim.player.state).toBe('inFlight');
        expect(sim.player.health).toBe(sim.player.maxHealth);
      }
    }
    expect(error).toBeLessThan(1e-6);
    expect(sim.progress.money).toBe(initial - FERRY_FARE);
    landed(sim, to);
  });

  it.each(legs)('F skips leg %i without a second charge, leaving the same hull tied up', index => {
    const sim = atTicket(index);
    const paid: number[] = [];
    sim.events.on('money', e => { paid.push(e.amount); });
    press(sim, 'interact');
    step(sim, 7);
    press(sim, 'enterExit');
    landed(sim, COASTAL_LEGS[index]!.to);
    expect(paid).toEqual([-FERRY_FARE]);
  });

  it('requires cash and no stars, with neither tickets nor timetabled crossings online', () => {
    const sim = atTicket(1);
    sim.progress.money = FERRY_FARE - 1;
    press(sim, 'interact');
    expect(sim.interactions.prompt()).toMatch(/need/);
    expect(sim.activities.job).toBeNull();
    sim.progress.money = FERRY_FARE;
    sim.wanted.setLevel(1);
    press(sim, 'interact');
    expect(sim.interactions.prompt()).toMatch(/cops/);
    expect(sim.progress.money).toBe(FERRY_FARE);
    expect(sim.activities.job).toBeNull();
    const online = atTicket(2, true);
    expect(online.interactions.markers.some(m => m.kind === 'coastalFerry')).toBe(false);
    expect(online.activities.boardFerry('2')).toBe(false);
    expect(online.activities.ferryEpoch).toBeUndefined();
  });

  it('keeps the same waterline, bearings, vessel and clear route on the return run', () => {
    const corners = new Float64Array(8);
    let shallow = Infinity, peak = 0, accel = 0, turn = 0, slide = 0, reverse = 0;
    for (const index of [0, 1]) {
      const duration = COASTAL_LEGS[index]!.duration;
      let p = crossingAt(index, 0);
      for (let i = 1; i <= duration * 30; i++) {
        const t = i / 30, q = crossingAt(index, t), r = crossingAt(3 - index, duration - t);
        const yaw = wrapAngle(q.heading - p.heading);
        const h = p.heading + yaw / 2;
        peak = Math.max(peak, q.speed);
        turn = Math.max(turn, 30 * Math.abs(yaw));
        accel = Math.max(accel, 30 * Math.abs(q.speed - p.speed));
        slide = Math.max(slide, 30 * Math.abs((q.x - p.x) * Math.cos(h) - (q.z - p.z) * Math.sin(h)));
        reverse = Math.max(reverse, Math.hypot(q.x - r.x, q.z - r.z, q.heel - r.heel, wrapAngle(q.heading - r.heading + Math.PI)));
        obbCorners({ ...q, h: q.heading, hl: 12, hw: 4 }, corners);
        for (let k = 0; k < 8; k += 2) shallow = Math.min(shallow, w.waterDepth(corners[k]!, corners[k + 1]!));
        p = q;
      }
    }
    expect(peak).toBeGreaterThan(15);
    expect(accel).toBeLessThan(0.9);
    expect(turn).toBeLessThan(0.18);
    expect(slide).toBeLessThan(0.001);
    expect(reverse).toBeLessThan(1e-6);
    expect(shallow).toBeGreaterThan(5);
    expect(soundlineAt(0)).toEqual(soundlineAt(FERRY_PERIOD));
  });

  it('keeps all directions to and between terminals on dry walkable ground', () => {
    const sim = new Sim({ world: w, police: false, ambient: false });
    const gates = COASTAL_LEGS.map(leg => leg.board);
    for (const a of [{ ...sim.player.pos }, ...gates]) for (const b of gates) {
      if (a === b) continue;
      teleport(sim, a.x, a.z);
      const path = gpsRoute(sim, b.x, b.z, 0, true);
      expect(path[0]).toEqual({ x: a.x, z: a.z });
      expect(path.at(-1)).toEqual(b);
      expect(waypointReach(b.x, b.z)).toBeLessThan(6.6);
      for (let i = 1; i < path.length; i++) {
        const u = path[i - 1]!, v = path[i]!;
        const steps = Math.ceil(Math.hypot(u.x - v.x, u.z - v.z) * 2);
        for (let j = 0; j < steps; j++) {
          const x = u.x + (v.x - u.x) * j / steps, z = u.z + (v.z - u.z) * j / steps;
          if (w.waterDepth(x, z) > 0 || !w.isFree(x, z, 0.32, false, true)) throw Error(`Blocked at ${x}, ${z}`);
        }
      }
    }
  });

  it('leaves a gap in both windbreaks where the Valley landing path crosses the fields', () => {
    const clearance = countyBrush(w.layout).reduce((gap, b) =>
      Math.min(gap, nearestOnLine(VALLEY_APPROACH, b.x, b.z).d), Infinity);
    expect(clearance).toBeGreaterThan(5);
  });

  it.each(['swimmer', 'dinghy', 'speedboat'] as const)('guides a stationary %s clear of the approaching bow without damage', kind => {
    const sim = new Sim({ world: w, police: false, ambient: false });
    sim.activities.ferryEpoch = -boardingTime(1) - 123;
    const p = soundlineAt(-sim.activities.ferryEpoch).pose;
    const x = p.x + Math.sin(p.heading) * 18, z = p.z + Math.cos(p.heading) * 18;
    teleport(sim, x, z);
    const boat = kind === 'swimmer' ? null : sim.spawnVehicle(kind, x, z, p.heading + Math.PI);
    if (boat) sim.seat(sim.player, boat, 0);
    const person = boat ?? sim.player, hp = person.health;
    const c = makeContact();
    let shallow = Infinity, overlap = 0;
    for (let i = 0; i < 300; i++) {
      step(sim, 1 / 30, input(), 1 / 30);
      const q = soundlineAt(sim.time - sim.activities.ferryEpoch).pose;
      const hull = { ...q, h: q.heading, hl: 11.9, hw: 4 };
      const hit = boat ? obbVsObb({ ...boat.pos, h: boat.heading, hw: boat.halfW, hl: boat.halfL }, hull, c)
        : circleVsObb(person.pos.x, person.pos.z, sim.player.radius, hull, c);
      if (hit) overlap = Math.max(overlap, c.depth);
      shallow = Math.min(shallow, boat ? hullDepth(boat, w, boat.pos.x, boat.pos.z, boat.heading) : w.waterDepth(person.pos.x, person.pos.z));
    }
    expect(Math.hypot(x - person.pos.x, z - person.pos.z)).toBeGreaterThan(1);
    expect(person.health).toBe(hp);
    expect(overlap).toBeLessThan(0.001);
    expect(shallow).toBeGreaterThan(1);
  });

  it('dispatches Beacon Run with the whole course clear until the limit even if Soundline was in the channel', () => {
    const sim = new Sim({ world: w, police: false, ambient: false });
    sim.activities.ferryEpoch = -boardingTime(2) - 16;
    const { pose } = soundlineAt(-sim.activities.ferryEpoch);
    expect(pose.x).toBeLessThan(-3100);
    const boat = sim.spawnVehicle('speedboat', CEDAR_PIER_HEAD.minX - 3, CEDAR_LANDING.z, Math.PI);
    sim.seat(sim.player, boat, 0);
    press(sim, 'job');
    expect(sim.activities.job?.kind).toBe('beaconRun');
    let distance = Infinity;
    for (let i = 0; i <= BEACON_LIMIT + 2; i++) {
      const q = soundlineAt(sim.time + i - sim.activities.ferryEpoch).pose;
      for (const gate of BEACONS) distance = Math.min(distance, Math.hypot(gate.x - q.x, gate.z - q.z));
    }
    expect(distance).toBeGreaterThan(650);
  });
});
