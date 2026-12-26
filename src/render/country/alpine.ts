// One continuous cut from the salt line to the snow line. Asphalt, wheel tracks, paint,
// gravel, forest floor and rock all share the same triangles the tyres stand on.
import * as THREE from 'three';
import { clamp } from '../../core/math';
import { SEABED_Y } from '../../world/constants';
import { KESTREL_BOX, KESTREL_STEP, kestrelGround } from '../../world/country/kestrel';
import { BRIDGE_BOX, KESTREL_HALF } from '../../world/country/kestrelBridge';
import { KESTREL_LENGTH, LODGE_PAD, TRAM_PADS, kestrelProjection, kestrelRoadEdge, kestrelTrailEdge } from '../../world/country/kestrelRoute';
import type { Rect } from '../../world/layout';
import { assets } from '../assets';
import { withTerrainFog } from '../city/facadeShader';
import { ROCK_ID } from '../city/rockScan';
import type { CountryView } from './index';
import { landScan } from './land';

const { minX, minZ, maxX, maxZ } = KESTREL_BOX;
const apron = (r: Rect, x: number, z: number) => Math.max(r.minX - x, x - r.maxX, r.minZ - z, z - r.maxZ);

// Darken hollows, particularly under the steep cuts along the road. Sample the horizon in
// eight directions from the actual surface. The cosine-weighted area under it is sin²(elevation).
function shelter(x: number, y: number, z: number): number {
  let sum = 0;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    if (!a && !b) continue;
    let rise = 0;
    for (let r = 4; r <= 64; r *= 2) rise = Math.max(rise, (kestrelGround(x + r * a, z + r * b) - y) / r);
    sum += rise * rise / (rise * rise + a * a + b * b);
  }
  return 1 - sum * 0.11;
}

/** The far mesh keeps points on the near lattice. */
export function mountainMesh(step: number, tile: number): THREE.BufferGeometry {
  const nx = (maxX - minX) / step + 1;
  const nz = (maxZ - minZ) / step + 1;
  const count = nx * nz;
  const position = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const road = new Float32Array(count * 4);
  const land = new Float32Array(count * 2);
  const indices: number[] = [];

  for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++) {
    const x = minX + i * step, z = minZ + j * step;
    const y = kestrelGround(x, z);
    position[3 * k] = x;
    position[3 * k + 1] = y;
    position[3 * k + 2] = z;
    uv[2 * k] = x / tile;
    uv[2 * k + 1] = z / tile;
    const { s, side } = kestrelProjection(x, z);
    // A signed cross road coordinate keeps both centre stripes visible through turns.
    road[4 * k] = side;
    road[4 * k + 1] = s;
    road[4 * k + 2] = Math.min(12, kestrelRoadEdge(x, z));
    road[4 * k + 3] = clamp(kestrelTrailEdge(x, z), -4, 8);
    land[k * 2] = Math.min(10, apron(LODGE_PAD, x, z), apron(TRAM_PADS[0], x, z), apron(TRAM_PADS[1], x, z));
    land[k * 2 + 1] = y <= SEABED_Y ? 1 : shelter(x, y, z);

    if (!i || !j) continue;
    const a = k - nx - 1, b = k - nx, c = k - 1;
    if (y <= SEABED_Y && position[3 * a + 1]! <= SEABED_Y && position[3 * b + 1]! <= SEABED_Y && position[3 * c + 1]! <= SEABED_Y) continue;
    indices.push(a, c, b, b, c, k);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('aCourse', new THREE.BufferAttribute(road, 4));
  g.setAttribute('aShoulder', new THREE.BufferAttribute(land, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  g.computeBoundingBox();
  return g;
}

const VARYINGS = /* glsl */ `
varying vec4 vCourse;
varying vec2 vShoulder;
varying vec3 vAlpineNormal;
`;

// The narrow paint and the seams between pavers retain their area even in a grazing view.
const PARS = /* glsl */ `
uniform sampler2D uOutcrop;
uniform sampler2D uTalus;
float stripe(float d, float w, float px) {
  return clamp((w + 0.5 * px - abs(d)) / px, 0.0, min(1.0, 2.0 * w / px));
}
`;

const CLIMB = /* glsl */ `
float alpPaved;
float alpFrost;
{
  vec3 p = vWetPos.xyz;
  vec3 n = normalize(vAlpineNormal);
  vec2 q = p.xz;
  vec2 slope = q + p.y * vec2(0.41, -0.82);
  // The wet layer already binds the same repeating cloud noise as the ground detail.
  float wide = texture2D(uPuddleTex, slope * 0.009).r;
  float grain = texture2D(uPuddleTex, slope * 0.154 + 0.68).r;
  vec3 grit = texture2D(uTalus, slope / 3.45).rgb;
  float edge = 0.26 * (grain - 0.5) + 0.19 * (grit.r - 0.5);

  // Graded road, paths, two gravel viewpoints and the level station forecourts.
  float dist = vCourse.z;
  float road = 1.0 - smoothstep(-0.06, 0.06, dist + edge);
  float paving = 1.0 - smoothstep(-0.1, 0.08, vShoulder.x);
  alpPaved = max(paving, road);
  float path = min(dist - 1.05, min(vShoulder.x - 0.15, vCourse.w));
  float gravel = 1.0 - smoothstep(-0.22, 0.7, path + edge * 4.0);

  // The rock has a grain across its bedding planes. It follows the cliff, including vertical
  // faces, instead of projecting a flat scan straight down the wall.
  vec3 weights = n * n;
  weights *= weights;
  weights /= max(0.01, weights.x + weights.y + weights.z);
  vec3 st = p / 4.8;
  st.y += dot(st.xz, vec2(0.18, 0.31));
  vec3 chip = weights.x * texture2D(uOutcrop, st.zy).rgb
            + weights.y * texture2D(uOutcrop, st.xz).rgb
            + weights.z * texture2D(uOutcrop, st.xy).rgb;
  float cut = texture2D(uPuddleTex, vec2(p.x + p.z, st.y * 18.0) * 0.027 + grain * 0.025).r;
  float crack = smoothstep(0.16, 0.38, cut + edge);
  vec3 granite = mix(vec3(0.088,0.10,0.116), vec3(0.216,0.193,0.165), wide);
  granite *= mix(0.49, 1.0, crack) * clamp(0.17 + 5.2 * dot(chip, vec3(0.245,0.68,0.075)), 0.26, 2.55);
  float grass = smoothstep(0.62, 0.92, n.y + 0.28 * (grain - 0.5) + edge);
  grass *= smoothstep(0.45, 7.0, p.y) * (1.0 - smoothstep(91.0,137.0,p.y + 26.0*(wide-0.5)));
  vec3 moss = mix(vec3(0.032,0.068,0.029), vec3(0.162,0.159,0.053), smoothstep(0.21,0.75, wide * 0.68 + grain * 0.32));
  moss *= (0.28 + 1.44 * grit.b) * mix(0.76, 1.06, cut);
  vec3 base = mix(granite, moss, grass);
  vec3 scree = mix(vec3(0.22,0.19,0.154), vec3(0.136,0.125,0.117), wide);
  base = mix(base, scree * (0.19 + 1.62 * grit.r), gravel);

  // Snow settles in lee gullies and on upward faces. The service crew clears the
  // hard surfaces, leaving the path and the verge with windblown drifts.
  float depth = (p.y - 117.0) * 0.037 + wide * 0.68 + grain * 0.24 + edge;
  depth += (n.y - 0.90) * 1.65 - n.z * 0.52;
  depth -= gravel * 0.74 + (1.0 - grit.r) * 0.25;
  float frost = smoothstep(0.36, 0.74, depth) * smoothstep(0.45, 0.86, n.y + edge);
  alpFrost = frost * (1.0 - alpPaved);
  vec3 snow = mix(vec3(0.44,0.53,0.64),vec3(0.88,0.89,0.90),smoothstep(0.2, 1.5,depth));
  base = mix(base, snow * (0.93 + 0.14 * grit.b), frost);
  base *= mix(0.47, 1.0, smoothstep(-0.2, 0.95, p.y + edge));

  vec2 block = (q + vec2(0.04,0.13)) * vec2(1.0, 2.0);
  block.x += 0.5 * mod(floor(block.y), 2.0);
  vec2 joint = abs(fract(block + 0.5) - 0.5);
  vec2 footprint = max(vec2(0.002), fwidth(q) * vec2(1.0,2.0));
  float groove = max(stripe(joint.x, 0.008, footprint.x), stripe(joint.y, 0.016, footprint.y));
  vec3 paved = vec3(0.275,0.244,0.213) * (0.7 + 0.6 * grit.r) * (1.0 - 0.65 * groove);
  base = mix(base, paved, paving);

  float lane = abs(vCourse.x);
  float s = vCourse.y;
  float px = clamp(fwidth(vCourse.x), 0.003, 2.0);
  vec3 macadam = diffuseColor.rgb * (0.82 + 0.38 * grain);
  float tracks = 1.0 - smoothstep(0.10, 0.5, abs(abs(lane - 1.96) - 0.8) + edge);
  macadam *= 1.0 - 0.18 * tracks;
  macadam = mix(macadam, scree, 0.62 * smoothstep(-0.51,0.12,dist + edge));
  float line = stripe(lane - 0.138, 0.063, px);
  float shoulder = stripe(lane - ${(KESTREL_HALF - 0.39).toFixed(3)}, 0.066, px);
  float paint = smoothstep(0.14,0.53,grit.r + 0.16) * 0.86;
  paint *= 1.0 - smoothstep(${(KESTREL_LENGTH - 18).toFixed(3)}, ${(KESTREL_LENGTH - 16).toFixed(3)}, s);
  paint *= smoothstep(-0.2, 0.0, s) * smoothstep(-0.18, 0.04, ${BRIDGE_BOX.minZ.toFixed(1)} - p.z);
  macadam = mix(macadam,vec3(0.86,0.50,0.057),line * paint);
  macadam = mix(macadam,vec3(0.74,0.74,0.66),shoulder * paint * smoothstep(-0.9,-0.45,dist));
  diffuseColor.rgb = mix(base, macadam, road) * vShoulder.y;
}
`;

function mountainMaterial(view: CountryView): THREE.Material {
  const city = view.city;
  const mat = city.wet.patch(city.ground.material('road'));
  // Self-shade comes from the mesh horizon. Don't additionally bind the asphalt AO.
  mat.aoMap = null;
  const before = mat.onBeforeCompile.bind(mat);
  const stone = assets.texture(ROCK_ID);
  if (stone) stone.wrapS = stone.wrapT = THREE.RepeatWrapping;
  const soil = landScan();
  mat.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.uniforms.uOutcrop = { value: stone ?? soil };
    shader.uniforms.uTalus = { value: soil };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 aCourse;
attribute vec2 aShoulder;
${VARYINGS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vCourse = aCourse;
vShoulder = aShoulder;
vAlpineNormal = normal;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${VARYINGS}${PARS}`)
      .replace('#include <map_fragment>', `#include <map_fragment>${CLIMB}`)
      .replace('wetK = uWet;', 'wetK = uWet * (1.0 - alpFrost);')
      .replace('wetPuddle = smoothstep', 'wetPuddle = alpPaved * smoothstep')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
normal = normalize(mix(normal, nonPerturbedNormal, 0.82 * alpFrost));`)
      .replace('#include <lights_fragment_begin>', `
material.roughness = max(material.roughness, (1.0 - alpPaved) * 0.76);
#include <lights_fragment_begin>`);
  };
  mat.customProgramCacheKey = () => 'kestrel-alpine';
  return withTerrainFog(mat, city.buildingU);
}

export function buildAlpine(view: CountryView): void {
  const mat = mountainMaterial(view);
  const mesh = (step: number) => {
    const m = new THREE.Mesh(mountainMesh(step, view.city.ground.tile('road')), mat);
    m.name = 'kestrel-mountainside';
    return m;
  };
  const near = mesh(KESTREL_STEP);
  near.castShadow = true;
  view.addCell(KESTREL_BOX, [near], [mesh(KESTREL_STEP * 4)], true);
}
