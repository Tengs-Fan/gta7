// The city at night: which windows are lit (only glass the facade draws, fewer at 02:00 than at 21:00, offices empty
// before homes, stairwells lit all night), the aircraft beacons on the landmarks' masts and the tallest roofs, the
// crowns floodlit, the lamps and pools in front of the frontages, and the same city on every client.

import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { CityView, occupancy } from '../../src/render/city';
import { FACADE_STYLE_NIGHT, TRIM_GLOW, beaconPulse, createFacadeMaterial, lampGlow, trimGlow, windowLight } from '../../src/render/city/facadeShader';
import { landmarkTowers } from '../../src/render/city/landmarks';
import { BANK_HOURS, FRONT_LIGHT, frontLit, packHours } from '../../src/render/city/openHours';
import { BEACON_ROOF, PARAPET_H, roofBeacons } from '../../src/render/city/rooftops';
import { shopHours, shopOpenAt, storefrontPlan } from '../../src/render/city/storefronts';
import { CITY_LIGHT_CLASS, cityPoolShape } from '../../src/render/lightSprites';
import { FACADE_CELL, FACADE_WINDOW, facadeWindowFit } from '../../src/render/textures';
import { GeoBuilder } from '../../src/render/geo';
import { WINDOW_UNIT_SHARE, facadeRelief, officePiers, windowUnits } from '../../src/render/cityArchitecture';
import { CURB_H } from '../../src/world/constants';
import { hashInts, type FacadeStyle } from '../../src/world/layout';
import type { StaticWorld } from '../../src/world/staticWorld';
import { freshWorld, world } from './helpers';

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
  const canvas = (): Record<string, unknown> => ({
    width: 300,
    height: 150,
    clientWidth: 1280,
    clientHeight: 720,
    style: {},
    getContext: (kind: string) => (kind === '2d' ? ctx2d() : null),
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  g.document ??= { createElement: canvas, createElementNS: canvas };
  g.window ??= { devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720, addEventListener: () => {} };
});

const meshes = (root: THREE.Object3D, name: string): THREE.Mesh[] => {
  const out: THREE.Mesh[] = [];
  root.traverse((o) => {
    if (o instanceof THREE.Mesh && o.name === name) out.push(o);
  });
  return out;
};

/** Every window cell of every city building, as the facade's grid lays them: (style, column, row, night seed). */
function cells(W: StaticWorld): Array<{ style: FacadeStyle; id: number; cx: number; cy: number; s: number }> {
  const out: Array<{ style: FacadeStyle; id: number; cx: number; cy: number; s: number }> = [];
  for (const b of W.layout.buildings) {
    if (b.district === 'country') continue;
    const s = hashInts(b.id, 0x5eed) % 1000;
    const cell = FACADE_CELL[b.style];
    const t = b.tiers[0]!;
    const cols = Math.floor((2 * (t.maxX - t.minX + t.maxZ - t.minZ)) / cell.w);
    const rows = Math.floor(b.height / cell.h);
    for (let cx = 0; cx < cols; cx++) for (let cy = 0; cy < rows; cy++) out.push({ style: b.style, id: b.id, cx, cy, s });
  }
  return out;
}

describe('the city at night', () => {
  let W: StaticWorld;
  let city: CityView;
  beforeAll(() => {
    W = world();
    city = new CityView(W);
  });

  it('lights fewer windows at 02:00 than at 21:00, every one lit at 02:00 lit at 21:00 too, and none by day', () => {
    const all = cells(W);
    let at21 = 0;
    let at02 = 0;
    let noon = 0;
    const occ21 = occupancy(21);
    const occ02 = occupancy(2);
    const byStyle = new Map<FacadeStyle, [number, number]>();
    for (const c of all) {
      const a = windowLight(c.style, c.cx, c.cy, c.s, occ21).lit;
      const b = windowLight(c.style, c.cx, c.cy, c.s, occ02).lit;
      if (windowLight(c.style, c.cx, c.cy, c.s, occupancy(12)).lit) noon++;
      if (a) at21++;
      if (b) at02++;
      expect(!b || a, `building ${c.id} cell ${c.cx},${c.cy}`).toBe(true);
      const k = byStyle.get(c.style) ?? [0, 0];
      k[0] += a ? 1 : 0;
      k[1] += b ? 1 : 0;
      byStyle.set(c.style, k);
    }
    console.log(`[night] cells ${all.length}, lit at 21:00 ${at21}, at 02:00 ${at02}; by style ${[...byStyle].map(([s, [a, b]]) => `${s} ${a}/${b}`).join(', ')}`);
    expect(noon).toBe(0);
    expect(at21 / all.length).toBeGreaterThan(0.3);
    expect(at02 / at21).toBeLessThan(0.45);
    expect(at02).toBeGreaterThan(0);
    // Offices empty before the homes do.
    const ratio = (s: FacadeStyle) => byStyle.get(s)![1] / byStyle.get(s)![0];
    expect(ratio('office')).toBeLessThan(ratio('stucco'));
    expect(ratio('glassBlue')).toBeLessThan(ratio('hotel'));
  });

  it('gives each building its own habit: some busy, some quiet, at the same hour', () => {
    const shares: number[] = [];
    const occ = occupancy(21);
    for (const b of W.layout.buildings.filter((q) => q.style === 'stucco').slice(0, 40)) {
      const s = hashInts(b.id, 0x5eed) % 1000;
      let lit = 0;
      for (let cx = 0; cx < 30; cx++) for (let cy = 0; cy < 6; cy++) if (windowLight('stucco', cx, cy, s, occ).lit) lit++;
      shares.push(lit / 180);
    }
    expect(Math.max(...shares) - Math.min(...shares)).toBeGreaterThan(0.3);
  });

  it('keeps a stairwell lit all the way up in some apartment blocks, all night', () => {
    let blocks = 0;
    let withStair = 0;
    for (const b of W.layout.buildings.filter((q) => q.style === 'brick' && q.district !== 'country')) {
      blocks++;
      const s = hashInts(b.id, 0x5eed) % 1000;
      const col = Array.from({ length: 13 }, (_, cx) => cx).find((cx) => windowLight('brick', cx, 0, s, occupancy(2)).stair);
      if (col === undefined) continue;
      withStair++;
      for (let cy = 0; cy < 8; cy++) {
        expect(windowLight('brick', col, cy, s, occupancy(2)).lit).toBe(true);
        expect(windowLight('brick', col, cy, s, occupancy(21)).lit).toBe(true);
      }
      expect(windowLight('brick', col, 0, s, occupancy(12)).lit).toBe(false);
    }
    expect(withStair / blocks).toBeGreaterThan(0.3);
    expect(withStair / blocks).toBeLessThan(0.8);
    for (const s of ['glassBlue', 'glassTeal', 'house', 'warehouse'] as const) expect(FACADE_STYLE_NIGHT[s].stair).toBe(0);
  });

  it('lights only the glass the facade draws: the night rule multiplies the glass mask, which is cut where a window is left out or louvred', () => {
    const m = createFacadeMaterial('brick', 1, { occupancy: { value: 0 }, time: { value: 0 } }, city.buildingU);
    const lib = THREE.ShaderLib.standard;
    const sh = { uniforms: THREE.UniformsUtils.clone(lib.uniforms), vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader } as unknown as THREE.WebGLProgramParametersWithUniforms;
    m.onBeforeCompile(sh, {} as THREE.WebGLRenderer);
    const f = sh.fragmentShader;
    expect(f).toContain('fEm = texture2D(emissiveMap, vFUv + lower).rgb * keep * (1.0 - louvre)');
    expect(f).toContain('eNear = textureGrad(emissiveMap, gUv, dux, duy).rgb * glassK * open;');
    const night = f.indexOf('totalEmissiveRadiance *= fEm;');
    expect(night).toBeGreaterThan(0);
    expect(f.indexOf('totalEmissiveRadiance *= lit * bright * shade * tint;')).toBeGreaterThan(night);
    // The window's own light never runs the time: only the television's picture does.
    const rule = f.slice(night, f.indexOf('float ht = nightHash', night));
    expect(rule).not.toContain('uTime');
    // The pane's coordinate jumps back to 0 at each cell's edge: its footprint comes from the cell's.
    expect(f).not.toContain('fwidth(fPane)');
  });

  it("puts a pulsing beacon on every landmark's mast and on the corners of every roof over BEACON_ROOF, each at its own phase", () => {
    const halos = city.cityLights!.halos.geometry;
    const pos = halos.getAttribute('position');
    const kind = halos.getAttribute('aHalo');
    const beacons: Array<[number, number, number, number]> = [];
    for (let i = 0; i < pos.count; i++) if (kind.getY(i) === CITY_LIGHT_CLASS.beacon) beacons.push([pos.getX(i), pos.getY(i), pos.getZ(i), kind.getZ(i)]);
    console.log(`[night] beacons ${beacons.length}`);
    for (const l of landmarkTowers(W.layout)) {
      const b = W.layout.buildings.find((q) => q.id === l.id)!;
      const t = b.tiers[b.tiers.length - 1]!;
      const near = beacons.filter(([x, , z]) => x >= t.minX - 0.5 && x <= t.maxX + 0.5 && z >= t.minZ - 0.5 && z <= t.maxZ + 0.5);
      expect(near.length, `landmark ${l.kind}`).toBeGreaterThanOrEqual(5);
      // The highest within 1.5 m of the mast's tip.
      expect(Math.max(...near.map((n) => n[1])), `landmark ${l.kind}`).toBeGreaterThan(l.top - (l.kind === 'crown' ? 1.6 : 1.5));
    }
    const lm = new Set(landmarkTowers(W.layout).map((l) => l.id));
    for (const b of W.layout.buildings.filter((q) => q.roof === 'flat' && !lm.has(q.id) && q.tiers[q.tiers.length - 1]!.y1 >= BEACON_ROOF)) {
      const t = b.tiers[b.tiers.length - 1]!;
      const on = beacons.filter(([x, y, z]) => x >= t.minX && x <= t.maxX && z >= t.minZ && z <= t.maxZ && y > t.y1);
      expect(on.length, `building ${b.id}`).toBeGreaterThanOrEqual(2);
    }
    // Not in step: the phases spread over the pulse, and two beacons' lamps are rarely lit together.
    const phases = beacons.map((b) => b[3]);
    expect(new Set(phases.map((p) => Math.floor(p * 10))).size).toBeGreaterThanOrEqual(8);
    let both = 0;
    for (let t = 0; t < 60; t += 0.25) if (beaconPulse(t, phases[0]!) > 0.5 && beaconPulse(t, phases[1]!) > 0.5) both++;
    expect(both).toBeLessThan(60);
    // Their lamps are drawn in the trim, lit by its glow.
    const trim = meshes(city.group, 'architectural-trim')[0]!.geometry;
    const seed = trim.getAttribute('aSeed');
    let lamps = 0;
    for (let i = 0; i < seed.count; i++) if (Math.floor((seed.getX(i) + 0.5) / 10000) === TRIM_GLOW.beacon) lamps++;
    expect(lamps).toBeGreaterThanOrEqual(beacons.length * 20);
  });

  it('floodlights each landmark crown from the roof it stands on', () => {
    const trim = meshes(city.group, 'architectural-trim')[0]!.geometry;
    const p = trim.getAttribute('position');
    const seed = trim.getAttribute('aSeed');
    for (const l of landmarkTowers(W.layout)) {
      const b = W.layout.buildings.find((q) => q.id === l.id)!;
      const t = b.tiers[b.tiers.length - 1]!;
      let lit = 0;
      for (let i = 0; i < p.count; i++) {
        if (p.getX(i) < t.minX || p.getX(i) > t.maxX || p.getZ(i) < t.minZ || p.getZ(i) > t.maxZ || p.getY(i) < l.roof) continue;
        const v = seed.getX(i);
        const k = Math.floor((v + 0.5) / 10000);
        if (k === TRIM_GLOW.warmFlood || k === TRIM_GLOW.coolFlood) {
          lit++;
          // The floodlights stand on a roof of the crown, at or under what they light.
          expect((v - k * 10000) / 10).toBeLessThanOrEqual(p.getY(i) + 0.05);
          expect((v - k * 10000) / 10).toBeGreaterThanOrEqual(l.roof - 0.05);
        }
      }
      expect(lit, `landmark ${l.kind}`).toBeGreaterThan(60);
    }
    expect(trimGlow('beacon', 1234)).toBe(31234);
    expect(trimGlow('warmFlood', 1e6)).toBe(19999);
  });

  it('lays the light of the lit frontages, porches and garage doors on the ground before them, short of the kerb', () => {
    const pools = city.cityLights!.pools;
    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    let shops = 0;
    const bad: string[] = [];
    const cls = (pools.geometry.getAttribute('aPool') as THREE.InstancedBufferAttribute);
    for (let i = 0; i < pools.count; i++) {
      pools.getMatrixAt(i, m);
      m.decompose(pos, q, scale);
      expect(Number.isFinite(pos.x + pos.y + pos.z + scale.x + scale.z)).toBe(true);
      if (cls.getX(i) === CITY_LIGHT_CLASS.shop) shops++;
      // The far end of the pool's middle, a little short of its reach (where it has all but faded).
      const out = new THREE.Vector3(0, 0, scale.z * 0.9).applyQuaternion(q);
      if (cls.getX(i) !== CITY_LIGHT_CLASS.lamp && W.isOnRoad(pos.x + out.x, pos.z + out.z) && bad.length < 5) bad.push(`${i} at ${pos.x.toFixed(1)},${pos.z.toFixed(1)}`);
    }
    console.log(`[night] pools ${pools.count} (shops ${shops}), halos ${city.cityLights!.halos.geometry.getAttribute('position').count}`);
    expect(bad).toEqual([]);
    expect(shops).toBeGreaterThan(500);
    // Strongest at the wall, a third or less 1.2 m out, nothing at its reach.
    expect(cityPoolShape(0, 3)).toBe(1);
    expect(cityPoolShape(1.2, 3)).toBeLessThan(0.4);
    expect(cityPoolShape(3, 3)).toBe(0);
  });

  it('burns a shop\'s lamp and the light before it by the same hours as its glass, and puts both out when it shuts', () => {
    const plan = storefrontPlan(W.layout);
    for (const f of plan) {
      const sd = packHours(shopHours(f.shop, f.seed));
      expect(sd).toBeLessThan(10000);
      for (let h = 0.25; h < 24; h += 0.5) expect(frontLit('shop', sd, h, occupancy(h)), `${f.building}${f.side}${f.index} at ${h}`).toBe(shopOpenAt(f.shop, f.seed, h) ? 1 : 0);
    }
    // Every front's own hours are on the pool before it, the bank's on the bank's.
    const { pools, halos } = city.cityLights!;
    const a = pools.geometry.getAttribute('aPool');
    const m = new THREE.Matrix4();
    const at = (x: number, z: number): number[] => {
      const out: number[] = [];
      for (let i = 0; i < pools.count; i++) {
        pools.getMatrixAt(i, m);
        if (a.getX(i) === CITY_LIGHT_CLASS.shop && Math.hypot(m.elements[12]! - x, m.elements[14]! - z) < 0.2) out.push(a.getY(i));
      }
      return out;
    };
    for (const f of plan.filter((_, i) => i % 9 === 0)) expect(at(f.x, f.z), `${f.building}${f.side}${f.index}`).toContain(packHours(shopHours(f.shop, f.seed)));
    const hours = Array.from({ length: pools.count }, (_, i) => (a.getX(i) === CITY_LIGHT_CLASS.shop ? a.getY(i) : -1));
    expect(hours).toContain(packHours(BANK_HOURS));
    // The doorway lamps' lenses in the trim: one for each halo of its class, with the same hours or seed.
    const seed = meshes(city.group, 'architectural-trim')[0]!.geometry.getAttribute('aSeed');
    const lenses = new Map<number, number>();
    for (let i = 0; i < seed.count; i++) lenses.set(seed.getX(i), (lenses.get(seed.getX(i)) ?? 0) + 1);
    const h = halos.geometry.getAttribute('aHalo');
    for (let i = 0; i < h.count; i++) {
      const kind = (['shop', 'lobby', 'porch'] as const).find((k) => FRONT_LIGHT[k] === h.getY(i));
      if (kind) expect(lenses.has(lampGlow(kind, h.getZ(i))), `${kind} ${h.getZ(i)}`).toBe(true);
    }
  });

  it('hangs a door lamp on the city\'s garages only, not in the county barns\' open doorways', () => {
    const { halos } = city.cityLights!;
    const pos = halos.geometry.getAttribute('position');
    const kind = halos.geometry.getAttribute('aHalo');
    const barns = W.layout.garages.filter((g) => !W.layout.pois.some((p) => p.id === g.poi));
    expect(barns.length).toBeGreaterThan(3);
    for (const g of W.layout.garages) {
      let lamps = 0;
      for (let i = 0; i < pos.count; i++) {
        if (kind.getY(i) === CITY_LIGHT_CLASS.lamp && Math.abs(pos.getY(i) - 4.62) < 0.01 && pos.getX(i) > g.rect.minX - 1 && pos.getX(i) < g.rect.maxX + 1 && pos.getZ(i) > g.rect.minZ - 1 && pos.getZ(i) < g.rect.maxZ + 1) lamps++;
      }
      expect(lamps, g.poi).toBe(barns.includes(g) ? 0 : 1);
    }
  });

  it('stands the roof beacons on the parapet', () => {
    let n = 0;
    for (const b of W.layout.buildings) {
      const g = new GeoBuilder(true, true);
      if (roofBeacons(g, b).length === 0) continue;
      const p = g.build().getAttribute('position');
      let low = Infinity;
      for (let i = 0; i < p.count; i++) low = Math.min(low, p.getY(i));
      expect(low, `building ${b.id}`).toBeCloseTo(b.tiers[b.tiers.length - 1]!.y1 + PARAPET_H, 3);
      n++;
    }
    expect(n).toBeGreaterThan(20);
  });

  it('stands an office block\'s pilasters on the piers its facade paints, and none on a ribbon of glass', () => {
    const b = W.layout.buildings.find((q) => q.style === 'office' && q.tiers.length === 1 && q.height > 14)!;
    const t = b.tiers[0]!;
    const w = FACADE_CELL.office.w;
    for (const night of [0.3, 0.301, 0.302]) {
      const piers = officePiers(night, 3);
      expect(piers.every).toBe([0, 2, 1][Math.round(night * 1000) % 3]);
      const count = (g: GeoBuilder): number => g.build().getAttribute('position').count;
      const plain = new GeoBuilder(true);
      facadeRelief(plain, b, t, CURB_H, [1, 1, 1], 'office');
      const with_ = new GeoBuilder(true);
      facadeRelief(with_, b, t, CURB_H, [1, 1, 1], 'office', piers);
      const extra = count(with_) - count(plain);
      if (piers.every === 0) {
        expect(extra).toBe(0);
        continue;
      }
      expect(extra).toBeGreaterThan(0);
      // The south wall's pilasters, whose window columns run from its west end.
      const p = with_.build().getAttribute('position');
      const xs = new Set<number>();
      for (let i = count(plain); i < p.count; i++) if (p.getZ(i) > t.maxZ + 0.15) xs.add(Math.round((p.getX(i) - t.minX) * 1000) / 1000);
      expect(xs.size).toBeGreaterThan(1);
      for (const x of xs) {
        const c = Math.round(x / w);
        expect(Math.abs(Math.abs(x - c * w) - 0.1), `pier at ${x}`).toBeLessThan(2e-3);
        expect((c + 3) % piers.every).toBe(0);
      }
    }
  });

  it('stands an air conditioner in the bottom of a few windows of the brick and apartment blocks, inside the opening', () => {
    let units = 0;
    let windows = 0;
    const bad: string[] = [];
    for (const b of W.layout.buildings.filter((q) => (q.style === 'brick' || q.style === 'stucco') && q.district !== 'country')) {
      const baseY = CURB_H + (b.groundSides.length > 0 ? b.groundH : 0);
      const cell = FACADE_CELL[b.style];
      const win = FACADE_WINDOW[b.style];
      for (const t of b.tiers) {
        const g = new GeoBuilder(true);
        const n = windowUnits(g, b, t, baseY, []);
        units += n;
        windows += Math.floor((2 * (t.maxX - t.minX + t.maxZ - t.minZ)) / cell.w) * Math.max(0, Math.floor((t.y1 - Math.max(t.y0, baseY)) / cell.h));
        if (n === 0) continue;
        const p = g.build().getAttribute('position');
        for (let i = 0; i < p.count; i++) {
          const y = p.getY(i);
          // Within a window's height on some row: no higher than the window's head on that row.
          const k = Math.floor((y - baseY) / cell.h);
          if (y < CURB_H + cell.h && bad.length < 5) bad.push(`${b.id} on the ground floor`);
          const fit = facadeWindowFit(b.style, baseY + k * cell.h, t.y1);
          if ((!fit || y > baseY + k * cell.h + fit.y1 + 1e-6 || y < baseY + k * cell.h + fit.y0 - 1e-6) && bad.length < 5) bad.push(`${b.id} y ${y.toFixed(2)}`);
          const d = Math.min(Math.abs(p.getX(i) - t.minX), Math.abs(p.getX(i) - t.maxX), Math.abs(p.getZ(i) - t.minZ), Math.abs(p.getZ(i) - t.maxZ));
          if (d > 0.35 && bad.length < 5) bad.push(`${b.id} ${d.toFixed(2)} off its wall`);
        }
      }
      expect((win.x1 - win.x0) * cell.w).toBeGreaterThan(0.7);
    }
    console.log(`[night] window units ${units} of about ${windows} windows`);
    expect(bad).toEqual([]);
    expect(units / windows).toBeGreaterThan(WINDOW_UNIT_SHARE * 0.4);
    expect(units / windows).toBeLessThan(WINDOW_UNIT_SHARE * 1.3);
  });

  it('builds the same night city on every client', () => {
    const other = new CityView(freshWorld());
    for (const name of ['architectural-trim', 'facade-brick', 'facade-glassBlue']) {
      const a = meshes(city.group, name).map((o) => Array.from(o.geometry.getAttribute('aSeed').array as Float32Array));
      const b = meshes(other.group, name).map((o) => Array.from(o.geometry.getAttribute('aSeed').array as Float32Array));
      expect(b, name).toEqual(a);
    }
    for (const attr of ['position', 'aHalo', 'aColor']) {
      expect(Array.from(other.cityLights!.halos.geometry.getAttribute(attr).array)).toEqual(Array.from(city.cityLights!.halos.geometry.getAttribute(attr).array));
    }
    expect(Array.from(other.cityLights!.pools.instanceMatrix.array)).toEqual(Array.from(city.cityLights!.pools.instanceMatrix.array));
  });
});
