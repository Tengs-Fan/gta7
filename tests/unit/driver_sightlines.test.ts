import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadAssetsFromDisk, unloadAssets } from '../../src/render/assets/testing';
import { DriverCabin } from '../../src/render/driverCabin';
import { DriverCamera, ROAD_CABS } from '../../src/render/driverCamera';
import { VehicleView } from '../../src/render/vehicleView';
import { Vehicle } from '../../src/sim/entities';

await vi.hoisted(async () => {
  (await import('../support/canvasStub')).installCanvasStubs();
});

beforeAll(async () => {
  await loadAssetsFromDisk({ filter: e => e.kind === 'vehicle' });
});
afterAll(() => unloadAssets());

describe('Sightlines through the steering wheel', () => {
  it.each(ROAD_CABS)('%s clears the dials under braking and the speed and warning display at full lock', kind => {
    const v = new Vehicle(1, kind, 0, 0, 0, 0, 0x112233);
    const cab = new DriverCabin(kind);
    const view = new VehicleView(kind);
    const camera = new THREE.PerspectiveCamera(65, 16 / 9);
    const seat = new DriverCamera();
    const blockers = [cab.group.getObjectByName('driver-trim')!, cab.group.getObjectByName('driver-wheel')!];
    const live = cab.group.getObjectByName('driver-readings') as THREE.Mesh;
    const p = live.geometry.getAttribute('position');
    const ray = new THREE.Raycaster();
    const blocked: string[] = [];
    for (const { name, brake, steer, pitch } of [
      { name: 'rest', brake: 0, steer: 0, pitch: 0 },
      { name: 'dashboard glance', brake: 0, steer: 0, pitch: -0.22 },
      { name: 'braking', brake: 1, steer: 0, pitch: 0 },
      { name: 'full left', brake: 0, steer: -1, pitch: 0 },
      { name: 'full right', brake: 0, steer: 1, pitch: 0 },
    ]) {
      v.speed = v.forwardSpeed = brake || steer ? 30 : 0;
      v.gear = v.speed ? 3 : 1;
      v.steer = steer;
      v.controls.brake = brake;
      cab.sync(v, view, 1 / 60, 0, 0, 0);
      cab.group.updateMatrixWorld(true);
      seat.apply(camera, cab, v, 1, 68, false, 0, pitch);
      camera.updateMatrixWorld();
      ray.near = camera.near;

      function look(label: string, point: THREE.Vector3) {
        const target = live.localToWorld(point);
        ray.ray.origin.copy(camera.position);
        ray.ray.direction.subVectors(target, camera.position);
        ray.far = ray.ray.direction.length();
        ray.ray.direction.normalize();
        const hit = ray.intersectObjects(blockers, false)[0];
        if (hit) blocked.push(name + ' ' + label + ' behind ' + hit.object.name);
        const { x, y, z } = target.project(camera);
        if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) > 1) blocked.push(name + ' ' + label + ' outside the camera view');
      }

      look('brow', new THREE.Vector3(0, 0.064, 0.005));
      // Use the live quads to follow the actual mount and vehicle-specific dial sizes.
      for (let i = 0; i < p.count; i += 4) {
        const corner = (j: number) => new THREE.Vector3().fromBufferAttribute(p, i + j);
        if (i < 8) {
          // A rotated spoke can cross a few analogue ticks. The central LCD
          // and the centre of each lamp must remain clear at either lock.
          if (steer) continue;
          // The hub is 16 of the 78 printed mm up the needle sprite.
          const start = corner(0).lerp(corner(1), 0.5);
          const end = corner(2).lerp(corner(3), 0.5);
          const radius = start.distanceTo(end) * 56 / 78;
          const centre = start.lerp(end, 16 / 78);
          for (let deg = -120; deg <= 120; deg += 30) {
            const a = THREE.MathUtils.degToRad(deg);
            look((i === 0 ? 'tach ' : 'speed ') + deg, centre.clone().add(new THREE.Vector3(Math.sin(a) * radius, Math.cos(a) * radius, 0)));
          }
        } else {
          const cell = i / 4; // 2…5 are LCD digits and gear. Lamps follow.
          const samples = steer && cell >= 6 ? [0.5] : [0.2, 0.8];
          for (const t of samples) look('cell ' + cell, corner(0).lerp(corner(2), t));
        }
      }
    }
    cab.dispose();
    expect(blocked).toEqual([]);
  });
});
