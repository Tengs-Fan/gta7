// Chapter 2 missions, each driven through by a headless bot, and each of their fail conditions.

import { shopsOf } from '../../src/sim/shops';
import { dinerStop, PIE } from '../../src/sim/missions/runners';
import { diner, envelopes, helpTeo, payForThePie, runner, rushStops, stopTheBus } from './rush_hour_bot';
import { describe, expect, it } from 'vitest';
import type { Vehicle } from '../../src/sim/entities';
import { besideLane, chapter2Spots, type LaneSpot } from '../../src/sim/missions/spots';
import {
  HOTEL_FALLS, HOTEL_RADIUS, LAST_CALL_STARS, RAM_DISABLED, RAM_ESCAPE_DIST, RAM_SPAWN_FAR, RAM_SPAWN_NEAR, RAM_TARGETS, SHOWROOM_CONDITION, TAIL_LOST_DIST, TAIL_SPOT_DIST, VERA_MISSIONS, WAVES,
} from '../../src/sim/missions/vera';
import type { Sim } from '../../src/sim/sim';
import { COUNTY_JUNCTIONS, PASS_Z } from '../../src/world/country';
import { SHERIFF_COLOR } from '../../src/sim/specs';
import { rectCentre } from '../../src/world/frame';
import { aimAt, input, step, teleport } from './helpers';
import { active, enterVehicle, gunner, objectiveIs, parkAt, startAtMarker, stepUntil, storySim } from './story2_helpers';

const reward = (id: string) => VERA_MISSIONS.find((d) => d.id === id)!.reward;

/** Big cards shown (text: sub), from now on. */
function cards(sim: Sim): string[] {
  const out: string[] = [];
  sim.events.on('big', (e) => out.push(`${e.text}: ${e.sub}`));
  return out;
}

function failedWith(sim: Sim, shown: string[], reason: RegExp, id: string): void {
  expect(sim.missions.active).toBeNull();
  expect(sim.progress.missionsDone).not.toContain(id);
  const failed = shown.find((c) => c.startsWith('MISSION FAILED'));
  expect(failed, shown.join(' | ')).toMatch(reason);
}

/** Passed, paid `amount` exactly once, marked done once, autosaved, and the next one offered. */
function expectPassed(sim: Sim, id: string, money0: number, amount: number, saves: () => number): void {
  stepUntil(sim, () => sim.missions.active === null, 30);
  expect(sim.progress.missionsDone.filter((m) => m === id)).toEqual([id]);
  expect(sim.progress.money).toBe(money0 + amount);
  expect(saves()).toBeGreaterThanOrEqual(1);
  // Re-entering the marker area pays nothing more.
  const poi = chapter2Spots(sim.world).vera;
  if (sim.player.vehicle) sim.playerCtl.ejectPlayer(true);
  teleport(sim, poi.x, poi.z);
  step(sim, 0.5);
  sim.update(1 / 60, input({ interact: true }));
  step(sim, 0.5);
  if (sim.missions.active) sim.missions.abandon();
  step(sim, 0.2);
  expect(sim.progress.money).toBe(money0 + amount);
  expect(sim.progress.missionsDone.filter((m) => m === id)).toEqual([id]);
}

function autosaves(sim: Sim): () => number {
  let n = 0;
  sim.events.on('saveRequested', (e) => {
    if (e.poi === 'auto') n++;
  });
  return () => n;
}

/** Shadow Play's bot: keeps the player's car on the courier's own path, `gap` m behind him. */
function tailBot(sim: Sim, courier: Vehicle, gap = 35): () => void {
  const trail: Array<{ x: number; z: number; h: number }> = [];
  const fx = Math.sin(courier.heading);
  const fz = Math.cos(courier.heading);
  for (let k = 0; k <= gap; k++) trail.push({ x: courier.pos.x - fx * (gap - k), z: courier.pos.z - fz * (gap - k), h: courier.heading });
  parkAt(sim, trail[0]!.x, trail[0]!.z, courier.heading);
  return () => {
    const last = trail[trail.length - 1]!;
    if (Math.hypot(last.x - courier.pos.x, last.z - courier.pos.z) > 0.5) trail.push({ x: courier.pos.x, z: courier.pos.z, h: courier.heading });
    let acc = 0;
    for (let i = trail.length - 1; i > 0; i--) {
      acc += Math.hypot(trail[i]!.x - trail[i - 1]!.x, trail[i]!.z - trail[i - 1]!.z);
      if (acc >= gap) {
        const p = trail[i - 1]!;
        parkAt(sim, p.x, p.z, p.h);
        return;
      }
    }
  };
}

function startTail(sim: Sim): { courier: Vehicle; car: Vehicle } {
  startAtMarker(sim, 'shadow_play');
  stepUntil(sim, objectiveIs(sim, 'Tail the courier: take the Pipsqueak first'), 30);
  const m = active(sim);
  const car = m.vehicles[0]!;
  const courier = m.vehicles[1]!;
  // The courier is marked on the radar from the first objective.
  expect(m.markers.some((o) => o.vehicle === courier && o.label === 'Courier')).toBe(true);
  enterVehicle(sim, car);
  stepUntil(sim, objectiveIs(sim, /^Tail the courier \(stay/), 2);
  return { courier, car };
}

describe('1. Shadow Play (tail)', () => {
  it('a bot that keeps 35 m behind the courier passes it', () => {
    const sim = storySim('shadow_play');
    const money = sim.progress.money;
    const saves = autosaves(sim);
    const { courier } = startTail(sim);
    const bot = tailBot(sim, courier);
    let minD = Infinity;
    let maxD = 0;
    let checkpoint = -1;
    const t = stepUntil(sim, () => sim.missions.active?.won === true, 300, () => {
      bot();
      const p = sim.playerPos();
      const dd = Math.hypot(p.x - courier.pos.x, p.z - courier.pos.z);
      minD = Math.min(minD, dd);
      maxD = Math.max(maxD, dd);
      if (checkpoint < 0 && sim.missions.active?.checkpointReached === 1) checkpoint = sim.time;
    });
    console.log(`Shadow Play passed after ${t.toFixed(1)} s, distance ${minD.toFixed(1)}-${maxD.toFixed(1)} m, checkpoint at ${checkpoint.toFixed(1)} s`);
    expect(minD).toBeGreaterThan(TAIL_SPOT_DIST);
    expect(maxD).toBeLessThan(TAIL_LOST_DIST);
    expect(checkpoint).toBeGreaterThan(0);
    expectPassed(sim, 'shadow_play', money, reward('shadow_play'), saves);
  });

  it('fails as spotted when the player stays too close', () => {
    const sim = storySim('shadow_play');
    const shown = cards(sim);
    const { courier } = startTail(sim);
    stepUntil(sim, () => sim.missions.active === null, 20, () => {
      const fx = Math.sin(courier.heading);
      const fz = Math.cos(courier.heading);
      parkAt(sim, courier.pos.x - fx * 8, courier.pos.z - fz * 8, courier.heading);
    });
    failedWith(sim, shown, /spotted/, 'shadow_play');
    console.log('spotted case:', shown.filter((c) => c.startsWith('MISSION FAILED')));
  });

  it('fails as lost when the player falls too far behind', () => {
    const sim = storySim('shadow_play');
    const shown = cards(sim);
    startTail(sim);
    // The player stays put at the hotel while the courier drives off.
    stepUntil(sim, () => sim.missions.active === null, 120);
    failedWith(sim, shown, /lost/, 'shadow_play');
    console.log('lost case:', shown.filter((c) => c.startsWith('MISSION FAILED')));
  });
});

function defendBot(sim: Sim): () => ReturnType<typeof input> {
  return gunner(sim, () => (sim.missions.active?.characters ?? []).filter((c) => c.role === 'gang'));
}

describe('2. Room Service (defend)', () => {
  it('a bot holding the entrance beats every wave, the counter advancing', () => {
    const sim = storySim('room_service');
    const money = sim.progress.money;
    const saves = autosaves(sim);
    startAtMarker(sim, 'room_service');
    stepUntil(sim, objectiveIs(sim, `Defend the hotel entrance (wave 1/${WAVES.length})`), 30);
    const m = active(sim);
    const bot = defendBot(sim);
    const log: string[] = [];
    let counter = '';
    const waves = new Set<string>();
    stepUntil(sim, () => m.won, 300, () => {
      if (m.counter && m.counter !== counter) {
        counter = m.counter;
        log.push(`${m.time.toFixed(1)} s ${counter}`);
        const w = /^WAVE (\d)\/\d - (\d) LEFT/.exec(counter);
        if (w) waves.add(w[1]!);
        // Every attacker of the wave is hostile and on his way in.
        if (w && Number(w[2]) === WAVES[Number(w[1]) - 1]) expect(m.characters.filter((c) => c.alive && c.role === 'gang' && !c.removed).length).toBe(WAVES[Number(w[1]) - 1]);
      }
      return bot();
    });
    console.log(`Room Service waves:\n${log.join('\n')}`);
    expect([...waves]).toEqual(['1', '2', '3']);
    expectPassed(sim, 'room_service', money, reward('room_service'), saves);
  });

  it('attackers march on the entrance, and the hotel falls when the player leaves it to them', () => {
    const sim = storySim('room_service');
    const shown = cards(sim);
    const hotel = chapter2Spots(sim.world).vera;
    startAtMarker(sim, 'room_service');
    stepUntil(sim, objectiveIs(sim, /^Defend the hotel entrance/), 30);
    const m = active(sim);
    const d0 = Math.min(...m.characters.map((c) => Math.hypot(c.pos.x - hotel.x, c.pos.z - hotel.z)));
    // The player walks away down the street.
    const away = sim.roads.node(9, 9);
    teleport(sim, away.x + 8, away.z + 8);
    let closest = d0;
    stepUntil(sim, () => sim.missions.active === null, 120, () => {
      closest = Math.min(closest, ...m.characters.filter((c) => c.alive).map((c) => Math.hypot(c.pos.x - hotel.x, c.pos.z - hotel.z)));
    });
    console.log(`attackers from ${d0.toFixed(1)} m to ${closest.toFixed(1)} m of the door; ${shown.filter((c) => c.startsWith('MISSION FAILED'))}`);
    expect(closest).toBeLessThan(HOTEL_RADIUS);
    expect(m.time).toBeGreaterThan(HOTEL_FALLS);
    failedWith(sim, shown, /took the hotel/, 'room_service');
  });

  it('fails as WASTED when the player dies', () => {
    const sim = storySim('room_service', { god: false });
    const shown = cards(sim);
    startAtMarker(sim, 'room_service');
    stepUntil(sim, objectiveIs(sim, /^Defend the hotel entrance/), 30);
    sim.combat.damageCharacter(sim.player, 999, null, 'fall', 0, -1, 0);
    step(sim, 0.3);
    failedWith(sim, shown, /wasted/, 'room_service');
  });
});

function startShowroom(sim: Sim): Vehicle {
  startAtMarker(sim, 'showroom');
  stepUntil(sim, objectiveIs(sim, 'Steal the yellow Nightjar GT'), 30);
  const m = active(sim);
  const car = m.vehicles[0]!;
  expect(car.kind).toBe('sports');
  expect(car.color).toBe(0xf1c40f);
  expect(m.markers.some((o) => o.vehicle === car && o.label === 'Yellow Nightjar GT')).toBe(true);
  enterVehicle(sim, car);
  stepUntil(sim, objectiveIs(sim, /^Deliver the yellow Nightjar GT to Hotel Salgado \(below 70% the buyer pays half\)/), 3);
  step(sim, 0.1);
  expect(m.counter).toMatch(/^NIGHTJAR CONDITION \d+%$/);
  return car;
}

describe('3. Showroom Condition (steal and deliver)', () => {
  const deliver = (sim: Sim) => {
    const s = chapter2Spots(sim.world);
    parkAt(sim, s.curb.x, s.curb.z, s.curb.heading);
  };

  it('delivered in good condition, it pays in full', () => {
    const sim = storySim('showroom');
    const money = sim.progress.money;
    const saves = autosaves(sim);
    const car = startShowroom(sim);
    // Scraped on the way, still above the line.
    car.health = car.spec.health * 0.85;
    step(sim, 0.1);
    expect(active(sim).counter).toBe('NIGHTJAR CONDITION 85%');
    deliver(sim);
    console.log(`full: condition ${car.condition.toFixed(2)} at delivery`);
    expectPassed(sim, 'showroom', money, reward('showroom'), saves);
  });

  it('delivered below the line, the buyer pays half', () => {
    const sim = storySim('showroom');
    const money = sim.progress.money;
    const saves = autosaves(sim);
    const car = startShowroom(sim);
    car.health = car.spec.health * (SHOWROOM_CONDITION - 0.15);
    deliver(sim);
    console.log(`half: condition ${car.condition.toFixed(2)} at delivery`);
    expectPassed(sim, 'showroom', money, Math.round(reward('showroom') / 2), saves);
  });

  it('destroyed, it fails', () => {
    const sim = storySim('showroom');
    const shown = cards(sim);
    const car = startShowroom(sim);
    sim.combat.explodeVehicle(car);
    step(sim, 0.5);
    failedWith(sim, shown, /destroyed/, 'showroom');
  });
});

/** Off the Road's bot: every `every` frames, the truck hits the target from behind at 12 m/s over its speed. */
function ramBot(sim: Sim, target: () => Vehicle, every = 40): () => void {
  let f = 0;
  return () => {
    if (++f % every !== 0) return;
    const t = target();
    const truck = sim.player.vehicle!;
    const fx = Math.sin(t.heading);
    const fz = Math.cos(t.heading);
    const back = t.halfL + truck.halfL + 1.5;
    parkAt(sim, t.pos.x - fx * back, t.pos.z - fz * back, t.heading);
    truck.vel.x = t.vel.x + fx * 12;
    truck.vel.z = t.vel.z + fz * 12;
  };
}

function startRam(sim: Sim): void {
  startAtMarker(sim, 'off_the_road');
  stepUntil(sim, objectiveIs(sim, 'Get in the Dustrunner'), 30);
  const m = active(sim);
  expect(m.vehicles[0]!.kind).toBe('pickup');
  enterVehicle(sim, m.vehicles[0]!);
  // The drive out: put down on the highway where the marker is.
  stepUntil(sim, objectiveIs(sim, /^Drive out to the Collines Highway/), 3);
  const meet = chapter2Spots(sim.world).highwayMeet;
  parkAt(sim, meet.x, meet.z, meet.heading);
  stepUntil(sim, onTarget(sim, 1), 3);
  expect(m.checkpointReached).toBe(1);
}

/** The objective names target `n`. */
const onTarget = (sim: Sim, n: number) => objectiveIs(sim, new RegExp(`(Ram|Intercept) .*\\(${n}/${RAM_TARGETS}\\)$`));

describe('4. Off the Road (chase and ram)', () => {
  it('a ramming bot puts both cars off the road; they flee, and take damage from every hit', () => {
    const sim = storySim('off_the_road');
    const money = sim.progress.money;
    const saves = autosaves(sim);
    startRam(sim);
    const m = active(sim);
    for (let i = 0; i < RAM_TARGETS; i++) {
      // (The second comes at once when the first chase ended on the open highway, as this one does.)
      stepUntil(sim, onTarget(sim, i + 1), 5);
      const target = m.vehicles[m.vehicles.length - 1]!;
      expect(m.markers.some((o) => o.vehicle === target)).toBe(true);
      // He starts on the highway, down the road and out of sight, coming the player's way.
      const lane = sim.roads.nearestLane(target.pos.x, target.pos.z, target.heading).lane;
      const p = sim.playerPos();
      const off = Math.hypot(target.pos.x - p.x, target.pos.z - p.z);
      expect(lane.line.name).toBe('Collines Highway');
      expect(off).toBeGreaterThan(RAM_SPAWN_NEAR - 10);
      expect(off).toBeLessThan(RAM_SPAWN_FAR + 10);
      expect((p.x - target.pos.x) * lane.dx + (p.z - target.pos.z) * lane.dz).toBeGreaterThan(0);
      const health: number[] = [];
      let fled = false;
      const bot = ramBot(sim, () => target);
      let f = 0;
      stepUntil(sim, () => !m.markers.some((o) => o.vehicle === target), 120, () => {
        bot();
        fled ||= target.ai?.policy === 'flee';
        if (++f % 40 === 0) health.push(Math.round(target.condition * 100));
      });
      console.log(`target ${i + 1} condition over time: ${health.join(' ')}%`);
      expect(fled).toBe(true);
      expect(target.condition).toBeLessThanOrEqual(RAM_DISABLED);
      expect(health.some((h, k) => k > 0 && h < health[k - 1]!)).toBe(true);
    }
    expectPassed(sim, 'off_the_road', money, reward('off_the_road'), saves);
  });

  it('fails as escaped when the target gets too far away', () => {
    const sim = storySim('off_the_road');
    const shown = cards(sim);
    startRam(sim);
    const m = active(sim);
    const target = m.vehicles[m.vehicles.length - 1]!;
    const fx = target.pos.x - sim.playerPos().x;
    const fz = target.pos.z - sim.playerPos().z;
    const l = Math.hypot(fx, fz);
    // Unseen yet, the car has the whole stretch it starts down before it counts as gone; the counter says how far it is.
    step(sim, 0.1);
    expect(m.counter).toMatch(/^TARGET 100% - \d+ m$/);
    const keep = () => {
      parkAt(sim, target.pos.x - (fx / l) * (RAM_SPAWN_FAR + 90), target.pos.z - (fz / l) * (RAM_SPAWN_FAR + 90));
      return input();
    };
    step(sim, 1, keep);
    expect(m.counter).toMatch(/GETTING AWAY$/);
    stepUntil(sim, () => sim.missions.active === null, 10, keep);
    failedWith(sim, shown, /escaped/, 'off_the_road');
  });

  it('a car that has seen him gets away at RAM_ESCAPE_DIST, not before', () => {
    const sim = storySim('off_the_road');
    const shown = cards(sim);
    startRam(sim);
    const m = active(sim);
    const target = m.vehicles[m.vehicles.length - 1]!;
    parkAt(sim, target.pos.x + 8, target.pos.z + 8);
    stepUntil(sim, () => target.ai?.policy === 'flee', 2);
    // Held at a distance from it (the truck floats along with it, over whatever is there).
    const keep = (d: number) => () => {
      parkAt(sim, target.pos.x + d, target.pos.z);
      return input();
    };
    step(sim, 8, keep(RAM_ESCAPE_DIST - 40));
    expect(sim.missions.active).toBe(m);
    expect(m.counter).toMatch(/GETTING AWAY$/);
    stepUntil(sim, () => sim.missions.active === null, 8, keep(RAM_ESCAPE_DIST + 40));
    failedWith(sim, shown, /escaped/, 'off_the_road');
  });

  it('pulled up beside the highway for the first car, he is sent onto it, for the first car', () => {
    const sim = storySim('off_the_road');
    startAtMarker(sim, 'off_the_road');
    stepUntil(sim, objectiveIs(sim, 'Get in the Dustrunner'), 30);
    enterVehicle(sim, active(sim).vehicles[0]!);
    stepUntil(sim, objectiveIs(sim, /^Drive out/), 3);
    const { highwayMeet: meet } = chapter2Spots(sim.world);
    // Inside the marker, more than 10 m off any lane of it.
    const [x, z] = [meet.x, meet.z + 21];
    expect(sim.roads.nearestLane(x, z).dist).toBeGreaterThan(10);
    parkAt(sim, x, z);
    stepUntil(sim, objectiveIs(sim, 'Get on the Collines Highway: the first car is coming'), 3);
    parkAt(sim, meet.x, meet.z, meet.heading);
    stepUntil(sim, onTarget(sim, 1), 3);
  });
});

describe('5. Rush Hour (three runners in trouble)', () => {
  function startRush(sim: Sim): void {
    startAtMarker(sim, 'rush_hour');
    stepUntil(sim, objectiveIs(sim, 'Get in the Thunderhoof'), 30);
    enterVehicle(sim, active(sim).vehicles[0]!);
    stepUntil(sim, objectiveIs(sim, 'Find Teo'), 3);
  }

  it('Teo is got out of his fight, the pie paid for and the bus stopped, and the envelopes are home in time', () => {
    const sim = storySim('rush_hour');
    const money = sim.progress.money;
    const saves = autosaves(sim);
    startRush(sim);
    const m = active(sim);
    expect(m.timer?.label).toBe('RUSH HOUR');
    const left = () => (m.timer ? (m.timer.endsAt - sim.time).toFixed(1) : 'done');
    const at = rushStops(sim);
    const log: string[] = [`start: ${left()} s on the clock`];
    // A drive of about 25 s to each.
    step(sim, 25);
    parkAt(sim, at.teo.x, at.teo.z, at.teo.heading);
    log.push(`Teo helped in ${helpTeo(sim).toFixed(1)} s, ${left()} s left`);
    step(sim, 25);
    const kerb = dinerStop(sim.world);
    parkAt(sim, kerb.x, kerb.z, kerb.heading);
    log.push(`the pie paid in ${payForThePie(sim).toFixed(1)} s, ${left()} s left`);
    expect(sim.progress.money).toBe(money - PIE);
    expect(m.checkpointReached).toBe(1);
    step(sim, 25);
    log.push(`the bus stopped in ${stopTheBus(sim).toFixed(1)} s, ${left()} s left`);
    step(sim, 25);
    parkAt(sim, at.home.x, at.home.z, at.home.heading);
    step(sim, 0.2);
    console.log(`Rush Hour:\n${log.join('\n')}`);
    expectPassed(sim, 'rush_hour', money - PIE, reward('rush_hour'), saves);
  });

  it('Teo comes to no harm while nobody helps him, and a gun shown to the two is enough', () => {
    const sim = storySim('rush_hour');
    startRush(sim);
    const at = rushStops(sim);
    parkAt(sim, at.teo.x, at.teo.z, at.teo.heading);
    step(sim, 12);
    const teo = runner(sim, 'teo')!;
    expect(teo.alive).toBe(true);
    expect(envelopes(sim)).toBe(0);
    sim.playerCtl.ejectPlayer(true);
    sim.player.inventory.give('pistol', 20);
    sim.player.inventory.current = 'pistol';
    stepUntil(sim, () => envelopes(sim) === 1, 15, () => aimAt(sim, { x: teo.pos.x, y: teo.pos.y + 1.2, z: teo.pos.z }, { aim: true }));
    expect(active(sim).characters.filter((c) => c.role === 'gang').every((c) => c.alive && c.brain!.mode === 'flee')).toBe(true);
  });

  it('Marisol keeps her stool until the pie is paid for, and leaves nothing behind in the diner', () => {
    const sim = storySim('rush_hour');
    startRush(sim);
    const at = rushStops(sim);
    parkAt(sim, at.teo.x, at.teo.z, at.teo.heading);
    helpTeo(sim);
    const kerb = dinerStop(sim.world);
    parkAt(sim, kerb.x, kerb.z, kerb.heading);
    step(sim, 6);
    const m = runner(sim, 'marisol')!;
    expect(m.sit).toBe(1);
    expect(diner(sim).contains(m.pos.x, m.pos.z)).toBe(true);
    payForThePie(sim);
    expect(m.sit).toBe(0);
    expect(shopsOf(sim)[diner(sim).index]!.kept).toBeNull();
  });

  it('the bus gets in by itself, and he who waits at the end of its line has his envelope there', () => {
    const sim = storySim('rush_hour');
    startRush(sim);
    const at = rushStops(sim);
    parkAt(sim, at.teo.x, at.teo.z, at.teo.heading);
    helpTeo(sim);
    const kerb = dinerStop(sim.world);
    parkAt(sim, kerb.x, kerb.z, kerb.heading);
    payForThePie(sim);
    active(sim).timer!.endsAt += 300;
    // (Within sight of the bus, off its way; then the same at the end of its line.)
    const by = (p: LaneSpot) => besideLane(sim.world, p, 6.5);
    parkAt(sim, by(at.bus).x, by(at.bus).z);
    step(sim, 2);
    parkAt(sim, by(at.busEnd).x, by(at.busEnd).z);
    const t = stepUntil(sim, () => active(sim).counter === null, 200);
    console.log(`Rush Hour: the bus was in after ${t.toFixed(0)} s`);
  });

  it('a runner who still has his envelope stays, however far off he drives meanwhile', () => {
    const sim = storySim('rush_hour');
    startRush(sim);
    const at = rushStops(sim);
    parkAt(sim, at.teo.x, at.teo.z, at.teo.heading);
    step(sim, 2);
    const teo = runner(sim, 'teo')!;
    const { x, z } = sim.world.layout.pois.reduce((a, b) => (Math.hypot(b.x - teo.pos.x, b.z - teo.pos.z) > Math.hypot(a.x - teo.pos.x, a.z - teo.pos.z) ? b : a));
    teleport(sim, x, z);
    step(sim, 3);
    expect(sim.distToPlayer(teo.pos.x, teo.pos.z)).toBeGreaterThan(400);
    expect(teo.removed).toBe(false);
  });

  it('a runner who cannot get to him, for a wall between them, has him sent over', () => {
    const sim = storySim('rush_hour');
    startRush(sim);
    const at = rushStops(sim);
    parkAt(sim, at.teo.x, at.teo.z, at.teo.heading);
    step(sim, 2);
    const teo = () => runner(sim, 'teo')!;
    sim.playerCtl.ejectPlayer(true);
    sim.player.inventory.give('pistol', 20);
    sim.player.inventory.current = 'pistol';
    stepUntil(sim, objectiveIs(sim, 'Wait for Teo'), 20, () => aimAt(sim, { x: teo().pos.x, y: teo().pos.y + 1.2, z: teo().pos.z }, { aim: true }));
    // Behind the house next to him, straight through its middle.
    const { x, z } = teo().pos;
    const houses = sim.world.layout.buildings.map((b) => rectCentre(b.frame, b.rect)).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
    const mid = houses[0]!;
    let k = 1;
    while (!sim.world.isFree(x + (mid.x - x) * k, z + (mid.z - z) * k, 0.6)) k += 0.05;
    teleport(sim, x + (mid.x - x) * k, z + (mid.z - z) * k);
    stepUntil(sim, objectiveIs(sim, 'Go to Teo'), 25);
    teleport(sim, teo().pos.x + 1.5, teo().pos.z);
    stepUntil(sim, () => envelopes(sim) === 1, 15);
  });

  it('the clock running out costs half the pay, not the job', () => {
    const sim = storySim('rush_hour');
    const money = sim.progress.money;
    const saves = autosaves(sim);
    startRush(sim);
    const m = active(sim);
    const at = rushStops(sim);
    parkAt(sim, at.teo.x, at.teo.z, at.teo.heading);
    helpTeo(sim);
    step(sim, m.timer!.endsAt - sim.time + 0.1);
    expect(sim.missions.active).toBe(m);
    expect(m.timer).toBeNull();
    const kerb = dinerStop(sim.world);
    parkAt(sim, kerb.x, kerb.z, kerb.heading);
    payForThePie(sim);
    stopTheBus(sim);
    parkAt(sim, at.home.x, at.home.z, at.home.heading);
    step(sim, 0.2);
    expectPassed(sim, 'rush_hour', money - PIE, reward('rush_hour') / 2, saves);
  });
});

describe('6. Last Call (finale)', () => {
  function toTheBox(sim: Sim): void {
    startAtMarker(sim, 'last_call');
    stepUntil(sim, objectiveIs(sim, 'Steal the evidence box from the SAPD impound lot'), 30);
    const ev = chapter2Spots(sim.world).evidence;
    teleport(sim, ev.x, ev.z);
    stepUntil(sim, objectiveIs(sim, /^Get to Vera's Thunderhoof/), 3);
  }

  it('the job brings 3 stars, held until the valley, and the getaway is losing them there', () => {
    const sim = storySim('last_call');
    const money = sim.progress.money;
    const saves = autosaves(sim);
    sim.missions.noBust = true;
    const timeline: string[] = [];
    let level = -1;
    sim.events.on('wanted', () => {
      if (sim.wanted.level !== level) timeline.push(`${active(sim).time.toFixed(1)} s: ${(level = sim.wanted.level)}★ (${sim.missions.active?.objectiveText})`);
    });
    toTheBox(sim);
    expect(sim.wanted.level).toBeGreaterThanOrEqual(LAST_CALL_STARS);
    // CHILLOUT (wanted.clear) cannot drop it while the job holds it.
    sim.wanted.clear();
    expect(sim.wanted.level).toBeGreaterThanOrEqual(LAST_CALL_STARS);
    enterVehicle(sim, active(sim).vehicles.find((v) => v.kind === 'muscle')!);
    stepUntil(sim, objectiveIs(sim, /^Break out to Les Collines Valley/), 3);
    expect(active(sim).checkpointReached).toBe(1);
    // Nobody after him and nobody who can see him, far longer than losing three stars takes: the alarm holds them.
    sim.police.dismissAll();
    const far = sim.roads.node(9, 9);
    parkAt(sim, far.x + 12, far.z + 12);
    step(sim, 90, () => {
      sim.police.dismissAll();
      return input();
    });
    expect(sim.wanted.level).toBe(LAST_CALL_STARS);
    // Short of the pass's west end the pin holds; through it, it is gone, and the clock starts from there.
    const { passMouth } = chapter2Spots(sim.world);
    parkAt(sim, passMouth.x + 130, passMouth.z, passMouth.heading);
    step(sim, 0.2);
    expect(sim.wanted.floor).toBe(LAST_CALL_STARS);
    parkAt(sim, passMouth.x, passMouth.z, passMouth.heading);
    step(sim, 0.2);
    expect(sim.wanted.floor).toBe(0);
    expect(sim.wanted.level).toBe(LAST_CALL_STARS);
    expect(sim.wanted.evadeProgress()).toBeLessThan(0.1);
    expect(active(sim).checkpointReached).toBe(3);
    expect(active(sim).objectiveText).toBe('Lose the cops in Les Collines Valley');
    expect(active(sim).won).toBe(false);
    const said: string[] = [];
    sim.events.on('subtitle', (e) => said.push(`${e.speaker}: ${e.text}`));
    sim.police.dismissAll();
    parkAt(sim, -1990, -520);
    stepUntil(sim, () => sim.wanted.level === 0, 150);
    // Nobody behind him: down to the lake, where the three of them wait, in the evening.
    stepUntil(sim, objectiveIs(sim, 'Drive down to the dock on Lake Collines'), 5);
    expect(active(sim).checkpointReached).toBe(4);
    expect(active(sim).won).toBe(false);
    const { lake } = chapter2Spots(sim.world);
    parkAt(sim, lake.x, lake.z);
    stepUntil(sim, () => !!sim.missions.scene, 5);
    const scene = sim.missions.scene!;
    expect(scene.contact.contact).toBe('vera');
    expect(scene.guests.map((g) => g.c.contact)).toEqual(['lou', 'dex']);
    expect(sim.clock.hours).toBeGreaterThan(17.5);
    expect(sim.clock.hours).toBeLessThan(19);
    let page = 0;
    stepUntil(sim, () => !sim.missions.scene, 50, () => {
      if (scene.contact.talk?.gives === 'page') page++;
      return input();
    });
    expect(page).toBeGreaterThan(60);
    // Nobody in this save let Benny go.
    expect(said.some((t) => /There is a line through his name/.test(t))).toBe(true);
    expect(said.some((t) => /^Benny/.test(t))).toBe(false);
    console.log(`Last Call wanted timeline:\n${timeline.join('\n')}`);
    expect(timeline.some((l) => /: [345]★/.test(l))).toBe(true);
    expectPassed(sim, 'last_call', money, reward('last_call'), saves);
    // (The Lakefront's own job waits for as long as he likes, and the third chapter begins.)
    expect(sim.missions.offers().map((d) => d.id).filter((id) => id !== 'angels_share' && id !== 'light_goods')).toEqual([]);
  });

  it('the sheriff closes the pass ahead of him, and the roadblock stands until he gets there', () => {
    const sim = storySim('last_call');
    sim.streetCrime.roadblocks = true;
    sim.missions.noBust = true;
    toTheBox(sim);
    enterVehicle(sim, active(sim).vehicles.find((v) => v.kind === 'muscle')!);
    stepUntil(sim, objectiveIs(sim, /^Break out/), 3);
    let told = 0;
    sim.events.on('message', (e) => {
      if (/^The sheriff has closed Coyote Pass/.test(e.text)) told++;
    });
    // Down the highway's west leg to the Coyote T at 30 m/s.
    const [tx, tz] = COUNTY_JUNCTIONS.coyote;
    const lane = sim.roads.nearestLane(tx, tz - 60, 0).lane;
    let z = tz - 330;
    stepUntil(sim, () => z >= tz - 20, 30, () => {
      z += 0.5;
      parkAt(sim, lane.sx, z, 0);
      sim.player.vehicle!.vel.z = 30;
    });
    expect(told).toBe(1);
    const inCut = sim.roadblocks.roadblocks.filter((rb) => rb.removedAt < 0 && Math.abs(rb.z - PASS_Z) < 3 && rb.x < tx && rb.x > -1560);
    expect(inCut.length).toBe(1);
    expect(inCut[0]!.cars.every((v) => !v.removed && v.color === SHERIFF_COLOR)).toBe(true);
    expect(inCut[0]!.strip!.removed).toBe(false);
  });

  it('starts police in the valley only behind him, on the way in, and gives them back however it ends', () => {
    const sim = storySim('last_call', { god: false });
    expect(sim.police.passOnly).toBe(false);
    toTheBox(sim);
    expect(sim.police.passOnly).toBe(true);
    sim.missions.abandon();
    step(sim, 0.1);
    expect(sim.police.passOnly).toBe(false);
    expect(sim.wanted.floor).toBe(0);
    // A chase deep in the valley starts its units there in free roam, and not while the job holds them to the pass.
    sim.wanted.setLevel(0);
    teleport(sim, -2100, -470);
    const started = () => {
      let n = 0;
      for (let k = 0; k < 20; k++) {
        const v = sim.police.spawnUnit('police', true);
        if (!v) continue;
        n++;
        sim.removeVehicle(v);
      }
      return n;
    };
    sim.wanted.setLevel(3);
    expect(started()).toBeGreaterThan(0);
    sim.police.passOnly = true;
    expect(started()).toBe(0);
  });

  it('fails as BUSTED with the usual bill', () => {
    const sim = storySim('last_call', { god: false });
    const shown = cards(sim);
    toTheBox(sim);
    sim.bustPlayer();
    step(sim, 0.3);
    failedWith(sim, shown, /busted/, 'last_call');
    expect(sim.wanted.floor).toBe(0);
    expect(shown).toContainEqual(expect.stringMatching(/^BUSTED/));
  });

  it('fails as WASTED', () => {
    const sim = storySim('last_call', { god: false });
    const shown = cards(sim);
    toTheBox(sim);
    sim.combat.damageCharacter(sim.player, 999, null, 'fall', 0, -1, 0);
    step(sim, 0.3);
    failedWith(sim, shown, /wasted/, 'last_call');
    expect(shown).toContainEqual(expect.stringMatching(/^WASTED/));
  });
});
