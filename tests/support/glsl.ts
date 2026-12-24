// Puts a material's two shader stages together as three's WebGLProgram would and compiles them with glslangValidator
// (GLSL ES 3.00), so a patched material's shader errors show in a unit test. `glslang` is false where it is not installed.

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as THREE from 'three';
import { installHaze } from '../../src/render/haze';

// As the renderer does before it builds a program.
installHaze();

export const glslang = spawnSync('glslangValidator', ['--version']).status === 0;

export interface Stages {
  uniforms: Record<string, THREE.IUniform>;
  vertexShader: string;
  fragmentShader: string;
}

/** A built-in or shader material's stages after its onBeforeCompile. */
export function stagesOf(m: THREE.Material): Stages {
  const lib = m instanceof THREE.ShaderMaterial ? m : m instanceof THREE.MeshLambertMaterial ? THREE.ShaderLib.lambert : THREE.ShaderLib.standard;
  const sh = { uniforms: THREE.UniformsUtils.clone(lib.uniforms), vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
  m.onBeforeCompile(sh as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
  return sh;
}

const COUNTS: Record<string, number> = { NUM_DIR_LIGHTS: 1, NUM_DIR_LIGHT_SHADOWS: 1, NUM_HEMI_LIGHTS: 1 };
const LOOP = /#pragma unroll_loop_start\s+for\s*\(\s*int\s+i\s*=\s*(\d+)\s*;\s*i\s*<\s*(\d+)\s*;\s*i\s*\+\+\s*\)\s*{([\s\S]+?)}\s+#pragma unroll_loop_end/g;
const include = (s: string): string => s.replace(/^[ \t]*#include +<([\w\d./]+)>/gm, (_m, k: string) => include((THREE.ShaderChunk as Record<string, string>)[k] ?? `#error missing chunk ${k}`));
const finish = (s: string): string =>
  include(s)
    .replace(/\b(NUM_[A-Z_]+|UNION_CLIPPING_PLANES)\b/g, (k) => String(COUNTS[k] ?? 0))
    .replace(LOOP, (_m, a: string, b: string, body: string) => {
      let out = '';
      for (let i = Number(a); i < Number(b); i++) out += body.replace(/\[\s*i\s*\]/g, `[ ${i} ]`).replace(/UNROLLED_LOOP_INDEX/g, String(i));
      return out;
    });

function defines(m: THREE.Material): string[] {
  const d = Object.entries((m as { defines?: Record<string, unknown> }).defines ?? {}).map(([k, v]) => `${k} ${String(v)}`);
  // glslang keeps the name average for itself, which three's bloom chunk uses.
  d.push('average three_average');
  if (m instanceof THREE.ShaderMaterial) return d;
  const s = m as THREE.MeshStandardMaterial;
  if (s.map) d.push('USE_MAP', 'MAP_UV uv');
  if (s.emissiveMap) d.push('USE_EMISSIVEMAP', 'EMISSIVEMAP_UV uv');
  if (s.normalMap) d.push('USE_NORMALMAP', 'USE_NORMALMAP_TANGENTSPACE', 'NORMALMAP_UV uv');
  if (s.roughnessMap) d.push('USE_ROUGHNESSMAP', 'ROUGHNESSMAP_UV uv');
  if (s.vertexColors) d.push('USE_COLOR');
  if (s.side === THREE.DoubleSide) d.push('DOUBLE_SIDED');
  return [...d, 'USE_SHADOWMAP', 'SHADOWMAP_TYPE_PCF', 'USE_FOG'];
}

/** What glslangValidator says against a material's stages ('' when both compile). `extra` are more names to define (USE_INSTANCING). */
export function shaderErrors(m: THREE.Material, extra: readonly string[] = []): string {
  const sh = stagesOf(m);
  const defs = [...defines(m), ...extra];
  const top = `#version 300 es\n${[...new Set(defs)].map((d) => `#define ${d}`).join('\n')}\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\nprecision highp sampler2DShadow;\nprecision highp samplerCube;\nprecision highp sampler3D;\nprecision highp sampler2DArray;\n`;
  const vertex = `${top}#define attribute in\n#define varying out\n#define texture2D texture\nuniform mat4 modelMatrix;\nuniform mat4 modelViewMatrix;\nuniform mat4 projectionMatrix;\nuniform mat4 viewMatrix;\nuniform mat3 normalMatrix;\nuniform vec3 cameraPosition;\nuniform bool isOrthographic;\n#ifdef USE_INSTANCING\nin mat4 instanceMatrix;\n#endif\n#ifdef USE_INSTANCING_COLOR\nin vec3 instanceColor;\n#endif\nin vec3 position;\nin vec3 normal;\nin vec2 uv;\n#ifdef USE_COLOR\nin vec3 color;\n#endif\n`;
  const fragment = `${top}#define varying in\nlayout(location = 0) out highp vec4 pc_fragColor;\n#define gl_FragColor pc_fragColor\n#define texture2D texture\n#define textureCube texture\nuniform mat4 viewMatrix;\nuniform vec3 cameraPosition;\nuniform bool isOrthographic;\nvec3 toneMapping(vec3 c) { return c; }\nvec4 linearToOutputTexel(vec4 v) { return v; }\n`;
  const dir = mkdtempSync(join(tmpdir(), 'gta7-glsl-'));
  let out = '';
  for (const [name, text] of [['m.vert', vertex + finish(sh.vertexShader)], ['m.frag', fragment + finish(sh.fragmentShader)]] as const) {
    const f = join(dir, name);
    writeFileSync(f, text);
    try {
      execFileSync('glslangValidator', [f], { stdio: 'pipe' });
    } catch (e) {
      out += `${f}\n${String((e as { stdout?: Buffer }).stdout ?? e).slice(0, 2000)}\n`;
    }
  }
  return out;
}
