// Round 10 cars: every patched car material builds a shader that compiles, on the hardware tiers (three's standard and
// physical programs) and under the software tier's Lambert stand-in (SoftwareMaterials), checked with glslangValidator.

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
  const canvas = (): Record<string, unknown> => ({ width: 300, height: 150, clientWidth: 1280, clientHeight: 720, style: {}, getContext: (kind: string) => (kind === '2d' ? ctx2d() : null), addEventListener: () => {}, removeEventListener: () => {} });
  g.document ??= { createElement: canvas, createElementNS: canvas };
  g.window ??= { devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720, addEventListener: () => {} };
});

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadAssetsFromDisk, unloadAssets } from '../../src/render/assets/testing';
import { SoftwareMaterials } from '../../src/render/softwareMaterials';
import { setVehicleDetail, VehicleView, vehicleGlass } from '../../src/render/vehicleView';
import { Vehicle } from '../../src/sim/entities';

const glslang = ((): boolean => {
  try {
    execFileSync('glslangValidator', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

beforeAll(async () => {
  await loadAssetsFromDisk({ filter: (e) => e.kind === 'vehicle' });
});
afterAll(() => {
  setVehicleDetail(false);
  unloadAssets();
});

const resolve = (s: string): string => s.replace(/^[ \t]*#include +<([\w\d./]+)>/gm, (_m, n: string) => resolve((THREE.ShaderChunk as Record<string, string>)[n] ?? `#error missing ${n}`));
// (glslang knows an `average` of its own, which three's common chunk declares again: renamed here.)
const COMMON = ['#version 300 es', '#define average threeAverage', 'precision highp float;', 'precision highp int;', 'precision highp sampler2D;', 'uniform mat4 viewMatrix;', 'uniform vec3 cameraPosition;', 'uniform bool isOrthographic;'];
const VERT = [...COMMON, '#define attribute in', '#define varying out', '#define texture2D texture', 'uniform mat4 modelMatrix;', 'uniform mat4 modelViewMatrix;', 'uniform mat4 projectionMatrix;', 'uniform mat3 normalMatrix;', 'in vec3 position;', 'in vec3 normal;', 'in vec2 uv;', 'in vec3 color;'];
const FRAG = [...COMMON, '#define varying in', 'layout(location = 0) out highp vec4 pc_fragColor;', '#define gl_FragColor pc_fragColor', '#define texture2D texture', 'vec4 linearToOutputTexel( vec4 value ) { return value; }'];

/** Builds `m`'s program as three would on the shader library `lib` with `defines`, and compiles both stages. */
function compile(m: THREE.Material, lib: 'standard' | 'physical' | 'lambert', defines: readonly string[], dir: string, label: string): string[] {
  const src = THREE.ShaderLib[lib];
  const shader = { uniforms: { ...src.uniforms }, vertexShader: src.vertexShader, fragmentShader: src.fragmentShader, defines: {} };
  m.onBeforeCompile(shader as never, undefined as never);
  const defs = defines.map((d) => `#define ${d}`);
  const errors: string[] = [];
  for (const [stage, head, body] of [['vert', VERT, shader.vertexShader], ['frag', FRAG, shader.fragmentShader]] as const) {
    const file = join(dir, `${label.replace(/\W+/g, '_')}.${stage}`);
    // (Light and clipping counts as three writes them in: one sun, one sky light, nothing else.)
    const lights = resolve(body)
      .replace(/NUM_DIR_LIGHTS|NUM_HEMI_LIGHTS/g, '1')
      .replace(/NUM_(SUN|SPOT|RECT_AREA|POINT)_LIGHTS|NUM_SPOT_LIGHT_(MAPS|COORDS)|NUM_(SUN|DIR|POINT)_LIGHT_SHADOWS|NUM_SPOT_LIGHT_SHADOWS(_WITH_MAPS)?|NUM_CLIPPING_PLANES|UNION_CLIPPING_PLANES/g, '0');
    writeFileSync(file, [...head, ...defs, ''].join('\n') + lights);
    try {
      execFileSync('glslangValidator', [file], { stdio: 'pipe' });
    } catch (e) {
      errors.push(`${label} ${stage}: ${String((e as { stdout?: Buffer }).stdout ?? e).split('\n').filter((l) => l.includes('ERROR')).slice(0, 3).join(' | ')}`);
    }
  }
  return errors;
}

describe('the cars\' patched shaders', () => {
  it.skipIf(!glslang)('compile on the hardware tiers and under the software tier\'s stand-ins, on High and on Medium', () => {
    const dir = mkdtempSync(join(tmpdir(), 'car-shaders-'));
    const errors: string[] = [];
    try {
      for (const high of [false, true]) {
        setVehicleDetail(high);
        const v = new VehicleView('sedan');
        const car = new Vehicle(5, 'sedan', 0, 0, 0, 0, 0x2e86c1);
        v.bind(car);
        v.sync(car, 1 / 60, 0, 0);
        // And one that has been through it: worn paint, broken glass.
        const w = new VehicleView('sedan');
        const wreck = new Vehicle(6, 'sedan', 0, 0, 0, 0, 0x2e86c1);
        wreck.dents.push({ lx: 0.3, ly: 0.7, lz: 2.3, nx: 0, nz: -1, depth: 0.3 });
        wreck.dentVersion++;
        w.bind(wreck);
        w.sync(wreck, 1 / 60, 0, 0);
        const hurt = (n: string): THREE.Material => (w.group.getObjectByName(n) as THREE.Mesh).material as THREE.Material;
        const own = (n: string): THREE.Material => (v.group.getObjectByName(n) as THREE.Mesh).material as THREE.Material;
        const materials: Array<[string, THREE.Material, 'standard' | 'physical', string[]]> = [
          ['fittings', own('exterior'), 'standard', ['STANDARD', 'USE_MAP', 'MAP_UV uv', 'USE_UV', 'USE_ROUGHNESSMAP', 'ROUGHNESSMAP_UV uv', 'USE_METALNESSMAP', 'METALNESSMAP_UV uv']],
          ['glass', own('glass'), 'standard', ['STANDARD', 'USE_MAP', 'MAP_UV uv', 'USE_UV', 'DOUBLE_SIDED']],
          ['cracked glass', vehicleGlass.cracked, 'standard', ['STANDARD', 'USE_MAP', 'MAP_UV uv', 'USE_UV', 'DOUBLE_SIDED']],
          ['broken glass', hurt('glass'), 'standard', ['STANDARD', 'USE_MAP', 'MAP_UV uv', 'USE_UV', 'DOUBLE_SIDED']],
          ['worn paint', hurt('body'), 'physical', ['STANDARD', 'PHYSICAL', 'USE_COLOR', 'USE_CLEARCOAT']],
          ['paint', own('body'), 'physical', ['STANDARD', 'PHYSICAL', 'USE_COLOR', 'USE_CLEARCOAT']],
        ];
        const sw = new SoftwareMaterials();
        for (const [name, m, lib, defines] of materials) {
          const label = `${name} ${high ? 'High' : 'Medium'}`;
          errors.push(...compile(m, lib, defines, dir, `${label} hardware`));
          const holder = new THREE.Mesh(new THREE.BoxGeometry(), m);
          sw.apply(holder);
          const stand = holder.material as THREE.Material;
          expect(stand, label).not.toBe(m);
          errors.push(...compile(stand, 'lambert', ['LAMBERT', ...defines.filter((d) => !/STANDARD|PHYSICAL|CLEARCOAT|ROUGHNESS|METALNESS/.test(d))], dir, `${label} software`));
        }
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    if (errors.length) console.log(errors.join('\n'));
    expect(errors).toEqual([]);
  });
});
