// The game tells the player its rules before they bite: a witness on the phone is marked (radar and an arrow over his
// head) while he calls and the mark goes when the call ends; what the hint says about him is what the witnesses do;
// the first star says why it came; and each rule's line is shown once, never on a clock, and kept read in the settings.

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Character } from '../../src/sim/entities';
import { PERK_LEVEL } from '../../src/sim/activities/records';
import { remainingRows, remainingText, statRows } from '../../src/sim/completion';
import type { Sim } from '../../src/sim/sim';
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '../../src/settings';
import { HintSystem } from '../../src/ui/hints';
import { collectBlips } from '../../src/ui/mapRender';
import { callerMarks, callers } from '../../src/sim/witnesses';
import { aimAt, input, makeSim, placeInCar, step, teleport } from './helpers';
import { CHAPTER1, CHAPTER2 } from './story2_helpers';

/** The player on foot on a stretch of road clear for 30 m ahead and 10 m to either side, facing along it (w1_npc's). */
function openRoad(sim: Sim) {
  for (const lane of sim.roads.lanes) {
    if (lane.length < 60) continue;
    const x = lane.sx + lane.dx * 15;
    const z = lane.sz + lane.dz * 15;
    const rx = -Math.cos(lane.heading);
    const rz = Math.sin(lane.heading);
    let open = true;
    for (let a = -6; a <= 32 && open; a += 2) for (let l = -10; l <= 10 && open; l++) open = sim.world.isFree(x + lane.dx * a + rx * l, z + lane.dz * a + rz * l, 0.5) && sim.world.waterDepth(x + lane.dx * a, z + lane.dz * a) < -0.5;
    if (!open) continue;
    teleport(sim, x, z);
    sim.player.heading = lane.heading;
    return { x, z, h: lane.heading, fx: Math.sin(lane.heading), fz: Math.cos(lane.heading), rx, rz, lane };
  }
  throw new Error('no open road');
}

function civ(sim: Sim, x: number, z: number): Character {
  const c = sim.spawnCharacter('civilian', x, z);
  c.owner = 'ped';
  c.persistent = true;
  c.brain = sim.peds.makeGangBrain(x, z);
  c.brain.brave = false;
  c.brain.mode = 'idle';
  c.brain.modeTimer = 1e6;
  return c;
}

/** The player punches a man 1.2 m ahead with a witness 8 m off to the side and no police about: the witness gets away and calls. */
function called() {
  const sim = makeSim({ ambient: false, police: true, streetCrime: true });
  const f = openRoad(sim);
  const victim = civ(sim, f.x + f.fx * 1.2, f.z + f.fz * 1.2);
  victim.heading = f.h + Math.PI;
  const w = civ(sim, f.x + f.rx * 8 + f.fx * 2, f.z + f.rz * 8 + f.fz * 2);
  sim.combat.melee(sim.player);
  for (let t = 0; t < 8 && w.phoneTimer <= 0; t += 1 / 60) step(sim, 1 / 60);
  expect(w.phoneTimer).toBeGreaterThan(0);
  return { sim, f, w };
}

/** A hint system on a fake HUD that shows everything at once (the HUD's own queue is tested with the HUD). */
function hintRig(sim: Sim, seen: string[] = []) {
  const shown: string[] = [];
  const pending = new Set<string>();
  const hints = new HintSystem({
    enabled: () => true,
    seen: () => seen,
    markSeen: (id) => seen.push(id),
    pending: (id) => pending.has(id),
    show: (_text, _duration, options) => {
      shown.push(options.id);
      pending.add(options.id);
      return true;
    },
  });
  /** One frame of hints; whatever is on the fake HUD is read (markSeen) and taken off. */
  const update = () => {
    hints.update(1 / 60, sim, { device: 'kb', mouseFree: false });
    for (const id of pending) seen.push(id);
    pending.clear();
  };
  return { shown, seen, update };
}

describe('a witness on the phone', () => {
  it('is marked on the radar and over his head while he calls; the mark goes when the call gets through', () => {
    const { sim, w } = called();
    const blip = collectBlips(sim, 0, 0, {}).find((b) => b.kind === 'witness');
    expect(blip).toBeDefined();
    expect(Math.hypot(blip!.x - w.pos.x, blip!.z - w.pos.z)).toBeLessThan(0.01);
    expect(callerMarks(sim).map((o) => o.character)).toEqual([w]);
    step(sim, 9);
    expect(sim.wanted.level).toBe(1);
    expect(sim.wanted.starCause).toBe('phoned');
    expect(callers(sim)).toEqual([]);
    expect(collectBlips(sim, 0, 0, {}).some((b) => b.kind === 'witness')).toBe(false);
  });

  it('knocked down with his fists before he gets through: the call and the mark are gone, and no star comes', () => {
    const { sim, w } = called();
    // Up to him and facing him, as a player would run over; three blows that land floor a man.
    let punches = 0;
    for (let i = 0; i < 60 * 3 && w.state === 'normal'; i++) {
      const away = Math.hypot(w.pos.x - sim.player.pos.x, w.pos.z - sim.player.pos.z);
      if (away > 1.1) teleport(sim, w.pos.x - Math.sin(w.heading + Math.PI) * -0.9, w.pos.z - Math.cos(w.heading + Math.PI) * -0.9);
      sim.player.heading = Math.atan2(w.pos.x - sim.player.pos.x, w.pos.z - sim.player.pos.z);
      const hit = i % 24 === 0;
      if (hit) punches++;
      sim.update(1 / 60, input({ fire: hit, firePressed: hit, cameraYaw: sim.player.heading }));
    }
    console.log(`[rules] the caller went down after ${punches} punches, ${w.phoneTimer.toFixed(1)} s of his call left`);
    expect(w.state).toBe('knocked');
    step(sim, 0.1);
    expect(sim.witnesses.log[0]!.state).toBe('lost');
    expect(callers(sim)).toEqual([]);
    step(sim, 10);
    expect(sim.wanted.level).toBe(0);
  });

  it('driving away does not stop the call: the star comes all the same', () => {
    const { sim, f, w } = called();
    const car = sim.spawnVehicle('sedan', sim.player.pos.x - f.fx * 4, sim.player.pos.z - f.fz * 4, f.h + Math.PI);
    // (Away from the man he hit, who is still reeling in the road ahead: running him over is a crime of its own.)
    placeInCar(sim, car);
    step(sim, 8, input({ throttle: 1 }));
    console.log(`[rules] drove ${Math.hypot(car.pos.x - w.pos.x, car.pos.z - w.pos.z).toFixed(0)} m off; stars ${sim.wanted.level}`);
    expect(sim.wanted.level).toBe(1);
    expect(sim.wanted.starCause).toBe('phoned');
  });

  it('scared into running (a gun pointed at him), he still gets through', () => {
    const { sim, w } = called();
    sim.player.inventory.give('pistol', 30);
    sim.player.inventory.current = 'pistol';
    step(sim, 0.5, () => aimAt(sim, { x: w.pos.x, y: w.pos.y + 1.4, z: w.pos.z }, { aim: true }));
    step(sim, 9);
    expect(sim.wanted.level).toBe(1);
  });

  it('shot dead, his call is lost, but a killing is always reported: the star comes, and says why', () => {
    const { sim, w } = called();
    sim.combat.damageCharacter(w, 1000, sim.player, 'bullet', 0, 0, 1);
    step(sim, 0.1);
    expect(sim.witnesses.log[0]!.state).toBe('lost');
    expect(sim.wanted.level).toBe(1);
    expect(sim.wanted.starCause).toBe('always');
  });

  it('a crime an officer sees gives the star at once, as seen', () => {
    const sim = makeSim({ ambient: false, police: true, streetCrime: true });
    const f = openRoad(sim);
    civ(sim, f.x + f.fx * 1.2, f.z + f.fz * 1.2).heading = f.h + Math.PI;
    sim.spawnCharacter('cop', f.x - f.fx * 6, f.z - f.fz * 6).owner = 'mission';
    sim.combat.melee(sim.player);
    expect(sim.wanted.level).toBe(1);
    expect(sim.wanted.starCause).toBe('seen');
    // A mission's stars have no cause to explain, and none is left over once the stars go.
    sim.wanted.clear();
    expect(sim.wanted.starCause).toBeNull();
    sim.wanted.setLevel(2);
    expect(sim.wanted.starCause).toBeNull();
  });
});

describe("each rule's line", () => {
  it('the witness, why the star came, two stars and the Spray Shack: each once, in that order', () => {
    const { sim } = called();
    const h = hintRig(sim);
    h.update();
    expect(h.shown).toEqual(['witness']);
    step(sim, 9);
    h.update();
    expect(h.shown).toEqual(['witness', 'star:phoned', 'wanted']);
    sim.wanted.setLevel(2);
    h.update();
    expect(h.shown.at(-1)).toBe('stars2');
    // Near a Spray Shack in a car with the stars.
    const spray = sim.world.layout.pois.find((p) => p.kind === 'spray')!;
    const car = sim.spawnVehicle('sedan', spray.x + 30, spray.z, 0);
    placeInCar(sim, car);
    teleport(sim, spray.x + 30, spray.z);
    h.update();
    expect(h.shown.at(-1)).toBe('spray');
    const n = h.shown.length;
    // The next chase tells none of it again.
    sim.wanted.clear();
    sim.police.dismissAll();
    step(sim, 0.1);
    sim.wanted.setLevel(2);
    h.update();
    expect(h.shown.length).toBe(n);
  });

  it('two stars is not told to a level-5 vigilante, whose guns a bust does not take', () => {
    const sim = makeSim({ ambient: false, police: true });
    step(sim, 0.1);
    sim.progress.stats.vigilanteLevel = PERK_LEVEL;
    sim.wanted.setLevel(2);
    const h = hintRig(sim);
    h.update();
    expect(h.shown).toContain('wanted');
    expect(h.shown).not.toContain('stars2');
  });

  it('nor in a job that brings its own stars: The Big Score, whose vault he empties at three', () => {
    const sim = makeSim({ ambient: false, police: true });
    step(sim, 0.1);
    for (const id of CHAPTER1) if (id !== 'big_score') sim.progress.markDone(id);
    expect(sim.missions.start('big_score')).toBeTruthy();
    sim.missions.active!.clearTimer();
    sim.wanted.setLevel(3);
    const h = hintRig(sim);
    h.update();
    expect(h.shown).not.toContain('stars2');
    sim.missions.abandon();
    step(sim, 1);
    expect(sim.missions.active).toBeNull();
    sim.wanted.setLevel(3);
    h.update();
    expect(h.shown).toContain('stars2');
  });

  it("the job vehicle's line says pay stops growing where it does", () => {
    const sim = makeSim({ ambient: false, police: true });
    step(sim, 0.1);
    const texts: string[] = [];
    const hints = new HintSystem({ enabled: () => true, seen: () => [], markSeen: () => {}, pending: () => false, show: (text) => (texts.push(text), true) });
    placeInCar(sim, sim.spawnVehicle('ambulance', sim.player.pos.x + 4, sim.player.pos.z, 0));
    hints.update(1 / 60, sim, { device: 'kb', mouseFree: false });
    expect(texts.join(' ')).toContain(`up to level ${PERK_LEVEL}`);
  });

  it('says nothing on a clock: a mission timer or a side job', () => {
    const sim = makeSim({ ambient: false, police: true });
    sim.progress.markDone('wheels');
    step(sim, 0.1);
    expect(sim.missions.start('delivery')).toBe(true);
    const m = sim.missions.active!;
    m.setTimer('TEST', 60, 'Too slow.');
    sim.wanted.setLevel(2);
    const h = hintRig(sim);
    h.update();
    expect(h.shown).not.toContain('stars2');
    m.clearTimer();
    h.update();
    expect(h.shown).toContain('stars2');
  });

  it('the gun shop with money, the garage with its price, a side job vehicle, a loaned gun, and the end of the story', () => {
    const sim = makeSim({ ambient: false, police: true });
    step(sim, 0.1);
    const h = hintRig(sim);
    const shop = sim.interactions.markers.find((m) => m.kind === 'gunshop')!;
    // Broke, he walks past.
    sim.progress.money = 0;
    teleport(sim, shop.x + 10, shop.z);
    h.update();
    expect(h.shown).not.toContain('gunshop');
    sim.progress.money = 400;
    h.update();
    expect(h.shown).toContain('gunshop');
    const garage = sim.interactions.markers.find((m) => m.kind === 'garage')!;
    teleport(sim, garage.x + 10, garage.z);
    h.update();
    expect(h.shown).not.toContain('garage');
    sim.progress.money = 20_000;
    h.update();
    expect(h.shown).toContain('garage');
    const amb = sim.spawnVehicle('ambulance', sim.player.pos.x + 6, sim.player.pos.z, 0);
    placeInCar(sim, amb);
    h.update();
    expect(h.shown).toContain('jobVehicle');
    sim.unseat(sim.player);
    // Repo Man's pistol is Lou's.
    for (const id of CHAPTER1.slice(0, 2)) sim.progress.markDone(id);
    expect(sim.missions.start('repo')).toBe(true);
    for (let i = 0; i < 60 * 30 && !sim.missions.active!.onLoan('pistol'); i++) sim.update(1 / 60, input());
    h.update();
    expect(h.shown).toContain('loan');
    sim.missions.abandon();
    step(sim, 0.1);
    expect(h.shown).not.toContain('storyDone');
    for (const id of [...CHAPTER1, ...CHAPTER2]) sim.progress.markDone(id);
    expect(sim.missions.offers()).toEqual([]);
    h.update();
    expect(h.shown.at(-1)).toBe('storyDone');
    // Each once.
    expect(new Set(h.shown).size).toBe(h.shown.length);
    console.log(`[rules] shown: ${h.shown.join(', ')}`);
  });

  afterEach(() => vi.unstubAllGlobals());

  it('read ids are kept in the settings, and an old settings file without them loads with them unread', () => {
    const store = new Map<string, string>();
    const localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) };
    vi.stubGlobal('window', { localStorage });
    store.set('gta7.settings.v1', JSON.stringify({ hints: true, hintsSeen: ['drive', 'wanted'] }));
    const old = loadSettings();
    expect(old.hintsSeen).toEqual(['drive', 'wanted']);
    saveSettings({ ...old, hintsSeen: [...old.hintsSeen, 'witness', 'star:phoned', 'stars2', 'jobVehicle', 'storyDone'] });
    expect(loadSettings().hintsSeen).toEqual(['drive', 'wanted', 'witness', 'star:phoned', 'stars2', 'jobVehicle', 'storyDone']);
    expect(DEFAULT_SETTINGS.hintsSeen).toEqual([]);
  });
});

describe('when no contact has work', () => {
  it("STATS lists what is left beyond the story, with how far along each is", () => {
    const sim = makeSim({ ambient: false });
    for (const id of [...CHAPTER1, ...CHAPTER2]) sim.progress.markDone(id);
    const me = sim.players[0]!;
    const rows = remainingRows(sim, me);
    expect(rows.length).toBeGreaterThan(5);
    expect(rows.every((r) => r.group !== 'story' && r.done < r.total)).toBe(true);
    const text = remainingText(sim, me);
    expect(text).toContain('Hidden packages 0/20');
    // The first five, and how many more: the checklist below it on STATS has them all.
    expect(text.split(' · ')).toHaveLength(5);
    expect(text.endsWith(` + ${rows.length - 5} more`)).toBe(true);
    expect(statRows().find((r) => r.id === 'stillToDo')!.value({ sim, player: me })).toBe(text);
    console.log(`[rules] Still to do: ${text}`);
    sim.progress.packages.push(0, 1, 2);
    expect(remainingText(sim, me)).toContain('Hidden packages 3/20');
  });
});
