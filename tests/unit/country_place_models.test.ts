// How the county's places and Hollister Farm are drawn (render/country/town.ts, render/city/attractions.ts): Dry Creek's
// fronts in bays of their band, never stretched far from its own proportions, the door's bay in the middle, and nothing
// of theirs on the boardwalks where people walk; the places' atlas no taller than it was; every vertex of the redrawn
// meshes and models with a normal; Hollister's farmhouse porch clear of where its owner stands.

import { readdirSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CityView } from '../../src/render/city';
import { HOLLISTER_PORCH } from '../../src/render/city/attractions';
import { CountryView } from '../../src/render/country';
import { farmFenceGeometry } from '../../src/render/country/farmModels';
import { pineGeometry } from '../../src/render/country/pineModels';
import { bays } from '../../src/render/country/town';
import { FACADE_CELL, FACADE_ROWS, FACADE_TOP_SCALE, facadeWindowFit } from '../../src/render/textures';
import { attractionOf } from '../../src/world/attractions';
import { rectContains, type FacadeStyle } from '../../src/world/layout';
import { world } from './helpers';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});

const W = world();
const L = W.layout;
const town = L.country.places.town;
const wind = { uWindTime: { value: 0 }, uWindAmp: { value: 0.05 }, uWindDir: { value: new THREE.Vector2(1, 0) } };
const city = new CityView(W);
const view = new CountryView(W, city, wind);

const mesh = (root: THREE.Object3D, name: string): THREE.Mesh => {
  let out: THREE.Mesh | null = null;
  root.traverse((o) => {
    if (o.name === name && o instanceof THREE.Mesh) out = o;
  });
  return out!;
};

describe('Dry Creek\'s fronts, drawn', () => {
  it('repeat their bays within a sixth of the band\'s proportions, an odd number of them so the door\'s is in the middle', () => {
    const bay = (3.2 * 256) / 192;
    for (const s of town.stores) {
      const w = s.body.maxX - s.body.minX - 0.5;
      const n = bays(w);
      expect(n % 2, s.name).toBe(1);
      expect(Math.abs(w / n / bay - 1), s.name).toBeLessThan(1 / 6);
    }
  });

  it('keep the boardwalks clear between the fronts and the porch posts, where people walk, up to head height', () => {
    const pos = mesh(view.group, 'dry-creek').geometry.getAttribute('position');
    const fronts = town.stores.map((s) => ({ s, z: s.front === 'S' ? s.body.maxZ + 0.4 : s.body.minZ - 0.4 }));
    const hits: string[] = [];
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      if (y < 0.12 || y > 2.5 || !town.boardwalks.some((r) => rectContains(r, x, z))) continue;
      for (const { s, z: fz } of fronts) {
        const out = (s.front === 'S' ? 1 : -1) * (z - fz);
        if (x > s.body.minX - 0.5 && x < s.body.maxX + 0.5 && out > 0.4 && out < 2.6) hits.push(`${s.name} ${x.toFixed(1)} ${y.toFixed(1)} ${out.toFixed(2)}`);
      }
    }
    expect(hits.slice(0, 8)).toEqual([]);
  });

  it('paint them on the places\' atlas without growing it past the 6,656 px it was', () => {
    const map = (mesh(view.group, 'dry-creek').material as THREE.MeshStandardMaterial).map!;
    expect((map.image as { height: number }).height).toBeLessThanOrEqual(6656);
  });
});

describe('the redrawn meshes', () => {
  it('stay one mesh each, so the fronts, the scaffold, the barn and the porch add no draw', () => {
    for (const [root, name] of [[view.group, 'dry-creek'], [view.group, 'moonbeam-drive-in'], [view.group, 'farmsteads'], [view.group, 'lazy-q-ranch'], [city.group, 'attractions']] as const) {
      let n = 0;
      root.traverse((o) => {
        if (o.name === name && o instanceof THREE.Mesh) n++;
      });
      expect(n, name).toBe(1);
    }
  });

  it('give every vertex a normal to light it by (a zero one lights a pixel NaN, which the bloom spreads over the frame)', () => {
    const geos: Array<[string, THREE.BufferGeometry]> = [
      ...(['dry-creek', 'moonbeam-drive-in', 'farmsteads', 'lazy-q-ranch', 'lake-lomas', 'hedgerows'] as const).map((n): [string, THREE.BufferGeometry] => [n, mesh(view.group, n).geometry]),
      ['attractions', mesh(city.group, 'attractions').geometry],
      ['pine', pineGeometry()],
      ['farm-fence', farmFenceGeometry()],
    ];
    for (const [name, g] of geos) {
      const n = g.getAttribute('normal');
      let zero = 0;
      for (let i = 0; i < n.count; i++) if (!(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) > 0.5)) zero++;
      expect(zero, name).toBe(0);
    }
  });
});

describe('the county\'s walls on the city\'s facade', () => {
  it('carry a roof at or over their tops in the seed, and keep a row of windows on every wall with a storey for one', () => {
    // The facade shader reads the seed's whole part as the wall's roof (facadeSeed) and keeps no window over it: a bare
    // night seed read as a roof at 0 m and blanked Dry Creek's upper storeys and the Lazy Q's house.
    const styles = new Map<THREE.Material, FacadeStyle>([...city.materials.facades].map(([s, m]) => [m, s]));
    const walls: string[] = [];
    const bad: string[] = [];
    let meshes = 0;
    view.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !styles.has(o.material as THREE.Material)) return;
      meshes++;
      const style = styles.get(o.material as THREE.Material)!;
      const cell = FACADE_CELL[style];
      const g = o.geometry;
      const p = g.getAttribute('position');
      const uv = g.getAttribute('uv');
      const seed = g.getAttribute('aSeed');
      for (let i = 0; i + 3 < p.count; i += 4) {
        const ys = [0, 1, 2, 3].map((k) => p.getY(i + k));
        const top = Math.max(...ys);
        const bottom = Math.min(...ys);
        const roof = Math.floor(seed.getX(i)) / FACADE_TOP_SCALE;
        if (top > roof + 0.06) bad.push(`${o.name} top ${top.toFixed(2)} roof ${roof}`);
        // A wall with a storey for a window (over the shop's 3.2 m in Dry Creek): the cell floors are where its v crosses a
        // row of the facade.
        const floor = o.name.startsWith('dry-creek') ? 3.2 : 0;
        if (top - Math.max(bottom, floor) < cell.h) continue;
        const lo = ys.indexOf(bottom);
        const hi = ys.indexOf(top);
        const perM = ((uv.getY(i + hi) - uv.getY(i + lo)) * FACADE_ROWS) / (top - bottom);
        const v0 = uv.getY(i + lo) * FACADE_ROWS;
        let kept = 0;
        for (let k = Math.ceil(v0); bottom + (k - v0) / perM < top; k++) {
          const y0 = bottom + (k - v0) / perM;
          const fit = y0 >= floor - 1e-6 ? facadeWindowFit(style, y0, roof) : null;
          if (fit && y0 + fit.y1 <= top) kept++;
        }
        walls.push(o.name);
        if (kept === 0) bad.push(`${o.name} wall ${bottom.toFixed(1)}-${top.toFixed(1)} roof ${roof}: no window`);
      }
    });
    expect(meshes).toBeGreaterThan(0);
    expect(bad.slice(0, 8)).toEqual([]);
    // The ranch house's and Dry Creek's upper storeys are among them.
    expect(new Set(walls)).toContain('lazy-q-house');
    expect(walls.length).toBeGreaterThan(20);
  });
});

describe('the parts the attractions and the county share', () => {
  it('come from a leaf module, so city/attractions.ts and the county\'s places never import one another', () => {
    const src = (f: string) => readFileSync(new URL(`../../src/render/${f}`, import.meta.url), 'utf8');
    const imports = (f: string) => [...src(f).matchAll(/^import[^;]*from '([^']+)';/gm)].map((m) => m[1]!);
    // The leaf takes three, the geometry builder, the canvas helpers and types only.
    expect(imports('country/parts.ts').filter((m) => !m.startsWith('three'))).toEqual(['../../core/rng', '../../world/layout', '../geo', '../textures/misc']);
    expect(src('country/parts.ts')).toContain("import type { Rect } from '../../world/layout';");
    for (const f of readdirSync(new URL('../../src/render/country/', import.meta.url)).filter((f) => f.endsWith('.ts'))) {
      expect(imports(`country/${f}`), f).not.toContain('../city/attractions');
    }
  });
});

describe('Hollister Farm, drawn', () => {
  it('stands its farmhouse porch, step and roof and all, clear of where its owner stands', () => {
    const farm = attractionOf(L, 'farm').anchors;
    const pos = mesh(city.group, 'attractions').geometry.getAttribute('position');
    const near: string[] = [];
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) > 2.2) continue;
      const d = Math.hypot(pos.getX(i) - farm.porch.x, pos.getZ(i) - farm.porch.z);
      if (d < 0.45) near.push(`${pos.getX(i).toFixed(2)}, ${pos.getY(i).toFixed(2)}, ${pos.getZ(i).toFixed(2)}`);
    }
    expect(near).toEqual([]);
    const house = L.buildings.find((b) => b.id === farm.house)!.rect;
    expect(farm.porch.z - house.maxZ - (HOLLISTER_PORCH.depth + 0.3 * HOLLISTER_PORCH.steps)).toBeGreaterThan(0.4);
  });
});
