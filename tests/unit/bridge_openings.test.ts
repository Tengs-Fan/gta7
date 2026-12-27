// A side street can meet a bridge out over water. The traffic graph and contact
// surface kept these junctions open while reconstructed rails cut across them.
import * as THREE from 'three';
import { expect, it } from 'vitest';
import { BALUSTRADE, streetBridges } from '../../src/render/city/coast';
import { GeoBuilder } from '../../src/render/geo';
import { CURB_H, SIDEWALK_W } from '../../src/world/constants';
import { IDENTITY, toWorld } from '../../src/world/frame';
import { lakePlan } from '../../src/world/lakePlan';
import { StaticWorld } from '../../src/world/staticWorld';
import { streetPlan } from '../../src/world/streetPlan';

it.each([lakePlan(), streetPlan()])('keeps the lane mouths open and the real rails visible on $name', plan => {
  const world = new StaticWorld(undefined, plan);
  const layout = world.layout;
  const shape = layout.shape!;
  const builders: GeoBuilder[] = [];
  streetBridges(layout, () => {
    const g = new GeoBuilder(true);
    builders.push(g);
    return g;
  });
  const paint = new THREE.MeshBasicMaterial();
  const meshes = builders.map(g => new THREE.Mesh(g.build(), paint));
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, 3);
  const top = (x: number, z: number) => {
    ray.ray.origin.set(x, 2, z);
    return ray.intersectObjects(meshes, false)[0]?.point.y;
  };

  // Delorme St turns onto Northshore Blvd. The old wall across the
  // crossing spanned both eastbound lanes and reached the westbound lane.
  for (const [x, z] of [[239, -502], [241, -497], [235, -490]] as const) {
    expect(world.isFree(x, z, 1)).toBe(true);
    expect(world.groundHeight(x, z)).toBe(0);
    expect(top(x, z)).toBeLessThan(0);
  }

  // Probe all other side streets too, wherever a bridge footway drops
  // to road level. Keep the concrete slab underneath the asphalt.
  let crossings = 0;
  for (const d of layout.decks) {
    if (!d.bridge || d.frame === IDENTITY || d.y !== 0 || d.rect.maxX - d.rect.minX !== SIDEWALK_W) continue;
    const r = d.rect;
    for (let u = r.minX + 0.5; u < r.maxX; u++) for (let v = r.minZ + 0.5; v < r.maxZ; v++) {
      const { x, z } = toWorld(d.frame, u, v);
      if (!shape.isRoad(x, z)) continue;
      const y = top(x, z);
      // At the landward end the asphalt can rest on the bank itself.
      if (shape.isLand(x, z)) expect(y ?? 0).toBeLessThanOrEqual(0);
      else expect(y, 'crossing at ' + [x, z]).toBeCloseTo(-0.02, 4);
      crossings++;
    }
  }
  expect(crossings).toBeGreaterThan(100);

  for (const r of layout.parapets) {
    if (r.frame === IDENTITY) continue;
    for (let z = r.minZ + 0.1; z < r.maxZ; z += 1.5) {
      const p = toWorld(r.frame, (r.minX + r.maxX) / 2, z);
      expect(top(p.x, p.z), 'missing rail at ' + [p.x, p.z]).toBeGreaterThan(CURB_H + BALUSTRADE.plinth);
    }
  }
  // At Loon Harbour a cut reaches the deck end. Generating the same
  // station twice would produce a strip of zero-area faces here.
  const normal = new THREE.Vector3();
  for (const m of meshes) {
    const normals = m.geometry.getAttribute('normal');
    let error = 0;
    for (let i = 0; i < normals.count; i++) error = Math.max(error, Math.abs(1 - normal.fromBufferAttribute(normals, i).lengthSq()));
    expect(error).toBeLessThan(1e-5);
    m.geometry.dispose();
  }
  paint.dispose();
});
