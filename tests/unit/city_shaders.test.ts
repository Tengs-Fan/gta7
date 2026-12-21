// The city's patched materials compile: the facades, the shop fronts, the trim with its night light, the lamps' halos and
// pools, and the plain stand-ins the software tier draws them with.

import { readFileSync, readdirSync } from 'node:fs';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { installCanvasStubs } from '../support/canvasStub';
import { glslang, shaderErrors, stagesOf } from '../support/glsl';
import type { CityView as City } from '../../src/render/city';
import { SoftwareMaterials } from '../../src/render/softwareMaterials';
import { world } from './helpers';

installCanvasStubs();

const material = (root: THREE.Object3D, name: string): THREE.Material => {
  let m: THREE.Material | undefined;
  root.traverse((o) => {
    if (o instanceof THREE.Mesh && o.name === name) m ??= Array.isArray(o.material) ? o.material[0] : o.material;
  });
  if (!m) throw new Error(`no mesh ${name}`);
  return m;
};

describe('the city\'s shaders', () => {
  const NAMES = ['facade-brick', 'facade-office', 'facade-glassBlue', 'facade-house', 'storefronts', 'architectural-trim', 'ground-decor', 'roofs', 'prints', 'signs'];
  let city: City;
  let software: City;
  beforeAll(async () => {
    const { CityView } = await import('../../src/render/city');
    city = new CityView(world());
    software = new CityView(world());
    new SoftwareMaterials().apply(software.group);
  });

  it.runIf(glslang)('compile on the GPU tiers', () => {
    for (const n of NAMES) expect(shaderErrors(material(city.group, n)), n).toBe('');
    const { halos, pools } = city.cityLights!;
    expect(shaderErrors(halos.material as THREE.Material, ['USE_COLOR']), 'halos').toBe('');
    expect(shaderErrors(pools.material as THREE.Material, ['USE_INSTANCING', 'USE_INSTANCING_COLOR']), 'pools').toBe('');
  });

  it.runIf(glslang)('compile in the software tier\'s stand-ins', () => {
    for (const n of NAMES) {
      const m = material(software.group, n);
      expect(m, n).toBeInstanceOf(THREE.MeshLambertMaterial);
      expect(shaderErrors(m), n).toBe('');
    }
  });

  it('light the trim without the fragment normal, which the stand-ins do not have', () => {
    const f = stagesOf(material(software.group, 'architectural-trim')).fragmentShader;
    const glow = f.slice(f.indexOf('if (vTGlow > 0.5)'));
    expect(glow.length).toBeGreaterThan(200);
    expect(f).not.toContain('#include <normal_fragment_begin>');
    expect(glow.slice(0, glow.indexOf('#include'))).not.toMatch(/\bnormal\b/);
  });
});

describe('the city\'s shader patches', () => {
  it('name only chunks three\'s own shaders include, since a replace that matches nothing draws nothing and says nothing', () => {
    const dir = new URL('../../src/render/city/', import.meta.url);
    const files = [...readdirSync(dir).map((f) => new URL(f, dir)), new URL('../lightSprites.ts', dir)].filter((f) => f.pathname.endsWith('.ts'));
    const three = Object.values(THREE.ShaderLib).map((s) => s.vertexShader + s.fragmentShader).join('\n');
    const patched = files.flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/#include <(\w+)>/g)].map((m) => m[1]!));
    expect(patched.length).toBeGreaterThan(20);
    // The storefront's own marker, which its High room replaces.
    const missing = new Set(patched.filter((c) => c !== 'gta7_store_room' && !three.includes(`#include <${c}>`)));
    expect([...missing]).toEqual([]);
  });
});
