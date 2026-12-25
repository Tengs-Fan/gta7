import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CityView } from '../../src/render/city';
import { CountryView } from '../../src/render/country';
import { bakedSheet } from '../../src/render/textures/misc';
import { WORKSHOPS } from '../../src/world/country/inlet';
import { smoothstep } from '../../src/core/math';
import { world } from './helpers';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});

const w = world();
const city = new CityView(w);
const view = new CountryView(w, city, city.wind);
const beds = view.group.children.filter((m): m is THREE.Mesh => m instanceof THREE.Mesh && ['cedar-bark', 'cedar-plants', 'cedar-stones'].includes(m.name));

describe('Cedar Harbour planting', () => {
  it('keeps the approaches to the pier, Raven Head and the inlet open, including the edges of each fern', () => {
    expect(new Set(beds.map((m) => m.name))).toEqual(new Set(['cedar-bark', 'cedar-plants', 'cedar-stones']));
    const stray = [];
    for (const mesh of beds) {
      const pos = mesh.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i);
        const pier = 116 + 5 * smoothstep(0, 16, -2852 - x);
        if (x < -2868 || x > -2503 || z < -24 || z > 252 ||
            ((z <= 3 || z >= 225) && Math.abs(x + 2740) < 5) || (z >= 225 && Math.abs(x + 2540) < 11) ||
            (z > 3 && z < 225 && (x > -2852 || Math.abs(z - pier) < 2.5))) {
          stray.push({ name: mesh.name, x, z });
        }
      }
    }
    expect(stray.slice(0, 5)).toEqual([]);
  });

  it('leaves a continuous paved walk from Seawall Drive to the fishing pier', () => {
    const lawn = view.group.getObjectByName('cedar-lawn')!;
    const ray = new THREE.Raycaster();
    ray.ray.direction.set(0, -1, 0);
    for (let x = -2849; x >= -2888; x--) {
      const z = 116 + 5 * smoothstep(0, 16, -2852 - x);
      expect(w.isFree(x, z, 1)).toBe(true);
      ray.ray.origin.set(x, 2, z);
      expect(ray.intersectObject(lawn)).toHaveLength(0);
    }
  });
});

describe('the print walk', () => {
  it('hangs four distinct prints on the two sides of the lane without sampling a neighbouring print', () => {
    const mesh = view.group.getObjectByName('kiln-print-walk') as THREE.Mesh;
    const { geometry } = mesh;
    const uv = geometry.getAttribute('uv'), pos = geometry.getAttribute('position');
    expect(geometry.index!.count).toBe(4 * 6);
    for (const [i, wall] of WORKSHOPS.slice(1, 5).entries()) {
      const d = wall.maxX < -2740 ? 1 : -1;
      const x = d === 1 ? wall.maxX : wall.minX;
      for (let j = i * 4; j < i * 4 + 4; j++) {
        expect((pos.getX(j) - x) * d).toBeCloseTo(0.223, 3);
        expect(pos.getZ(j)).toBeGreaterThan(wall.minZ);
        expect(pos.getZ(j)).toBeLessThan(wall.maxZ);
        expect(pos.getY(j)).toBeLessThan(wall.height);
        expect(uv.getY(j)).toBeGreaterThan(1 - (i + 1) / 4);
        expect(uv.getY(j)).toBeLessThan(1 - i / 4);
      }
    }
  });
});

describe('the western approach to Coyote Pass', () => {
  it('keeps each RGBA row intact when preparing a window sheet in upload order', () => {
    const bytes = Uint8ClampedArray.from({ length: 24 }, (_, i) => i * 10);
    const sheet = bakedSheet({
      width: 2, height: 3,
      getContext: () => ({ getImageData: () => ({ data: bytes }) }),
    } as unknown as HTMLCanvasElement);
    expect(Array.from(sheet.image.data!)).toEqual([
      160, 170, 180, 190, 200, 210, 220, 230,
      80, 90, 100, 110, 120, 130, 140, 150,
      0, 10, 20, 30, 40, 50, 60, 70,
    ]);
    expect(sheet.flipY).toBe(false);
    expect(sheet.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(sheet.generateMipmaps).toBe(true);
    expect(sheet.minFilter).toBe(THREE.LinearMipmapLinearFilter);
    expect(sheet.magFilter).toBe(THREE.LinearFilter);
    sheet.dispose();
  });

  it('spreads the harbour sheets over separate frames, keeping city players out of the upload queue', () => {
    expect(view.nextHarbourMap(222, 1)).toBeUndefined();
    expect(view.nextHarbourMap(-840, 2)).toBeUndefined();
    const maps = new Set<THREE.Texture>();
    for (let i = 0; i < 60; i++) {
      const t = 3 + i * 0.2;
      const sheet = view.nextHarbourMap(-1150, t);
      if (!sheet) break;
      expect(maps.has(sheet)).toBe(false);
      maps.add(sheet);
      expect(view.nextHarbourMap(-1150, t + 1 / 30)).toBeUndefined();
    }
    for (const name of ['harbour-glass', 'harbour-brick', 'harbour-shops', 'harbour-trim', 'kiln-windows', 'kiln-displays', 'kiln-print-walk', 'mural-silos']) {
      const material = (view.group.getObjectByName(name) as THREE.Mesh).material as THREE.MeshStandardMaterial;
      expect(maps.has(material.map!), name).toBe(true);
      if (name === 'harbour-shops' || name === 'kiln-displays') expect(material.map).toBeInstanceOf(THREE.DataTexture);
    }
    expect(view.nextHarbourMap(-1525, 20)).toBeUndefined();
    view.resetHarbourMaps();
    expect(view.nextHarbourMap(-1150, 21)).toBe(maps.values().next().value);
    view.setTier('high');
    expect(view.nextHarbourMap(-1150, 22)).toBe(maps.values().next().value);
  });
});
