import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GrassBlades } from '../../src/render/city/grassBlades';
import { Curve } from '../../src/render/city/shapes';
import { NearIndex } from '../../src/render/city/shoreLand';
import { FlightCamera } from '../../src/render/flightCamera';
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
