// The land between things in Les Collines County (render/country/land.ts): the map of what grows where, baked over the county
// at start-up (the verges along the roads, the fences and the fields, the dirt where vehicles turn into a farm, the
// needles under the pines, the lusher pastures), and the grass's and the lake shore's shading from it, its detail compiled
// by tier with Medium and Low taking no more samples than the lawn patch the county's grass had.

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CityView } from '../../src/render/city';
import { CountryView } from '../../src/render/country';
import { LAND_STEP, landMap } from '../../src/render/country/land';
import { rectCX, rectCZ } from '../../src/world/layout';
import { world } from './helpers';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});

const W = world();
const c = W.layout.country;
const wind = { uWindTime: { value: 0 }, uWindAmp: { value: 0 }, uWindDir: { value: new THREE.Vector2(1, 0) } };
const view = new CountryView(W, new CityView(W), wind);
const map = landMap(view);
/** The map's channel (0 verge, 1 dirt, 2 needles, 3 lushness) at (x, z), 0 to 1, filtered as the GPU does (bilinear between texel middles). */
const at = (x: number, z: number, ch: number) => {
  const fx = (x - map.box.minX) / LAND_STEP - 0.5;
  const fz = (z - map.box.minZ) / LAND_STEP - 0.5;
  const i = Math.floor(fx);
  const j = Math.floor(fz);
  const tex = (a: number, b: number) => map.data[(Math.min(map.h - 1, Math.max(0, b)) * map.w + Math.min(map.w - 1, Math.max(0, a))) * 4 + ch]! / 255;
  const tx = fx - i;
  const tz = fz - j;
  return (tex(i, j) * (1 - tx) + tex(i + 1, j) * tx) * (1 - tz) + (tex(i, j + 1) * (1 - tx) + tex(i + 1, j + 1) * tx) * tz;
};

describe('the land map', () => {
  it('covers the county at LAND_STEP m a texel', () => {
    expect(map.w * LAND_STEP).toBeGreaterThanOrEqual(c.bounds.maxX - c.bounds.minX);
    expect(map.h * LAND_STEP).toBeGreaterThanOrEqual(c.bounds.maxZ - c.bounds.minZ);
    expect(map.data.length).toBe(map.w * map.h * 4);
  });

  it('lays a verge of rough grass past every road\'s shoulder, along the fences and round the fields, and none out in the open', () => {
    // Creek Road's straight north of the dairy runs along x -840 (world/country map.md); its edge is 5 m out, the shoulder 0.9.
    const road = W.roads.outerRoads.find((r) => r.road.name === 'Creek Road')!;
    const a = W.roads.nodes[road.nodes[0]!]!;
    const b = W.roads.nodes[road.nodes[1]!]!;
    const mx = (a.x + b.x) / 2;
    const mz = (a.z + b.z) / 2;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const nx = -(b.z - a.z) / len;
    const nz = (b.x - a.x) / len;
    const edge = road.road.width / 2 + 0.9;
    expect(at(mx + nx * (edge + 1.5), mz + nz * (edge + 1.5), 0)).toBeGreaterThan(0.8);
    expect(at(mx + nx * (edge + 15), mz + nz * (edge + 15), 0)).toBeLessThan(0.2);
    const fence = W.layout.props.slice(c.firstProp).find((p) => p.kind === 'fence')!;
    expect(at(fence.x, fence.z, 0)).toBeGreaterThan(0.8);
    for (const f of c.farms.fields) expect(at(f.rect.minX - 1.5, rectCZ(f.rect), 0), f.crop).toBeGreaterThan(0.7);
  });

  it('wears dirt where the drives meet the road, and lays needles where the pines stand thick', () => {
    for (const f of c.farms.farmsteads) expect(at(f.drive[0], f.drive[1], 1), f.id).toBeGreaterThan(0.7);
    const wood = c.plots.find((p) => p.name === 'Pinewood')!.rect;
    let thick = 0;
    let n = 0;
    for (let x = wood.minX + 20; x < wood.maxX - 20; x += 10) {
      for (let z = wood.minZ + 20; z < wood.maxZ - 20; z += 10) {
        n++;
        if (at(x, z, 2) > 0.5) thick++;
      }
    }
    expect(thick / n).toBeGreaterThan(0.6);
    // Out on Halfmoon's wheat, nothing of the wood.
    const wheat = c.farms.fields.find((f) => f.crop === 'wheat')!.rect;
    expect(at(rectCX(wheat), rectCZ(wheat), 2)).toBe(0);
  });

  it('makes the farms\' pastures and the lake\'s shore lusher than the wild ground', () => {
    const farm = c.plots.find((p) => p.kind === 'farm')!.rect;
    const wild = c.plots.find((p) => p.kind === 'wild');
    expect(at(rectCX(farm), rectCZ(farm), 3)).toBeGreaterThan(0.8);
    expect(at(c.lake.maxX + 15, rectCZ(c.lake), 3)).toBeGreaterThan(0.8);
    // Coyote Ridge's top, wild ground.
    expect(at(-1475, -300, 3)).toBeLessThan(0.4);
    if (wild) expect(at(rectCX(wild.rect), rectCZ(wild.rect), 3)).toBeLessThan(0.5);
  });
});

describe('the land\'s shading', () => {
  const compiled = (mat: THREE.Material) => {
    const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader, defines: {} };
    mat.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
    return shader.fragmentShader;
  };
  /** Texture samples in a fragment shader outside #ifdef LAND_DETAIL: noise lookups and the land map's. */
  const samples = (fs: string) => {
    const plain = fs.replace(/#ifdef LAND_DETAIL[\s\S]*?#endif/g, '');
    return (plain.match(/\blN\(/g)?.length ?? 0) - 1 + (plain.match(/texture2D\( uLandMap/g)?.length ?? 0);
  };

  it('shades the grass and the lake\'s shore from the map, with the detail on High only and no more samples than the lawn patch on Medium and Low', () => {
    const grass = view.group.children.find((o) => o.name === 'country-grass') as THREE.Mesh;
    const shore = view.group.children.find((o) => o.name === 'country-shore') as THREE.Mesh;
    expect(shore).toBeDefined();
    for (const m of [grass, shore]) expect(view.land).toContain(m.material);
    const g = grass.material as THREE.Material;
    expect(g.customProgramCacheKey()).toContain('gta7-land-grass');
    // The lake's beach is the grass's own material, so that no line shows where their meshes meet.
    expect(shore.material).toBe(g);
    // The lawn patch the county's grass took (city/surfaces.ts FS_GRASS) sampled the noise nine times.
    expect(samples(compiled(g))).toBeLessThanOrEqual(9);
    view.setTier('high');
    expect('LAND_DETAIL' in g.defines!).toBe(true);
    for (const tier of ['medium', 'low', 'software'] as const) {
      view.setTier(tier);
      expect('LAND_DETAIL' in g.defines!, tier).toBe(false);
    }
    view.setTier('high');
    // The lake's beach lies in the lake's box; the sea's stays sand.
    shore.geometry.computeBoundingBox();
    const bb = shore.geometry.boundingBox!;
    expect(bb.max.x).toBeGreaterThan(c.lake.minX);
    expect(bb.min.x).toBeLessThan(c.lake.maxX);
  });
});

describe('the verges\' tall grass', () => {
  it('stands in the band past every road\'s shoulder, on the land and off the roads, the fields and the yards or as weeds on bare ground, drawn near the camera on Medium and never below', async () => {
    const { VERGE_RING } = await import('../../src/render/country/verges');
    const view = new CountryView(W, new CityView(W), wind);
    expect(VERGE_RING.high).toBeGreaterThan(0);
    expect(VERGE_RING.medium).toBeLessThan(VERGE_RING.high / 3);
    expect([VERGE_RING.low, VERGE_RING.software]).toEqual([0, 0]);
    // Built the first time a tier that draws it is chosen, and only then.
    expect(view.group.children.some((o) => o.name === 'verge-grass')).toBe(false);
    view.setTier('low');
    expect(view.group.children.some((o) => o.name === 'verge-grass')).toBe(false);
    view.setTier('high');
    const cells = view.group.children.filter((o): o is THREE.Mesh => o instanceof THREE.Mesh && o.name === 'verge-grass');
    expect(cells.length).toBeGreaterThan(5);
    let tufts = 0;
    for (const m of cells) {
      const pos = m.geometry.getAttribute('position');
      const idx = m.geometry.index!;
      // Each card is two triangles, the first's first two corners its feet; a tuft is two cards.
      for (let t = 0; t < idx.count; t += 12) {
        const [a, b] = [idx.getX(t), idx.getX(t + 1)];
        const x = (pos.getX(a) + pos.getX(b)) / 2;
        const z = (pos.getZ(a) + pos.getZ(b)) / 2;
        tufts++;
        expect(W.isOnRoad(x, z), `road ${x},${z}`).toBe(false);
        expect(c.land.some((r) => r.minX <= x && x <= r.maxX && r.minZ <= z && z <= r.maxZ), `land ${x},${z}`).toBe(true);
        // (About the barns, and round the yards' edges, their own dirt lies over the map.)
        if (!c.farms.farmsteads.some(({ yard: r }) => r.minX - 2 <= x && x <= r.maxX + 2 && r.minZ - 2 <= z && z <= r.maxZ + 2)) expect(Math.max(at(x, z, 0), at(x, z, 1)), `verge ${x},${z}`).toBeGreaterThan(0.15);
      }
    }
    expect(tufts).toBeGreaterThan(10000);
    const drawn = (tier: 'low' | 'medium' | 'high') => {
      view.setTier(tier);
      view.cull(-840, 0, 800);
      return cells.filter((m) => m.visible).length;
    };
    expect(drawn('low')).toBe(0);
    expect(drawn('medium')).toBeGreaterThan(0);
    expect(drawn('high')).toBeGreaterThanOrEqual(drawn('medium'));
  });
});

describe('the lake\'s stones', () => {
  it('lie in the beach as it is drawn: none floating over it, none buried under it', () => {
    const v = new CountryView(W, new CityView(W), wind);
    v.setTier('high');
    const ground = v.group.children.filter((o): o is THREE.Mesh => o instanceof THREE.Mesh && ['country-shore', 'country-sand', 'country-grass'].includes(o.name));
    const stones = v.group.children.filter((o): o is THREE.Mesh => o instanceof THREE.Mesh && o.name === 'shore-stones');
    const ray = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    let n = 0;
    for (const mesh of stones) {
      const p = mesh.geometry.getAttribute('position');
      // Each stone is a lump of 20 triangles.
      for (let i = 0; i < p.count; i += 60) {
        let x = 0;
        let z = 0;
        let lo = Infinity;
        let hi = -Infinity;
        for (let k = i; k < i + 60; k++) {
          x += p.getX(k) / 60;
          z += p.getZ(k) / 60;
          lo = Math.min(lo, p.getY(k));
          hi = Math.max(hi, p.getY(k));
        }
        ray.set(new THREE.Vector3(x, 50, z), down);
        const y = ray.intersectObjects(ground)[0]!.point.y;
        expect(lo, `stone at ${x.toFixed(1)},${z.toFixed(1)}`).toBeLessThan(y);
        expect(hi, `stone at ${x.toFixed(1)},${z.toFixed(1)}`).toBeGreaterThan(y);
        n++;
      }
    }
    expect(n).toBe(260);
  });

  it('take the headlights: their material is among the county\'s wet ones before any tier is chosen', () => {
    const city = new CityView(W);
    const v = new CountryView(W, city, wind);
    const lit = new Set<THREE.Material>(city.wet.materials);
    v.setTier('high');
    const stones = v.group.children.find((o) => o.name === 'shore-stones') as THREE.Mesh;
    expect(lit.has(stones.material as THREE.Material)).toBe(true);
  });
});
