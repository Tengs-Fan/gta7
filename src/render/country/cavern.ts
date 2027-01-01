// Cathedral Reach. The survey runs unbroken under the water and up both shores.
// A second skin, folded back on itself at the two portals, carries the forest above.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lerp, smoothstep } from '../../core/math';
import { Rng } from '../../core/rng';
import { SEABED_Y, WATER_Y } from '../../world/constants';
import {
  CAVERN_BOX, CAVERN_TUNNEL, CAVERN_STEP as STEP, cavernBank, cavernCrest, cavernEdge, cavernLip, cavernGround, cavernSoffit,
} from '../../world/country/cavern';
import { PASS_ROCK_VARIANTS, type PassRock } from '../../world/country/hills';
import { highlineEdge } from '../../world/country/highline';
import type { CityLayout } from '../../world/layout';
import { GeoBuilder } from '../geo';
import type { Overhangs } from '../overhangs';
import { buildCrags } from './crags';
import { crownSurface, distantMountain, mountainMaterial, mountainShelter, paintHighline } from './alpine';
import { boulders, rockMaterial } from './hills';
import type { CountryView } from './index';
import { Slope } from './slope';

const passage = CAVERN_TUNNEL;
// Pad the last drowned row to a full 8 m square for the shared distant lattice.
const cell = { ...CAVERN_BOX, maxZ: CAVERN_BOX.maxZ + STEP };

function cut(height: typeof cavernBank, outside = false): THREE.BufferGeometry {
  const { minX, minZ, maxX, maxZ } = passage;
  const geo = new GeoBuilder();
  geo.heightGridWhere(minX, minZ, maxX, maxZ, STEP, height, outside ? (x, z) => -cavernEdge(x, z) : cavernEdge, 1);
  return geo.build();
}

// The upper and lower cuts have the same vertex numbering. Walk their exact
// boundary points in order, including where the lip crosses a triangle diagonal.
// The middle courses weather inward and out, leaving both joins untouched.
function mouths(crest: THREE.BufferGeometry, soffit: THREE.BufferGeometry): THREE.BufferGeometry {
  const upper = crest.getAttribute('position'), lower = soffit.getAttribute('position');
  const points: number[] = [], faces: number[] = [];
  for (const south of [false, true]) {
    const rim: number[] = [];
    for (let k = 0; k < upper.count; k++) {
      if (Math.abs(upper.getZ(k) - cavernLip(upper.getX(k), south)) < 0.0005) rim.push(k);
    }
    rim.sort((a, b) => upper.getX(a) - upper.getX(b));
    const rows = 12;
    let prev: number[] = [];
    for (const i of rim) {
      const x = upper.getX(i), z = upper.getZ(i);
      const bottom = lower.getY(i), top = upper.getY(i);
      const row: number[] = [];
      for (let j = 0; j <= rows; j++) {
        if (j > 0 && top === bottom) {
          row.push(row[0]!);
          continue;
        }
        const t = j / rows;
        const fold = t * (1 - t) * 4;
        const y = lerp(bottom, top, t + 0.051 * fold * Math.sin(x * 0.18 + j * 0.89));
        const flake = Math.sin(y * 0.6 + x * 0.09) * 0.45 + Math.cos(z * 0.67 - y * 0.33) * 0.36;
        row.push(points.length / 3);
        points.push(x, y, z + flake * fold * smoothstep(0, 12, top - bottom));
      }
      if (prev.length) {
        const left = south ? prev : row, right = south ? row : prev;
        for (let j = 0; j < rows; j++) {
          const a = left[j]!, b = right[j]!, c = right[j + 1]!, d = left[j + 1]!;
          if (b !== c) faces.push(a, b, c);
          if (a !== d) faces.push(a, c, d);
        }
      }
      prev = row;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  return geo;
}

/** Small groups of flowstone on the seams where the ceiling drips. */
function pendants(): THREE.BufferGeometry {
  const geo = new GeoBuilder();
  const rng = new Rng(1907);
  const uv = [0, 0, 1, 0, 0, 1];
  for (let i = 0; i < 22; i++) {
    const x = rng.range(-3224, -3160);
    const lip = cavernLip(x, i % 2 === 0);
    const z = i < 13 ? lip + (i % 2 === 0 ? -1 : 1) * rng.range(2, 12) : rng.range(-249, -119);
    const size = rng.range(0.55, 1.25);
    for (let k = 0; k < 8; k++) {
      const a = x + k * 0.6 - 2.1 + rng.range(-0.21, 0.21);
      const b = z - 0.21 * k + rng.range(-0.53, 0.53);
      if (cavernEdge(a, b) > -1.4) continue;
      const length = size * rng.range(0.67, 3.5);
      const foot = cavernSoffit(a, b) - length;
      const r = rng.range(0.14, 0.31) * length;
      const end = (n: number): [number, number, number] => {
        const angle = 2 * Math.PI * (n % 5) / 5;
        const u = a + r * Math.cos(angle), v = b + r * Math.sin(angle);
        return [u, cavernSoffit(u, v) + 0.75, v];
      };
      for (let n = 0; n < 5; n++) geo.tri(a - 0.16 * r, foot, b, ...end(n), ...end(n + 1), uv);
    }
  }
  return geo.build();
}

type Surface = 'bank' | 'crest' | 'soffit' | 'mouth' | 'pendant';
function texture(geo: THREE.BufferGeometry, kind: Surface, tile: number): void {
  const p = geo.getAttribute('position');
  const normal = geo.getAttribute('normal');
  const n = new THREE.Vector3();
  const uv = new Float32Array(2 * p.count);
  const course = new Float32Array(4 * p.count);
  const land = new Float32Array(2 * p.count);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (kind === 'soffit') {
      normal.setXYZ(i, -normal.getX(i), -normal.getY(i), -normal.getZ(i));
    } else if (kind === 'bank' && x === cell.maxX) {
      // Central differences straddle the joint with the next Crown Range cell.
      n.set(crownSurface(x - STEP, z) - crownSurface(x + STEP, z), 2 * STEP,
        crownSurface(x, z - STEP) - crownSurface(x, z + STEP)).normalize();
      normal.setXYZ(i, n.x, n.y, n.z);
    }
    const edge = cavernEdge(x, z);
    const inside = smoothstep(0, 65, -edge);
    let polish = 0, shade = 1;
    if (kind === 'soffit' || kind === 'pendant') {
      shade = (0.5 - 0.26 * inside) * (0.68 - 0.32 * normal.getY(i));
      polish = kind === 'pendant' ? 2 : 1;
    } else if (kind === 'mouth') {
      shade = 0.68 + 0.26 * smoothstep(10, 40, y);
      polish = 0.67 - 0.59 * smoothstep(0, 25, y - cavernSoffit(x, z));
    } else {
      if (kind === 'bank') polish = (1 - smoothstep(0, 31, edge)) * (1 - smoothstep(39, 60, Math.abs(x + 3192)))
        * (1 - smoothstep(16, 28, y));
      shade = y <= SEABED_Y ? 1 : mountainShelter(x, y, z, crownSurface);
    }
    uv[i * 2] = x / tile;
    uv[i * 2 + 1] = z / tile;
    // No highway here. Its two along/across channels carry the light lost
    // into the tunnel and how much of this face was worn by ice and water.
    course[i * 4] = 28 + inside;
    course[i * 4 + 1] = polish;
    // Retain the exact two-metre grid along the join and where the banks
    // meet the vaulted ceiling, even on the distant mesh.
    const rim = Math.max(passage.minX - x, x - passage.maxX, passage.minZ - z, z - passage.maxZ);
    course[i * 4 + 2] = Math.abs(rim) < 6 ? 8 : 12;
    course[i * 4 + 3] = 8;
    land[i * 2] = 10;
    if (kind === 'crest' || (kind === 'bank' && (x <= passage.minX || x >= passage.maxX))) {
      paintHighline(x, z, course, land, i);
    }
    land[i * 2 + 1] = shade;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('aCourse', new THREE.BufferAttribute(course, 4));
  geo.setAttribute('aShoulder', new THREE.BufferAttribute(land, 2));
}

// Four sheets meet along the cut. Clip the channel floor on the same
// diagonals as the ceiling, dropping both faces wherever they touch.
function hollow(under: THREE.BufferGeometry, bed: THREE.BufferGeometry): void {
  const ceiling = under.getAttribute('position'), floor = bed.getAttribute('position');
  const open = (i: number) => ceiling.getY(i) > floor.getY(i);
  const idx = under.index!.array;
  const top: number[] = [], bottom: number[] = [];
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i]!, b = idx[i + 1]!, c = idx[i + 2]!;
    if (open(a) || open(b) || open(c)) {
      top.push(a, c, b);
      if (Math.max(floor.getY(a), floor.getY(b), floor.getY(c)) > SEABED_Y) bottom.push(a, b, c);
    }
  }
  under.setIndex(top);
  bed.setIndex(bottom);
}

// Leave the same opening in the outer shore on both levels of detail.
function shoreline(geo: THREE.BufferGeometry): number[] {
  const p = geo.getAttribute('position');
  const ids = geo.index!.array;
  const kept: number[] = [];
  for (let i = 0; i < ids.length; i += 3) {
    const a = ids[i]!, b = ids[i + 1]!, c = ids[i + 2]!;
    if (Math.max(p.getY(a), p.getY(b), p.getY(c)) <= SEABED_Y) continue;
    const x = (p.getX(a) + p.getX(b) + p.getX(c)) / 3;
    const z = (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3;
    if (x < passage.minX || x > passage.maxX || z < passage.minZ || z > passage.maxZ) kept.push(a, b, c);
  }
  return kept;
}

export function cavernMeshes(layout: CityLayout, tile: number) {
  const land = new GeoBuilder();
  land.heightGrid(cell.minX, cell.minZ, cell.maxX, cell.maxZ, STEP, cavernBank, { kind: 'unit' });
  const bank = land.build();
  const top = cut(cavernCrest), under = cut(cavernSoffit);
  const bed = cut(cavernBank), shore = cut(cavernBank, true);
  const walls = mouths(top, under);
  const drip = pendants();
  texture(bank, 'bank', tile);
  texture(bed, 'bank', tile);
  texture(shore, 'bank', tile);
  texture(top, 'crest', tile);
  texture(under, 'soffit', tile);
  texture(walls, 'mouth', tile);
  texture(drip, 'pendant', tile);
  bank.setIndex(shoreline(bank));
  hollow(under, bed);
  const coast = distantMountain(bank, layout, cell);
  const near = mergeGeometries([bank, top, shore, bed, under, walls, drip])!;
  // Reuse the vertex buffers and the exact two portals. Only the far
  // shoreline is simplified, and the fine hanging formations fall away.
  const far = new THREE.BufferGeometry();
  for (const [key, attr] of Object.entries(near.attributes)) far.setAttribute(key, attr);
  const idx = near.index!.array;
  const farIndex = shoreline(coast);
  for (let i = bank.index!.count; i < idx.length - drip.index!.count; i++) farIndex.push(idx[i]!);
  far.setIndex(farIndex);
  near.computeBoundingBox();
  far.boundingBox = near.boundingBox;
  return { near, far };
}

// Short strips follow the irregular cut and the low haunches, giving the
// chase camera and rain the same cover all the way across the channel.
export function cavernCover(overhangs: Overhangs): void {
  for (let x = passage.minX; x < passage.maxX; x += 4) {
    const start = cavernLip(x + 2, false), finish = cavernLip(x + 2, true);
    for (let a = start; a < finish;) {
      const b = Math.min(finish, Math.floor((a + 18) / STEP) * STEP);
      let height = Infinity;
      for (let i = x; i <= x + 4; i += STEP) for (let j = Math.floor(a / STEP) * STEP; j <= b + STEP; j += STEP) {
        height = Math.min(height, cavernSoffit(i, j));
      }
      overhangs.add(x, a, x + 4, b, height);
      a = b;
    }
  }
}

// A band of cold slate, threaded with pale calcite and polished by the tide.
// The folded veins run across both vertical walls and the vault. Two moving
// wave fields focus the light from the water, fading back into the mountain
// material at each mouth. Reuse its noise, night level and ripple clock.
const GROTTO = /* glsl */ `
float worn = min(1.0, vCourse.y);
float lostSky = worn * smoothstep(0.0,0.44, vCourse.x - 28.);
vec3 bounce = vec3(0.);
if (worn > 0.0) {
  vec3 p = vWetPos.xyz + vec3(3192.,0.,182.);
  vec2 flow = p.xz + p.y * vec2(0.69,0.4);
  float roll = texture2D(uPuddleTex, flow * 0.035).r;
  float shiver = texture2D(uPuddleTex, flow * 0.21).r;
  float bed = p.y + 0.28 * p.x + 0.245 * p.z + 0.76 * roll + 0.095 * shiver;
  float bedding = texture2D(uPuddleTex, vec2(0.021*(p.z-p.x),0.128*bed)).r;
  float vein = smoothstep(0.69, 0.83, bedding + 0.094*roll);
  float lime = max(vein * (0.26 + 0.5 * roll), vCourse.y - 1.);
  float joint = smoothstep(0.23,0.44,bedding);
  vec3 slate = mix(vec3(0.058,0.079,0.089), vec3(0.185,0.205,0.222), roll);
  vec3 stone = mix(slate, vec3(0.41,0.49,0.50), lime);
  float grain = clamp(0.26 + 5.0 * diffuseColor.g / max(0.1,vShoulder.y), 0.32,1.9);
  stone *= grain * (0.56+0.44*joint);
  float inside = clamp(vCourse.x - 28., 0., 1.);
  diffuseColor.rgb = mix(diffuseColor.rgb, stone * vShoulder.y, worn * 0.47);
  alpRelief += worn * (0.027 * joint + 0.012 * lime);

  // Each field goes round a whole number of times in the wet clock's hour.
  vec2 uv = flow * vec2(0.094,0.129) + roll * 0.14;
  float t = uWetTime / 3600.;
  float a = texture2D(uPuddleTex, uv + t*vec2(48.,33.)).r;
  float b = texture2D(uPuddleTex, uv.yx*1.26 + t*vec2(31.,-78.)).r;
  float net = 1.0 - smoothstep(0.0, 0.072, abs(a + b - 0.94));
  float light = mix(1.0, 0.195, uWetNight) * (1.0 - 0.46 * inside);
  float depth = 1.0 - smoothstep(0., 32., p.y);
  float reflected = 0.17 + depth * (0.25 + net*0.58);
  bounce = worn * stone * light * vec3(0.28,0.48,0.51) * reflected;
}
`;

/** Broken stone along the foot of the promenade across the reach, in the water off its wall. */
function promenadeStones(view: CountryView): void {
  const rng = new Rng(6173), rocks: PassRock[] = [];
  const ground = (x: number, z: number) => view.world.baseGround(x, z);
  for (let x = -3330; x < -3090; x += rng.range(0.7, 1.5)) {
    for (let z = -62; z < 60; z += 0.5) {
      if (ground(x, z) < -0.3 || ground(x, z) > 0.6 || ground(x, z - 1.5) > -2.5) continue;
      for (const out of [rng.range(0.1, 0.9), rng.range(1.4, 3.2)]) {
        const size = out < 1 ? rng.range(0.7, 1.3) : rng.range(0.5, 1.1);
        rocks.push({ x, z: z - out - 0.3 * size, y: WATER_Y + (out < 1 ? 0.1 : -0.35) + rng.range(-0.12, 0.12), size, yaw: rng.range(0, 6.28), variant: rng.int(0, PASS_ROCK_VARIANTS - 1), tint: rng.range(0.5, 1) });
      }
      break;
    }
  }
  if (rocks.length) view.add(boulders(rocks, 1), rockMaterial(view), { name: 'reach-riprap' });
}

export function buildCavern(view: CountryView): void {
  promenadeStones(view);
  cavernCover(view.city.overhangs);
  const mat = mountainMaterial(view, true);
  const before = mat.onBeforeCompile.bind(mat);
  const key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    // Software lights at the vertices and removes the normal-map chunk.
    const rock = view.software ? '#include <emissivemap_fragment>' : '#include <normal_fragment_maps>';
    shader.fragmentShader = shader.fragmentShader
      .replace(rock, GROTTO + '\n' + rock)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += bounce;')
      .replace('#include <lights_fragment_begin>', `
material.roughness = mix(material.roughness, 0.59, worn);
#include <lights_fragment_begin>`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
// Low has no shadow map. Block direct sun inside even where it can't see the roof.
reflectedLight.directDiffuse *= 1.0 - lostSky;
reflectedLight.directSpecular *= 1.0 - lostSky;`)
      .replace('#include <opaque_fragment>', `
outgoingLight = mix(outgoingLight, outgoingLight * 0.58 + 0.9 * bounce + 0.09 * diffuseColor.rgb, lostSky);
#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => key + '|cathedral-reach';
  const geo = cavernMeshes(view.world.layout, view.city.ground.tile('road'));
  const near = new Slope(geo.near, mat), far = new Slope(geo.far, mat);
  near.name = far.name = 'cathedral-reach';
  near.castShadow = true;
  view.addCell(CAVERN_BOX, [near], [far], true);
  buildCrags(view, {
    box: CAVERN_BOX, ground: cavernGround, seed: 73009,
    clear(x, z) {
      // The two mouths keep their own lips.
      const mouth = x > passage.minX - 8 && x < passage.maxX + 8 ? Math.abs(cavernEdge(x, z)) - 9 : 99;
      const road = highlineEdge(x, z);
      return Math.min(mouth, road > 14 ? 99 : road);
    },
    shade: (x, y, z) => mountainShelter(x, y, z, crownSurface),
  }, mat);
}
