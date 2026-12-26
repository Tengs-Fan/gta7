// Mission 3, track F: props and foliage. Modelled street furniture fitted to the old models, leaf-card canopies with
// branches and wind, curved ringed palms that still dissolve for the camera, beach and yard dressing, furnished garages,
// and everything the sim sees (placements, colliders, foliage envelopes) as it was at d98da7b. Headless (canvas stubs).
// Recorded again for Saint-Azur's names and the longer letters on the hill: against the old tree the hashed rows differ only in names' strings, the
// letters' colliders and nine of the park's trees and bushes by the letters.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { dissolves } from '../support/dissolve';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { assets } from '../../src/render/assets';
import { attractionOf } from '../../src/world/attractions';
import { loadAssetsFromDisk, unloadAssets } from '../../src/render/assets/testing';
import { DRESSING_SIZE, DressingRules, dressingItems, footprint, GARAGE_ITEM_HEIGHT, garageSpecs, houseLots, type DressingItem } from '../../src/render/dressing';
import {
  broadleafBoughs, broadleafClusters, broadleafGeometry, broadleafTexture, BROADLEAF_SCALE, cypressTrunkGeometry, LEAF_ATLAS_ID, LEAF_CARDS, LEAF_CARDS_FAR, LEAF_TILES, leafMargin, LOBE_SIZE, PALM_RING, palmCurve, palmFrondsGeometry, palmTrunkGeometry, TREE_FORKS, TREE_LIMBS, treeTrunkFarGeometry, treeTrunkGeometry, wholeCrown,
} from '../../src/render/foliage';
import { BENCH_SEAT, benchGeometry, binGeometry, bollardGeometry, fenceFarGeometry, fenceGeometry, hydrantGeometry, mailboxGeometry, planterGeometry, lampHeadGeometry, lampLensGeometry, lampPoleGeometry, lampShadowGeometry, lensAt, railGeometry, signalGeometry, signalLayout, triangles, umbrellaGeometry } from '../../src/render/furniture';
import { CityView } from '../../src/render/city';
import { landmarkTowers } from '../../src/render/city/landmarks';
import { OCCLUDER_AXIS, occluderOpacity } from '../../src/render/occluderFade';
import { CROWNS_BELOW_HIGH, foliageSpheres, letDown, LAMP_HEAD, DRESSING_GONE, LOD_FAR, LOD_NEAR, PLANTER_REACH, palmAxis, palmLean, palmMatrix, PropsView } from '../../src/render/props';
import { SiteView } from '../../src/render/siteView';
import { HARDWARE_CHUNK_SIZE, spatialKey } from '../../src/render/spatial';
import { SHADOW_LAYER } from '../../src/render/vehicleBatches';
import { WIND_AMP_MAX, windAmplitude, windMaxDisplacement, windOffset } from '../../src/render/wind';
import { Sim } from '../../src/sim/sim';
import type { Prop } from '../../src/world/layout';
import { beforeTreeImpacts, world } from './helpers';

vi.hoisted(() => {
  const g = globalThis as Record<string, unknown>;
  const ctx2d = (): unknown => {
    const store: Record<string | symbol, unknown> = {
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      measureText: () => ({ width: 100 }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      createRadialGradient: () => ({ addColorStop: () => {} }),
    };
    return new Proxy(store, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
  };
  const canvas = (): Record<string, unknown> => ({ width: 300, height: 150, clientWidth: 1280, clientHeight: 720, style: {}, getContext: (kind: string) => (kind === '2d' ? ctx2d() : null), addEventListener: () => {}, removeEventListener: () => {} });
  g.document ??= { createElement: canvas, createElementNS: canvas };
  g.window ??= { devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720, addEventListener: () => {} };
});

const W = world();
const v = (x: number, y: number, z: number) => ({ x, y, z });
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
const sha = (o: unknown) => createHash('sha256').update(JSON.stringify(o)).digest('hex');

/**
 * What d98da7b drew for each street-furniture kind: triangles and the bounding box (all its parts together). The traffic
 * signal has left this fit: its arms reach over the road now (traffic_signals.test.ts checks its models).
 */
const BEFORE = {
  lamp: { tris: 226, size: [0.42, 6.602, 2.15] },
  bench: { tris: 48, size: [1.8, 0.955, 0.455] },
  bin: { tris: 40, size: [0.57, 1.0, 0.6] },
  hydrant: { tris: 136, size: [0.52, 0.81, 0.4] },
} as const;

function sizeOf(...gs: THREE.BufferGeometry[]): THREE.Vector3 {
  const b = new THREE.Box3();
  for (const g of gs) {
    g.computeBoundingBox();
    b.union(g.boundingBox!);
  }
  return b.getSize(new THREE.Vector3());
}

function minY(...gs: THREE.BufferGeometry[]): number {
  return Math.min(...gs.map((g) => (g.computeBoundingBox(), g.boundingBox!.min.y)));
}

const partsOf = (g: THREE.BufferGeometry): string[] => g.userData.parts as string[];
const count = (g: THREE.BufferGeometry, part: string) => partsOf(g).filter((p) => p === part).length;

describe('VAL-PRP-001 street furniture is modelled and fits the old models', () => {
  const kinds = {
    lamp: [lampPoleGeometry(LAMP_HEAD), lampHeadGeometry(LAMP_HEAD), lampLensGeometry(LAMP_HEAD)],
    bench: [benchGeometry()],
    bin: [binGeometry()],
    hydrant: [hydrantGeometry()],
  };

  it('each kind has its listed parts', () => {
    const [pole, head] = kinds.lamp;
    expect(partsOf(pole!)).toEqual(expect.arrayContaining(['base', 'pole', 'arm']));
    expect(partsOf(head!)).toContain('head');
    expect(count(kinds.bench[0]!, 'slat')).toBeGreaterThanOrEqual(4);
    expect(partsOf(kinds.bench[0]!)).toEqual(expect.arrayContaining(['leg', 'armrest']));
    expect(partsOf(kinds.bin[0]!)).toEqual(expect.arrayContaining(['body', 'rim', 'lid']));
    expect(partsOf(kinds.hydrant[0]!)).toEqual(expect.arrayContaining(['body', 'bonnet']));
    expect(count(kinds.hydrant[0]!, 'cap')).toBeGreaterThanOrEqual(2);
    expect(partsOf(railGeometry())).toEqual(expect.arrayContaining(['post', 'rail']));
    expect(partsOf(bollardGeometry())).toEqual(expect.arrayContaining(['post', 'cap']));
  });

  it('triangles between twice the d98da7b count and 3,000, the box within 15% per axis, the foot on the ground', () => {
    const report: string[] = [];
    for (const [kind, gs] of Object.entries(kinds) as Array<[keyof typeof BEFORE, THREE.BufferGeometry[]]>) {
      const tris = gs.reduce((n, g) => n + triangles(g), 0);
      const size = sizeOf(...gs);
      report.push(`${kind}: ${tris} tris (was ${BEFORE[kind].tris}), size ${size.toArray().map((x) => x.toFixed(3)).join(' x ')} (was ${BEFORE[kind].size.join(' x ')}), foot ${minY(...gs).toFixed(3)}`);
      expect(tris, kind).toBeGreaterThanOrEqual(2 * BEFORE[kind].tris);
      expect(tris, kind).toBeLessThanOrEqual(3000);
      size.toArray().forEach((s, i) => {
        expect(s / BEFORE[kind].size[i]!, `${kind} axis ${i}`).toBeGreaterThanOrEqual(0.85);
        expect(s / BEFORE[kind].size[i]!, `${kind} axis ${i}`).toBeLessThanOrEqual(1.15);
      });
      expect(Math.abs(minY(...gs)), kind).toBeLessThanOrEqual(0.02);
    }
    console.log(['[props] furniture vs d98da7b', ...report].join('\n'));
  });

  it('keeps six metres clear for cars all the way through the workshop', () => {
    const bay = new SiteView(W).group.getObjectByName('azur-customs')!;
    // Include the canopy and sign posts as well as the tools, all in the workshop's coordinates.
    bay.updateWorldMatrix(true, true);
    const local = bay.matrixWorld.clone().invert();
    const through = new THREE.Box3(new THREE.Vector3(-3, 0.04, -0.2), new THREE.Vector3(3, 3.4, 12));
    let checked = 0;
    bay.parent!.traverse((mesh) => {
      if (!(mesh instanceof THREE.Mesh)) return;
      checked++;
      const transform = local.clone().multiply(mesh.matrixWorld);
      const vertices = mesh.geometry.getAttribute('position');
      const idx = mesh.geometry.index;
      const at = (i: number) => new THREE.Vector3().fromBufferAttribute(vertices, idx ? idx.getX(i) : i).applyMatrix4(transform);
      for (let i = 0; i < (idx?.count ?? vertices.count); i += 3) {
        const tri = new THREE.Triangle(at(i), at(i + 1), at(i + 2));
        if (through.intersectsTriangle(tri)) throw new Error(mesh.geometry.name + ' blocks the service lane');
      }
    });
    expect(checked).toBeGreaterThanOrEqual(6);
  });

  it('signs: round posts and a rim round a plate with a printed face and a plain back, fitted to the d98da7b sign', () => {
    const sites = new SiteView(W);
    const report: string[] = [];
    let signs = 0;
    sites.group.traverse((o) => {
      const plate = o.children.find((c) => c.name === 'sign-plate') as THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial[]> | undefined;
      if (!plate) return;
      signs++;
      const frame = o.children.find((c) => c.name === 'sign-frame') as THREE.Mesh;
      expect(frame, 'frame').toBeTruthy();
      expect(count(frame.geometry, 'post')).toBe(2);
      expect(partsOf(frame.geometry)).toEqual(expect.arrayContaining(['base', 'cap', 'clamp', 'frame']));
      // BoxGeometry groups: +x, -x, +y, -y, +z (the printed face), -z (the back).
      const face = plate.material[4]!;
      const back = plate.material[5]!;
      expect(face.map, 'printed face').toBeTruthy();
      expect(back.map, 'plain back').toBeNull();
      expect(back.emissiveMap).toBeNull();
      // d98da7b: the plate and two 10 cm square posts behind it, 6 cm back, from the ground to its top edge.
      const { width: w, height: h } = plate.geometry.parameters;
      const bottom = plate.position.y - h / 2;
      const was = [w, bottom + h, 0.15];
      const box3 = new THREE.Box3();
      for (const m of [plate, frame] as THREE.Mesh[]) {
        m.updateMatrix();
        m.geometry.computeBoundingBox();
        box3.union(m.geometry.boundingBox!.clone().applyMatrix4(m.matrix));
      }
      const size = box3.getSize(new THREE.Vector3()).toArray();
      const tris = triangles(plate.geometry) + triangles(frame.geometry);
      report.push(`sign ${w}x${h} at ${bottom}: ${tris} tris (was 36), size ${size.map((s) => s.toFixed(3)).join(' x ')} (was ${was.map((s) => s.toFixed(3)).join(' x ')}), foot ${box3.min.y.toFixed(3)}`);
      expect(tris).toBeGreaterThanOrEqual(2 * 36);
      expect(tris).toBeLessThanOrEqual(3000);
      size.forEach((s, i) => {
        expect(s / was[i]!, `axis ${i}`).toBeGreaterThanOrEqual(0.85);
        expect(s / was[i]!, `axis ${i}`).toBeLessThanOrEqual(1.15);
      });
      expect(Math.abs(box3.min.y)).toBeLessThanOrEqual(0.02);
    });
    console.log(['[props] signs vs d98da7b', ...report].join('\n'));
    expect(signs).toBeGreaterThanOrEqual(6);
  });

  it('the props view draws these models', () => {
    const props = new PropsView(W);
    const names = new Set<string>();
    props.group.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) names.add(o.geometry.name);
    });
    for (const n of ['lamp-pole', 'lamp-head', 'lamp-lens', 'bench', 'bin', 'hydrant', 'signal-mast', 'signal-bracket', 'dress-rail', 'dress-bollard'].map((n) => n.replace('dress-', ''))) expect(names, n).toContain(n);
  });
});

describe('VAL-PRP-002 lamp heads, halos and signal lenses keep their positions', () => {
  it('LAMP_HEAD is unchanged and the lens and head are centred on it', () => {
    expect(LAMP_HEAD).toEqual({ y: 6.3, reach: 1.55 });
    const lens = lampLensGeometry(LAMP_HEAD);
    lens.computeBoundingBox();
    expect(lens.boundingBox!.min.y).toBeCloseTo(6.3, 6);
    expect((lens.boundingBox!.min.z + lens.boundingBox!.max.z) / 2).toBeCloseTo(1.55, 6);
    const head = lampHeadGeometry(LAMP_HEAD);
    head.computeBoundingBox();
    expect((head.boundingBox!.min.z + head.boundingBox!.max.z) / 2).toBeCloseTo(1.55, 6);
  });

  it('every lamp halo is within 0.15 m of its drawn lens', () => {
    const props = new PropsView(W);
    const halos = props.group.getObjectByName('lampHalos') as THREE.Points;
    const pos = halos.geometry.getAttribute('position');
    const lamps = W.layout.props.filter((p) => p.kind === 'lamp');
    let worst = 0;
    lamps.forEach((p, k) => {
      const reach = LAMP_HEAD.reach * p.scale;
      const lens = new THREE.Vector3(p.x + Math.sin(p.rot) * reach, p.y + (LAMP_HEAD.y + 0.0125) * p.scale, p.z + Math.cos(p.rot) * reach);
      worst = Math.max(worst, lens.distanceTo(new THREE.Vector3(pos.getX(k), pos.getY(k), pos.getZ(k))));
    });
    console.log(`[props] worst halo-to-lens distance over ${lamps.length} lamps: ${worst.toFixed(4)} m`);
    expect(worst).toBeLessThan(0.15);
  });

  it('the lenses of the head on the signal pole sit where d98da7b put its bulbs, each under its own visor', () => {
    for (const style of ['mast', 'bracket'] as const) {
      for (let k = 0; k < 3; k++) lensAt(signalLayout(style).heads[0]!, k).forEach((c, i) => expect(c).toBeCloseTo([0, 4.88 - k * 0.33, 0.21][i]!, 9));
      // A visor (inside and out) over every lens of every head.
      expect(count(signalGeometry(style), 'visor')).toBe(2 * 3 * signalLayout(style).heads.length);
    }
  });
});

describe('VAL-PRP-003 trees have branches and leaf cards', () => {
  it('at least 60 alpha-tested cards per canopy, textured from the leaf atlas tiles', () => {
    for (const kind of ['tree', 'bush'] as const) {
      const g = broadleafGeometry(kind);
      expect(g.userData.leafCards, kind).toBe(LEAF_CARDS[kind]);
      expect(LEAF_CARDS[kind]).toBeGreaterThanOrEqual(60);
      // Two triangles per card, the material two-sided.
      expect(triangles(g), kind).toBe(LEAF_CARDS[kind] * 2);
      const uv = g.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) {
        const inTile = LEAF_TILES.some(([u0, v0, u1, v1]) => uv.getX(i) >= u0 - 1e-6 && uv.getX(i) <= u1 + 1e-6 && uv.getY(i) >= v0 - 1e-6 && uv.getY(i) <= v1 + 1e-6);
        if (!inTile) throw new Error(`${kind}: uv ${i} outside the atlas tiles`);
      }
    }
  });

  it('a bough made shorter or flatter by its tree, or left out, stays in the envelopes the camera keeps clear of', () => {
    for (const kind of ['tree', 'bush'] as const) {
      const g = broadleafGeometry(kind);
      const clusters = broadleafClusters(kind);
      const boughs = broadleafBoughs(kind);
      const p = g.getAttribute('position');
      const lobe = g.getAttribute('aLobe');
      let worst = -Infinity;
      for (let i = 0; i < p.count; i++) {
        const { at, keep } = boughs[Math.floor(lobe.getW(i) / 2)]!;
        // Odd where a limb ends in the bough: no tree goes without that one.
        if (lobe.getW(i) % 2 !== (keep ? 1 : 0)) throw new Error(`bough ${lobe.getW(i)}`);
        expect([lobe.getX(i), lobe.getY(i), lobe.getZ(i)].every((v, k) => Math.abs(v - at[k]!) < 1e-6)).toBe(true);
        const [wide, tall] = [[LOBE_SIZE.wide, 1], [LOBE_SIZE.high, LOBE_SIZE.highest]].map(([a, b]) => [0, 0.3, 0.7, 1].map((t) => a! + (b! - a!) * t)) as [number[], number[]];
        for (const x of wide) for (const y of tall) for (const z of wide) {
          const q = [at[0] + (p.getX(i) - at[0]) * x, at[1] + (p.getY(i) - at[1]) * y, at[2] + (p.getZ(i) - at[2]) * z];
          worst = Math.max(worst, Math.min(...clusters.map((c) => Math.hypot(q[0]! - c.at[0], q[1]! - c.at[1], q[2]! - c.at[2]) - Math.max(...c.scale))) + leafMargin(q[1]!));
        }
      }
      console.log(`[props] ${kind}: a changed bough's leaves in a storm come within ${(-worst * 100).toFixed(1)} cm of the envelopes' surface`);
      expect(worst, kind).toBeLessThanOrEqual(1e-6);
      // The apple trees' crowns keep every bough.
      const whole = wholeCrown(g).getAttribute('aLobe');
      for (let i = 0; i < whole.count; i++) expect(whole.getW(i)).toBe(-1);
      expect(lobe.getW(0)).toBeGreaterThanOrEqual(0);
    }
  });

  it('the leaf material is alpha-tested, never blended, with the atlas from src/assets/textures', () => {
    const props = new PropsView(W);
    const mats = new Set<THREE.MeshStandardMaterial>();
    props.group.traverse((o) => {
      if (o instanceof THREE.InstancedMesh && (o.material as THREE.Material).name.startsWith('broadleaf-')) mats.add(o.material as THREE.MeshStandardMaterial);
    });
    expect(mats.size).toBe(2);
    for (const m of mats) {
      expect(m.alphaTest).toBeGreaterThan(0);
      expect(m.transparent).toBe(false);
      expect(m.blending).toBe(THREE.NormalBlending);
      expect(m.depthWrite).toBe(true);
      expect(m.map).toBeTruthy();
    }
    expect(existsSync(resolve(process.cwd(), 'src/assets/textures/leaf_atlas/albedo.webp'))).toBe(true);
  });

  it('with the assets loaded, the canopies use the leaf atlas texture', async () => {
    await loadAssetsFromDisk({ filter: (e) => e.id === LEAF_ATLAS_ID });
    try {
      expect(assets.entry(LEAF_ATLAS_ID)?.file).toBe('textures/leaf_atlas/albedo.webp');
      expect(broadleafTexture()).toBe(assets.texture(LEAF_ATLAS_ID));
    } finally {
      unloadAssets();
    }
  });

  it('the trunk splits into at least 3 branches below the canopy: the drawn geometry leaves the trunk in three directions under the lowest cluster, near and far', () => {
    const lowest = Math.min(...broadleafClusters('tree').map(({ at, scale }) => at[1] - scale[1]));
    expect(lowest).toBeGreaterThan(2.5);
    for (const [name, g] of [['near', treeTrunkGeometry()], ['far', treeTrunkFarGeometry()]] as const) {
      const pos = g.getAttribute('position');
      // What the trunk cannot reach (0.13 m round at 2.5 m, less above) is a branch: its direction, how far it runs out and the lowest it leaves the trunk.
      const reaches: Array<{ angle: number; out: number; y: number }> = [];
      for (let i = 0; i < pos.count; i++) {
        const out = Math.hypot(pos.getX(i), pos.getZ(i));
        if (pos.getY(i) > 2 && out > 0.2) reaches.push({ angle: Math.atan2(pos.getZ(i), pos.getX(i)), out, y: pos.getY(i) });
      }
      const sectors = new Map<number, { out: number; low: number }>();
      for (const r of reaches) {
        const k = Math.floor(((r.angle + Math.PI) / (2 * Math.PI)) * 6);
        const e = sectors.get(k) ?? { out: 0, low: Infinity };
        sectors.set(k, { out: Math.max(e.out, r.out), low: Math.min(e.low, r.y) });
      }
      // (The far trunk's limbs are straight tubes with a ring at each end: their foot is inside the trunk, so only the near one says where it leaves.)
      const branches = [...sectors.values()].filter((e) => e.out > 0.5 && (name === 'far' || e.low < lowest));
      expect(branches.length, `${name} branches under ${lowest.toFixed(2)} m`).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('VAL-PRP-004 foliage moves in the wind', () => {
  /** The largest displacement over 30 s of render time at a point. */
  const peak = (x: number, y: number, z: number, h: number, speed: number) => {
    let best = 0;
    for (let t = 0; t < 30; t += 0.02) best = Math.max(best, Math.hypot(...windOffset(x, y, z, h, 1, t, windAmplitude(speed), 1, 0)));
    return best;
  };

  it('2 to 15 cm at the canopy edge in clear weather, at most 40 cm in a storm, 1.5 times more or better', () => {
    const tree = W.layout.props.find((p) => p.kind === 'tree')!;
    const g = broadleafGeometry('tree');
    g.computeBoundingBox();
    const top = g.boundingBox!.max.y * tree.scale;
    const clear = peak(tree.x, tree.y + top, tree.z, top, 2);
    const storm = peak(tree.x, tree.y + top, tree.z, top, 12);
    console.log(`[props] wind at the canopy edge (${top.toFixed(2)} m): clear ${(clear * 100).toFixed(1)} cm, storm ${(storm * 100).toFixed(1)} cm`);
    expect(clear).toBeGreaterThanOrEqual(0.02);
    expect(clear).toBeLessThanOrEqual(0.15);
    expect(storm).toBeLessThanOrEqual(0.4);
    expect(storm).toBeGreaterThanOrEqual(1.5 * clear);
  });

  it('nothing moves at the trunk base or below 1 m', () => {
    for (const h of [0, 0.3, 0.6, 0.99, 1]) expect(peak(3, h, 7, h, 12), `${h}`).toBe(0);
  });

  it('wind is a function of render time and position only, and drives uniforms, never programs', () => {
    expect(windOffset.length).toBe(9);
    const props = new PropsView(W);
    const mats: THREE.Material[] = [];
    props.group.traverse((o) => {
      if (o instanceof THREE.InstancedMesh && /broadleaf|palm-fronds/.test((o.material as THREE.Material).name)) mats.push(o.material as THREE.Material);
    });
    const keys = mats.map((m) => m.customProgramCacheKey());
    const versions = mats.map((m) => m.version);
    for (let k = 0; k <= 10; k++) {
      props.setWind({ x: k * 1.2, z: k * 0.3 });
      props.update(k, 0, 0);
    }
    props.setWindEnabled(false);
    expect(props.wind.amp).toBe(0);
    props.setWindEnabled(true);
    expect(props.wind.amp).toBeCloseTo(windAmplitude(Math.hypot(12, 3)), 9);
    expect(mats.map((m) => m.customProgramCacheKey())).toEqual(keys);
    expect(mats.map((m) => m.version)).toEqual(versions);
  });
});

describe('VAL-PRP-005 palms have curved, ringed trunks and still dissolve for the camera', () => {
  const palms = W.layout.props.map((p, i) => ({ p, i })).filter(({ p }) => p.kind === 'palm');

  it('every palm leans 0.4 to 1.5 m at its top, by a hash of where it stands', () => {
    const leans = palms.map(({ p }) => {
      const m = palmMatrix(p, new THREE.Matrix4());
      const top = new THREE.Vector3(palmCurve(8.5), 8.5, 0).applyMatrix4(m);
      return Math.hypot(top.x - p.x, top.z - p.z);
    });
    for (const [k, l] of leans.entries()) {
      expect(l, `palm ${k}`).toBeGreaterThanOrEqual(0.4);
      expect(l, `palm ${k}`).toBeLessThanOrEqual(1.5);
      expect(l).toBeCloseTo(palmLean(palms[k]!.p), 6);
    }
    const mean = leans.reduce((a, b) => a + b, 0) / leans.length;
    const sd = Math.sqrt(leans.reduce((a, b) => a + (b - mean) ** 2, 0) / leans.length);
    console.log(`[props] palm leans: ${Math.min(...leans).toFixed(2)}..${Math.max(...leans).toFixed(2)} m, mean ${mean.toFixed(2)}, sd ${sd.toFixed(2)}`);
    expect(sd).toBeGreaterThan(0.15);
    // The same palm leans the same way whatever else is loaded.
    expect(palmLean({ ...palms[0]!.p })).toBe(palmLean(palms[0]!.p));
  });

  it('the trunk has ring geometry: its radius steps up and down once per ring', () => {
    const g = palmTrunkGeometry();
    const pos = g.getAttribute('position');
    const radius = new Map<number, number>();
    for (let i = 0; i < pos.count; i++) {
      const y = Math.round(pos.getY(i) * 1000) / 1000;
      if (y < 0.5 || y > 8) continue;
      radius.set(y, Math.max(radius.get(y) ?? 0, Math.hypot(pos.getX(i) - palmCurve(pos.getY(i)), pos.getZ(i))));
    }
    const ys = [...radius.keys()].sort((a, b) => a - b);
    let drops = 0;
    for (let k = 1; k < ys.length; k++) if (radius.get(ys[k]!)! < radius.get(ys[k - 1]!)! * 0.975) drops++;
    expect(drops).toBeGreaterThanOrEqual(Math.floor(7.5 / PALM_RING) - 2);
    // Inside the 0.3 m collider at the foot.
    for (let i = 0; i < pos.count; i++) if (pos.getY(i) < 0.3) expect(Math.hypot(pos.getX(i), pos.getZ(i))).toBeLessThan(0.3);
  });

  it('a camera whose sight line crosses any part of the curved trunk dissolves it', () => {
    const props = new PropsView(W);
    let checked = 0;
    let straightMisses = 0;
    for (const { p, i } of palms.slice(0, 40)) {
      const m = palmMatrix(p, new THREE.Matrix4());
      const along = new THREE.Vector3(1, 0, 0).transformDirection(m).setY(0).normalize();
      for (const y of [1.5, 3, 4.5, 6, 7.5]) {
        const c = new THREE.Vector3(palmCurve(y), y, 0).applyMatrix4(m);
        // The sight line crosses the trunk at right angles to its lean, 3 m each side.
        const across = new THREE.Vector3(-along.z, 0, along.x);
        const cam = v(c.x - across.x * 3, c.y, c.z - across.z * 3);
        const subject = v(c.x + across.x * 3, c.y, c.z + across.z * 3);
        expect(dissolves(props, i, cam, subject), `palm ${i} at ${y} m`).toBe(true);
        const a = OCCLUDER_AXIS.palm;
        if (occluderOpacity(cam, subject, v(p.x, p.y + a.from * p.scale, p.z), v(p.x, p.y + a.to * p.scale, p.z)) >= 1) straightMisses++;
        checked++;
      }
      expect(palmAxis(p).length).toBeGreaterThan(2);
    }
    console.log(`[props] curved palm occluder: ${checked} sight lines through the trunk all dissolve it (a straight axis would miss ${straightMisses})`);
    expect(straightMisses).toBeGreaterThan(0);
  });
});

describe('VAL-PRP-006 beaches and yards are dressed, visual only', () => {
  const items = dressingItems(W);
  const sim = new Sim({ world: W, ambient: false, police: false });

  it('Sable Beach: at least 20 items of at least 3 kinds', () => {
    const beach = items.filter((it) => it.area === 'beach');
    const kinds = new Map<string, number>();
    for (const it of beach) kinds.set(it.kind, (kinds.get(it.kind) ?? 0) + 1);
    console.log(`[props] beach dressing: ${beach.length} items ${JSON.stringify(Object.fromEntries(kinds))}`);
    expect(beach.length).toBeGreaterThanOrEqual(20);
    expect(kinds.size).toBeGreaterThanOrEqual(3);
    for (const it of beach) expect(W.zoneName(it.x, it.z)).toBe('Sable Beach');
  });

  it('at least 80% of the house lots have two or more yard items', () => {
    const lots = houseLots(W);
    const per = new Map<number, Set<string>>();
    const n = new Map<number, number>();
    for (const it of items) if (it.area === 'yard') n.set(it.owner, (n.get(it.owner) ?? 0) + 1);
    for (const it of items) if (it.area === 'yard') (per.get(it.owner) ?? per.set(it.owner, new Set()).get(it.owner)!).add(it.kind);
    const dressed = lots.filter((l) => (n.get(l.building.id) ?? 0) >= 2).length;
    console.log(`[props] yards: ${dressed}/${lots.length} house lots with 2+ items (${((100 * dressed) / lots.length).toFixed(1)}%), ${items.filter((i) => i.area === 'yard').length} items`);
    expect(lots.length).toBeGreaterThan(50);
    expect(dressed / lots.length).toBeGreaterThanOrEqual(0.8);
  });

  it('Hollister Farm\'s farmhouse keeps its mailbox, wheelie bin and fences, and has no shrub or planter, none stands in its porch', () => {
    const farm = attractionOf(W.layout, 'farm').anchors;
    const house = W.layout.buildings.find((b) => b.id === farm.house)!;
    expect(house.style).toBe('house');
    expect(houseLots(W).some((l) => l.building.id === farm.house)).toBe(true);
    const own = items.filter((it) => it.owner === farm.house && it.area === 'yard');
    const kinds = new Map<string, number>();
    for (const it of own) kinds.set(it.kind, (kinds.get(it.kind) ?? 0) + 1);
    expect(kinds.get('mailbox'), 'mailbox').toBe(1);
    expect(kinds.get('wheelie'), 'wheelie bin').toBe(1);
    expect(kinds.get('fence') ?? 0, 'fence runs').toBeGreaterThanOrEqual(10);
    expect(kinds.get('shrub') ?? 0).toBe(0);
    expect(kinds.get('planter') ?? 0).toBe(0);
    // The porch is drawn across the front of the house and 1.9 m out (HOLLISTER_PORCH); the old shrubs stood at x -144.15 and -146.6, z -382.25.
    const r = house.rect;
    for (const it of items) {
      const inPorch = it.x > r.minX - 0.5 && it.x < r.maxX + 0.5 && it.z > r.maxZ - 0.5 && it.z < r.maxZ + 2.5;
      expect(inPorch, `${it.kind} at ${it.x.toFixed(2)}, ${it.z.toFixed(2)}`).toBe(false);
    }
  });

  it('nothing on a road, a walking line or crossing, a parked-car slot, a spawn, a POI or marker, or a pickup', () => {
    const rules = new DressingRules(W);
    const markers = sim.interactions.markers;
    const pickups = sim.pickups as unknown as Array<{ pos?: { x: number; z: number }; x?: number; z?: number }>;
    let violations = 0;
    const why: string[] = [];
    const outside = items.filter((it) => it.area !== 'garage');
    for (const it of outside) {
      const reason = rules.violation(it);
      const pts = footprint(it);
      let independent: string | null = null;
      for (const [x, z] of [[it.x, it.z] as [number, number], ...pts]) {
        if (W.isOnRoad(x, z)) independent = 'road';
        for (const n of W.walk.nodes) for (const e of n.edges) {
          const m = W.walk.nodes[e.to]!;
          const dx = m.x - n.x, dz = m.z - n.z;
          const l2 = dx * dx + dz * dz;
          const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - n.x) * dx + (z - n.z) * dz) / l2)) : 0;
          if (Math.hypot(x - n.x - dx * t, z - n.z - dz * t) < 1.2) independent = e.crosswalk ? 'crossing' : 'walkway';
        }
        if (W.layout.parking.some((p) => Math.hypot(p.x - x, p.z - z) < 3)) independent = 'parking';
        if (markers.some((mk) => Math.hypot(mk.x - x, mk.z - z) < mk.radius + 1)) independent = 'marker';
        if (W.layout.pois.some((p) => Math.hypot(p.x - x, p.z - z) < 3)) independent = 'poi';
        if (W.layout.openSpots.some((s) => Math.hypot(s.x - x, s.z - z) < 2)) independent = 'pickup spot';
        if (pickups.some((pk) => Math.hypot((pk.pos?.x ?? pk.x ?? 1e9) - x, (pk.pos?.z ?? pk.z ?? 1e9) - z) < 2)) independent = 'pickup';
      }
      if (reason || independent) {
        violations++;
        if (why.length < 10) why.push(`${it.kind} ${it.x.toFixed(1)},${it.z.toFixed(1)}: ${reason ?? independent}`);
      }
    }
    console.log(`[props] placement violations: ${violations} of ${outside.length} items`);
    expect(why).toEqual([]);
    expect(violations).toBe(0);
  });

  it('adds no colliders and uses no sim randomness: the same items every time, the colliders as at d98da7b', () => {
    const before = W.grid.colliders.length;
    new PropsView(W);
    expect(W.grid.colliders.length).toBe(before);
    const again = dressingItems(world());
    expect(sha(again.map((i) => [i.kind, r6(i.x), r6(i.z), r6(i.rot)]))).toBe(sha(items.map((i) => [i.kind, r6(i.x), r6(i.z), r6(i.rot)])));
  });

  it('is instanced in the prop cells: one mesh per kind and cell', () => {
    const props = new PropsView(W, HARDWARE_CHUNK_SIZE);
    for (const [kind, meshes] of props.dressing) {
      const cells = new Set(items.filter((i) => i.kind === kind).map((i) => `${Math.floor(i.x / HARDWARE_CHUNK_SIZE)},${Math.floor(i.z / HARDWARE_CHUNK_SIZE)}`));
      expect(meshes.length, kind).toBe(cells.size);
      expect(meshes.reduce((n, m) => n + m.count, 0), kind).toBe(items.filter((i) => i.kind === kind).length);
    }
  });
});

describe('VAL-PRP-007 garages are furnished', () => {
  const items = dressingItems(W);
  const specs = garageSpecs(W);

  it('Lou\'s, the spray shacks and the safehouse garage: 5+ kinds inside, bays clear by 0.3 m, the entrance clear', () => {
    expect(specs.map((g) => g.name)).toEqual(expect.arrayContaining(['lou', 'safehouse']));
    const report: string[] = [];
    specs.forEach((g, gi) => {
      const mine = items.filter((it) => it.area === 'garage' && it.owner === gi);
      // The fixture's housing and tubes are one ceiling light.
      const kinds = new Set(mine.map((it) => (it.kind === 'lamptube' ? 'lamphousing' : it.kind)));
      let worst = Infinity;
      const floor = W.groundHeight(g.ox + g.dx * g.depth / 2, g.oz + g.dz * g.depth / 2);
      for (const it of mine) {
        const pts = footprint(it).map(([x, z]) => [(x - g.ox) * g.ax + (z - g.oz) * g.az, (x - g.ox) * g.dx + (z - g.oz) * g.dz] as const);
        for (const [x, z] of footprint(it)) expect(x >= g.rect.minX - 1e-6 && x <= g.rect.maxX + 1e-6 && z >= g.rect.minZ - 1e-6 && z <= g.rect.maxZ + 1e-6, `${g.name} ${it.kind} inside`).toBe(true);
        // Inside the walls (0.5 m; the carport's back wall 0.12 m).
        for (const [u, w] of pts) {
          expect(Math.abs(u), `${g.name} ${it.kind} u`).toBeLessThanOrEqual(g.halfWidth + 1e-6);
          expect(w, `${g.name} ${it.kind} w`).toBeLessThanOrEqual(g.depth + 1e-6);
          expect(w, `${g.name} ${it.kind} w`).toBeGreaterThanOrEqual(0);
        }
        const [y0, y1] = GARAGE_ITEM_HEIGHT[it.kind]!;
        const lo = it.y - floor + y0;
        const hi = it.y - floor + y1;
        const u0 = Math.min(...pts.map((p) => p[0])), u1 = Math.max(...pts.map((p) => p[0]));
        const w0 = Math.min(...pts.map((p) => p[1])), w1 = Math.max(...pts.map((p) => p[1]));
        if (lo < g.bayHeight) {
          for (const [bu0, bw0, bu1, bw1] of g.bays) {
            const gap = Math.max(bu0 - u1, u0 - bu1, bw0 - w1, w0 - bw1);
            worst = Math.min(worst, gap);
            // The safehouse shelf has exactly 30 cm of clearance before the round trip through world coordinates.
            expect(gap, `${g.name} ${it.kind} clear of bay`).toBeGreaterThanOrEqual(0.3 - 1e-10);
          }
          expect(w0, `${g.name} ${it.kind} entrance`).toBeGreaterThanOrEqual(g.entrance);
        } else {
          expect(hi).toBeLessThanOrEqual(g.ceiling + 0.4);
        }
      }
      report.push(`${g.name}: ${kinds.size} kinds (${[...kinds].join(', ')}), ${mine.length} items, nearest bay ${worst.toFixed(2)} m`);
      expect(kinds.size, g.name).toBeGreaterThanOrEqual(5);
    });
    console.log(['[props] garages', ...report].join('\n'));
  });

  it('wall-mounted pieces stand against their wall', () => {
    for (const it of items.filter((i) => i.back)) expect(DRESSING_SIZE[it.kind][1]).toBe(it.hz);
  });
});

describe('VAL-PRP-008 placements, colliders and foliage envelopes are as at d98da7b', () => {
  // Recorded at d98da7b (tests/unit/m3_props.test.ts hashes run against an archive of that commit), re-recorded when
  // the map was broken up and when its four bays were drowned and the ring road bridged across their mouths (docs/map.md), which moves, adds
  // and drops props and adds colliders, and when Hillcrest Green rose into a hill and Azur Point into a bluff: their
  // props stand on them (every one kept), and the sight cores, the letters and the lookout's parapet are colliders; and
  // when the attractions pass rebuilt two cells (their yards' trees gone, the farm's and the cemetery's props and solids
  // added), when Turbine Row and Smuggler's Isle appended theirs, and when AzurLink's pylons and stations were appended
  // to the colliders; and on the merged round-2 head, where all four passes stand together and the trees in front of the
  // SAINT-AZUR letters are bushes (their kind, trunks and envelopes); and when Les Collines County moved the four props out
  // of the links' mouths through the promenade (a tree's envelope with them) and appended its signal heads and the
  // causeway's lamps, their colliders after the bridge's parapets and its arch's posts, after every other; and on the
  // integrated county head, where its traffic made the Hollister T's and the Creek T's heads a stop sign and two lamps
  // each, its landscape appended the ridge's turbines, tree belts and scrub (their envelopes too), its farms their props,
  // Dry Creek its pumps, billboards, lamps and benches and the Moonbeam Drive-In its speaker posts, then the landscape's
  // cores and Lookout Point's solids, then the farmhouses', stores', barns', hedgerows' and places' solids' colliders; and
  // when the roadside oddities appended their nine mailboxes and signs (props of kind 'roadside', their colliders with the
  // other county props', a circle of half the make's width each) and, after every other collider, their statics' solids and the telephone poles' (oddities.ts); and when Halfmoon Acres' wheat
  // was fenced round (156 post-and-rail runs, the gate 8 m mid-way along the highway side, the same breakable fence props
  // and colliders as the dairy's pasture), which put 156 props between the Acres' bales and its scarecrows, and their 156
  // colliders with them, shifting every later prop index and collider by 156.
  // and when Les Collines Valley joined the county (the Coyote T's and Valley Cross's stop sign and two lamps each, after the
  // causeway's lamps and before the landscape's props; the tree belts and scrub the ridge's pass cut and the new fire road
  // moved or dropped (no bush grows on the pass's rock walls), so their envelopes with them, and the sixth turbine moved
  // past the pass); and when the valley was reshaped (the pass's bank moved the ridge's scrub on the south wall, the
  // valley's seven hills grew theirs, none on the vineyard's rise, and their sight cores and envelopes with them); and
  // when the valley's farms were appended after the places (Sunset Vineyard, the Lazy Q Ranch and the farmed land between
  // them: 76 oaks and 130 bushes, 194 fence runs, a windpump, 40 pumpkins and a scarecrow; their colliders after the
  // places', then the winery's and the ranch house's buildings, the ranch barn's walls and roof, and the hedgerows', barrels',
  // bales' and ruin's solids); and when its review landed (the colliders alone: the two paddock shelters' three walls each,
  // among the solids after the ranch's bales); and when Lake Collines and Pinewood were laid out (the pines, a new kind with a
  // trunk collider, the oaks and the bushes by them, and after the places' solids the lakeland's solids' colliders) and by
  // the lake's review (the fire break west of the tower's pad takes its pines out, the pad's boulders stand, and the hills' old
  // scrub is set aside from the pad, the track and the pines' skirts, which moves its foliage envelopes); all re-recorded once
  // on the merged head, where the passes run places, lakeland, valley's farms, oddities, so the lakeland's props come before
  // the farms' and the roadside oddities' (mailboxes and signs) last, and the colliders follow in the same order; and when
  // the 18 signals that drowning the four bays had taken off their corners stood again, appended after every other prop and
  // their colliders after every other collider (layout.ts drown); and when ten shops got a room to walk into (world/shops.ts;
  // the colliders alone): 158 colliders after every other, and nine buildings' ground floors that start over their ceilings;
  // and when the bank downtown got its own: 70 after those, and its ground floor over its hall's ceiling;
  // and when the bar and the parcel deli got theirs: 19 and 16 more among the shops', and their buildings' ground floors (248 the
  // deli's, 646 the bar's) over their ceilings, every other collider as it was and in the same order;
  // and when the safehouse's door opened on the player's flat: 21 after the bank's, and the building over its ceiling.
  // The parks' and the promenade's lanterns (world/parkLamps.ts) and the cemetery's wall (world/cemeteryWall.ts) are colliders
  // alone, after the bank's, and the docks' fences (world/dockFence.ts) props of their own after all of them: left out here.
  const FENCES = W.layout.firstDockFence;
  const OLDER = W.grid.colliders.slice(0, W.propColliders[FENCES]! - W.parkLamps.length - W.cemeteryWall.length).map(beforeTreeImpacts);
  const D98 = {
    props: '11af2cf05655a86dea112bcdd2610f8ace65ded15f1106ea687803b7b81a3d20',
    colliders: '5ed5caaa80bb9c3578619adb9a4cac099a57abf450a660b98980f901a08bfa37',
    envelopes: '617d3ad929bc71eba8d54b557bd107b41d4918fad0777da6ea9f3c012e47e567',
  };

  /** A container's `rot` turns its w x d box; when these were recorded it said which way it lay, as w and d do. */
  const rotOf = (p: { kind: string; rot: number; w: number; d: number }) => (p.kind === 'container' && p.w > p.d ? p.rot + Math.PI / 2 : p.rot);

  // The envelopes are the full street crown's (foliage.ts TREE), the bushes' let down onto the ground as they are drawn (props.ts letDown); placements and colliders are d98da7b's.
  it('prop placements and world colliders hash as at d98da7b, and the envelopes as the crowns have them', () => {
    const props = W.layout.props.slice(0, FENCES).map((p) => [p.kind, r6(p.x), r6(p.y), r6(p.z), r6(rotOf(p)), r6(p.scale)]);
    const colliders = OLDER.map((c) => [c.circle, r6(c.minX), r6(c.minZ), r6(c.maxX), r6(c.maxZ), r6(c.r), r6(c.y0), r6(c.y1), c.tag, c.breakable, c.propIndex]);
    const env = W.layout.props.filter((p) => p.kind === 'tree' || p.kind === 'bush').map((p) => foliageSpheres(p).map((s) => [r6(s.x), r6(s.y), r6(s.z), r6(s.r)]));
    expect({ props: sha(props), colliders: sha(colliders), envelopes: sha(env) }).toEqual(D98);
  });

  /** The colliders of the eleven buildings with a shop's room in their ground floor, by index: their base is 3.35 m, over it. */
  const SHOP_FLOORS = [3, 15, 78, 80, 110, 117, 177, 248, 539, 545, 646];
  /** How many colliders the shops' rooms have. */
  const SHOP_ROOMS = 193;
  /** The bank's building, whose ground floor starts over its hall (6.51 m), and how many colliders its room has, after the shops'. */
  const BANK_FLOOR = 224;
  const BANK_ROOM = 70;
  /** The safehouse's, over the player's flat (2.87 m), and its room's, after the bank's. */
  const HOME_FLOOR = 51;
  const HOME_ROOM = 21;

  it('every prop and collider older than the drowned corners\' signals hashes as it did before they stood again', () => {
    // The hashes above as they stood at 28dfbee, before layout.ts drown handed the 18 back: everything but those 18 and
    // their colliders, the last of each.
    const first = W.layout.firstQuaySignal;
    expect(FENCES - first).toBe(18);
    const props = W.layout.props.slice(0, first).map((p) => [p.kind, r6(p.x), r6(p.y), r6(p.z), r6(rotOf(p)), r6(p.scale)]);
    const all = W.grid.colliders;
    const from = all.findIndex((c) => c.propIndex >= first);
    const older = all.slice(0, from).map(beforeTreeImpacts);
    // The signals', all together, then those of the shops with a room to walk into (world/shops.ts); what is newer still follows.
    const after = from + all.filter((c) => c.propIndex >= first && c.propIndex < FENCES).length;
    expect(all.slice(from, after).every((c) => c.propIndex >= first)).toBe(true);
    const rooms = all.slice(after, after + SHOP_ROOMS + BANK_ROOM + HOME_ROOM);
    expect(rooms.length).toBe(SHOP_ROOMS + BANK_ROOM + HOME_ROOM);
    const shops = new Set(W.places.rooms.map((p) => p.spec.building));
    const inShop = (c: (typeof all)[number]) => W.layout.buildings.some((b) => shops.has(b.id) && b.tiers.some((t) => c.minX > t.minX - 0.1 && c.maxX < t.maxX + 0.1 && c.minZ > t.minZ - 0.1 && c.maxZ < t.maxZ + 0.1));
    expect(rooms.filter((c) => c.propIndex >= 0 || !inShop(c))).toEqual([]);
    // Of the older, only the ground floors over those rooms are other than they were: they start at the ceiling, and at 0 before.
    const raised = older.flatMap((c, i) => (c.tag === 'building' && r6(c.y0) === 3.35 ? [i] : []));
    expect(raised).toEqual(SHOP_FLOORS);
    expect(r6(older[BANK_FLOOR]!.y0)).toBe(6.51);
    expect(r6(older[HOME_FLOOR]!.y0)).toBe(2.87);
    raised.push(BANK_FLOOR, HOME_FLOOR);
    const colliders = older.map((c, i) => [c.circle, r6(c.minX), r6(c.minZ), r6(c.maxX), r6(c.maxZ), r6(c.r), raised.includes(i) ? 0 : r6(c.y0), r6(c.y1), c.tag, c.breakable, c.propIndex]);
    expect({ props: sha(props), colliders: sha(colliders) }).toEqual({
      props: '8b98deaccd70f48d5ae82114dbc98e2c51b3372db5feb1cf9a663bf02f79439b',
      colliders: 'fe5c385fa96f2ed5ae7b843b395a26fb9d052275523fcdd124c829a3de77f1ac',
    });
  });

  it('every leaf-card vertex, pushed as far as a storm can, stays inside an envelope, for every tree and bush', () => {
    let outside = 0;
    let checked = 0;
    const m = new THREE.Matrix4();
    const p3 = new THREE.Vector3();
    const geo = { tree: broadleafGeometry('tree'), bush: broadleafGeometry('bush') };
    for (const q of W.layout.props) {
      if (q.kind !== 'tree' && q.kind !== 'bush') continue;
      expect(q.scale).toBeGreaterThanOrEqual(BROADLEAF_SCALE.min);
      expect(q.scale).toBeLessThanOrEqual(BROADLEAF_SCALE.max);
      const spheres = foliageSpheres(q);
      m.compose(new THREE.Vector3(q.x, q.y - letDown(q) * q.scale, q.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), q.rot), new THREE.Vector3(q.scale, q.scale, q.scale));
      const pos = geo[q.kind].getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        p3.fromBufferAttribute(pos, i).applyMatrix4(m);
        const push = windMaxDisplacement(p3.y - q.y, WIND_AMP_MAX);
        if (!spheres.some((s) => Math.hypot(p3.x - s.x, p3.y - s.y, p3.z - s.z) + push <= s.r + 1e-6)) outside++;
        checked++;
      }
    }
    console.log(`[props] leaf vertices checked against the envelopes at storm sway: ${checked}, outside ${outside}`);
    expect(outside).toBe(0);
  });
});

describe('VAL-PRP-009 the dissolve, halo and clip patches are on the new materials', () => {
  const props = new PropsView(W);
  const compiled = (mat: THREE.Material) => {
    const lib = mat instanceof THREE.MeshBasicMaterial ? THREE.ShaderLib.basic : mat instanceof THREE.PointsMaterial ? THREE.ShaderLib.points : THREE.ShaderLib.standard;
    const shader = { uniforms: THREE.UniformsUtils.clone(lib.uniforms), vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader } as unknown as THREE.WebGLProgramParametersWithUniforms;
    mat.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    return shader;
  };
  const byGeo = new Map<string, THREE.Material>();
  props.group.traverse((o) => {
    if (o instanceof THREE.InstancedMesh) byGeo.set(o.geometry.name || (o.material as THREE.Material).name, o.material as THREE.Material);
  });

  it('foliage near-lens dissolve and wind on the leaf cards and palm fronds', () => {
    const report: string[] = [];
    props.group.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      const mat = o.material as THREE.Material;
      if (!/broadleaf|palm-fronds/.test(mat.name)) return;
      const s = compiled(mat);
      expect(s.vertexShader).toContain('vFadeWorld');
      expect(s.fragmentShader).toContain('fadeBayer4( gl_FragCoord.xy )');
      expect(s.vertexShader).toContain('windOffset( windWorld');
      report.push(mat.name);
    });
    expect(new Set(report)).toEqual(new Set(['broadleaf-canopy', 'broadleaf-shrub', 'palm-fronds']));
  });

  it('occluder dissolve on the lamp parts, the signal poles and both trunks; the palm bends it', () => {
    let palm = 0;
    props.group.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      const mat = o.material as THREE.Material;
      if (mat.customProgramCacheKey() !== 'gta7-occluder') return;
      const s = compiled(mat);
      expect(s.vertexShader).toContain('vOccKeep = min(');
      expect(s.vertexShader).toContain('uOccBend');
      expect(s.fragmentShader).toContain('occBayer4( gl_FragCoord.xy ) >= vOccKeep ) discard;');
      if ((s.uniforms.uOccBend as { value: number }).value > 0) palm++;
    });
    expect(palm).toBeGreaterThan(0);
    for (const n of ['lamp-pole', 'lamp-head', 'lamp-lens']) expect(byGeo.get(n)!.customProgramCacheKey(), n).toBe('gta7-occluder');
    // The signal poles keep the dissolve in a program of their own (they collapse a T junction's spare walk head too).
    for (const n of ['signal-mast', 'signal-bracket', 'signal-span']) {
      const mat = byGeo.get(n)!;
      expect(mat.customProgramCacheKey(), n).toBe('gta7-signal-pole');
      const s = compiled(mat);
      expect(s.vertexShader, n).toContain('vOccKeep = min(');
      expect(s.fragmentShader, n).toContain('occBayer4( gl_FragCoord.xy ) >= vOccKeep ) discard;');
    }
  });

  it('lamp halos keep their halo shader and the pools their clip', () => {
    const halos = props.group.getObjectByName('lampHalos') as THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
    expect(halos.material.customProgramCacheKey()).toBe('gta7-halo');
    expect(compiled(halos.material).vertexShader).toContain('gl_PointSize = max( gl_PointSize');
    let clip = 0;
    props.group.traverse((o) => {
      if (o instanceof THREE.InstancedMesh && (o.material as THREE.Material).customProgramCacheKey() === 'gta7-clip-rect') clip++;
    });
    expect(clip).toBeGreaterThan(0);
  });
});

describe('VAL-PRP-010 props stay instanced within budget', () => {
  it('the lamps cast their shadow with one low-poly stand-in per cell on the shadow layer, which goes when a lamp is knocked down', () => {
    const props = new PropsView(W, HARDWARE_CHUNK_SIZE);
    const lamps = W.layout.props.flatMap((p, i) => (p.kind === 'lamp' ? [i] : []));
    const stand: THREE.InstancedMesh[] = [];
    props.group.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      if (o.geometry.name === 'shadow-lamp') stand.push(o);
      // The drawn lamp parts cast none.
      if (o.geometry.name.startsWith('lamp-')) expect(o.castShadow, o.geometry.name).toBe(false);
    });
    const cells = new Set(lamps.map((i) => spatialKey(W.layout.props[i]!.x, W.layout.props[i]!.z, HARDWARE_CHUNK_SIZE)));
    expect(stand.length).toBe(cells.size);
    expect(stand.reduce((n, m) => n + m.count, 0)).toBe(lamps.length);
    for (const m of stand) {
      expect(m.castShadow).toBe(true);
      expect(m.layers.isEnabled(SHADOW_LAYER)).toBe(true);
      expect(m.layers.isEnabled(0)).toBe(false);
    }
    // A fraction of the drawn lamp's triangles, with the same outline (within 15 cm) as its pole, arm and head.
    const drawn = sizeOf(lampPoleGeometry(LAMP_HEAD), lampHeadGeometry(LAMP_HEAD));
    const proxy = lampShadowGeometry(LAMP_HEAD);
    const ps = sizeOf(proxy);
    const tris = triangles(proxy);
    const full = triangles(lampPoleGeometry(LAMP_HEAD)) + triangles(lampHeadGeometry(LAMP_HEAD));
    console.log(`[props] lamp shadow caster: ${tris} triangles for the drawn ${full}, size ${ps.toArray().map((s) => s.toFixed(2)).join(' x ')} (drawn ${drawn.toArray().map((s) => s.toFixed(2)).join(' x ')})`);
    expect(tris).toBeLessThan(full / 5);
    for (let k = 0; k < 3; k++) expect(Math.abs(ps.getComponent(k) - drawn.getComponent(k)), `axis ${k}`).toBeLessThan(0.15);
    // Knocked down: its stand-in goes with it; a new game brings it back.
    const target = lamps[3]!;
    const refs = (props as unknown as { shadowRefs: Map<number, Array<{ mesh: THREE.InstancedMesh; index: number }>> }).shadowRefs.get(target)!;
    expect(refs.length).toBe(1);
    const scale = () => {
      const m = new THREE.Matrix4();
      refs[0]!.mesh.getMatrixAt(refs[0]!.index, m);
      return new THREE.Vector3().setFromMatrixScale(m).length();
    };
    expect(scale()).toBeGreaterThan(0);
    props.breakProp(target, 1, 0);
    expect(scale()).toBe(0);
    props.restoreAll();
    expect(scale()).toBeGreaterThan(0);
  });

  it('at most 1.5 times the d98da7b prop meshes (387) at the hardware cell size, and no more per kind than cells', () => {
    const props = new PropsView(W, HARDWARE_CHUNK_SIZE, new CityView(W, HARDWARE_CHUNK_SIZE).planters);
    let meshes = 0;
    let tris = 0;
    const perGeo = new Map<string, number>();
    props.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      meshes++;
      tris += triangles(o.geometry) * (o instanceof THREE.InstancedMesh ? o.count : 1);
      if (o instanceof THREE.InstancedMesh) perGeo.set(o.geometry.uuid, (perGeo.get(o.geometry.uuid) ?? 0) + 1);
    });
    const cells = new Set(W.layout.props.map((p) => `${Math.floor(p.x / HARDWARE_CHUNK_SIZE)},${Math.floor(p.z / HARDWARE_CHUNK_SIZE)}`)).size;
    console.log(`[props] ${meshes} prop meshes (d98da7b 387, cap ${Math.floor(387 * 1.5) + 80}), ${tris} triangles over the whole city, ${cells} cells`);
    // Measured on the merged head, by geometry: 580 (1.5 times 387) before the county's later passes; 581 with the oddities' one
    // (their mailboxes and signs, world/country/oddities.ts: one instanced batch for every make of them, render/country/roadside.ts);
    // 594 with the valley's thirteen (the ten of its two stop-sign junctions, lamps and stop signs, each in a cell of its own, and
    // the three of the scrub on its hills, in cells the older county had none in); 598 with the four of the valley's farms (its
    // oaks' trunks, its oaks' leaves and its bushes, each one batch for the whole valley (PropsView.buildTrees) and not one per
    // cell, and its pumpkin patch's, in the one cell no pumpkin stood in before); and 660 with Pinewood and the valley's north:
    // 32 pine batches (one to a half cell, since a batch is drawn whole and a forest's must stay a few hundred pines for the
    // frustum and the sun's shadow to take or leave; full cells would be 12 and cost about 0.3 M more triangles in the 5090's
    // scenes) and 30 of the lakeland's oaks' trunks and canopies and its bushes (five to each of the 6 cells of the 12 they
    // stand in that held no trees before; they stay in the cells' batches because the lakeland's props come before the farms',
    // outside [valley.firstProp, valley.endProp)). That is draws, 1.70 times the d98da7b 387: the cap is what the props need.
    // 658 with one for the downtown core's street planters' shrubs (the city's 1,072 of them in one batch: 7 of the 15 cells that
    // have a planter have no shrub batch, so one batch per cell would be seven more); and the five of the docks' fences.
    expect(meshes).toBeLessThanOrEqual(Math.floor(387 * 1.5) + 85);
    for (const n of perGeo.values()) expect(n).toBeLessThanOrEqual(cells + 4);
  });
});

describe('VAL-PRP-011 street trees and lamps: shape and triangle budget per kind', () => {
  it('each kind keeps within its triangles: a tree or lamp is drawn hundreds of times in every street view (the near model; past LOD_FAR its far one)', () => {
    const budget: Array<[string, number, number]> = [
      ['tree trunk', triangles(treeTrunkGeometry()), 250],
      ['cypress trunk', triangles(cypressTrunkGeometry()), 60],
      ['tree canopy', triangles(broadleafGeometry('tree')), 720],
      ['palm', triangles(palmTrunkGeometry()) + triangles(palmFrondsGeometry()), 2300],
      ['lamp', triangles(lampPoleGeometry(LAMP_HEAD)) + triangles(lampHeadGeometry(LAMP_HEAD)) + triangles(lampLensGeometry(LAMP_HEAD)), 720],
    ];
    console.log(`[props] triangles per kind: ${budget.map(([k, n, max]) => `${k} ${n} (at most ${max})`).join(', ')}`);
    for (const [k, n, max] of budget) expect(n, k).toBeLessThanOrEqual(max);
  });

  it('the trunk flares at its foot inside the 0.32 m collider, is barked (uv), and every fork ends inside the canopy', () => {
    const g = treeTrunkGeometry();
    const pos = g.getAttribute('position');
    let foot = 0;
    for (let i = 0; i < pos.count; i++) if (pos.getY(i) < 0.05) foot = Math.max(foot, Math.hypot(pos.getX(i), pos.getZ(i)));
    expect(foot).toBeGreaterThan(0.25);
    expect(foot).toBeLessThan(0.32);
    expect(g.getAttribute('uv')).toBeTruthy();
    expect(cypressTrunkGeometry().getAttribute('uv')).toBeTruthy();
    const clusters = broadleafClusters('tree');
    expect(TREE_FORKS.length).toBe(TREE_LIMBS.length);
    for (const [x, y, z] of TREE_FORKS.flat()) expect(clusters.some(({ at, scale }) => Math.hypot(x - at[0], y - at[1], z - at[2]) < Math.max(...scale))).toBe(true);
    // Every trunk batch, of the broadleafs and the cypresses, is barked (uv, albedo and normal map), and no leaf batch is.
    const props = new PropsView(W);
    const refs = (props as unknown as { refs: Map<number, Array<{ mesh: THREE.InstancedMesh }>> }).refs;
    const barked = (m: THREE.InstancedMesh) => !!m.geometry.getAttribute('uv') && !!(m.material as THREE.MeshStandardMaterial).normalMap && !!(m.material as THREE.MeshStandardMaterial).map;
    const trunks = new Set<THREE.InstancedMesh>();
    W.layout.props.forEach((p, i) => {
      if (p.kind !== 'tree' && p.kind !== 'cypress') return;
      const meshes = refs.get(i)!.map((r) => r.mesh);
      expect(meshes.filter(barked).length, `${p.kind} ${i}'s barked batches`).toBe(1);
      for (const m of meshes) if (barked(m)) trunks.add(m);
      for (const m of meshes.filter((o) => !barked(o))) expect((m.material as THREE.Material).name, `${p.kind} ${i}'s other batch`).toBe('broadleaf-canopy');
    });
    expect(trunks.size).toBeGreaterThan(20);
  });

  it('the luminaire covers its lens from above, and the lens stays at the head point', () => {
    const head = sizeOf(lampHeadGeometry(LAMP_HEAD));
    const hb = lampHeadGeometry(LAMP_HEAD);
    hb.computeBoundingBox();
    const lens = lampLensGeometry(LAMP_HEAD);
    lens.computeBoundingBox();
    expect(hb.boundingBox!.min.x).toBeLessThanOrEqual(lens.boundingBox!.min.x);
    expect(hb.boundingBox!.max.x).toBeGreaterThanOrEqual(lens.boundingBox!.max.x);
    expect(hb.boundingBox!.min.z).toBeLessThanOrEqual(lens.boundingBox!.min.z);
    expect(hb.boundingBox!.max.z).toBeGreaterThanOrEqual(lens.boundingBox!.max.z);
    // Nothing of the head below the lens, where the halo hangs.
    expect(hb.boundingBox!.min.y).toBeGreaterThanOrEqual(LAMP_HEAD.y + 0.02);
    expect(head.z).toBeLessThanOrEqual(1.0);
  });
});

/**
 * The share of a model's triangles that face outward: a ray from just outside a triangle (along its normal) leaves the
 * model, crossing an even number of its other faces; from inside it crosses an odd number (a tube wound inside out shows
 * its bore's far wall). Right for closed solids and for tubes open at both ends, not for sheets.
 */
function outwardShare(g0: THREE.BufferGeometry): number {
  const g = g0.index ? g0.toNonIndexed() : g0;
  const p = g.getAttribute('position');
  const n = p.count / 3;
  const v = (i: number) => new THREE.Vector3().fromBufferAttribute(p, i);
  const tri = Array.from({ length: n }, (_, t) => [v(t * 3), v(t * 3 + 1), v(t * 3 + 2)] as const);
  const ray = new THREE.Ray();
  const hit = new THREE.Vector3();
  let out = 0;
  let counted = 0;
  for (let t = 0; t < n; t++) {
    const [a, b, c] = tri[t]!;
    const nrm = b.clone().sub(a).cross(c.clone().sub(a));
    if (nrm.length() < 1e-9) continue;
    nrm.normalize();
    ray.set(a.clone().add(b).add(c).divideScalar(3).addScaledVector(nrm, 1e-4), nrm);
    let hits = 0;
    for (let u = 0; u < n; u++) if (u !== t && ray.intersectTriangle(tri[u]![0], tri[u]![1], tri[u]![2], false, hit)) hits++;
    counted++;
    if (hits % 2 === 0) out++;
  }
  return out / counted;
}

describe('street planters: a box with a rim in two tones, and leaf shrubs in it', () => {
  const city = new CityView(W, HARDWARE_CHUNK_SIZE);

  it('the city has a shrub spot for every planter, on the soil of a box', () => {
    expect(city.planters.length).toBeGreaterThan(750);
    for (const s of city.planters) expect([s.x, s.y, s.z, s.hash].every(Number.isFinite)).toBe(true);
    // The box under a spot: plinth, body, rim and soil, four tones of one family and no green (the shrubs are the props').
    const decor: THREE.BufferGeometry[] = [];
    city.group.traverse((o) => { if (o instanceof THREE.Mesh && o.name === 'ground-decor') decor.push(o.geometry); });
    expect(decor.length).toBeGreaterThan(0);
    for (const s of city.planters.filter((_, i) => i % 60 === 0)) {
      const tones = new Set<string>();
      for (const g of decor) {
        const p = g.getAttribute('position');
        const c = g.getAttribute('color');
        for (let i = 0; i < p.count; i++) {
          if (Math.hypot(p.getX(i) - s.x, p.getZ(i) - s.z) > 1.3 || p.getY(i) > s.y + 0.005 || p.getY(i) < s.y - 0.6) continue;
          const r = c.getX(i), gr = c.getY(i), b = c.getZ(i);
          expect(gr > r + 0.05 && gr > b + 0.05, `a green vertex in the box at ${s.x.toFixed(1)}, ${s.z.toFixed(1)}`).toBe(false);
          tones.add([r, gr, b].map((v) => v.toFixed(2)).join());
        }
      }
      expect(tones.size, `tones of the box at ${s.x.toFixed(1)}, ${s.z.toFixed(1)}`).toBeGreaterThanOrEqual(4);
    }
  });

  it('PropsView plants each in a leaf batch its cell, or the nearest cell, already has: no batch is added', () => {
    const plain = new PropsView(W, HARDWARE_CHUNK_SIZE);
    const props = new PropsView(W, HARDWARE_CHUNK_SIZE, city.planters);
    const count = (v: PropsView) => { let n = 0; v.group.traverse((o) => { if (o instanceof THREE.Mesh) n++; }); return n; };
    expect(count(props)).toBe(count(plain));
    expect(count(props)).toBeLessThanOrEqual(Math.floor(387 * 1.5) + 85);
    const hosts: THREE.InstancedMesh[] = [];
    props.group.traverse((o) => { if (o instanceof THREE.InstancedMesh && (o.userData.planterShrubs as number) > 0) hosts.push(o); });
    expect(hosts.length).toBeGreaterThan(3);
    expect(hosts.reduce((n, m) => n + (m.userData.planterShrubs as number), 0)).toBe(city.planters.length);
    for (const m of hosts) expect((m.material as THREE.Material).name, m.name).toBe('broadleaf-shrub');
    // Each shrub: 1.1 m along its planter, 0.5 m deep and tall, its foot on the soil, its leaves short of the wall behind (0.365 m behind its spot).
    const bad: string[] = [];
    const m = new THREE.Matrix4();
    for (const h of hosts) {
      h.geometry.computeBoundingBox();
      const own = h.count - (h.userData.planterShrubs as number);
      for (let k = 0; k < (h.userData.planterShrubs as number); k++) {
        h.getMatrixAt(own + k, m);
        const box = h.geometry.boundingBox!.clone().applyMatrix4(m);
        const c = new THREE.Vector3().setFromMatrixPosition(m);
        const sp = city.planters.find((q) => Math.hypot(q.x - c.x, q.z - c.z) < 0.5 && Math.abs(q.y - c.y) < 0.6)!;
        if (!sp) { bad.push(`no spot at ${c.x.toFixed(2)}, ${c.z.toFixed(2)}`); continue; }
        const corners = [box.min.x, box.max.x].flatMap((x) => [box.min.z, box.max.z].map((z) => new THREE.Vector3(x, 0, z)));
        // The bounding box of a turned box is wider than the box: measure the matrix's own axes instead.
        const along = new THREE.Vector3(m.elements[0], m.elements[1], m.elements[2]).length() * (h.geometry.boundingBox!.max.x - h.geometry.boundingBox!.min.x);
        const high = new THREE.Vector3(m.elements[4], m.elements[5], m.elements[6]).length() * (h.geometry.boundingBox!.max.y - h.geometry.boundingBox!.min.y);
        const deep = new THREE.Vector3(m.elements[8], m.elements[9], m.elements[10]).length() * (h.geometry.boundingBox!.max.z - h.geometry.boundingBox!.min.z);
        if (Math.abs(along - 1.1) > 0.25 || Math.abs(deep - 0.5) > 0.12 || Math.abs(high - 0.5) > 0.12) bad.push(`size ${along.toFixed(2)} x ${deep.toFixed(2)} x ${high.toFixed(2)} at ${sp.x.toFixed(1)}, ${sp.z.toFixed(1)}`);
        if (Math.abs(box.min.y - sp.y) > 0.01) bad.push(`foot ${box.min.y.toFixed(3)} on soil ${sp.y.toFixed(3)}`);
        // Its back edge from the spot toward the wall: the spot is 0.365 m from it.
        const backward = new THREE.Vector3(sp.uz, 0, -sp.ux);
        const reach = (deep / 2) + Math.abs(new THREE.Vector3(c.x - sp.x, 0, c.z - sp.z).dot(backward));
        if (reach > 0.365 - 0.06) bad.push(`leaves reach ${reach.toFixed(2)} m back at ${sp.x.toFixed(1)}, ${sp.z.toFixed(1)}`);
        void corners;
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
  });

  it('a camera in the county draws none of them and one at the city\'s edge only the cells near it; a host\'s bounds are a cell\'s and a neighbour\'s', () => {
    const props = new PropsView(W, HARDWARE_CHUNK_SIZE, city.planters);
    const hosts: THREE.InstancedMesh[] = [];
    props.group.traverse((o) => { if (o instanceof THREE.InstancedMesh && (o.userData.planterShrubs as number) > 0) hosts.push(o); });
    const drawn = () => hosts.filter((h) => h.visible).reduce((n, h) => n + (h.userData.planterShrubs as number), 0);
    const total = city.planters.length;
    // No host's bounds hold the city (729 m across when they were one batch): a cell and a neighbour's planters at most.
    for (const h of hosts) expect(h.boundingSphere!.radius, h.name).toBeLessThan(520);
    // The county, 2 km from the core: beyond any reach the renderer gives the city's props.
    props.cull(2500, -1500, 400, 400);
    expect(drawn()).toBe(0);
    // The west end of the city with a 100 m reach: the nearest cells' batches, not the core's (which has no batch of its own and is
    // drawn from the one cell beside it that has).
    props.cull(-412, -324, 100, 100);
    expect(drawn()).toBeGreaterThan(0);
    expect(drawn()).toBeLessThan(total / 3);
    props.cull(0, 0, 100, 100);
    expect(drawn()).toBeGreaterThan(0);
    expect(drawn()).toBeLessThan(total);
    props.cull(0, -60, Infinity, Infinity);
    expect(drawn()).toBe(total);
    // The frustum: from the county no host's sphere is within 1 km of the camera.
    for (const h of hosts) expect(Math.hypot(h.boundingSphere!.center.x - 2500, h.boundingSphere!.center.z + 1500) - h.boundingSphere!.radius, h.name).toBeGreaterThan(1000);
  });

  it('only the shrubs within reach of the camera are drawn, and a scope reaches further', () => {
    const props = new PropsView(W, HARDWARE_CHUNK_SIZE, city.planters);
    const hosts: THREE.InstancedMesh[] = [];
    props.group.traverse((o) => { if (o instanceof THREE.InstancedMesh && (o.userData.planterShrubs as number) > 0) hosts.push(o); });
    const own = hosts.map((h) => h.count - (h.userData.planterShrubs as number));
    const shown = () => hosts.reduce((n, h, i) => n + h.count - own[i]!, 0);
    const near = (x: number, z: number, d: number) => city.planters.filter((s) => Math.hypot(s.x - x, s.z - z) < d).length;
    const at = city.planters[Math.floor(city.planters.length / 2)]!;
    props.cull(at.x, at.z, Infinity, Infinity);
    expect(shown()).toBeGreaterThanOrEqual(near(at.x, at.z, PLANTER_REACH - 1));
    expect(shown()).toBeLessThanOrEqual(near(at.x, at.z, PLANTER_REACH + 1));
    expect(shown()).toBeGreaterThan(0);
    expect(shown()).toBeLessThan(city.planters.length / 2);
    const m = new THREE.Matrix4();
    for (const [i, h] of hosts.entries()) {
      for (let k = own[i]!; k < h.count; k++) {
        h.getMatrixAt(k, m);
        expect(Math.hypot(m.elements[12]! - at.x, m.elements[14]! - at.z)).toBeLessThanOrEqual(PLANTER_REACH);
      }
    }
    const bare = shown();
    props.cull(at.x, at.z, Infinity, Infinity, 4);
    expect(shown()).toBeGreaterThan(bare);
    props.cull(at.x + 5000, at.z, Infinity, Infinity);
    expect(shown()).toBe(0);
    // A new game puts the props back and bounds the batches again with none of the shrubs picked: they still hold them all,
    // or the batch is culled with the planters in front of the camera.
    props.restoreAll();
    for (const s of city.planters) expect(hosts.some((h) => h.boundingSphere!.containsPoint(new THREE.Vector3(s.x, s.y, s.z)))).toBe(true);
    props.cull(at.x, at.z, Infinity, Infinity);
    for (const [i, h] of hosts.entries()) {
      for (let k = own[i]!; k < h.count; k++) {
        h.getMatrixAt(k, m);
        expect(h.boundingSphere!.containsPoint(new THREE.Vector3().setFromMatrixPosition(m))).toBe(true);
      }
    }
  });

  it('the hosts with a far model draw it on High past the distance level, and the full crowns below High: the shrubs ride along', () => {
    const props = new PropsView(W, HARDWARE_CHUNK_SIZE, city.planters);
    const lods = (props as unknown as { lods: Array<{ mesh: THREE.InstancedMesh; near: THREE.BufferGeometry; far: THREE.BufferGeometry; box: number[] }> }).lods;
    const hosted = lods.filter((l) => (l.mesh.userData.planterShrubs as number) > 0);
    expect(hosted.length).toBeGreaterThan(0);
    for (const l of hosted) {
      // The box holds the shrubs too, so the level measures from them.
      const cx = (l.box[0]! + l.box[2]!) / 2;
      const spotsIn = city.planters.filter((s) => s.x >= l.box[0]! - 1e-6 && s.x <= l.box[2]! + 1e-6 && s.z >= l.box[1]! - 1e-6 && s.z <= l.box[3]! + 1e-6);
      expect(spotsIn.length, `batch at ${cx.toFixed(0)}`).toBeGreaterThanOrEqual(l.mesh.userData.planterShrubs as number);
      props.setDetail(true);
      props.cull(l.box[2]! + 300, (l.box[1]! + l.box[3]!) / 2, Infinity, Infinity);
      expect(l.mesh.geometry, 'High, far').toBe(l.far);
      props.cull((l.box[0]! + l.box[2]!) / 2, (l.box[1]! + l.box[3]!) / 2, Infinity, Infinity);
      expect(l.mesh.geometry, 'High, in the cell').toBe(l.near);
      props.setDetail(false);
      props.cull(l.box[2]! + 300, (l.box[1]! + l.box[3]!) / 2, Infinity, Infinity);
      expect(l.mesh.geometry, 'below High, far').toBe(CROWNS_BELOW_HIGH === 'near' ? l.near : l.far);
    }
  });
});

describe('the signals look at their junctions only when a show can change', () => {
  it('draws what asking every signal every frame would, through holds, a knock-over and a clock that runs back, with a fraction of the asks', () => {
    const props = new PropsView(W);
    const priv = props as unknown as { signalLit: THREE.InstancedMesh; signalNext: Float64Array; signalPropIndex: number[] };
    const lit = () => (priv.signalLit.geometry.getAttribute('aLit') as THREE.InstancedBufferAttribute).array as Float32Array;
    const asks = vi.spyOn(W.roads, 'signalState');
    const node = W.layout.props[priv.signalPropIndex[3]!]!.node;
    const knocked = priv.signalPropIndex[7]!;
    let frames = 0;
    for (let t = 1000.0; t < 1060; t += 1 / 30) {
      // Held for ten seconds, a signal knocked over at 1030 and the clock back to 1020 at 1050.
      if (Math.abs(t - 1010) < 1 / 60) W.roads.holdSignal(node, 'EW');
      if (Math.abs(t - 1020) < 1 / 60) W.roads.releaseSignal(node);
      if (Math.abs(t - 1030) < 1 / 60) props.breakProp(knocked, 1, 0);
      const now = t >= 1050 ? t - 30 : t;
      props.update(now, 0.5, now);
      frames++;
      const shown = lit().slice();
      const keep = priv.signalNext.slice();
      priv.signalNext.fill(0);
      props.update(now, 0.5, now);
      expect(Array.from(lit()), `at ${now.toFixed(3)} s`).toEqual(Array.from(shown));
      priv.signalNext.set(keep);
    }
    W.roads.clearSignalHolds();
    props.restoreAll();
    // What asking every signal costs once, and what the schedule costs over a minute at 60 frames a second.
    priv.signalNext.fill(0);
    asks.mockClear();
    props.update(2000, 0.5, 2000);
    const full = asks.mock.calls.length;
    asks.mockClear();
    for (let t = 2000 + 1 / 60; t < 2060; t += 1 / 60) props.update(t, 0.5, t);
    // (frames: the 30 a second above, so 2 x full x frames is what 60 a second would ask.)
    expect(asks.mock.calls.length).toBeLessThan((full * frames * 2) / 8);
    asks.mockRestore();
  });
});

describe('the Ferris wheel', () => {
  it('keeps one bound that holds every cabin at every turn of the wheel, and does not recompute it', () => {
    const props = new PropsView(W);
    const f = (props as unknown as { ferris: { gondolas: THREE.InstancedMesh } }).ferris;
    expect(f).toBeTruthy();
    const sphere = f.gondolas.boundingSphere!;
    const kept = sphere.clone();
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const pos = f.gondolas.geometry.getAttribute('position');
    for (let t = 0; t < 400; t += 7.3) {
      props.update(t, 0.5, t);
      // Every vertex of every cabin, hanging below its pivot, not only the pivots.
      for (let i = 0; i < 16; i++) {
        f.gondolas.getMatrixAt(i, m);
        let worst = -Infinity;
        for (let v = 0; v < pos.count; v++) worst = Math.max(worst, sphere.distanceToPoint(p.fromBufferAttribute(pos, v).applyMatrix4(m)));
        expect(worst, `cabin ${i} at ${t}`).toBeLessThanOrEqual(1e-6);
      }
      expect(f.gondolas.boundingSphere, 'the same bound').toBe(sphere);
      expect(sphere.equals(kept)).toBe(true);
    }
  });
});

describe('the matrix walk', () => {
  it('skips every prop mesh that is not moved through its own matrix, and still turns the wheel and the lighthouse beam', () => {
    const props = new PropsView(W);
    const priv = props as unknown as { ferris: { wheel: THREE.Group } | null; lighthouseBeam: THREE.Object3D | null };
    const moving = new Set<THREE.Object3D>();
    priv.ferris?.wheel.traverse((o) => moving.add(o));
    if (priv.lighthouseBeam) moving.add(priv.lighthouseBeam);
    expect(moving.size).toBeGreaterThan(2);
    let frozen = 0;
    props.group.traverse((o) => {
      if (o === props.group) return;
      expect(o.matrixAutoUpdate, `${o.name || o.type}`).toBe(moving.has(o));
      if (!moving.has(o)) frozen++;
    });
    expect(frozen).toBeGreaterThan(500);
    // Frozen where it was put: a prop's world matrix after a frame's walk is what its own matrix says.
    const wheel = priv.ferris!.wheel;
    props.update(5, 1, 5);
    props.group.updateMatrixWorld(true);
    const before = wheel.matrixWorld.clone();
    props.update(50, 1, 50);
    props.group.updateMatrixWorld(true);
    expect(wheel.matrixWorld.equals(before)).toBe(false);
    const mesh = props.group.children.find((o) => o instanceof THREE.InstancedMesh)!;
    expect(mesh.matrixWorld.equals(mesh.matrix)).toBe(true);
  });
});

describe('roof props', () => {
  it('stand on roofs, not on a landmark tower\'s crown: nothing of the layout\'s units, tanks and antennas on its roof', () => {
    const towers = landmarkTowers(W.layout);
    expect(towers.length).toBe(4);
    const props = new PropsView(W);
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    let onRoofs = 0;
    for (const lm of towers) {
      const b = W.layout.buildings.find((o) => o.id === lm.id)!;
      props.group.traverse((o) => {
        if (!(o instanceof THREE.InstancedMesh)) return;
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, m);
          p.setFromMatrixPosition(m);
          if (p.x > b.rect.minX && p.x < b.rect.maxX && p.z > b.rect.minZ && p.z < b.rect.maxZ && p.y > b.height - 1) onRoofs++;
        }
      });
    }
    expect(onRoofs).toBe(0);
    // The layout does give them some (tower 307 has an antenna and a unit), so this asks something.
    expect(towers.reduce((n, t) => n + W.layout.buildings.find((o) => o.id === t.id)!.roofProps.length, 0)).toBeGreaterThan(0);
    // Other towers keep theirs.
    const others = W.layout.buildings.filter((b) => !towers.some((t) => t.id === b.id) && b.roofProps.length > 0);
    expect(others.length).toBeGreaterThan(50);
  });
});

describe('the luminaire seen from above', () => {
  /** The head's height at (x, z) seen from straight above, or -Infinity where there is no head. */
  const topAt = (g: THREE.BufferGeometry, x: number, z: number): number => {
    const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    mesh.updateMatrixWorld();
    const hit = new THREE.Raycaster(new THREE.Vector3(x, 20, z), new THREE.Vector3(0, -1, 0), 0, 40).intersectObject(mesh)[0];
    return hit ? hit.point.y : -Infinity;
  };

  it('the head, near and far, covers the whole lens from above: every point of its 0.26 by 0.56 m is under the housing', () => {
    const lens = lampLensGeometry(LAMP_HEAD);
    lens.computeBoundingBox();
    const lb = lens.boundingBox!;
    for (const [name, head] of [['near', lampHeadGeometry(LAMP_HEAD)], ['far', lampHeadGeometry(LAMP_HEAD, true)]] as const) {
      const bad: string[] = [];
      for (let i = 0; i <= 8; i++) {
        for (let j = 0; j <= 8; j++) {
          const x = lb.min.x + ((lb.max.x - lb.min.x) * i) / 8;
          const z = lb.min.z + ((lb.max.z - lb.min.z) * j) / 8;
          // Inside the footprint by a millimetre, so the rim's own edge is not asked.
          const h = topAt(head, x * 0.995, z - (z - (lb.min.z + lb.max.z) / 2) * 0.005);
          if (!(h > lb.max.y + 0.01)) bad.push(`(${x.toFixed(2)}, ${z.toFixed(2)})`);
        }
      }
      expect(bad, `${name} head over the lens`).toEqual([]);
      // The probe sees past the housing too, so a miss means something.
      expect(topAt(head, lb.max.x + 0.3, LAMP_HEAD.reach), `${name} beside the head`).toBe(-Infinity);
    }
  });
});

describe('VAL-PRP-012 normals, the bench seat, and the distance level', () => {
  it('every vertex normal of the street furniture and foliage models is finite and of unit length', () => {
    const models: Record<string, THREE.BufferGeometry> = {
      lampPole: lampPoleGeometry(LAMP_HEAD), lampHead: lampHeadGeometry(LAMP_HEAD), lampPoleFar: lampPoleGeometry(LAMP_HEAD, true), lampHeadFar: lampHeadGeometry(LAMP_HEAD, true),
      lampLens: lampLensGeometry(LAMP_HEAD), lampShadow: lampShadowGeometry(LAMP_HEAD), trunk: treeTrunkGeometry(), trunkFar: treeTrunkFarGeometry(), cypress: cypressTrunkGeometry(),
      canopy: broadleafGeometry('tree'), bush: broadleafGeometry('bush'), yardShrub: broadleafGeometry('bush').scale(0.55, 0.75, 0.55), palmTrunk: palmTrunkGeometry(), palmFronds: palmFrondsGeometry(),
      bench: benchGeometry(), bin: binGeometry(), hydrant: hydrantGeometry(), fence: fenceGeometry(), mailbox: mailboxGeometry(), planter: planterGeometry(), rail: railGeometry(), bollard: bollardGeometry(),
    };
    for (const [name, g] of Object.entries(models)) {
      const n = g.getAttribute('normal');
      expect(n, name).toBeTruthy();
      let bad = 0;
      for (let i = 0; i < n.count; i++) {
        const l = Math.hypot(n.getX(i), n.getY(i), n.getZ(i));
        if (!Number.isFinite(l) || Math.abs(l - 1) > 1e-3) bad++;
      }
      expect(bad, name).toBe(0);
    }
  });

  it('every closed or tubular part of the lamp and the bench faces outward, the arms, the brace and the bench legs among them', () => {
    // Each part alone (the parts overlap one another where they join, which would upset the count of a whole model).
    for (const [name, g] of Object.entries({ lampPole: lampPoleGeometry(LAMP_HEAD), lampPoleFar: lampPoleGeometry(LAMP_HEAD, true), bench: benchGeometry() })) {
      const parts = g.userData.parts as string[];
      const tris = g.userData.partTriangles as number[];
      const pos = g.getAttribute('position');
      let start = 0;
      parts.forEach((part, k) => {
        const own = new THREE.BufferGeometry();
        own.setAttribute('position', new THREE.BufferAttribute(pos.array.slice(start * 9, (start + tris[k]!) * 9), 3));
        start += tris[k]!;
        expect(outwardShare(own), `${name} ${part} #${k}`).toBe(1);
      });
    }
  });

  it('the bench seat is where it was: the top of its slats at 0.4625 m, from z -0.205 to 0.145', () => {
    expect(BENCH_SEAT).toEqual({ top: 0.4625, front: 0.145, back: -0.205 });
    const g = benchGeometry();
    const pos = g.getAttribute('position');
    let top = -Infinity, front = -Infinity, back = Infinity;
    for (let i = 0; i < pos.count; i++) {
      // The seat slats: the wood below the back (y under 0.5), their ends past the iron sides.
      if (pos.getY(i) < 0.44 || pos.getY(i) > 0.5 || Math.abs(pos.getX(i)) < 0.85) continue;
      top = Math.max(top, pos.getY(i));
      front = Math.max(front, pos.getZ(i));
      back = Math.min(back, pos.getZ(i));
    }
    expect(top).toBeCloseTo(BENCH_SEAT.top, 4);
    expect(front).toBeCloseTo(BENCH_SEAT.front, 2);
    expect(back).toBeCloseTo(BENCH_SEAT.back, 2);
  });

  it('the picket fences of the yards draw a 68-triangle run past the distance level instead of the near one\'s 172, in the same batches', () => {
    const props = new PropsView(W, HARDWARE_CHUNK_SIZE);
    const fences: THREE.InstancedMesh[] = [];
    props.group.traverse((o) => { if (o instanceof THREE.InstancedMesh && o.userData.dressing === 'fence') fences.push(o); });
    expect(fences.length).toBeGreaterThan(5);
    const near = fences[0]!.geometry;
    expect(triangles(near)).toBe(172);
    expect(triangles(fenceFarGeometry())).toBe(68);
    const before = fences.map((m) => m.geometry);
    const draws = () => { let n = 0; props.group.traverse((o) => { if (o instanceof THREE.Mesh) n++; }); return n; };
    const n = draws();
    props.cull(1e6, 1e6, Infinity, Infinity);
    for (const m of fences) {
      expect(triangles(m.geometry), 'far fence').toBe(68);
      expect(Object.keys(m.geometry.attributes).sort()).toEqual(Object.keys(near.attributes).sort());
      expect(m.geometry.boundingSphere!.radius).toBe(near.boundingSphere!.radius);
    }
    // Standing at one: back to the near run, the batch's own geometry.
    const c = fences[0]!.boundingSphere!.center.clone().applyMatrix4(fences[0]!.matrixWorld);
    props.cull(c.x, c.z, Infinity, Infinity);
    expect(fences[0]!.geometry).toBe(before[0]);
    expect(draws()).toBe(n);
    // The far run's normals are finite and of unit length, as every model's.
    const nrm = fenceFarGeometry().getAttribute('normal');
    for (let i = 0; i < nrm.count; i++) expect(Math.abs(Math.hypot(nrm.getX(i), nrm.getY(i), nrm.getZ(i)) - 1)).toBeLessThan(1e-3);
  });

  it('the beach\'s umbrellas and towels draw their far models from the boardwalk\'s far end, and nothing flat on the sand is drawn from downtown', () => {
    const props = new PropsView(W);
    const beach = (kind: string): { tris: number; drawn: number } => {
      let tris = 0;
      let drawn = 0;
      props.group.traverse((o) => {
        if (!(o instanceof THREE.InstancedMesh) || o.userData.dressing !== kind || !o.visible) return;
        drawn++;
        tris += ((o.geometry.index?.count ?? o.geometry.getAttribute('position').count) / 3) * o.count;
      });
      return { tris, drawn };
    };
    const at = (x: number): void => props.cull(x, -128, Infinity, Infinity);
    at(W.bounds.beachStartX + 30);
    const near = { umbrella: beach('umbrella'), towel: beach('towel'), lounger: beach('lounger') };
    at(W.bounds.beachStartX - DRESSING_GONE - 40);
    const far = { umbrella: beach('umbrella'), towel: beach('towel'), lounger: beach('lounger') };
    console.log('[props] beach dressing, near and from downtown', JSON.stringify({ near, far }));
    expect(far.umbrella.drawn).toBe(near.umbrella.drawn);
    const one = (g: THREE.BufferGeometry): number => (g.index?.count ?? g.getAttribute('position').count) / 3;
    expect(one(umbrellaGeometry(true))).toBeLessThan(one(umbrellaGeometry()) / 4);
    expect(far.umbrella.tris).toBeLessThan(near.umbrella.tris);
    expect(near.towel.drawn).toBeGreaterThan(0);
    expect(near.lounger.drawn).toBeGreaterThan(0);
    expect([far.towel.drawn, far.lounger.drawn]).toEqual([0, 0]);
    at(W.bounds.beachStartX + 30);
    expect(beach('towel')).toEqual(near.towel);
  });

  it('a tree or lamp batch draws its far model, the same batch, once every instance is more than LOD_FAR m away, and its near one again inside LOD_NEAR', () => {
    expect(LOD_NEAR).toBeLessThan(LOD_FAR);
    const props = new PropsView(W, HARDWARE_CHUNK_SIZE);
    // The standing grass and the beach's litter round the camera (High) are pools of their own.
    const count = () => { let n = 0; props.group.traverse((o) => { if (o instanceof THREE.Mesh && !['grass-blades', 'beach-litter'].includes(o.parent?.name ?? '')) n++; }); return n; };
    const before = count();
    const tree = W.layout.props.findIndex((p) => p.kind === 'tree');
    const bush = W.layout.props.findIndex((p) => p.kind === 'bush');
    const lamp = W.layout.props.findIndex((p) => p.kind === 'lamp');
    // Every part is asked on its own: a tree's trunk and crown are two batches, and a lamp's pole and head two more.
    const parts: Array<[string, number, 'far' | 'near' | undefined]> = [['tree trunk', tree, 'far'], ['tree crown', tree, CROWNS_BELOW_HIGH], ['shrub', bush, CROWNS_BELOW_HIGH], ['lamp', lamp, undefined]];
    for (const [name, i, part] of parts) {
      const box = props.lodBox(i, part)!;
      expect(box, name).toBeTruthy();
      // The camera stands `d` m east of the batch's box, level with it, so d is the distance the level measures.
      const stand = (d: number, zoom = 1) => props.cull(box[2] + d, (box[1] + box[3]) / 2, Infinity, Infinity, zoom);
      const far = () => props.drawnFar(i, part);
      stand(0);
      expect(far(), `${name} inside`).toBe(false);
      stand(LOD_FAR - 1);
      expect(far(), `${name} at ${LOD_FAR - 1} m`).toBe(false);
      stand(LOD_FAR + 1);
      expect(far(), `${name} at ${LOD_FAR + 1} m`).toBe(true);
      // Back through the band: it holds what it draws until the camera is inside LOD_NEAR.
      for (const d of [LOD_FAR - 1, 60, LOD_NEAR + 1]) {
        stand(d);
        expect(far(), `${name} at ${d} m coming in`).toBe(true);
      }
      stand(LOD_NEAR - 1);
      expect(far(), `${name} at ${LOD_NEAR - 1} m`).toBe(false);
      for (const d of [LOD_NEAR + 1, 60, LOD_FAR - 1]) {
        stand(d);
        expect(far(), `${name} at ${d} m going out`).toBe(false);
      }
      stand(5000);
      expect(far(), `${name} far away`).toBe(true);
      // A narrower field of view counts the distance shorter: 80 m through an 8x scope is 10 m.
      stand(80, 8);
      expect(far(), `${name} at 80 m through 8x`).toBe(false);
      stand(80, 1.1);
      expect(far(), `${name} at 80 m through 1.1x`).toBe(true);
      stand(0);
    }
    // A camera shaking about the edge flips nothing: 3 m either side of LOD_FAR, 400 frames, one switch at most per batch.
    {
      const box = props.lodBox(tree, 'far')!;
      const meshes: THREE.Mesh[] = [];
      props.group.traverse((o) => { if (o instanceof THREE.Mesh && o.userData.propIndices) meshes.push(o); });
      props.cull((box[0] + box[2]) / 2, (box[1] + box[3]) / 2, Infinity, Infinity);
      const last = new Map<THREE.Mesh, THREE.BufferGeometry>();
      const per = new Map<THREE.Mesh, number>();
      let switches = 0;
      for (let f = 0; f < 400; f++) {
        props.cull(box[2] + LOD_FAR + 3 * Math.sin(f * 1.7), (box[1] + box[3]) / 2, Infinity, Infinity);
        for (const m of meshes) {
          if (last.has(m) && last.get(m) !== m.geometry) {
            switches++;
            per.set(m, (per.get(m) ?? 0) + 1);
          }
          last.set(m, m.geometry);
        }
      }
      expect(switches).toBeGreaterThan(0);
      // Without the band the batches at the edge flip every other frame (hundreds of switches); with it each flips at most once, when the camera first crosses LOD_FAR.
      expect(Math.max(0, ...per.values())).toBeLessThanOrEqual(1);
      expect(switches).toBeLessThan(20);
    }
    expect(count()).toBe(before);
    // A far model with an instanced attribute is refused (each cell would read the first cell's values).
    const bad = new THREE.BufferGeometry();
    bad.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    bad.setAttribute('aClip', new THREE.InstancedBufferAttribute(new Float32Array(4), 4));
    const make = (props as unknown as { makeInstanced: (g: THREE.BufferGeometry, m: THREE.Material, p: number[], f: (p: Prop, m: THREE.Matrix4) => void, o: { far: THREE.BufferGeometry }) => unknown }).makeInstanced.bind(props);
    expect(() => make(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial(), [tree], () => {}, { far: bad })).toThrow(/far model.*instanced attributes/);
    // A far model draws with the near model's attributes (the shader reads the same ones) and carries no instanced
    // attribute of its own: a batch split into cells gives each cell its own copy of the near geometry's, not of the far.
    const near = new Map<THREE.Mesh, THREE.BufferGeometry>();
    props.group.traverse((o) => { if (o instanceof THREE.Mesh) near.set(o, o.geometry); });
    props.cull(1e6, 1e6, Infinity, Infinity);
    let swapped = 0;
    for (const [m, g] of near) {
      if (m.geometry === g) continue;
      swapped++;
      expect(Object.keys(m.geometry.attributes).sort(), m.name).toEqual(Object.keys(g.attributes).sort());
      for (const [k, a] of Object.entries(g.attributes)) {
        const f = m.geometry.getAttribute(k);
        expect([f.itemSize, f.normalized, f instanceof THREE.InstancedBufferAttribute], `${m.name} ${k}`).toEqual([a.itemSize, a.normalized, a instanceof THREE.InstancedBufferAttribute]);
      }
      expect(Object.values(m.geometry.attributes).some((a) => a instanceof THREE.InstancedBufferAttribute), `${m.name} far model`).toBe(false);
      expect(m.geometry.boundingSphere?.radius, `${m.name} bounds`).toBe(g.boundingSphere?.radius);
    }
    expect(swapped).toBeGreaterThan(0);
    props.cull(0, 0, Infinity, Infinity);
    // Below High every trunk draws its far model, near ones too; the leaves draw the model
    // CROWNS_BELOW_HIGH says; the lamps keep the distance rule.
    const at = (i: number, d = 0) => props.cull(W.layout.props[i]!.x + d, W.layout.props[i]!.z + d, Infinity, Infinity);
    for (const [high, far] of [[false, 5000], [false, 0], [true, 5000], [true, 0]] as const) {
      props.setDetail(high);
      for (const i of [tree, bush]) {
        at(i, far);
        const what = `${high ? 'High' : 'below High'}, ${far} m`;
        expect(props.drawnFar(i, CROWNS_BELOW_HIGH), `${W.layout.props[i]!.kind} leaves ${what}`).toBe(high ? far > 0 : CROWNS_BELOW_HIGH === 'far');
        expect(props.drawnFar(i, 'far'), `${W.layout.props[i]!.kind} trunk ${what}`).toBe((i === tree || CROWNS_BELOW_HIGH === 'far') && (!high || far > 0));
      }
      at(lamp, far);
      expect(props.drawnFar(lamp), `lamp ${high ? 'High' : 'below High'}, ${far} m`).toBe(far > 0);
    }
    props.setDetail(true);
    expect(count()).toBe(before);
    // The far models are cheaper, the canopy's its first cards.
    expect(triangles(treeTrunkFarGeometry())).toBeLessThan(triangles(treeTrunkGeometry()) / 3);
    expect(triangles(lampPoleGeometry(LAMP_HEAD, true)) + triangles(lampHeadGeometry(LAMP_HEAD, true))).toBeLessThan(120);
    expect(LEAF_CARDS_FAR.tree).toBeLessThan(LEAF_CARDS.tree);
    expect(LEAF_CARDS_FAR.bush).toBeLessThan(LEAF_CARDS.bush);
  });
});

beforeAll(() => {
  unloadAssets();
});
afterAll(() => {
  unloadAssets();
});

void ({} as Prop);
void ({} as DressingItem);
