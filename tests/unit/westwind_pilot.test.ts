import { describe, expect, it } from 'vitest';
import { Emitter } from '../../src/core/emitter';
import { boardingPoint } from '../../src/sim/activities/westwind';
import { PILOT, PILOT_LINES, WestwindPilot } from '../../src/sim/activities/westwindPilot';
import type { SimEvents } from '../../src/sim/events';
import { dialogueKey, LINE_TAIL, lineSeconds, SPEECH } from '../../src/sim/speech';
import { TIDEGLASS } from '../../src/world/country/inlet';
import { PAVILION } from '../../src/world/country/raven';
import { FLIGHT_TIME, flightAt } from '../../src/world/westwind';
import { input, makeSim, world } from './helpers';

type Subtitle = SimEvents['subtitle'];

describe('Westwind pilot', () => {
  it.each([0, 1])('speaks each line from pier %i once, with time to look out the window', (from) => {
    const sim = makeSim();
    const calls: Subtitle[] = [];
    sim.events.on('subtitle', (e) => calls.push(e));
    expect(sim.activities.boardFlight(String(from))).toBe(true);
    for (let frame = 0; frame <= FLIGHT_TIME * 30; frame++) sim.activities.update(1 / 30);
    const cues = PILOT_LINES[from]!;
    expect(calls.filter(c => c.text).map(c => c.text)).toEqual(cues.map(c => c.text));
    expect(calls.at(-1)?.text).toBe('');
    expect(sim.activities.job).toBeNull();
    // Allow any pre-boarding line to finish before the first call.
    const longest = Math.max(...Object.values(SPEECH.dialogue).map(id => SPEECH.clips[id]! + LINE_TAIL));
    expect(cues[0].at).toBeGreaterThan(longest);
    for (const [i, { at, text }] of cues.entries()) {
      const id = SPEECH.dialogue[dialogueKey(PILOT, text)]!;
      expect(id).toMatch(/^dlg-pilot-/);
      const duration = SPEECH.clips[id]! + LINE_TAIL;
      expect(calls[i]).toMatchObject({ speaker: PILOT, text, duration });
      expect(duration).toBeLessThan(5);
      expect(at + duration).toBeLessThan((cues[i + 1]?.at ?? FLIGHT_TIME) - 4);
    }
  });

  it('points out landmarks on the correct side through the whole line', () => {
    const { sights, props, country } = world().layout;
    const castle = sights.find(s => s.id === 'castle')!.frame;
    const wheel = props.find(p => p.kind === 'ferris')!;
    const wheat = country.oddities.cropCircle;
    const side = (from: number, t: number, target: { x: number; z: number }) => {
      const p = flightAt(from, t);
      // Aircraft-local +x points to port.
      return (target.x - p.x) * Math.cos(p.heading) - (target.z - p.z) * Math.sin(p.heading);
    };
    for (const [from, name, target, sign] of [
      [0, 'Castle', castle, 1],
      [0, 'wheat', { x: wheat.cx, z: wheat.cz }, 1],
      [0, 'Raven Head', PAVILION, 1],
      [1, 'Tideglass', TIDEGLASS, -1],
      [1, 'Ferris wheel', wheel, -1],
    ] as const) {
      const { at, text } = PILOT_LINES[from].find(c => c.text.includes(name))!;
      for (let t = 0; t < lineSeconds(PILOT, text); t += 0.25) expect(sign * side(from, at + t, target)).toBeGreaterThan(0);
    }
    expect(side(1, FLIGHT_TIME, boardingPoint(0))).toBeGreaterThan(0);
  });

  it('skips missed views, leaves an ongoing conversation alone and never cuts its replacement', () => {
    const events = new Emitter<SimEvents>();
    const pilot = new WestwindPilot(events, 0);
    const heard: string[] = [];
    events.on('subtitle', e => heard.push(e.speaker));
    pilot.update(37);
    events.emit('subtitle', { speaker: 'Vera', text: 'Hello?', duration: 3 });
    pilot.update(38);
    pilot.update(42);
    expect(heard).toEqual(['Vera']);
    pilot.update(54);
    pilot.update(54);
    events.emit('subtitle', { speaker: 'Dex', text: 'Hey.', duration: 2 });
    pilot.end();
    expect(heard).toEqual(['Vera', PILOT, 'Dex']);
  });

  it('clears speech and subtitles immediately on an F skip', () => {
    const sim = makeSim();
    const heard: Subtitle[] = [];
    sim.events.on('subtitle', e => heard.push(e));
    expect(sim.activities.boardFlight('1')).toBe(true);
    sim.activities.update(PILOT_LINES[1][0].at);
    expect(heard.at(-1)?.speaker).toBe(PILOT);
    sim.players[0]!.input = input({ enterExit: true });
    sim.activities.update(1 / 60);
    expect(heard.at(-1)).toEqual({ speaker: '', text: '', duration: 0 });
    expect(sim.player.state).toBe('normal');
  });
});
