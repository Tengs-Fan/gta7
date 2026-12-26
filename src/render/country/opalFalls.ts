// Opal Falls. One continuous water surface runs from the ice to the plunge
// pool. The strands that separate from it have their own launch velocities.
// Ripples, foam, falling spray and airborne mist advance entirely on the GPU.
import * as THREE from 'three';
import { smoothstep, TAU } from '../../core/math';
import { Rng } from '../../core/rng';
import { WATER_Y } from '../../world/constants';
import { crownGround } from '../../world/country/crown';
import { OPAL_FALLS as lip, streamHalfWidth, streamX, streamY } from '../../world/country/opalFalls';
import { waveUniformsOf, type SeaUniforms } from '../sea';
import { foamLaceGlsl } from '../shoreFoam';
import { SEA_WAVES_GLSL } from '../waves';
import type { CountryView } from './index';
import { OPAL_RAPIDS } from './opalRock';

const gravity = 9.81;
const reach = lip.impactZ - lip.z;
// Continue the grade at the lip. Choose the horizontal velocity that lands
// the middle of the sheet on the surveyed impact, about three seconds later.
const grade = (streamY(lip.z - 0.01) - lip.y) * 100;
const flight = Math.sqrt(2 * (lip.y - WATER_Y - grade * reach) / gravity);
const current = reach / flight;
const height = (t: number) => lip.y - current * grade * t - 0.5 * gravity * t * t;
const half = lip.width / 2;

// Centre and half-width at the lip, horizontal drift and throw at the
// waterline, then the amount of water left in the strand as it breaks up.
const jets = [
  [-5.48, 0.34, -1.86, -1.64, 0.49],
  [-4.56, 0.78, -1.08, 0.54, 0.91],
  [-3.45, 0.26, -0.89, -1.22, 0.56],
  [-1.73, 1.08, -0.42, 1.55, 0.98],
  [0.06, 0.94, 0.32, -0.97, 0.87],
  [0.72, 0.51, -0.45, 1.78, 0.72],
  [1.77, 0.72, 0.87, 0.91, 0.82],
  [3.13, 0.28, 0.58, -1.67, 0.44],
  [4.41, 0.91, 1.37, 0.72, 0.91],
  [5.52, 0.23, 1.73, -0.43, 0.46],
] as const;

function ribbonGeometry(): THREE.BufferGeometry {
  const positions: number[] = [], indices: number[] = [], flow: number[] = [], surface: number[] = [];
  function strip(columns: number, rows: number, at: (side: number, row: number) => void): void {
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) {
      const a = positions.length / 3, b = a + columns + 1;
      at(2 * i / columns - 1, j);
      if (i < columns && j < rows) indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }

  // A channel narrows and runs faster between its banks. Negative flight
  // times extend the same water parcel coordinates upstream of the brink.
  const start = lip.sourceZ - 1, step = 0.5;
  const upstream = (lip.z - start) / step;
  const arrival = new Float32Array(upstream + 1);
  for (let i = upstream - 1; i >= 0; i--) {
    const z = start + i * step;
    arrival[i] = arrival[i + 1]! - Math.hypot(step, streamX(z + step) - streamX(z)) * streamHalfWidth(z) / (current * half);
  }
  // Continue a row under the lake so even a wave trough meets the sheet.
  const fallRows = 66, jetRows = 46;
  strip(48, upstream + fallRows + 1, (s, row) => {
    const cross = s * half;
    const edge = half - Math.abs(cross);
    const t = row < upstream ? arrival[row]! : (row - upstream) * flight / fallRows;
    // Two narrow clefts develop between the three strongest flows.
    const load = 0.77 + 0.12 * Math.sin(3.17 * cross) + 0.085 * Math.cos(6.6 * cross)
      - 0.64 * Math.exp(-3.1 * (cross + 3.03) ** 2) - 0.69 * Math.exp(-2.5 * (cross - 2.83) ** 2);
    flow.push(cross, t, edge, load);
    if (row <= upstream) {
      const z = start + row * step;
      const lateral = s * (streamHalfWidth(z) + 0.48 * smoothstep(lip.z, lip.z - 2, z));
      let boil = 0, rise = 0;
      for (const rock of OPAL_RAPIDS) {
        const dz = (z - rock.z) / rock.r, dx = Math.abs(lateral - rock.dx) / rock.r;
        if (dz < -2 || dz > 8 || dx > 4) continue;
        const bow = Math.exp(-6 * (Math.hypot(dx, dz) - 1.04) ** 2);
        const wake = Math.exp(-3 * (dx - 1.15 + 0.17 * dz) ** 2) * smoothstep(-1, 0, dz) * smoothstep(8, 0, dz);
        boil += Math.min(1, bow + 0.95 * wake);
        rise += rock.h * (0.55 * bow + 0.21 * wake);
      }
      const x = streamX(z) + lateral;
      const y = streamY(z) + rise - 0.24 * smoothstep(lip.sourceZ, start, z);
      const depth = y - crownGround(x, z);
      positions.push(x, y, z);
      surface.push(boil + 0.58 * smoothstep(0.16, 0.02, depth), 0, depth);
    } else {
      const u = t / flight;
      const drift = s * (0.76 + 0.32 * Math.cos(cross * 2.36)) + 0.26 * Math.sin(cross * 1.91);
      const front = 0.39 * Math.sin(cross * 1.51) + 0.16 * Math.sin(cross * 3.53);
      positions.push(lip.x + cross + drift * u, height(t), lip.z + (reach + front) * u);
      surface.push(0, 0, 1);
    }
  });

  for (const [x, width, drift, extra, load] of jets) {
    strip(7, jetRows + 1, (s, row) => {
      const u = row / jetRows;
      const t = flight * u;
      const spread = width * (1 - 0.32 * Math.sin(u * Math.PI)) + 0.58 * u * u;
      const bowl = width * (0.46 - s * s * 0.58) * smoothstep(0, 0.28, u);
      const z = lip.z + (reach + extra) * u + Math.sign(extra) * bowl;
      positions.push(lip.x + x + s * spread + drift * u, height(t), z);
      flow.push(x + s * width, t, (1 - Math.abs(s)) * spread, load);
      surface.push(0, extra, 1);
    });
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 4));
  geo.setAttribute('aSurface', new THREE.Float32BufferAttribute(surface, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const LIGHT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
#include <lights_pars_begin>
uniform float uTime, uRain, uNight;
uniform sampler2D uNoise;
float cloud(vec2 q) { return texture2D(uNoise, q).r; }
// A veil or spray scatters light from both sides. Even at grazing
// incidence the sun still picks out suspended beads against the rock.
vec3 keyDir, keyColor, sky;
void illumination(){
  keyDir = vec3(0.0, 1.0, 0.0);
  keyColor = vec3(0.0);
  #if NUM_DIR_LIGHTS > 0
    keyDir = transformDirectionByInverseViewMatrix(directionalLights[0].direction, viewMatrix);
    keyColor = directionalLights[0].color * RECIPROCAL_PI;
  #endif
  sky = mix(vec3(0.24,0.315,0.385), vec3(0.022,0.036,0.06), uNight);
  #if NUM_HEMI_LIGHTS > 0
    sky += mix(hemisphereLights[0].groundColor, hemisphereLights[0].skyColor, 0.71) * RECIPROCAL_PI;
  #endif
}`;

const END = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

const RIBBON_VS = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
attribute vec4 aFlow;
attribute vec3 aSurface;
uniform float uTime;
varying vec4 vFlow;
varying vec3 vSurface;
varying vec3 vToEye, vNormalW;
void main(){
  float u = clamp(aFlow.y / ${flight.toFixed(5)}, 0.0, 1.0);
  float x = aFlow.x, t = aFlow.y - uTime;
  float pulse = sin(4.7 * x + 13.4 * t + aSurface.y) + 0.54 * sin(2.1 * x - 19.6 * t);
  float ripple = sin(6.3 * x + 9.5 * t + pulse * 0.64);
  vec3 p = position + normal * ((0.017 + 0.023 * aSurface.x + 0.108 * u) * pulse);
  p.x += u * (0.23 * ripple + 0.117 * sin(23.5 * t + x));
  vFlow = aFlow;
  vSurface = aSurface;
  vToEye = cameraPosition - p;
  vNormalW = normal;
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const RIBBON_FS = /* glsl */ `
${LIGHT}
uniform sampler2D uFoamTex;
varying vec4 vFlow;
varying vec3 vSurface;
varying vec3 vToEye, vNormalW;
void main(){
  float x = vFlow.x, t = vFlow.y;
  float spray = smoothstep(0.08, 2.43, t);
  float drop = smoothstep(-0.27, 0.94, t);
  float jet = step(0.01, abs(vSurface.y));
  // Elapsed time along the trajectory carries the aeration. A patch
  // launched over the lip lengthens under gravity on the way to the lake.
  vec2 q = vec2(x, t - uTime) + vSurface.y * vec2(1.9, 0.027);
  // Short cross-eddies over the shallow bed. Fade their displacement
  // at the lip so the broken froth stretches out into falling strands.
  float stream = 1.0 - smoothstep(-1.31,0.0,t);
  float spring = 1.0 - smoothstep(-6.9,-4.7,t);
  float eddy = cloud(q * vec2(0.21,0.79) + vec2(0.035,-0.07) * uTime);
  q.x += (eddy - 0.5) * (0.25 * stream + 0.11 * spring);
  float fold = cloud(q * vec2(0.062, 0.14));
  q.x += (fold - 0.5) * (0.45 + 0.65 * spray);
  float curd = cloud(q * vec2(0.19, 0.31) + fold * vec2(0.085, -0.092));
  vec2 warp = vec2(curd - 0.5, fold - 0.5) * (0.24 + 0.22 * spray);
  float ropes = cloud(q * vec2(0.38,0.57) + warp * 0.17);
  float threads = cloud(q * vec2(1.18, 1.01) + warp * 0.3);
  float beads = texture2D(uFoamTex, q * vec2(0.217,0.573) + warp * 0.13).r;
  float turbulence = (eddy - 0.5) * 0.47 * stream + (fold - 0.5) * 0.85 + (curd - 0.5) * 0.61 + (ropes - 0.5) * 0.41;
  // Fine trails and broken-off drops travel with the water too. The
  // faster current at the bottom leaves longer gaps between white caps.
  float flecks = cloud(q * vec2(0.63,3.1) + warp * 0.52);
  float stroke = turbulence + (threads - 0.5) * 0.48 + (beads - 0.5) * 0.37 + (flecks - 0.5) * 0.61;
  // The steep, narrow run just under the ice breaks over a stony bed.
  stroke += spring * (0.52 * (flecks - 0.5) - 0.29 * turbulence);
  float edge = vFlow.z + turbulence * (0.24 + 0.63 * spray);
  float border = smoothstep(0.0, mix(0.32, 0.19, jet), edge) * smoothstep(0.0, 0.115, vFlow.z);
  float seam = smoothstep(0.014, 0.33, t);
  float cover = smoothstep(0.10, 0.89, vFlow.w + stroke - 0.19 * spray);
  float wake = vSurface.x + 0.17 * smoothstep(-2.0, -0.2, t);
  float air = 0.195 + 0.32 * drop + 0.14 * spray + 0.16 * jet + 0.66 * wake + 0.91 * stroke - 0.041 * stream;
  float foam = smoothstep(0.38, 0.83, air);
  float froth = smoothstep(0.54, 0.81, flecks + 1.7 * (beads - 0.5)) * smoothstep(0.32,0.75,air);
  foam = max(foam,froth) * (1.0 - 0.13 * stream * (1.0 - wake) - 0.14 * spring);

  vec3 eye = normalize(vToEye);
  vec3 normal = normalize(vNormalW + vec3(ropes - threads, curd - 0.5, fold - ropes) * (0.45 + 0.55 * drop + 0.22 * uRain));
  if(dot(normal, eye) < 0.0) normal = -normal;
  illumination();
  float fresnel = pow(1.0 - clamp(dot(eye,normal), 0.0, 1.0), 3.0);
  float spec = pow(max(0.0, dot(reflect(-eye,normal), keyDir)), 54.0);
  vec3 clear = mix(vec3(0.013,0.071,0.108), vec3(0.128,0.51,0.51), clamp(0.17 + 0.78 * curd + 0.95 * turbulence,0.0,1.0));
  vec3 water = clear * (sky + keyColor * (0.19 + 0.68 * max(0.0, dot(keyDir,normal))));
  float glint = 0.8 * stream * (beads - 0.5) * (0.3 + 0.7 * fresnel);
  water = max(vec3(0.0), water + sky * (fresnel * 1.13 + glint) + keyColor * spec * 1.82);
  vec3 light = sky + keyColor * (0.38 + 0.38 * abs(dot(normal, keyDir)) + 0.09 * drop);
  float depth = smoothstep(-0.014,0.112,vSurface.z);
  vec3 white = light * vec3(0.71,0.869,0.948) * (0.22 + 0.68 * ropes + 0.4 * beads + 0.19 * threads + 0.52 * froth);
  white *= 0.66 + 0.34 * mix(1.0, jet, drop);
  vec3 color = mix(water, white, foam);
  float alpha = border * mix(0.51 + 0.25 * fresnel, 0.96, foam);
  alpha *= mix(1.0, seam, jet) * mix(1.0, cover * mix(0.89, 0.85, jet), drop);
  float impact = t - ${flight.toFixed(5)} + 0.17 * turbulence;
  alpha *= depth * (1.0 - smoothstep(-0.30,0.05,impact));
  // A diver or swimmer seen through several sheets at arm's length
  // should still read clearly. Do not fade the stream on the cliff.
  float eyeDepth = (mat3(viewMatrix) * vToEye).z;
  alpha *= 1.0 - smoothstep(0.0,0.52,t) * 0.91 * (1.0 - smoothstep(2.7,6.1,eyeDepth));
  gl_FragColor = vec4(color,alpha);
  ${END}`;

const POOL_VS = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
${SEA_WAVES_GLSL}
uniform float uTime;
varying vec2 vPool;
void main(){
  vPool = position.xz - vec2(${lip.x.toFixed(1)}, ${lip.impactZ.toFixed(1)});
  vec3 p = position + uDisplace * seaDisplace(position.xz);
  float r = length(vPool * vec2(0.71, 1.0));
  float fan = 1.0 - smoothstep(1.0, 6.5, r);
  p.y += 0.029 + fan * (0.088 + 0.067 * sin(r * 3.9 - uTime * 8.6 + sin(vPool.x * 4.13)));
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const POOL_FS = /* glsl */ `
${LIGHT}
${foamLaceGlsl(2)}
varying vec2 vPool;
void main(){
  vec2 q = vPool;
  float churn = cloud(q * 0.037 + vec2(0.041, -0.084) * uTime);
  float roll = cloud(q * 0.026 + vec2(-0.021, -0.028) * uTime + churn * 0.041);
  float r = length(vec2(max(abs(q.x)-3.9, 0.0), q.y + 0.76 * sin(1.3 * q.x)));
  float broken = 1.8 * (roll - 0.5) + 0.92 * (churn - 0.5);
  float boil = 1.0 - smoothstep(0.3, 4.6, r + 1.52 * broken);
  float dist = length(q * vec2(0.8, 1.0));
  float extent = clamp(1.0 - smoothstep(6.7, 13.4, dist + broken), 0.0, 1.0);
  extent *= smoothstep(-6.4,-2.86,q.y);
  float crest = 0.5 + 0.5 * cos(4.4 * dist - uTime * 7.3 + 2.1 * broken);
  float ring = pow(crest, 4.0) * smoothstep(0.14, 0.64, roll);
  float cover = clamp(boil * 0.82 + extent * (0.14 + broken * 0.29 + 0.25 * ring), 0.0, 1.0);
  vec2 film = q + vec2(roll,churn) * 0.49 - normalize(q + 0.001) * (0.17 * crest);
  float px = max(length(dFdx(q)),length(dFdy(q)));
  float lace = foamLace(film, cover, px);
  illumination();
  vec3 light = sky + (0.39 + 0.53 * max(keyDir.y,0.0)) * keyColor;
  vec3 color = mix(vec3(0.08,0.53,0.57),vec3(0.83,0.95,0.98), max(lace,0.45 * boil));
  float alpha = extent * min(0.94, 0.72 * boil + 0.57 * lace + 0.39 * ring + 0.09);
  gl_FragColor = vec4(light * color * (0.81 + 0.38 * churn), alpha);
  ${END}`;

// A single indexed batch, with a phase, launch velocity and lifetime per
// droplet. Larger clouds slow down and drift out above the boiling surface.
function sprayGeometry(): THREE.BufferGeometry {
  const rng = new Rng(893);
  const positions: number[] = [], indices: number[] = [], motion: number[] = [], uv: number[] = [];
  const shapes: number[] = [];
  // Close to the impact pool the transparent plume fills the screen.
  // Clip its empty corners with octagons whose inradius is cos(pi / 8).
  const sides = 8;
  for (let i = 0; i < 612; i++) {
    // Wind peels a veil of fine spindrift off the outer strands. At the
    // bottom the plume billows up behind fast fans of thrown whitewater.
    const drift = i < 68;
    const cloud = !drift && i < 124;
    const cluster = i >= 124 && i < 294;
    const x = drift ? (i % 2 ? 1 : -1) * rng.range(3.2, 5.89) : rng.range(-7.55, 7.55);
    const z = 0.58 * Math.sin(x * 1.36) + rng.range(-1.43, 1.68);
    const a = rng.range(0, TAU);
    const r = drift ? rng.range(0.49, 2.27) : cloud ? rng.range(2.18, 5.05) : cluster ? rng.range(0.47, 1.43) : rng.range(0.018, 0.076);
    const h = cloud ? rng.range(3.1, 13) : cluster ? rng.range(0.45, 3.72) : rng.range(1.1, 6.73);
    const dist = cloud ? rng.range(2, 8.5) : rng.range(1.4, 7.1);
    const dx = dist * Math.cos(a) + 2.9 * x / 7;
    const dz = dist * Math.sin(a) * 0.78 + (cloud ? 3.8 : 2.7);
    const life = drift ? rng.range(2.3, 3.84) : cloud ? rng.range(2.38, 5.17) : 2 * Math.sqrt(2 * h / gravity);
    const phase = rng.next();
    const first = positions.length / 3;
    for (let j = 0; j < sides; j++) {
      positions.push(lip.x + x, WATER_Y, lip.impactZ + z);
      motion.push(dx, h, dz, 1 / life);
      shapes.push(r, phase, drift ? 1.5 : cloud ? 1 : cluster ? 0.5 : 0);
      uv.push(Math.cos(j * TAU / sides), Math.sin(j * TAU / sides));
      if (j >= 2) indices.push(first, first + j - 1, first + j);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aMotion', new THREE.Float32BufferAttribute(motion, 4));
  geo.setAttribute('aShape', new THREE.Float32BufferAttribute(shapes, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  // Static vertices cull at the full reach of their simulated motion.
  geo.boundingBox = new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(lip.x, 20, lip.impactZ - 1), new THREE.Vector3(68, 62, 48));
  geo.boundingSphere = geo.boundingBox.getBoundingSphere(new THREE.Sphere());
  return geo;
}

const SPRAY_VS = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
uniform float uTime, uRain;
attribute vec4 aMotion;
attribute vec3 aShape;
varying vec2 vQ;
varying vec3 vAir;
void main(){
  float age = fract(aShape.y + uTime * aMotion.w);
  float mist = step(0.9, aShape.z);
  float drift = step(1.25, aShape.z);
  vec3 p = position + aMotion.xyz * age;
  p.y += aMotion.y * age * (1.0 - age) * mix(4.0,0.65,mist) - aMotion.y * age * (1.0 - mist);
  p.x += mist * age * (1.23 + 1.86 * uRain);
  if (drift > 0.5) {
    float fall = 0.27 + 0.73 * age;
    p.y = ${lip.y.toFixed(1)} - ${(lip.y - WATER_Y).toFixed(1)} * fall * fall;
    p.x -= aMotion.x * age * 0.57;
    p.z += ${reach.toFixed(1)} * (fall - 1.0) - aMotion.z * age * 0.64;
  }
  float size = aShape.x * (0.54 + 1.01 * min(age,0.73));
  vec4 mvPosition = modelViewMatrix * vec4(p,1.0);
  vec3 velocity = vec3(aMotion.x, aMotion.y * (4.0 - 8.0 * age), aMotion.z) * aMotion.w;
  velocity = mix(velocity,vec3(aMotion.x * 0.3, -34.0 * age, 3.87),drift);
  vec2 along = normalize((mat3(viewMatrix) * velocity).xy + vec2(0.001));
  vec2 elongation = along * dot(uv,along);
  // Ease foreground spray out on approach. Once inside the cloud,
  // stop paying fill for a stack of nearly full-screen billboards.
  float fade = smoothstep(2.1,6.0 + size,-mvPosition.z);
  vec2 corner = size * uv + (1.0 - mist + drift) * elongation * (0.011 * length(velocity) + 0.59 * size);
  float opacity = fade * smoothstep(0.0,0.13,age) * (1.0 - smoothstep(0.44,1.0,age));
  mvPosition.xy += corner * smoothstep(0.0,0.37,opacity);
  vAir = vec3(aShape.y, aShape.z, opacity);
  vQ = uv;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const SPRAY_FS = /* glsl */ `
${LIGHT}
varying vec2 vQ;
varying vec3 vAir;
void main(){
  float seed = vAir.x;
  vec2 q = vQ + seed * vec2(6.8,3.5);
  float smoke = cloud(q * 0.16 + uTime * vec2(0.021,0.057));
  float drift = cloud(q * 0.31 + uTime * vec2(-0.033,0.021) + smoke * 0.15);
  float d = dot(vQ,vQ);
  float soft = 1.0 - smoothstep(0.063,0.85,d);
  float mist = step(0.9,vAir.y);
  float foam = step(0.2,vAir.y);
  float flecks = cloud(q * 1.03 + drift * 0.19);
  float volume = smoke + 0.65 * drift + 0.32 * flecks - 0.32 - 0.78 * d;
  float ragged = smoothstep(0.046,0.72,volume);
  float lift = mix(0.478,0.365,step(1.25,vAir.y));
  float alpha = vAir.z * soft * mix(1.0, ragged * mix(0.97,lift,mist), foam);
  illumination();
  vec3 light = sky + keyColor * (0.56 + 0.33 * drift);
  float glint = 0.25 + 0.73 * flecks + 0.76 * smoke - 0.29 * mist;
  gl_FragColor = vec4(light * vec3(0.81,0.93,1.0) * glint, alpha);
  ${END}`;

export function buildOpalFalls(view: CountryView, sea: SeaUniforms): void {
  const clock = view.city.nightU;
  function add(name: string, geo: THREE.BufferGeometry, vs: string, fs: string, pool = false): void {
    const uniforms = {
      ...THREE.UniformsUtils.merge([THREE.UniformsLib.fog, THREE.UniformsLib.lights]),
      uNoise: view.city.wet.uniforms.uPuddleTex, uFoamTex: sea.uFoamTex,
      uTime: clock.time, uRain: clock.rain, uNight: clock.night,
      ...(pool ? waveUniformsOf(sea) : {}),
    };
    const mat = new THREE.ShaderMaterial({
      name, uniforms, vertexShader: vs, fragmentShader: fs, lights: true, fog: true,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    });
    view.add(geo, mat, { name, split: false, receive: false });
  }
  const pool = new THREE.PlaneGeometry(38, 22, 52, 32).rotateX(-Math.PI / 2).translate(lip.x, WATER_Y, lip.impactZ + 3);
  add('opal-plunge', pool, POOL_VS, POOL_FS, true);
  add('opal-falls', ribbonGeometry(), RIBBON_VS, RIBBON_FS);
  add('opal-spray', sprayGeometry(), SPRAY_VS, SPRAY_FS);
}
