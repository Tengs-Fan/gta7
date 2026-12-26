import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildOrcas } from '../../src/render/country/tideglassOrcas';
import { Bighorns } from '../../src/render/country/life/herd';
import { LookoutCamera } from '../../src/render/lookout';
import { cabinOrigin } from '../../src/render/tramCamera';
import { COAST, HIGH_COUNTRY, inFrame, nearestPostcard, POSTCARDS, subjects, tourOf } from '../../src/render/postcards';
import { StaticGrid } from '../../src/world/colliders';
import { CURB_H } from '../../src/world/constants';
import { cavernAxis } from '../../src/world/country/cavern';
import { TRAM_STOPS } from '../../src/world/country/kestrelLift';
import { KESTREL_SCOPE } from '../../src/world/country/kestrelTrail';
import { OPAL_SCOPE } from '../../src/world/country/opalScope';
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
  const poses = [[524, 40], [216, -166], [118, -292], [-910, -255], [-3022, 116], [-3578, 126], [-3251, 298], [-3458, 258]];

  POSTCARDS.slice(0, COAST.count).forEach((place, id) => {
    it('can photograph ' + place.name + ' on foot, with a clear sightline and enough room in the frame', () => {
      const [x, z] = poses[id];
      expect(nearestPostcard(w, x, z)).toBe(id);
      // Select the nearer bridge tower on the approach from Les Collines.
      const { focus } = items.find(s => s.id === id && (id !== 4 || s.focus.x === -3098))!;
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
    const c = camera(-3142, 116, items.find(s => s.id === 4)!.focus);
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
    const c = camera(-3251, 298, first.focus);
    expect(inFrame(c, w, views())).toBe(6);
    expect(inFrame(camera(-3259, 298, first.focus), w, items)).toBeNull();
    c.zoom = 2;
    c.updateProjectionMatrix();
    expect(inFrame(c, w, views(7))).toBeNull();
    expect(inFrame(c, w, subjects(w))).toBeNull();
  });
});

describe('High Country postcards', () => {
  const still = { cabins: [], northernLights: false };
  const scope = new LookoutCamera();
  function through(site: 'opal' | 'kestrel') {
    const c = new THREE.PerspectiveCamera(68, 16 / 9, 0.1, 2400);
    scope.reset();
    scope.update(c, true, site);
    c.updateMatrixWorld();
    return c;
  }

  it('keeps every existing print ID with its original poster', () => {
    expect(POSTCARDS.filter((_, id) => tourOf(id) === COAST).map(p => p.id)).toEqual(['pier', 'elm', 'castle', 'grain', 'bridge', 'market', 'orcas', 'kiln']);
    expect(POSTCARDS.filter((_, id) => tourOf(id) === HIGH_COUNTRY).map(p => p.id)).toEqual(['ram', 'reach', 'tram', 'aurora']);
    expect(HIGH_COUNTRY.count).toBe(4);
  });

  it('holds the ram in the paused frame and requires a close enough view', () => {
    const { x, z } = OPAL_SCOPE;
    expect(nearestPostcard(w, x, z)).toBe(8);
    const herd = new Bighorns();
    const list = subjects(w, undefined, { ...still, ram: herd.target });
    scope.ram = herd.target;
    const c = through('opal');
    expect(inFrame(c, w, list)).toBe(8);
    expect(inFrame(c, w, subjects(w, undefined, still))).toBeNull();
    expect(inFrame(camera(x, z, list.find(s => s.id === 8)!.focus), w, list)).toBeNull();
    for (let i = 0; i < 600; i++) herd.update(1 / 30, []);
    expect(inFrame(c, w, list)).toBe(8);
    expect(inFrame(c, w, subjects(w, undefined, { ...still, ram: herd.target }))).toBeNull();
  });

  it('recognizes both portals through the passage but rejects the headland over it', () => {
    const z = -175, x = cavernAxis(z);
    const list = subjects(w, undefined, still);
    expect(nearestPostcard(w, x, z)).toBe(9);
    const ends = list.filter(s => s.id === 9);
    expect(ends).toHaveLength(2);
    for (const end of ends) {
      const c = camera(x, z, end.focus);
      expect(inFrame(c, w, list)).toBeNull();
      c.position.y = -0.6;
      c.lookAt(end.focus);
      c.updateMatrixWorld();
      expect(inFrame(c, w, list)).toBe(9);
      c.zoom = 5;
      c.updateProjectionMatrix();
      expect(inFrame(c, w, list)).toBeNull();
    }
  });

  it('photographs a tram from outside the real berth and ignores a hidden car or the occupied cabin', () => {
    const cabin = new THREE.Group();
    cabinOrigin(cabin, 0, 1);
    const { x, z } = TRAM_STOPS[0];
    expect(nearestPostcard(w, x, z)).toBe(10);
    const high = { ...still, cabins: [cabin] };
    const list = subjects(w, undefined, high);
    const focus = list.find(s => s.id === 10)!.focus;
    for (const [x, z] of [[-3456, -647], [-3448, -648]]) {
      const c = camera(x, z, focus);
      expect(inFrame(c, w, list)).toBe(10);
      cabin.visible = false;
      expect(inFrame(c, w, subjects(w, undefined, high))).toBeNull();
      cabin.visible = true;
    }
    const inside = camera(focus.x, focus.z + 1, focus);
    expect(inFrame(inside, w, list)).toBeNull();
    cabinOrigin(cabin, 0.42, 1);
    expect(inFrame(camera(-3448, -648, focus), w, subjects(w, undefined, high))).toBeNull();
  });

  it('requires the real northern lights at the summit, even through a telescope', () => {
    const { x, z } = KESTREL_SCOPE;
    const c = through('kestrel');
    const lit = subjects(w, undefined, { ...still, northernLights: true });
    expect(nearestPostcard(w, x, z)).toBe(11);
    expect(inFrame(c, w, lit)).toBe(11);
    expect(inFrame(c, w, subjects(w, undefined, still))).toBeNull();
    c.position.y = 10;
    c.lookAt(lit.find(s => s.id === 11)!.focus);
    c.updateMatrixWorld();
    expect(inFrame(c, w, lit)).toBeNull();
  });
});
