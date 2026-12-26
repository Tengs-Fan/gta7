// Les Collines County on the map and in the 3D view: MapImage fills its land and beaches and strokes its roads by kind, and
// keeps the gang turf to the city's rectangle; CountryView draws its ground, roads and the Southgate Bridge's arch in
// cells it hides past the fog.

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CityView } from '../../src/render/city';
import { CountryView } from '../../src/render/country';
import { FarGround } from '../../src/render/country/ground';
import { VERGE_RING } from '../../src/render/country/verges';
import { COUNTRY_CELL, COUNTRY_FOG_MARGIN, COUNTRY_NEAR, FLOWER_RING } from '../../src/render/quality';
import { COUNTY, PAPER, RADAR, RADAR_COUNTY, paintMap } from '../../src/ui/cityMap';
import { MapImage, MAP_SCALE } from '../../src/ui/mapRender';
import { BRIDGE_ARCH } from '../../src/world/country';
import { world } from './helpers';

/** What the recording 2D context drew, in order: rectangles, filled paths' boxes, and stroked polylines. */
type Op = { kind: 'rect'; x: number; y: number; w: number; h: number; style: string } | { kind: 'line'; pts: number[]; width: number; style: string };

const drawn = vi.hoisted(() => new Map<object, Op[]>());

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  const recorder = (ops: Op[]): unknown => {
    let path: number[] = [];
    let box: [number, number, number, number] | null = null;
    const state: Record<string, unknown> = { fillStyle: '#000', strokeStyle: '#000', lineWidth: 1 };
    const store: Record<string | symbol, unknown> = {
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      measureText: () => ({ width: 100 }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      createRadialGradient: () => ({ addColorStop: () => {} }),
      fillRect: (x: number, y: number, w: number, h: number) => ops.push({ kind: 'rect', x, y, w, h, style: String(state.fillStyle) }),
      beginPath: () => {
        path = [];
        box = null;
      },
      moveTo: (x: number, y: number) => path.push(NaN, NaN, x, y),
      lineTo: (x: number, y: number) => path.push(x, y),
      roundRect: (x: number, y: number, w: number, h: number) => (box = [x, y, w, h]),
      fill: () => {
        if (box) ops.push({ kind: 'rect', x: box[0], y: box[1], w: box[2], h: box[3], style: String(state.fillStyle) });
      },
      stroke: () => ops.push({ kind: 'line', pts: path, width: Number(state.lineWidth), style: String(state.strokeStyle) }),
    };
    return new Proxy(store, {
      get: (o, k) => (k in o ? o[k] : k in state ? state[k as string] : () => {}),
      set: (_o, k, v) => {
        state[k as string] = v;
        return true;
      },
    });
  };
  const canvas = (): Record<string, unknown> => {
    const ops: Op[] = [];
    const c: Record<string, unknown> = { width: 300, height: 150, clientWidth: 1280, clientHeight: 720, style: {}, addEventListener: () => {}, removeEventListener: () => {} };
    c.getContext = (kind: string) => {
      if (kind !== '2d') return null;
      drawn.set(c, ops);
      return recorder(ops);
    };
    return c;
  };
  g.document ??= { createElement: canvas, createElementNS: canvas };
  g.window ??= { devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720, addEventListener: () => {} };
});

const W = world();
const b = W.layout.bounds;

/** The colour last painted over pixel (px, py) of a canvas: by its rectangles and its strokes. */
function colorAt(canvas: object, px: number, py: number): string {
  let out = '';
  for (const op of drawn.get(canvas)!) {
    if (op.kind === 'rect') {
      if (px >= op.x && px <= op.x + op.w && py >= op.y && py <= op.y + op.h) out = op.style;
      continue;
    }
    for (let k = 2; k + 1 < op.pts.length; k += 2) {
      const ax = op.pts[k - 2]!;
      const ay = op.pts[k - 1]!;
      const bx = op.pts[k]!;
      const by = op.pts[k + 1]!;
      if (Number.isNaN(ax) || Number.isNaN(bx)) continue;
      const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
      if (Math.hypot(px - ax - (bx - ax) * t, py - ay - (by - ay) * t) <= op.width / 2) out = op.style;
    }
  }
  return out;
}

describe('the map of Les Collines County', () => {
  const map = new MapImage(W);
  const full = document.createElement('canvas');
  paintMap(full.getContext('2d')!, W, MAP_SCALE);

  it('spans the world out past the county, and keeps the turf canvas to the city', () => {
    expect([map.canvas.width, map.canvas.height]).toEqual([b.worldMaxX - b.worldMinX, b.worldMaxZ - b.worldMinZ]);
    // Westside's and the docks' turf reach the city's west and south kerbs; the picture ends there, 4 m for the edge.
    expect(map.turfX).toBeGreaterThanOrEqual(Math.floor((b.landMinX - b.worldMinX) * MAP_SCALE) - 4);
    expect(map.turfX + map.turf.width).toBeLessThanOrEqual(Math.ceil((b.beachStartX - b.worldMinX) * MAP_SCALE) + 4);
    expect(map.turf.width * map.turf.height).toBeLessThan((b.beachStartX - b.landMinX) * (b.landMaxZ - b.landMinZ) * MAP_SCALE * MAP_SCALE);
  });

  describe.each([
    { mode: 'paper', canvas: full, waterAndRoad: PAPER, county: COUNTY },
    { mode: 'radar', canvas: map.canvas, waterAndRoad: RADAR, county: RADAR_COUNTY },
  ])('$mode', ({ canvas, waterAndRoad, county }) => {
    const at = (x: number, z: number) => colorAt(canvas, x, z);

    it('fills its land, plots and beach, and leaves the sound the sea', () => {
      expect(at(-1250, -300)).toBe(county.land);
      expect(at(-970, -60)).toBe(county.farm);
      expect(at(-840, -250)).not.toBe(county.land);
      expect(at(-696, -100)).toBe(county.beach);
      expect(at(-600, 0)).toBe(waterAndRoad.sea);
      // The valley: its land, the vineyard's plot and the pine wood's (off their hills, whose shading is drawn over them), the
      // lake's water in the middle of its plot with its beach round it, and the sea past its coast.
      expect(at(-2250, 300)).toBe(county.land);
      expect(at(-2000, 270)).toBe(county.farm);
      expect(at(-1700, -90)).toBe(county.wild);
      expect(at(-2095, -282)).toBe(waterAndRoad.lake);
      expect(at(-2155 + 2, -288)).toBe(county.beach);
      expect(at(-2320, -100)).toBe(waterAndRoad.sea);
    });

    it('strokes its highway and its country roads at their widths, over the causeway and the bridge', () => {
      expect(at(-1330, 0)).toBe(waterAndRoad.highway);
      expect(at(-1330 + 7.5, 0)).toBe(waterAndRoad.highway);
      expect(at(-1330 + 9, 0)).not.toBe(waterAndRoad.highway);
      expect(at(-840, -330)).toBe(waterAndRoad.street);
      expect(at(-600, -268)).toBe(waterAndRoad.highway);
      expect(at(-600, 268)).toBe(waterAndRoad.highway);
    });
  });
});

describe('drawing Les Collines County', () => {
  const city = new CityView(W);
  const view = new CountryView(W, city, { uWindTime: { value: 0 }, uWindAmp: { value: 0 }, uWindDir: { value: new THREE.Vector2(1, 0) } });
  const meshes = view.group.children.filter((o): o is THREE.Mesh => o instanceof THREE.Mesh);
  const tris = (m: THREE.Mesh) => (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3;

  it('draws its ground, roads, paint and the bridge\'s arch, the beaches cell by cell and the thin layers one mesh each', () => {
    const names = new Set(meshes.map((m) => m.name));
    for (const n of ['country-grass', 'country-sand', 'country-roads', 'country-markings-white', 'country-markings-yellow', 'bridge-arch']) expect(names.has(n), n).toBe(true);
    for (const n of ['country-roads', 'country-markings-white', 'country-markings-yellow', 'bridge-arch']) expect(meshes.filter((m) => m.name === n).length, n).toBe(1);
    // The grass follows the rises (country_hills.test.ts), cell by cell.
    expect(meshes.filter((m) => m.name === 'country-grass').length).toBeGreaterThan(10);
    expect(meshes.filter((m) => m.name === 'country-sand').length).toBeGreaterThan(10);
    for (const m of meshes) {
      if (m.name !== 'country-sand' && m.name !== 'country-grass') continue;
      m.geometry.computeBoundingBox();
      const bb = m.geometry.boundingBox!;
      // Each cell's mesh stays in its cell, but for a stretch of road (its half width and its mitre round a bend) over its edge.
      for (const [lo, hi] of [[bb.min.x, bb.max.x], [bb.min.z, bb.max.z]] as const) {
        const cell = Math.floor((lo + hi) / 2 / COUNTRY_CELL) * COUNTRY_CELL;
        expect(lo, m.name).toBeGreaterThan(cell - 20);
        expect(hi, m.name).toBeLessThan(cell + COUNTRY_CELL + 20);
      }
    }
    console.log(`[map_render] county: ${meshes.length} meshes, ${meshes.reduce((s, m) => s + tris(m), 0)} triangles`);
  });

  it('hides each cell past the fog\'s far end and the margin, the ground near or far by distance and the rises\' outline kept', () => {
    // The ground's own cells (ground.ts): the near meshes within COUNTRY_NEAR, the far ones beyond, and those under a rise
    // past the cull too (country_hills.test.ts).
    const near = new Set(['country-grass', 'country-sand', 'country-shore']);
    const all = new THREE.Frustum();
    for (const p of all.planes) p.setComponents(0, 1, 0, 1000);
    const check = (x: number, z: number) => {
      view.cull(x, z, 780);
      for (const m of meshes) {
        if (m instanceof FarGround) {
          m.intersectsFrustum(all);
          for (const { cell: { bounds: box }, start, count } of m.spans) {
            const d = Math.hypot(Math.max(box.minX - x, 0, x - box.maxX), Math.max(box.minZ - z, 0, z - box.maxZ));
            const rise = W.layout.country.rises.some((r) => r.bounds.minX < box.maxX && r.bounds.maxX > box.minX && r.bounds.minZ < box.maxZ && r.bounds.maxZ > box.minZ);
            const drawn = m.geometry.groups.some((g) => g.start <= start && g.start + g.count >= start + count);
            expect(drawn, `${m.name} ${d.toFixed(0)} m off at ${x}, ${z}`).toBe(d >= COUNTRY_NEAR && (d <= 780 + COUNTRY_FOG_MARGIN || rise));
          }
          continue;
        }
        const bb = new THREE.Box3().setFromObject(m);
        const cell = (v: number) => Math.floor(v / COUNTRY_CELL) * COUNTRY_CELL;
        const c = { minX: cell((bb.min.x + bb.max.x) / 2), minZ: cell((bb.min.z + bb.max.z) / 2) };
        const box = near.has(m.name) ? { minX: c.minX, minZ: c.minZ, maxX: c.minX + COUNTRY_CELL, maxZ: c.minZ + COUNTRY_CELL } : { minX: bb.min.x, minZ: bb.min.z, maxX: bb.max.x, maxZ: bb.max.z };
        const d = Math.hypot(Math.max(box.minX - x, 0, x - box.maxX), Math.max(box.minZ - z, 0, z - box.maxZ));
        const reach = d <= 780 + COUNTRY_FOG_MARGIN;
        // (Pinewood's wildflowers and tussocks are drawn within High's FLOWER_RING of the camera, not out to the fog.)
        // (and the verges' tufts and the lake's stones within VERGE_RING.)
        const ring = m.name === 'wildflowers' ? FLOWER_RING.high.patch : m.name === 'tussocks' ? FLOWER_RING.high.tussock : m.name === 'verge-grass' || m.name === 'shore-stones' ? VERGE_RING.high : Infinity;
        const want = near.has(m.name) ? d < COUNTRY_NEAR && reach : reach && d <= ring;
        expect(m.visible, `${m.name} ${d.toFixed(0)} m off at ${x}, ${z}`).toBe(want);
      }
    };
    check(0, 0);
    expect(meshes.filter((m) => m.visible).length).toBeLessThan(meshes.length);
    expect(meshes.some((m) => m.name === 'country-grass-far' && m.geometry.groups.length > 0)).toBe(true);
    check(-1000, 0);
    check(-1475, -100);
  });

  it('joins adjacent distant draws without filling gaps or rewriting indices when the camera turns', () => {
    const layers = meshes.filter((m): m is FarGround => m instanceof FarGround);
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.3, 2400);
    const frustum = new THREE.Frustum();
    const indices = layers.map(m => m.geometry.index!);
    const versions = indices.map(index => index.version);
    let calls = 0, cells = 0;
    for (const [x, y, z] of [[222, 2, -162], [-1440, 15, 84], [-3544, 177, -942]] as const) {
      view.cull(x, z, 960);
      camera.position.set(x, y, z);
      for (let k = 0; k < 8; k++) {
        camera.rotation.set(-0.08, k * Math.PI / 4, 0, 'YXZ');
        camera.updateMatrixWorld();
        frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        for (const layer of layers) {
          const visible = layer.spans.filter(s => s.cell.distant && frustum.intersectsBox(s.box) && frustum.intersectsSphere(s.sphere));
          expect(layer.intersectsFrustum(frustum)).toBe(visible.length > 0);
          const groups = layer.geometry.groups;
          expect(groups.reduce((n, g) => n + g.count, 0)).toBe(visible.reduce((n, s) => n + s.count, 0));
          for (const s of visible) expect(groups.some(g => g.start <= s.start && g.start + g.count >= s.start + s.count)).toBe(true);
          calls += groups.length;
          cells += visible.length;
        }
      }
    }
    expect(calls).toBeLessThan(cells / 2);
    expect(indices.map(index => index.version)).toEqual(versions);
  });

  it('stands the arch on the posts the sim makes solid', () => {
    const posts = W.grid.colliders.filter((c) => c.tag === 'pillar' && c.circle && c.cx >= BRIDGE_ARCH.x0 - 1 && c.cx <= BRIDGE_ARCH.x1 + 1 && c.cz > 250 && c.cz < 290);
    expect(posts.map((c) => [c.cx, c.cz]).sort()).toEqual([[BRIDGE_ARCH.x0, BRIDGE_ARCH.ribs[0]], [BRIDGE_ARCH.x0, BRIDGE_ARCH.ribs[1]], [BRIDGE_ARCH.x1, BRIDGE_ARCH.ribs[0]], [BRIDGE_ARCH.x1, BRIDGE_ARCH.ribs[1]]].sort());
    const arch = meshes.find((m) => m.name === 'bridge-arch')!;
    arch.geometry.computeBoundingBox();
    expect(arch.geometry.boundingBox!.max.y).toBeCloseTo(BRIDGE_ARCH.rise + 0.6, 0);
    expect(arch.castShadow).toBe(true);
  });
});
