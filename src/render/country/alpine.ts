// One continuous cut from the salt line to the snow line. Asphalt, wheel tracks, paint,
// gravel, forest floor and rock all share the same triangles the tyres stand on.
import * as THREE from 'three';
import { clamp } from '../../core/math';
import { SEABED_Y } from '../../world/constants';
import { GROTTO_MOUTH } from '../../world/country/grotto';
import { CAVERN_BOX, cavernGround } from '../../world/country/cavern';
import { opalTrailEdge } from '../../world/country/opalTrail';
import { fallsEdge } from '../../world/country/fallsWalk';
import { HIGHLINE_HALF, HIGHLINE_LENGTH, highlineEdge, highlineProjection } from '../../world/country/highline';
import { CROWN_BOX, CROWN_STEP, crownGround, RAM_LEDGE } from '../../world/country/crown';
import { CROWN_WEST } from '../../world/country/crownSeam';
import { CROWN_EAST, CROWN_HALF, crownProjection, opalApron } from '../../world/country/crownRoute';
import { KESTREL_BOX, KESTREL_STEP, kestrelGround } from '../../world/country/kestrel';
import { BRIDGE_BOX, KESTREL_HALF } from '../../world/country/kestrelBridge';
import { OPAL_FALLS } from '../../world/country/opalFalls';
import { TRAM_STOPS, TRAM_TOWERS, tramPoint } from '../../world/country/kestrelLift';
import { LIFT_ANGLE, POSTS } from '../../world/country/kestrelVenues';
import { KESTREL_LENGTH, LODGE, LODGE_PAD, TRAM_PADS, TRAM_RACE, kestrelProjection, kestrelRoadEdge, kestrelTrailEdge } from '../../world/country/kestrelRoute';
import { rectContains, type CityLayout, type Rect } from '../../world/layout';
import { withTerrainFog } from '../city/facadeShader';
import { trunkFoot } from '../trees/forest';
import type { CountryView } from './index';
import { buildCrags } from './crags';
import { onSummit, summitGround, SUMMITS } from './summits';
import { GeoBuilder } from '../geo';
import { STRATA, STRATA_GLSL, strata } from './strata';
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
${STRATA_GLSL}
float stripe(float d, float w, float px) {
  return clamp((w + 0.5 * px - abs(d)) / px, 0.0, min(1.0, 2.0 * w / px));
}
// Which of two grounds lies on top: the mask says where, their heights which stones come through first.
float settle(float mask, float over, float under) {
  return clamp((mask - 0.5) * 2.1 + (over - under) * 0.9 + 0.5, 0.0, 1.0) * step(0.004, mask);
}
`;

const CLIMB = /* glsl */ `
float alpPaved;
float alpFrost;
float alpRoad;
float alpRelief;
float alpDamp = 0.0;
float alpSpill = 0.0;
vec3 alpNormal;
{
  vec3 p = vWetPos.xyz;
  vec3 n = normalize(vAlpineNormal);
  vec3 dpx = dFdx(p), dpy = dFdy(p);
  float away = length(vViewPosition);
  vec2 q = p.xz;
  vec2 slope = q + p.y * vec2(0.41, -0.82);
  vec2 slopeX = dpx.xz + dpx.y * vec2(0.41, -0.82), slopeY = dpy.xz + dpy.y * vec2(0.41, -0.82);
  // The wet layer already binds the same repeating cloud noise as the ground detail.
  float wide = texture2D(uPuddleTex, slope * 0.009).r;
  float patchy = texture2D(uPuddleTex, slope * 0.031 + 0.31).r;
  float grain = texture2D(uPuddleTex, slope * 0.154 + 0.68).r;
  vec2 swept = mat2(0.84, -0.54, 0.54, 0.84) * slope;

  // The stone. Three scales of two scanned walls: blocks a metre or two across, the slab they
  // break out of, and the same jointing again over sixty metres, which carries a face seen from
  // the valley. The beds dip, and the seams wander, so no tile lines up with its neighbour.
  vec3 sides = strataSides(n);
  float warp = textureLod(uPuddleTex, slope * 0.0062, 4.0).r - 0.5;
  vec3 st = p;
  st.y += dot(p.xz, vec2(0.18, 0.31)) + warp * 9.0;
  vec3 stX = dpx, stY = dpy;
  stX.y += dot(dpx.xz, vec2(0.18, 0.31));
  stY.y += dot(dpy.xz, vec2(0.18, 0.31));
  vec4 reliefA, reliefB, reliefC = vec4(0.0, 0.0, 0.0, 0.5);
  vec3 stone = strataWall(st, stX, stY, sides, n, 23.0, ${STRATA.slab}.0, reliefA);
  vec3 broad = strataWall(st.zyx * vec3(1.0, 0.83, 1.0) + 17.0, stX.zyx * vec3(1.0, 0.83, 1.0), stY.zyx * vec3(1.0, 0.83, 1.0), sides.zyx, n.zyx, 71.0, ${STRATA.blocks}.0, reliefB);
  reliefB.xz = reliefB.zx;
  float close = 1.0 - smoothstep(150.0, 320.0, away);
  if (close > 0.0) {
    vec3 cut = strataWall(st, stX, stY, sides, n, 8.7, ${STRATA.blocks}.0, reliefC);
    stone = mix(stone * broad, stone * 0.45 + cut * 0.62, close * 0.78);
    reliefC.w = mix(0.5, reliefC.w, close);
  } else stone *= broad;
  stone *= mix(vec3(1.0), broad, 0.35);
  // The scans are of a brown hill. Ours is granite: most of their hue goes, their light stays.
  stone = mix(vec3(dot(stone, vec3(0.2126, 0.7152, 0.0722))), stone, 0.35);
  vec3 tilt = reliefA.xyz * 0.75 + reliefB.xyz * 0.9 + reliefC.xyz * 1.15 * close;
  vec3 face = normalize(n + tilt);
  float stoneH = 0.5 * reliefC.w + 0.28 * reliefA.w + 0.22 * reliefB.w;

  // Cool granite, a warmer bed here and there, rust where iron weeps out of a seam, and the
  // dark streaks water leaves down a wall.
#ifdef CROWN_RANGE
  vec3 granite = mix(vec3(0.142,0.150,0.160), vec3(0.212,0.209,0.201), smoothstep(0.25, 0.75, wide));
#else
  vec3 granite = mix(vec3(0.146,0.146,0.146), vec3(0.218,0.207,0.191), smoothstep(0.25, 0.75, wide));
#endif
  float fault = p.y + 0.23 * p.x - 0.135 * p.z + 24.0 * warp;
  float stratum = texture2D(uPuddleTex, vec2(0.0041 * (p.x - p.z), 0.071 * fault)).r;
  granite *= mix(vec3(0.76,0.79,0.84), vec3(1.10,1.08,1.05), smoothstep(0.3, 0.68, stratum));
  granite = mix(granite, granite * vec3(1.24,0.95,0.74), 0.6 * smoothstep(0.58, 0.78, stratum * 0.5 + patchy * 0.5));
  float weep = texture2D(uPuddleTex, vec2((p.x + p.z) * 0.047 + warp, (p.y + p.x * 0.3) * 0.0047)).r;
  float upright = 1.0 - smoothstep(0.35, 0.7, n.y);
  granite *= 1.0 - 0.34 * upright * smoothstep(0.5, 0.78, weep);
  granite *= stone * mix(0.5, 1.12, smoothstep(0.12, 0.62, stoneH));
  // Lichen and moss keep to what looks up.
  float flatness = mix(n.y, face.y, 0.42);
  granite = mix(granite, granite * vec3(0.72,0.84,0.48), 0.55 * smoothstep(0.42, 0.72, face.y) * smoothstep(0.38, 0.62, patchy) * smoothstep(1.0, 9.0, p.y) * (1.0 - smoothstep(95.0, 130.0, p.y)));

  // Loose ground: scree under the walls, then turf and the pines' litter.
  vec3 t;
  vec2 gu = slope / 2.9;
  vec3 rubble = strataAt(gu, slopeX / 2.9, slopeY / 2.9, ${STRATA.scree}.0, t);
  vec3 screeT = t;
  rubble = mix(vec3(dot(rubble, vec3(0.2126, 0.7152, 0.0722))), rubble, 0.45);
  vec3 screeC = mix(vec3(0.186,0.180,0.171), vec3(0.136,0.131,0.126), wide) * rubble;
  float turfAt = flatness + 0.20 * (grain - 0.5) + 0.16 * (patchy - 0.5);
  float loose = smoothstep(0.60, 0.70, turfAt + 0.07 * (wide - 0.5));
  float turf = smoothstep(0.715, 0.80, turfAt + 0.10 * (wide - 0.5)) * smoothstep(0.45, 5.0, p.y) * (1.0 - smoothstep(88.0, 132.0, p.y + 30.0 * (wide - 0.5)));
  vec3 base = granite;
  vec3 away3 = tilt;
  float baseH = stoneH;
  float k = settle(loose, screeT.z, stoneH);
  base = mix(base, screeC, k);
  vec3 groundTilt = vec3(screeT.x, 0.0, -screeT.y);
  away3 = mix(away3, groundTilt * 0.9, k);
  baseH = mix(baseH, screeT.z, k);
  vec3 moss = screeC;
  if (turf > 0.0 || vShoulder.x > 11.0) {
    vec3 blades = strataAt(slope / 2.3, slopeX / 2.3, slopeY / 2.3, ${STRATA.grass}.0, t);
    vec3 grassT = t;
    // Broad sweeps of green and straw, tufts of each in the other, bare earth between them.
    float sun = smoothstep(0.38, 0.80, wide * 0.55 + patchy * 0.35 + grain * 0.22 - 0.03 + 0.0012 * p.y);
    vec3 green = mix(vec3(0.036,0.058,0.022), vec3(0.076,0.094,0.036), patchy);
    vec3 straw = mix(vec3(0.104,0.101,0.052), vec3(0.160,0.145,0.086), grain);
    moss = mix(green, straw, sun) * mix(vec3(1.0), blades, 0.9);
    float floorK = smoothstep(0.47, 0.64, patchy * 0.55 + wide * 0.45 + (grain - 0.5) * 0.35);
    vec3 litter = strataAt(swept / 3.2, mat2(0.84, -0.54, 0.54, 0.84) * slopeX / 3.2, mat2(0.84, -0.54, 0.54, 0.84) * slopeY / 3.2, ${STRATA.needles}.0, t);
    vec3 earth = mix(vec3(0.066,0.053,0.040), vec3(0.099,0.084,0.066), wide) * mix(vec3(1.0), litter, 0.8);
    float bareK = settle(floorK, t.z, grassT.z);
    moss = mix(moss, earth, bareK);
    vec3 turfTilt = mix(vec3(grassT.x, 0.0, -grassT.y), vec3(t.x, 0.0, -t.y), bareK);
    k = settle(turf, mix(grassT.z, t.z, bareK), baseH);
    base = mix(base, moss, k);
    away3 = mix(away3, turfTilt * 0.85, k);
    baseH = mix(baseH, 0.5, k);
  }
  float edge = 0.26 * (grain - 0.5) + 0.19 * (screeT.z - 0.5);

  // The waterline: a black, slick band the swell keeps wet, weed under it, bleached salt above,
  // and shingle where the shore is level enough to hold it.
  float tide = p.y + 0.9 * (patchy - 0.5) + 0.5 * (grain - 0.5) + 0.5 * (stoneH - 0.5);
  if (tide < 4.5) {
    float level = smoothstep(0.72, 0.86, turfAt) * (1.0 - smoothstep(1.4, 2.8, tide));
    if (level > 0.0) {
      vec3 pebbles = strataAt(q / 2.1, dpx.xz / 2.1, dpy.xz / 2.1, ${STRATA.shingle}.0, t);
      k = settle(level, t.z, baseH);
      base = mix(base, pebbles * vec3(0.205,0.198,0.186), k);
      away3 = mix(away3, vec3(t.x, 0.0, -t.y), k);
    }
    base = mix(base, base * vec3(1.22,1.20,1.14) + 0.012, (1.0 - smoothstep(1.6, 3.6, tide)) * 0.7);
    float weed = 1.0 - smoothstep(-0.9, 0.05, tide);
    alpDamp = 1.0 - smoothstep(0.1, 1.1, tide);
    base *= mix(vec3(1.0), vec3(0.34,0.35,0.34), alpDamp);
    base = mix(base, base * vec3(0.75,0.95,0.42) + vec3(0.004,0.008,0.001), weed * smoothstep(0.35, 0.6, grain));
  }

  // Graded road, paths, two gravel viewpoints and the level station forecourts.
  float dist = vCourse.z;
  float road = 1.0 - smoothstep(-0.06, 0.06, dist + edge);
  float paving = 1.0 - smoothstep(-0.1, 0.08, vShoulder.x);
  alpPaved = max(paving, road);
  alpRoad = road;
  float path = min(dist - 1.05, min(vShoulder.x - 0.15, vCourse.w));
  float gravel = 1.0 - smoothstep(-0.35, 1.35, path + edge * 5.5 + (patchy - 0.5) * 1.5);
  vec3 scree = mix(vec3(0.205,0.178,0.146), vec3(0.142,0.130,0.118), wide);
#ifdef CROWN_RANGE
  // Pale crushed rock, twin ruts and a thin strip of moss between them.
  float verge = abs(vShoulder.x - 16.0 + 0.12 * (wide - 0.5) + 0.08 * edge);
  float bedK = gravel * (1.0 - smoothstep(1.5, 2.6, verge));
  float trailRut = 1.0 - smoothstep(0.12, 0.41, abs(verge - 0.81) + edge * 0.36);
  float clover = (1.0 - smoothstep(0.02, 0.55, verge + edge)) * smoothstep(0.33,0.68, wide + edge * 1.6);
  vec3 track = mix(vec3(0.32,0.245,0.166), vec3(0.155,0.118,0.081), trailRut);
  scree = mix(scree, mix(track, moss, clover * 0.63), bedK);
#endif
  k = settle(gravel, screeT.z, baseH);
  base = mix(base, scree * rubble, k);
  away3 = mix(away3, groundTilt, k);

  // Snow settles in lee gullies and on upward faces. The service crew clears the
  // hard surfaces, leaving the path and the verge with windblown drifts. On the walls
  // it lies on the ledges alone, and the cliffs between them stay bare.
  float depth = (p.y - 117.0) * 0.037 + wide * 0.68 + grain * 0.24 + edge;
  depth += (n.y - 0.90) * 1.65;
  depth -= gravel * 0.74 + (1.0 - screeT.z) * 0.25;
  float lying = mix(n.y, face.y, 0.6);
#ifdef CROWN_RANGE
  // The wind strips the ridges and the northern faces bare, and fills the gullies and what lies in their lee.
  float lee = n.z * 0.55 + 2.6 * (0.80 - vShoulder.y) + 3.4 * warp;
  depth += 0.05 + 0.3 * (stratum - 0.4) + clamp(lee, -0.9, 0.8);
  float frost = smoothstep(0.05, 0.50, depth) * smoothstep(0.50, 0.66, lying + 0.10 * (patchy - 0.5) + 0.11 * clamp(depth, 0.0, 2.2));
#else
  depth -= n.z * 0.52;
  float frost = smoothstep(0.36, 0.74, depth) * smoothstep(0.50, 0.74, lying + edge);
#endif
  alpFrost = frost * (1.0 - alpPaved);
  // Long, wind-polished ribs run obliquely over the summit. Cold blue in the
  // troughs and a brighter lip on the leeward side keep relief in a whiteout.
  if (frost > 0.0) {
    float rib = texture2D(uPuddleTex, swept * vec2(0.029, 0.116) + vec2(wide, grain) * 0.026).r;
    float drift = smoothstep(0.28, 0.74, rib + 0.41 * (wide - 0.5) + 0.25 * (grain - 0.5));
    float deep = smoothstep(0.35, 1.48, depth) * (1.0 - 0.46 * gravel);
    vec3 powder = strataAt(swept / 4.1, mat2(0.84, -0.54, 0.54, 0.84) * slopeX / 4.1, mat2(0.84, -0.54, 0.54, 0.84) * slopeY / 4.1, ${STRATA.snow}.0, t);
    vec3 snow = mix(vec3(0.46,0.53,0.62), vec3(0.83,0.86,0.89), 0.6 * deep + 0.4 * drift);
    snow *= 0.35 + 0.65 * powder;
    float lie = settle(frost, 0.62, stoneH);
    base = mix(base, snow, lie);
    away3 = mix(away3, vec3(t.x, 0.0, -t.y) * 0.7 + 0.12 * tilt, lie);
  }
  alpNormal = normalize(n + away3);
  // What the scans' own cracks keep from the sky, on top of the hollows of the mesh.
  base *= mix(0.72, 1.0, smoothstep(-0.25, 0.5, dot(alpNormal, n) - 0.35));

  alpRelief = 0.0;

  vec2 block = (q + vec2(0.04,0.13)) * vec2(1.0, 2.0);
  block.x += 0.5 * mod(floor(block.y), 2.0);
  vec2 joint = abs(fract(block + 0.5) - 0.5);
  vec2 footprint = max(vec2(0.002), fwidth(q) * vec2(1.0,2.0));
  float groove = max(stripe(joint.x, 0.008, footprint.x), stripe(joint.y, 0.016, footprint.y));
  float tile = wetHash(floor(block)).x;
  vec3 paved = vec3(0.25,0.219,0.196) * (0.57 + 0.43 * rubble.r) * (1.0 - 0.64 * groove) * (0.89 + 0.21 * tile);
  alpRelief = 0.004 * (screeT.z - groove);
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
  float paint = smoothstep(0.14,0.53,0.5 * rubble.r + 0.16) * 0.86;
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
  // The scans' own relief, in the world's axes. The pavers' comes from their height.
  vec3 rough = normalize((viewMatrix * vec4(alpNormal, 0.0)).xyz);
  float flags = max(0.0, alpPaved - alpRoad);
  if (flags > 0.0) {
    vec3 dx = -dFdx(vViewPosition), dy = -dFdy(vViewPosition);
    vec3 across = cross(dy, nonPerturbedNormal);
    vec3 along = cross(nonPerturbedNormal, dx);
    float area = dot(dx, across);
    vec3 slope = (dFdx(alpRelief) * across + dFdy(alpRelief) * along) * sign(area) / max(abs(area), 1e-10);
    slope *= inversesqrt(1.0 + 3.0 * dot(slope, slope));
    rough = normalize(mix(rough, normalize(nonPerturbedNormal - slope), flags));
  }
  normal = normalize(mix(rough, normal, alpRoad));
}
`;

export function mountainMaterial(view: CountryView, crown = false): THREE.Material {
  const city = view.city;
  const mat = city.wet.patch(city.ground.material('road'));
  // Self-shade comes from the mesh horizon. Don't additionally bind the asphalt AO.
  mat.aoMap = null;
  if (crown) mat.defines = { ...mat.defines, CROWN_RANGE: 1 };
  const before = mat.onBeforeCompile.bind(mat);
  const { colour, relief } = strata();
  mat.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.uniforms.uStrata = { value: colour };
    shader.uniforms.uStrataRelief = { value: relief };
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
material.roughness = max(material.roughness, (1.0 - alpPaved) * mix(0.8, 0.34, alpDamp));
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

/** The crests over a summit (summits.ts): where they end they run on a little way under the survey's ground. */
function summitMesh({ minX, minZ, maxX, maxZ }: Rect, step: number): THREE.BufferGeometry {
  const geo = new GeoBuilder();
  geo.heightGridWhere(minX, minZ, maxX, maxZ, step, (x, z) => summitGround(x, z) - (onSummit(x, z) ? 0 : 3), (x, z) => onSummit(x, z) ? 1 : 0, 1);
  const g = geo.build();
  const at = g.getAttribute('position');
  const course = new Float32Array(at.count * 4), land = new Float32Array(at.count * 2);
  for (let i = 0; i < at.count; i++) {
    course[i * 4 + 2] = 12;
    course[i * 4 + 3] = 8;
    land[i * 2] = 10;
    land[i * 2 + 1] = mountainShelter(at.getX(i), at.getY(i), at.getZ(i), summitGround);
  }
  g.setAttribute('aCourse', new THREE.BufferAttribute(course, 4));
  g.setAttribute('aShoulder', new THREE.BufferAttribute(land, 2));
  return g;
}

/** Farther than this from a path nobody comes. */
const FREE = 99;
/** A path's projection gives its own reach beyond it. */
const walkRoom = (d: number, reach: number): number => d > reach ? FREE : d;
const tramX = (z: number): number => {
  const [a, b] = TRAM_STOPS;
  return tramPoint((z - a.z) / (b.z - a.z)).x;
};

/** How steep (m a metre) the ground is where turf grows on the two mountains, off every road, path and platform; null elsewhere. */
export function mountainTurf(x: number, z: number): number | null {
  const crown = rectContains(CROWN_BOX, x, z);
  if (!crown && !rectContains(KESTREL_BOX, x, z)) return null;
  const ground = crown ? crownSurface : kestrelGround;
  const y = ground(x, z);
  if (y < 1 || y > 104) return null;
  let room;
  if (crown) {
    const { d, s, side } = crownProjection(x, z);
    room = Math.min(d - CROWN_HALF - 1.7 - (side < 0 ? opalApron(s) : 0), fallsEdge(x, z) - 0.6, opalTrailEdge(x, z) - 0.6, highlineEdge(x, z) - 0.6);
  } else room = Math.min(kestrelRoadEdge(x, z) - 1.7, kestrelTrailEdge(x, z) - 0.6, ...[LODGE_PAD, ...TRAM_PADS].map((p) => apron(p, x, z) - 0.6));
  if (room < 0) return null;
  const slope = Math.hypot(ground(x + 1, z) - ground(x - 1, z), ground(x, z + 1) - ground(x, z - 1)) / 2;
  return slope < 0.7 ? slope : null;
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
  // In the cells of the range, so that nothing new is lit from afar.
  for (const box of SUMMITS) {
    const near = new THREE.Mesh(summitMesh(box, CROWN_STEP), mat), far = new THREE.Mesh(summitMesh(box, CROWN_STEP * 2), mat);
    near.name = far.name = 'summit';
    near.castShadow = true;
    view.addCell(box, [near], [far], true);
  }
  buildCrags(view, {
    box: { minX: CROWN_WEST, minZ, maxX, maxZ }, ground: summitGround, seed: 90417,
    clear(x, z) {
      // The carved falls have a wall of their own (opalRock.ts).
      if (Math.abs(x - OPAL_FALLS.x) < 27 && z > OPAL_FALLS.z - 46 && z < OPAL_FALLS.impactZ + 8) return 0;
      const { d, s, side } = crownProjection(x, z);
      return Math.min(d >= 48 ? FREE : d - 8 - (side < 0 ? opalApron(s) : 0), walkRoom(highlineProjection(x, z).d - HIGHLINE_HALF, 14), walkRoom(fallsEdge(x, z), 6.3), walkRoom(opalTrailEdge(x, z), 6.3), Math.hypot(x - RAM_LEDGE.x, z - RAM_LEDGE.z) - 12);
    },
    shade: (x, y, z) => mountainShelter(x, y, z, crownSurface),
  }, mat);
}

export function buildAlpine(view: CountryView): void {
  const mat = mountainMaterial(view);
  const geometry = mountainMesh(KESTREL_STEP, view.city.ground.tile('road'));
  const near = new Slope(geometry, mat);
  const far = new Slope(distantMountain(geometry, view.world.layout), mat);
  near.name = far.name = 'kestrel-mountainside';
  near.castShadow = true;
  view.addCell(KESTREL_BOX, [near], [far], true);
  const pads = [LODGE_PAD, ...TRAM_PADS];
  buildCrags(view, {
    box: KESTREL_BOX, ground: kestrelGround, seed: 51203,
    clear(x, z) {
      let room = Math.min(walkRoom(kestrelRoadEdge(x, z) - 2, 20), walkRoom(kestrelTrailEdge(x, z) - 1, 11), BRIDGE_BOX.minZ - z);
      for (const pad of pads) room = Math.min(room, apron(pad, x, z) - 2);
      for (const t of TRAM_TOWERS) room = Math.min(room, Math.hypot(x - tramX(t.z), z - t.z) - 9);
      return room;
    },
    shade: (x, y, z) => mountainShelter(x, y, z, kestrelGround),
  }, mat);
}
