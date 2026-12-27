import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { CountryView } from '../../src/render/country';
import { buildMailRound } from '../../src/render/country/mailRound';
import { Overhangs } from '../../src/render/overhangs';
import { setCounterKey } from '../../src/render/people/counterLight';
import { rainOnClothes } from '../../src/render/people/wetClothes';
import { isWoman } from '../../src/sim/appearance';
import { mailState } from '../../src/sim/letters/state';
import { applyExt, serializeExt } from '../../src/sim/saveExt';
import { Sim } from '../../src/sim/sim';
import { GROVE_HOUSE, MAIL_ROUND } from '../../src/world/country/mailRound';
import { installCanvasStubs } from '../support/canvasStub';
import { input, step, teleport, world } from './helpers';

installCanvasStubs();
const w = world();
const stop = MAIL_ROUND[1]!;
const bike = { x: stop.x + 5.09, y: 2.02, z: stop.z };
const foot = { x: stop.x - 2, y: 1.77, z: stop.z + 1.635 };

function fixture() {
  const statics = new THREE.Group(), textures: THREE.Texture[] = [];
  const view = {
    moving: new THREE.Group(),
    city: { materials: { facadeWalls: [] }, overhangs: new Overhangs(), kitTextures: textures },
    add: (g: THREE.BufferGeometry, m: THREE.Material) => statics.add(new THREE.Mesh(g, m)),
  } as unknown as CountryView;
  buildMailRound(view);
  const grove = view.grove!;
  const { room } = grove;
  const delivered = room.getObjectByName('grove-letter')!;
  const curtain = room.getObjectByName('grove-curtain')!;
  const sim = new Sim({ world: w, ambient: false, police: false });
  sim.progress.markDone('wheels');
  Object.assign(mailState(sim)!, { stage: 'round', delivery: 1, tracking: true });
  teleport(sim, stop.x, stop.z);
  step(sim, 0.15);
  const resident = () => grove.residents(sim.characters, sim, bike).at(-1)!;
  return { grove, room, statics, textures, delivered, curtain, sim, resident };
}

describe('Grove House on the mail round', () => {
  it('opens for the second letter, looks at the courier and phones Nell even if tracking is paused', () => {
    const { grove, sim, resident, curtain, delivered } = fixture();
    const c = resident();
    expect(sim.characters).not.toContain(c);
    expect(isWoman(c)).toBe(true);
    expect(rainOnClothes(c, 1)).toBe(0);
    expect(delivered.visible).toBe(false);
    expect(curtain.scale.x).toBe(1);
    expect(sim.interactions.prompt()).toContain('Grove House');
    sim.update(1 / 30, input({ interact: true }));
    expect(mailState(sim)!.delivery).toBe(2);
    expect(resident()).toBe(c);
    expect(delivered.visible).toBe(false);
    const posted = sim.time;
    sim.time = posted + 0.52;
    resident();
    expect(c.regard).toBe(sim.player);
    expect(curtain.scale.x).toBeLessThan(1);
    expect(delivered.visible).toBe(false);
    mailState(sim)!.tracking = false;
    sim.time = posted + 3.23;
    resident();
    expect(c.act).toBe('call');
    expect(c.regard).toBeNull();
    expect(curtain.scale.x).toBeLessThan(0.25);
    expect(delivered.visible).toBe(true);
    // Load at the same stage. Keep the letter without replaying the call.
    const reload = new Sim({ world: w, ambient: false, police: false });
    reload.progress.markDone('wheels');
    applyExt(reload, serializeExt(sim));
    const seen = () => grove.residents(reload.characters, reload, foot).at(-1)!;
    seen();
    reload.time += 4;
    expect(seen().act).toBe('none');
    expect(delivered.visible).toBe(true);
    for (const stage of ['base', 'summit', 'decide', 'sent', 'kept'] as const) {
      Object.assign(mailState(reload)!, { stage, delivery: 0 });
      expect(seen().act).toBe('none');
      expect(delivered.visible).toBe(true);
    }
    // Joining a room keeps the inhabited view without carrying over a
    // private delivery, or adding a player slot or a replicated civilian.
    const online = new Sim({ world: w, multiplayer: true, ambient: false, police: false });
    const local = grove.residents(online.characters, online, foot);
    expect(local).toHaveLength(online.characters.length + 1);
    expect(online.characters).not.toContain(c);
    expect(mailState(online)).toBeUndefined();
    expect(delivered.visible).toBe(false);
    expect(curtain.scale.x).toBe(1);
  });

  it('clears the sightline into the kitchen from the scooter and on foot, sharing the enamel and kitchen lighting', () => {
    const { sim, resident, room, statics, textures, grove } = fixture();
    const c = resident();
    const head = new THREE.Vector3(c.pos.x, c.pos.y + 1.606, c.pos.z);
    expect(head.z).toBeLessThan(GROVE_HOUSE.maxZ);
    const ray = new THREE.Raycaster();
    const sightline = (eye: typeof bike) => {
      room.updateMatrixWorld(true);
      const origin = new THREE.Vector3(eye.x, eye.y, eye.z);
      ray.set(origin, head.clone().sub(origin).normalize());
      ray.far = origin.distanceTo(head);
      return ray.intersectObjects([room, statics], true).filter(hit => hit.object.visible);
    };
    expect(sightline(bike)[0]?.object.name).toBe('grove-curtain');
    mailState(sim)!.delivery++;
    resident();
    sim.time += 1.61;
    resident();
    expect(sightline(bike)).toHaveLength(0);
    expect(sightline(foot)).toHaveLength(0);
    expect(textures).toHaveLength(1);
    let triangles = 0;
    for (const mesh of room.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[]) {
      expect(mesh.material.map).toBe(textures[0]);
      triangles += mesh.geometry.index!.count / 3;
    }
    expect(triangles).toBeLessThan(1900);
    const key = { at: { value: new THREE.Vector3() }, light: { value: new THREE.Color() }, scale: { value: 1 } };
    expect(setCounterKey(foot, w, key, 1, 1)).toBe(true);
    expect(key.at.value.distanceTo(head)).toBeLessThan(1);
    const far = { ...bike, z: bike.z + 55 };
    expect(setCounterKey(far, w, key, 1, 0)).toBe(false);
    expect(grove.residents(sim.characters, sim, far)).toBe(sim.characters);
    expect(grove.residents(sim.characters, sim, { ...bike, z: bike.z - 3 })).toBe(sim.characters);
    expect(room.visible).toBe(false);
  });
});
