// The set pieces' models (render only): the Ferris wheel's cabins, rim and A-frames, the docks' containers and
// cranes, the Azura Bowl, the bridges' balustrades and AzuraLink's train and pylon heads. Every normal is unit length
// and finite (a normal of no length shades as NaN, which the bloom spreads over the frame), and each model keeps to
// where the world's colliders are: the containers inside their boxes, the cranes' lower parts on their legs, the
// stadium's podium on its box with the bowl on its top, the balustrades on the parapets.

import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { CityView } from '../../src/render/city';
import { Atlas } from '../../src/render/city/attractions';
import { BALUSTRADE, bridgeChains, bridgeParapet, NAVIGABLE, PIERS, STEEL_ARCH } from '../../src/render/city/coast';
import { BOWL } from '../../src/render/city/setPieces';
import { GeoBuilder } from '../../src/render/geo';
import { MonorailView, noseRings, shell } from '../../src/render/monorail';
import { CONTAINER, containerGeometry, ferrisLegsGeometry, ferrisWheelGeometry, gondolaGeometry } from '../../src/render/setPieceModels';
import { CURB_H, SEABED_Y, WATER_Y } from '../../src/world/constants';
import { PARAPET_H } from '../../src/world/layout';
import { lookoutRail } from '../../src/world/terrain';
import { CAR_GAP, CAR_HEIGHT, CAR_LENGTH, CAR_WIDTH } from '../../src/world/monorail';
import { world } from './helpers';

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  /** Every fillText the canvases saw: the text and the width of the canvas it went to (the atlas's glow twin is a quarter as wide). */
  const texts: Array<{ text: string; width: number }> = [];
  g.__texts = texts;
  const ctx2d = (c: Record<string, unknown>): unknown => {
    const store: Record<string | symbol, unknown> = {
      canvas: c,
      fillText: (text: string) => texts.push({ text, width: c.width as number }),
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      measureText: () => ({ width: 100 }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      createRadialGradient: () => ({ addColorStop: () => {} }),
    };
    return new Proxy(store, {
      get: (o, k) => (k in o ? o[k] : () => {}),
      set: (o, k, v) => {
        o[k] = v;
        return true;
      },
    });
  };
  const canvas = (): Record<string, unknown> => {
    const c: Record<string, unknown> = {
      width: 300,
      height: 150,
      clientWidth: 1280,
      clientHeight: 720,
      style: {},
      getContext: (kind: string) => (kind === '2d' ? ctx2d(c) : null),
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    return c;
  };
  g.document ??= { createElement: canvas, createElementNS: canvas };
  g.window ??= { devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720, addEventListener: () => {} };
});

/** The normals of `geo` that are not unit length or not finite, as "index: x,y,z". */
function badNormals(geo: THREE.BufferGeometry): string[] {
  const n = geo.getAttribute('normal');
  const bad: string[] = [];
  for (let i = 0; i < n.count; i++) {
    const v = new THREE.Vector3(n.getX(i), n.getY(i), n.getZ(i));
    if (!Number.isFinite(v.x + v.y + v.z) || Math.abs(v.length() - 1) > 1e-3) bad.push(`${i}: ${v.toArray().map((a) => a.toFixed(3))}`);
  }
  return bad.slice(0, 5);
}

function points(geo: THREE.BufferGeometry, m?: THREE.Matrix4): THREE.Vector3[] {
  const p = geo.getAttribute('position');
  return Array.from({ length: p.count }, (_, i) => {
    const v = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i));
    return m ? v.applyMatrix4(m) : v;
  });
}

/** Every triangle of `geo` (indexed or not), in world space when `m` is given. */
function trianglesOf(geo: THREE.BufferGeometry, m?: THREE.Matrix4): THREE.Triangle[] {
  const p = points(geo, m);
  const idx = geo.index;
  const n = idx ? idx.count : p.length;
  const out: THREE.Triangle[] = [];
  for (let i = 0; i < n; i += 3) {
    const at = (k: number) => p[idx ? idx.getX(i + k) : i + k]!;
    out.push(new THREE.Triangle(at(0), at(1), at(2)));
  }
  return out;
}

/** What a ray straight down at (x, z) meets: the heights of every triangle (either side) over that point. */
class Downward {
  private readonly cells = new Map<string, THREE.Triangle[]>();
  constructor(tris: THREE.Triangle[], private readonly cell = 2) {
    for (const t of tris) {
      const x0 = Math.floor(Math.min(t.a.x, t.b.x, t.c.x) / cell);
      const x1 = Math.floor(Math.max(t.a.x, t.b.x, t.c.x) / cell);
      const z0 = Math.floor(Math.min(t.a.z, t.b.z, t.c.z) / cell);
      const z1 = Math.floor(Math.max(t.a.z, t.b.z, t.c.z) / cell);
      for (let i = x0; i <= x1; i++) for (let k = z0; k <= z1; k++) {
        const key = `${i},${k}`;
        const list = this.cells.get(key);
        if (list) list.push(t);
        else this.cells.set(key, [t]);
      }
    }
  }

  /** `facing`: 1 keeps the faces that look up (a ray from above sees them), -1 those that look down, 0 either. */
  hits(x: number, z: number, facing: -1 | 0 | 1 = 0): number[] {
    const out: number[] = [];
    for (const t of this.cells.get(`${Math.floor(x / this.cell)},${Math.floor(z / this.cell)}`) ?? []) {
      const d = (t.b.z - t.c.z) * (t.a.x - t.c.x) + (t.c.x - t.b.x) * (t.a.z - t.c.z);
      if (Math.abs(d) < 1e-9) continue;
      // The winding's normal has y = -d / 2 (a counter-clockwise triangle seen from above has d < 0 here).
      if (facing !== 0 && Math.sign(-d) !== facing) continue;
      const u = ((t.b.z - t.c.z) * (x - t.c.x) + (t.c.x - t.b.x) * (z - t.c.z)) / d;
      const v = ((t.c.z - t.a.z) * (x - t.c.x) + (t.a.x - t.c.x) * (z - t.c.z)) / d;
      const w = 1 - u - v;
      const e = -1e-9;
      if (u >= e && v >= e && w >= e) out.push(u * t.a.y + v * t.b.y + w * t.c.y);
    }
    return out;
  }

  /** The highest surface at (x, z), or -Infinity where the ray meets nothing. */
  top(x: number, z: number, facing: -1 | 0 | 1 = 0): number {
    return Math.max(-Infinity, ...this.hits(x, z, facing));
  }
}

function meshes(root: THREE.Object3D, name: string): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  root.traverse((o) => {
    if (o instanceof THREE.Mesh && o.name === name) out.push(o);
  });
  return out;
}

describe('the Ferris wheel and the containers', () => {
  it('have unit normals', () => {
    for (const [name, g] of [['gondola', gondolaGeometry()], ['wheel', ferrisWheelGeometry(22, 3.5)], ['legs', ferrisLegsGeometry(20, 8.5, 28.5, 3.2)], ['container', containerGeometry()]] as const) expect(badNormals(g), name).toEqual([]);
  });

  it('a cabin keeps to the old box: 2.2 m across, its floor 2.6 m under the pivot', () => {
    const b = new THREE.Box3().setFromPoints(points(gondolaGeometry()));
    expect(b.min.y).toBeGreaterThanOrEqual(-2.6 - 1e-6);
    expect(b.max.y).toBeLessThan(0.2);
    expect(Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z)).toBeLessThanOrEqual(1.2);
  });

  it('the wheel, as it turns, never passes through a cabin hanging from it', () => {
    // The wheel's frame as PropsView turns it (about z). A cabin hangs straight down from its pivot, its body (the yoke
    // up to the pivot aside) the gondola's own extent at its full size: the lathe's 1.10 m and the sill's 1.14 m, from
    // its floor up to 0.6 m under the pivot, where the yoke begins. Through the whole 1/16 of a turn that repeats the
    // wheel (16 cabins, 32 cross tubes, spokes in two sets half a bay apart), 24 steps.
    const R = 22;
    const body = points(gondolaGeometry()).filter((p) => p.y < -0.6);
    const half = Math.max(...body.map((p) => Math.max(Math.abs(p.x), Math.abs(p.z))));
    expect(half).toBeGreaterThan(1.13);
    const lowest = Math.min(...body.map((p) => p.y));
    const wheel = ferrisWheelGeometry(R, 3.5).toNonIndexed();
    const tri = new THREE.Triangle();
    const hits: string[] = [];
    const steps = 24;
    for (let step = 0; step < steps; step++) {
      const ang = (step / steps) * ((Math.PI * 2) / 16);
      const g = wheel.clone().rotateZ(ang);
      const p = g.getAttribute('position');
      for (let i = 0; i < 16; i++) {
        const a = ang + (i / 16) * Math.PI * 2;
        const cx = Math.cos(a) * R;
        const cy = Math.sin(a) * R;
        const box = new THREE.Box3(new THREE.Vector3(cx - half, cy + lowest, -half), new THREE.Vector3(cx + half, cy - 0.6, half));
        for (let k = 0; k < p.count; k += 3) {
          tri.set(new THREE.Vector3().fromBufferAttribute(p, k), new THREE.Vector3().fromBufferAttribute(p, k + 1), new THREE.Vector3().fromBufferAttribute(p, k + 2));
          if (box.intersectsTriangle(tri)) {
            hits.push(`turn ${step}, cabin ${i}`);
            break;
          }
        }
      }
    }
    expect(hits).toEqual([]);
  });

  it("a container fills its collider's box and no more", () => {
    const b = new THREE.Box3().setFromPoints(points(containerGeometry()));
    expect(b.min.toArray().map((v) => +v.toFixed(3))).toEqual([-CONTAINER.wid / 2, 0, -CONTAINER.len / 2]);
    expect(b.max.toArray().map((v) => +v.toFixed(3))).toEqual([CONTAINER.wid / 2, CONTAINER.h, CONTAINER.len / 2]);
  });

  it('a container is shut: a ray straight down at any point of its footprint meets its roof or rails, and from below none passes the top rails', () => {
    const tris = trianglesOf(containerGeometry());
    const down = new Downward(tris, 1);
    const { wid, len, h } = CONTAINER;
    const gaps: string[] = [];
    for (let x = -wid / 2 + 0.005; x < wid / 2; x += 0.01) {
      for (let z = -len / 2 + 0.005; z < len / 2; z += 0.05) {
        const top = down.top(x, z, 1);
        if (!(top >= h - 0.035)) gaps.push(`${x.toFixed(3)},${z.toFixed(2)}: ${top}`);
      }
    }
    expect(gaps.slice(0, 5)).toEqual([]);
    // Under the top rails (the 10 cm across the side, the end's across the door): a surface at the rail's underside, not the sky.
    const under = (x: number, z: number) => down.hits(x, z, -1).some((y) => Math.abs(y - (h - 0.12)) < 1e-6 || Math.abs(y - (h - 0.14)) < 1e-6);
    for (const x of [0.5, -0.5]) expect(under(Math.sign(x) * (wid / 2 - 0.075), x * 4), `side rail at ${x}`).toBe(true);
    for (const z of [-1, 1]) expect(under(0.4, z * (len / 2 - 0.05)), `end rail at ${z}`).toBe(true);
  });
});

describe("the bridges' balustrades", () => {
  /** A parapet's balustrade, checked on its collider `r` standing on `y`: within 6 cm of it, from its foot to its top, unit normals, piers at both ends and every BALUSTRADE.pierGap or less. */
  const check = (r: { minX: number; minZ: number; maxX: number; maxZ: number }, y: number, label: string) => {
    const g = new GeoBuilder(true);
    bridgeParapet(g, r, y);
    const geo = g.build();
    expect(badNormals(geo), label).toEqual([]);
    const out = points(geo).filter((p) => p.x < r.minX - 0.06 || p.x > r.maxX + 0.06 || p.z < r.minZ - 0.06 || p.z > r.maxZ + 0.06 || p.y < y - 1e-6 || p.y > y + PARAPET_H + 1e-6);
    expect(out.slice(0, 3), label).toEqual([]);
    // The caps (the only faces at the collider's top) stand at the two ends and no further apart than pierGap, along the long side.
    const alongX = r.maxX - r.minX >= r.maxZ - r.minZ;
    const [a0, a1] = alongX ? [r.minX, r.maxX] : [r.minZ, r.maxZ];
    const caps = [...new Set(points(geo).filter((p) => Math.abs(p.y - (y + PARAPET_H)) < 1e-6).map((p) => Math.round((alongX ? p.x : p.z) * 100) / 100))].sort((m, n) => m - n);
    expect(caps[0]! - a0, label).toBeLessThan(0.1);
    expect(a1 - caps[caps.length - 1]!, label).toBeLessThan(0.1);
    // The caps are 0.56 m across (a pier's 0.5 and 3 cm either side): consecutive piers are where the gaps open up.
    const piers = caps.filter((c, i) => i === 0 || c - caps[i - 1]! > 0.7);
    for (let i = 1; i < piers.length; i++) expect(piers[i]! - piers[i - 1]!, label).toBeLessThanOrEqual(BALUSTRADE.pierGap + 0.7);
    expect(piers.length, label).toBeGreaterThanOrEqual(Math.ceil((a1 - a0) / BALUSTRADE.pierGap) + 1);
  };

  it("stand on their parapets' colliders, no higher, with unit normals: every parapet of the layout, along x and along z, and the lookout's rail", () => {
    const layout = world().layout;
    expect(layout.parapets.some((r) => r.maxX - r.minX < r.maxZ - r.minZ), 'a parapet along z').toBe(true);
    expect(layout.parapets.some((r) => r.maxX - r.minX >= r.maxZ - r.minZ), 'a parapet along x').toBe(true);
    for (const r of layout.parapets) check(r, CURB_H, `parapet at ${r.minX},${r.minZ}`);
    const rail = lookoutRail(layout);
    check(rail, rail.y, 'the lookout rail');
  });
});

describe("the city's set pieces", () => {
  let city: CityView;
  beforeAll(() => {
    city = new CityView(world());
    city.group.updateMatrixWorld(true);
  });

  it('the cranes, the stadium and the bridges draw with unit normals', () => {
    for (const name of ['setpieces', 'bridges']) {
      const list = meshes(city.group, name);
      expect(list.length, name).toBeGreaterThan(0);
      for (const m of list) expect(badNormals(m.geometry), name).toEqual([]);
    }
  });

  it("the bridges are a mesh to a bridge and cell, none spanning the city: the canal's two halves, each bay's, Pelican Harbor's, Southgate's and the lookout's", () => {
    const list = meshes(city.group, 'bridges');
    expect(list.length).toBeGreaterThanOrEqual(8);
    for (const m of list) {
      const b = new THREE.Box3().setFromPoints(points(m.geometry, m.matrixWorld));
      const size = b.getSize(new THREE.Vector3());
      expect(Math.max(size.x, size.z), `at ${b.min.x},${b.min.z}`).toBeLessThan(530);
      expect(size.x * size.z, `at ${b.min.x},${b.min.z}`).toBeLessThan(25000);
    }
    // The bays on the north shore and Coral Bay on the south are never one mesh, nor the canal with Southgate's.
    const hasPoint = (m: THREE.Mesh, f: (p: THREE.Vector3) => boolean) => points(m.geometry, m.matrixWorld).some(f);
    for (const m of list) {
      expect(hasPoint(m, (p) => p.z > 400 && p.x > 200) && hasPoint(m, (p) => p.z < -400), 'Coral Bay with the north shore').toBe(false);
      expect(hasPoint(m, (p) => p.x < -500 && p.z > 250 && p.z < 290) && hasPoint(m, (p) => p.x > -200 && p.x < -150), 'Southgate with the canal').toBe(false);
    }
  });

  it("the set pieces' material takes the skyline's fog, as the buildings' do", () => {
    const mat = meshes(city.group, 'setpieces')[0]!.material as THREE.MeshStandardMaterial;
    const shader = { uniforms: {} as Record<string, unknown>, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <fog_fragment>' };
    mat.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
    expect(shader.uniforms.uSkyline).toBe(city.buildingU.skyline);
    expect(shader.fragmentShader).toContain('uSkyline');
    expect(shader.vertexShader).toContain('vBFogY');
    expect(mat.customProgramCacheKey()).toBe('gta7-setpieces');
  });

  it('under 11 m a crane is only its legs, where their colliders stand; under 22 m also its frames beside the lane and the spreader out over the basin; it reaches past 45 m and out over the basin', () => {
    const W = world();
    const all = meshes(city.group, 'setpieces').flatMap((m) => points(m.geometry, m.matrixWorld));
    for (const c of W.layout.props.filter((p) => p.kind === 'crane')) {
      const mine = all.filter((p) => Math.abs(p.x - c.x) < 20 && p.z > c.z - 25 && p.z < c.z + 45);
      const low = mine.filter((p) => p.y < c.y + 22);
      expect(low.length, `crane at ${c.x}`).toBeGreaterThan(200);
      const onLeg = (p: THREE.Vector3) => [[-6, -5], [6, -5], [-6, 5], [6, 5]].some(([lx, lz]) => Math.abs(p.x - c.x - lx!) <= 0.6 + 1e-3 && Math.abs(p.z - c.z - lz!) <= 0.6 + 1e-3);
      // The frames along the wharf stand on the legs' lines (beams 1.2 m, braces 0.45 m through) clear of the lane between them; the spreader hangs at the trolley (z 14), ropes and all.
      const inFrame = (p: THREE.Vector3) => Math.abs(Math.abs(p.z - c.z) - 5) <= 0.6 + 1e-3 && Math.abs(p.x - c.x) <= 6.6;
      const spreader = (p: THREE.Vector3) => Math.abs(p.z - c.z - 14) < 2 && p.y > c.y + 14 && Math.abs(p.x - c.x) <= 6.2;
      // The assertion this test began with, still true: under 11 m a crane is only its legs, where their colliders stand (the frames' braces and beams begin at 11.6 m, the spreader at 14.6 m).
      expect(all.filter((p) => Math.abs(p.x - c.x) < 20 && p.z > c.z - 25 && p.z < c.z + 45 && p.y < c.y + 11 && !onLeg(p)).slice(0, 4).map((p) => p.toArray().map((v) => +v.toFixed(2))), `crane at ${c.x}, under 11 m`).toEqual([]);
      const off = low.filter((p) => !onLeg(p) && !inFrame(p) && !spreader(p));
      expect(off.slice(0, 4).map((p) => p.toArray().map((v) => +v.toFixed(2))), `crane at ${c.x}`).toEqual([]);
      // The lane between the frames (z within 4.3 m of the middle, the legs 12 m apart along x) is open to 22 m.
      expect(low.filter((p) => Math.abs(p.z - c.z) < 4.3 && Math.abs(p.x - c.x) < 5.4).length, `crane at ${c.x}`).toBe(0);
      expect(Math.max(...mine.map((p) => p.y))).toBeGreaterThan(c.y + 45);
      expect(Math.max(...mine.map((p) => p.z))).toBeGreaterThan(c.z + 35);
    }
  });

  it('the Azura Bowl is drawn on its box: the podium on the collider, the bowl on its 22 m top, no office front or sign', () => {
    const W = world();
    const r = W.layout.stadium!;
    const st = W.layout.buildings.find((b) => b.special === 'stadium')!;
    const pts = meshes(city.group, 'setpieces').flatMap((m) => points(m.geometry, m.matrixWorld)).filter((p) => p.x > r.minX - 2 && p.x < r.maxX + 2 && p.z > r.minZ - 2 && p.z < r.maxZ + 2);
    expect(pts.length).toBeGreaterThan(1000);
    // Below the top nothing stands more than a fin's depth off the walls, and nothing inside the box lower than its top.
    const out = pts.filter((p) => p.y < st.height && (p.x < r.minX - 0.31 || p.x > r.maxX + 0.31 || p.z < r.minZ - 0.31 || p.z > r.maxZ + 0.31));
    expect(out).toEqual([]);
    const inside = pts.filter((p) => p.x > r.minX + 1 && p.x < r.maxX - 1 && p.z > r.minZ + 1 && p.z < r.maxZ - 1);
    // (The masts' feet are tilted square prisms whose lowest corner is 4.5 cm under their axis, buried in the roof.)
    expect(Math.min(...inside.map((p) => p.y))).toBeGreaterThanOrEqual(st.height - 0.06);
    let sign = 0;
    city.group.traverse((o) => {
      if (o.name === 'sign' && o.userData.building === st.id) sign++;
    });
    expect(sign).toBe(0);
  });

  it("from the podium's roof the parapet is solid: a ray from the roof outward at parapet height meets a face looking in, on all four sides, and the roof is seen from above everywhere", () => {
    const r = world().layout.stadium!;
    const st = world().layout.buildings.find((b) => b.special === 'stadium')!;
    const tris = meshes(city.group, 'setpieces').flatMap((m) => trianglesOf(m.geometry, m.matrixWorld)).filter((t) => t.a.x > r.minX - 3 && t.a.x < r.maxX + 3 && t.a.z > r.minZ - 3 && t.a.z < r.maxZ + 3);
    const cx = (r.minX + r.maxX) / 2;
    const cz = (r.minZ + r.maxZ) / 2;
    const ray = new THREE.Ray();
    const hit = new THREE.Vector3();
    let n = 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      for (let k = -8; k <= 8; k++) {
        // From the roof, 1.2 m in from the wall (between the rim and the wall), at 0.3, 0.6 and 0.85 m over it.
        const along = k * 4;
        const [ox, oz] = dx !== 0 ? [dx > 0 ? r.maxX - 1.2 : r.minX + 1.2, cz + along] : [cx + along, dz > 0 ? r.maxZ - 1.2 : r.minZ + 1.2];
        for (const h of [0.3, 0.6, 0.85]) {
          ray.set(new THREE.Vector3(ox, st.height + h, oz), new THREE.Vector3(dx, 0, dz));
          // Backface culled: only a face that looks back at the ray counts, as the renderer sees it.
          const met = tris.some((t) => ray.intersectTriangle(t.a, t.b, t.c, true, hit) !== null && hit.distanceTo(ray.origin) < 2);
          expect(met, `from ${ox.toFixed(1)},${oz.toFixed(1)} at +${h} toward ${dx},${dz}`).toBe(true);
          n++;
        }
      }
    }
    expect(n).toBe(4 * 17 * 3);
  });

  it("the stadium's street level is its own High-tier mesh: gates with turnstile bays and canopies, ticket windows, banners and the name; under 5 m it stands no more than 7 cm off the box's faces", () => {
    const r = world().layout.stadium!;
    const st = world().layout.buildings.find((b) => b.special === 'stadium')!;
    expect(BOWL.deck).toBe(st.height);
    const detail = meshes(city.group, 'setpieces-detail');
    expect(detail.length).toBeGreaterThan(0);
    for (const m of detail) expect(badNormals(m.geometry), 'detail').toEqual([]);
    const near = (p: THREE.Vector3) => p.x > r.minX - 6 && p.x < r.maxX + 6 && p.z > r.minZ - 6 && p.z < r.maxZ + 6;
    const dressing = detail.flatMap((m) => points(m.geometry, m.matrixWorld)).filter(near);
    expect(dressing.length / 3).toBeGreaterThan(1200);
    expect(dressing.length / 3).toBeLessThan(4000);
    // Below the 5 m of reach, off the walls by no more than a turnstile's arm; the canopies, the lamps under them and the name stand over it.
    const proud = (p: THREE.Vector3) => Math.max(r.minX - p.x, p.x - r.maxX, r.minZ - p.z, p.z - r.maxZ);
    const low = [...dressing, ...meshes(city.group, 'setpieces').flatMap((m) => points(m.geometry, m.matrixWorld)).filter(near)].filter((p) => p.y < 5 - 1e-6 && Math.abs(p.x - (r.minX + r.maxX) / 2) < 60 && Math.abs(p.z - (r.minZ + r.maxZ) / 2) < 45);
    expect(low.filter((p) => proud(p) > 0.0751).slice(0, 4).map((p) => p.toArray().map((v) => +v.toFixed(2)))).toEqual([]);
    expect(Math.max(...dressing.map(proud))).toBeGreaterThan(3);
    // Gate letters (lit), ticket windows and the name over the main gate are boards painted on the atlas.
    expect(dressing.some((p) => p.y > 8.5 && p.y < 9.1)).toBe(true);
  });

  it('no two faces of the street level lie in one plane facing one way over each other (they would flicker)', () => {
    const detail = meshes(city.group, 'setpieces-detail').flatMap((m) => trianglesOf(m.geometry, m.matrixWorld));
    const planes = new Map<string, THREE.Triangle[]>();
    const n = new THREE.Vector3();
    for (const tri of detail) {
      if (tri.getArea() < 1e-9) continue;
      tri.getNormal(n);
      const d = n.dot(tri.a);
      const key = [n.x, n.y, n.z, d].map((v) => Math.round(v * 200)).join(',');
      const list = planes.get(key);
      if (list) list.push(tri);
      else planes.set(key, [tri]);
    }
    const clashes: string[] = [];
    const c = new THREE.Vector3();
    for (const list of planes.values()) {
      for (const a of list) {
        a.getMidpoint(c);
        for (const b of list) if (a !== b && b.containsPoint(c)) clashes.push(c.toArray().map((v) => v.toFixed(2)).join(','));
      }
    }
    expect(clashes.slice(0, 4)).toEqual([]);
  });

  it('the High tier alone draws the street level and the piers: setQuality shows their materials on High and hides them on Medium, Low and the software tier', () => {
    const mats = [...meshes(city.group, 'setpieces-detail'), ...meshes(city.group, 'bridge-piers')].map((m) => m.material as THREE.Material);
    expect(mats.length).toBeGreaterThan(1);
    expect(city.highDetail.length).toBeGreaterThanOrEqual(2);
    for (const [tier, software, visible] of [['high', false, true], ['medium', false, false], ['low', false, false], ['high', true, false]] as const) {
      city.setQuality(tier, 8, software);
      expect(mats.map((m) => m.visible), `${tier}${software ? ' software' : ''}`).toEqual(mats.map(() => visible));
    }
    city.setQuality('high', 8, false);
  });

  it("the bridges' piers: every 18 m or so under the bays' bridges, in the sea, a cutwater reaching 30 cm; none in the canal's channel nor under the steel arch; arches on the fascias, under the slab", () => {
    const W = world();
    const chains = bridgeChains(W.layout.decks.filter((d) => d.bridge));
    expect([...new Set(chains.map((c) => c.name))].sort()).toEqual(['Coral Bay', 'Cortez Canal', 'Gull Bay', 'Northshore Bay', 'Pelican Harbor', 'Southgate Bridge']);
    expect(chains.filter((c) => c.name === 'Cortez Canal').length).toBeGreaterThan(10);
    const piers = meshes(city.group, 'bridge-piers');
    expect(piers.length).toBeGreaterThanOrEqual(5);
    for (const m of piers) expect(badNormals(m.geometry), 'piers').toEqual([]);
    const all = piers.flatMap((m) => points(m.geometry, m.matrixWorld));
    expect(all.length / 3).toBeLessThan(12000);
    for (const c of chains) {
      const r = c.rect;
      const alongX = r.maxX - r.minX >= r.maxZ - r.minZ;
      const mine = all.filter((p) => p.x > r.minX - PIERS.reach - 0.1 && p.x < r.maxX + PIERS.reach + 0.1 && p.z > r.minZ - PIERS.reach - 0.1 && p.z < r.maxZ + PIERS.reach + 0.1);
      const under = c.y - 0.7;
      if (STEEL_ARCH.includes(c.name)) {
        expect(mine, c.name).toEqual([]);
        continue;
      }
      expect(mine.length, c.name).toBeGreaterThan(100);
      // Not past the deck's length, no further out than a cutwater reaches, from the seabed to 0.4 m over the deck.
      const [s0, s1] = alongX ? [r.minX, r.maxX] : [r.minZ, r.maxZ];
      const [c0, c1] = alongX ? [r.minZ, r.maxZ] : [r.minX, r.maxX];
      const out = mine.filter((p) => {
        const [s, a] = alongX ? [p.x, p.z] : [p.z, p.x];
        return s < s0 - 1e-6 || s > s1 + 1e-6 || a < c0 - PIERS.reach - 1e-6 || a > c1 + PIERS.reach + 1e-6 || p.y < SEABED_Y - 1e-6 || p.y > c.y + 0.4 + 1e-6;
      });
      expect(out.slice(0, 3).map((p) => p.toArray()), c.name).toEqual([]);
      const feet = mine.filter((p) => p.y < SEABED_Y + 1e-6);
      if (NAVIGABLE.includes(c.name)) {
        // The canal's boats sail under the deck's edge: nothing below the slab at all, from bank to bank.
        expect(mine.filter((p) => p.y < under - 1e-6).slice(0, 3).map((p) => p.toArray()), c.name).toEqual([]);
        expect(feet, c.name).toEqual([]);
      } else {
        expect(feet.length, c.name).toBeGreaterThan(8);
        expect(feet.filter((p) => W.baseGround(p.x, p.z) >= WATER_Y).slice(0, 3).map((p) => p.toArray()), c.name).toEqual([]);
      }
      // Arches: ring and opening on both fascias, within 5 cm of the face, from the slab's underside up (not below it).
      const faceDist = (p: THREE.Vector3) => (alongX ? Math.min(Math.abs(p.z - c0), Math.abs(p.z - c1)) : Math.min(Math.abs(p.x - c0), Math.abs(p.x - c1)));
      const arch = mine.filter((p) => p.y > under + 0.01 && p.y < c.y + 0.4 && faceDist(p) < 0.0501);
      expect(arch.length, c.name).toBeGreaterThan(40);
      expect(Math.min(...arch.map((p) => p.y)), c.name).toBeGreaterThanOrEqual(under - 1e-6);
    }
  });

  it("the podium's roof is drawn on its collider's top, a ray straight down over the whole box meets a surface everywhere", () => {
    const r = world().layout.stadium!;
    const st = world().layout.buildings.find((b) => b.special === 'stadium')!;
    const tris = meshes(city.group, 'setpieces').flatMap((m) => trianglesOf(m.geometry, m.matrixWorld)).filter((t) => t.a.x > r.minX - 3 && t.a.x < r.maxX + 3 && t.a.z > r.minZ - 3 && t.a.z < r.maxZ + 3);
    const down = new Downward(tris);
    const holes: string[] = [];
    let n = 0;
    for (let x = r.minX + 0.013; x < r.maxX; x += 0.25) {
      for (let z = r.minZ + 0.013; z < r.maxZ; z += 0.25) {
        n++;
        const y = down.top(x, z, 1);
        if (!(y >= st.height - 1e-6)) holes.push(`${x.toFixed(2)},${z.toFixed(2)}: ${y}`);
      }
    }
    expect(n).toBeGreaterThan(30000);
    expect(holes.slice(0, 6)).toEqual([]);
    // The roof between the rim and the walls, on the middle of each side: no more than 5 cm over the box.
    const cx = (r.minX + r.maxX) / 2;
    const cz = (r.minZ + r.maxZ) / 2;
    for (const [x, z] of [[r.maxX - 1.2, cz], [r.minX + 1.2, cz], [cx, r.maxZ - 1.2], [cx, r.minZ + 1.2]] as const) {
      const y = down.top(x, z, 1);
      expect(y, `${x},${z}`).toBeGreaterThanOrEqual(st.height);
      expect(y, `${x},${z}`).toBeLessThan(st.height + 0.05);
    }
  });
});

describe('the boards that light up after dark', () => {
  const glowTexts = () => ((globalThis as Record<string, unknown>).__texts as Array<{ text: string; width: number }>).filter((t) => t.width < 1024).map((t) => t.text);

  it("an atlas board puts its letters on the glow canvas only when it is lit", () => {
    const atlas = new Atlas(1024);
    atlas.board([['DAYBOARD', 100, '#fff']], '#000');
    atlas.board([['NIGHTBOARD', 100, '#fff']], '#000', 256, '', true);
    expect(glowTexts()).toContain('NIGHTBOARD');
    expect(glowTexts()).not.toContain('DAYBOARD');
  });

  it("the Azura Bowl's name, its gates' letters and the tickets glow by night: their letters are on the glow canvas, and the set pieces' material emits more at night than by day", () => {
    const view = new CityView(world());
    for (const text of ['AZURA BOWL', 'GATE A', 'GATE K', 'TICKETS']) expect(glowTexts(), text).toContain(text);
    view.group.updateMatrixWorld(true);
    const mats = ['setpieces', 'setpieces-detail'].map((name) => meshes(view.group, name)[0]!.material as THREE.MeshStandardMaterial);
    for (const m of mats) expect(m.emissiveMap, m.name).toBeTruthy();
    view.update(0, 12, 0);
    const day = mats.map((m) => m.emissiveIntensity);
    view.update(1, 23, 0);
    const night = mats.map((m) => m.emissiveIntensity);
    night.forEach((v, i) => expect(v, mats[i]!.name).toBeGreaterThan(day[i]! * 5));
  });
});

describe('AzuraLink', () => {
  const hw = CAR_WIDTH / 2;
  /** The train's z where its first car's nose begins, and its half-width at z (the shell's side, noses narrowing). */
  const bodyEnd = (CAR_LENGTH + CAR_GAP) + CAR_LENGTH / 2 - 2.2;
  const sideAt = (z: number) => {
    const rings = noseRings(0, 1);
    const along = Math.abs(z) - bodyEnd;
    if (along <= 0) return hw;
    const i = rings.findIndex((r) => r.z * 1 >= along);
    const [a, b] = [rings[Math.max(0, i - 1)]!, rings[Math.max(0, i)]!];
    const f = b.z === a.z ? 0 : (along - a.z) / (b.z - a.z);
    return hw * (a.sx + (b.sx - a.sx) * f);
  };
  const train = () => meshes(new MonorailView(world()).group, 'train-body')[0]!;
  /** The vertices of `geo` painted `color`, as points. */
  const painted = (geo: THREE.BufferGeometry, color: readonly [number, number, number]) => {
    const c = geo.getAttribute('color');
    return points(geo).filter((_, i) => Math.abs(c.getX(i) - color[0]) + Math.abs(c.getY(i) - color[1]) + Math.abs(c.getZ(i) - color[2]) < 1e-4);
  };

  it("its train's shell and the beam with its pylon heads have unit normals, the cars within their width and height", () => {
    const view = new MonorailView(world());
    const body = meshes(view.group, 'train-body')[0]!;
    expect(badNormals(body.geometry)).toEqual([]);
    expect(badNormals(meshes(view.group, 'monorail-beam')[0]!.geometry)).toEqual([]);
    const y = world().layout.monorail.beamY;
    const b = new THREE.Box3().setFromPoints(points(body.geometry));
    expect(Math.max(-b.min.x, b.max.x)).toBeLessThanOrEqual(CAR_WIDTH / 2 + 0.05);
    expect(b.max.y).toBeLessThanOrEqual(y + CAR_HEIGHT + 0.33);
  });

  it("the livery's stripe and the skirts keep to the shell's side along the noses, which narrow", () => {
    const geo = train().geometry;
    // The stripe's colour (TEAL) stands 4 cm proud of the side, the skirt's (the dark grey) is no wider than it.
    const stripe = painted(geo, [0.02, 0.55, 0.6]);
    expect(stripe.length).toBeGreaterThan(40);
    const off = stripe.filter((p) => Math.abs(p.x) < sideAt(p.z) - 1e-4 || Math.abs(p.x) > sideAt(p.z) + 0.04 + 1e-4);
    expect(off.slice(0, 4).map((p) => p.toArray().map((v) => +v.toFixed(3)))).toEqual([]);
    // Over the front 2.2 m the stripe is narrower than at the middle of the car: it follows the nose.
    expect(Math.min(...stripe.filter((p) => Math.abs(p.z) > bodyEnd + 1.5).map((p) => Math.abs(p.x)))).toBeLessThan(hw - 0.1);
    const skirt = painted(geo, [0.16, 0.18, 0.2]).filter((p) => Math.abs(p.x) > 0.5 && p.y < world().layout.monorail.beamY + 0.1);
    expect(skirt.length).toBeGreaterThan(40);
    const wide = skirt.filter((p) => Math.abs(p.x) > sideAt(p.z) + 1e-4);
    expect(wide.slice(0, 4).map((p) => p.toArray().map((v) => +v.toFixed(3)))).toEqual([]);
  });

  it('a ray straight up from the canal, between the beam and a skirt, meets the car\'s floor, not the culled inside of its shell', () => {
    const y = world().layout.monorail.beamY;
    const down = new Downward(trianglesOf(train().geometry), 1);
    const pitch = CAR_LENGTH + CAR_GAP;
    const missed: string[] = [];
    for (let k = -1; k <= 1; k++) {
      for (let z = k * pitch - CAR_LENGTH / 2 + 0.05; z < k * pitch + CAR_LENGTH / 2; z += 0.1) {
        for (const x of [-0.54, -0.5, -0.46, 0.46, 0.5, 0.54]) {
          const low = Math.min(...down.hits(x, z, -1));
          if (!(low > y && low < y + 0.1)) missed.push(`${x},${z.toFixed(2)}: ${low}`);
        }
      }
    }
    expect(missed.slice(0, 5)).toEqual([]);
  });

  it("a nose shades like the body where they meet: the first ring's normals are the body's", () => {
    const paint = () => [1, 1, 1] as const;
    const body = shell([{ z: 0, sx: 1, top: CAR_HEIGHT }, { z: 5, sx: 1, top: CAR_HEIGHT }], hw, 0, paint);
    const nose = shell(noseRings(5, 1), hw, 0, paint);
    const [bp, bn, np, nn] = [body.getAttribute('position'), body.getAttribute('normal'), nose.getAttribute('position'), nose.getAttribute('normal')];
    let joined = 0;
    for (let i = 0; i < np.count; i++) {
      if (Math.abs(np.getZ(i) - 5) > 1e-6 || nn.getY(i) < -0.5) continue;
      const j = Array.from({ length: bp.count }, (_, k) => k).find((k) => Math.abs(bp.getZ(k) - 5) < 1e-6 && Math.abs(bp.getX(k) - np.getX(i)) < 1e-5 && Math.abs(bp.getY(k) - np.getY(i)) < 1e-5 && bn.getY(k) > -0.5);
      expect(j, `vertex ${i}`).toBeDefined();
      expect(new THREE.Vector3(bn.getX(j!), bn.getY(j!), bn.getZ(j!)).distanceTo(new THREE.Vector3(nn.getX(i), nn.getY(i), nn.getZ(i))), `vertex ${i}`).toBeLessThan(1e-4);
      joined++;
    }
    expect(joined).toBeGreaterThan(8);
  });
});
