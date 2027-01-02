// How the county's places and Hollister Farm are drawn (render/country/town.ts, render/city/attractions.ts): Dry Creek's
// fronts in bays of their band, never stretched far from its own proportions, the door's bay in the middle, and nothing
// of theirs on the boardwalks where people walk; the places' atlas no taller than it was; every vertex of the redrawn
// meshes and models with a normal; Hollister's farmhouse porch clear of where its owner stands.

import { readdirSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { buildCoverMap, coverAt, COVER_CELL, COVER_NONE } from '../../src/render/rainCover';
import { CityView } from '../../src/render/city';
import { HOLLISTER_PORCH } from '../../src/render/city/attractions';
import { CountryView } from '../../src/render/country';
import { farmFenceGeometry } from '../../src/render/country/farmModels';
import { coniferGeometry } from '../../src/render/trees/conifers';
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
  it('shelters the repair bay and boardwalks while the roadway still gets wet', () => {
    const cover = buildCoverMap(W, COVER_CELL, city.overhangs);
    const { canopy: c, canopyY } = town;
    const x = (c.minX + c.maxX) / 2;
    expect(coverAt(cover, x, c.maxZ - 0.25)).toBeCloseTo(canopyY[0]);
    expect(coverAt(cover, x, c.maxZ + 0.25)).toBe(COVER_NONE);
    for (const s of town.stores) {
      const r = L.buildings.find(b => b.id === s.building)!.tiers[0]!;
      const z = s.front === 'S' ? r.maxZ + 1.5 : r.minZ - 1.5;
      expect(coverAt(cover, (r.minX + r.maxX) / 2, z), s.name).toBeGreaterThan(2.7);
    }
  });

  it('repeat their bays within a sixth of the band\'s proportions, an odd number of them so the door\'s is in the middle', () => {
    // The drawn shop front's boards: quads 3 cm proud of each false front, from the deck to the shop's top (3.2 m).
    const g = mesh(view.group, 'dry-creek').geometry;
    const pos = g.getAttribute('position');
    const uv = g.getAttribute('uv');
    const bay = (3.2 * 256) / 192;
    for (const s of town.stores) {
      const b = L.buildings.find((q) => q.id === s.building)!;
      const slab = b.tiers[0]!;
      const fz = s.front === 'S' ? slab.maxZ + 0.03 : slab.minZ - 0.03;
      // Triangle by triangle (the mesh is indexed): a board is the two triangles over one span of x.
      const spans = new Map<string, { x: number; w: number; u: number }>();
      const idx = g.index!;
      for (let t = 0; t < idx.count; t += 3) {
        const q = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
        if (!q.every((k) => Math.abs(pos.getZ(k) - fz) < 1e-3 && pos.getX(k) > slab.minX && pos.getX(k) < slab.maxX)) continue;
        const ys = q.map((k) => pos.getY(k));
        if (Math.abs(Math.min(...ys) - 0.02) > 1e-3 || Math.abs(Math.max(...ys) - 3.22) > 1e-3) continue;
        const xs = q.map((k) => pos.getX(k));
        const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
        const u = Math.min(...q.map((k) => uv.getX(k)));
        const key = `${x0.toFixed(3)}:${x1.toFixed(3)}`;
        spans.set(key, { x: (x0 + x1) / 2, w: x1 - x0, u: Math.min(u, spans.get(key)?.u ?? 1) });
      }
      const boards = [...spans.values()];
      const n = boards.length;
      expect(n % 2, s.name).toBe(1);
      for (const q of boards) expect(Math.abs(q.w / bay - 1), s.name).toBeLessThan(1 / 6);
      // The bays fill the front between its corner boards, and the middle one is the door's (the band's first quarter).
      expect(boards.reduce((sum, q) => sum + q.w, 0), s.name).toBeCloseTo(slab.maxX - slab.minX - 0.5, 3);
      const middle = boards.sort((a, c) => a.x - c.x)[(n - 1) / 2]!;
      expect(middle.u, s.name).toBeLessThan(0.25);
      for (const q of boards) if (q !== middle) expect(q.u, s.name).toBeGreaterThanOrEqual(0.25);
    }
  });

  it('keep the boardwalks clear between the fronts and the porch posts, where people walk, up to head height', () => {
    const pos = mesh(view.group, 'dry-creek').geometry.getAttribute('position');
    // Out from each false front (its slab's face): the door's step and the trim stand 0.32 m proud at most, the porch
    // posts' base blocks 2.67 m out; the diner's awning hangs on rods from the wall over head height.
    const fronts = town.stores.map((s) => {
      const slab = L.buildings.find((q) => q.id === s.building)!.tiers[0]!;
      return { s, slab, z: s.front === 'S' ? slab.maxZ : slab.minZ, out: s.front === 'S' ? 1 : -1 };
    });
    const hits: string[] = [];
    let posts = 0;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      if (y < 0.12 || y > 2.5) continue;
      for (const { s, slab, z: fz, out: o } of fronts) {
        if (x <= slab.minX - 0.5 || x >= slab.maxX + 0.5) continue;
        const out = o * (z - fz);
        if (out > 0.33 && out < 2.66 && town.boardwalks.some((r) => rectContains(r, x, z))) hits.push(`${s.name} ${x.toFixed(1)} ${y.toFixed(1)} ${out.toFixed(2)}`);
        if (out >= 2.66 && out < 2.95) posts++;
      }
    }
    expect(hits.slice(0, 8)).toEqual([]);
    // The span reaches the posts: they stand where it ends.
    expect(posts).toBeGreaterThan(100);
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
      ['conifer', coniferGeometry('spruce')],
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

describe('trim overhead, seen from below', () => {
  /** Rays up from eye height on a lattice over `area`, straight and leaning 40 degrees four ways: where the first face one meets faces up, an underside is open. */
  const open = (names: readonly string[], area: { minX: number; minZ: number; maxX: number; maxZ: number }): string[] => {
    const side = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const meshes: THREE.Mesh[] = [];
    view.group.traverse((o) => {
      if (o instanceof THREE.Mesh && names.includes(o.name)) meshes.push(new THREE.Mesh(o.geometry, side));
    });
    expect(meshes.length).toBeGreaterThan(0);
    const ray = new THREE.Raycaster();
    const out: string[] = [];
    const lean = Math.tan((40 * Math.PI) / 180);
    for (let x = area.minX; x <= area.maxX; x += 0.7) {
      for (let z = area.minZ; z <= area.maxZ; z += 0.7) {
        for (const [dx, dz] of [[0, 0], [lean, 0], [-lean, 0], [0, lean], [0, -lean]] as const) {
          ray.set(new THREE.Vector3(x, 1.6, z), new THREE.Vector3(dx, 1, dz).normalize());
          const hit = ray.intersectObjects(meshes, false)[0];
          // Inside a wall the lattice point is not where anyone stands: only rays that start in the open count.
          if (hit && hit.face && hit.face.normal.y > 0.5 && hit.distance > 0.05) out.push(`${x.toFixed(1)},${z.toFixed(1)} up ${hit.point.y.toFixed(2)}`);
        }
      }
    }
    return out;
  };

  it('closes the undersides of Dry Creek\'s cornices, ledges, frieze and porch beams', () => {
    const t = L.country.places.town;
    const xs = t.stores.flatMap((s) => [s.body.minX, s.body.maxX]);
    const zs = t.boardwalks.flatMap((r) => [r.minZ, r.maxZ]);
    const area = { minX: Math.min(...xs) - 1, maxX: Math.max(...xs) + 1, minZ: Math.min(...zs) - 4, maxZ: Math.max(...zs) + 4 };
    const names: string[] = ['dry-creek'];
    view.group.traverse((o) => {
      if (o.name.startsWith('dry-creek-') && o.name !== 'dry-creek-neon') names.push(o.name);
    });
    expect(open(names, area).slice(0, 8)).toEqual([]);
  });

  it('closes the steps of the Lazy Q\'s lap-board gables', () => {
    const h = L.country.valley.ranch.houseRect;
    expect(open(['lazy-q-ranch', 'lazy-q-house'], { minX: h.minX - 5, maxX: h.maxX + 5, minZ: h.minZ - 5, maxZ: h.maxZ + 5 }).slice(0, 8)).toEqual([]);
  });
});

describe('the camper van', () => {
  it('stands inside its collider, bumpers, spare wheel and wheels and all; only the awning and its chairs reach out to the fire\'s side', () => {
    const van = L.country.lakeland.camp.van;
    // Its collider (world/country/lake.ts): 2.6 m from its middle each way along it (x, a quarter turn), 1.05 m across.
    const pos = mesh(view.group, 'lake-lomas').geometry.getAttribute('position');
    const out: string[] = [];
    for (let i = 0; i < pos.count; i++) {
      const along = Math.abs(pos.getX(i) - van.x);
      const across = pos.getZ(i) - van.z;
      const y = pos.getY(i);
      if (y > 2.4 || along > 3.2 || Math.abs(across) > 1.6) continue;
      // The awning and the chairs under it are on the side the fire is (+z here), over and beside the collider.
      if (across > 0.9 && along < 2.6) continue;
      if (along > 2.6 + 1e-3 || Math.abs(across) > 1.05 + 1e-3) out.push(`${(pos.getX(i) - van.x).toFixed(2)} ${y.toFixed(2)} ${across.toFixed(2)}`);
    }
    expect(out.slice(0, 8)).toEqual([]);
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
    // The porch's deck and step as drawn: the farthest out they reach in front of the house stays 0.4 m short of him.
    const house = L.buildings.find((b) => b.id === farm.house)!.rect;
    let reach = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      if (x < house.minX || x > house.maxX || z <= house.maxZ || z > house.maxZ + 4 || pos.getY(i) > HOLLISTER_PORCH.y0 + HOLLISTER_PORCH.deck + 0.05) continue;
      reach = Math.max(reach, z);
    }
    expect(reach - house.maxZ).toBeGreaterThan(HOLLISTER_PORCH.depth - 0.01);
    expect(farm.porch.z - reach).toBeGreaterThan(0.4);
  });
});
