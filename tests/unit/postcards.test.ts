import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildOrcas } from '../../src/render/country/tideglassOrcas';
import { Bighorns } from '../../src/render/country/life/herd';
import { LookoutCamera } from '../../src/render/lookout';
import { cabinOrigin } from '../../src/render/tramCamera';
import { BONUS, COAST, HIGH_COUNTRY, inFrame, nearestPostcard, PACIFIC, POSTCARDS, subjects, tourOf } from '../../src/render/postcards';
import { Sim } from '../../src/sim/sim';
import { StaticGrid } from '../../src/world/colliders';
import { CURB_H } from '../../src/world/constants';
import { cavernAxis } from '../../src/world/country/cavern';
import { TRAM_STOPS } from '../../src/world/country/kestrelLift';
import { KESTREL_SCOPE } from '../../src/world/country/kestrelTrail';
import { OPAL_SCOPE } from '../../src/world/country/opalScope';
import { TIDEGLASS } from '../../src/world/country/inlet';
import { input, teleport, world } from './helpers';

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

describe('Pacific postcards', () => {
  const shots = subjects(w);
  const still = { cabins: [], northernLights: false };

  it('appends six photos without moving a saved print or changing either earlier poster', () => {
    expect(POSTCARDS.filter((_, id) => tourOf(id) === PACIFIC).map(p => p.id)).toEqual(['sails', 'steam', 'meridian', 'beach', 'light', 'pod']);
    expect(PACIFIC.first).toBe(HIGH_COUNTRY.first + HIGH_COUNTRY.count);
    expect(BONUS.first).toBe(PACIFIC.first + PACIFIC.count);
  });

  for (const [id, x, z, zoom] of [
    [12, -3917, 61, 1.78], [13, -3515.7, 36.8, 1.1], [14, -3412, 72, 2.65],
    [15, -3731, 810.4, 1.13], [16, -4013, 403, 1],
  ] as const) it('can frame ' + POSTCARDS[id].name + ' on foot from public space', () => {
    const s = shots.find(p => p.id === id)!;
    const c = camera(x, z, s.focus);
    c.zoom = zoom;
    c.updateProjectionMatrix();
    if (id === 12 || id === 14) expect(nearestPostcard(w, x, z)).toBe(id);
    expect(w.isFree(x, z, 0.32)).toBe(true);
    expect(inFrame(c, w, shots)).toBe(id);
    c.lookAt(c.position.clone().multiplyScalar(2).sub(s.focus));
    c.updateMatrixWorld();
    expect(inFrame(c, w, shots)).not.toBe(id);
  });

  it('frames the crown from the West End seawall and rejects the old blocked sight line', () => {
    const focus = shots.find(s => s.id === 14)!.focus;
    for (const [x, z, visible] of [[-3712, 140, true], [-3720, 60.8, false]] as const) {
      const c = camera(x, z, focus);
      c.zoom = 3.36;
      c.updateProjectionMatrix();
      expect(w.isFree(x, z, 0.4)).toBe(true);
      expect(inFrame(c, w, shots) === 14).toBe(visible);
    }
  });

  it('sees the sails through the gallery window and never awards the lookout from inside its own crown', () => {
    const sails = shots.find(s => s.id === 12)!;
    const c = camera(-3502.85, 95, sails.focus);
    c.position.y = 149.68;
    c.lookAt(sails.focus);
    c.zoom = 4;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    expect(inFrame(c, w, shots)).toBe(12);
    c.lookAt(shots.find(s => s.id === 14)!.focus);
    c.updateMatrixWorld();
    expect(inFrame(c, w, shots)).toBeNull();
  });

  it('requires both wild orcas above the surface. A paused exposure retains the actual positions', () => {
    const pod = new THREE.Group(), adult = new THREE.Group(), calf = new THREE.Group();
    adult.name = 'pilot-orca-mother';
    calf.name = 'pilot-orca-calf';
    adult.position.set(-3900, -0.6, 353);
    calf.position.set(-3894, -0.7, 355);
    pod.add(adult, calf);
    const picture = () => subjects(w, undefined, { ...still, pod });
    const frame = picture();
    const c = camera(-3914, 292, frame.find(s => s.id === 17)!.focus);
    c.zoom = 3;
    c.updateProjectionMatrix();
    expect(inFrame(c, w, frame)).toBe(17);
    const launch = new THREE.Group();
    launch.position.set(-3908, -1, 317);
    launch.updateMatrixWorld();
    const obstructed = subjects(w, undefined, { ...still, pod, launch });
    expect(inFrame(c, w, obstructed)).toBeNull();
    launch.position.z = 380;
    launch.updateMatrixWorld();
    expect(inFrame(c, w, obstructed)).toBeNull();
    expect(inFrame(c, w, subjects(w, undefined, { ...still, pod, launch }))).toBe(17);
    calf.visible = false;
    expect(inFrame(c, w, picture())).toBeNull();
    expect(inFrame(c, w, frame)).toBe(17);
    calf.visible = true;
    calf.position.z = 410;
    expect(inFrame(c, w, frame)).toBe(17);
    pod.visible = false;
    expect(inFrame(c, w, picture())).toBeNull();
  });
});

it('can walk from public pavements to all four harbour viewpoints', () => {
  const shots = subjects(w);
  for (const [id, sx, sz, x, z, zoom] of [
    [12, -3827, 61, -3917, 61, 1.78], [14, -3715, 145, -3712, 140, 3.36],
    [18, -3401, 223, -3380, 235, 1], [19, -3690, 95, -3680, 97, 1.5],
  ] as const) {
    const sim = new Sim({ world: w, ambient: false, police: false, serviceVehicles: false });
    const start = w.walk.nodes[w.walk.nearestNode(sx, sz)]!;
    teleport(sim, start.x, start.z);
    const walk = input({ moveZ: 1, cameraYaw: Math.atan2(x - start.x, z - start.z) });
    const p = sim.player.pos;
    for (let i = 0; i < 1800 && Math.hypot(x - p.x, z - p.z) > 0.1; i++) sim.update(1 / 60, walk);
    expect(Math.hypot(x - p.x, z - p.z), POSTCARDS[id].name).toBeLessThanOrEqual(0.1);
    const c = camera(p.x, p.z, shots.find(s => s.id === id)!.focus);
    c.zoom = zoom;
    c.updateProjectionMatrix();
    expect(inFrame(c, w, shots)).toBe(id);
  }
});

describe('Bonus postcards', () => {
  const shots = subjects(w);

  it('keeps all eighteen existing keys and posters separate from the new pair', () => {
    expect(BONUS.first).toBe(18);
    expect(POSTCARDS.filter((_, id) => tourOf(id) === BONUS).map(p => p.id)).toEqual(['strait', 'sounding']);
    expect(POSTCARDS.length).toBe(BONUS.first + BONUS.count);
  });

  for (const [id, x, z] of [[18, -3380, 235], [19, -3680, 97]] as const) {
    it('can find ' + POSTCARDS[id].name + ' on foot, frame it and reject a crop', () => {
      const focus = shots.find(s => s.id === id)!.focus;
      expect(w.isFree(x, z, 0.4)).toBe(true);
      expect(nearestPostcard(w, x, z)).toBe(id);
      const c = camera(x, z, focus);
      expect(inFrame(c, w, shots)).toBe(id);
      c.zoom = 5;
      c.updateProjectionMatrix();
      expect(inFrame(c, w, shots)).not.toBe(id);
    });
  }

  it('rejects the whale tail seen end-on even when the plinth is centred', () => {
    const tail = shots.find(s => s.id === 19)!;
    const c = camera(-3675, 134, tail.focus);
    expect(w.isFree(c.position.x, c.position.z, 0.4)).toBe(true);
    expect(inFrame(c, w, shots)).not.toBe(19);
  });

  it('offers the stadium in the centre even when Meridian is in the background', () => {
    const c = camera(-3362, 257, shots.find(s => s.id === 18)!.focus);
    expect(inFrame(c, w, shots.filter(s => s.id === 14))).toBe(14);
    expect(inFrame(c, w, shots)).toBe(18);
  });
});
