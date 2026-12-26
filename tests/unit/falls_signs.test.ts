import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { fallsSignGeometry } from '../../src/render/country/fallsSigns';
import { colliderDist, makeRayHit, StaticGrid } from '../../src/world/colliders';
import { crownGround, RAM_LEDGE } from '../../src/world/country/crown';
import { addFallsSigns, fallsSigns, SIGN_ARROW, SIGN_DISTANCE } from '../../src/world/country/fallsSigns';
import { fallsEdge, FALLS_FRAME, FALLS_SPAN, FALLS_TRAIL } from '../../src/world/country/fallsWalk';
import { OPAL_SCOPE } from '../../src/world/country/opalScope';
import { frameAt, localX, localZ, toWorld } from '../../src/world/frame';

const grid = new StaticGrid(-2630, -110, -2410, 60, 5);
addFallsSigns(grid);
const { body, faces } = fallsSignGeometry();

describe('Opal Crossing foot trail signs', () => {
  it('faces each approach with readable lettering and points walkers along the next ten metres', () => {
    expect(SIGN_DISTANCE).toEqual({ bridge: '65 m', falls: '200 m', bend: '20 m', lookout: '195 m' });
    const mesh = new THREE.Mesh(faces);
    for (const { frame, y, s, kind } of fallsSigns()) {
      const direction = kind === 'lookout' ? -1 : 1;
      if (kind !== 'blaze') {
        const p = FALLS_TRAIL.point(s + direction * 10);
        const angle = Math.atan2(localX(frame, p.x, p.z), -localZ(frame, p.x, p.z));
        expect(Math.abs(angle - SIGN_ARROW[kind])).toBeLessThan(0.15);
      }
      for (const side of kind === 'blaze' ? [1, -1] : [1]) {
        const eye = FALLS_TRAIL.point(s - direction * side * 7);
        const ray = new THREE.Raycaster();
        ray.ray.origin.set(eye.x, crownGround(eye.x, eye.z) + 1.65, eye.z);
        const u = (offset: number) => {
          const p = toWorld(frame, side * offset, side * 0.1);
          const dir = ray.ray.direction.set(p.x, y + (kind === 'blaze' ? 1.06 : 1.48), p.z);
          ray.far = dir.sub(ray.ray.origin).length();
          dir.normalize();
          return ray.intersectObject(mesh)[0]!.uv!.x;
        };
        expect(u(0.04)).toBeGreaterThan(u(-0.04));
      }
    }
  });

  it('beds all eight posts in real ground clear of the path and the scope at the lookout', () => {
    expect(grid.colliders.filter(c => c.tag === 'pillar')).toHaveLength(8);
    for (const c of grid.colliders) {
      const { h, hw, hl } = c.obb!;
      const frame = frameAt(0, 0, c.cx, c.cz, h);
      for (const u of [-hw, 0, hw]) for (const v of [-hl, hl]) {
        const { x, z } = toWorld(frame, u, v);
        expect(fallsEdge(x, z) + 1.55).toBeGreaterThan(2);
        expect(c.y1 - crownGround(x, z)).toBeGreaterThan(0.8);
        if (c.tag === 'pillar') expect(c.y0).toBeLessThan(crownGround(x, z));
      }
    }
    const eye = OPAL_SCOPE.pivot;
    for (const x of [-5, 0, 5]) {
      const p = toWorld(RAM_LEDGE, x, 0);
      expect(grid.lineOfSight(eye.x, eye.y, eye.z, p.x, 55.5, p.z, makeRayHit())).toBe(true);
    }
  });

  it('keeps both merged meshes on the corresponding solids and beyond the bridge anchors', () => {
    let overhang = 0, margin = Infinity, clearance = Infinity;
    for (const g of [body, faces]) {
      const p = g.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i), s = localX(FALLS_FRAME, x, z);
        margin = Math.min(margin, Math.max(-s, s - FALLS_SPAN));
        clearance = Math.min(clearance, fallsEdge(x, z) + 1.55);
        let d = Infinity;
        for (const c of grid.colliders) d = Math.min(d, Math.hypot(colliderDist(c, x, z), Math.max(0, c.y0 - y, y - c.y1)));
        overhang = Math.max(overhang, d);
      }
    }
    expect(overhang).toBeLessThan(0.15);
    expect(margin).toBeGreaterThan(6);
    expect(clearance).toBeGreaterThan(2);
    expect((body.index!.count + faces.index!.count) / 3).toBeLessThan(2000);
  });
});
