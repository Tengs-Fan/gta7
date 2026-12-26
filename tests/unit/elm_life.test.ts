import { describe, expect, it } from 'vitest';
import { wrapAngle, type V2 } from '../../src/core/math';
import type { Character } from '../../src/sim/entities';
import { MOST } from '../../src/sim/pavements';
import { Sim, type SimOptions } from '../../src/sim/sim';
import { localX, localZ, toWorld, type Frame } from '../../src/world/frame';
import { aimAt, placeInCar, step, teleport, world } from './helpers';

const city = world();
const kitchen = city.eastElm.get('358:N:1')!.frame;
const tv = city.eastElm.get('358:N:0')!.frame;
const distance = (a: V2, b: V2) => Math.hypot(a.x - b.x, a.z - b.z);
const crew = (s: Sim) => s.characters.filter(c => !c.removed && c.alive && c.brain?.elmJob);
const jobs = (s: Sim) => crew(s).map(c => c.brain!.elmJob!).sort();

function visit(startHour: number, frame: Frame = tv, z = 3.5, opts: SimOptions = {}, density = 1) {
  const sim = new Sim({ world: city, ambient: true, streetCrime: true, police: false, startHour, seed: 7, ...opts });
  sim.clock.rate = 0;
  sim.peds.density = density;
  const pos = toWorld(frame, 0, z);
  teleport(sim, pos.x, pos.z);
  const look = aimAt(sim, { x: frame.x, y: 1.35, z: frame.z });
  Object.assign(sim.cam, look.aimOrigin);
  Object.assign(sim.camDir, look.aimDir);
  sim.populate();
  return { sim, look };
}

function checkPost(c: Character, frame: Frame, x: number, z: number): void {
  expect(localX(frame, c.pos.x, c.pos.z)).toBeCloseTo(x, 1);
  expect(localZ(frame, c.pos.x, c.pos.z)).toBeCloseTo(z, 1);
  expect(city.isFree(c.pos.x, c.pos.z, c.radius)).toBe(true);
  expect(localZ(frame, c.pos.x, c.pos.z) + c.radius).toBeLessThan(2);
  expect(c.owner).toBe('ped');
  expect(c.brain?.elm).toBeUndefined();
}

describe('The kitchen and the TV shop on East Elm', () => {
  it('keeps both workers by their counters and the afternoon footpath and soup prompt clear', () => {
    const { sim, look } = visit(14, kitchen, 1.45);
    step(sim, 0.5, look);
    const service = sim.peds.elm!;
    const jo = service.cook!;
    const tech = crew(sim).find(c => c.brain?.elmJob === 'tech')!;
    expect(jobs(sim)).toEqual(['cook', 'tech']);
    expect(jo.woman).toBe(true);
    checkPost(jo, kitchen, -2.33, 0.73);
    checkPost(tech, tv, -1.37, 1.31);
    expect(wrapAngle(tech.heading - tv.rot)).toBeCloseTo(Math.atan2(-0.23, -0.66), 2);
    for (const c of crew(sim)) {
      expect(sim.peds.life.isElmResident(c)).toBe(true);
      for (const m of sim.interactions.markers) expect(distance(c.pos, m)).toBeGreaterThan(m.radius + c.radius);
    }
    const marker = sim.interactions.current()!;
    expect(marker.kind).toBe('kitchen');
    sim.player.health = 18;
    expect(sim.interactions.prompt()).toMatch(/free hot meal/i);
    sim.interactions.interact();
    expect(sim.player.health).toBe(58);
    service.serve(3.8);
    expect(jo.shopAct).toBe(3);
    expect(jo.regard).toBe(sim.player);
    expect(jo.brain!.waitTimer).toBe(2.1);
    step(sim, 2.25, look);
    expect(jo.brain!.waitTimer).toBe(0);
    expect(jo.brain!.modeTimer).toBeCloseTo(1.55);
    expect(jo.shopAct).toBe(3);
    step(sim, 2.6, look);
    expect(jo.shopAct).toBe(0);
    expect(wrapAngle(jo.heading - kitchen.rot)).toBeCloseTo(Math.atan2(1, 0.4), 2);
  });

  it('keeps the mechanic in view through supper and brings both guests down the sidewalk from out of sight', () => {
    const { sim, look } = visit(17.9);
    step(sim, 0.8, look);
    const tech = crew(sim).find(c => c.brain?.elmJob === 'tech')!;
    const seen = new Map<Character, V2>(crew(sim).map(c => [c, { ...c.pos }]));
    sim.clock.set(18);
    let longest = 0, blocked = false;
    for (let frame = 0; frame < 14 * 60; frame++) {
      sim.update(1 / 60, look);
      for (const c of crew(sim)) {
        const last = seen.get(c);
        if (last) longest = Math.max(longest, distance(c.pos, last));
        else {
          expect(c.brain?.elmJob).toBe('neighbour');
          expect(c.brain!.phase).toBe(0);
          expect(sim.isVisible(c.pos.x, c.pos.y + 1, c.pos.z)).toBe(false);
        }
        if (!city.isFree(c.pos.x, c.pos.z, c.radius - 0.01) || city.isOnRoad(c.pos.x, c.pos.z)) blocked = true;
        seen.set(c, { ...c.pos });
      }
    }
    expect(blocked).toBe(false);
    expect(longest).toBeLessThan(0.12);
    expect(seen.size).toBe(4);
    expect(jobs(sim)).toEqual(['cook', 'diner', 'neighbour', 'neighbour']);
    expect(tech.brain?.elmJob).toBe('diner');
    checkPost(tech, tv, -0.93, 1.38);
    const supper = crew(sim).filter(c => c !== sim.peds.elm!.cook);
    const guests = supper.filter(c => c !== tech).sort((a, b) => localX(tv, a.pos.x, a.pos.z) - localX(tv, b.pos.x, b.pos.z));
    checkPost(guests[0]!, tv, -2.34, 1.33);
    checkPost(guests[1]!, tv, 1.24, 0.73);
    for (const c of supper) {
      expect(c.brain?.mode).toBe('chat');
      expect(c.brain?.group).toBe(tech.brain!.group);
      expect(supper).toContain(c.regard);
      expect(c.regard).not.toBe(c);
    }
    sim.weather.override('rain', 0);
    step(sim, 1, look);
    expect(crew(sim)).toHaveLength(4);
    sim.clock.set(20.5);
    step(sim, 4, look);
    expect(jobs(sim)).toEqual(['cook']);
    for (const c of supper) {
      expect(c.removed).toBe(false);
      expect(distance(c.pos, seen.get(c)!)).toBeGreaterThan(1);
    }
  });

  it('brings Jo in for opening time and lets her walk away at closing', () => {
    const { sim, look } = visit(5.9, kitchen, 1.45, { seed: 8 });
    expect(jobs(sim)).toEqual([]);
    sim.clock.set(6);
    step(sim, 0.6, look);
    const jo = crew(sim)[0]!;
    expect(jo.brain!.phase).toBe(0);
    expect(sim.peds.elm!.cook).toBeUndefined();
    step(sim, 12, look);
    expect(sim.peds.elm!.cook).toBe(jo);
    checkPost(jo, kitchen, -2.33, 0.73);
    sim.clock.set(23);
    step(sim, 3, look);
    expect(jobs(sim)).toEqual([]);
    expect(jo.removed).toBe(false);
    expect(distance(jo.pos, toWorld(kitchen, -2.33, 0.73))).toBeGreaterThan(1.5);
  });

  it('lets the street react to shots and never refills the table in sight after a scare', () => {
    const { sim, look } = visit(19, kitchen, 1.45);
    step(sim, 0.25, look);
    const cast = crew(sim);
    const jo = sim.peds.elm!.cook!;
    sim.peds.elm!.serve(5);
    sim.peds.onViolence(jo.pos.x, jo.pos.z, sim.player, 24);
    expect(sim.peds.elm!.cook).toBeUndefined();
    step(sim, 0.85, look);
    expect(jo.shopAct).toBe(0);
    for (const c of cast) {
      expect(['flee', 'cower']).toContain(c.brain!.mode);
      expect(sim.peds.life.isElmResident(c)).toBe(false);
    }
    sim.populate();
    step(sim, 1, look);
    expect(jobs(sim)).toEqual([]);
  });

  it('gets out around the kitchen counter when struck and returns only after another visit', () => {
    const { sim, look } = visit(19, kitchen, 1.45);
    const jo = sim.peds.elm!.cook!;
    const by = toWorld(kitchen, -2.33, 2.15);
    teleport(sim, by.x, by.z);
    sim.peds.onAttacked(jo, sim.player);
    step(sim, 3, look);
    expect(sim.peds.elm!.cook).toBeUndefined();
    expect(distance(jo.pos, kitchen)).toBeGreaterThan(4);
    sim.populate();
    expect(sim.peds.elm!.cook).toBeUndefined();
    teleport(sim, 0, 0);
    sim.populate();
    teleport(sim, kitchen.x, kitchen.z);
    sim.populate();
    const next = sim.peds.elm!.cook!;
    expect(next.id).not.toBe(jo.id);
    expect(next.appearance).toEqual(jo.appearance);
  });

  it('keeps the cast inside the crowd budget and releases the whole group for timed jobs', () => {
    const { sim, look } = visit(19, tv, 3.5, {}, 5);
    const people = () => sim.characters.filter(c => c.owner === 'ped' && !c.removed && !c.persistent && c.alive);
    expect(crew(sim)).toHaveLength(4);
    expect(people()).toHaveLength(MOST);
    for (let tick = 0; tick < 8; tick++) {
      sim.peds.updateStreaming(0.51);
      expect(people().length).toBeLessThanOrEqual(MOST);
      expect(crew(sim)).toHaveLength(4);
    }
    sim.peds.density = 1;
    Object.defineProperty(sim.traffic, 'onTheClock', { get: () => true });
    step(sim, 0.75, look);
    sim.peds.populate();
    expect(jobs(sim)).toEqual([]);
  });

  it('keeps the same shift if a driver goes a block past the kitchen and doubles back', () => {
    const { sim } = visit(19, tv, 8);
    const first = crew(sim).map(c => c.id);
    expect(first).toHaveLength(4);
    const v = sim.spawnVehicle('sedan', sim.player.pos.x, sim.player.pos.z, 0);
    placeInCar(sim, v);
    for (const direction of [1, -1]) {
      for (let x = direction > 0 ? 0 : 75; x >= 0 && x <= 75; x += 5 * direction) {
        const p = toWorld(tv, x, 8);
        teleport(sim, p.x, p.z);
        const look = aimAt(sim, { ...toWorld(tv, x + 15 * direction, 8), y: 1.6 });
        Object.assign(sim.cam, look.aimOrigin);
        Object.assign(sim.camDir, look.aimDir);
        v.vel.x = 20 * sim.camDir.x;
        v.vel.z = 20 * sim.camDir.z;
        sim.peds.updateStreaming(0.51);
      }
    }
    expect(crew(sim).map(c => c.id)).toEqual(first);
  });

  it('requires the single-player street simulation', () => {
    const room = visit(19, tv, 3.5, { multiplayer: true });
    expect(room.sim.peds.elm).toBeUndefined();
    for (const { sim, look } of [room, visit(19, tv, 3.5, { ambient: false }), visit(19, tv, 3.5, { streetCrime: false })]) {
      step(sim, 0.6, look);
      expect(jobs(sim)).toEqual([]);
    }
  });
});

describe('Coffee at the end of the counter', () => {
  function regular() {
    const { sim, look } = visit(14, kitchen, 13);
    const customer = sim.characters.find((c) => !c.removed && c.brain?.elm === 'coffee')!;
    const jo = sim.peds.elm!.cook!;
    const b = customer.brain!;
    const voices: string[] = [];
    sim.events.on('coffee', ({ speaker, line }) => voices.push(speaker.id + ' ' + line));
    return { sim, look, customer, jo, b, voices };
  }

  it.each([30, 60])('walks up empty handed, receives a cup from Jo and takes it back to the awning at %i Hz', (hz) => {
    const { sim, look, customer, jo, b, voices } = regular();
    const marker = sim.interactions.markers.find(m => m.kind === 'kitchen')!;
    const home = { ...customer.pos };
    if (hz === 30) sim.weather.override('rain', 0);
    let stride = 0, closest = Infinity, served = false, returned = false;
    for (let i = 0; i < hz * 18; i++) {
      const last = { ...customer.pos };
      step(sim, 1 / hz, look, 1 / hz);
      stride = Math.max(stride, distance(customer.pos, last));
      closest = Math.min(closest, distance(customer.pos, marker));
      if (b.coffee && !b.takeaway) expect(jo.brain!.coffee).toBe(b.coffee);
      if (b.takeaway && !served) {
        expect(jo.regard).toBe(customer);
        expect(customer.regard).toBe(jo);
        expect(distance(customer.pos, jo.pos)).toBeLessThan(1.1);
        expect(voices).toEqual([jo.id + ' coffee', customer.id + ' thanks']);
        served = true;
      }
      if (served && customer.act === 'wait') {
        returned = true;
        break;
      }
    }
    expect(stride * hz).toBeLessThan(2);
    expect(closest).toBeGreaterThan(marker.radius + customer.radius);
    expect(returned).toBe(true);
    expect(distance(home, customer.pos)).toBeLessThan(0.26);
    expect(b.takeaway).toBe(true);
    expect(b.coffee).toBeUndefined();
    expect(jo.brain!.coffee).toBeUndefined();
    expect(jo.shopAct).toBe(0);
  });

  it('steers a walk-in to the awning even when the player is across the street', () => {
    const { sim, look, customer, b, voices } = regular();
    const home = { ...customer.pos };
    const across = toWorld(kitchen, 0, 25);
    teleport(sim, across.x, across.z);
    Object.assign(customer.pos, toWorld(kitchen, -3.54, 3.4));
    b.phase = 0;
    b.waitTimer = -22;
    customer.act = 'none';
    customer.moveSpeed = 1.4;
    step(sim, 5, look);
    expect(distance(customer.pos, home)).toBeLessThan(0.26);
    expect(customer.moveSpeed).toBe(0);
    expect(customer.act).toBe('wait');
    expect(voices).toEqual([]);
    const near = toWorld(kitchen, 0, 10);
    teleport(sim, near.x, near.z);
    step(sim, 7, look);
    expect(b.takeaway).toBe(true);
    expect(voices).toHaveLength(2);
  });

  it("gives the player's meal priority without sending the waiting customer away", () => {
    const { sim, look, jo, b, customer, voices } = regular();
    b.waitTimer = 0;
    step(sim, 2.5, look);
    expect(b.coffee?.cook).toBe(jo);
    const at = toWorld(kitchen, 0, 1.45);
    teleport(sim, at.x, at.z);
    sim.player.health = 20;
    sim.interactions.interact();
    expect(sim.player.health).toBe(60);
    expect(jo.regard).toBe(sim.player);
    expect(b.coffee).toBeUndefined();
    expect(b.takeaway).toBeUndefined();
    step(sim, 1, look);
    expect(jo.regard).toBe(sim.player);
    expect(b.elm).toBe('coffee');
    sim.peds.elm!.serve(12.6);
    step(sim, 16, look);
    expect(b.takeaway).toBe(true);
    expect(voices.filter(s => s === customer.id + ' thanks')).toHaveLength(1);
  });

  it.each(['closing', 'violence'])('releases both people before the handover on %s', (reason) => {
    const { sim, look, customer, jo, b, voices } = regular();
    b.waitTimer = 0;
    step(sim, 2.5, look);
    expect(jo.brain!.coffee?.guest).toBe(customer);
    if (reason === 'closing') sim.clock.set(23);
    else sim.peds.onViolence(customer.pos.x, customer.pos.z, sim.player, 5);
    step(sim, 1.8, look);
    expect(b.coffee).toBeUndefined();
    expect(jo.brain!.coffee).toBeUndefined();
    expect(b.elm).toBeUndefined();
    expect(b.takeaway).toBeUndefined();
    expect(voices).not.toContain(customer.id + ' thanks');
  });
});
