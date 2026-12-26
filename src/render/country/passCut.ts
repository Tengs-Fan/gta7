// Coyote Pass. The road cut runs through a single bed of rock, with outcrops on the steeper faces and fallen chips
// at the foot. Only the relief is geometry. The same strata run through it and the exposed hillside underneath.
import * as THREE from 'three';
import { smoothstep } from '../../core/math';
import { Rng } from '../../core/rng';
import { countryGround, PASS_Z, type Country } from '../../world/country';
import { passRocks } from '../../world/country/hills';
import { CUTOFF, MAST } from '../../world/country/passWatch';
import type { Rect } from '../../world/layout';
import { riseAt } from '../../world/terrain';
import type { WetGround } from '../wetGround';

const CUT_X = -1475;
const CUT_REACH = 125;
const MID_SLOPE = 23.5;

/** Centre of the linemen's path. It bends by the mast, then holds a straight line through the steep cut. */
export function serviceTrack(z: number): number {
  if (z < 53) return CUTOFF.x - 3 - 6 * (z - CUTOFF.z) / (53 - CUTOFF.z) + 0.18 * Math.sin((z - 53) * 0.79);
  if (z < 66) return -1475 - 4 * (z - 53) / 13;
  return -1479 - (z - 66) / 14;
}

export const SERVICE_BOX: Rect = { minX: MAST.x - 1, maxX: CUTOFF.x + 2.45, minZ: 34, maxZ: 73.5 };

/** Grass on either side, but none poking up through the skid, the cable or the path. */
export function serviceClearing(x: number, z: number): boolean {
  if (x > SERVICE_BOX.maxX || x < SERVICE_BOX.minX || z < SERVICE_BOX.minZ || z > SERVICE_BOX.maxZ) return false;
  if (z <= 42 && x >= CUTOFF.x - 3.8) return true;
  if (z >= 51.4 && z <= MAST.z + 0.7 && x <= -1474) return true;
  return z >= 37.5 && Math.abs(x - serviceTrack(z)) < (z < 54 ? 1.7 : 1.21);
}

/** Tall meadow cards intersect the rock as green flecks on slopes steeper than the grass line in land.ts. */
export function barePassRock(country: Country, x: number, z: number): boolean {
  return Math.abs(x - CUT_X) < CUT_REACH && Math.abs(Math.abs(z - PASS_Z) - MID_SLOPE) < 7
    && Math.abs(riseAt(country.rises, x, z + 0.5) - riseAt(country.rises, x, z - 0.5)) > 0.5;
}

/** The distant 16 m grid can miss an entire lip, leaving up to four metres of daylight under a ledge. Keep its long
 * E–W spans, but split the two faces into the same 2 m rows as the near ground. The skirts take the same rows. */
export function passBands(h: Rect): Rect[] {
  if (h.maxX < CUT_X - CUT_REACH || h.minX > CUT_X + CUT_REACH || h.minZ >= PASS_Z + 34 || h.maxZ <= PASS_Z - 34) return [h];
  const bands: Rect[] = [];
  let minZ = h.minZ;
  for (let z = PASS_Z - 34; z <= PASS_Z + 34; z += 2) {
    if (z <= minZ || z >= h.maxZ || Math.abs(z - PASS_Z) < 16) continue;
    bands.push({ ...h, minZ, maxZ: z });
    minZ = z;
  }
  bands.push({ ...h, minZ });
  return bands;
}

/** The face and the top of each ledge share the same tilted section. The scan's green channel is the county's rock.
 * Break up the bedding planes with erosion, stagger joints across them, then cut a few faults through several beds.
 * All distances in metres. Use explicit LOD because the land takes a branch into the cut on steep fragments only. */
export const PASS_STONE = /* glsl */ `
const vec2 passCentre = vec2( ${CUT_X.toFixed(1)}, ${PASS_Z.toFixed(1)} );
vec3 passGrain = vec3( 0.0 );
bool inPassCut( vec2 p ) {
  vec2 off = abs( p - passCentre );
  return off.x < ${CUT_REACH.toFixed(1)} && abs( off.y - ${MID_SLOPE.toFixed(1)} ) < 7.0;
}
vec3 passStone( vec3 p, float range ) {
  float x = p.x - passCentre.x;
  float d = abs( p.z - passCentre.y ) - ${MID_SLOPE.toFixed(1)};
  vec2 st = vec2( x + 0.23 * d, p.y + 0.47 * d );
  float wide = textureLod( uLandScan, st.yx / 21.0, log2( max( range / 35.0, 9.0 ) ) ).g;
  float footprint = max( range / 5.0, 1.25 );
  float mip = log2( footprint );
  float grain = textureLod( uLandScan, st / 4.7, mip ).g;
#ifdef STANDARD
  // Use the grain itself for relief on both surfaces. One texel either way at this mip, only up close.
  if ( range < 64.0 ) {
    vec2 texel = vec2( footprint / 1024.0, 0.0 );
    float dx = textureLod( uLandScan, st / 4.7 + texel.xy, mip ).g - grain;
    float dy = textureLod( uLandScan, st / 4.7 + texel.yx, mip ).g - grain;
    vec3 slope = vec3( dx, dy, sign( p.z - passCentre.y ) * ( 0.23 * dx + 0.47 * dy ) );
    passGrain = mat3( viewMatrix ) * clamp( slope * 1.58, -0.23, 0.23 ) * ( 1.0 - smoothstep( 14.0, 64.0, range ) );
  }
#endif
  // Chip across the grain. This second projection keeps a broken texture
  // on a sliver of talus that turns edge-on to the larger rock scan.
  vec2 flecks = st.yx + st * vec2( -0.5, 0.5 ) + d * vec2( 0.61, -0.32 );
  float chip = textureLod( uLandScan, flecks / 1.4, log2( max( range / 2.0, 1.0 ) ) ).g;
  float wear = ( wide - 0.5 ) * 0.69 + ( grain - 0.5 ) * 0.09 + ( chip - 0.5 ) * 0.018;
  // Faults displace the two sides of a bed by up to a metre. The smaller joints stop at the next layer.
  float rake = st.x - 0.58 * p.y + 0.51 * sin( st.y * 0.69 + x * 0.37 ) + wear * 2.25;
  float block = rake * 0.095 + 0.33 * sin( rake * 0.17 ) + 0.12 * sin( rake * 0.31 );
  float fault = abs( fract( block + 0.5 ) - 0.5 ) * 10.5;
  float slip = 0.58 * sin( floor( block + 0.5 ) * 7.97 );
  float level = p.y - 0.07 * x + 0.069 * d + 0.71 * sin( x * 0.085 ) + 0.154 * sin( x * 0.38 ) + wear + slip;
  level += 0.25 * sin( level * 1.35 ) + 0.34 * sin( level * 0.48 );
  float bed = fract( floor( level ) * 0.413 );
  float f = fract( level );
  float gap = min( f, 1.0 - f );
  float aa = min( range * 0.00094, 0.42 );
  float seam = 1.0 - smoothstep( -aa, 0.034 + wide * 0.065 + aa, gap );
  float join = st.x * 0.38 + 0.27 * p.y + 0.35 * sin( x * 0.46 ) + wear * 0.8 + bed * 0.81;
  float joints = abs( fract( join ) - 0.5 ) * 2.6;
  float split = 1.0 - smoothstep( -aa, 0.072 + aa, min( joints, fault ) );
  float occlusion = max( seam * ( 0.31 + 0.61 * bed ), split * smoothstep( 0.27, 0.56, 0.81 - wide + 0.38 * f ) );
  // The beds break hard at their upper edge. The weathered band below
  // is recessed, with ochre staining where the water follows a joint.
  float dust = 1.0 - smoothstep( 0.22, 1.93, p.y + wear );
  float fade = ( 1.0 - smoothstep( 0.045, 0.24, aa ) ) * ( 1.0 - 0.42 * dust );
  float lip = smoothstep( 0.66, 0.94, f ) * ( 1.0 - seam );
  float toe = 1.0 - smoothstep( 0.06, 0.31, f );
  float frost = lip * smoothstep( 0.24, 0.68, grain );
  float rust = smoothstep( 0.42, 0.62, wide ) * smoothstep( 0.21, 0.77, 0.42 + 0.34 * slip + wear + toe * 0.18 * fade );
#ifdef STANDARD
  passGrain += viewMatrix[1].xyz * ( toe - lip ) * fade * 0.32;
#endif
  vec3 stone = mix( vec3( 0.079, 0.087, 0.097 ), vec3( 0.297, 0.251, 0.199 ), 0.12 + bed * 0.77 + wear );
  stone *= mix( vec3( 1.0 ), vec3( 1.31, 0.915, 0.69 ), rust );
  // Powder collects on the talus and in the first seams above the grass.
  stone = mix( stone, vec3( 0.191, 0.147, 0.098 ), dust * ( 0.26 + wide * 0.39 ) );
  stone *= ( 0.31 + 1.38 * wide ) * ( 0.19 + 1.62 * grain ) * ( 0.31 + 1.38 * chip );
  stone *= 0.53 + 0.47 * smoothstep( 0.0, 0.43, fault );
  return stone * ( 1.0 + ( 0.52 * frost - 0.17 * toe - 0.81 * occlusion ) * fade );
}`;

export function passRockMaterial(wet: WetGround, scan: THREE.Texture): THREE.MeshStandardMaterial {
  const mat = wet.patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96 }), true, false);
  const prior = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    prior.call(mat, shader, renderer);
    shader.uniforms.uLandScan = { value: scan };
    // Even horizontal fragments drain. Keep the same darkening as the cut but no ponding or road reflections.
    shader.vertexShader = shader.vertexShader.replace('#include <fog_vertex>', 'vWetPos.w = 0.0;\n#include <fog_vertex>');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform sampler2D uLandScan;\n${PASS_STONE}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= passStone( vWetPos.xyz, length( vViewPosition ) );')
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        // Retain a broken angular face but roll the edges off the chips.
        vec3 facet = cross( dFdx( vViewPosition ), dFdy( vViewPosition ) );
        normal = normalize( mix( normal, facet / max( length( facet ), 1e-8 ), 0.83 ) - passGrain );`);
  };
  mat.customProgramCacheKey = () => 'gta7-pass-rock';
  return mat;
}

/** Interpolate the 2 m near mesh (ground.ts, GeoBuilder.heightGrid), including its diagonal. The difference from
 * the smooth analytic curve matters for small stones on the lower lip where the slope changes quickly. */
export function cutSurface(country: Country): (x: number, z: number) => number {
  const cache = new Map<number, number>();
  const at = (x: number, z: number) => {
    const key = x * 256 + z;
    let y = cache.get(key);
    if (y === undefined) cache.set(key, y = countryGround(country, x, z));
    return y;
  };
  return (x, z) => {
    const a = 2 * Math.floor(x / 2);
    const b = 2 * Math.floor(z / 2);
    const u = (x - a) / 2;
    const v = (z - b) / 2;
    return u + v < 1
      ? at(a, b) * (1 - u - v) + at(a + 2, b) * u + at(a, b + 2) * v
      : at(a + 2, b + 2) * (u + v - 1) + at(a, b + 2) * (1 - u) + at(a + 2, b) * (1 - v);
  };
}

/** All relief is a skin on top of the cut. The material boundary and every
 * uncovered edge disappear into the actual ground, including the service trail. */
export function passCutGeometry(country: Country, trail = false): THREE.BufferGeometry {
  const rng = new Rng(0xc0707e);
  const ground = cutSurface(country);
  const pos: number[] = [];
  const colors: number[] = [];
  const idx: number[] = [];

  function vertex(x: number, z: number, offset: number, shade: number, iron: number) {
    // Ease back both the rock and its rubble at the steps up to the light.
    if (trail && z < PASS_Z && x > MAST.x - 4 && x < CUTOFF.x) {
      const clearance = Math.min(smoothstep(1.52, 2.55, Math.abs(x - serviceTrack(z))), smoothstep(0.72, 1.6, Math.hypot(x - MAST.x, z - MAST.z)));
      offset = (offset + 0.32) * clearance - 0.32;
    }
    pos.push(x, ground(x, z) + offset, z);
    colors.push(shade * (1 + 0.16 * iron), shade * (1 - 0.09 * iron), shade * (1 - 0.28 * iron));
  }

  // Walk left to right in the pass. Each section leans the same way, even
  // through a joint, so the steep front and the top cannot fold over.
  function strip(start: number, rows: number, side: number, pointed = false) {
    const first = start + (pointed ? 1 : 0);
    const last = pos.length / 3 - (pointed ? 1 : 0);
    if (pointed) {
      for (let i = 0; i < rows - 1; i++) {
        const a = first + i, b = last - rows + i;
        if (side > 0) idx.push(start, a + 1, a, last, b, b + 1);
        else idx.push(start, a, a + 1, last, b + 1, b);
      }
    }
    for (let i = first + rows; i < last; i += rows) {
      for (let j = i; j < i + rows - 1; j++) {
        const a = j - rows;
        if (side > 0) idx.push(a, a + 1, j + 1, a, j + 1, j);
        else idx.push(a, j + 1, a + 1, a, j, j + 1);
      }
    }
  }

  // The bedding follows the long wave in passStone. Trace each ledge at
  // that dip by compensating for the bank falling away at either mouth.
  const seeds = passRocks(country);
  for (const a of seeds) {
    const side = Math.sign(a.z - PASS_Z);
    const grade = ground(a.x, a.z + side * 0.5) - ground(a.x, a.z - side * 0.5);
    const steep = smoothstep(0.16, 0.95, grade);
    const gx = (ground(a.x + 2, a.z) - ground(a.x - 2, a.z)) * 0.25;
    const dip = 0.07 - 0.71 * 0.085 * Math.cos((a.x - CUT_X) * 0.085) + rng.range(-0.061, 0.063);
    const tilt = Math.max(-0.24, Math.min(0.24, (dip - gx) / Math.max(0.52, grade)));
    const shear = rng.range(-0.58, 0.51);
    let width = Math.min(7.8, a.size * rng.range(1.31, 2.27) * (0.56 + 1.05 * steep));
    const notch = width > 2.3 && rng.chance(0.59);
    // Long shelves would bridge the service trail even with their ends sunk.
    if (trail && side < 0) width = Math.min(width, Math.max(1.25, Math.abs(a.x - serviceTrack(a.z)) - 1.44));
    const lift = Math.min(1.045, a.size * rng.range(0.39, 0.63) * (0.29 + 0.74 * steep));
    const split = rng.range(-0.31, 0.32);
    const tint = 0.89 + 0.21 * a.tint;
    const iron = rng.range(-0.43, 0.51);
    const first = pos.length / 3;
    const edge = (u: number) => {
      const d = rng.range(-0.41, 0.55);
      vertex(a.x + u * width + shear * d, a.z + side * (tilt * u * width + d), -0.42, 0.63, iron);
    };
    const section = (u: number, tip: boolean, joint = false) => {
      const along = u * width;
      const tx = a.x + along;
      const tz = a.z + side * tilt * along;
      const inset = rng.range(-0.27, 0.22) + (joint ? 0.24 : 0);
      const h = lift * rng.range(0.77, 1.09) * (joint ? 0.27 : tip ? rng.range(0.62, 1.01) : 1);
      const toe = 0.02 + h * rng.range(0.11, 0.25);
      const bevel = 0.042 + h * rng.range(0.048, 0.128);
      const shelf = h * rng.range(0.57, 0.97) / Math.max(0.68, grade);
      const c = tint * (joint ? 0.43 : rng.range(0.97, 1.08));
      const row = (d: number, rise: number, light: number) => vertex(tx + shear * d, tz + side * d, rise, light * c, iron);

      // Eroded foot, recess under the lip, steep face and broken bevel.
      const base = inset - toe - bevel;
      row(base - 0.73, -0.38, 1);
      row(base - 0.36, 0.043, 0.88);
      row(base, 0.059, 0.36);
      row(inset - bevel, h * 0.84, 1.04);
      row(inset, h, 1.27);
      // Keep the shelf shallow as it returns into the bank.
      const lip = ground(tx + shear * inset, tz + side * inset) + h;
      const back = ground(tx + shear * (inset + shelf), tz + side * (inset + shelf));
      row(inset + shelf, Math.max(0.018, Math.min(h, lip + shelf * 0.15 - back)), 1.07);
      row(inset + shelf + 0.46, -0.49, 0.66);
    };
    edge(-1);
    section(-rng.range(0.58, 0.92), true);
    if (notch) {
      section(split - 0.085, false);
      section(split, false, true);
      section(split + 0.104, false);
    } else section(split, false);
    section(rng.range(0.59, 0.93), true);
    edge(1);
    strip(first, 7, side, true);
  }

  // Broken shale. Give the larger pieces a flat top and the small ones a
  // single ridge. Bury their bases, then turn them in plan as they tumble.
  function shard(x: number, z: number, r: number, iron: number) {
    const yaw = rng.range(0, Math.PI * 2);
    const dx = r * Math.cos(yaw), dz = r * Math.sin(yaw);
    const depth = rng.range(0.39, 0.86);
    const h = r * rng.range(0.26, 0.56) + Math.min(0.07, 0.2 * r);
    const tint = rng.range(0.81, 1.14);
    const start = pos.length / 3;
    const point = (u: number, v: number, y: number, c: number) =>
      vertex(x + u * dx - v * dz * depth, z + u * dz + v * dx * depth, y, c * tint, iron);
    const base = -0.09 - 0.26 * r;
    if (r < 0.48) {
      point(-1, -0.59, base, 0.45);
      point(0.55, -1, base, 0.4);
      point(1, 0.38, base, 0.61);
      point(-0.56, 1, base, 0.39);
      point(-0.56, -0.23, h * 0.88, 1.29);
      point(0.58, 0.08, h, 1.14);
      idx.push(start, start + 4, start + 1, start + 4, start + 5, start + 1, start + 1, start + 5, start + 2,
        start + 2, start + 5, start + 3, start + 3, start + 5, start + 4, start + 3, start + 4, start);
      return;
    }
    point(-1, -0.24, base, 0.4);
    point(-0.52, -1, base, 0.56);
    point(0.58, -0.93, base, 0.42);
    point(1, 0.17, base, 0.55);
    point(0.51, 0.94, base, 0.51);
    point(-0.67, 0.89, base, 0.31);
    point(-0.63, 0.06, h * rng.range(0.47, 0.9), 0.92);
    point(0.33, -0.56, h, 1.27);
    point(0.55, 0.47, h * rng.range(0.56, 1), 1.04);
    for (let i = 0; i < 3; i++) {
      const a = start + 6 + i, b = start + 6 + (i + 1) % 3;
      const j = start + 2 * i;
      idx.push(a, j + 1, j, a, b, j + 1, b, start + (2 * i + 2) % 6, j + 1);
    }
    idx.push(start + 6, start + 8, start + 7);
  }

  for (const a of seeds) {
    if (Math.abs(a.z - PASS_Z) > 22.5 || !rng.chance(0.65)) continue;
    const side = Math.sign(a.z - PASS_Z);
    const fan = rng.range(1.14, 3.08);
    const iron = rng.range(-0.05, 0.32);
    const drift = rng.range(-1.41, 1.41);
    const first = pos.length / 3;
    // The aprons of weathered shale fade under the grass at their toes.
    for (let i = -2; i <= 2; i++) {
      const u = i / 2;
      for (let j = 0; j <= 4; j++) {
        const t = j / 4;
        const x = a.x + drift * t + u * fan * (0.62 + 0.53 * t);
        const d = 20.98 - t * 4.94 + (t - 0.5) * u * u * 0.9 + rng.range(-0.15, 0.15);
        const h = i === -2 || i === 2 || j === 0 || j === 4 ? -0.32 : (1 - u * u) * rng.range(0.036, 0.147);
        vertex(x, PASS_Z + side * d, h, rng.range(0.84, 1.1), iron);
      }
    }
    strip(first, 5, -side);
    const count = rng.int(12, 17);
    for (let i = 0; i < count; i++) {
      const t = (i + rng.next()) / count;
      const x = a.x + drift * t + fan * rng.range(-1, 1) * (0.43 + t * 0.83);
      const z = PASS_Z + side * (19.72 - 3.37 * t + rng.range(-0.33, 0.33));
      const r = i < 2 ? rng.range(0.6, 1.11) : rng.range(0.16, 0.74) * (1 - 0.58 * t);
      shard(x, z, r, iron * rng.range(-0.71, 1.12));
      if (r > 0.22) shard(x + r * rng.range(-0.8, 0.81), z - side * r * 0.87, r * rng.range(0.36, 0.68), iron);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}
