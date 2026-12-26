import { describe, expect, it } from 'vitest';
import { applyExt, parseExt, serializeExt } from '../../src/sim/saveExt';
import { HintSystem } from '../../src/ui/hints';
import type { HintOptions } from '../../src/ui/hud';
import { BOOK_CLUES, pocketClues, readBookClue } from '../../src/sim/bookClues';
import { PACKAGE_COUNT } from '../../src/sim/pickups';
import { EAST_ELM, FOOTPRINT, onEastElm } from '../../src/world/eastElm';
import { localX, localZ, toWorld } from '../../src/world/frame';
import { shopDoors } from '../../src/world/shopDoors';
import { mapPlaces } from '../../src/ui/cityMap';
import { input, makeSim, step, teleport, world } from './helpers';

describe('East Elm on the Lakefront', () => {
  const w = world();
  it('keeps the deli, the hospital approach and the street between its two rows', () => {
    expect(w.eastElm.size).toBe(10);
    expect(mapPlaces(w).some((p) => p.text === EAST_ELM)).toBe(true);
    expect(w.places.behind('354:N:0')).toBeTruthy();
    const hospital = w.layout.pois.find((p) => p.kind === 'hospital')!;
    expect(w.isFree(hospital.x, hospital.z, 0.36)).toBe(true);
    const doors = shopDoors(w);
    for (const [key, front] of w.eastElm) {
      const f = front.frame;
      expect(onEastElm(w.layout, f.x, f.z)).toBe(true);
      expect(w.places.behind(key)).toBeFalsy();
      expect(doors.some((d) => Math.abs(localZ(f, d.x, d.z)) < 0.1 && Math.abs(localX(f, d.x, d.z)) < front.width / 2)).toBe(false);
      for (const [kind, x] of front.stands) {
        const centre = toWorld(f, x, FOOTPRINT[kind][1] / 2 + 0.13);
        expect(w.isFree(centre.x, centre.z, 0.2), front.name).toBe(false);
        const path = toWorld(f, x, 2.1);
        expect(w.isFree(path.x, path.z, 0.36), front.name).toBe(true);
        expect(w.isOnRoad(path.x, path.z)).toBe(false);
      }
    }
  });

  it('serves a free meal once a day per player, only when hurt', () => {
    const sim = makeSim();
    const counter = sim.interactions.markers.find((m) => m.kind === 'kitchen')!;
    expect(w.isFree(counter.x, counter.z, 0.36)).toBe(true);
    teleport(sim, counter.x, counter.z);
    const p = sim.player;
    sim.interactions.interact();
    p.health = 30;
    expect(sim.interactions.prompt()).toMatch(/free hot meal/);
    sim.interactions.interact();
    expect(p.health).toBe(70);
    sim.interactions.interact();
    expect(p.health).toBe(70);
    const other = sim.addPlayer(counter.x, counter.z);
    other.character.health = 10;
    sim.interactions.interact(other);
    expect(other.character.health).toBe(50);
    sim.clock.advance(24);
    sim.interactions.interact();
    expect(p.health).toBe(p.maxHealth);
  });

  it('keeps the handwritten clues matched to the actual Lakefront packages', () => {
    const sim = makeSim();
    // A change to open spots can reorder the whole set. Revisit the affected clues if even one moves.
    const spots = sim.pickups.filter((p) => p.kind === 'package');
    expect(new Set(BOOK_CLUES.map(([id]) => id)).size).toBe(PACKAGE_COUNT);
    expect(BOOK_CLUES.length).toBe(PACKAGE_COUNT);
    expect(BOOK_CLUES.map(([id]) => {
      const { x, z } = spots.find((p) => p.tag === 'pkg:' + id)!.pos;
      return [Math.round(x), Math.round(z)];
    })).toEqual([
      [229, -260], [167, -487], [529, -374], [390, -114], [350, 73],
      [392, 246], [471, 490], [229, 396], [37, 445], [36, 239],
      [-138, 161], [-235, 500], [-435, 309], [-365, 72], [-387, -99],
      [-413, -337], [-224, -481], [-1, -354], [-99, -209], [148, 20],
    ]);
  });

  it('keeps only read and unsolved notes in the checklist across a save and resumes at the next book', () => {
    const sim = makeSim();
    const [[first, clue], [second, other], [, third]] = BOOK_CLUES;
    expect(pocketClues(sim.progress)).toEqual([]);
    expect(serializeExt(sim)?.eastElmBooks).toBeUndefined();
    expect(readBookClue(sim.progress)).toBe(clue);
    expect(readBookClue(sim.progress)).toBe(other);
    const saved = serializeExt(sim);
    expect(saved?.eastElmBooks).toEqual([second, first]);
    const next = makeSim();
    applyExt(next, parseExt(saved));
    expect(pocketClues(next.progress)).toEqual([other, clue]);
    next.progress.packages.push(second);
    expect(pocketClues(next.progress)).toEqual([clue]);
    expect(readBookClue(next.progress)).toBe(third);
    expect(pocketClues(next.progress)).toEqual([third, clue]);
    const old = makeSim();
    applyExt(old, parseExt({ eastElmBooks: [first, first, 99, '4', null] }));
    expect(pocketClues(old.progress)).toEqual([clue]);
    old.progress.packages = BOOK_CLUES.map(([id]) => id);
    expect(readBookClue(old.progress)).toBeUndefined();
    expect(pocketClues(old.progress)).toEqual([]);
  });

  it('points to the bookshop once on foot, never during a mission or after walking off the block', () => {
    const sim = makeSim({ police: false });
    const counter = sim.interactions.markers.find(m => m.kind === 'books')!;
    const seen: string[] = [], shown: HintOptions[] = [];
    const hints = new HintSystem({
      enabled: () => true, seen: () => seen, pending: () => false,
      markSeen: id => seen.push(id),
      show: (_text, _duration, options) => {
        if (options.id === 'eastElmBooks') shown.push(options);
        return true;
      },
    });
    const tick = () => hints.update(1 / 60, sim, { device: 'kb', mouseFree: false });
    expect(sim.missions.start('wheels')).toBe(true);
    teleport(sim, counter.x, counter.z);
    tick();
    expect(shown).toHaveLength(0);
    sim.missions.abandon();
    step(sim, 0.1);
    expect(sim.missions.active).toBeNull();
    expect(onEastElm(w.layout, sim.player.pos.x, sim.player.pos.z)).toBe(true);
    tick();
    expect(shown).toHaveLength(1);
    teleport(sim, 0, 0);
    expect(shown[0]!.valid!()).toBe(false);
    teleport(sim, counter.x, counter.z);
    shown[0]!.onRead!();
    hints.bind();
    tick();
    expect(shown).toHaveLength(1);
  });

  it('cycles only unfound clues on E, without opening a menu, marking the map or rewarding the player', () => {
    const sim = makeSim();
    const counter = sim.interactions.markers.find((m) => m.kind === 'books')!;
    expect(counter.blip).toBeUndefined();
    expect(w.isFree(counter.x, counter.z, 0.36)).toBe(true);
    teleport(sim, counter.x, counter.z);
    const messages: Array<{ text: string; duration: number }> = [];
    sim.events.on('message', (e) => messages.push(e));
    const [first, second] = BOOK_CLUES;
    sim.progress.packages = BOOK_CLUES.slice(2).map(([id]) => id);
    expect(sim.interactions.prompt()).toMatch(/Press E.*package clue/);
    sim.update(1 / 60, input({ interact: true }));
    expect(messages.at(-1)?.text).toBe(first[1]);
    expect(pocketClues(sim.progress)).toEqual([first[1]]);
    const count = messages.length;
    sim.interactions.interact();
    expect(messages).toHaveLength(count);
    expect(sim.interactions.prompt()).toBeNull();
    sim.time += messages.at(-1)!.duration;
    expect(sim.interactions.prompt()).toMatch(/another package clue/);
    sim.interactions.interact();
    expect(messages.at(-1)?.text).toBe(second[1]);
    expect(sim.progress.packages).toHaveLength(PACKAGE_COUNT - 2);
    sim.progress.packages.push(first[0]);
    sim.time += messages.at(-1)!.duration;
    sim.interactions.interact();
    expect(messages.at(-1)?.text).toBe(second[1]);
    sim.progress.packages.push(second[0]);
    sim.time += messages.at(-1)!.duration;
    expect(sim.interactions.prompt()).toMatch(/All packages found/);
    sim.interactions.interact();
    expect(messages).toHaveLength(count + 2);
  });

  it('keeps readers, coffee and vinyl under cover, then clears their hands and posts in danger', () => {
    const sim = makeSim({ ambient: true, streetCrime: true });
    sim.clock.set(14);
    sim.weather.override('rain', 0);
    teleport(sim, 226, -166);
    sim.populate();
    step(sim, 0.15);
    const customers = sim.characters.filter((c) => !c.removed && c.brain?.elm);
    expect(customers.map((c) => c.brain?.elm).sort()).toEqual(['coffee', 'reader', 'vinyl']);
    for (const c of customers) {
      expect(c.act).toBe('wait');
      expect(w.isFree(c.pos.x, c.pos.z, 0.36)).toBe(true);
      for (const m of sim.interactions.markers) expect(Math.hypot(m.x - c.pos.x, m.z - c.pos.z)).toBeGreaterThan(m.radius);
      sim.peds.onViolence(c.pos.x + 1, c.pos.z, sim.player, 3);
    }
    step(sim, 0.55);
    // A new customer must not immediately replace the fleeing one while the shooting continues.
    sim.populate();
    expect(sim.characters.some((c) => !c.removed && c.brain?.elm)).toBe(false);
    for (const c of customers) {
      expect(c.brain?.mode).not.toBe('browse');
      expect(c.brain?.elm).toBeUndefined();
      expect(c.act).not.toBe('wait');
    }
  });

  it('swaps shoppers for a conversation outside Club Orbit at night, then disperses in the rain', () => {
    const sim = makeSim({ ambient: true, streetCrime: true });
    sim.clock.set(23);
    teleport(sim, 226, -166);
    sim.populate();
    expect(sim.characters.some((c) => c.brain?.elm && ['coffee', 'reader', 'vinyl'].includes(c.brain.elm))).toBe(false);
    const club = [...w.eastElm.values()].find((f) => f.blade === 'CLUB')!;
    const pair = sim.characters.filter((c) => !c.removed && c.brain?.mode === 'chat' && Math.hypot(club.frame.x - c.pos.x, club.frame.z - c.pos.z) < 3.5);
    expect(pair).toHaveLength(2);
    expect(pair[0].brain!.group).toBe(pair[1].brain!.group);
    for (const c of pair) expect(w.isFree(c.pos.x, c.pos.z, 0.36)).toBe(true);
    sim.weather.override('rain', 0);
    step(sim, 0.25);
    for (const c of pair) expect(c.brain?.mode).not.toBe('chat');
  });

  it('places residents by the walls, clear of the shelters', () => {
    const sim = makeSim({ ambient: true, streetCrime: true });
    teleport(sim, 222, -162);
    sim.populate();
    const residents = sim.characters.filter((c) => !c.removed && onEastElm(w.layout, c.pos.x, c.pos.z) && (c.act === 'lean' || c.act === 'smoke'));
    expect(residents.length).toBeGreaterThanOrEqual(3);
    for (const c of residents) expect(w.isFree(c.pos.x, c.pos.z, 0.33)).toBe(true);
  });
});
