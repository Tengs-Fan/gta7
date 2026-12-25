// A car carries water out from under the rain. Its finish dries faster at speed,
// and runoff moves across the panel in car space, independent of camera motion.
import * as THREE from 'three';

/** Coverage, elapsed runoff, distance through the air, and the strength of fresh rain. */
export class CarRain extends THREE.Vector4 {
  constructor() {
    super(0, 0, 0, 0);
  }

  advance(dt: number, rain: number, speed: number): void {
    const wind = Math.min(1, Math.abs(speed) / 32);
    const rate = rain > this.x ? 1.75 : 0.07 + 0.22 * wind;
    this.x += (rain - this.x) * (1 - Math.exp(-rate * dt));
    if (this.x < 0.002 && rain === 0) this.x = 0;
    this.y += dt * this.x;
    this.z += dt * wind * this.x;
    this.w = rain;
  }
}

// Only the reflective finishes of the car this camera follows use the detailed
// film. Shared traffic materials keep the same program and a dry uniform.
export const carFilms = new WeakMap<THREE.Material, CarRain>();
const dry = new CarRain();

const PARS = /* glsl */ `
uniform vec4 carRain;
varying vec3 vRainPoint;
varying vec3 vRainAxis;
vec3 beadHash(vec2 id) {
  vec3 v = fract(id.xyx * vec3(0.1031, 0.1030, 0.0973));
  v += dot(v, v.yxz + 33.33);
  return fract((v.xxy + v.yzz) * v.zyx);
}
// A spherical cap on a panel. The two slope components bend the reflected
// ray, the third component masks the darkened paint under the lens.
vec3 bead(vec2 uv, float footprint, float amount, float flow) {
  vec3 seed = beadHash(floor(uv));
  vec2 p = fract(uv) - 0.5 - (seed.xy - 0.5) * vec2(0.55, 0.34);
  p.y *= 1.0 - 0.5 * flow;
  float radius = 0.06 + 0.12 * seed.z * seed.z;
  float aa = max(0.015, footprint * 0.5);
  float mask = (1.0 - smoothstep(radius - aa, radius + aa, length(p)))
    * smoothstep(0.0, 0.19, amount - fract(seed.x * 31.73))
    * (1.0 - smoothstep(0.22, 0.65, footprint));
  return vec3(p / radius, 1.0) * mask;
}
`;

const FILM = /* glsl */ `
if (carRain.x > 0.001 && gl_FrontFacing) {
  vec3 axis = abs(normalize(vRainAxis));
  bool flatPanel = axis.y > max(axis.x, axis.z);
  bool side = axis.x > axis.z;
  vec2 uv = flatPanel ? vRainPoint.xz : vec2(side ? vRainPoint.z : vRainPoint.x, vRainPoint.y);
  // A second, sparse layer slips down inclined glass and streams back over the roof.
  vec2 shift = flatPanel ? vec2(0.0, carRain.z * 0.42) : vec2(side ? carRain.z * 0.17 : 0.0, carRain.y * 0.086);
  float footprint = max(length(dFdx(uv)), length(dFdy(uv)));
  vec3 lens = bead(uv * 18.0, footprint * 18.0, carRain.x, 0.0);
  lens += bead((uv + shift) * 10.5 + 19.2, footprint * 10.5, carRain.x * (0.32 + 0.25 * carRain.w), 1.0);
  // Convert the panel-space slopes to the view frame using the screen derivatives.
  vec3 dx = -dFdx(vViewPosition), dy = -dFdy(vViewPosition);
  vec3 tx = cross(dy, normal), ty = cross(normal, dx);
  vec3 tangent = tx * dFdx(uv.x) + ty * dFdy(uv.x);
  vec3 bitangent = tx * dFdx(uv.y) + ty * dFdy(uv.y);
  float scale = inversesqrt(max(1e-20, max(dot(tangent,tangent), dot(bitangent,bitangent))));
  vec3 bend = (tangent * lens.x + bitangent * lens.y) * scale;
  #ifdef USE_CLEARCOAT
    clearcoatNormal = normalize(clearcoatNormal + 0.39 * bend);
    diffuseColor.rgb *= 1.0 - 0.12 * carRain.x - 0.19 * min(lens.z, 1.0);
  #else
    normal = normalize(normal + 0.46 * bend);
    diffuseColor.a = mix(diffuseColor.a, 0.74, 0.5 * min(lens.z, 1.0));
  #endif
}
`;

export function filmPatch(shader: THREE.WebGLProgramParametersWithUniforms, material: THREE.Material): void {
  shader.uniforms.carRain = { value: carFilms.get(material) ?? dry };
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vRainPoint;\nvarying vec3 vRainAxis;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRainPoint = position;\nvRainAxis = normal;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n' + PARS)
    .replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\n' + FILM);
}
