// A breath is short enough to draw from its age alone, even the film
// of foam left on the swell and the last wisp drifting in the wind.
import * as THREE from 'three';
import { WATER_Y } from '../../world/constants';
import { waveUniformsOf, type SeaUniforms } from '../sea';
import { foamLaceGlsl } from '../shoreFoam';
import { SEA_WAVES_GLSL } from '../waves';
import { CALF, ORCA_MARKINGS, ORCA_VERTEX, orcaSkin } from './tideglassOrcas';

const LIGHT = /* glsl */`
uniform vec3 uHorizonAway, uSkySunHalo;
uniform float uNight;
uniform float fogNear, fogFar;
uniform vec3 fogColor;
vec3 sky() {
  return uHorizonAway + mix(vec3(0.19, 0.23, 0.27), vec3(0.035, 0.054, 0.084), uNight);
}
`;
const FINISH = /* glsl */`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(fogNear, fogFar, depth));
}`;

const SKIN = LIGHT + /* glsl */`
uniform vec3 uSkySunDir, uMoonDir;
uniform float uMoon, uWater;
uniform sampler2D uFoamTex;
` + ORCA_MARKINGS + /* glsl */`
  // Wet skin mirrors a bright band of horizon between dark sea and blue sky.
  vec3 r = reflect(-v, n);
  vec3 horizon = mix(sky(), vec3(dot(sky(), vec3(0.21, 0.72, 0.07))), 0.38);
  float sheet = texture2D(uFoamTex, vec2(vRest.z * 0.42, vRest.y * 0.18 + 0.071 * uSwim.x)).r - 0.5;
  float elevation = r.y + 0.053 * sheet;
  vec3 reflected = horizon * mix(vec3(0.03, 0.073, 0.11), vec3(0.31, 0.43, 0.56), smoothstep(-0.09, 0.24, r.y));
  reflected += horizon * (0.92 * exp(-11.0 * abs(elevation - 0.21)));
  vec3 pigment = mix(vec3(0.002, 0.004, 0.007), vec3(0.12, 0.17, 0.19), grey * (1.0 - 0.31 * uYoung));
  pigment = mix(pigment, mix(vec3(0.85, 0.94, 1.0), vec3(1.0, 0.91, 0.73), uYoung), cream);
  pigment += 0.069 * silver;
  vec3 col = pigment * (horizon * (0.33 + 0.23 * n.y) + uSkySunHalo * (0.18 + 0.77 * max(0.0, dot(n, uSkySunDir))));
  col += reflected * (0.049 + 0.57 * pow(1.0 - face, 4.5));
  col += horizon * ((0.048 + 0.029 * sheet) * exp(-12.0 * abs(elevation - 0.68)) * smoothstep(0.09, 0.62, n.y));
  float shine = max(0.0, dot(r, uSkySunDir));
  col += uSkySunHalo * (0.46 * pow(shine, 61.0) + 2.1 * pow(shine, 310.0));
  col += vec3(0.16, 0.21, 0.27) * uMoon * pow(max(0.0, dot(r, uMoonDir)), 82.0);
  // Water running off the back leaves a broken silver lip at the waterline.
  vec2 run = vec2(vRest.z, vWorld.y) * vec2(0.63, 0.46) + uSwim.x * vec2(1.83, 0.59);
  float film = texture2D(uFoamTex, run).r;
  float wet = 1.0 - smoothstep(0.0, 0.043 + 0.091 * film, abs(vWorld.y - uWater));
  col += horizon * wet * (0.19 + 0.41 * film * film);
  gl_FragColor = vec4(col * (1.0 - 0.84 * crease), 1.0);
` + FINISH;

const SURFACE = /* glsl */`
#include <common>
${SEA_WAVES_GLSL}
varying vec2 vTrack;
varying vec3 vWorld;
void main() {
  vTrack = position.xz;
  vec3 w = (modelMatrix * vec4(position, 1.0)).xyz;
  vWorld = w + uDisplace * seaDisplace(w.xz);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

const WASH = LIGHT + /* glsl */`
varying vec2 vTrack;
varying vec3 vWorld;
uniform vec4 uRoll; // seconds about the crest, speed, curvature, size
uniform float uStrength;
${foamLaceGlsl(2)}
void main() {
  float depth = length(cameraPosition - vWorld);
  float t = uRoll.x, scale = uRoll.w;
  vec2 p = vec2(vTrack.x - 0.5 * uRoll.z * vTrack.y * vTrack.y, vTrack.y) / scale;
  vec2 w = vWorld.xz;
  float px = max(length(dFdx(w)), length(dFdy(w)));
  float curl = texture2D(uFoamTex, w * 0.092 + t * vec2(0.012, -0.021)).r - 0.5;
  // A bow wave parts at the melon. Each section of the trail then spreads
  // across the track and thins out on the water the two have left behind.
  float passed = t - vTrack.y / uRoll.y;
  float age = max(0.0, passed + 0.41 * scale);
  float along = abs(vTrack.y / uRoll.y);
  float width = 0.55 + 0.72 * age + 0.39 * curl;
  float x = abs(p.x);
  float d = x - width;
  float arms = exp(-abs(d) * (6.4 - 0.6 * age));
  arms += 0.39 * exp(-abs(d - 0.54) * 9.5);
  float wash = exp(-2.1 * x * x / (width * width));
  float edge = 1.0 - smoothstep(0.37, 1.81, along);
  float trail = edge * smoothstep(-0.83, -0.09, passed / scale) * (1.0 - smoothstep(0.52, 5.48, age));
  float longAxis = p.y - (uRoll.y * t / scale + 0.41 - 1.1 * t);
  float hull = length(vec2(x, 0.33 * longAxis));
  float line = abs(hull - 0.81 + 0.21 * curl + 0.28 * t * t);
  float near = 1.0 - smoothstep(0.45, 1.57, abs(t));
  float collar = near * exp(-5.5 * line);
  float shadow = near * (1.0 - smoothstep(0.25, 2.0, hull + 0.45 * curl));
  // A smooth patch spreads above the downstroke as the stock sinks away.
  float pool = length(vec2(1.13 * p.x, 0.88 * p.y)) + 0.23 * curl;
  float boil = smoothstep(0.9, 1.9, t) * (1.0 - smoothstep(2.3, 6.0, t));
  float rim = exp(-8.7 * abs(pool - 0.53 * t));
  float foam = collar + (0.58 * arms + 0.24 * wash) * trail + 0.37 * boil * rim;
  float white = foamLace(w + 0.32 * curl, min(1.0, foam), px);
  float alpha = clamp(0.57 * shadow + 0.29 * foam + 0.55 * white, 0.0, 0.92);
  vec3 light = sky() * 0.91 + 0.36 * uSkySunHalo;
  vec3 colour = mix(vec3(0.09, 0.37, 0.41), vec3(0.001, 0.01, 0.015), shadow);
  alpha += 0.36 * boil * (1.0 - smoothstep(0.0, 0.54 * max(0.0, t) + 0.31, pool));
  colour = mix(colour, vec3(0.86, 0.95, 1.0), max(white, min(1.0, foam)));
  gl_FragColor = vec4(colour * light, alpha * uStrength);
` + FINISH;

// Billows at the blowhole expand and break up as they lose momentum.
// Drift is integrated from the same wind that bends the rain.
const BLOW = /* glsl */`
uniform vec4 uBlow; // age, body size, forward speed, heading
uniform float uWater;
uniform vec4 uRoll;
uniform vec2 uWind;
varying vec3 vPuff;
varying float vDepth;
float rand1(float s) {
  return fract(sin(s * 175.13) * 4251.83);
}
void main() {
  float i = float(gl_InstanceID) + 0.31;
  float birth = rand1(i) * 0.53;
  float age = max(uBlow.x - birth, 0.0);
  float spread = 1.0 - exp(-3.43 * age);
  float size = uBlow.y;
  float drift = age - spread / 3.43;
  vec3 p = modelMatrix[3].xyz;
  vec2 forward = vec2(sin(uBlow.w), cos(uBlow.w));
  p.xz -= forward * (drift * uBlow.z);
  p.y += size * ((1.54 + 1.88 * rand1(i + 17.0)) * spread - age * age * 0.39);
  float a = rand1(i + 83.0) * 6.283;
  p.xz += size * vec2(cos(a), sin(a)) * rand1(i + 91.0) * (0.25 * spread + 0.48 * age);
  p.xz += uWind * drift * 0.58;
  vec2 extent = size * (0.11 + (0.16 + 0.49 * rand1(i + 0.8)) * spread + 0.72 * age) * vec2(0.89, 1.61);
  float alpha = smoothstep(0.0, 0.047, age) * (1.0 - smoothstep(0.09, 1.22 - 0.5 * birth, age));
  // The same draw carries little fans of spray pushed out by the shoulders.
  if (gl_InstanceID >= 64) {
    float side = mod(float(gl_InstanceID), 2.0) * 2.0 - 1.0;
    float dt = fract(rand1(i + 4.1) + uRoll.x * 2.17) * 0.46;
    float rise = (0.57 + 1.54 * rand1(i + 4.9)) * dt - 4.91 * dt * dt;
    p = modelMatrix[3].xyz;
    p.xz += side * vec2(forward.y, -forward.x) * size * (0.68 + 1.49 * dt);
    p.xz += forward * size * (0.46 - 3.73 * dt - 1.71 * rand1(i + 5.8) - 1.07 * uRoll.x);
    p.y = uWater + size * rise;
    extent = vec2(0.077, 0.092) * size * (0.24 + rand1(i + 3.0));
    alpha = 4.7 * smoothstep(0.0, 0.053, rise) * (1.0 - smoothstep(0.35, 1.22, abs(uRoll.x + 0.2)));
  }
  vec4 mv = viewMatrix * vec4(p, 1.0);
  mv.xy += position.xy * extent;
  vPuff = vec3(uv - 0.5, alpha);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const MIST = LIGHT + /* glsl */`
uniform sampler2D uFoamTex;
uniform float uStrength;
varying vec3 vPuff;
varying float vDepth;
void main() {
  float depth = vDepth;
  float fibre = texture2D(uFoamTex, vPuff.xy * vec2(0.63, 0.48)).r;
  float alpha = vPuff.z * (1.0 - smoothstep(0.0, 0.51, length(vPuff.xy)));
  vec3 col = 0.92 * sky() + 0.66 * uSkySunHalo;
  gl_FragColor = vec4(col, uStrength * (0.049 + 0.22 * fibre) * alpha);
` + FINISH;

export function pilotSwimmer(sea: SeaUniforms, calf: boolean) {
  const size = calf ? CALF : 1;
  const swim = new THREE.Vector4(), roll = new THREE.Vector4();
  const blow = new THREE.Vector4(), wind = new THREE.Vector2();
  const { uHorizonAway, uSkySunHalo, uNight, uMoon, uSkySunDir, uMoonDir, uFoamTex } = sea;
  const daylight = () => ({ ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uHorizonAway, uSkySunHalo, uNight });
  const strength = { value: 1 };
  const arch = { value: 0 }, water = { value: WATER_Y };
  const body = new THREE.Mesh(orcaSkin(calf), new THREE.ShaderMaterial({
    name: 'Pilot Rock • Wet skin', fog: true, defines: { SURFACING: 1 },
    vertexShader: ORCA_VERTEX, fragmentShader: SKIN,
    uniforms: { ...daylight(), uMoon, uSkySunDir, uMoonDir, uFoamTex, uArch: arch, uWater: water,
      uSwim: { value: swim }, uYoung: { value: Number(calf) } },
  }));
  body.name = calf ? 'pilot-orca-calf' : 'pilot-orca-mother';
  body.scale.setScalar(size);
  const sheet = new THREE.PlaneGeometry(12, 17, 14, 22).rotateX(-Math.PI / 2);
  const wake = new THREE.Mesh(sheet, new THREE.ShaderMaterial({
    name: 'Pilot Rock • Footprint', fog: true, transparent: true, depthWrite: false,
    vertexShader: SURFACE, fragmentShader: WASH,
    uniforms: { ...daylight(), ...waveUniformsOf(sea), uFoamTex, uRoll: { value: roll }, uStrength: strength },
  }));
  wake.name = body.name + '-wake';
  wake.position.y = WATER_Y + 0.038;
  const plume = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    name: 'Pilot Rock • Spray', fog: true, transparent: true, depthWrite: false,
    vertexShader: BLOW, fragmentShader: MIST,
    uniforms: { ...daylight(), uFoamTex, uWater: water, uRoll: { value: roll }, uBlow: { value: blow }, uWind: { value: wind }, uStrength: strength },
  }), 166);
  plume.name = body.name + '-breath';
  plume.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 12);
  return { body, wake, plume, size, swim, roll, blow, strength, wind, water, arch };
}
