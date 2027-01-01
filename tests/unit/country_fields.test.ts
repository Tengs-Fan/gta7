// Les Collines County's fields (world/country/farms.ts, render/country/fields.ts): where they lie (in the farm plots, 12 m
// and more off every road edge), which of them are cover and drag at a car, and how they are drawn at a cost set by
// what the camera sees: pools of plants sized by tier round the camera, each holding every plant of its ring wherever the
// camera is, every plant at its own spot of its field's lattice, refills that move none of them, nothing refilled,
// uploaded or drawn far from the fields, and the blocks seen from inside on the software tier; and the hedgerows, which
// open round the camera's sight line while one stands in it.

import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CityView } from '../../src/render/city';
import { CountryView } from '../../src/render/country';
import { cropPlants, FIELD_CELL, FieldsView, inTramline, poolRadius } from '../../src/render/country/fields';
import { fieldBales, fieldFrame, fieldState, TRAMLINE } from '../../src/world/country/crops';
import { groundLayer, standing } from '../../src/render/country/fieldLooks';
import { CROP_RING } from '../../src/render/quality';
import { Sim } from '../../src/sim/sim';
import { plotAt } from '../../src/world/country';
import { TALL_CROPS, type Crop, type Field } from '../../src/world/country/farms';
import { rectContains, rectCX, rectCZ } from '../../src/world/layout';
import { rectClearance } from './farm_helpers';
import { world } from './helpers';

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
    return new Proxy(store, {
      get: (o, k) => (k in o ? o[k] : () => {}),
      set: (o, k, v) => {
        o[k] = v;
        return true;
      },
    });
  };
  const canvas = (): Record<string, unknown> => ({ width: 300, height: 150, style: {}, getContext: (kind: string) => (kind === '2d' ? ctx2d() : null), addEventListener: () => {}, removeEventListener: () => {} });
  g.document ??= { createElement: canvas, createElementNS: canvas };
});

const W = world();
const farms = W.layout.country.farms;
const allFields = [...farms.fields, ...W.layout.country.valley.fields];
const circle = W.layout.country.oddities.cropCircle;
const edgeDistance = (r: Field['rect'], x: number, z: number) => Math.min(x - r.minX, r.maxX - x, z - r.minZ, r.maxZ - z);
const edgeField = (x: number, z: number) => allFields.find(({ rect: r }) => rectContains(r, x, z) && edgeDistance(r, x, z) < 2);

describe('Les Collines County: the fields', () => {
  it('lies every field in a farm plot, 12 m and more off every road edge, on flat ground', () => {
    const crops = new Set<Crop>();
    for (const f of farms.fields) {
      crops.add(f.crop);
      const r = f.rect;
      for (const [x, z] of [[r.minX, r.minZ], [r.maxX, r.maxZ]] as const) expect(plotAt(W.layout.country, x, z)?.kind, `${f.crop} at ${rectCX(r)},${rectCZ(r)}`).toBe('farm');
      expect(plotAt(W.layout.country, r.minX, r.minZ)).toBe(plotAt(W.layout.country, r.maxX, r.maxZ));
      expect(rectClearance(r), `${f.crop} at ${rectCX(r)},${rectCZ(r)}`).toBeGreaterThanOrEqual(12);
      for (let x = r.minX; x <= r.maxX; x += 8) for (let z = r.minZ; z <= r.maxZ; z += 8) expect(W.baseGround(x, z)).toBe(0);
    }
    expect([...crops].sort()).toEqual(['corn', 'furrow', 'lettuce', 'sunflower', 'wheat']);
    // No two fields overlap.
    for (const [i, a] of farms.fields.entries()) for (const b of farms.fields.slice(i + 1)) expect(a.rect.maxX <= b.rect.minX || b.rect.maxX <= a.rect.minX || a.rect.maxZ <= b.rect.minZ || b.rect.maxZ <= a.rect.minZ).toBe(true);
  });

  it('hides a target and drags at a car in the corn and the sunflowers, not in the wheat, the furrows or the lettuce', () => {
    for (const f of farms.fields) {
      const x = rectCX(f.rect);
      const z = rectCZ(f.rect);
      expect(W.coverAt(x, z), f.crop).toBe(TALL_CROPS.has(f.crop));
      expect(W.cropAt(x, z), f.crop).toBe(TALL_CROPS.has(f.crop));
      expect(W.cropAt(f.rect.minX - 1, z)).toBe(false);
    }
    // In the city, nothing.
    expect(W.cropAt(0, 0)).toBe(false);
  });
});

describe('Les Collines County: drawing the fields', () => {
  const wind = { uWindTime: { value: 0 }, uWindAmp: { value: 0 }, uWindDir: { value: new THREE.Vector2(1, 0) } };
  const view = new CountryView(W, new CityView(W), wind);
  const pool = (crop: Crop) => view.moving.children.find((o) => o.name === `crops-${crop}`) as THREE.InstancedMesh;
  const key = (p: { x: number; z: number }) => `${p.x.toFixed(2)},${p.z.toFixed(2)}`;
  /** The places of the plants a pool holds now, to the centimetre. */
  const plantsAt = (crop: Crop): string[] => [...plants(crop).keys()].map((k) => key({ x: Number(k.split(',')[0]), z: Number(k.split(',')[1]) }));
  /** The plants a pool holds now, as their places. */
  const plants = (crop: Crop): Map<string, number> => {
    const m = pool(crop);
    const e = new THREE.Matrix4();
    const out = new Map<string, number>();
    for (let i = 0; i < m.count; i++) {
      m.getMatrixAt(i, e);
      out.set(`${e.elements[12]!.toFixed(4)},${e.elements[14]!.toFixed(4)}`, i);
    }
    return out;
  };
  const biggest = (crop: Crop): Field => farms.fields.filter((f) => f.crop === crop).sort((a, b) => (b.rect.maxX - b.rect.minX) * (b.rect.maxZ - b.rect.minZ) - (a.rect.maxX - a.rect.minX) * (a.rect.maxZ - a.rect.minZ))[0]!;

  it('sizes its pools by tier, smaller on Medium and smaller again on Low, none on the software tier', () => {
    const { high, medium, low, software } = CROP_RING;
    for (const k of ['corn', 'wheat', 'sunflower'] as const) {
      // Empty and not drawn before the camera ever comes near a field.
      expect(pool(k).count).toBe(0);
      expect(pool(k).visible).toBe(false);
      expect(medium[k]).toBeLessThan(high[k]);
      expect(low[k]).toBeLessThan(medium[k]);
      expect(software[k]).toBe(0);
      expect(pool(k).instanceMatrix.count).toBe(high[k]);
      expect(pool(k).instanceColor?.count).toBe(high[k]);
    }
    expect(medium.ring).toBeLessThan(high.ring);
    expect(low.ring).toBeLessThan(medium.ring);
  });

  it('holds every plant of its crop within its ring of any point of the camera\'s cell, from every cell by a field, on every tier', () => {
    for (const tier of ['high', 'medium', 'low'] as const) {
      for (const crop of ['corn', 'wheat', 'sunflower'] as const) {
        const radius = poolRadius(crop === 'wheat' ? CROP_RING[tier].wheatRing : CROP_RING[tier].ring);
        let most = 0;
        for (const { rect: r } of allFields.filter((f) => f.crop === crop)) {
          for (let cx = Math.floor((r.minX - radius) / FIELD_CELL); cx <= Math.floor((r.maxX + radius) / FIELD_CELL); cx++) {
            for (let cz = Math.floor((r.minZ - radius) / FIELD_CELL); cz <= Math.floor((r.maxZ + radius) / FIELD_CELL); cz++) {
              most = Math.max(most, cropPlants(allFields, crop, radius, (cx + 0.5) * FIELD_CELL, (cz + 0.5) * FIELD_CELL, circle, view.fields.states).length);
            }
          }
        }
        expect(most, `${tier} ${crop}`).toBeLessThanOrEqual(CROP_RING[tier][crop]);
      }
    }
  });

  it('fills the ring to its edge from the middle of each crop on every tier, within its pool', () => {
    for (const tier of ['high', 'medium', 'low'] as const) {
      view.setTier(tier);
      for (const crop of ['corn', 'wheat', 'sunflower'] as const) {
        const f = biggest(crop);
        const x = rectCX(f.rect);
        const z = rectCZ(f.rect);
        view.fields.update(x, 3, z);
        const m = pool(crop);
        const ring = poolRadius(crop === 'wheat' ? CROP_RING[tier].wheatRing : CROP_RING[tier].ring);
        const cx = (Math.floor(x / FIELD_CELL) + 0.5) * FIELD_CELL;
        const cz = (Math.floor(z / FIELD_CELL) + 0.5) * FIELD_CELL;
        let far = 0;
        const e = new THREE.Matrix4();
        for (let i = 0; i < m.count; i++) {
          m.getMatrixAt(i, e);
          const d = Math.hypot(e.elements[12]! - cx, e.elements[14]! - cz);
          expect(d).toBeLessThanOrEqual(ring);
          far = Math.max(far, d);
        }
        expect(m.count, `${tier} ${crop}`).toBeGreaterThan(0);
        expect(m.count, `${tier} ${crop}`).toBeLessThanOrEqual(CROP_RING[tier][crop]);
        // No plant left out for the pool's size: the ring is full out to its edge down the field's length.
        expect(far, `${tier} ${crop}`).toBeGreaterThan(ring - 2);
        console.log(`[country_fields] ${tier} ${crop}: ${m.count}/${CROP_RING[tier][crop]} plants within ${ring} m`);
      }
    }
    view.setTier('high');
  });

  it('keeps every plant where it was across refills, and draws none high over the fields or far from them', () => {
    view.setTier('high');
    const f = biggest('corn');
    const x = rectCX(f.rect);
    const z = rectCZ(f.rect);
    view.fields.update(x, 3, z);
    const a = plants('corn');
    view.fields.update(x + FIELD_CELL, 3, z);
    const b = plants('corn');
    view.fields.update(x, 3, z);
    expect([...plants('corn').keys()].sort()).toEqual([...a.keys()].sort());
    // Every plant both rings hold stands at the same spot in both.
    const shared = [...b.keys()].filter((k) => a.has(k));
    expect(shared.length).toBeGreaterThan(a.size * 0.5);
    // High over the corn (a helicopter's view), and far from the fields (the city), the pools are empty.
    view.fields.update(x, 45, z);
    expect(pool('corn').count).toBe(0);
    view.fields.update(x, 3, z);
    expect(pool('corn').count).toBe(a.size);
    view.fields.update(0, 3, 0);
    for (const crop of ['corn', 'wheat', 'sunflower'] as const) expect(pool(crop).count).toBe(0);
  });

  it('uploads only the plants a pool holds, and far from the fields refills, uploads and draws nothing', () => {
    view.setTier('high');
    const f = biggest('corn');
    view.fields.update(rectCX(f.rect), 3, rectCZ(f.rect));
    const corn = pool('corn');
    expect(corn.visible).toBe(true);
    expect(corn.instanceMatrix.updateRanges).toEqual([{ start: 0, count: corn.count * 16 }]);
    expect(corn.instanceColor!.updateRanges).toEqual([{ start: 0, count: corn.count * 3 }]);
    // Into the city: the pools are emptied once, then left alone cell after cell.
    view.fields.update(0.5, 3, 0.5);
    const pools = (['corn', 'wheat', 'sunflower'] as const).map(pool);
    const versions = pools.map((p) => p.instanceMatrix.version);
    for (let x = 16; x < 176; x += FIELD_CELL) view.fields.update(x + 0.5, 3, 0.5);
    expect(pools.map((p) => p.instanceMatrix.version)).toEqual(versions);
    for (const p of pools) {
      expect(p.count).toBe(0);
      expect(p.visible).toBe(false);
    }
  });

  it('opens the hedgerows round the sight line while one stands between the camera and the player, and only then', () => {
    const h = farms.hedges.find((q) => q.maxZ - q.minZ > 50)!;
    const z = rectCZ(h);
    const open = view.farms.sightUniforms.uSightOpen;
    // The player 2 m west of the hedge facing west, the camera 4.3 m behind him, past the hedge (as the review framed it).
    const behind = { x: h.maxX + 0.9, y: 2.1, z };
    const player = { x: h.minX - 2, y: 1.6, z };
    view.farms.sight(behind, player, 0.1);
    expect(open.value).toBeCloseTo(0.5);
    view.farms.sight(behind, player, 0.2);
    expect(open.value).toBe(1);
    expect(view.farms.sightUniforms.uSightSubject.value.toArray()).toEqual([player.x, player.y, player.z]);
    // Walking along the hedge 1.2 m off it, the camera behind him: nothing in between, so it closes.
    const along = { x: h.minX - 1.2, y: 1.6, z: z - 2 };
    view.farms.sight({ x: h.minX - 1.6, y: 2.1, z: z + 2.3 }, along, 0.1);
    expect(open.value).toBeCloseTo(0.5);
    view.farms.sight({ x: h.minX - 1.6, y: 2.1, z: z + 2.3 }, along, 0.2);
    expect(open.value).toBe(0);
    // Nothing framed (the title screen): nothing opens.
    view.farms.sight(behind, null, 1);
    expect(open.value).toBe(0);
  });

  it('draws the canopies from inside too on the software tier, which has no plants', () => {
    const soft = new CountryView(W, new CityView(W), wind, true);
    const side = (v: CountryView, name: string) => (v.group.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry, THREE.Material>).material.side;
    for (const name of ['field-ground', 'field-walls']) {
      expect(side(soft, name), name).toBe(THREE.DoubleSide);
      expect(side(view, name), name).toBe(THREE.FrontSide);
    }
  });

  it('draws each field in its own state by a hash of its rectangle: the tall crops and Halfmoon\'s wheat as they stand, the rest a patchwork', () => {
    const states = view.fields.states;
    expect(states).toHaveLength(allFields.length);
    // Pinned: the hash's salt was chosen by looking at the valley from the ridge (fieldLooks.ts STATE_SALT).
    expect(allFields.map((f, k) => `${f.crop}:${states[k]}`)).toEqual([
      'corn:corn', 'corn:corn', 'corn:corn', 'lettuce:lettuce', 'furrow:ploughed', 'wheat:ripe', 'sunflower:sunflower', 'sunflower:sunflower', 'furrow:tilled',
      'wheat:stubble', 'wheat:green', 'furrow:fallow',
    ]);
    // The tall crops stand, so what the sim hides a target in is what is drawn; Halfmoon's wheat holds the crop circle.
    allFields.forEach((f, k) => {
      if (TALL_CROPS.has(f.crop)) expect(standing(states[k]!)).toBe(true);
    });
    expect(states[circle.field]).toBe('ripe');
    // Keyed on the rectangle, not the list: the same field reordered keeps its state.
    for (const f of allFields) expect(fieldState({ ...f }, false)).toBe(fieldState(f, false));
  });

  it('leaves the tramlines bare, bales the stubble and grows the green wheat short', () => {
    const f = allFields.find((q) => q.crop === 'wheat' && view.fields.states[allFields.indexOf(q)] === 'ripe')!;
    const plants = cropPlants(allFields, 'wheat', 60, rectCX(f.rect), rectCZ(f.rect), circle, view.fields.states);
    expect(plants.length).toBeGreaterThan(1000);
    const across = (p: { x: number; z: number }) => p.x * Math.cos(f.rowAngle) - p.z * Math.sin(f.rowAngle);
    for (const p of plants) expect(inTramline(across(p))).toBe(false);
    // The tracks lie where the texture paints them: 0.9 m either side of the middle of every 24 m.
    expect(inTramline(TRAMLINE.at + TRAMLINE.track)).toBe(true);
    expect(inTramline(TRAMLINE.at)).toBe(false);
    const stubble = allFields.findIndex((_q, k) => view.fields.states[k] === 'stubble');
    const sf = allFields[stubble]!;
    expect(cropPlants(allFields, 'wheat', 80, rectCX(sf.rect), rectCZ(sf.rect), circle, view.fields.states).filter((p) => rectContains(sf.rect, p.x, p.z))).toEqual([]);
    const bales = fieldBales(sf, stubble);
    expect(bales.length).toBeGreaterThan(10);
    for (const b of bales) expect(rectContains(sf.rect, b.x, b.z)).toBe(true);
    const baleMesh = view.group.getObjectByName('field-bales') as THREE.Mesh;
    baleMesh.geometry.computeBoundingBox();
    // Low enough that a car is not stopped by what it drives through: no bale has a collider.
    expect(baleMesh.geometry.boundingBox!.max.y).toBeLessThan(0.45);
    const green = allFields.findIndex((_q, k) => view.fields.states[k] === 'green');
    const gp = cropPlants(allFields, 'wheat', 30, rectCX(allFields[green]!.rect), rectCZ(allFields[green]!.rect), circle, view.fields.states);
    expect(gp.length).toBeGreaterThan(100);
    for (const p of gp) expect(p.green).toBe(true);
  });

  it('fades the plants in over the canopy at the crop\'s height, in a ring round the camera that moves with it between refills', () => {
    view.setTier('medium');
    const f = biggest('wheat');
    const x = rectCX(f.rect) + 0.3;
    const z = rectCZ(f.rect) + 0.3;
    view.fields.update(x, 1.7, z);
    const before = pool('wheat').instanceMatrix.version;
    // Within the cell the ring follows the camera and nothing is refilled.
    const ringU = () => (view.fields as unknown as { u: { uWheatRing: { value: THREE.Vector4 } } }).u.uWheatRing.value;
    const cx = (Math.floor(x / FIELD_CELL) + 0.5) * FIELD_CELL;
    const cz = (Math.floor(z / FIELD_CELL) + 0.5) * FIELD_CELL;
    for (const [px, pz] of [[cx - 3.9, cz - 3.9], [cx + 3.9, cz + 3.9], [cx + 3.9, cz - 3.9]] as const) {
      view.fields.update(px, 1.7, pz);
      expect(pool('wheat').instanceMatrix.version).toBe(before);
      expect([ringU().x, ringU().y, ringU().z]).toEqual([px, pz, CROP_RING.medium.wheatRing]);
      // Every plant of the ring round the camera is in the pool, so none pops in at its edge.
      const held = plantsAt('wheat').map((k) => k.split(',').map(Number) as [number, number]);
      const missing = cropPlants(allFields, 'wheat', CROP_RING.medium.wheatRing, px, pz, circle, view.fields.states).filter((p) => !held.some(([hx, hz]) => Math.abs(hx - p.x) < 0.02 && Math.abs(hz - p.z) < 0.02));
      expect(missing.map((p) => key(p))).toEqual([]);
    }
    // The canopy stands where the plants' ears are thick: the wheat's at 0.78 m, its plants 0.79 to 1.1 m tall.
    const ground = view.group.getObjectByName('field-ground') as THREE.Mesh;
    const pos = ground.geometry.getAttribute('position');
    const flag = ground.geometry.getAttribute('aField');
    const ranges = [['green-top', 0.42], ['ripe-top', 0.78], ['sunflower-top', 1.9], ['corn-top', 2.45]] as const;
    for (const [layer, height] of ranges) {
      const heights: number[] = [];
      for (let i = 0; i < pos.count; i++) {
        // Measure the stand itself, away from the shorter stems on the perimeter.
        if (flag.getW(i) > 0.5 && flag.getX(i) === groundLayer(layer) && !edgeField(pos.getX(i), pos.getZ(i))) heights.push(pos.getY(i));
      }
      expect(heights.length, layer).toBeGreaterThan(40);
      expect(Math.max(...heights) - Math.min(...heights), layer).toBeGreaterThan(0.08);
      expect(Math.max(...heights.map((y) => Math.abs(y - height))), layer).toBeLessThan(0.14);
    }
    view.setTier('high');
  });

  it('joins the ears to the stalks along every edge and keeps the field floor level', () => {
    const geo = (view.group.getObjectByName('field-ground') as THREE.Mesh).geometry;
    const surface = geo.getAttribute('position'), flags = geo.getAttribute('aField');
    const stems = (view.group.getObjectByName('field-walls') as THREE.Mesh).geometry;
    const walls = stems.getAttribute('position'), uv = stems.getAttribute('aFieldUv');
    const ends = new Map<string, number>();
    const circleU = new Map<string, number>();
    for (let i = 0; i < walls.count; i++) {
      if (walls.getY(i) <= 0) continue;
      const key = `${walls.getX(i)},${walls.getZ(i)}`;
      if (edgeField(walls.getX(i), walls.getZ(i))) ends.set(key, walls.getY(i));
      else {
        // The inner and outer banks of the crop circle face opposite ways.
        // Adjacent panels must meet on the same stalk, including at the wrap.
        const u = uv.getX(i);
        if (circleU.has(key)) expect(u - circleU.get(key)!).toBeCloseTo(Math.round(u - circleU.get(key)!), 5);
        circleU.set(key, u);
      }
    }
    const edges = new Set<string>();
    for (let i = 0; i < surface.count; i++) {
      const x = surface.getX(i), z = surface.getZ(i), y = surface.getY(i);
      if (flags.getW(i) < 0.5) {
        expect(y).toBeCloseTo(0.02, 5);
        continue;
      }
      const f = edgeField(x, z);
      if (!f) continue;
      const { vx, vz } = fieldFrame(f);
      const cut = !TALL_CROPS.has(f.crop) && inTramline(x * vx + z * vz);
      const key = `${x},${z}`;
      const lift = ends.get(key)! - y;
      expect(edgeDistance(f.rect, x, z)).toBeGreaterThan(0.05);
      expect(lift, `wall at ${x}, ${z}`).toBeGreaterThan(cut ? 0.02 : y * 0.1);
      expect(lift).toBeLessThan(0.301);
      edges.add(key);
    }
    expect(edges.size).toBeGreaterThan(500);
    expect(edges.size).toBe(ends.size);
  });

  // The grid fixture has no canola. Include both Lakefront rectangles, in
  // particular the tight turn by the last pair of tracks at Coyote Pass.
  const tuftFields: Field[] = [
    biggest('wheat'),
    allFields.find((f) => fieldState(f) === 'green')!,
    { crop: 'canola', rect: { minX: -1055, maxX: -936, minZ: -338, maxZ: -289 }, rowAngle: Math.PI / 2 },
    { crop: 'canola', rect: { minX: -1306, maxX: -1175, minZ: 48, maxZ: 128 }, rowAngle: 0 },
  ];

  it('matches the shorter outer rows and wheel marks as individual plants take over', () => {
    for (const f of tuftFields) {
      const tufts = cropPlants([f], f.crop, 30, f.rect.minX, rectCZ(f.rect));
      const mean = (band: typeof tufts) => band.reduce((sum, p) => sum + p.h * p.s, 0) / band.length;
      const { vx, vz } = fieldFrame(f);
      const shoulder = (p: typeof tufts[number]) => {
        const v = p.x * vx + p.z * vz;
        return inTramline(v - 0.25) || inTramline(v + 0.25);
      };
      const inland = tufts.filter((p) => edgeDistance(f.rect, p.x, p.z) > 5);
      const full = mean(inland.filter((p) => !shoulder(p)));
      const outside = mean(tufts.filter((p) => p.x - f.rect.minX < 1));
      expect(full).toBeCloseTo(1, 1);
      expect(outside).toBeLessThan(full * 0.9);
      expect(outside).toBeGreaterThan(full * 0.65);
      expect(mean(inland.filter(shoulder))).toBeLessThan(full * 0.85);
    }
  });

  it('leaves the soil visible between the stalks in each wheel mark, on both row axes and at both ends', () => {
    const fields = tuftFields;
    const meshes = new Map<string, THREE.Mesh>();
    new FieldsView({
      world: { layout: { country: { farms: { fields }, valley: { fields: [] }, oddities: { cropCircle: { ...circle, field: 0 } } } } },
      moving: new THREE.Group(), city: view.city,
      add: (g: THREE.BufferGeometry, m: THREE.Material, opts: { name: string }) => meshes.set(opts.name, new THREE.Mesh(g, m)),
    } as unknown as CountryView, wind);
    const walls = meshes.get('field-walls')!, ground = meshes.get('field-ground')!;
    const g = ground.geometry, p = g.getAttribute('position'), index = g.index!;
    // Ask the raycaster to interpolate the shader's actual field coordinates.
    g.setAttribute('uv', g.getAttribute('aFieldUv'));
    // The irregular outline and regular grid must meet without folded or zero-area triangles.
    let minArea = Infinity;
    for (let t = 0; t < index.count; t += 3) {
      const a = index.getX(t), b = index.getX(t + 1), c = index.getX(t + 2);
      minArea = Math.min(minArea, (p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a)) - (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a)));
    }
    expect(minArea).toBeGreaterThan(0);
    let openings = 0;
    for (const f of fields) {
      const { ux, uz, vx, vz } = fieldFrame(f);
      const { minX, minZ, maxX, maxZ } = f.rect;
      const a = minX * vx + minZ * vz, b = maxX * vx + maxZ * vz;
      const { spacing, at, track, width } = TRAMLINE;
      const first = Math.floor(Math.min(a, b) / spacing) * spacing + at;
      for (let v = first; v < Math.max(a, b) + track; v += spacing) {
        for (const dir of [1, -1]) {
          const end = dir > 0 ? minX * ux + minZ * uz : maxX * ux + maxZ * uz;
          const position = (u: number, v: number, y: number) => new THREE.Vector3(ux * u + vx * v, y, uz * u + vz * v);
          const depth = (q: number) => new THREE.Raycaster(position(end, q, 0.1), position(dir, 0, 0)).intersectObject(walls)[0]!.distance;
          const height = (q: number, offset = 0.7) => {
            const ray = new THREE.Raycaster(position(end + dir * offset, q, 3), new THREE.Vector3(0, -1, 0));
            const hit = ray.intersectObject(ground)[0]!;
            expect(hit.uv!.y * spacing).toBeCloseTo(q, 3);
            return hit.point.y;
          };
          for (const q of [v - track, v + track]) {
            // Near the corner of Halfmoon's wheat only one of the pair fits.
            if (q < Math.min(a, b) || q > Math.max(a, b)) continue;
            const back = depth(q);
            const sides = [q - 0.85 * width, q + 0.85 * width];
            for (const flank of sides) {
              expect(depth(flank)).toBeLessThan(back - 0.15);
              expect(height(flank)).toBeGreaterThan(0.15);
            }
            expect(height(q)).toBeCloseTo(0.02, 5);
            expect(height(q, 2)).toBeGreaterThan(0.15);
            openings++;
          }
        }
      }
    }
    expect(openings).toBe(66);
  });

  it('shares the vehicle footprint between the stalks and their far canopy, even on Low and in reverse', () => {
    const sim = new Sim({ world: W, ambient: false });
    const r = biggest('wheat').rect;
    const v = sim.spawnVehicle('sedan', rectCX(r), rectCZ(r), 0);
    sim.seat(sim.player, v, 0);
    view.setTier('low');
    const uniforms = (mat: THREE.Material) => {
      const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader };
      mat.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
      return shader.uniforms;
    };
    const floor = uniforms(view.fields.ground.find((m) => m.name === 'field-ground')!);
    const wheat = uniforms(pool('wheat').material as THREE.Material);
    expect(floor.uCropBody).toBe(wheat.uCropBody);
    expect(floor.uCropFootprint).toBe(wheat.uCropFootprint);
    const body = wheat.uCropBody!.value as THREE.Vector4;
    const fold = wheat.uCropFootprint!.value as THREE.Vector3;
    const update = () => view.fields.update(v.pos.x, 3, v.pos.z - 7, sim.players);
    update();
    expect([body.x, body.y, body.w]).toEqual([v.pos.x, v.pos.z, 1]);
    expect(fold.x).toBeGreaterThan(v.halfW);
    const reach = fold.z;
    const version = pool('wheat').instanceMatrix.version;
    v.speed = 8;
    v.forwardSpeed = -8;
    update();
    expect(body.w).toBeCloseTo(-1);
    expect(fold.z).toBeGreaterThan(reach);
    expect(pool('wheat').instanceMatrix.version).toBe(version);
    view.fields.update(v.pos.x, 3, v.pos.z - 7);
    expect(fold.x).toBe(0);
    view.setTier('high');
  });

  it('draws every field\'s ground and canopy in one mesh and every wall in another, with a unit normal at every vertex', () => {
    const names = ['field-ground', 'field-walls', 'field-bales', 'crop-circle'];
    let n = 0;
    view.group.traverse((o) => {
      if (o instanceof THREE.Mesh && (o.name.startsWith('field-') || o.name === 'crop-circle')) {
        expect(names, o.name).toContain(o.name);
        n++;
        const nrm = o.geometry.getAttribute('normal');
        for (let i = 0; i < nrm.count; i++) expect(Math.abs(Math.hypot(nrm.getX(i), nrm.getY(i), nrm.getZ(i)) - 1), o.name).toBeLessThan(1e-5);
      }
    });
    // Four draws where the slabs, the blocks' tops and sides and the circle were nine.
    expect(n).toBe(4);
    // Each wall faces out of its field: its normal points away from the field's middle.
    const walls = view.group.getObjectByName('field-walls') as THREE.Mesh;
    const wp = walls.geometry.getAttribute('position');
    const wn = walls.geometry.getAttribute('normal');
    const wi = walls.geometry.index!;
    // The shared strips should average over two uses per vertex, including the crop circle's separate panels.
    expect(wi.count).toBeGreaterThan(2 * wp.count);
    for (const f of allFields) {
      for (let t = 0; t < wi.count; t += 3) {
        const i = wi.getX(t), j = wi.getX(t + 1);
        const x = wp.getX(i);
        const z = wp.getZ(i);
        if (!rectContains(f.rect, x, z) || edgeDistance(f.rect, x, z) >= 2) continue;
        const mx = (wp.getX(i) + wp.getX(j)) / 2 - rectCX(f.rect);
        const mz = (wp.getZ(i) + wp.getZ(j)) / 2 - rectCZ(f.rect);
        // Out of the field; a tall crop's walls have a second face, into it.
        if (!TALL_CROPS.has(f.crop)) expect(mx * wn.getX(i) + mz * wn.getZ(i)).toBeGreaterThan(0);
      }
    }
  });

  it('closes the corn and the sunflowers over and round a camera standing among them: their canopies and walls have a face each way', () => {
    for (const name of ['field-ground', 'field-walls']) {
      const g = (view.group.getObjectByName(name) as THREE.Mesh).geometry;
      const p = g.getAttribute('position');
      for (const f of allFields.filter((q) => TALL_CROPS.has(q.crop))) {
        const x = rectCX(f.rect);
        const z = rectCZ(f.rect);
        // From the middle of the field at a walker's eye, rays up and out to each side, with the faces culled as drawn.
        const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.FrontSide }));
        const rays = name === 'field-ground' ? [[0, 1, 0]] : [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];
        for (const [dx, dy, dz] of rays) {
          const hit = new THREE.Raycaster(new THREE.Vector3(x + 0.13, 1.2, z + 0.17), new THREE.Vector3(dx, dy, dz)).intersectObject(mesh);
          expect(hit.length, `${name} ${f.crop} ${dx},${dy},${dz}`).toBeGreaterThan(0);
          expect(rectContains({ minX: f.rect.minX - 0.01, minZ: f.rect.minZ - 0.01, maxX: f.rect.maxX + 0.01, maxZ: f.rect.maxZ + 0.01 }, hit[0]!.point.x, hit[0]!.point.z), `${name} ${f.crop}`).toBe(true);
        }
        expect(p.count).toBeGreaterThan(0);
      }
    }
  });

  it('compiles the canopies\' gusts on High only: Medium and Low sample the field texture once, as the slabs did', () => {
    const ground = (view.group.getObjectByName('field-ground') as THREE.Mesh).material as THREE.MeshStandardMaterial;
    const fs = (tier: 'high' | 'medium' | 'low') => {
      view.setTier(tier);
      const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader, defines: { ...ground.defines } };
      ground.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
      return { fs: shader.fragmentShader, detail: 'FIELD_DETAIL' in (ground.defines ?? {}) };
    };
    const high = fs('high');
    expect(high.detail).toBe(true);
    for (const tier of ['medium', 'low'] as const) {
      const t = fs(tier);
      expect(t.detail, tier).toBe(false);
      // Outside FIELD_DETAIL and the scanned soil (FIELD_SCAN, which goes with the scans, not the tier): one sample of the field's layers, and the crop circle's mask on its canopy alone.
      const plain = t.fs.replace(/#ifdef FIELD_SCAN[\s\S]*?#endif/g, '').replace(/#ifdef FIELD_DETAIL[\s\S]*?#endif/g, '');
      expect(plain.match(/texture\( uFieldTex/g)?.length, tier).toBe(1);
      expect(plain, tier).not.toContain('uGroundNoise');
    }
    view.setTier('high');
  });
});
