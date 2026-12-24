// The landmarks' programs compile (render/city/sightView.ts): concrete, and brick and stone.
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { glslang, shaderErrors, stagesOf } from '../support/glsl';
import { assets } from '../../src/render/assets';
import { depthFirst, sightMaterial } from '../../src/render/city/sightView';

vi.spyOn(assets, 'texture').mockImplementation(() => new THREE.Texture());
const u = (value: unknown) => ({ value });
const material = (id: 'tower' | 'castle') => sightMaterial(id, new THREE.Object3D(), new Proxy({}, { get: () => u(0) }) as never, { night: u(0), occupancy: u(0), time: u(0) } as never);

describe("the landmarks' shader", () => {
  it.runIf(glslang)('compiles with and without the scans of brick and stone', () => {
    for (const id of ['tower', 'castle'] as const) {
      expect(shaderErrors(material(id)), id).toBe('');
      expect(shaderErrors(depthFirst(material(id))), id).toBe('');
    }
  });

  it('finds every place of three\'s program it patches', () => {
    const { fragmentShader: f, vertexShader: v } = stagesOf(material('castle'));
    for (const s of ['uniform sampler2D uBrick;', 'int layer = int', 'sightRough;', 'sightMetal;', 'relief( normal', 'totalEmissiveRadiance += sightGlow;', 'material.specularColor = sightF0;', 'vTint.a, 0.7']) expect(f, s).toContain(s);
    for (const s of ['varying vec3 vOwn;', 'vSurf = uv / 64.0;', 'const float FROM']) expect(v, s).toContain(s);
    expect(stagesOf(material('tower')).fragmentShader).not.toContain('#define SIGHT_MASONRY');
  });
});
