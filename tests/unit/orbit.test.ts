import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CameraController } from '../../src/render/camera';
import { linesOf, ORBIT_SETS } from '../../src/sim/orbitSets';
import { dialogueKey, SPEECH } from '../../src/sim/speech';
import { CURB_H } from '../../src/world/constants';
import { localX, localZ, toWorld } from '../../src/world/frame';
import { HALL, inOrbit, MIC, ORBIT_DOOR, RISER, STOOLS } from '../../src/world/orbit';
import { input, makeSim, step, teleport } from './helpers';

function club(hour = 21, multiplayer = false) {
  const s = makeSim({ police: false, shopPeople: true, startHour: hour, multiplayer });
  const f = s.world.orbit!;
  const place = (z: number, x = ORBIT_DOOR.x) => {
    const p = toWorld(f, x, z);
    teleport(s, p.x, p.z);
    s.player.heading = f.rot - Math.PI;
  };
  const enter = () => step(s, 1 / 60, input({ interact: true }));
  const staff = () => s.characters.filter(c => c.comic !== undefined);
  const audience = () => s.characters.filter(c => c.sit === 1 && inOrbit(f, c.pos.x, c.pos.z));
  const prompt = () => s.interactions.prompt() ?? '';
  const lines: string[] = [], sounds: string[] = [];
  s.events.on('subtitle', ({ text }) => lines.push(text));
  s.events.on('orbitCrowd', ({ kind }) => sounds.push(kind));
  return { s, f, place, enter, staff, audience, prompt, lines, sounds };
}

describe('Club Orbit on East Elm', () => {
  it('uses the doorway, raised stage, speaker cabinets and wall behind the sign', () => {
    const { s, place, f } = club(12);
    const p = s.player.pos;
    const walk = input({ moveZ: 1, cameraYaw: f.rot - Math.PI });
    place(1.45, ORBIT_DOOR.x + 1.44);
    step(s, 0.7, walk);
    expect(localZ(f, p.x, p.z)).toBeGreaterThan(0);
    place(1.45);
    step(s, 2, walk);
    expect(inOrbit(f, p.x, p.z)).toBe(true);
    expect(p.y).toBeCloseTo(CURB_H);
    place(-8.3, MIC.x - 1.28);
    step(s, 1.8, walk);
    expect(p.y).toBeCloseTo(CURB_H + RISER);
    expect(localZ(f, p.x, p.z)).toBeGreaterThan(HALL.minZ + 0.72);
    expect(localZ(f, p.x, p.z)).toBeLessThan(MIC.z);
    place(-8.3, MIC.x + 3.02);
    step(s, 1.6, walk);
    expect(localZ(f, p.x, p.z)).toBeGreaterThan(-9.87);
  });

  it('frames the room from the mic and lifts clear of the player when backing up against the sign', () => {
    const { s, f, place } = club(19);
    place(MIC.z - 0.6);
    const cam = new CameraController(16 / 9);
    cam.mode = 'play';
    cam.reset(s);
    cam.yaw = f.rot;
    cam.pitch = -0.14;
    const dir = new Vector3();
    for (let i = 0; i < 120; i++) {
      s.update(1 / 60, input({ moveZ: i < 20 ? 0 : -1, cameraYaw: f.rot }));
      cam.update(1 / 60, s, false);
      const look = Math.asin(cam.camera.getWorldDirection(dir).y);
      if (i === 19) expect(look).toBeGreaterThan(-0.3);
      expect(look).toBeGreaterThan(-0.74);
      const c = cam.camera.position;
      expect(localZ(f, c.x, c.z)).toBeGreaterThan(HALL.minZ + 0.5);
      expect(cam.playerFade).toBe(1);
      const head = new Vector3(s.player.pos.x, s.player.pos.y + 1.58, s.player.pos.z);
      expect(head.sub(c).dot(dir)).toBeGreaterThan(0.78);
    }
    expect(localZ(f, s.player.pos.x, s.player.pos.z)).toBeLessThan(MIC.z - 1.05);
  });

  it('waits until 8 PM by choice, then starts only when the player comes in', () => {
    const { s, place, enter, staff, audience, prompt, lines } = club(14);
    place(1.45);
    step(s, 0.3);
    expect(prompt()).toContain('wait until 8 PM');
    expect(staff()).toHaveLength(0);
    enter();
    step(s, 2);
    expect(s.clock.hours).toBeCloseTo(20, 1);
    expect(staff()).toHaveLength(3);
    expect(audience()).toHaveLength(STOOLS.length);
    expect(prompt()).toContain('inside');
    expect(lines).toEqual([]);
    place(-3);
    step(s, 1);
    expect(lines).toEqual([ORBIT_SETS[0].opener[0]]);
    expect(s.controlLock).toBe(0);
    expect(staff()[0]!.talk?.speaks).toBe(true);
    place(1.5);
    step(s, 0.1);
    expect(lines.at(-1)).toBe('');
    expect(staff()[0]!.talk).toBeNull();
    place(-4);
    step(s, 4);
    expect(lines.at(-1)).toBe(ORBIT_SETS[0].opener[1]);
    place(61);
    step(s, 0.1);
    expect(staff()).toHaveLength(0);
    expect(audience()).toHaveLength(0);
  });

  it.each([true, false])('walks all three acts to the mic, with the player answering %s', answer => {
    const { s, f, place, prompt, enter, staff, audience, lines, sounds } = club();
    place(-5);
    for (const [i, set] of ORBIT_SETS.entries()) {
      for (const text of linesOf(set)) expect(SPEECH.clips[SPEECH.dialogue[dialogueKey(set.name, text)]!]).toBeGreaterThan(0);
      for (let n = 0; n < 230 && !prompt().includes('raise your hand'); n++) step(s, 0.1);
      expect(prompt()).toContain('raise your hand');
      const c = staff()[i]!;
      expect(localX(f, c.pos.x, c.pos.z)).toBeCloseTo(MIC.x, 0);
      expect(localZ(f, c.pos.x, c.pos.z)).toBeCloseTo(MIC.z, 0);
      expect(c.talk?.speaks).toBe(true);
      expect(lines).toEqual([...set.opener, set.question]);
      if (answer) {
        enter();
        expect(s.player.hailTimer).toBeGreaterThan(0);
        expect(prompt()).toBe('');
      }
      for (let n = 0; n < 300 && !sounds.includes('laugh'); n++) step(s, 0.1);
      expect(s.player.hailTimer).toBe(0);
      expect(lines).toEqual([...set.opener, set.question, ...(answer ? set.yes : set.quiet), ...set.closer]);
      expect(sounds).toEqual(['prepare', 'chuckle', 'chuckle', 'laugh']);
      expect(audience().every(c => c.ovation?.finale)).toBe(true);
      expect(new Set(audience().map(c => c.ovation!.age)).size).toBe(STOOLS.length);
      step(s, 3.75);
      expect(prompt()).toContain(ORBIT_SETS[(i + 1) % ORBIT_SETS.length]!.name);
      lines.length = sounds.length = 0;
      enter();
    }
  });

  it('cancels the show if violence breaks out and leaves an unrelated subtitle alone', () => {
    const { s, place, staff, prompt, lines } = club();
    place(-3.6);
    step(s, 1.2);
    s.events.emit('subtitle', { speaker: 'Lou', text: 'Hey!', duration: 2 });
    s.player.punchTimer = 0.34;
    step(s, 0.1);
    expect(lines.at(-1)).toBe('Hey!');
    expect(prompt()).toContain('cancelled');
    expect(staff().every(c => !c.talk && c.brain?.mode === 'cower')).toBe(true);
    step(s, 7);
    expect(lines.at(-1)).toBe('Hey!');
  });

  it('finishes a late set before closing and keeps the offer off the roof and out of multiplayer', () => {
    const { s, place, prompt, lines } = club(1.99);
    place(-3.6);
    s.player.pos.y = 15;
    expect(prompt()).toBe('');
    place(-3.6);
    step(s, 50);
    expect(lines.at(-1)).toBe(ORBIT_SETS[0].closer[1]);
    expect(prompt()).toContain('wait until 8 PM');
    const room = club(21, true);
    room.place(-3.6);
    step(room.s, 2);
    expect(room.staff()).toHaveLength(0);
    expect(room.prompt()).toBe('');
    expect(room.lines).toEqual([]);
  });
});
