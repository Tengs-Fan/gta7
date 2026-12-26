import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { ElmPavement } from '../../src/render/city/elmPavement';
import { ELM_TILES } from '../../src/render/city/elmWindows';
import { GeoBuilder } from '../../src/render/geo';
import { FOOTPRINT } from '../../src/world/eastElm';
import { world } from './helpers';

const solids = new GeoBuilder(true), cloth = new GeoBuilder(true);
const uv = (x: number, y: number, w: number, h: number) => [x, y + h, x + w, y + h, x + w, y, x, y];
const rng = new Rng(1824);
const pavement = new ElmPavement(solids, cloth, uv, rng);
const stalls = [...world().eastElm.values()].flatMap(f => f.stands.flatMap(([kind, x]) => {
  if (kind !== 'bed' && kind !== 'cart' && kind !== 'tent') return [];
  const layers = [solids, cloth].map(g => ({ g, first: g.indexCount, end: 0 }));
  pavement[kind](x);
  for (const l of layers) l.end = l.g.indexCount;
  return [{ name: f.name + ' ' + kind + ' ' + x, kind, x, layers }];
}));
const solid = solids.build(), printed = cloth.build();

describe('East Elm on the pavement', () => {
  it('keeps all the belongings and lines in the original collider of each stand', () => {
    expect(stalls).toHaveLength(15);
    for (const { kind, name, x, layers } of stalls) {
      const [width, depth, height] = FOOTPRINT[kind];
      const bounds = new THREE.Box3(), p = new THREE.Vector3();
      for (const { g, first, end } of layers) {
        const geo = g === solids ? solid : printed;
        for (let i = first; i < end; i++) {
          bounds.expandByPoint(p.fromBufferAttribute(geo.getAttribute('position'), geo.index!.getX(i)));
        }
      }
      const collider = new THREE.Box3(new THREE.Vector3(x - width / 2, 0, 0.13), new THREE.Vector3(x + width / 2, height, 0.13 + depth));
      expect(collider.expandByScalar(1e-6).containsBox(bounds), name).toBe(true);
      expect(bounds.min.y, name).toBeCloseTo(0);
    }
  });

  it('keeps both triangles facing the shading normal across the folds and the outer fly facing up', () => {
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
    for (const geo of [solid, printed]) {
      const pos = geo.getAttribute('position'), normal = geo.getAttribute('normal'), idx = geo.index!;
      expect(geo.getAttribute('uv').count).toBe(pos.count);
      let worst = 1;
      for (let i = 0; i < idx.count; i += 3) {
        a.fromBufferAttribute(pos, idx.getX(i));
        b.fromBufferAttribute(pos, idx.getX(i + 1));
        c.fromBufferAttribute(pos, idx.getX(i + 2));
        n.fromBufferAttribute(normal, idx.getX(i));
        worst = Math.min(worst, b.sub(a).cross(c.sub(a)).normalize().dot(n));
      }
      expect(worst).toBeGreaterThan(0);
    }
    const mesh = new THREE.Mesh(printed);
    for (const { name, x, kind, layers } of stalls) if (kind === 'tent') {
      const { first, end } = layers[1];
      printed.setDrawRange(first, end - first);
      for (const offset of [-0.64, 0, 0.64]) {
        const ray = new THREE.Raycaster(new THREE.Vector3(x + offset, 2, 0.78), new THREE.Vector3(0, -1, 0));
        expect(ray.intersectObject(mesh)[0]?.point.y, name).toBeGreaterThan(0.3);
      }
    }
    printed.setDrawRange(0, Infinity);
  });

  it('prints only in the spare rows below the CRT and leaves the shops and scattered papers on the same random stream', () => {
    const attr = printed.getAttribute('uv');
    const extent = new THREE.Box2();
    for (let i = 0; i < attr.count; i++) extent.expandByPoint(new THREE.Vector2(attr.getX(i), attr.getY(i)));
    expect(extent.min.x).toBeGreaterThanOrEqual(ELM_TILES);
    expect(extent.max.x).toBeLessThanOrEqual(ELM_TILES + 128);
    expect(extent.min.y).toBeGreaterThan(3 * 448 + 14 + 3 * 66);
    expect(extent.max.y).toBeLessThanOrEqual(4 * 448);
    // Original controls and 12 × 6 fly panels, or the six sizes and colours in a cart.
    const original = new Rng(1824);
    for (const { kind } of stalls) {
      const draws = kind === 'tent' ? 2 + 12 * 6 : kind === 'cart' ? 6 : 0;
      for (let i = 0; i < draws; i++) original.next();
    }
    expect(rng.next()).toBe(original.next());
  });
});
