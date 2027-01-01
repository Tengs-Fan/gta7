// The cars added for the street's variety (docs/graphics.md, Cars): their specs, where and when they turn up in place of the
// mixes' kinds, and the trims that tell two of a kind apart.

import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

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
    return new Proxy(store, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => ((o[k] = v), true) });
  };
  const canvas = (): Record<string, unknown> => ({ width: 300, height: 150, style: {}, getContext: (kind: string) => (kind === '2d' ? ctx2d() : null), addEventListener: () => {}, removeEventListener: () => {} });
  g.document ??= { createElement: canvas, createElementNS: canvas };
  g.window ??= { devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720, addEventListener: () => {} };
});

import { loadAssetsFromDisk, unloadAssets } from '../../src/render/assets/testing';
import { kitsOf, trimGeometry, trimOf } from '../../src/render/carTrim';
import { wheelChoices } from '../../src/render/carWheels';
import { hasDriverView } from '../../src/render/driverCamera';
import { carModel } from '../../src/render/vehicleModels';
import { cabinLayout } from '../../src/render/vehicleView';
import { Vehicle } from '../../src/sim/entities';
import { isSunday, likeOf, PARKED_MIX, streetKind, TRAFFIC_MIX, VEHICLE_SPECS, type StreetScene, type VehicleKind } from '../../src/sim/specs';
import { COUNTY_BOUNDS } from '../../src/world/country';

const ADDED = (Object.keys(VEHICLE_SPECS) as VehicleKind[]).filter((k) => likeOf(k) !== k);
const MIXED = [...new Set([...TRAFFIC_MIX, ...PARKED_MIX].map(([k]) => k))];

/** The share of the cars of `kind` at a few thousand city spots that come as each kind, in `scene`. */
function shares(kind: VehicleKind, scene: Partial<StreetScene>, county = false): Map<VehicleKind, number> {
  const out = new Map<VehicleKind, number>();
  const n = 4000;
  for (let i = 0; i < n; i++) {
    const x = county ? COUNTY_BOUNDS.minX + 40 + (i * 7.3) % (COUNTY_BOUNDS.maxX - COUNTY_BOUNDS.minX - 80) : (i * 7.3) % 600;
    const k = streetKind(kind, x, (i * 3.1) % 500, { district: 'midtown', hours: 12, day: 3, ...scene });
    out.set(k, (out.get(k) ?? 0) + 1 / n);
  }
  return out;
}
const share = (kind: VehicleKind, as: VehicleKind, scene: Partial<StreetScene> = {}, county = false): number => shares(kind, scene, county).get(as) ?? 0;

beforeAll(async () => {
  await loadAssetsFromDisk({ filter: (e) => e.kind === 'vehicle' });
});
afterAll(() => unloadAssets());

describe('the added cars', () => {
  it('have a name, a price, a voice and an older kind to take after', () => {
    expect(ADDED.length).toBeGreaterThanOrEqual(8);
    const names = Object.values(VEHICLE_SPECS).map((s) => s.name);
    for (const k of ADDED) {
      const s = VEHICLE_SPECS[k];
      expect(s.class, k).toBe('car');
      expect(names.filter((n) => n === s.name), k).toHaveLength(1);
      expect(s.value, k).toBeGreaterThan(5000);
      expect(s.engine, k).toBeDefined();
      expect(s.colors.length, k).toBeGreaterThan(3);
      // One step: the older kind is its own.
      expect(likeOf(likeOf(k)), k).toBe(likeOf(k));
      if (hasDriverView(k)) expect(cabinLayout(k), k).not.toBeNull();
    }
  });

  it('all turn up somewhere on the street', () => {
    const seen = new Set<VehicleKind>();
    for (const k of MIXED) for (const day of [3, 7]) for (const county of [false, true]) for (const s of shares(k, { day }, county).keys()) seen.add(s);
    for (const k of ADDED) expect(seen.has(k), k).toBe(true);
  });

  it('leave most of each mix to its own kind, and leave the rest of the fleet alone', () => {
    for (const k of MIXED) {
      for (const district of ['downtown', 'docks', 'hillcrest', 'beachfront', 'southgate', 'midtown']) {
        for (const day of [3, 7]) expect(share(k, k, { district, day }), `${k} in ${district} on day ${day}`).toBeGreaterThan(0.15);
      }
    }
    for (const k of ['police', 'taxi', 'bus', 'tractor', 'firetruck', 'scooter'] as const) expect(share(k, k)).toBeCloseTo(1, 6);
  });

  it('follow the district, the hour and the day', () => {
    expect(isSunday(1)).toBe(false);
    expect(isSunday(7)).toBe(true);
    expect(share('sedan', 'electric', { district: 'downtown' })).toBeGreaterThan(2 * share('sedan', 'electric', { district: 'docks' }));
    expect(share('sedan', 'electric', { district: 'downtown' })).toBeGreaterThan(share('sedan', 'electric', { district: 'downtown', hours: 23 }));
    expect(share('van', 'boxtruck', { district: 'docks' })).toBeGreaterThan(share('van', 'boxtruck', { district: 'downtown' }));
    expect(share('pickup', 'offroader', {}, true)).toBeGreaterThan(share('pickup', 'offroader'));
    expect(share('muscle', 'classic', { day: 7 })).toBeGreaterThan(1.5 * share('muscle', 'classic'));
    expect(share('sports', 'supercar', { district: 'docks' })).toBe(0);
  });

  it('are picked by the place, so a bay holds the same car every time', () => {
    const scene = { district: 'midtown', hours: 12, day: 3 };
    for (let i = 0; i < 200; i++) expect(streetKind('sedan', i * 3.7, i, scene)).toBe(streetKind('sedan', i * 3.7, i, scene));
  });
});

describe('trims', () => {
  it('give two of a kind different wheels or loads, and a car the same one every time', () => {
    for (const k of ['sedan', 'compact', 'suv', 'van', 'pickup', 'wagon'] as const) {
      const seen = new Set<string>();
      for (let i = 0; i < 60; i++) {
        expect(trimOf(k, i)).toEqual(trimOf(k, i));
        expect(trimOf(k, i).wheel).toBeLessThan(wheelChoices(k));
        seen.add(JSON.stringify(trimOf(k, i)));
      }
      expect(seen.size, k).toBeGreaterThan(3);
    }
    expect(new Vehicle(41, 'sedan', 0, 0, 0, 0, 0xffffff).look).toBe(41);
  });

  it('sit on the car: nothing floats off it, sinks through the road or stands wider than its mirrors', () => {
    const box = new THREE.Box3();
    for (const k of Object.keys(VEHICLE_SPECS) as VehicleKind[]) {
      const m = carModel(k);
      if (!m) continue;
      const s = VEHICLE_SPECS[k];
      for (const kit of kitsOf(k)) {
        const g = trimGeometry(k, kit, m);
        const p = g.getAttribute('position');
        for (const v of p.array) expect(Number.isFinite(v), `${k} ${kit}`).toBe(true);
        box.setFromBufferAttribute(p as THREE.BufferAttribute);
        expect(p.count / 3, `${k} ${kit}`).toBeLessThan(1300);
        expect(box.max.x, `${k} ${kit} is wide`).toBeLessThan(s.width / 2 + 0.06);
        expect(box.min.y, `${k} ${kit} is low`).toBeGreaterThan(0.5);
        expect(box.max.y, `${k} ${kit} is tall`).toBeLessThan(s.height + 0.6);
        // (A canoe and a load of boards hang over the ends, as they do.)
        expect(Math.max(box.max.z, -box.min.z), `${k} ${kit} is long`).toBeLessThan(s.length / 2 + 0.75);
      }
    }
  });
});
