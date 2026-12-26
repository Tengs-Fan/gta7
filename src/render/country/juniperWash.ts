// The ship disturbs the cove while the crossing is visible. One transparent
// draw, reusing the sea displacement and the existing exhaust noise texture.
import * as THREE from 'three';
import { ferryPose } from '../../sim/lastSailing';
import { WATER_Y } from '../../world/constants';
import { puffNoiseTexture } from '../fx/noise';
import { waveUniformsOf, type SeaWaveUniforms } from '../sea';
import { SEA_WAVES_GLSL } from '../waves';
import { juniperWaterline } from './juniper';

/** Waterline at the stern, where the fresh churn joins the longer wake. */
export const JUNIPER_STERN_Z = -19.5;

// Draw the broken lamplight first. The water curled up beside the hull
// washes it out. Above the ship the two exhausts share this same batch.
const BOIL = -1, WASH = 0, LIGHT = 1, SMOKE = 2;
const STEPS = 12, SECONDS = 3;
const SIGNS = [-1, 1] as const;

function buildWash(g: THREE.BufferGeometry): void {
  const p: number[] = [], uv: number[] = [], source: number[] = [], index: number[] = [];
  const vertex = (x: number, y: number, z: number, u: number, v: number, kind: number, a = 0, b = 0, c = 0) => {
    p.push(x, y, z);
    uv.push(u, v);
    source.push(kind, a, b, c);
  };
  const bridge = (i: number, stride: number) => {
    index.push(i, i + 1, i + stride, i + 1, i + stride + 1, i + stride);
  };

  // The wide cabin lights, then the brass lamps flanking each loading gate.
  // The shader projects each streak towards the eye from its actual lamp.
  const light = (x: number, y: number, z: number, half: number, k: number, facing: number) => {
    for (let i = 0; i <= 6; i++) {
      if (i < 6) bridge(p.length / 3, 2);
      for (const s of SIGNS) vertex(x, y, z, s, i / 6, LIGHT, half, k, facing);
    }
  };
  for (const s of SIGNS) {
    for (let i = -3; i <= 3; i++) light(4.75 * s, 3.49, 3.56 * i, 1.84, 0.82 + 0.17 * Math.sin(3.4 * i), s);
    for (let i = -3.5; i <= 3.5; i++) light(3.57 * s, 6.29, 2.245 * i, 1.27, 0.49, s);
    for (const d of SIGNS) {
      light(3.91 * s, 6.61, 14.68 * d, 0.76, 0.97, s);
      light(3.16 * s, 2.89, 20.15 * d, 0.93, 1.11, 2 * d);
    }
  }

  // The water just churned up by the screw, handing off to BoatWakes.
  for (let i = 0; i <= STEPS; i++) {
    for (let j = 0; j <= 6; j++) {
      if (i < STEPS && j < 6) bridge(p.length / 3, 7);
      vertex(0, 0, 0, j / 3 - 1, i / STEPS, BOIL, i);
    }
  }

  // Parallel offsets of the hull at its waterline. The inner edge disappears
  // under the boot stripe, the outer edge gives the bow wave space to fan out.
  const half = juniperWaterline();
  const side = [...half.slice(1).reverse().map(({ x, z }) => ({ x, z: -z })), ...half];
  const ring = [...side, ...side.slice().reverse().map(({ x, z }) => ({ x: -x, z }))];
  const offsets = [-0.52, 0, 0.13, 0.27, 0.48, 0.77, 1.15, 1.65, 2.25, 2.95, 3.7, 4.55, 5.4, 6.4];
  for (let i = 0; i <= ring.length; i++) {
    const { x, z } = ring[i % ring.length]!;
    const a = ring[(i + ring.length - 1) % ring.length]!, b = ring[(i + 1) % ring.length]!;
    const normal = new THREE.Vector2(z - a.z, a.x - x).normalize()
      .add(new THREE.Vector2(b.z - z, x - b.x).normalize()).normalize();
    for (let j = 0; j < offsets.length; j++) {
      if (i < ring.length && j + 1 < offsets.length) bridge(p.length / 3, offsets.length);
      const d = offsets[j]!;
      vertex(x + d * normal.x, 0, z + d * normal.y, d, z, WASH);
    }
  }

  for (const s of SIGNS) for (let i = 0; i < 13; i++) {
    bridge(p.length / 3, 2);
    for (const v of SIGNS) for (const u of SIGNS) vertex(0, 12.56, 0.88 * s, u, v, SMOKE, (i + 0.23 * s) / 13, i + 14 * s);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aSource', new THREE.Float32BufferAttribute(source, 4));
  g.setIndex(index);
  // Includes the far ends of the light trails and the stern wash.
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 54);
}

const vertexShader = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
${SEA_WAVES_GLSL}
attribute vec4 aSource;
uniform float uTime;
uniform float uSpeed;
uniform vec4 uStern[${STEPS + 1}];
varying vec4 vPatch;
varying vec2 vWater;

void main() {
  vec3 at = (modelMatrix * vec4(position, 1.0)).xyz;
  vec2 across = modelMatrix[0].xz;
  vec2 bow = modelMatrix[2].xz;
  float kind = aSource.x;
  vPatch = vec4(uv, 1.0, kind);
  if (kind == ${SMOKE}.0) {
    // Exhaust rises quickly out of the two liners. It leaves the ship's
    // slipstream, rolls out in the wind and dissipates astern.
    float life = uTime * 0.41 + aSource.y;
    float t = fract(life);
    float seed = floor(life) * 3.827 + aSource.z * 8.243;
    float travel = uSpeed * 2.44 * t * (0.26 + 0.7 * smoothstep(0.0, 0.72, t));
    at.xz += across * t * (0.9 + 0.46 * cos(seed + t)) - bow * travel;
    at.y += t * (7.33 - 2.79 * t + 0.56 * sin(seed));
    float width = 0.59 + (2.47 + 0.4 * cos(seed)) * t;
    at += (vec3(uv.x, uv.y * 0.88, 0.0) * mat3(viewMatrix)) * width;
    vWater = vec2(seed, abs(dot(normalize(cameraPosition.xz - at.xz), bow)));
    vPatch.z = t;
  } else {
    float level = 0.035;
    if (kind == ${BOIL}.0) {
      vec4 stern = uStern[int(aSource.y)];
      at.xz = stern.xy + stern.zw * uv.x * (4.8 + 4.1 * uv.y);
      vPatch.z = smoothstep(0.2, 1.5, uTime - ${SECONDS}.0 * uv.y);
    } else if (kind == ${LIGHT}.0) {
      // The reflection of a lamp at height h lies h / (h + eye height)
      // of the distance to the camera. Wave slopes scatter it along this ray.
      vec2 ray = cameraPosition.xz - at.xz;
      float dist = max(0.01, length(ray));
      ray /= dist;
      vec2 facing = (abs(aSource.w) > 1.5 ? bow : across) * sign(aSource.w);
      float seen = smoothstep(0.06, 0.45, dot(ray, facing));
      float h = at.y - (${WATER_Y.toFixed(1)});
      float mirror = h * dist / (h + max(0.1, cameraPosition.y - (${WATER_Y.toFixed(1)})));
      float run = min(dist * 0.72, 25.0) * uv.y;
      float spread = aSource.y * (1.12 - run / dist) * seen;
      at.xz += ray * run + vec2(-ray.y, ray.x) * (uv.x * spread);
      vPatch.y = (run - mirror) / max(3.0, mirror);
      vPatch.z = aSource.z * seen * smoothstep(0.0, 0.12, uv.y) * (1.0 - smoothstep(0.75, 1.0, uv.y));
    } else {
      float nose = smoothstep(-8.0, 18.6, uv.y);
      float stern = smoothstep(12.0, 19.2, -uv.y);
      float d = uv.x - 0.23 - 0.27 * max(0.0, 15.3 - uv.y);
      float high = nose * exp(-5.4 * d * d) + 0.42 * stern * exp(-0.66 * uv.x * uv.x);
      level += (0.082 + uSpeed * 0.058) * high * (1.0 + 0.21 * sin(uv.y * 1.2 + uTime * 5.4));
      vPatch.z = high;
    }
    vWater = at.xz;
    at.y = ${WATER_Y.toFixed(1)} + level;
    if (uDisplace > 0.0) at += uDisplace * seaDisplace(at.xz);
  }
  vec4 mvPosition = viewMatrix * vec4(at, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const fragmentShader = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
varying vec4 vPatch;
varying vec2 vWater;
uniform float uTime;
uniform float uFade;
uniform sampler2D uNoise;
uniform vec3 uLight;

vec4 exhaust() {
  float t = vPatch.z;
  vec2 p = vPatch.xy;
  float r = length(p);
  vec2 seed = vec2(vWater.x, vWater.x * 0.41);
  vec4 a = texture2D(uNoise, p * 0.34 + seed);
  vec4 b = texture2D(uNoise, p * 0.91 + seed.yx - vec2(0.0, t * 0.48));
  float shape = 1.0 - r + 0.51 * (a.r - 0.5) + 0.28 * (b.g - 0.5);
  float cloud = smoothstep(0.08, 0.77, shape) * (1.0 - smoothstep(0.51, 1.0, r));
  float k = smoothstep(0.0, 0.04, t) * (1.0 - smoothstep(0.20, 1.0, t));
  // The puffs almost overlap when seen down the length of the ship.
  k *= 1.0 - 0.52 * smoothstep(0.65, 1.0, vWater.y);
  vec3 ash = mix(vec3(0.31, 0.32, 0.35), vec3(0.024, 0.027, 0.034), cloud);
  return vec4(ash * uLight, 0.31 * k * cloud);
}

vec4 lamplight() {
  // Ridges catch the light when they face the eye. Break the streak
  // across that direction even when seen almost along the hull.
  vec2 drift = uTime * vec2(0.024, -0.14);
  vec4 ripple = texture2D(uNoise, vWater * 0.116 + 0.63 * drift);
  float range = length(cameraPosition.xz - vWater) + 0.60 * (ripple.r - 0.5);
  vec2 across = vec2(dot(vWater, vec2(0.78, 0.43)) + 0.86 * (ripple.a - 0.5), range);
  vec4 a = texture2D(uNoise, across * vec2(0.184, 0.796) + drift);
  vec4 b = texture2D(uNoise, vWater * vec2(0.347, 0.68) + 0.15 * ripple.gr - drift);
  float x = abs(vPatch.x + 0.84 * (a.a - 0.5) + 0.57 * (ripple.g - 0.5));
  float line = 1.0 - smoothstep(0.13, 0.91, x);
  float along = exp(-2.25 * vPatch.y * vPatch.y);
  float fleck = smoothstep(0.55, 0.79, 0.57 * a.r + 0.43 * b.g);
  float strength = vPatch.z * along * line * (1.0 - smoothstep(0.7, 1.0, abs(vPatch.x)));
  strength *= 1.0 - 0.76 * smoothstep(0.15, 0.68, uLight.r);
  vec3 amber = mix(vec3(0.48, 0.143, 0.024), vec3(0.94, 0.42, 0.14), fleck);
  return vec4(amber, strength * (0.025 + 0.46 * fleck));
}

vec4 disturbed() {
  // Flow past the hull in world space. Wind combs the froth left on
  // either side into long, interrupted threads among the larger eddies.
  vec2 p = vWater + vec2(0.043, -0.08) * uTime;
  vec4 swell = texture2D(uNoise, p * 0.124);
  vec4 curl = texture2D(uNoise, p * 0.431 + swell.ra * 0.12);
  vec4 film = texture2D(uNoise, p * 1.41 + curl.rg * 0.19);
  float net = 0.43 * curl.g + 0.34 * film.b + 0.23 * swell.g;
  vec3 salt = mix(vec3(0.23, 0.56, 0.63), vec3(0.87, 0.97, 1.0), smoothstep(0.22, 0.7, net));
  salt *= 0.057 + 0.87 * sqrt(uLight);
  if (vPatch.w < -0.5) {
    float age = vPatch.y;
    float q = abs(vPatch.x + 0.29 * (swell.a - 0.5) + 0.13 * (curl.r - 0.5));
    float jet = 1.0 - smoothstep(0.06, 0.54, q);
    float ridge = 1.0 - smoothstep(0.03, 0.23, abs(q - 0.69));
    float churn = (0.15 + 0.76 * smoothstep(0.39, 0.73, net)) * (0.53 * jet + 0.27 * ridge + 0.18);
    float boil = smoothstep(0.0, 0.12, age) * (1.0 - smoothstep(0.09, 1.0, age));
    return vec4(salt, vPatch.z * churn * boil * (1.0 - smoothstep(0.72, 0.99, abs(vPatch.x))));
  }
  float d = max(0.0, vPatch.x);
  float z = vPatch.y;
  float nose = smoothstep(-9.0, 17.4, z);
  float stern = smoothstep(8.0, 19.2, -z);
  float crest = abs(d - 0.23 - 0.27 * max(0.0, 15.3 - z) + 1.1 * (swell.r - 0.5) + 0.53 * (curl.a - 0.5));
  float broad = 0.76 + 1.05 * swell.a;
  float roll = 1.0 - smoothstep(0.08, broad, crest);
  float boil = exp(-d * (1.68 - 1.17 * stern));
  float air = clamp(roll * nose * 0.83 + boil * (0.36 + 0.48 * swell.r + 0.57 * stern) + vPatch.z * 0.32, 0.0, 1.0);
  float foam = air * (0.19 + 0.71 * smoothstep(0.51 - 0.31 * air, 0.77 - 0.31 * air, net));
  float shadow = (0.83 - 0.23 * swell.g) * exp(-0.47 * d);
  float alpha = foam + shadow * (1.0 - foam);
  vec3 deep = vec3(0.004, 0.035, 0.053) * uLight;
  return vec4(mix(deep, salt, foam / max(0.001, alpha)), alpha * (1.0 - smoothstep(4.25, 6.4, d)));
}

void main() {
  vec4 effect;
  if (vPatch.w > 1.5) effect = exhaust();
  else if (vPatch.w > 0.5) effect = lamplight();
  else effect = disturbed();
  effect.a *= uFade;
  if (effect.a < 0.003) discard;
  gl_FragColor = effect;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export function juniperWash() {
  const uTime = { value: 0 }, uSpeed = { value: 0 }, uFade = { value: 0 };
  const stern = new Float32Array(4 * (STEPS + 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime, uSpeed, uFade, uStern: { value: stern } },
    vertexShader, fragmentShader, fog: true, depthWrite: false, transparent: true,
    side: THREE.DoubleSide, forceSinglePass: true,
  });
  // Warm the program with the other hidden effects, but defer the geometry
  // until the bell rings. Three includes a position attribute in its program
  // key even when the attribute is empty.
  const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([], 3));
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.name = 'juniper-wash';
  mesh.renderOrder = 1;
  mesh.matrixAutoUpdate = false;
  return {
    mesh,
    update(t: number, speed: number, sea: SeaWaveUniforms, light: THREE.Color) {
      if (!mesh.geometry.index) {
        buildWash(mesh.geometry);
        Object.assign(mat.uniforms, waveUniformsOf(sea), {
          uLight: { value: light }, uNoise: { value: puffNoiseTexture() },
        });
      }
      uTime.value = t;
      uSpeed.value = speed;
      uFade.value = mat.opacity;
      // The cove's tight turn swings the stern out. Leave the foam where
      // the screw passed, even after a frame skip or a cut to the rail.
      for (let i = 0; i <= STEPS; i++) {
        const p = ferryPose(t - SECONDS * i / STEPS);
        const dx = Math.sin(p.yaw), dz = Math.cos(p.yaw);
        stern[4 * i] = p.x + JUNIPER_STERN_Z * dx;
        stern[4 * i + 1] = p.z + JUNIPER_STERN_Z * dz;
        stern[4 * i + 2] = dz;
        stern[4 * i + 3] = -dx;
      }
    },
  };
}
