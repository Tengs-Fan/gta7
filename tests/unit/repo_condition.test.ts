// Repo Man says what Lou pays for: the Nightjar's condition is on the HUD while he drives it and the objective names
// the line under which she pays less, as Showroom Condition does for Vera's collector.

import { describe, expect, it } from 'vitest';
import { missionSpots } from '../../src/sim/missions/spots';
import { step } from './helpers';
import { active, enterVehicle, objectiveIs, parkAt, startAtMarker, stepUntil, storySim } from './story2_helpers';

const OBJECTIVE = "Bring the Nightjar to Lou's garage (below 50% she pays $1,500)";

describe('Repo Man shows the Nightjar condition and what it costs', () => {
  it('names the 50% line and the lower pay, and counts the condition while he drives it', () => {
    const sim = storySim('repo');
    startAtMarker(sim, 'repo');
    stepUntil(sim, objectiveIs(sim, 'Steal the Nightjar GT'), 20);
    const m = active(sim);
    expect(m.counter).toBeNull();
    const car = m.vehicles[0]!;
    enterVehicle(sim, car);
    stepUntil(sim, objectiveIs(sim, OBJECTIVE), 2);
    expect(m.counter).toBe('NIGHTJAR CONDITION 100%');
    // Battered on the way (god mode keeps a car he drives from harm, so set it directly).
    car.health = car.spec.health * 0.45;
    step(sim, 0.1);
    expect(m.counter).toBe(`NIGHTJAR CONDITION ${Math.round(car.condition * 100)}%`);
    expect(car.condition).toBeLessThan(0.5);
    // Out of it, no counter: the objective points back at the car.
    sim.playerCtl.ejectPlayer(true);
    step(sim, 0.2);
    expect(m.objectiveText).toBe('Get back in the Nightjar');
    expect(m.counter).toBeNull();
    enterVehicle(sim, car);
    stepUntil(sim, objectiveIs(sim, OBJECTIVE), 2);
    const money = sim.progress.money;
    const spots = missionSpots(sim.world);
    parkAt(sim, spots.louBay.x, spots.louBay.z);
    stepUntil(sim, () => m.won, 3);
    // The counter is gone with the objective, under Lou's closing lines.
    expect(m.counter).toBeNull();
    expect(sim.progress.money).toBe(money + 1500);
  });
});
