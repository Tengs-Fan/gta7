import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GrassBlades } from '../../src/render/city/grassBlades';
import { Curve } from '../../src/render/city/shapes';
import { NearIndex } from '../../src/render/city/shoreLand';
import { FlightCamera } from '../../src/render/flightCamera';
import { hasPassRange } from '../../src/render/passRange';
import { FLIGHT_TIME, flightAt } from '../../src/world/westwind';
import { world } from './helpers';

function lawn() {
  const blades = new GrassBlades(world().layout);
  blades.setEnabled(true);
  const camera = new THREE.PerspectiveCamera(51, 16 / 9, 0.3, 2400);
  const meshes = blades.group.children as THREE.InstancedMesh[];
  const uploads = () => meshes.reduce((n, m) => n + m.instanceMatrix.version, 0);
  const update = () => {
    camera.updateMatrixWorld();
    blades.update(camera.position.x, camera.position.z, camera);
  };
  return { blades, camera, meshes, uploads, update };
}

describe('High grass tiles', () => {
  it('trims invisible tails as the camera turns by the Saint-Azur sign without renumbering or losing live blades', () => {
    const { blades, camera, meshes, uploads, update } = lawn();
    const matrix = new THREE.Matrix4();
    const sphere = new THREE.Sphere();
    const frustum = new THREE.Frustum();
    camera.position.set(118, world().groundHeight(118, -292) + 2, -292);
    update();
    const planted = uploads();
    let candidates = 0, trimmed = 0, lost = 0;
    for (let i = 0; i < 12; i++) {
      camera.rotation.set(-0.08, i * Math.PI / 6, 0, 'YXZ');
      update();
      frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const mesh of meshes) {
        if (!mesh.visible) continue;
        if (!hasPassRange(mesh)) throw new Error('grass tile missing draw range');
        const count = mesh.count;
        const data = mesh.instanceMatrix;
        if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
        const inView = frustum.intersectsObject(mesh);
        if (inView) {
          mesh.selectRange(camera);
          candidates += count;
          trimmed += count - mesh.count;
        }
        // Check both the broad-phase sphere and the trimmed tail against the
        // transformed models and the shader's two fades.
        for (let k = inView ? mesh.count : 0; k < count; k++) {
          mesh.getMatrixAt(k, matrix);
          sphere.copy(mesh.geometry.boundingSphere!).applyMatrix4(matrix);
          if (!frustum.intersectsSphere(sphere)) continue;
          const d = Math.hypot(camera.position.x - matrix.elements[12], camera.position.z - matrix.elements[14]);
          const keep = Math.min(1, 36 / (d * d)) * (1 - THREE.MathUtils.smoothstep(d, 16, 22));
          if (keep > k / 4096 - 0.02) lost++;
        }
        if (inView) mesh.restoreRange();
        expect(mesh.count).toBe(count);
        expect(mesh.instanceMatrix).toBe(data);
      }
    }
    expect(lost).toBe(0);
    expect(trimmed).toBeGreaterThan(candidates * 0.1);
    expect(uploads()).toBe(planted);
    blades.dispose();
  });

  it('skips planting below the Westwind flyover in both directions', () => {
    const { blades, camera, uploads, update } = lawn();
    const ctl = new FlightCamera();
    for (const from of [0, 1]) for (let t = 38; t < 43; t++) {
      const elapsed = from ? FLIGHT_TIME - t : t;
      ctl.update(camera, { from, elapsed, pose: flightAt(from, elapsed) }, null, false);
      update();
    }
    expect(uploads()).toBe(0);
    blades.dispose();
  });

  it('plants the elevated lawn progressively when looking down without moving', () => {
    const { blades, camera, meshes, uploads, update } = lawn();
    const x = 110, z = -414;
    camera.position.set(x, 90, z);
    const look = (ahead: number) => {
      camera.lookAt(x, 0, z + ahead);
      update();
    };
    look(500);
    expect(uploads()).toBe(0);
    look(60);
    const partial = uploads();
    expect(partial).toBeGreaterThan(0);
    look(0);
    const full = uploads();
    expect(full).toBeGreaterThan(partial);
    expect(meshes.some((m) => m.visible && m.instanceMatrix.array[13]! > 1)).toBe(true);
    look(500);
    look(0);
    expect(uploads()).toBe(full);
    blades.setEnabled(false);
    look(0);
    expect(blades.group.visible).toBe(false);
    expect(uploads()).toBe(full);
    blades.dispose();
  });

  it('keeps the nearest kerb across square boundaries and the squarer side of a shared corner', () => {
    const line = (...points: number[]) => new Curve(Float64Array.of(...points));
    const index = new NearIndex([line(-80, 0, 0, 0), line(0, 0, 0, 80), line(-80, 15, 0, 15)], 24);
    expect(index.near(-16.01, 14)).toEqual({ curve: 2, s: 80 - 16.01, right: -1 });
    expect(index.near(-15.99, 1)).toEqual({ curve: 0, s: 80 - 15.99, right: 1 });
    expect(index.near(5, -1)).toEqual({ curve: 1, s: 0, right: -Math.sqrt(26) });
    expect(index.near(1, -5)).toEqual({ curve: 0, s: 80, right: -Math.sqrt(26) });
    expect(index.near(-40, -24.1)).toBeNull();
  });
});
