// Street windows trace into the same metre grid as the city's indirect light.
// The grid contains the static skyline and the ground beneath it. Window detail
// is reconstructed on the hit surface, so no second rendering of the city is needed.

import type * as THREE from 'three';
import { CANYON_MIN, CANYON_SIZE } from '../canyonLight';
import type { BuildingUniforms } from './facadeShader';

const PARS = /* glsl */ `
#if defined(USE_LIGHT_PROBES) && defined(USE_ENVMAP) && defined(RE_IndirectSpecular)
#define GTA7_PANE
uniform highp sampler2D uStreetMap;
uniform float uStreetTrace;
vec2 streetUv(vec3 p) {
  return (p.xz - ${CANYON_MIN.toFixed(1)}) / ${CANYON_SIZE.toFixed(1)};
}
vec4 streetCell(vec3 p) {
  return textureLod(uStreetMap, streetUv(p), 0.0);
}
// Step across the street, then refine the first crossing. Offset from the
// original wall so oblique rays don't graze its own rasterised footprint.
vec4 reflectedBlock(vec3 p, vec3 r, float limit, out float t) {
  float prev = 0.0;
  for (int i = 0; i < 19; i++) {
    float d = min(limit, 2.0 + float(i) * (2.5 + 0.21 * float(i)));
    vec3 q = p + r * d;
    vec4 cell = streetCell(q);
    if (cell.r > q.y) {
      for (int j = 0; j < 5; j++) {
        float mid = (d + prev) * 0.5;
        vec3 test = p + r * mid;
        vec4 at = streetCell(test);
        if (at.r > test.y) {
          d = mid;
          cell = at;
        } else prev = mid;
      }
      t = d;
      return cell;
    }
    if (d >= limit) break;
    prev = d;
  }
  t = limit;
  return vec4(0.0);
}
#endif
`;

export const TRACE = /* glsl */ `
#ifdef GTA7_PANE
vec3 paneRadiance = radiance;
float paneWeight = 0.0;
if (gGlass > 0.01 && uStreetTrace > 0.5) {
  vec3 r = transformDirectionByInverseViewMatrix(reflect(-geometryViewDir, geometryNormal), viewMatrix);
  float away = length(gPos - cameraPosition);
  paneWeight = gGlass * gta7InCity(streetUv(gPos)) * (1.0 - smoothstep(80.0, 155.0, away));
  if (paneWeight > 0.01) {
    vec3 p = gPos + 0.82 * gN;
    float down = r.y < -0.001 ? max(0.0, p.y - 0.15) / -r.y : 1e4;
    float t;
    vec4 wall = reflectedBlock(p, r, min(110.0, down), t);
    vec3 hit = p + t * r;
    vec3 sky = GTA7_SKY * RECIPROCAL_PI;
    vec3 sun = GTA7_SUN * RECIPROCAL_PI;
    vec3 lightDir = vec3(0.0, 1.0, 0.0);
    #if NUM_DIR_LIGHTS > 0
      lightDir = transformDirectionByInverseViewMatrix(directionalLights[0].direction, viewMatrix);
    #endif
    if (wall.r > 0.0) {
      // Use the neighbouring heights to tell a front from a return around a corner.
      vec2 side = vec2(1.5, 0.0);
      vec2 slope = vec2(
        streetCell(hit - side.xyy).r - streetCell(hit + side.xyy).r,
        streetCell(hit - side.yyx).r - streetCell(hit + side.yyx).r);
      vec3 n = dot(slope, slope) < 0.1 ? -gN : normalize(vec3(slope.x, 0.0, slope.y));
      float sunny = gta7CitySun(hit, n) * max(dot(n, lightDir), 0.0);
      float height = clamp(hit.y / wall.r, 0.0, 1.0);
      vec3 block = wall.gba * (sky * (0.49 + height * 0.42) + sun * sunny);
      vec2 w = vec2(dot(hit.xz, vec2(n.z, -n.x)) / 2.85, hit.y / 3.45);
      vec2 uv = abs(fract(w) - 0.5);
      float blur = clamp(0.012 + (t + away) * 0.00065, 0.02, 0.18);
      vec2 edge = 1.0 - smoothstep(vec2(0.36, 0.31) - blur, vec2(0.36, 0.31) + blur, uv);
      float window = edge.x * edge.y;
      float lamp = step(0.69, nightHash(floor(w) + wall.r)) * GTA7_LAMPS.x;
      vec3 glass = sky * vec3(0.09, 0.13, 0.19) + lamp * vec3(0.19, 0.128, 0.074);
      vec3 face = mix(block, glass, window);
      float roof = smoothstep(0.0, 0.18 + 0.012 * t, wall.r - hit.y);
      paneRadiance = mix(radiance, face, roof * (1.0 - smoothstep(62.0, 110.0, t)));
    } else if (down < 110.0) {
      float sunny = gta7CitySun(hit, vec3(0.0)) * max(0.0, lightDir.y);
      vec3 ground = streetCell(hit).gba * (sky * 0.55 + sun * sunny);
      paneRadiance = mix(ground, radiance, smoothstep(62.0, 110.0, t));
    }
  }
}
#endif
`;

export function traceStreet(shader: THREE.WebGLProgramParametersWithUniforms, bu: BuildingUniforms): void {
  if (!bu.streetMap) return;
  shader.uniforms.uStreetMap = bu.streetMap;
  shader.uniforms.uStreetTrace = bu.parallax;
  shader.fragmentShader = shader.fragmentShader.replace('void main() {', PARS + '\nvoid main() {');
}
