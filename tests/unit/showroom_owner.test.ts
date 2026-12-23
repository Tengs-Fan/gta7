// Showroom Condition: the Nightjar's owner is asleep in it. He keeps his seat when the player steals it, judges the
// driving (one remark at a time, none twice, silent while Vera speaks), is there again on a retry, comes to no harm, and
// is somebody like any other once the job is over.

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CameraController } from '../../src/render/camera';
import type { Shot } from '../../src/sim/missions/people';
import type { Character, Vehicle } from '../../src/sim/entities';
import type { Sim } from '../../src/sim/sim';
import { lineSeconds } from '../../src/sim/speech';
import { SHOWROOM_CONDITION } from '../../src/sim/missions/vera';
import { driveTo, idle, Listener, park } from './drive_listener';
import { gameSim } from './story2_bots';
import { chapter2Spots } from '../../src/sim/missions/spots';
import { input, step } from './helpers';

const OWNER = 'The Owner';
interface Said {
  at: number;
  who: string;
  text: string;
  s: number;
}

function start(seed = 3): { sim: Sim; car: Vehicle; owner: Character; said: Said[] } {
  const sim = gameSim('showroom', seed);
  sim.cheats.godMode = true;
  const said: Said[] = [];
  sim.events.on('subtitle', (e) => e.text && said.push({ at: sim.time, who: e.speaker, text: e.text, s: lineSeconds(e.speaker, e.text) }));
  step(sim, 0.5);
  sim.missions.start('showroom');
  idle(sim, () => sim.missions.active?.objectiveText === 'Steal the yellow Nightjar GT', 40);
  const car = sim.missions.active!.vehicles.find((v) => v.kind === 'sports')!;
  return { sim, car, owner: car.passengers[0]!, said };
}

function steal(sim: Sim, car: Vehicle): void {
  for (const g of sim.missions.active!.characters) if (g.role === 'gang') sim.removeCharacter(g);
  sim.player.pos.x = car.pos.x + Math.cos(car.heading) * 1.8;
  sim.player.pos.z = car.pos.z - Math.sin(car.heading) * 1.8;
  sim.update(1 / 60, input({ enterExit: true }));
  for (let t = 0; t < 6 && sim.player.vehicle !== car; t += 1 / 60) sim.update(1 / 60, input());
  expect(sim.player.vehicle).toBe(car);
}

describe("Showroom Condition: the car's owner", () => {
  it('is in it, stays in it, and talks one line at a time all the way to the hotel, where he gets out', () => {
    const { sim, car, owner, said } = start();
    expect(owner).toBeTruthy();
    steal(sim, car);
    expect(car.passengers[0]).toBe(owner);
    const spots = chapter2Spots(sim.world);
    sim.cheats.godMode = true;
    const ear = new Listener(sim);
    expect(driveTo(sim, car, spots.curb, 4, ear)).toBe(true);
    const his = said.filter((l) => l.who === OWNER);
    console.log(said.map((l) => `${l.at.toFixed(0)} ${l.who}: ${l.text}`).join('\n'), `\nlongest silence ${ear.longest.toFixed(0)} s, condition ${car.condition.toFixed(2)}`);
    expect(his.length).toBeGreaterThan(4);
    expect(new Set(his.map((l) => l.text)).size).toBe(his.length);
    for (let i = 1; i < his.length; i++) expect(his[i]!.at - his[i - 1]!.at).toBeGreaterThan(8);
    // Never into somebody else's line.
    for (const l of his) for (const o of said) if (o !== l && o.at <= l.at) expect(l.at).toBeGreaterThan(o.at + o.s - 0.1);
    expect(ear.longest).toBeLessThan(40);
    // (The bot does not slow down for the kerb.)
    park(car, spots.curb);
    const good = car.condition >= SHOWROOM_CONDITION;
    for (let t = 0; t < 30 && !sim.progress.missionsDone.includes('showroom'); t += 1 / 60) sim.update(1 / 60, input({ brake: car.speed > 1 ? 1 : 0 }));
    expect(sim.progress.missionsDone.includes('showroom')).toBe(true);
    idle(sim, () => !sim.missions.active, 40);
    expect(owner.vehicle).toBeNull();
    expect(said.some((l) => l.text === 'Kai. There is a man in my car.')).toBe(true);
    expect(said.some((l) => l.text.startsWith(good ? 'Not a scratch' : 'He looked at the dents'))).toBe(true);
    step(sim, 1);
    expect(owner.contact).toBe('');
  }, 60_000);

  it('at the hotel all three stand together, and he is seen while he speaks', () => {
    const { sim, car, owner } = start();
    steal(sim, car);
    const { curb } = chapter2Spots(sim.world);
    car.pos.x = curb.x;
    car.pos.z = curb.z;
    car.vel.x = car.vel.z = 0;
    const cam = new CameraController(16 / 9);
    cam.mode = 'play';
    cam.reset(sim);
    const frame = () => {
      sim.update(1 / 60, input({ cameraYaw: cam.yaw }));
      cam.update(1 / 60, sim, false);
    };
    for (let t = 0; t < 20 && !sim.missions.scene; t += 1 / 60) frame();
    const vera = sim.missions.scene!.contact;
    const on = (c: { pos: { x: number; y: number; z: number } }, y = 1.5) => new THREE.Vector3(c.pos.x, c.pos.y + y, c.pos.z).project(cam.camera);
    const seen = (q: THREE.Vector3) => q.z < 1 && Math.abs(q.x) < 0.9 && Math.abs(q.y) < 0.85;
    const shots = new Map<Shot, string>();
    let his = 0;
    let hisSeen = 0;
    let crown = -1;
    for (let t = 0; t < 20 && sim.missions.scene; t += 1 / 60) {
      frame();
      const s = sim.missions.scene;
      if (!s) break;
      cam.camera.updateMatrixWorld(true);
      const [v, k, o, c] = [on(vera), on(sim.player), on(owner), on(car, 0.6)];
      const at = (q: THREE.Vector3) => `${q.x.toFixed(2)},${q.y.toFixed(2)}${q.z < 1 ? '' : ' behind'}`;
      if (!shots.has(s.shot)) shots.set(s.shot, `vera ${at(v)} | kai ${at(k)} | owner ${at(o)} | car ${at(c)}`);
      if (s.shot === 'wide') {
        // Kai, the owner and the car, none before another.
        expect([k, o, c].map(seen), shots.get('wide')).toEqual([true, true, true]);
        const xs = [k.x, o.x, c.x].sort((a, b) => a - b);
        expect(Math.min(xs[1]! - xs[0]!, xs[2]! - xs[1]!), shots.get('wide')).toBeGreaterThan(0.2);
      }
      if (sim.missions.active?.speaking !== OWNER) continue;
      his++;
      // (The bars of a scene take a twelfth of the picture above and below: his hair stays under them.)
      const top = on(owner, 1.86 * owner.appearance.height);
      crown = Math.max(crown, top.y);
      if (s.shot === 'guest' && seen(o) && top.y < 0.82 && !seen(v) && !seen(k)) hisSeen++;
    }
    console.log([...shots].map(([s, l]) => `[shot] ${s}: ${l}`).join('\n'), `\ncar ${Math.hypot(car.pos.x - vera.pos.x, car.pos.z - vera.pos.z).toFixed(1)} m from Vera, his line ${his} ticks, seen ${hisSeen}, his crown at ${crown.toFixed(2)}`);
    expect(his).toBeGreaterThan(120);
    expect(hisSeen).toBeGreaterThan(his * 0.95);
  }, 30_000);

  it('complains about a crash before anything else, and praises twenty clean seconds', () => {
    const { sim, car, said } = start();
    steal(sim, car);
    // Round and round without a scratch.
    const hold = (s: number) => {
      for (let t = 0; t < s; t += 1 / 60) {
        car.vel.x = Math.sin(car.heading) * 9;
        car.vel.z = Math.cos(car.heading) * 9;
        const { x, z } = car.pos;
        sim.update(1 / 60, input());
        car.pos.x = x;
        car.pos.z = z;
      }
    };
    hold(45);
    expect(said.filter((l) => l.who === OWNER).at(0)!.text).toMatch(/^Mm\? Who are you/);
    hold(40);
    expect(said.some((l) => l.text.startsWith('You braked early'))).toBe(true);
    const n = said.length;
    hold(10);
    car.health -= car.spec.health * 0.1;
    hold(3);
    expect(said.slice(n).filter((l) => l.who === OWNER).at(-1)!.text).toMatch(/^That panel was perfect/);
  });

  it('is unharmed by a bullet, and gets out and goes his way when the job is given up', () => {
    const { sim, car, owner } = start();
    steal(sim, car);
    sim.combat.damageCharacter(owner, 500, null, 'bullet', 1, 0, 0);
    expect(owner.alive).toBe(true);
    sim.missions.abandon();
    step(sim, 4);
    expect(owner.vehicle).toBeNull();
    expect(owner.contact).toBe('');
    expect(owner.alive).toBe(true);
  });

  it('is aboard again on a retry', () => {
    const { sim, car } = start();
    steal(sim, car);
    step(sim, 1);
    expect(sim.missions.active!.checkpointReached).toBe(1);
    sim.removeVehicle(car);
    step(sim, 3);
    expect(sim.missions.retryOffer()?.id).toBe('showroom');
    for (let t = 0; t < 8 && !sim.missions.active; t += 0.2) {
      sim.update(1 / 60, input({ interact: true }));
      step(sim, 0.2);
    }
    step(sim, 3);
    const again = sim.missions.active!.vehicles.find((v) => v.kind === 'sports')!;
    expect(again).not.toBe(car);
    expect(again.passengers[0]?.contact).toBe('owner');
  });
});
