import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildOrcas } from '../../src/render/country/tideglassOrcas';
import { inFrame, nearestPostcard, POSTCARDS, subjects } from '../../src/render/postcards';
import { StaticGrid } from '../../src/world/colliders';
import { CURB_H } from '../../src/world/constants';
import { TIDEGLASS } from '../../src/world/country/inlet';
import { world } from './helpers';

const w = world();

function views(t = 0) {
  const pod = buildOrcas();
  pod.group.position.set(TIDEGLASS.x, CURB_H, TIDEGLASS.z);
  pod.update(t);
  return subjects(w, pod.group);
}

function camera(x: number, z: number, focus: THREE.Vector3) {
  const c = new THREE.PerspectiveCamera(58, 16 / 9, 0.1, 450);
  c.position.set(x, w.groundHeight(x, z) + 1.6, z);
  c.lookAt(focus);
  c.updateMatrixWorld();
  return c;
}

describe('Composing Saint-Azur postcards', () => {
  const items = views();
  const poses = [[524, 40], [216, -166], [118, -292], [-910, -255], [-2254, 116], [-2810, 126], [-2483, 298], [-2690, 258]];

  POSTCARDS.forEach((place, id) => {
    it('can photograph ' + place.name + ' on foot, with a clear sightline and enough room in the frame', () => {
      const [x, z] = poses[id];
      expect(nearestPostcard(w, x, z)).toBe(id);
      // Select the nearer bridge tower on the approach from Les Collines.
      const { focus } = items.find(s => s.id === id && (id !== 4 || s.focus.x === -2330))!;
      expect(w.isFree(x, z, 0.4)).toBe(true);
      const c = camera(x, z, focus);
      expect(inFrame(c, w, items)).toBe(id);
      // Slide the film out of the way while keeping the same look direction.
      c.setViewOffset(1600, 900, 812, 0, 1600, 900);
      expect(inFrame(c, w, items)).toBeNull();
      c.clearViewOffset();
      c.rotateY(Math.PI);
      c.updateMatrixWorld();
      expect(inFrame(c, w, items)).toBeNull();
    });
  });

  it('recognizes either green tower, rejects a cropped tower even when the focus is dead centre', () => {
    const c = camera(-2374, 116, items.find(s => s.id === 4)!.focus);
    expect(inFrame(c, w, items)).toBe(4);
    c.zoom = 5;
    c.updateProjectionMatrix();
    expect(inFrame(c, w, items)).toBeNull();
  });

  it('rejects an edge-on wheel and the back of the heron wall', () => {
    expect(inFrame(camera(603, 109, items[0].focus), w, items)).toBeNull();
    expect(inFrame(camera(209, -138, items[1].focus), w, items)).toBeNull();
  });

  it('requires a clear line of sight through the actual city', () => {
    const c = camera(524, 40, items[0].focus);
    const barrier = new StaticGrid(500, 0, 630, 80, 12);
    const blocker = barrier.addCircle(552, 40, 4, 0, 40, 'building', -1, true);
    expect(inFrame(c, { grid: barrier }, items)).toBeNull();
    blocker.broken = true;
    expect(inFrame(c, { grid: barrier }, items)).toBe(0);
  });

  it('uses both orcas at their current positions and the actual viewing ring', () => {
    const first = items.find(s => s.id === 6)!;
    const c = camera(-2483, 298, first.focus);
    expect(inFrame(c, w, views())).toBe(6);
    expect(inFrame(camera(-2491, 298, first.focus), w, items)).toBeNull();
    c.zoom = 2;
    c.updateProjectionMatrix();
    expect(inFrame(c, w, views(7))).toBeNull();
    expect(inFrame(c, w, subjects(w))).toBeNull();
  });
});
