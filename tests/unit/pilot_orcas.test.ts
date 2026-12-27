import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildPilotOrcas } from '../../src/render/country/pilotOrcas';
import { inFrame, subjects } from '../../src/render/postcards';
import { seaUniforms } from '../../src/render/sea';
import { Sim } from '../../src/sim/sim';
import { SEABED_Y, WATER_Y } from '../../src/world/constants';
import { pilotTop } from '../../src/world/country/pilotRock';
import { teleport, world } from './helpers';

function encounter() {
  const sim = new Sim({ world: world(), police: false, ambient: false });
  const moving = new THREE.Group();
  const update = buildPilotOrcas({ moving }, seaUniforms());
  const pod = moving.getObjectByName('pilot-orcas')!;
  const mother = pod.getObjectByName('pilot-orca-mother')!;
  const calf = pod.getObjectByName('pilot-orca-calf')!;
  const eye = { x: -3997, y: 19.23, z: 440 };
  const draw = (time: number, render = time) => {
    sim.time = time;
    update(0, render, sim, eye);
  };
  return { sim, pod, mother, calf, eye, draw };
}

describe('Pilot Rock orcas', () => {
  it('keeps both animals over the deep shelf and alternates breaths and dives', () => {
    const { draw, mother, calf } = encounter();
    let bed = -Infinity, gap = Infinity, together = 0, alone = 0, under = 0;
    for (let tick = 0; tick < 224 * 4; tick++) {
      draw(tick / 4);
      for (const { position: { x, z } } of [mother, calf]) {
        bed = Math.max(bed, pilotTop(x, z, 5));
        if (x < -4095 || x > -3840 || z < 300 || z > 585) throw Error('Left the Pilot Rock channel');
      }
      gap = Math.min(gap, mother.position.distanceTo(calf.position));
      if (mother.visible && calf.visible) together++;
      else if (mother.visible || calf.visible) alone++;
      else under++;
    }
    expect(bed).toBe(SEABED_Y);
    expect(gap).toBeGreaterThan(3.5);
    expect(together / 4).toBeGreaterThan(20);
    expect(alone / 4).toBeGreaterThan(15);
    expect(under / 4).toBeGreaterThan(120);
  });

  it('can frame both fins at 5× on foot and freezes the entire pass in photo mode', () => {
    const { draw, sim, pod, eye } = encounter();
    for (const [time, x, y, z] of [[0.27, -3997, 19.23, 440], [56.55, -3913.5, 1.91, 293]]) {
      teleport(sim, x, z);
      Object.assign(eye, { x, y, z });
      draw(time);
      const views = subjects(sim.world, undefined, { pod, cabins: [], northernLights: false });
      const pair = views.find(s => s.id === 17)!;
      const camera = new THREE.PerspectiveCamera(12.65, 16 / 9, 0.1, 500);
      camera.position.set(x, y, z);
      camera.lookAt(pair.focus);
      camera.updateMatrixWorld();
      expect(inFrame(camera, sim.world, views)).toBe(17);
      const poses = () => pod.children.map(o => [o.visible, ...o.position.toArray(), ...o.quaternion.toArray()]);
      const before = poses();
      draw(time, time + 8);
      expect(poses()).toEqual(before);
    }
  });

  it('passes below swimmers and skiffs, and culls the whole group inland', () => {
    const { draw, sim, pod, mother, calf, eye } = encounter();
    draw(0);
    expect(mother.visible && calf.visible).toBe(true);
    const { x, z } = mother.position;
    teleport(sim, x, z);
    draw(0);
    expect(mother.position.y).toBeLessThan(WATER_Y - 2);
    expect(mother.visible || calf.visible).toBe(false);
    teleport(sim, eye.x, eye.z);
    sim.spawnVehicle('dinghy', x, z, 0);
    draw(0);
    expect(pod.children.some(o => o.visible)).toBe(false);
    eye.x = 0;
    draw(10.4);
    expect(pod.visible).toBe(false);
  });
});
