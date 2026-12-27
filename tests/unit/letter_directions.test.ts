import { describe, expect, it } from 'vitest';
import type { V2 } from '../../src/core/math';
import { chooseEnding, mailOffer, matchMail, trackMail } from '../../src/sim/letters/journey';
import { LAKE_START, salvageTargets } from '../../src/sim/letters/salvage';
import { mailState, type MailStage } from '../../src/sim/letters/state';
import { BIRD, endStack, GLASS, HOLLISTER, mailRoute, TESS } from '../../src/sim/letters/trail';
import { ownCar, spotOf } from '../../src/sim/ownCar';
import { Sim } from '../../src/sim/sim';
import { gpsRoute } from '../../src/ui/mapRender';
import { OPAL_LOOKOUT, OPAL_STATION, crownPoint } from '../../src/world/country/crownRoute';
import { PLATFORMS } from '../../src/world/country/kestrelVenues';
import { input, placeInCar, step, teleport, world } from './helpers';

const w = world();
const start = (stage: MailStage, ambient = false) => {
  const sim = new Sim({ world: w, ambient, police: false, seed: 13, startHour: 15 });
  sim.progress.markDone('wheels');
  Object.assign(mailState(sim)!, { stage, tracking: true });
  return sim;
};

function park(sim: Sim, at: V2, heading: number, kind: 'sedan' | 'dinghy' = 'sedan') {
  const v = sim.spawnVehicle(kind, at.x, at.z, heading);
  placeInCar(sim, v);
  step(sim, 0.25);
  return v;
}

function press(sim: Sim, key: 'interact' | 'enterExit' = 'interact') {
  sim.update(1 / 60, input({ [key]: true }));
  step(sim, key === 'interact' ? 0.15 : 1);
}

function arrive(sim: Sim, at: V2) {
  teleport(sim, at.x, at.z);
  step(sim, 0.25);
}

function ride(sim: Sim, from: 0 | 1) {
  arrive(sim, PLATFORMS[from]!.board);
  press(sim);
  expect(sim.activities.job).toMatchObject({ kind: 'skyTram', from });
  press(sim, 'enterExit');
}

// Replan at radar cadence, not once at the starting point. Switching from
// the roadside pin to the real marker used to send the player back to the road.
function follow(sim: Sim, seconds: number, there = () => !!mailOffer(sim, sim.players[0]!)?.accept) {
  let path: V2[] = [];
  const p = sim.player.pos;
  for (let i = 0; i < seconds * 60 && !there(); i++) {
    if (i % 60 === 0) {
      const target = mailRoute(sim)!;
      path = gpsRoute(sim, target.x, target.z, 0, true).slice(1);
    }
    while (path.length > 1 && Math.hypot(p.x - path[0]!.x, p.z - path[0]!.z) < 0.39) path.shift();
    const next = path[0]!;
    sim.update(1 / 60, input({ cameraYaw: Math.atan2(next.x - p.x, next.z - p.z), moveZ: 1 }));
  }
  step(sim, 0.25);
  expect(there(), `stopped at ${p.x}, ${p.z} during ${mailState(sim)?.stage}`).toBe(true);
  expect(sim.player.health).toBe(sim.player.maxHealth);
}

describe('Not One Postcard · the last turn on foot', () => {
  it('leaves the book table and the pump court clear until the driver steps out', () => {
    const books = start('books');
    const kerb = endStack(w, true)!;
    expect(w.roads.isOnRoad(kerb.x, kerb.z)).toBe(true);
    park(books, kerb, 1.34);
    expect(mailRoute(books)).toMatchObject(kerb);
    press(books, 'enterExit');
    expect(mailRoute(books)).toMatchObject(endStack(w)!);
    follow(books, 8);
    press(books);
    expect(mailState(books)?.stage).toBe('tess');

    const garage = start('tess');
    const drive = { x: -790, z: -277 };
    park(garage, drive, Math.PI);
    expect(mailRoute(garage)).toMatchObject(drive);
    press(garage, 'enterExit');
    expect(mailRoute(garage)).toMatchObject(TESS);
    follow(garage, 10);
    press(garage);
    expect(mailState(garage)?.stage).toBe('hollister');
  });

  it('walks up to the mailbox and reaches the deputy from the house or the highway bend', () => {
    const sim = start('hollister');
    teleport(sim, -842, HOLLISTER.z);
    follow(sim, 4);
    press(sim);
    expect(mailState(sim)?.stage).toBe('corn');
    follow(sim, 24);
    press(sim);
    step(sim, 26);
    expect(mailState(sim)?.stage).toBe('launch');
    follow(sim, 22, () => sim.player.pos.x > -846);
    const bend = start('corn');
    teleport(bend, -847.67, -434.93);
    follow(bend, 25);
    expect(w.coverAt(bend.player.pos.x, bend.player.pos.z)).toBe(true);
  });

  it('crosses the dock spine from Valley Loop and the far side of a parked car', () => {
    const road = start('launch');
    teleport(road, -1824.5, -272);
    follow(road, 23);
    press(road);
    expect(mailState(road)?.stage).toBe('lake');
    const car = start('launch');
    const pull = { x: -1855, z: -278 };
    park(car, pull, Math.PI / 2);
    expect(mailRoute(car)?.z).toBe(-275);
    press(car, 'enterExit');
    expect(mailRoute(car)).toMatchObject({ x: LAKE_START.x, z: LAKE_START.z });
    follow(car, 18);
    expect(car.interactions.prompt()).toContain('missing mail');
  });

  it('returns by Puffin or crawl, then points inland only once the player has stepped ashore', () => {
    const boat = start('scope');
    park(boat, { x: -1903.28, z: -274.85 }, 1.66, 'dinghy');
    expect(mailRoute(boat)?.label).toContain('F');
    press(boat, 'enterExit');
    expect(boat.player.state).toBe('normal');
    const swim = start('scope');
    teleport(swim, -1910, -275);
    step(swim, 0.5);
    expect(mailRoute(swim)?.label).toContain('ladder');
    follow(swim, 7, () => swim.player.state === 'normal');
    for (const sim of [boat, swim]) {
      expect(mailRoute(sim)?.label).toBe('Opal Lookout');
      follow(sim, 17, () => sim.player.pos.x >= -1855);
    }
  });

  it('walks between the wheel stops and benches and back to the same car after matching the lens', () => {
    const sim = start('scope');
    const car = park(sim, crownPoint(OPAL_STATION, -10), OPAL_LOOKOUT.frame.rot);
    press(sim, 'enterExit');
    expect(mailRoute(sim)).toMatchObject(GLASS);
    follow(sim, 9, () => sim.interactions.current()?.ref === 'opal');
    press(sim);
    expect(sim.interactions.lookout).toBe('opal');
    press(sim);
    expect(sim.interactions.lookout).toBe(false);
    press(sim);
    matchMail(sim);
    expect(mailState(sim)?.stage).toBe('market');
    follow(sim, 9, () => !!sim.interactions.prompt()?.includes('Press F'));
    press(sim, 'enterExit');
    expect(sim.player.vehicle).toBe(car);
  });

  it('walks to the tram and returns to the same car after Vic’s choice ends tracking', () => {
    const sim = start('base', true);
    const car = sim.spawnVehicle('sedan', -3469.76, -649, Math.PI / 2);
    arrive(sim, { x: -3469.5, z: -650.65 });
    press(sim, 'enterExit');
    expect(sim.player.vehicle).toBe(car);
    press(sim, 'enterExit');
    follow(sim, 8, () => sim.interactions.current()?.id === 'skyTram_0');
    press(sim);
    expect(sim.activities.job?.kind).toBe('skyTram');
    expect(car.persistent).toBe(true);
    step(sim, 64);
    expect(mailState(sim)?.stage).toBe('summit');
    arrive(sim, BIRD);
    press(sim);
    step(sim, 51);
    chooseEnding(sim, 'kept');
    step(sim, 1);
    expect(mailState(sim)).toMatchObject({ stage: 'kept', tracking: false });
    expect(sim.distToPlayer(car.pos.x, car.pos.z)).toBeGreaterThan(300);
    expect(car.persistent).toBe(true);
    ride(sim, 1);
    expect(car.removed).toBe(false);
    expect(car.persistent).toBe(false);
    arrive(sim, { x: -3469.5, z: -650.65 });
    press(sim, 'enterExit');
    expect(sim.player.vehicle).toBe(car);
  });

  it('leaves other waypoints untouched while the story is tracked', () => {
    const sim = start('launch');
    teleport(sim, -1855, -275);
    const path = () => gpsRoute(sim, -1897, -271, 0, true);
    const tracked = path();
    mailState(sim)!.tracking = false;
    expect(path()).toEqual(tracked);
  });
});

describe('Not One Postcard · temporary parking', () => {
  it('holds only for a tracked ascent with a car parked at the station, then releases it on leaving Kestrel', () => {
    const sim = start('base');
    const car = sim.spawnVehicle('sedan', -3469, -649, Math.PI / 2);
    sim.playerCtl.lastVehicle = car;
    trackMail(sim, false);
    ride(sim, 0);
    expect(car.persistent).toBe(false);
    trackMail(sim, true);
    ride(sim, 1);
    ride(sim, 0);
    expect(car.persistent).toBe(true);
    trackMail(sim, false);
    arrive(sim, BIRD);
    expect(car.persistent).toBe(true);
    arrive(sim, TESS);
    expect(car.persistent).toBe(false);
    const other = start('base');
    const away = other.spawnVehicle('sedan', -3469, -625, Math.PI / 2);
    other.playerCtl.lastVehicle = away;
    ride(other, 0);
    expect(away.persistent).toBe(false);
  });

  it.each(['base', 'lake'] as const)('keeps Kai’s truck during %s and restores its normal return home', (stage) => {
    const sim = start(stage, true);
    const home = spotOf(sim, 'home');
    arrive(sim, { x: home.x + 4, z: home.z });
    const truck = ownCar(sim)!;
    placeInCar(sim, truck);
    sim.playerCtl.lastVehicle = truck;
    truck.heading = Math.PI / 2;
    if (stage === 'base') {
      arrive(sim, { x: -3469.76, z: -649 });
      press(sim, 'enterExit');
      ride(sim, 0);
      arrive(sim, BIRD);
    } else {
      // A hotel reload midway through the search leaves no launch prompt.
      mailState(sim)!.salvage = 3;
      arrive(sim, { x: -1855, z: -278 });
      press(sim, 'enterExit');
      arrive(sim, { x: -1878, z: -275 });
      arrive(sim, salvageTargets(sim.time, 3)[0]!);
      expect(mailState(sim)?.stage).toBe('scope');
    }
    expect(sim.distToPlayer(truck.pos.x, truck.pos.z)).toBeGreaterThan(250);
    step(sim, 1, input({ aimDir: { x: 0, y: 0, z: -1 } }));
    expect(ownCar(sim)).toBe(truck);
    if (stage === 'base') ride(sim, 1);
    else arrive(sim, LAKE_START);
    expect(ownCar(sim)).toBe(truck);
    expect(truck.persistent).toBe(true);
    arrive(sim, TESS);
    expect(ownCar(sim)).toBeNull();
    arrive(sim, { x: home.x + 4, z: home.z + 18 });
    expect(ownCar(sim)).not.toBeNull();
    expect(ownCar(sim)).not.toBe(truck);
  });
});
