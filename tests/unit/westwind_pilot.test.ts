import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Emitter } from '../../src/core/emitter';
import { FlightCamera } from '../../src/render/flightCamera';
import { boardingPoint } from '../../src/sim/activities/westwind';
import { PILOT, PILOT_LINES, WestwindPilot } from '../../src/sim/activities/westwindPilot';
import type { SimEvents } from '../../src/sim/events';
import { dialogueKey, LINE_TAIL, lineSeconds, SPEECH } from '../../src/sim/speech';
import { CROWN_PEAK, crownGround } from '../../src/world/country/crown';
import { TIDEGLASS } from '../../src/world/country/inlet';
import { PAVILION } from '../../src/world/country/raven';
import { FERRIS_HUB } from '../../src/world/staticWorld';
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

  it('keeps landmarks in the tracking shot on the correct side through the whole line', () => {
    const { sights, props, country } = world().layout;
    const castle = sights.find(s => s.id === 'castle')!;
    const wheel = props.find(p => p.kind === 'ferris')!;
    const crane = props.find(p => p.kind === 'crane')!;
    const wheat = country.oddities.cropCircle;
    const view = new FlightCamera();
    const camera = new PerspectiveCamera(51, 4 / 3, 0.3, 2400);
    const side = (from: number, t: number, target: { x: number; z: number }) => {
      const p = flightAt(from, t);
      // Aircraft-local +x points to port.
      return (target.x - p.x) * Math.cos(p.heading) - (target.z - p.z) * Math.sin(p.heading);
    };
    for (const [from, name, target, height, sign] of [
      [0, 'Castle', castle.frame, castle.y + 11, 1],
      [0, 'wheat', { x: wheat.cx, z: wheat.cz }, 0, 1],
      [0, 'Crown', CROWN_PEAK, crownGround(CROWN_PEAK.x, CROWN_PEAK.z), 1],
      [0, 'Raven Head', PAVILION, PAVILION.y, 1],
      [1, 'Tideglass', TIDEGLASS, 26, -1],
      [1, 'Crown', CROWN_PEAK, crownGround(CROWN_PEAK.x, CROWN_PEAK.z), -1],
      [1, 'cranes', crane, crane.y + 30, -1],
      [1, 'Ferris wheel', wheel, wheel.y + FERRIS_HUB, -1],
    ] as const) {
      const { at, text } = PILOT_LINES[from].find(c => c.text.includes(name))!;
      for (let t = 0; t < lineSeconds(PILOT, text); t += 0.25) {
        const elapsed = at + t;
        expect(sign * side(from, elapsed, target)).toBeGreaterThan(0);
        view.update(camera, { from, elapsed, pose: flightAt(from, elapsed) }, null, false);
        camera.updateMatrixWorld();
        const p = new Vector3(target.x, height, target.z).project(camera);
        expect(Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)), `${name} at ${elapsed}s`).toBeLessThan(1);
      }
    }
    expect(side(1, FLIGHT_TIME, boardingPoint(0))).toBeGreaterThan(0);
  });

  it.each([0, 1])('brings the Crown Range summit into the tracking shot and the south window from pier %i', (from) => {
    const view = new FlightCamera(), camera = new PerspectiveCamera(51, 16 / 9, 0.3, 2400);
    const { x, z } = CROWN_PEAK;
    const peak = new Vector3(x, crownGround(x, z) + 0.25, z);
    for (const cabin of [false, true]) {
      if (cabin) { view.next(); view.next(); }
      for (const t of [87.5, 88, 88.5, 89]) {
        const elapsed = from ? FLIGHT_TIME - t : t;
        view.update(camera, { from, elapsed, pose: flightAt(from, elapsed) }, null, false);
        camera.updateMatrixWorld();
        const p = peak.clone().project(camera);
        const eye = camera.position;
        expect(world().lineOfSight(eye.x, eye.y, eye.z, peak.x, peak.y, peak.z)).toBe(true);
        expect(p.z).toBeLessThan(1);
        expect(Math.max(Math.abs(p.x), Math.abs(p.y))).toBeLessThan(0.92);
      }
    }
  });

  it('skips missed views, leaves an ongoing conversation alone and never cuts its replacement', () => {
    const events = new Emitter<SimEvents>();
    const pilot = new WestwindPilot(events, 0);
    const heard: string[] = [];
    events.on('subtitle', e => heard.push(e.speaker));
    const [, castle, wheat] = PILOT_LINES[0];
    pilot.update(castle.at - 1);
    events.emit('subtitle', { speaker: 'Vera', text: 'Hello?', duration: 3 });
    pilot.update(castle.at);
    pilot.update(castle.at + 4);
    expect(heard).toEqual(['Vera']);
    pilot.update(wheat.at);
    pilot.update(wheat.at);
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
