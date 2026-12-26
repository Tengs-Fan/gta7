// One continuous cut from the salt line to the snow line. Asphalt, wheel tracks, paint,
// gravel, forest floor and rock all share the same triangles the tyres stand on.
import * as THREE from 'three';
import { clamp } from '../../core/math';
import { SEABED_Y } from '../../world/constants';
import { KESTREL_BOX, KESTREL_STEP, kestrelGround } from '../../world/country/kestrel';
import { BRIDGE_BOX, KESTREL_HALF } from '../../world/country/kestrelBridge';
import { TRAM_STOPS } from '../../world/country/kestrelLift';
import { LIFT_ANGLE, POSTS } from '../../world/country/kestrelVenues';
import { KESTREL_LENGTH, LODGE, LODGE_PAD, TRAM_PADS, TRAM_RACE, kestrelProjection, kestrelRoadEdge, kestrelTrailEdge } from '../../world/country/kestrelRoute';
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
float alpRoad;
float alpRelief;
float alpSpill = 0.0;
{
  vec3 p = vWetPos.xyz;
  vec3 n = normalize(vAlpineNormal);
  vec2 q = p.xz;
  vec2 slope = q + p.y * vec2(0.41, -0.82);
  // The wet layer already binds the same repeating cloud noise as the ground detail.
  float wide = texture2D(uPuddleTex, slope * 0.009).r;
  float grain = texture2D(uPuddleTex, slope * 0.154 + 0.68).r;
  vec2 swept = mat2(0.84, -0.54, 0.54, 0.84) * slope;
  // A second, more distant pass covers the boundaries of the near pine-needle scan.
  vec3 grit = texture2D(uTalus, slope / 3.45).rgb;
  vec3 bed = texture2D(uTalus, swept * 0.067 + (wide - 0.5) * 0.048).rgb;
  grit = mix(grit, bed, 0.39);
  float edge = 0.26 * (grain - 0.5) + 0.19 * (grit.r - 0.5);

  // Graded road, paths, two gravel viewpoints and the level station forecourts.
  float dist = vCourse.z;
  float road = 1.0 - smoothstep(-0.06, 0.06, dist + edge);
  float paving = 1.0 - smoothstep(-0.1, 0.08, vShoulder.x);
  alpPaved = max(paving, road);
  alpRoad = road;
  float path = min(dist - 1.05, min(vShoulder.x - 0.15, vCourse.w));
  float gravel = 1.0 - smoothstep(-0.22, 0.7, path + edge * 4.0);

  // The rock has a grain across its bedding planes. It follows the cliff, including vertical
  // faces, instead of projecting a flat scan straight down the wall.
  vec3 weights = n * n;
  weights *= weights;
  weights /= max(0.01, weights.x + weights.y + weights.z);
  vec3 st = p / 5.8;
  st.y += dot(st.xz, vec2(0.18, 0.31)) + (wide - 0.5) * 0.24;
  st.xz += vec2(wide, grain) * 0.093;
  vec3 chip = weights.x * texture2D(uOutcrop, st.zy).rgb
            + weights.y * texture2D(uOutcrop, st.xz).rgb
            + weights.z * texture2D(uOutcrop, st.xy).rgb;
  float cut = texture2D(uPuddleTex, vec2(p.x + p.z, st.y * 18.0) * 0.027 + grain * 0.025).r;
  float crack = smoothstep(0.19, 0.41, cut + edge);
  float luma = dot(chip, vec3(0.245, 0.68, 0.075));
  vec3 granite = mix(vec3(0.071,0.085,0.099), vec3(0.225,0.201,0.172), wide);
  granite *= mix(0.48, 1.0, crack) * clamp(0.12 + 5.45 * luma, 0.23, 2.55);
  granite *= 0.56 + 0.88 * bed.g;
  // Shallow iron seams exposed where the cut crosses the bedding.
  float rust = smoothstep(0.61, 0.75, cut + 0.26 * (bed.r - 0.5));
  granite *= mix(vec3(1.), vec3(1.23,0.94,0.79), rust);
  float grass = smoothstep(0.62, 0.92, n.y + 0.28 * (grain - 0.5) + edge);
  grass *= smoothstep(0.45, 7.0, p.y) * (1.0 - smoothstep(91.0,137.0,p.y + 26.0*(wide-0.5)));
  vec3 moss = mix(vec3(0.028,0.053,0.026), vec3(0.105,0.127,0.045), smoothstep(0.23,0.72, wide * 0.74 + grain * 0.26));
  float needles = smoothstep(0.49, 0.72, bed.b * 0.28 + wide * 0.47 + cut * 0.25);
  moss = mix(moss, vec3(0.135,0.082,0.043), needles * 0.92);
  moss *= (0.14 + 1.72 * grit.b) * mix(0.76, 1.06, cut);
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
  // Long, wind-polished ribs run obliquely over the summit. Cold blue in the
  // troughs and a brighter lip on the leeward side keep relief in a whiteout.
  float rib = texture2D(uPuddleTex, swept * vec2(0.029, 0.116) + vec2(wide, grain) * 0.026).r;
  float drift = smoothstep(0.28, 0.74, rib + 0.41 * (wide - 0.5) + 0.25 * (grain - 0.5));
  float loose = smoothstep(0.35, 1.48, depth) * (1.0 - 0.46 * gravel);
  vec3 snow = mix(vec3(0.34,0.425,0.535), vec3(0.83,0.87,0.9), 0.66 * loose + 0.34 * drift);
  snow *= 0.785 + 0.29 * grit.b + 0.14 * bed.r;
  base = mix(base, snow, frost);
  // Heights in metres, for the lighting normal. The road keeps its own normal map.
  float rockH = 0.064 * luma + 0.036 * crack + 0.017 * bed.g;
  float soilH = mix(0.016 * grit.b, 0.018 * grit.r, gravel);
  float iceH = mix(0.026, 0.062, loose) * drift + 0.009 * grain + 0.006 * grit.g;
  alpRelief = mix(mix(rockH, soilH, max(grass, gravel)), iceH, frost);
  base *= mix(0.47, 1.0, smoothstep(-0.2, 0.95, p.y + edge));

  vec2 block = (q + vec2(0.04,0.13)) * vec2(1.0, 2.0);
  block.x += 0.5 * mod(floor(block.y), 2.0);
  vec2 joint = abs(fract(block + 0.5) - 0.5);
  vec2 footprint = max(vec2(0.002), fwidth(q) * vec2(1.0,2.0));
  float groove = max(stripe(joint.x, 0.008, footprint.x), stripe(joint.y, 0.016, footprint.y));
  float tile = wetHash(floor(block)).x;
  vec3 paved = vec3(0.25,0.219,0.196) * (0.57 + 0.83 * grit.r) * (1.0 - 0.64 * groove) * (0.89 + 0.21 * tile);
  alpRelief = mix(alpRelief, 0.004 * (grit.r - groove), paving);
  base = mix(base, paved, paving);

  // Pool the four platform lanterns on the actual pavers, including the rainy
  // approach. Folding the station frame gives the distance to the nearest post.
  if (vShoulder.x < 3.) {
    vec2 rel = q - (p.y < 72.0 ? vec2(${TRAM_STOPS[0].x.toFixed(1)}, ${TRAM_STOPS[0].z.toFixed(1)}) :
        vec2(${TRAM_STOPS[1].x.toFixed(1)}, ${TRAM_STOPS[1].z.toFixed(1)}));
    const vec2 axis = vec2(${Math.cos(LIFT_ANGLE).toFixed(6)}, ${Math.sin(LIFT_ANGLE).toFixed(6)});
    vec2 station = abs(mat2(axis.x, axis.y, -axis.y, axis.x) * rel);
    vec2 pillar = station - vec2(${POSTS.x}, ${POSTS.z});
    vec2 post = max(abs(pillar) - 0.34, vec2(0.0));
    float groundShade = 0.76 * exp(-4.0 * dot(post, post));
    alpSpill = 1.13 * exp(-0.151 * dot(pillar, pillar));
    vec2 boarding = station - vec2(0., 2.30);
    alpSpill += 0.62 * exp(-0.093 * dot(boarding, boarding));
    // Amber squares of light under the windows, warm light from the open door.
    vec2 hall = abs(q - vec2(${LODGE.x.toFixed(1)}, ${LODGE.z.toFixed(1)}));
    vec2 wall = hall - vec2(10., 8.);
    float along = min(abs(wall.x + 3.32), abs(wall.x - 3.52));
    vec2 jamb = max(vec2(abs(wall.x) - 5., hall.y - 8.), vec2(0.));
    groundShade += 0.56 * exp(-1.32 * dot(jamb, jamb));
    alpSpill += 0.89 * exp(-0.147 * dot(vec2(along,wall.y),vec2(along,wall.y)));
    vec2 door = vec2(hall.x * 0.42, q.y - ${(LODGE.z + 8).toFixed(1)});
    alpSpill += 1.05 * exp(-0.18 * dot(door,door));
    base *= 1.0 - groundShade;
    alpSpill *= 1.0 - smoothstep(0.,3.,vShoulder.x);
  }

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
  // The start and finish bands belong to the road, so neither can hover above
  // a bend. Average the checks into their mean colour in distant grazing views.
  float band = min(abs(s - ${TRAM_RACE.start.toFixed(2)}), abs(s - ${TRAM_RACE.finish.toFixed(3)}));
  float ds = max(0.003, fwidth(s));
  if (band < 0.84 && lane < 3.69) {
    vec2 pCheck = vec2(vCourse.x, s - (s < 100. ? ${TRAM_RACE.start.toFixed(2)} : ${TRAM_RACE.finish.toFixed(3)})) * 2.0 + 0.5;
    float w = max(px, ds);
    float edgeD = min(abs(fract(pCheck.x) - 0.5), abs(fract(pCheck.y) - 0.5));
    float on = mod(floor(pCheck.x + 0.5) + floor(pCheck.y + 0.5), 2.);
    float cell = mix(0.5, on, smoothstep(0.0, w, edgeD) * (1.0 - smoothstep(0.06,0.44,w)));
    vec3 chalk = mix(vec3(0.031,0.035,0.036), vec3(0.8,0.774,0.65), cell);
    macadam = mix(macadam, chalk, stripe(band, 0.55, ds) * paint);
  }
  diffuseColor.rgb = mix(base, macadam, road) * vShoulder.y;
}
`;

const RELIEF = /* glsl */ `
{
  // Differentiate the final mixed surface, so snow, grit and cut stone need
  // neither separate normal maps nor a second set of texture reads.
  vec3 dx = -dFdx(vViewPosition), dy = -dFdy(vViewPosition);
  vec3 across = cross(dy, nonPerturbedNormal);
  vec3 along = cross(nonPerturbedNormal, dx);
  float area = dot(dx, across);
  vec3 slope = (dFdx(alpRelief) * across + dFdy(alpRelief) * along) * sign(area) / max(abs(area), 1e-10);
  slope *= inversesqrt(1.0 + 3.0 * dot(slope, slope));
  vec3 roughNormal = normalize(nonPerturbedNormal - slope);
  normal = normalize(mix(roughNormal, normal, alpRoad));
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
      .replace('wetK = uWet;', 'wetK = uWet * (1.0 - alpFrost) * (1.0 - 0.24 * smoothstep(103.,129.,vWetPos.y));')
      .replace('wetPuddle = smoothstep', 'wetPuddle = alpPaved * (1.0 - 0.62 * smoothstep(103.,129.,vWetPos.y)) * smoothstep')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${RELIEF}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += diffuseColor.rgb * alpSpill * uWetNight * vec3(1.,0.64,0.29);`)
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
