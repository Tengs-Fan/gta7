import { describe, expect, it, vi } from 'vitest';
import { multiplayerInteractions } from '../../src/net/mpPlaces';
import { driveEnergy, energyOffer, energyPercent, fullRange, LOW_ENERGY, rangeLabel, serviceStation, usesEnergy } from '../../src/sim/energy';
import { entityRng, Vehicle } from '../../src/sim/entities';
import { OWN_CAR_KEY, truckInTheYard } from '../../src/sim/ownCar';
import { GARAGE_KEY, storedCars } from '../../src/sim/properties';
import { applyExt, parseExt, serializeExt } from '../../src/sim/saveExt';
import { applyVehicleUpdate, captureVehicle } from '../../src/sim/snapshot';
import type { VehicleKind } from '../../src/sim/specs';
import { ENERGY_STATIONS } from '../../src/world/energy';
import { input, makeSim, placeInCar, world } from './helpers';

const w = world();
const bay = ENERGY_STATIONS.find(s => s.id === 'grits')!;

function parked(kind: VehicleKind = 'sedan') {
  const sim = makeSim({ world: w, police: false });
  const v = sim.spawnVehicle(kind, bay.x, bay.z, 0);
  v.isElectric = false;
  v.energy = 0.25;
  placeInCar(sim, v);
  return { sim, v, driver: sim.players[0]! };
}

describe('road range', () => {
  it('keeps the last metre distinct from reserve on the HUD and pause screen', () => {
    const { v } = parked();
    expect(rangeLabel(v)).toBe('23 km');
    v.energy = 0.075;
    expect(rangeLabel(v)).toBe('6.9 km');
    v.energy = 0.000001;
    expect(rangeLabel(v)).toBe('1 m');
    v.energy = 0;
    expect(rangeLabel(v)).toBe('RESERVE');
  });

  it('seeds a mixture without rolling the damage stream, with useful range even on a low find', () => {
    let low = 0;
    let electric = 0;
    for (let id = 1; id <= 2000; id++) {
      const v = new Vehicle(id, 'sedan', 0, 0, 0, 0, 0);
      if (v.isElectric) electric++;
      if (v.energy <= LOW_ENERGY) {
        low++;
        expect(v.energy * fullRange(v)).toBeGreaterThanOrEqual(6500);
      } else {
        expect(v.energy).toBeGreaterThanOrEqual(0.5);
        expect(v.energy).toBeLessThanOrEqual(0.95);
      }
      expect(v.rng.next()).toBe(entityRng(id).next());
    }
    expect(low).toBeGreaterThan(75);
    expect(low).toBeLessThan(165);
    expect(electric).toBeGreaterThan(320);
    expect(electric).toBeLessThan(480);
    const a = new Vehicle(319, 'compact', 5, 0, 6, 0, 0);
    const b = new Vehicle(319, 'compact', 80, 0, 16, 1, 0xff00ff);
    expect([a.isElectric, a.energy]).toEqual([b.isElectric, b.energy]);
  });

  it.each(['sedan', 'sports', 'firetruck', 'scooter'] as const)('a full %s lasts over an hour at 72 km/h, with no drain while standing', kind => {
    const { sim, v, driver } = parked(kind);
    v.energy = 1;
    driveEnergy(v, 3600, sim, driver);
    expect(v.energy).toBe(1);
    v.forwardSpeed = v.speed = 20;
    for (let second = 0; second < 3600; second++) driveEnergy(v, 1, sim, driver);
    expect(v.energy).toBeGreaterThan(0);
    expect((1 - v.energy) * fullRange(v)).toBeCloseTo(72_000);
    v.repair();
    expect(v.energy).toBeLessThan(1);
    v.forwardSpeed = -20;
    driveEnergy(v, 1, sim, driver);
    expect((1 - v.energy) * fullRange(v)).toBeCloseTo(72_020);
  });

  it('uses a driveable reserve at zero, with the normal accelerator during a taxi job', () => {
    const { sim, v } = parked('taxi');
    v.energy = 0;
    sim.playerCtl.update(1 / 60, input({ throttle: 1 }));
    expect(v.controls.throttle).toBeGreaterThan(0);
    expect(v.controls.throttle).toBeLessThan(1);
    v.forwardSpeed = v.speed = 14;
    sim.playerCtl.update(1 / 60, input({ throttle: 1 }));
    expect(v.controls.throttle).toBe(0);
    sim.activities.toggleJob();
    expect(sim.activities.job?.kind).toBe('taxi');
    sim.playerCtl.update(1 / 60, input({ throttle: 1 }));
    expect(v.controls.throttle).toBe(1);
  });

  it('leaves boats and streetcars alone', () => {
    for (const kind of ['speedboat', 'dinghy', 'streetcar', 'streetcarmid', 'streetcarrear'] as const) expect(usesEnergy(kind)).toBe(false);
  });
});

describe('pump lanes', () => {
  it('preserves a skippable line and charges once for the missing amount on a subsequent press', () => {
    const { sim, v } = parked();
    const money = sim.progress.money;
    const skip = vi.spyOn(sim.missions, 'lineSkippable', 'get').mockReturnValue(true);
    sim.interactions.interact();
    expect(v.energy).toBe(0.25);
    skip.mockRestore();
    expect(sim.interactions.prompt()).toContain('$39');
    sim.update(1 / 60, input({ interact: true }));
    expect(v.energy).toBe(1);
    sim.interactions.interact();
    expect(sim.progress.money).toBe(money - 39);
    expect(v.horn).toBe(false);
  });

  it('excludes rolling, burning and unoccupied vehicles and blown pumps', () => {
    const { sim, v, driver } = parked();
    expect(serviceStation(w, driver)?.id).toBe('grits');
    v.speed = 0.6;
    sim.interactions.interact();
    v.speed = 0;
    v.burning = true;
    sim.interactions.interact();
    v.burning = false;
    const pump = w.grid.colliders[w.propColliders[w.layout.country.places.town.pumps[0]!]!]!;
    pump.broken = true;
    try {
      expect(serviceStation(w, driver)).toBeUndefined();
      sim.interactions.interact();
    } finally {
      pump.broken = false;
    }
    sim.unseat(sim.player);
    expect(serviceStation(w, driver)).toBeUndefined();
    expect(v.energy).toBe(0.25);
  });

  it('quotes partial fills exactly and offers a stranded driver a small free reserve', () => {
    const { sim, v } = parked();
    v.energy = 0;
    sim.progress.money = 0;
    expect(sim.interactions.prompt()).toContain('free');
    sim.interactions.interact();
    sim.interactions.interact();
    expect(v.energy).toBe(0.1);
    expect(sim.progress.money).toBe(0);
    sim.progress.money = 13;
    expect(energyOffer(v, 13).label).toContain('$13');
    sim.interactions.interact();
    expect(v.energy).toBeCloseTo(0.35);
    expect(sim.progress.money).toBe(0);
    expect(energyPercent(0.00001)).toBe(1);
  });

  it('only the driving player can pay, with matching multiplayer prompts and snapshots', () => {
    const sim = makeSim({ world: w, multiplayer: true, police: false });
    const driver = sim.addPlayer(bay.x, bay.z);
    const v = sim.spawnVehicle('sedan', bay.x, bay.z, 0);
    v.isElectric = true;
    v.energy = 0.25;
    sim.seat(driver.character, v, 0);
    sim.seat(sim.player, v, 1);
    driver.progress.money = 100;
    const view = multiplayerInteractions(w, () => null);
    expect(view.prompt(driver)).toContain('charge');
    expect(view.prompt(sim.players[0])).not.toBe(view.prompt(driver));
    const payments: Array<[number | undefined, number]> = [];
    sim.events.on('money', e => payments.push([e.playerId, e.amount]));
    sim.interactions.interact(sim.players[0]);
    expect(v.energy).toBe(0.25);
    sim.interactions.interact(driver);
    expect(driver.progress.money).toBe(79);
    expect(payments).toEqual([[driver.id, -21]]);
    const mirror = new Vehicle(v.id, v.kind, 0, 0, 0, 0, 0);
    applyVehicleUpdate(mirror, captureVehicle(v), () => null);
    expect([mirror.energy, mirror.isElectric]).toEqual([1, true]);
  });
});

it('preserves a parked EV and the personal truck through saves and restores legacy cars with full tanks', () => {
  const a = makeSim({ world: w });
  applyExt(a, parseExt({ [GARAGE_KEY]: { owned: true, cars: [
    { kind: 'sedan', isElectric: true, energy: 0.3627, engine: 1 },
    { kind: 'muscle' },
  ] } }));
  const truck = truckInTheYard(a)!;
  truck.energy = 0.4;
  const saved = serializeExt(a);
  expect(saved?.[OWN_CAR_KEY]).toMatchObject({ energy: 0.4 });
  const b = makeSim({ world: w });
  applyExt(b, parseExt(JSON.parse(JSON.stringify(saved))));
  expect(storedCars(b)[0]).toMatchObject({ isElectric: true, energy: 0.3627, mods: { engine: 1 } });
  expect(storedCars(b)[1]).toMatchObject({ isElectric: false, energy: 1 });
  expect(truckInTheYard(b)).toMatchObject({ isElectric: false, energy: 0.4 });
});
