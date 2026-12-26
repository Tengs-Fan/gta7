import { describe, expect, it } from 'vitest';
import { wrapAngle, type V2 } from '../../src/core/math';
import { KIND, loadOf } from '../../src/render/people/carry';
import { isWoman } from '../../src/sim/appearance';
import type { Character } from '../../src/sim/entities';
import { Sim, type SimOptions } from '../../src/sim/sim';
import { colliderDist } from '../../src/world/colliders';
import { KESTREL_TRAIL, kestrelGround, kestrelRoadEdge, kestrelTrailEdge } from '../../src/world/country/kestrel';
import { KESTREL_VIEWPOINTS } from '../../src/world/country/kestrelSafety';
import { KESTREL_SCOPE } from '../../src/world/country/kestrelTrail';
import { FIREPLACE, HALL, PLATFORMS } from '../../src/world/country/kestrelVenues';
import { toWorld } from '../../src/world/frame';
import { nearestOnLine } from '../../src/world/outline';
import { input, step, teleport, world } from './helpers';

const w = world();
const counter = toWorld(HALL, -1.56, 0);
const distance = (a: V2, b: V2) => Math.hypot(a.x - b.x, a.z - b.z);
const people = (s: Sim) => s.characters.filter(c => !c.removed && c.brain?.kestrel);
const kit = (c: Character) => loadOf(c.id, isWoman(c), c.appearance.wear, false, c.brain?.kestrel);

function arrive(at: V2, options: SimOptions = {}): Sim {
  const sim = new Sim({ world: w, ambient: true, police: false, streetCrime: true, startHour: 14, ...options });
  teleport(sim, at.x, at.z);
  sim.populate();
  step(sim, 0.1);
  return sim;
}

function checkSpace(c: Character): void {
  const { x, y, z } = c.pos;
  expect(y).toBeCloseTo(kestrelGround(x, z), 4);
  expect(kestrelRoadEdge(x, z)).toBeGreaterThan(c.radius);
  w.grid.query(x - 1, z - 1, x + 1, z + 1, wall => {
    if (wall.y1 > y && wall.y0 < y + c.height) expect(colliderDist(wall, x, z)).toBeGreaterThan(c.radius);
  });
}

describe('Mount Kestrel visitors', () => {
  it('greets arrivals at both stops without blocking boarding or the exit', () => {
    for (const { board, exit } of PLATFORMS) {
      const s = arrive(board);
      const hosts = people(s).filter(c => c.brain?.kestrel === 'host');
      expect(hosts).toHaveLength(1);
      const host = hosts[0]!;
      checkSpace(host);
      expect(distance(host.pos, board)).toBeGreaterThan(2.5);
      expect(distance(host.pos, exit)).toBeGreaterThan(2.5);
      expect(host.hailTimer).toBeGreaterThan(0);
      expect(host.regard).toBe(s.player);
      expect(kit(host).held).toBeNull();
      step(s, 2.2);
      expect(host.hailTimer).toBe(0);
      step(s, 1 / 60, input({ interact: true }));
      expect(s.activities.job?.kind).toBe('skyTram');
    }
  });

  it('serves at the counter and keeps the fire, counter and benches accessible', () => {
    const s = arrive(counter);
    const server = s.peds.kestrel!.barista!;
    const locals = people(s).filter(c => c.brain?.kestrel === 'local');
    expect(locals).toHaveLength(2);
    expect(locals[0]!.brain!.group).toBe(locals[1]!.brain!.group);
    for (const c of locals) {
      checkSpace(c);
      expect(distance(c.pos, FIREPLACE)).toBeGreaterThan(2 + c.radius * 2);
      expect(c.brain!.mode).toBe('chat');
      expect(kit(c).held).toBe(KIND.cup);
    }
    s.player.health = 40;
    step(s, 1 / 60, input({ interact: true }));
    expect(s.player.health).toBe(s.player.maxHealth);
    expect(server.shopAct).toBe(3);
    expect(server.regard).toBe(s.player);
    s.peds.kestrel!.serve(4.4, true);
    step(s, 2.5);
    expect(server.shopAct).toBe(3);
    expect(server.brain!.phase).toBe(1);
    expect(server.brain!.waitTimer).toBe(0);
    step(s, 2);
    expect(server.shopAct).toBe(0);
    expect(server.heading).toBeCloseTo(Math.PI / 2);
    expect(distance(server.pos, toWorld(HALL, -3.72, 0))).toBeLessThan(0.03);
    checkSpace(server);
    teleport(s, FIREPLACE.x, FIREPLACE.z);
    step(s, 0.1);
    expect(s.interactions.current()?.id).toBe('kestrel_lodge');
  });

  it('takes shelter when attacked and never replaces the server in sight', () => {
    const s = arrive(counter);
    const server = s.peds.kestrel!.barista!;
    s.peds.kestrel!.serve();
    s.peds.onAttacked(server, s.player);
    step(s, 1);
    expect(server.brain!.mode).toBe('cower');
    expect(s.peds.kestrel!.barista).toBeNull();
    expect(server.shopAct).toBe(0);
    checkSpace(server);
    s.combat.damageCharacter(server, 400, s.player, 'bullet', -1, 0, 0);
    step(s, 2);
    expect(server.alive).toBe(false);
    expect(s.peds.kestrel!.barista).toBeNull();
    expect(people(s).filter(c => c.brain?.kestrel === 'barista')).toHaveLength(1);
    teleport(s, 0, 0);
    s.populate();
    expect(people(s)).toHaveLength(0);
    teleport(s, counter.x, counter.z);
    s.populate();
    expect(s.peds.kestrel!.barista?.alive).toBe(true);
  });

  it('pans across both views, chats between shots and poses for a portrait at Sunrise Point', () => {
    for (const [i, bay] of KESTREL_VIEWPOINTS.entries()) {
      const s = arrive(bay);
      const camera = people(s).find(c => c.brain?.kestrel === 'photographer')!;
      const friend = people(s).find(c => c.brain?.kestrel === 'friend')!;
      expect(kit(camera).worn).toBe(KIND.backpack);
      let talk = false, wave = false, pan = 0;
      for (let j = 0; j < 104; j++) {
        for (const c of [camera, friend]) checkSpace(c);
        if (camera.act === 'film') {
          const angle = Math.atan2(friend.pos.x - camera.pos.x, friend.pos.z - camera.pos.z);
          if (friend.hailTimer > 0 && Math.abs(wrapAngle(camera.heading - angle)) < 0.1) wave = true;
          if ((i ? 1 : -1) * Math.sin(camera.heading) > 0.8) pan++;
        }
        talk ||= camera.brain!.mode === 'chat' && friend.brain!.mode === 'chat';
        step(s, 0.25);
      }
      expect(pan).toBeGreaterThan(20);
      expect(talk).toBe(true);
      expect(wave).toBe(i === 1);
    }
  });

  it('keeps hikers with packs moving both ways along the actual footpath, short of the telescope', () => {
    const s = arrive({ x: -2698, z: -931 });
    const hikers = people(s).filter(c => c.brain?.kestrel === 'hiker');
    const along = (c: Character) => nearestOnLine(KESTREL_TRAIL, c.pos.x, c.pos.z).s;
    const start = hikers.map(along);
    step(s, 3);
    const delta = hikers.map((c, i) => along(c) - start[i]!);
    expect(Math.max(...delta)).toBeGreaterThan(1);
    expect(Math.min(...delta)).toBeLessThan(-1);
    for (const c of hikers) {
      checkSpace(c);
      expect(kit(c).worn).toBe(KIND.backpack);
      expect(kestrelTrailEdge(c.pos.x, c.pos.z)).toBeLessThan(0);
      expect(distance(c.pos, KESTREL_SCOPE)).toBeGreaterThan(2.6);
    }
  });

  it('passes on the hairpin without cutting the corner or filling the gap behind a pair', () => {
    for (const startHour of [14, 23]) {
      const s = arrive({ x: -2698, z: -931 }, { seed: 4, startHour });
      let edge = -Infinity, peak = 0;
      for (let n = 0; n < 100; n++) {
        step(s, 0.5, input(), 1 / 30);
        const hikers = people(s).filter(c => c.brain?.kestrel === 'hiker');
        peak = Math.max(peak, hikers.length);
        for (const c of hikers) edge = Math.max(edge, kestrelTrailEdge(c.pos.x, c.pos.z));
      }
      expect(peak).toBeGreaterThan(0);
      expect(peak).toBeLessThanOrEqual(startHour === 14 ? 5 : 2);
      expect(edge).toBeLessThan(0);
    }
  });

  it('leaves the viewpoints quiet after dark and in rain, with no venue extras outside single-player ambient play', () => {
    const bay = KESTREL_VIEWPOINTS[0];
    expect(people(arrive(bay, { startHour: 23 }))).toHaveLength(0);
    const rain = arrive(counter);
    rain.weather.override('rain', 0);
    teleport(rain, bay.x, bay.z);
    step(rain, 1.2);
    expect(people(rain)).toHaveLength(0);
    expect(people(arrive(counter, { multiplayer: true }))).toHaveLength(0);
    expect(people(arrive(counter, { ambient: false }))).toHaveLength(0);
  });
});
