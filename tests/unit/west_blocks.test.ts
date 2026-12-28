import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { makeContact } from '../../src/core/collision';
import { CityView } from '../../src/render/city';
import { CountryView } from '../../src/render/country';
import { sides } from '../../src/render/country/burrardTowers';
import { LightSprites, WET_LIGHTS } from '../../src/render/lightSprites';
import { SIGNAL_STREAK } from '../../src/render/streetLighting';
import { buildCoverMap, coverAt } from '../../src/render/rainCover';
import { BATH_HOUSE, CANNERY, CRANE, DRY_DOCK, EAST_WHARF, LOADING_YARDS } from '../../src/world/country/southPlaces';
import { WEST_ALLEYS, WEST_BUILDINGS, WEST_STREET_TREES, westFrontage } from '../../src/world/country/westBlocks';
import { onWestCity, WEST_BLOCKS, WEST_SIDES } from '../../src/world/country/westCity';
import { obbVsPlanRect, rectCentre, toWorld, worldBounds } from '../../src/world/frame';
import { lineLength, pointsOn } from '../../src/world/outline';
import { world } from './helpers';

await vi.hoisted(async () => (await import('../support/canvasStub')).installCanvasStubs());

const w = world();

function checkWetLights(city: CityView) {
  const wet = city.wet, lights = new LightSprites();
  const { uWetLightN: count, uWetLightC: colors } = lights.wetLights;
  const streaks = (x: number, z: number, dx: number, dz: number) => {
    const eye = new THREE.Vector3(x, 2, z);
    lights.begin(eye, 800);
    lights.look.set(dx, dz);
    wet.offerFixtures(lights, eye);
    lights.finish(() => 0);
    expect(count.value).toBeLessThanOrEqual(WET_LIGHTS);
    return Array.from({ length: count.value }, (_, i) => colors.value.slice(i * 4, i * 4 + 3));
  };
  lights.wet = 1;
  expect(streaks(-3496, 876, 0, 1)).toHaveLength(0); // shop lights off by day
  wet.uniforms.uWetNight.value = 1;
  for (const dir of [-1, 1]) {
    expect(streaks(-3496, 903, 0, dir).length).toBeGreaterThan(0);
    expect(streaks(201, -166, dir, 0).length).toBeGreaterThan(0);
  }
  lights.wet = 0;
  expect(streaks(-3496, 876, 0, 1)).toHaveLength(0);

  // At equal distance even the brightest sign leaves the signal and braking car in front.
  lights.wet = 1;
  lights.wetLimit = 2;
  const eye = new THREE.Vector3(0, 2, 0);
  wet.fixtures.push({ x: 12, z: 0, y: 4, nx: -1, nz: 0, size: 1.5, color: [1, 1, 1] });
  expect(streaks(24, 0, -1, 0)).toHaveLength(0); // behind the frontage
  expect(streaks(0, 0, 0, 1)).toHaveLength(0); // off to the side
  expect(streaks(0, 0, 1, 0)[0]![0]).toBe(1); // unopposed, the full colour comes through
  lights.begin(eye, 800);
  lights.look.set(1, 0);
  lights.addGlow({ kind: 'brake', x: 12, z: 0, y: 0.72, fx: 0, fz: 0 });
  lights.offerStreakLight(12, 6, 0, ...SIGNAL_STREAK.red);
  wet.offerFixtures(lights, eye);
  lights.finish(() => 0);
  expect(count.value).toBe(2);
  expect(colors.value[0]!).toBeGreaterThan(1);
  expect(colors.value[4]!).toBeCloseTo(SIGNAL_STREAK.red[0]);
  wet.fixtures.pop();
  lights.dispose();
}

describe('Southbank’s street walls', () => {
  it('keeps every party wall on its surveyed lot and steps inward, preserving the hall and the park', () => {
    const contact = makeContact();
    expect(new Set(WEST_BUILDINGS.map(b => b.block))).toEqual(new Set(WEST_BLOCKS.map(b => b.id)));
    expect(WEST_BUILDINGS.length).toBeGreaterThanOrEqual(180);
    const tall = WEST_BUILDINGS.filter(b => b.name);
    expect(tall.length).toBeGreaterThanOrEqual(20);
    expect(new Set(tall.map(b => b.name)).size).toBe(tall.length);
    const roofs = buildCoverMap(w);
    for (const b of WEST_BUILDINGS) {
      let base = WEST_BLOCKS[b.block]!.build, y = 0;
      for (const r of [b, ...b.tiers]) {
        expect(r.minX >= base.minX && r.maxX <= base.maxX && r.minZ >= base.minZ && r.maxZ <= base.maxZ).toBe(true);
        expect(Math.min(r.maxX - r.minX, r.maxZ - r.minZ)).toBeGreaterThan(6);
        expect(r.h).toBeGreaterThan(y);
        const { x, z } = rectCentre(b.frame, r), bounds = worldBounds(b.frame, r);
        let solid = false;
        w.grid.query(x, z, x, z, c => {
          if (c.tag === 'building' && c.y0 === y && c.y1 === r.h && c.minX === bounds.minX && c.maxZ === bounds.maxZ) solid = true;
        });
        expect(solid, 'missing floor on building ' + b.id).toBe(true);
        base = r;
        y = r.h;
      }
      const peak = rectCentre(b.frame, base);
      expect(coverAt(roofs, peak.x, peak.z)).toBeCloseTo(y, 4);
      const box = { ...rectCentre(b.frame, b), hw: (b.maxX - b.minX) / 2 - 1e-6, hl: (b.maxZ - b.minZ) / 2 - 1e-6, h: b.frame.rot };
      for (const q of WEST_BUILDINGS) {
        if (q.id >= b.id) break;
        expect(obbVsPlanRect(box, q.frame, q, contact), 'overlap ' + b.id + '/' + q.id).toBe(false);
      }
    }
  });

  it('leaves car width right through each service lane and past both kerbs, and headroom along every walk', () => {
    const blocked: number[][] = [];
    const test = (x: number, z: number, r: number) => { if (!w.isFree(x, z, r)) blocked.push([x, z]); };
    for (const r of WEST_ALLEYS) {
      const along = r.maxX - r.minX > r.maxZ - r.minZ;
      const x = (r.minX + r.maxX) / 2, z = (r.minZ + r.maxZ) / 2;
      for (let d = (along ? r.minX : r.minZ) - 10; d <= (along ? r.maxX : r.maxZ) + 10; d += 0.5) {
        const p = toWorld(r.frame, along ? d : x, along ? z : d);
        test(p.x, p.z, 1.21);
      }
    }
    for (const { path } of WEST_SIDES) {
      const at = pointsOn(path), end = lineLength(path);
      for (let i = 0; i <= end; i += 0.5) {
        const { x, z } = at(i);
        test(x, z, 0.41);
      }
    }
    expect(blocked.slice(0, 5)).toEqual([]);
  });

  it('plants the charted trees as individual breakable trunks', () => {
    const trees = new Set(w.layout.props.filter(p => p.kind === 'tree' && onWestCity(p.x, p.z)).map(p => [p.x, p.z].join()));
    for (const { x, z } of WEST_STREET_TREES) {
      expect(trees.has([x, z].join())).toBe(true);
      let trunk = false;
      w.grid.query(x, z, x, z, c => {
        if (c.cx === x && c.cz === z && c.tag === 'tree' && c.breakable && c.propIndex >= 0) trunk = true;
      });
      expect(trunk).toBe(true);
    }
  });

  it('batches every street in the harbour’s existing glass, brick and lit window materials', () => {
    const city = new CityView(w);
    const scene = new CountryView(w, city, city.wind);
    const at = (name: string) => scene.group.children.filter((m): m is THREE.Mesh => m instanceof THREE.Mesh && m.name === name);
    for (const [shore, city] of [['glass', 'glass'], ['brick', 'brick'], ['shops', 'rooms']] as const) {
      const material = at('harbour-' + shore)[0]!.material;
      const batches = at('southbank-' + city);
      expect(batches.length).toBeGreaterThan(0);
      for (const m of batches) {
        expect(m.material).toBe(material);
        if (shore === 'glass') expect(m.geometry.getAttribute('aOpposite').count).toBe(m.geometry.getAttribute('position').count);
        m.geometry.computeBoundingBox();
        expect(Number.isFinite(m.geometry.boundingBox!.min.y + m.geometry.boundingBox!.max.y)).toBe(true);
      }
    }
    // The letter mast faces the terminating stretch of Kingsway and the mural faces
    // its own pedestrian way. Both are full-size geometry in the ordinary scene.
    const signs = at('southbank-enamel');
    for (const block of WEST_BLOCKS.filter(b => b.frame.rot)) {
      const awnings = [...city.overhangs].filter(a => a.frame === block.frame);
      expect(awnings.length).toBeGreaterThan(0);
      for (const awning of awnings) {
        const p = rectCentre(awning.frame, awning);
        expect(city.overhangs.ceiling({ ...p, y: 1 }, { ...p, y: 5 }, 0, 0.1)).toBeCloseTo(awning.y0 - 0.1);
      }
    }
    const wall = new THREE.Raycaster(new THREE.Vector3(EAST_WHARF.x - 48, EAST_WHARF.base + 2.5 * EAST_WHARF.pitch, EAST_WHARF.z),
      new THREE.Vector3(1, 0, 0));
    expect(wall.intersectObjects(signs)[0]!.distance).toBeCloseTo(48 - 0.384, 2);
    wall.ray.origin.set(CANNERY.frame.x, 4, CANNERY.frame.z + 22);
    wall.ray.direction.set(0, 0, -1);
    expect(wall.intersectObjects(signs)[0]!.distance).toBeCloseTo(22 - CANNERY.maxZ - 0.031, 2);
    const roofs = buildCoverMap(w);
    for (const r of [DRY_DOCK, CANNERY]) {
      const p = rectCentre(r.frame, r);
      expect(w.isFree(p.x, p.z, 0.25)).toBe(false);
      expect(coverAt(roofs, p.x, p.z)).toBeCloseTo(r.h);
    }
    expect(w.isFree(BATH_HOUSE.minX + 1, BATH_HOUSE.minZ + 1, 0.3)).toBe(false);
    expect(w.isFree(CRANE.x, CRANE.z, 1.5)).toBe(true);
    expect(w.isFree(CRANE.x + CRANE.foot, CRANE.z + CRANE.foot, 0.3)).toBe(false);
    expect(new Set(signs.map(m => m.material)).size).toBe(1);
    const lanes = at('southbank-lanes');
    expect(lanes).toHaveLength(1);
    expect(lanes[0]!.geometry.getAttribute('aGround').count).toBe((WEST_ALLEYS.length + LOADING_YARDS.length) * 4);
    for (const r of WEST_ALLEYS) {
      const { x, z } = rectCentre(r.frame, r);
      const eye = new THREE.Vector3(x, 1, z);
      const ray = new THREE.Raycaster(eye, new THREE.Vector3(0, -1, 0));
      const ground = w.groundHeight(eye.x, eye.z);
      const y = ray.intersectObjects(lanes)[0]!.point.y;
      expect(y).toBeGreaterThan(ground);
      expect(y - ground).toBeLessThan(0.02);
    }
    const bodies = [...at('southbank-glass'), ...at('southbank-brick'), ...at('southbank-frames'), ...at('southbank-signs')];
    // A ray at eye height just round either corner should touch exactly one wall.
    // The end caps of the shop piers used to flicker through the cedar siding here.
    const street = [...at('southbank-frames'), ...at('southbank-signs')];
    for (const b of WEST_BUILDINGS) {
      if (!b.corner) continue;
      const walls = sides(b);
      const order = 'SENW';
      for (const edge of [b.front, b.corner]) {
        const i = order.indexOf(edge);
        const side = walls[i]!;
        const next = edge === b.front ? b.corner : b.front;
        const end = order[(i + 1) % 4] === next;
        const u = end ? side.len - 0.31 : 0.31;
        const { x, z } = toWorld(b.frame, ...side.at(u, 1));
        const { x: tx, z: tz } = toWorld(b.frame, ...side.at(u, 0));
        const ray = new THREE.Raycaster(new THREE.Vector3(x, 1.72, z), new THREE.Vector3(tx - x, 0, tz - z), 0.99, 1.01);
        expect(ray.intersectObjects(street).length, `lot ${b.id}, ${edge}`).toBe(1);
      }
    }
    // Walk past the long cedar frontage on Keel St. A solid wall at the lot
    // line would hide the foyer and all five flats behind the sashes.
    const frontage = sides(westFrontage('gallery', 'S')[0]!)[3];
    const rooms = new Set<number>();
    for (let u = 0.5; u < frontage.len; u++) {
      const [x, z] = frontage.at(u, 2);
      const ray = new THREE.Raycaster(new THREE.Vector3(x, 1.53, z), new THREE.Vector3(1, 0, 0), 0, 3);
      const [wall] = ray.intersectObjects(street);
      if (Math.abs(wall!.distance - 2.5) < 0.01) rooms.add(Math.floor(wall!.uv!.x * 8));
    }
    expect([...rooms].sort()).toEqual([2, 3, 4, 5, 6, 7]);
    for (const b of WEST_BUILDINGS.filter(b => b.name)) {
      const r = b.tiers.at(-1)!, { x, z } = rectCentre(b.frame, r);
      const ray = new THREE.Raycaster(new THREE.Vector3(x, r.h + 2, z), new THREE.Vector3(0, -1, 0));
      const ys = ray.intersectObjects(bodies).map(h => h.point.y);
      expect(ys.some(y => Math.abs(y - r.h) < 0.05)).toBe(true);
    }
    // The fronts share their meshes by cell. A material per address
    // would cost hundreds of draws even at the far end of the bridge.
    expect(new Set(bodies.map(m => m.material)).size).toBe(4);
    const faces = bodies.reduce((n, m) => n + m.geometry.index!.count / 3, 0);
    expect(faces).toBeLessThan(220_000);
    checkWetLights(city);
  });
});
