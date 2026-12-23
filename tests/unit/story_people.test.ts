// The contacts in person (src/sim/missions/people.ts): where they stand, what they mind, and the scenes played with them.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CameraController } from '../../src/render/camera';
import type { Character } from '../../src/sim/entities';
import { isWoman } from '../../src/sim/appearance';
import type { ContactId } from '../../src/sim/missions/contacts';
import { contactSpot, SCENE_MAX, type Shot } from '../../src/sim/missions/people';
import { missionSpots } from '../../src/sim/missions/spots';
import type { Sim } from '../../src/sim/sim';
import { Sim as SimClass } from '../../src/sim/sim';
import { input, makeSim, step, teleport } from './helpers';

const CHAPTER1 = ['wheels', 'delivery', 'repo', 'loose_lips', 'heatwave', 'big_score'];
const poiOf = (sim: Sim, id: ContactId) => sim.world.layout.pois.find((p) => p.id === id)!;

/** A sim with `done` passed and the player on `id`'s marker. */
function at(id: ContactId, done: string[]): { sim: Sim; who: Character } {
  const sim = makeSim({ ambient: false });
  for (const d of done) sim.progress.markDone(d);
  const poi = poiOf(sim, id);
  teleport(sim, poi.x, poi.z);
  step(sim, 0.2);
  return { sim, who: sim.missions.people.person(id)! };
}

function until(sim: Sim, pred: () => boolean, max: number, each?: () => void): number {
  let t = 0;
  for (; t < max && !pred(); t += 1 / 60) {
    sim.update(1 / 60, input());
    each?.();
  }
  expect(pred(), 'not reached in time').toBe(true);
  return t;
}

const MEETINGS: Array<[ContactId, string, string[]]> = [
  ['lou', 'wheels', []],
  ['lou', 'delivery', ['wheels']],
  ['lou', 'repo', ['wheels', 'delivery']],
  ['dex', 'loose_lips', ['wheels', 'delivery', 'repo']],
  ['vera', 'shadow_play', CHAPTER1],
  ['vera', 'room_service', [...CHAPTER1, 'shadow_play']],
  ['dex', 'heatwave', ['wheels', 'delivery', 'repo', 'loose_lips']],
  ['vera', 'showroom', [...CHAPTER1, 'shadow_play', 'room_service']],
  ['vera', 'off_the_road', [...CHAPTER1, 'shadow_play', 'room_service', 'showroom']],
];

describe('the contacts stand at their places', () => {
  it('beside their markers, off the marker, the walls and the garage bay, facing whoever comes', () => {
    const sim = makeSim({ ambient: false });
    for (const id of ['lou', 'dex', 'vera']) {
      const poi = poiOf(sim, id);
      const s = contactSpot(sim.world, poi);
      const d = Math.hypot(s.x - poi.x, s.z - poi.z);
      expect(d, id).toBeGreaterThan(2);
      expect(d, id).toBeLessThan(4);
      expect(sim.world.isFree(s.x, s.z, 0.45), id).toBe(true);
      expect(Math.cos(s.heading - Math.atan2(poi.x - s.x, poi.z - s.z)), id).toBeGreaterThan(0.99);
      if (poi.bay) expect(s.x > poi.bay.minX - 1 && s.x < poi.bay.maxX + 1 && s.z > poi.bay.minZ - 1 && s.z < poi.bay.maxZ + 1).toBe(false);
    }
  });

  it('each once their first job can come, as themselves, and gone with the player', () => {
    const { sim, who } = at('lou', []);
    expect(isWoman(who)).toBe(true);
    teleport(sim, poiOf(sim, 'dex').x, poiOf(sim, 'dex').z);
    step(sim, 0.2);
    expect(sim.missions.people.person('dex')).toBeNull();
    expect(sim.missions.people.person('lou')).toBeNull();
    expect(who.removed).toBe(true);
    const dex = at('dex', ['wheels', 'delivery', 'repo']).who;
    expect(isWoman(dex)).toBe(false);
    expect(isWoman(at('vera', CHAPTER1).who)).toBe(true);
  });

  it('nobody in a multiplayer game', () => {
    const sim = new SimClass({ seed: 5, multiplayer: true } as ConstructorParameters<typeof SimClass>[0]);
    const lou = poiOf(sim, 'lou');
    teleport(sim, lou.x, lou.z);
    step(sim, 0.5);
    expect(sim.characters.some((c) => c.contact)).toBe(false);
  });

  it('takes nothing from the random stream and no entity ids', () => {
    const a = at('lou', []).sim;
    const b = makeSim({ ambient: false });
    b.missions.people.update = () => {};
    teleport(b, poiOf(b, 'lou').x, poiOf(b, 'lou').z);
    step(b, 0.2);
    expect(a.newId()).toBe(b.newId());
    expect(a.rng.next()).toBe(b.rng.next());
  });
});

describe('what they mind', () => {
  it('nothing kills one: not bullets, a blast, fire or a car', () => {
    const { sim, who } = at('lou', []);
    sim.cheats.godMode = true;
    for (const kind of ['bullet', 'explosion', 'fire', 'melee'] as const) sim.combat.damageCharacter(who, 5000, sim.player, kind, 1, 0, 0);
    sim.combat.explosion(who.pos.x + 1, who.pos.y, who.pos.z, 7, 400, null, null);
    step(sim, 1);
    const v = sim.spawnVehicle('van', who.pos.x + 60, who.pos.z, 0);
    sim.onCharacterHitByVehicle(who, v, 30, 1, 0);
    step(sim, 12);
    expect(who.alive && !who.removed).toBe(true);
    expect(who.health).toBe(who.maxHealth);
    expect(who.state).toBe('normal');
    const home = contactSpot(sim.world, poiOf(sim, 'lou'));
    expect(Math.hypot(who.pos.x - home.x, who.pos.z - home.z)).toBeLessThan(0.6);
    expect(sim.missions.offers().map((d) => d.id)).toEqual(['wheels']);
  });

  it('a gun: hands up while it is on them, down again after', () => {
    const { sim, who } = at('dex', ['wheels', 'delivery', 'repo']);
    const p = sim.player;
    p.inventory.give('pistol', 20);
    p.inventory.current = 'pistol';
    const said: string[] = [];
    sim.events.on('subtitle', (e) => said.push(e.speaker));
    const a = Math.atan2(who.pos.x - p.pos.x, who.pos.z - p.pos.z);
    const aim = input({ aim: true, cameraYaw: a, aimOrigin: { x: p.pos.x, y: p.pos.y + 1.4, z: p.pos.z }, aimDir: { x: Math.sin(a), y: -0.05, z: Math.cos(a) } });
    step(sim, 0.5, aim);
    expect(who.brain!.mode).toBe('cower');
    expect(who.brain!.threat).toBe(p);
    expect(said).toEqual(['Dex Moreau']);
    step(sim, 3);
    expect(who.brain!.mode).toBe('stand');
  });

  it('a shot nearby: down for a moment, and still there', () => {
    const { sim, who } = at('lou', []);
    sim.events.emit('explosion', { x: who.pos.x + 12, y: 0, z: who.pos.z, radius: 5 });
    step(sim, 0.1);
    expect(who.brain!.mode).toBe('cower');
    step(sim, 5);
    expect(who.brain!.mode).toBe('stand');
  });

  it('turns to the player as he walks round them', () => {
    const { sim, who } = at('lou', []);
    const h = contactSpot(sim.world, poiOf(sim, 'lou')).heading;
    const [x, z] = [who.pos.x + Math.sin(h + 1) * 3, who.pos.z + Math.cos(h + 1) * 3];
    teleport(sim, x, z);
    step(sim, 1.5);
    const p = sim.player.pos;
    expect(Math.cos(who.heading - Math.atan2(p.x - who.pos.x, p.z - who.pos.z))).toBeGreaterThan(0.98);
  });
});

describe('scenes', () => {
  it.each(MEETINGS)('%s gives %s face to face: two or three angles, talking, in under 15 s', (id, mission, done) => {
    const { sim, who } = at(id, done);
    const heard = sim.missions.people;
    expect(sim.missions.start(mission)).toBe(true);
    step(sim, 0.05);
    expect(heard.scene?.contact).toBe(who);
    const shots = new Set<Shot>();
    let spoke = 0;
    const p = sim.player;
    const from = { ...p.pos };
    const t = until(sim, () => !heard.scene, SCENE_MAX + 1, () => {
      if (!heard.scene) return;
      shots.add(heard.scene.shot);
      if (who.talk?.speaks) spoke++;
      sim.update(1 / 60, input({ moveZ: 1 }));
    });
    expect(t).toBeLessThanOrEqual(SCENE_MAX + 0.1);
    expect(shots.size).toBeGreaterThanOrEqual(2);
    expect(spoke).toBeGreaterThan(120);
    // He stood still for it, and walks off after.
    expect(Math.hypot(p.pos.x - from.x, p.pos.z - from.z)).toBeLessThan(0.3);
    step(sim, 0.1);
    expect(sim.controlLock).toBe(0);
    step(sim, 1, input({ moveZ: 1 }));
    expect(Math.hypot(p.pos.x - from.x, p.pos.z - from.z)).toBeGreaterThan(1);
  });

  it('E goes on to the next line, the jump key past all of them', () => {
    const { sim } = at('dex', ['wheels', 'delivery', 'repo']);
    const said: string[] = [];
    sim.events.on('subtitle', (e) => e.text && said.push(e.text));
    sim.missions.start('loose_lips');
    step(sim, 0.6);
    sim.update(1 / 60, input({ interact: true }));
    step(sim, 0.1);
    expect(said.length).toBe(2);
    expect(sim.missions.scene).not.toBeNull();
    sim.update(1 / 60, input({ jump: true }));
    step(sim, 0.1);
    expect(sim.missions.scene).toBeNull();
    expect(sim.missions.active!.speaking).toBeNull();
    expect(said.length).toBe(2);
    expect(sim.player.inventory.current).toBe('fists');
  });

  it.each(MEETINGS)('when %s has said it all (%s), the view he gets back has both of them in it, side by side', (id, mission, done) => {
    const { sim, who } = at(id, done);
    const cam = new CameraController(16 / 9);
    cam.mode = 'play';
    cam.reset(sim);
    const frame = () => {
      sim.update(1 / 60, input({ cameraYaw: cam.yaw }));
      cam.update(1 / 60, sim, false);
    };
    sim.missions.start(mission);
    for (let i = 0; i < 90; i++) frame();
    expect(sim.missions.scene?.contact).toBe(who);
    sim.update(1 / 60, input({ jump: true }));
    for (let i = 0; i < 30; i++) frame();
    expect(sim.missions.scene).toBeNull();
    cam.camera.updateMatrixWorld(true);
    const on = (c: Character) => new THREE.Vector3(c.pos.x, c.pos.y + 1.4, c.pos.z).project(cam.camera);
    const [a, b] = [on(who), on(sim.player)];
    for (const q of [a, b]) {
      expect(q.z).toBeLessThan(1);
      expect(Math.max(Math.abs(q.x), Math.abs(q.y))).toBeLessThan(0.9);
    }
    expect(Math.abs(a.x - b.x)).toBeGreaterThan(0.2);
  });

  it('none while the police are after him, and trouble cuts one short with the job going on', () => {
    const wanted = at('dex', ['wheels', 'delivery', 'repo']).sim;
    wanted.wanted.setLevel(2);
    wanted.missions.start('loose_lips');
    step(wanted, 0.1);
    expect(wanted.missions.scene).toBeNull();
    expect(wanted.missions.active!.speaking).toBe('Dex Moreau');

    const { sim } = at('dex', ['wheels', 'delivery', 'repo']);
    sim.missions.start('loose_lips');
    step(sim, 1);
    expect(sim.missions.scene).not.toBeNull();
    sim.wanted.setLevel(1);
    step(sim, 0.1);
    expect(sim.missions.scene).toBeNull();
    expect(sim.missions.active!.speaking).toBe('Dex Moreau');
    expect(sim.controlLock).toBe(0);
  });

  it('a stroller about to walk through the shot is gone with the cut, one down the street is not', () => {
    const { sim, who } = at('lou', []);
    const near = sim.spawnCharacter('civilian', who.pos.x + 4, who.pos.z);
    const far = sim.spawnCharacter('civilian', who.pos.x + 25, who.pos.z);
    for (const c of [near, far]) c.owner = 'ped';
    sim.missions.start('wheels');
    until(sim, () => !!sim.missions.scene, 3);
    expect(near.removed).toBe(true);
    expect(far.removed).toBe(false);
  });

  it('gives him back the gun he held', () => {
    const { sim } = at('lou', ['wheels', 'delivery']);
    sim.player.inventory.give('smg', 30);
    sim.player.inventory.current = 'smg';
    sim.missions.people.begin('lou');
    expect(sim.player.inventory.current).toBe('fists');
    sim.missions.people.end(sim.missions.scene!);
    expect(sim.player.inventory.current).toBe('smg');
  });

  it('Lou takes the car in person, and the job is paid and saved before she says a word', () => {
    const { sim } = at('lou', []);
    const spots = missionSpots(sim.world);
    const saves: boolean[] = [];
    sim.events.on('saveRequested', () => saves.push(sim.missions.scene === null));
    teleport(sim, spots.lou.x + 40, spots.lou.z);
    sim.missions.start('wheels');
    until(sim, () => sim.missions.active!.objectiveText === 'Steal a car', 30);
    const car = sim.spawnVehicle('sedan', spots.louBay.x, spots.louBay.z, 0);
    sim.seat(sim.player, car, 0);
    until(sim, () => sim.missions.scene !== null, 5);
    expect(sim.missions.scene!.car).toBe(car);
    expect(sim.progress.hasDone('wheels')).toBe(true);
    expect(saves).toEqual([true]);
    until(sim, () => sim.missions.active === null, SCENE_MAX + 2);
    expect(sim.missions.scene).toBeNull();
    // She has more work, and is still there to give it.
    expect(sim.missions.people.person('lou')).not.toBeNull();
    expect(sim.missions.offers().map((d) => d.id)).toEqual(['delivery']);
  });

  it('still at her door after a job, he hears of the next one from her, once; not if he has gone', () => {
    for (const stays of [true, false]) {
      const { sim } = at('lou', []);
      const said: string[] = [];
      sim.events.on('subtitle', (e) => e.speaker === 'Mama Lou' && said.push(e.text));
      const bay = missionSpots(sim.world).louBay;
      teleport(sim, bay.x + 40, bay.z);
      sim.missions.start('wheels');
      until(sim, () => sim.missions.active!.objectiveText === 'Steal a car', 30);
      sim.seat(sim.player, sim.spawnVehicle('sedan', bay.x, bay.z, 0), 0);
      until(sim, () => sim.missions.active === null, 30);
      const spot = poiOf(sim, 'lou');
      teleport(sim, spot.x + (stays ? 0 : 30), spot.z);
      said.length = 0;
      step(sim, 14);
      expect(said.filter((l) => /^You still here/.test(l)).length).toBe(stays ? 1 : 0);
      expect(sim.missions.active).toBeNull();
      expect(sim.missions.offers().map((d) => d.id)).toEqual(['delivery']);
    }
  });

  it('Vera is indoors while her door is fought over, and out again after', () => {
    const { sim } = at('vera', [...CHAPTER1, 'shadow_play']);
    sim.cheats.godMode = true;
    sim.missions.start('room_service');
    until(sim, () => sim.missions.active!.objectiveText.startsWith('Defend'), SCENE_MAX + 2);
    expect(sim.missions.people.person('vera')).toBeNull();
    sim.missions.abandon();
    step(sim, 0.1);
    teleport(sim, poiOf(sim, 'vera').x + 300, poiOf(sim, 'vera').z);
    step(sim, 0.2);
    teleport(sim, poiOf(sim, 'vera').x + 90, poiOf(sim, 'vera').z);
    step(sim, 0.2);
    expect(sim.missions.people.person('vera')).not.toBeNull();
  });
});
