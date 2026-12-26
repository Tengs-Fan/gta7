import { describe, expect, it } from 'vitest';
import { AudioEngine } from '../../src/audio/audio';
import { BOOK_CLUES, pocketClues } from '../../src/sim/bookClues';
import { FOUR_OCLOCK_ID } from '../../src/world/country/lanternLane';
import { BLOCK, COOK, REUNION, SHIFT, SOUP } from '../../src/sim/elmKitchen';
import type { SimEvents } from '../../src/sim/events';
import { BARISTA } from '../../src/sim/kestrelLodge';
import { dialogueKey, LINE_TAIL, SPEECH } from '../../src/sim/speech';
import { input, makeSim, step, teleport, world } from './helpers';

describe('East Elm Kitchen', () => {
  const w = world();
  function visit(startHour = 14, multiplayer = false) {
    const sim = makeSim({ world: w, ambient: true, streetCrime: true, police: false, startHour, multiplayer });
    sim.clock.rate = 0;
    const spot = sim.interactions.markers.find(m => m.kind === 'kitchen')!;
    teleport(sim, spot.x, spot.z);
    sim.populate();
    const heard: SimEvents['subtitle'][] = [];
    const notices: SimEvents['message'][] = [];
    sim.events.on('subtitle', e => heard.push(e));
    sim.events.on('message', e => notices.push(e));
    const ask = () => sim.update(1 / 60, input({ interact: true }));
    return { sim, spot, heard, notices, ask };
  }

  it('keeps the first visit optional, points to books without collecting any and times the gesture to the take', () => {
    const { sim, heard, ask, spot } = visit();
    const jo = sim.peds.elm!.cook!;
    expect(spot.blip).toBeUndefined();
    expect(sim.interactions.prompt()).toMatch(/E.*ask Jo/);
    ask();
    const clip = SPEECH.dialogue[dialogueKey(COOK, BLOCK[0])]!;
    expect(clip).toMatch(/^dlg-jo-/);
    const duration = SPEECH.clips[clip]! + LINE_TAIL;
    expect(heard).toEqual([{ speaker: COOK, text: BLOCK[0], duration }]);
    expect(jo.regard).toBe(sim.player);
    expect(jo.shopAct).toBe(3);
    expect(jo.brain!.modeTimer).toBeCloseTo(duration, 1);
    expect(sim.controlLock).toBe(0);
    expect(pocketClues(sim.progress)).toEqual([]);
    expect(sim.progress.packages).toEqual([]);
    expect(sim.interactions.prompt()).toBeNull();
    ask();
    expect(heard).toHaveLength(1);
    sim.player.health = 35;
    expect(sim.interactions.prompt()).toContain('free hot meal');
    ask();
    expect(sim.player.health).toBe(75);
    expect(heard).toHaveLength(1);
    step(sim, duration + 0.08);
    expect(jo.shopAct).toBe(0);
    expect(sim.interactions.prompt()).toContain('ask Jo');
    ask();
    expect(heard.at(-1)?.text).toBe(BLOCK[1]);
    expect(sim.player.health).toBe(75);
  });

  it('thanks the driver once after Kit gets home, even on a visit for soup', () => {
    const { sim, heard, ask } = visit();
    sim.progress.markDone(FOUR_OCLOCK_ID);
    sim.player.health = 47;
    ask();
    expect(sim.player.health).toBe(87);
    expect(heard[0]?.text).toBe(REUNION);
    const clip = SPEECH.dialogue[dialogueKey(COOK, REUNION)]!;
    expect(clip).toMatch(/^dlg-jo-/);
    step(sim, SPEECH.clips[clip]! + LINE_TAIL + 0.1);
    ask();
    expect(heard[1]?.text).toBe(BLOCK[0]);
  });

  it('serves once per day, caps at full health and still takes questions afterwards', () => {
    const { sim, ask, heard, notices } = visit();
    const money = sim.progress.money;
    sim.player.health = 87;
    ask();
    expect(sim.player.health).toBe(sim.player.maxHealth);
    expect(notices.at(-1)?.text).toContain('Soup and fresh bread');
    expect(sim.interactions.prompt()).toContain('Come back tomorrow for soup');
    expect(heard.at(-1)?.text).toBe(SOUP[0]);
    step(sim, heard.at(-1)!.duration + 0.1);
    expect(sim.interactions.prompt()).toContain('ask Jo');
    ask();
    expect(heard.at(-1)?.text).toBe(BLOCK[0]);
    expect(sim.interactions.prompt()).toContain('tomorrow for soup');
    sim.player.health = 10;
    ask();
    expect(sim.player.health).toBe(10);
    step(sim, heard.at(-1)!.duration + 0.1);
    sim.clock.advance(24);
    ask();
    expect(sim.player.health).toBe(50);
    expect(heard.at(-1)?.text).toBe(SOUP[1]);
    expect(sim.progress.money).toBe(money);
  });

  it('reacts to the shift and weather, then returns to the block without recommending completed clues', () => {
    const { sim, ask, heard } = visit(6);
    sim.progress.packages = BOOK_CLUES.map(([id]) => id);
    for (const [hour, text] of [[6, SHIFT.morning], [10, BLOCK[1]], [18, SHIFT.dinner], [20, BLOCK[2]], [20.5, SHIFT.late]] as const) {
      sim.clock.set(hour);
      ask();
      expect(heard.at(-1)?.text).toBe(text);
      step(sim, heard.at(-1)!.duration + 0.1);
    }
    sim.weather.override('rain', 0);
    ask();
    expect(heard.at(-1)?.text).toBe(SHIFT.rain);
    sim.clock.set(23);
    step(sim, 1 / 60);
    expect(heard.at(-1)?.text).toBe('');
    expect(sim.interactions.prompt()).not.toContain('ask Jo');
  });

  it('keeps the covered pot available after Jo clocks out, without a voice', () => {
    const { sim, ask, heard } = visit(23);
    expect(sim.peds.elm!.cook).toBeUndefined();
    expect(sim.interactions.prompt()).toContain('full health');
    sim.player.health = 32;
    ask();
    expect(sim.player.health).toBe(72);
    expect(heard).toEqual([]);
  });

  it('lets the player step away from the counter but cuts the voice across the street', () => {
    const { sim, ask, heard } = visit();
    ask();
    const run = input({ moveZ: 1, sprint: true, cameraYaw: w.eastElm.get('358:N:1')!.frame.rot });
    step(sim, 0.9, run);
    expect(heard.at(-1)?.speaker).toBe(COOK);
    step(sim, 1.8, run);
    expect(sim.time).toBeLessThan(heard[0]!.duration);
    expect(heard.at(-1)?.text).toBe('');
    expect(sim.peds.elm!.cook).toBeDefined();
  });

  it('matches each recorded voice to the right face, only while serving', () => {
    const { sim, ask } = visit();
    const jo = sim.peds.elm!.cook!;
    const lodge = makeSim({ world: w, ambient: true, streetCrime: true, police: false });
    const counter = lodge.interactions.markers.find(m => m.id === 'kestrel_counter')!;
    teleport(lodge, counter.x, counter.z);
    lodge.populate();
    const june = lodge.peds.kestrel!.barista!;
    lodge.update(1 / 60, input({ interact: true }));
    const audio = new AudioEngine();
    let speaker = COOK;
    Object.assign(audio, { ctx: { state: 'running' }, barks: { mouth: () => false }, dialogue: { mouth: () => speaker } });
    const talks = (c: typeof jo) => audio.mouthOf(c, null, { open: 0, wide: 0 });
    expect(talks(jo)).toBe(false);
    ask();
    expect(talks(jo)).toBe(true);
    expect(talks(june)).toBe(false);
    speaker = BARISTA;
    expect(talks(june)).toBe(true);
    expect(talks(jo)).toBe(false);
    step(lodge, june.brain!.modeTimer + 0.1);
    expect(talks(june)).toBe(false);
  });

  it('defers to another speaker and never clears their line, even when the street turns dangerous', () => {
    const { sim, heard, ask } = visit();
    const clerk = { speaker: 'Clerk', text: 'See you.', duration: 4 };
    sim.events.emit('subtitle', clerk);
    ask();
    expect(heard).toEqual([clerk]);
    step(sim, 4);
    ask();
    expect(heard.at(-1)?.speaker).toBe(COOK);
    sim.events.emit('subtitle', clerk);
    const jo = sim.peds.elm!.cook!;
    sim.peds.onViolence(jo.pos.x, jo.pos.z, sim.player, 18);
    step(sim, 0.1);
    expect(sim.peds.elm!.cook).toBeUndefined();
    expect(heard.at(-1)).toBe(clerk);
    sim.player.health = 40;
    ask();
    expect(sim.player.health).toBe(80);
    expect(heard).toHaveLength(3);
  });

  it('offers no ambient speech under aim, pursuit or a mission', () => {
    const { sim, heard, ask } = visit();
    sim.update(1 / 60, input({ aim: true, interact: true }));
    expect(heard).toEqual([]);
    sim.wanted.level = 1;
    ask();
    expect(heard).toEqual([]);
    sim.wanted.level = 0;
    expect(sim.missions.start('wheels')).toBe(true);
    sim.interactions.interact();
    expect(heard.some(line => line.speaker === COOK)).toBe(false);
  });

  it('serves two multiplayer slots in the same tick without crossing their meals, messages or speech', () => {
    const { sim, spot, heard, notices } = visit(14, true);
    const other = sim.addPlayer(spot.x + 0.8, spot.z);
    const eat = () => sim.update(1 / 60, new Map(sim.players.map(s => [s.id, input({ interact: true })])));
    sim.player.health = 13;
    other.character.health = 33;
    eat();
    eat();
    expect([sim.player.health, other.character.health]).toEqual([53, 73]);
    expect(notices.filter(e => e.text.includes('Soup')).map(e => e.playerId)).toEqual([0, 1]);
    sim.clock.advance(24);
    eat();
    expect([sim.player.health, other.character.health]).toEqual([93, other.character.maxHealth]);
    expect(heard).toEqual([]);
  });
});
