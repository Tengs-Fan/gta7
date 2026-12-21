// Every program the crowd draws with, put together as three puts it together and compiled by glslang where it is
// installed (skipped where it is not). String checks on the patched shaders passed for a round while the far figure
// multiplied a vec4 by a vec3: its program never compiled, and everyone far off was invisible in the game.

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CrowdView } from '../../src/render/crowd';
import { Flashes } from '../../src/render/fx/flash';
import { Marks } from '../../src/render/fx/marks';

await vi.hoisted(async () => {
  const m = await import('../support/canvasStub');
  m.installCanvasStubs();
});

const glslang = spawnSync('glslangValidator', ['--version']).status === 0;

const LIGHTS: Record<string, number> = {
  NUM_SUN_LIGHTS: 0, NUM_DIR_LIGHTS: 1, NUM_POINT_LIGHTS: 2, NUM_HEMI_LIGHTS: 1, NUM_SPOT_LIGHTS: 0, NUM_RECT_AREA_LIGHTS: 0, NUM_SPOT_LIGHT_MAPS: 0,
  NUM_SPOT_LIGHT_COORDS: 0, NUM_DIR_LIGHT_SHADOWS: 0, NUM_POINT_LIGHT_SHADOWS: 0, NUM_SPOT_LIGHT_SHADOWS: 0,
  NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS: 0, NUM_CLIPPING_PLANES: 0, UNION_CLIPPING_PLANES: 0,
};
/** Three's own steps (WebGLProgram): the chunks in place, the light counts, the loops written out. */
function assemble(src: string): string {
  let s = src;
  while (/^[ \t]*#include +<([\w\d./]+)>/m.test(s)) {
    s = s.replace(/^[ \t]*#include +<([\w\d./]+)>/gm, (_, n: string) => {
      const chunk = (THREE.ShaderChunk as Record<string, string>)[n];
      if (chunk === undefined) throw new Error(`no chunk ${n}`);
      return chunk;
    });
  }
  for (const [k, v] of Object.entries(LIGHTS)) s = s.replace(new RegExp(`\\b${k}\\b`, 'g'), String(v));
  // (glslang keeps `average` for an extension's built-in; WebGL does not.)
  s = s.replace(/\baverage\b/g, 'meanOf');
  return s.replace(
    /#pragma unroll_loop_start\s+for\s*\(\s*int\s+i\s*=\s*(\d+)\s*;\s*i\s*<\s*(\d+)\s*;\s*i\s*\+\+\s*\)\s*{([\s\S]+?)}\s+#pragma unroll_loop_end/g,
    (_, a: string, b: string, body: string) => {
      let out = '';
      for (let i = Number(a); i < Number(b); i++) out += body.replace(/\[\s*i\s*\]/g, `[ ${i} ]`).replace(/UNROLLED_LOOP_INDEX/g, String(i));
      return out;
    },
  );
}

const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2DShadow;\n';
const UNIFORMS = 'uniform mat4 modelMatrix, modelViewMatrix, projectionMatrix, viewMatrix;\nuniform mat3 normalMatrix;\nuniform vec3 cameraPosition;\nuniform bool isOrthographic;\n';
const ENCODE = 'vec3 toneMapping( vec3 c ) { return c; }\nvec4 linearToOutputTexel( vec4 v ) { return v; }\n';
type Lib = { vertexShader: string; fragmentShader: string };

/** `mat`'s program for `mesh`, compiled; glslang's complaints, or nothing. */
function complaints(dir: string, name: string, mat: THREE.Material, mesh: THREE.Mesh, lib: Lib): string {
  const shader = { vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader, uniforms: {} as Record<string, unknown> };
  mat.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
  const inst = (mesh as THREE.InstancedMesh).isInstancedMesh;
  const depth = lib === THREE.ShaderLib.depth;
  const defines = [
    ...Object.entries(mat.defines ?? {}).map(([k, v]) => `#define ${k} ${String(v)}`),
    inst ? '#define USE_INSTANCING' : '',
    inst && !depth && (mesh as THREE.InstancedMesh).instanceColor ? '#define USE_INSTANCING_COLOR' : '',
    !depth && (mat as THREE.MeshStandardMaterial).vertexColors ? '#define USE_COLOR' : '',
    mat.side === THREE.DoubleSide ? '#define DOUBLE_SIDED' : '',
    depth ? '#define DEPTH_PACKING 3201' : '#define USE_FOG',
  ].filter(Boolean).join('\n') + '\n';
  const attributes = `in vec3 position;\nin vec3 normal;\nin vec2 uv;\n${inst ? 'in mat4 instanceMatrix;\n' : ''}${defines.includes('INSTANCING_COLOR') ? 'in vec3 instanceColor;\n' : ''}${defines.includes('USE_COLOR') ? 'in vec3 color;\n' : ''}`;
  const vert = HEAD + defines + '#define attribute in\n#define varying out\n#define texture2D texture\n' + UNIFORMS + attributes + assemble(shader.vertexShader);
  const frag = HEAD + defines + '#define varying in\n#define texture2D texture\n#define gl_FragColor pc_fragColor\nout highp vec4 pc_fragColor;\nuniform mat4 viewMatrix;\nuniform vec3 cameraPosition;\nuniform bool isOrthographic;\n' + ENCODE + assemble(shader.fragmentShader);
  let out = '';
  for (const [ext, src] of [['vert', vert], ['frag', frag]] as const) {
    const file = join(dir, `${name}.${ext}`);
    writeFileSync(file, src);
    try {
      execFileSync('glslangValidator', [file], { encoding: 'utf8' });
    } catch (e) {
      out += `${name}.${ext}: ${(e as { stdout: string }).stdout.split('\n').filter((l) => l.startsWith('ERROR')).slice(0, 4).join('\n')}\n`;
    }
  }
  return out;
}

describe.skipIf(!glslang)("the crowd's programs compile", () => {
  it('every body part, gun and held thing, the far figures, their shadows, the flash and the marks', { timeout: 60_000 }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'crowd-glsl-'));
    const cv = new CrowdView();
    const seen = new Set<string>();
    let out = '';
    cv.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      const key = `${mat.customProgramCacheKey()}:${mat.vertexColors}`;
      if (!seen.has(key)) {
        seen.add(key);
        out += complaints(dir, `${seen.size}-${mesh.name || 'part'}`, mat, mesh, THREE.ShaderLib.physical);
      }
      const shadow = mesh.customDepthMaterial;
      if (shadow && !seen.has(shadow.uuid)) {
        seen.add(shadow.uuid);
        out += complaints(dir, `${seen.size}-${mesh.name || 'part'}-shadow`, shadow, mesh, THREE.ShaderLib.depth);
      }
    });
    for (const m of [new Flashes(4).mesh, new Marks(4).mesh]) out += complaints(dir, m.name || m.uuid, m.material as THREE.ShaderMaterial, m, m.material as THREE.ShaderMaterial);
    rmSync(dir, { recursive: true });
    expect(seen.size).toBeGreaterThan(12);
    expect(out).toBe('');
  });
});
