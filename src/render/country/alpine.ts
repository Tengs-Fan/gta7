// One continuous cut from the salt line to the snow line. Asphalt, wheel tracks, paint,
// gravel, forest floor and rock all share the same triangles the tyres stand on.
import * as THREE from 'three';
import { clamp } from '../../core/math';
import { SEABED_Y } from '../../world/constants';
import { GROTTO_MOUTH } from '../../world/country/grotto';
import { CAVERN_BOX, cavernGround } from '../../world/country/cavern';
import { opalTrailEdge } from '../../world/country/opalTrail';
import { fallsEdge } from '../../world/country/fallsWalk';
import { HIGHLINE_HALF, HIGHLINE_LENGTH, highlineProjection } from '../../world/country/highline';
import { CROWN_BOX, CROWN_STEP, crownGround } from '../../world/country/crown';
import { CROWN_WEST } from '../../world/country/crownSeam';
import { CROWN_EAST, CROWN_HALF, crownProjection, opalApron } from '../../world/country/crownRoute';
import { KESTREL_BOX, KESTREL_STEP, kestrelGround } from '../../world/country/kestrel';
import { BRIDGE_BOX, KESTREL_HALF } from '../../world/country/kestrelBridge';
import { TRAM_STOPS } from '../../world/country/kestrelLift';
import { LIFT_ANGLE, POSTS } from '../../world/country/kestrelVenues';
import { KESTREL_LENGTH, LODGE, LODGE_PAD, TRAM_PADS, TRAM_RACE, kestrelProjection, kestrelRoadEdge, kestrelTrailEdge } from '../../world/country/kestrelRoute';
import type { CityLayout, Rect } from '../../world/layout';
import { assets } from '../assets';
import { withTerrainFog } from '../city/facadeShader';
import { ROCK_ID } from '../city/rockScan';
import { trunkFoot } from '../trees/forest';
import type { CountryView } from './index';
import { landScan } from './land';
import { Slope } from './slope';

const apron = (r: Rect, x: number, z: number) => Math.max(r.minX - x, x - r.maxX, r.minZ - z, z - r.maxZ);

// Across the western seam, the next sample belongs to the other half of the same slope.
export function crownSurface(x: number, z: number): number {
  return x < CROWN_WEST && z >= CAVERN_BOX.minZ && z <= CAVERN_BOX.maxZ ? cavernGround(x, z) : crownGround(x, z);
}

// Darken hollows, particularly under the steep cuts along the road. Sample the horizon in
// eight directions from the actual surface. The cosine-weighted area under it is sin²(elevation).
export function mountainShelter(x: number, y: number, z: number, ground: (x: number, z: number) => number): number {
  let sum = 0;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    if (!a && !b) continue;
    let rise = 0;
    for (let r = 4; r <= 64; r *= 2) rise = Math.max(rise, (ground(x + r * a, z + r * b) - y) / r);
    sum += rise * rise / (rise * rise + a * a + b * b);
  }
  return 1 - sum * 0.11;
}

/** Both sides of Cathedral Reach use the same signed track offset. The
 * +16 keeps it outside the range used for paved forecourts on Kestrel. */
export function paintHighline(x: number, z: number, road: Float32Array, land: Float32Array, k: number): void {
  if (x < -3336 || x > -2822 || z < -207 || z > 1) return;
  const { d, s, side } = highlineProjection(x, z);
  if (d > 8) return;
  // A crescent of hard standing beside the parked Viper.
  const widening = side > 0 ? 2.45 * Math.max(0, 1 - Math.abs(s - HIGHLINE_LENGTH + 14) / 9) : 0;
  road[4 * k + 3] = Math.min(road[4 * k + 3]!, d - HIGHLINE_HALF - widening);
  land[k * 2] = 16 + side;
}

/** The far mesh keeps points on the near lattice. */
export function mountainMesh(step: number, tile: number, range?: Rect): THREE.BufferGeometry {
  const { minX, minZ, maxX, maxZ } = range ?? KESTREL_BOX;
  const ground = range ? crownSurface : kestrelGround;
  const projection = range ? crownProjection : kestrelProjection;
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
    const y = ground(x, z);
    const { s, side, d } = projection(x, z);
    position[3 * k] = x;
    // Match the two ribbons' 12 mm asphalt lift where the road meets the deck and valley.
    position[3 * k + 1] = range && d < 8 && x >= CROWN_WEST && x <= CROWN_EAST ? y + 0.012 : y;
    position[3 * k + 2] = z;
    uv[2 * k] = x / tile;
    uv[2 * k + 1] = z / tile;
    // A signed cross road coordinate keeps both centre stripes visible through turns.
    road[4 * k] = side;
    road[4 * k + 1] = s;
    if (range) {
      road[4 * k + 2] = Math.min(12, Math.max(d - CROWN_HALF, CROWN_WEST - x - 0.1, x - CROWN_EAST - 0.1));
      road[4 * k + 3] = side < 0 ? Math.min(8, Math.max(0, d - 6) - opalApron(s)) : 8;
      road[4 * k + 3] = Math.min(road[4 * k + 3]!, fallsEdge(x, z), opalTrailEdge(x, z));
      land[k * 2] = 10;
      paintHighline(x, z, road, land, k);
    } else {
      road[4 * k + 2] = Math.min(12, kestrelRoadEdge(x, z));
      road[4 * k + 3] = clamp(kestrelTrailEdge(x, z), -4, 8);
      land[k * 2] = Math.min(10, apron(LODGE_PAD, x, z), apron(TRAM_PADS[0], x, z), apron(TRAM_PADS[1], x, z));
    }
    land[k * 2 + 1] = y <= SEABED_Y ? 1 : mountainShelter(x, y, z, ground);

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
  // The coarse coastline reaches seabed vertices skipped by the fine mesh.
  // Give those unused vertices an up normal before sharing the attribute.
  const normal = g.getAttribute('normal');
  for (let i = 0; i < count; i++) if (normal.getY(i) === 0) normal.setY(i, 1);
  if (range) {
    // Adjacent cells share positions and lighting, even when only one is at full detail.
    const n = new THREE.Vector3();
    const edge = (k: number) => {
      const x = position[3 * k]!, z = position[3 * k + 2]!;
      n.set(ground(x - step, z) - ground(x + step, z), step * 2, ground(x, z - step) - ground(x, z + step)).normalize();
      normal.setXYZ(k, n.x, n.y, n.z);
    };
    for (let i = 0; i < nx; i++) { edge(i); edge(count - nx + i); }
    for (let i = nx; i < count - nx; i += nx) { edge(i); edge(i + nx - 1); }
  }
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
#ifdef CROWN_RANGE
  // The dipping beds cut across the gullies at an angle. Narrow shale
  // seams darken the lee side while limestone catches light on the lip.
  float fault = p.y + 0.23 * p.x - 0.135 * p.z + 7.8 * wide + 0.85 * cut;
  float stratum = texture2D(uPuddleTex, vec2(0.0051 * (p.x - p.z), 0.183 * fault)).r;
  float seam = smoothstep(0.35, 0.625, 0.7 * stratum + 0.3 * cut);
  granite *= mix(vec3(0.56,0.63,0.7),vec3(1.04,1.09,1.13),seam);
  granite *= mix(vec3(1.), vec3(1.15,0.94,0.74), rust);
#else
  granite *= mix(vec3(1.), vec3(1.23,0.94,0.79), rust);
#endif
  float grass = smoothstep(0.62, 0.92, n.y + 0.28 * (grain - 0.5) + edge);
  grass *= smoothstep(0.45, 7.0, p.y) * (1.0 - smoothstep(91.0,137.0,p.y + 26.0*(wide-0.5)));
  vec3 moss = mix(vec3(0.028,0.053,0.026), vec3(0.105,0.127,0.045), smoothstep(0.23,0.72, wide * 0.74 + grain * 0.26));
  float needles = smoothstep(0.49, 0.72, bed.b * 0.28 + wide * 0.47 + cut * 0.25);
  moss = mix(moss, vec3(0.135,0.082,0.043), needles * 0.92);
  moss *= (0.14 + 1.72 * grit.b) * mix(0.76, 1.06, cut);
  vec3 base = mix(granite, moss, grass);
  vec3 scree = mix(vec3(0.22,0.19,0.154), vec3(0.136,0.125,0.117), wide);
#ifdef CROWN_RANGE
  // Pale crushed rock, twin ruts and a thin strip of moss between them.
  float verge = abs(vShoulder.x - 16.0 + 0.12 * (wide - 0.5) + 0.08 * edge);
  float bedK = gravel * (1.0 - smoothstep(1.5, 2.6, verge));
  float trailRut = 1.0 - smoothstep(0.12, 0.41, abs(verge - 0.81) + edge * 0.36);
  float clover = (1.0 - smoothstep(0.02, 0.55, verge + edge)) * smoothstep(0.33,0.68, wide + edge * 1.6);
  vec3 track = mix(vec3(0.32,0.245,0.166), vec3(0.155,0.118,0.081), trailRut);
  scree = mix(scree, mix(track, moss, clover * 0.63), bedK);
#endif
  base = mix(base, scree * (0.19 + 1.62 * grit.r), gravel);

  // Snow settles in lee gullies and on upward faces. The service crew clears the
  // hard surfaces, leaving the path and the verge with windblown drifts.
  float depth = (p.y - 117.0) * 0.037 + wide * 0.68 + grain * 0.24 + edge;
  depth += (n.y - 0.90) * 1.65 - n.z * 0.52;
  depth -= gravel * 0.74 + (1.0 - grit.r) * 0.25;
#ifdef CROWN_RANGE
  // A cap persists over the high ridge. On steep walls the underlying
  // bedding remains visible as exposed ribs between the snow chutes.
  depth += 0.23 + 0.38 * (0.64 - n.y) + 0.52 * (stratum - 0.4);
  float shelter = n.y + edge + (seam - 0.6) * 0.16 + (wide - 0.5) * 0.36;
  float frost = smoothstep(0.12,0.65,depth) * smoothstep(0.21,0.63,shelter);
#else
  float frost = smoothstep(0.36, 0.74, depth) * smoothstep(0.45, 0.86, n.y + edge);
#endif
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
#ifdef CROWN_RANGE
  soilH -= 0.032 * trailRut * bedK;
#endif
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

#ifndef CROWN_RANGE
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

#endif
  float lane = abs(vCourse.x);
  float s = vCourse.y;
  float px = clamp(fwidth(vCourse.x), 0.003, 2.0);
  vec3 macadam = diffuseColor.rgb * (0.82 + 0.38 * grain);
#ifdef CROWN_RANGE
  const float trackCentre = 2.5;
  const float stripeOffset = 4.65;
#else
  const float trackCentre = 1.96;
  const float stripeOffset = ${(KESTREL_HALF - 0.39).toFixed(3)};
#endif
  float tracks = 1.0 - smoothstep(0.10, 0.5, abs(abs(lane - trackCentre) - 0.8) + edge);
  macadam *= 1.0 - 0.18 * tracks;
  macadam = mix(macadam, scree, 0.62 * smoothstep(-0.51,0.12,dist + edge));
  float line = stripe(lane - 0.138, 0.063, px);
  float shoulder = stripe(lane - stripeOffset, 0.066, px);
  float paint = smoothstep(0.14,0.53,grit.r + 0.16) * 0.86;
  #ifndef CROWN_RANGE
  paint *= 1.0 - smoothstep(${(KESTREL_LENGTH - 18).toFixed(3)}, ${(KESTREL_LENGTH - 16).toFixed(3)}, s);
  paint *= smoothstep(-0.2, 0.0, s) * smoothstep(-0.18, 0.04, ${BRIDGE_BOX.minZ.toFixed(1)} - p.z);
  #endif
  macadam = mix(macadam,vec3(0.86,0.50,0.057),line * paint);
  macadam = mix(macadam,vec3(0.74,0.74,0.66),shoulder * paint * smoothstep(-0.9,-0.45,dist));
  #ifndef CROWN_RANGE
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
  #endif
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

export function mountainMaterial(view: CountryView, crown = false): THREE.Material {
  const city = view.city;
  const mat = city.wet.patch(city.ground.material('road'));
  // Self-shade comes from the mesh horizon. Don't additionally bind the asphalt AO.
  mat.aoMap = null;
  if (crown) mat.defines = { ...mat.defines, CROWN_RANGE: 1 };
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
  mat.customProgramCacheKey = () => crown ? 'crown-alpine' : 'kestrel-alpine';
  return withTerrainFog(mat, city.buildingU);
}

// Keep the 8 m grid over bare slopes. Under the forest and rocks, split its
// triangles twice to recover the exact 2 m surface the objects stand on.
// Neighbours share each edge midpoint so a cut never opens a crack.
export function distantMountain(near: THREE.BufferGeometry, layout: CityLayout, range?: Rect): THREE.BufferGeometry {
  const { minX, minZ, maxX, maxZ } = range ?? KESTREL_BOX;
  const step = range ? CROWN_STEP : KESTREL_STEP;
  const nx = (maxX - minX) / step + 1;
  const position = near.getAttribute('position');
  const split = new Uint8Array(position.count);
  const support = (x: number, z: number, radius: number) => {
    if (x < minX || x > maxX || z < minZ || z > maxZ) return;
    for (const stride of [4, 2]) {
      const cell = stride * step;
      const half = stride / 2;
      const x0 = Math.max(0, Math.floor((x - radius - minX) / cell));
      const z0 = Math.max(0, Math.floor((z - radius - minZ) / cell));
      const x1 = Math.min((maxX - minX) / cell - 1, Math.floor((x + radius - minX) / cell));
      const z1 = Math.min((maxZ - minZ) / cell - 1, Math.floor((z + radius - minZ) / cell));
      for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
        const mid = (j * stride + half) * nx + i * stride + half;
        // Which side(s) of the cell diagonal the footprint touches.
        const side = x + z - (minX + minZ + (i + j + 1) * cell);
        split[mid] = 1;
        if (side <= 2 * radius) split[mid - half] = split[mid - half * nx] = 1;
        if (side >= -2 * radius) split[mid + half] = split[mid + half * nx] = 1;
      }
    }
  };
  for (const p of layout.props) support(p.x, p.z, p.scale * (p.kind === 'bush' ? 0.5 : p.kind === 'pine' || p.kind === 'tree' ? trunkFoot(p) : 0.32));
  const { rocks, stones } = layout.country.shoreThings;
  for (const rock of rocks) support(rock.x, rock.z, 1.2 * rock.size);
  for (const stone of stones) support(stone.x, stone.z, 0);

  if (range) {
    // No T junctions at cell boundaries or across either side of the road. The
    // far cells retain the paint and the same survey points on all four edges.
    const road = near.getAttribute('aCourse');
    for (let k = 0; k < position.count; k++) {
      if (k < nx || k >= position.count - nx || k % nx === 0 || k % nx === nx - 1 || road.getZ(k) < 9 || road.getW(k) < 4) split[k] = 1;
    }
  }

  // Only the original horizontal, vertical and diagonal edges have midpoints.
  // The shorter connecting edges created along a transition are terminal.
  const edges = new Uint8Array(4 * nx + 1);
  for (const s of [4, 2]) edges[s] = edges[s * nx] = edges[s * (nx - 1)] = 1;
  const midpoint = (a: number, b: number) => edges[Math.abs(a - b)] && split[(a + b) / 2] ? (a + b) / 2 : 0;
  const indices: number[] = [];
  const face = (a: number, b: number, c: number): void => {
    const m = midpoint(a, b), n = midpoint(b, c), o = midpoint(c, a);
    if (m && n && o) {
      face(a, m, o); face(b, n, m); face(c, o, n); face(m, n, o);
    } else if (m) {
      face(a, m, c); face(m, b, c);
    } else if (n) {
      face(b, n, a); face(n, c, a);
    } else if (o) {
      face(c, o, b); face(o, a, b);
    } else if (position.getY(a) > SEABED_Y || position.getY(b) > SEABED_Y || position.getY(c) > SEABED_Y) {
      indices.push(a, b, c);
    }
  };
  for (let row = 0; row < position.count - nx; row += nx * 4) for (let i = 0; i < nx - 1; i += 4) {
    const a = row + i, b = a + 4, c = a + 4 * nx;
    face(a, c, b);
    face(b, c, c + 4);
  }
  const far = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(near.attributes)) far.setAttribute(name, attr);
  far.setIndex(indices);
  far.boundingBox = near.boundingBox;
  return far;
}

/** Cut just the bottom metre out of the four cliff cells behind the falling sheet.
 * Keep the cap on its original planes, including the attribute interpolation across
 * each diagonal. The distant survey still spans the opening. */
export function cutFallsMouth(geo: THREE.BufferGeometry): void {
  const { x, z, half } = GROTTO_MOUTH;
  const bounds = geo.boundingBox!;
  if (x + half <= bounds.min.x || x - half >= bounds.max.x || z < bounds.min.z || z > bounds.max.z) return;
  const p = geo.getAttribute('position'), source = geo.index!.array;
  const cuts: [number, number][] = [], faces: number[] = [];
  const mid = (a: number, b: number) => p.count + cuts.push([a, b]) - 1;
  for (let k = 0; k < source.length; k += 6) {
    const a = source[k]!, c = source[k + 1]!, b = source[k + 2]!, d = source[k + 5]!;
    if (p.getZ(a) === z - 1 && p.getX(a) >= x - half && p.getX(a) < x + half) {
      const l = mid(a, c), m = mid(c, b), r = mid(b, d);
      faces.push(a, l, m, a, m, b, b, m, r);
    } else faces.push(a, c, b, b, c, d);
  }
  for (const [key, attr] of Object.entries(geo.attributes)) {
    const n = attr.itemSize;
    const out = new Float32Array((p.count + cuts.length) * n);
    out.set(attr.array);
    let k = p.count * n;
    for (const [a, b] of cuts) {
      for (let i = 0; i < n; i++) out[k++] = (attr.array[a * n + i]! + attr.array[b * n + i]!) / 2;
    }
    geo.setAttribute(key, new THREE.BufferAttribute(out, n));
  }
  geo.setIndex(faces);
}

/** Keep the cliff above Cathedral Reach open along the western edge. East
 * of it, tile at most 216 × 256 m per draw, with an 8 m distant lattice. */
export function buildCrown(view: CountryView): void {
  const mat = mountainMaterial(view, true);
  const { minX, maxX, minZ, maxZ } = CROWN_BOX;
  const cell = (bounds: Rect) => {
    const geo = mountainMesh(CROWN_STEP, view.city.ground.tile('road'), bounds);
    const far = new Slope(distantMountain(geo, view.world.layout, bounds), mat);
    cutFallsMouth(geo);
    const near = new Slope(geo, mat);
    near.name = far.name = 'crown-range';
    near.castShadow = true;
    view.addCell(bounds, [near], [far], true);
  };
  // Only the sheltered shoreline extends west beneath the eastern abutment.
  cell({ minX, maxX: CROWN_WEST, minZ: -8, maxZ });
  for (let x = CROWN_WEST; x < maxX; x += 216) for (let z = minZ; z < maxZ; z += 256) {
    cell({ minX: x, maxX: Math.min(maxX, x + 216), minZ: z, maxZ: z + 256 });
  }
}

export function buildAlpine(view: CountryView): void {
  const mat = mountainMaterial(view);
  const geometry = mountainMesh(KESTREL_STEP, view.city.ground.tile('road'));
  const near = new Slope(geometry, mat);
  const far = new Slope(distantMountain(geometry, view.world.layout), mat);
  near.name = far.name = 'kestrel-mountainside';
  near.castShadow = true;
  view.addCell(KESTREL_BOX, [near], [far], true);
}
