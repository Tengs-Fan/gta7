import { describe, expect, it } from 'vitest';
import { liftFraction, openDoors, TRAM_TIME, tramTo } from '../../src/sim/activities/skyTram';
import { OPERATOR, TRAM_LINES } from '../../src/sim/activities/tramGuide';
import { dialogueKey, SPEECH } from '../../src/sim/speech';
import { tramPoint } from '../../src/world/country/kestrelLift';
import { BARISTA, COCOA, LIGHTS_TIP, TRAIL_TIPS } from '../../src/sim/kestrelLodge';
import { LODGE } from '../../src/world/country/kestrelRoute';
import { FIREPLACE, PLATFORMS, TRACK } from '../../src/world/country/kestrelVenues';
import { input, makeSim, step, teleport, world } from './helpers';

describe('Kestrel Sky Tram', () => {
  const w = world();
  function atStation(i: number, multiplayer = false) {
    const sim = makeSim({ police: false, world: w, multiplayer });
    const { board } = PLATFORMS[i]!;
    teleport(sim, board.x, board.z);
    step(sim, 0.1);
    return sim;
  }

  it('starts and finishes at rest and the two cars cross exactly halfway', () => {
    expect(liftFraction(-1)).toBe(0);
    expect(liftFraction(TRAM_TIME + 1)).toBe(1);
    expect(liftFraction(TRAM_TIME / 2)).toBe(0.5);
    let prev = 0;
    for (let t = 0; t <= TRAM_TIME; t += 0.25) {
      const u = liftFraction(t);
      expect(u + liftFraction(TRAM_TIME - t)).toBeCloseTo(1, 10);
      expect(u).toBeGreaterThanOrEqual(prev);
      prev = u;
    }
  });

  it.each([0, 1])('rides a complete crossing from stop %i with the doors shut in motion', from => {
    const sim = atStation(from);
    const lines: string[] = [];
    sim.events.on('subtitle', line => { if (line.speaker === OPERATOR) lines.push(line.text); });
    expect(sim.interactions.prompt()).toContain(tramTo(from));
    const money = sim.progress.money;
    step(sim, 1 / 60, input({ interact: true }));
    const j = sim.activities.job;
    if (j?.kind !== 'skyTram') throw new Error('Tram failed to start');
    expect(openDoors(j)).toBe(1);
    for (let frame = 0; frame < 260 && sim.activities.busy; frame++) {
      step(sim, 0.25);
      if (!sim.activities.busy) break;
      if (j.t > 0 && j.t < 1) expect(openDoors(j)).toBe(0);
      const p = tramPoint(from ? 1 - j.t : j.t, from ? -TRACK : TRACK);
      expect(sim.player.pos).toEqual({ x: p.x, y: p.y - 7 + 0.22, z: p.z });
      expect(sim.player.pos.y).toBeGreaterThan(w.groundHeight(p.x, p.z));
    }
    expect(lines).toEqual(TRAM_LINES[from]!.map(l => l.text));
    for (const text of lines) expect(SPEECH.dialogue[dialogueKey(OPERATOR, text)]).toBeDefined();
    expect(sim.activities.busy).toBe(false);
    expect(sim.controlLock).toBe(0);
    expect(sim.progress.money).toBe(money);
    expect(sim.player.state).toBe('normal');
    expect(sim.player.health).toBe(sim.player.maxHealth);
    const { exit, y } = PLATFORMS[1 - from]!;
    expect(sim.player.pos).toMatchObject({ ...exit, y });
    expect(sim.interactions.current()).toBeNull();
  });

  it.each([0, 1])('steps onto the opposite platform immediately with F from %i', from => {
    const sim = atStation(from);
    step(sim, 1 / 60, input({ interact: true }));
    step(sim, 7);
    step(sim, 1 / 60, input({ enterExit: true }));
    step(sim, 0.5);
    const { exit, y } = PLATFORMS[1 - from]!;
    expect(sim.player.pos).toMatchObject({ ...exit, y });
    expect(sim.activities.job).toBeNull();
    expect(sim.player.onGround).toBe(true);
    expect(sim.controlLock).toBe(0);
  });

  it('denies a wanted passenger and keeps single-player rides out of multiplayer', () => {
    const sim = atStation(0);
    sim.wanted.setLevel(1);
    step(sim, 1 / 60, input({ interact: true }));
    expect(sim.interactions.prompt()).toMatch(/cops/);
    expect(sim.activities.job).toBeNull();
    const mp = atStation(0, true);
    expect(mp.interactions.markers.some(m => m.kind === 'skyTram' || m.kind === 'lodge')).toBe(false);
  });

  it('serves a free cup before giving directions, without interrupting June when E is pressed twice', () => {
    const sim = makeSim({ world: w, ambient: true, police: false });
    teleport(sim, LODGE.x - 1.6, LODGE.z);
    sim.populate();
    step(sim, 0.1);
    const said: string[] = [];
    sim.events.on('subtitle', line => { if (line.speaker === BARISTA) said.push(line.text); });
    sim.player.health = 23;
    expect(sim.interactions.prompt()).toContain('order hot chocolate');
    sim.interactions.interact();
    sim.interactions.interact();
    expect(sim.player.health).toBe(sim.player.maxHealth);
    expect(said).toEqual([COCOA[0]]);
    step(sim, 3.5);
    expect(sim.interactions.prompt()).toContain('ask June');
    sim.interactions.interact();
    expect(said).toEqual([COCOA[0], TRAIL_TIPS[0]]);
    for (const text of [...COCOA, ...TRAIL_TIPS, LIGHTS_TIP]) {
      const clip = SPEECH.dialogue[dialogueKey(BARISTA, text)]!;
      expect(SPEECH.clips[clip]).toBeGreaterThan(2);
    }
  });

  it('June points out a display once, even across midnight, and serves a hot drink first', () => {
    const sim = makeSim({ world: w, ambient: true, police: false, startHour: 23.8 });
    teleport(sim, LODGE.x - 1.6, LODGE.z);
    sim.populate();
    step(sim, 0.1);
    const said: string[] = [];
    sim.events.on('subtitle', line => { if (line.speaker === BARISTA) said.push(line.text); });
    sim.player.health = 42;
    sim.interactions.interact();
    step(sim, 4);
    sim.interactions.interact();
    expect(said).toEqual([COCOA[0], LIGHTS_TIP]);
    step(sim, 10);
    expect(sim.clock.day).toBe(2);
    sim.interactions.interact();
    expect(said[2]).toBe(TRAIL_TIPS[0]);
  });

  it('warms up at the hearth, then offers a summit trail tip', () => {
    const sim = atStation(1);
    teleport(sim, FIREPLACE.x, FIREPLACE.z);
    sim.player.health = 24;
    step(sim, 0.2);
    expect(sim.interactions.prompt()).toMatch(/hot chocolate/);
    step(sim, 1 / 60, input({ interact: true }));
    expect(sim.player.health).toBe(sim.player.maxHealth);
    expect(sim.interactions.prompt()).toMatch(/trail tip/);
  });
});
