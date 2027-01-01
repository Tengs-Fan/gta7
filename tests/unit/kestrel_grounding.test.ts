import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { boulder } from '../../src/render/city/coast';
import { distantMountain, mountainMesh } from '../../src/render/country/alpine';
import { BROADLEAF_KINDS, broadleafTreeGeometry } from '../../src/render/trees/broadleaves';
import { PART } from '../../src/render/trees/build';
import { CONIFER_KINDS, coniferGeometry } from '../../src/render/trees/conifers';
import { broadleafStature, coniferStature } from '../../src/render/trees/forest';
import { SEABED_Y } from '../../src/world/constants';
import { PASS_ROCK_VARIANTS } from '../../src/world/country/hills';
import { KESTREL_BOX, KESTREL_STEP, kestrelGround } from '../../src/world/country/kestrel';
import { rectContains } from '../../src/world/layout';
import { world } from './helpers';

/** The end of a trunk, which goes on under its foot for the slope it stands on. */
function roots(g: THREE.BufferGeometry) {
  const pos = g.getAttribute('position'), part = g.getAttribute('aPart');
  const wood = Array.from({ length: pos.count }, (_, k) => k).filter((k) => part.getX(k) === PART.bark || part.getX(k) === PART.midBark);
  let low = Infinity;
  for (const k of wood) low = Math.min(low, pos.getY(k));
  const out: [number, number, number][] = [];
  for (const k of wood) if (pos.getY(k) < low + 0.06) out.push([pos.getX(k), pos.getY(k), pos.getZ(k)]);
  return out;
}

describe('Mount Kestrel across the terrain detail switch', () => {
  const layout = world().layout;
  const near = mountainMesh(KESTREL_STEP, 12);
  const far = distantMountain(near, layout);
  const p = near.getAttribute('position');
  const index = far.index!.array;

  it('shares its vertices, keeps a third or less of the triangles and stitches every edge above the seabed', () => {
    for (const [name, attr] of Object.entries(near.attributes)) expect(far.getAttribute(name)).toBe(attr);
    expect(index.length).toBeLessThanOrEqual(near.index!.count / 3);
    const normals = far.getAttribute('normal');
    expect(index.every(i => normals.getY(i) > 0)).toBe(true);
    const edges = new Map<number, number>();
    const count = (a: number, b: number) => {
      if (p.getY(a) <= SEABED_Y && p.getY(b) <= SEABED_Y) return;
      const key = Math.min(a, b) * p.count + Math.max(a, b);
      edges.set(key, 1 + (edges.get(key) ?? 0));
    };
    let least = Infinity;
    for (let i = 0; i < index.length; i += 3) {
      const a = index[i]!, b = index[i + 1]!, c = index[i + 2]!;
      count(a, b); count(b, c); count(c, a);
      least = Math.min(least, (p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a)) - (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a)));
    }
    expect(least).toBeGreaterThan(0);
    expect([...edges.values()].every(n => n === 2)).toBe(true);
  });

  it('keeps the exact physical triangles at every stone, shrub and trunk, including the downhill rim of each open trunk', () => {
    const faces = new Set<string>();
    const key = (a: number, b: number, c: number) => [a, b, c].sort((i, j) => i - j).join(',');
    for (let i = 0; i < index.length; i += 3) faces.add(key(index[i]!, index[i + 1]!, index[i + 2]!));
    const { minX, maxX, minZ } = KESTREL_BOX;
    const nx = (maxX - minX) / KESTREL_STEP + 1;
    let misses = 0;
    function support(x: number, z: number) {
      const u = (x - minX) / KESTREL_STEP, v = (z - minZ) / KESTREL_STEP;
      const i = Math.floor(u), j = Math.floor(v), a = i + j * nx;
      const tri = u - i + v - j < 1 ? key(a, a + 1, a + nx) : key(a + nx + 1, a + 1, a + nx);
      if (!faces.has(tri)) misses++;
    }

    const { rocks, stones } = layout.country.shoreThings;
    const inside = (p: { x: number; z: number }) => rectContains(KESTREL_BOX, p.x, p.z);
    const lumps = [...rocks, ...stones].filter(inside);
    expect(lumps.length).toBeGreaterThan(200);
    for (const lump of lumps) support(lump.x, lump.z);
    // Only boulders retain a model at this distance. Check its full footprint.
    const shapes = Array.from({ length: PASS_ROCK_VARIANTS }, (_, v) => boulder(41 + v, 0).getAttribute('position'));
    for (const r of rocks.filter(inside)) {
      const shape = shapes[r.variant]!;
      const co = r.size * Math.cos(r.yaw), si = r.size * Math.sin(r.yaw);
      for (let k = 0; k < shape.count; k++) {
        const x = shape.getX(k), z = shape.getZ(k);
        support(r.x + x * co + z * si, r.z - x * si + z * co);
      }
    }
    const pine = CONIFER_KINDS.map((k) => [coniferGeometry(k), coniferGeometry(k, true)].flatMap(roots));
    const tree = BROADLEAF_KINDS.map((k) => [broadleafTreeGeometry(k), broadleafTreeGeometry(k, true)].flatMap(roots));
    let highest = -Infinity, checked = 0;
    for (const prop of layout.props.filter(inside)) {
      if (prop.kind !== 'pine' && prop.kind !== 'tree' && prop.kind !== 'bush') continue;
      support(prop.x, prop.z);
      if (prop.kind === 'bush') continue;
      const { kind, wide, tall } = (prop.kind === 'pine' ? coniferStature : broadleafStature)(prop);
      const co = prop.scale * wide * Math.cos(prop.rot), si = prop.scale * wide * Math.sin(prop.rot);
      for (const [x, y, z] of (prop.kind === 'pine' ? pine : tree)[kind]!) {
        const X = prop.x + x * co + z * si, Z = prop.z - x * si + z * co;
        support(X, Z);
        highest = Math.max(highest, prop.y + y * prop.scale * tall - kestrelGround(X, Z));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(5000);
    expect(highest).toBeLessThanOrEqual(0);
    expect(misses).toBe(0);
  });
});
