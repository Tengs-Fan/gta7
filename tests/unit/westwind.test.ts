import { describe, expect, it } from 'vitest';
import { circleVsObb, makeContact, obbCorners, obbVsAabb, type OBB } from '../../src/core/collision';
import { DEG, wrapAngle } from '../../src/core/math';
import { colliderDist, obbVsBox } from '../../src/world/colliders';
import { WATER_Y } from '../../src/world/constants';
import { CROWN_BOX, crownTop } from '../../src/world/country/crown';
import { TURBINE_HUB, TURBINE_ROTOR } from '../../src/world/offshore';
import { FLIGHT_TIME, GANGWAY, WESTWIND, flightAt, propellerRPM } from '../../src/world/westwind';
import { world } from './helpers';

type Pose = ReturnType<typeof flightAt>;

function footprint({ x, z, heading: h }: Pose, hw: number, aft: number, fore: number): OBB {
  const mid = (aft + fore) / 2;
  return { x: x + mid * Math.sin(h), z: z + mid * Math.cos(h), h, hw, hl: (fore - aft) / 2 };
}

describe('Westwind Air', () => {
  const w = world();

  it('couples stopped, taxi and takeoff RPM to the throttle', () => {
    expect(propellerRPM(0)).toBe(0);
    expect(propellerRPM(0.2)).toBeCloseTo(1002);
    expect(propellerRPM(1)).toBe(2250);
  });

  it.each([0, 1])('moors at both piers and crosses the lake and Dry Creek from pier %i', (from) => {
    for (const end of [0, 1]) {
      const { x, z, deck, heading } = WESTWIND[end ? 1 - from : from]!;
      expect(w.groundHeight(x, z + GANGWAY.apron + 2)).toBe(deck);
      expect(w.groundHeight(x + GANGWAY.x, z + GANGWAY.end + 0.1)).toBe(deck);
      expect(w.waterDepth(x, z)).toBeGreaterThan(4);
      const rest = { x, y: WATER_Y, z, heading, pitch: 0, bank: 0, speed: 0, throttle: 0 };
      expect(flightAt(from, end * FLIGHT_TIME)).toEqual(rest);
      expect(flightAt(from, end ? FLIGHT_TIME + 1 : -1)).toEqual(rest);
      expect(flightAt(from, end ? FLIGHT_TIME - 1e-8 : 1e-8).heading).toBe(heading);
    }
    for (const t of [21, FLIGHT_TIME - 22]) {
      const p = flightAt(from, t);
      expect(p.y).toBe(WATER_Y);
      expect(p.speed).toBeGreaterThan(27);
      expect(p.speed).toBeLessThan(33);
      expect(p.pitch).toBeGreaterThan(0);
    }
    const over = (t: number) => {
      const p = flightAt(from, from ? FLIGHT_TIME - t : t);
      return w.zoneName(p.x, p.z);
    };
    expect(over(57.3)).toBe('Dry Creek');
    expect(over(67)).toBe('Coyote Ridge');
    expect(over(75)).toBe('Lake Collines');
  });

  it.each([0, 1])('tracks the tangent and rolls into coordinated turns without jumps from pier %i', (from) => {
    const hz = 60;
    let p = flightAt(from, 0);
    let lateral = 0, speedError = 0, turnError = 0, acceleration = 0;
    let yawRate = 0, rollRate = 0, pitchRate = 0, maxRoll = 0, maxSpeed = 0, peak = 0;
    for (let i = 1; i <= FLIGHT_TIME * hz; i++) {
      const t = i / hz, q = flightAt(from, t);
      const dx = q.x - p.x, dz = q.z - p.z, dy = q.y - p.y;
      const turn = wrapAngle(q.heading - p.heading), heading = p.heading + turn / 2;
      const speed = Math.hypot(dx, dy, dz) * hz;
      lateral = Math.max(lateral, Math.abs(dx * Math.cos(heading) - dz * Math.sin(heading)) * hz);
      speedError = Math.max(speedError, Math.abs(speed - (q.speed + p.speed) / 2));
      acceleration = Math.max(acceleration, Math.abs(q.speed - p.speed) * hz);
      yawRate = Math.max(yawRate, Math.abs(turn) * hz);
      pitchRate = Math.max(pitchRate, Math.abs(q.pitch - p.pitch) * hz);
      rollRate = Math.max(rollRate, Math.abs(q.bank - p.bank) * hz);
      maxRoll = Math.max(maxRoll, Math.abs(q.bank));
      maxSpeed = Math.max(maxSpeed, speed);
      peak = Math.max(peak, q.y);
      if (t > 25 && t <= FLIGHT_TIME - 27) {
        const bank = Math.atan2(turn * hz * Math.hypot(dx, dz) * hz, 9.81);
        turnError = Math.max(turnError, Math.abs(bank - (p.bank + q.bank) / 2));
      }
      if (q.throttle < 0 || q.throttle > 1 || q.y < WATER_Y) throw new Error(`Invalid flight pose at ${t}s`);
      if ((t <= 21 || t >= FLIGHT_TIME - 22) && (q.y !== WATER_Y || q.bank !== 0)) throw new Error(`Off the step at ${t}s`);
      p = q;
    }
    expect(lateral).toBeLessThan(0.001);
    expect(speedError).toBeLessThan(0.001);
    expect(turnError).toBeLessThan(0.001);
    expect(acceleration).toBeLessThan(3.5);
    expect(yawRate).toBeLessThan(28 * DEG);
    expect(pitchRate).toBeLessThan(4 * DEG);
    expect(rollRate).toBeLessThan(10 * DEG);
    expect(maxRoll).toBeLessThan(35 * DEG);
    expect(maxSpeed).toBeLessThan(68);
    expect(peak).toBeGreaterThan(150);
    expect(peak).toBeLessThan(165);
  });

  it.each([0, 1])('keeps a full camera orbit above the northern Crown Range saddle from pier %i', (from) => {
    // The boom is 27 m long. Include the target offset and the 3.4 m the
    // aircraft can travel either side of a 10 Hz sample at 68 m/s.
    const radius = 33;
    let gap = Infinity, saddle = 0;
    for (let i = 0; i <= FLIGHT_TIME * 10; i++) {
      const { x, y, z } = flightAt(from, i / 10);
      if (x < CROWN_BOX.minX - radius || x > CROWN_BOX.maxX + radius) continue;
      gap = Math.min(gap, y - crownTop(x, z, radius));
      if (x >= -3110 && x <= -2460 && z >= -560 && z <= -430) saddle++;
    }
    expect(gap).toBeGreaterThan(radius);
    expect(saddle / 10).toBeGreaterThan(10);
  });

  it.each([0, 1])('clears the piers, moored boats, shoreline, skyline and rotors from pier %i', (from) => {
    const decks = w.layout.decks.filter((d) => WESTWIND.some((p) => p.name === d.name));
    const turbines = w.layout.props.filter((p) => p.kind === 'turbine');
    const contact = makeContact(), corners = new Float64Array(8);
    let depth = Infinity, clearance = Infinity, rotorGap = Infinity;
    for (let i = 0; i <= FLIGHT_TIME * 30; i++) {
      const t = i / 30, p = flightAt(from, t), { x, y, z } = p;
      if (x < w.layout.bounds.worldMinX + 27) throw new Error(`Out of camera bounds at ${t}s`);
      if (y > 8) {
        // A nine-metre sphere about the waterline covers both tips even at full bank.
        clearance = Math.min(clearance, y - w.groundHeight(x, z));
        w.grid.query(x - 16, z - 16, x + 16, z + 16, (c) => {
          clearance = Math.min(clearance, Math.hypot(colliderDist(c, x, z), Math.max(0, y - c.y1)));
        });
        for (const r of turbines) rotorGap = Math.min(rotorGap, Math.hypot(x - r.x, y - r.y - TURBINE_HUB, z - r.z) - TURBINE_ROTOR);
        continue;
      }
      // Allow room for a walking player around the wing and tail. Only the empty
      // boarding spur may pass under a wing while the passenger is aboard.
      const floats = footprint(p, 1.85, -3.78, 4.76);
      const low = [floats, footprint(p, 1.5, 4.9, 5.15), footprint(p, 1.1, -5.8, 5.6)];
      const high = [footprint(p, 8.3, -0.65, 2.8), footprint(p, 3.15, -5.7, -3.15)];
      obbCorners(floats, corners);
      for (let j = 0; j < 8; j += 2) depth = Math.min(depth, w.waterDepth(corners[j]!, corners[j + 1]!));
      for (const d of decks) {
        const spur = WESTWIND.some((s) => s.name === d.name && d.rect.minZ === s.z + GANGWAY.end);
        const hit = (box: OBB) => obbVsAabb(box, d.rect, contact);
        if (low.some(hit) || ((!spur || !p.speed) && high.some(hit))) throw new Error(`Hit ${d.name} at ${t}s`);
      }
      w.grid.query(x - 10, z - 10, x + 10, z + 10, (c) => {
        const hit = (box: OBB) => c.circle ? circleVsObb(c.cx, c.cz, c.r, box, contact) : obbVsBox(box, c, contact);
        if (low.some(hit) || high.some(hit)) throw new Error(`Hit ${c.tag} at ${t}s`);
      });
    }
    expect(depth).toBeGreaterThan(4);
    expect(clearance).toBeGreaterThan(13);
    expect(rotorGap).toBeGreaterThan(26);
  });
});
