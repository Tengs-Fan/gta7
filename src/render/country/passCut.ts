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
  vec2 st = vec2( x + 0.23 * d, p.y + 0.34 * d );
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
    vec3 slope = vec3( dx, dy, sign( p.z - passCentre.y ) * ( 0.23 * dx + 0.34 * dy ) );
    passGrain = mat3( viewMatrix ) * clamp( slope * 1.18, -0.19, 0.19 ) * ( 1.0 - smoothstep( 14.0, 64.0, range ) );
  }
#endif
  float chip = textureLod( uLandScan, ( st.yx + st * vec2( -0.5, 0.5 ) ) / 1.4, log2( max( range / 2.0, 1.0 ) ) ).g;
  float wear = ( wide - 0.5 ) * 0.69 + ( grain - 0.5 ) * 0.09 + ( chip - 0.5 ) * 0.018;
  // Faults displace the two sides of a bed by up to a metre. The smaller joints stop at the next layer.
  float rake = st.x - 0.58 * p.y + 0.51 * sin( st.y * 0.69 + x * 0.37 ) + wear * 2.25;
  float block = rake * 0.095 + 0.33 * sin( rake * 0.17 ) + 0.12 * sin( rake * 0.31 );
  float fault = abs( fract( block + 0.5 ) - 0.5 ) * 10.5;
  float slip = 0.58 * sin( floor( block + 0.5 ) * 7.97 );
  float level = p.y - 0.092 * x + 0.08 * d + 0.81 * sin( x * 0.085 ) + 0.22 * sin( x * 0.38 ) + wear + slip;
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
  float frost = smoothstep( 0.76, 0.94, f ) * smoothstep( 0.24, 0.72, grain );
  vec3 stone = mix( vec3( 0.11, 0.101, 0.095 ), vec3( 0.245, 0.202, 0.160 ), 0.21 + bed * 0.56 + wear );
  float rust = smoothstep( 0.48, 0.63, wide ) * smoothstep( 0.22, 0.78, 0.45 + 0.35 * slip + wear );
  stone *= mix( vec3( 1.0 ), vec3( 1.24, 0.96, 0.72 ), rust );
  stone *= ( 0.24 + 1.52 * wide ) * ( 0.28 + 1.44 * grain ) * ( 0.59 + 0.82 * chip );
  stone *= 1.0 - 0.5 * ( 1.0 - smoothstep( 0.0, 0.43, fault ) );
  return stone * ( 1.0 + ( 0.28 * frost - 0.86 * occlusion ) * ( 1.0 - smoothstep( 0.05, 0.24, aa ) ) );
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
        normal = normalize( mix( normal, facet / max( length( facet ), 1e-8 ), 0.61 ) - passGrain );`);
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

/** Build open, upward-facing strips with their entire perimeter sunk into the hillside. Sections across each slab
 * climb from a dark contact line to a broken lip, then run back into the slope. Shearing the whole section keeps
 * the steep joint faces from folding over. The same construction on a smaller scale gives the fans of scree. */
export function passCutGeometry(country: Country, trail = false): THREE.BufferGeometry {
  const rng = new Rng(0xc0707e);
  const ground = cutSurface(country);
  const pos: number[] = [];
  const colors: number[] = [];
  const idx: number[] = [];
  const debris: { x: number; z: number; size: number }[] = [];

  function slab(x: number, z: number, width: number, depth: number, lift: number, tilt: number, tint: number, chip: boolean) {
    const side = Math.sign(z - PASS_Z);
    const shear = rng.range(-0.55, 0.55);
    const n = chip ? 3 : rng.int(4, 7);
    const foot = pos.length / 3;
    for (let i = 0; i <= n; i++) {
      const edge = i === 0 || i === n;
      const along = width * (2 * (i + (edge ? 0 : rng.range(-0.23, 0.23))) / n - 1);
      const cut = rng.range(-0.21, 0.21);
      const spread = edge ? 0.57 : rng.range(0.81, 1.17);
      const rise = lift * rng.range(0.62, 1.12);
      const row = (across: number, h: number, shade: number) => {
        const v = (across * spread + cut) * depth;
        const px = x + along + shear * v;
        const pz = z + side * (v + tilt * along);
        const buried = edge || Math.abs(across) === 1;
        let offset = buried ? -Math.min(0.42, 0.08 + depth * 0.43) : h;
        // Ease the ledges back at the service steps on the north face. The player's feet follow the
        // original ground. Just sinking the centre vertices leaves tall chips crossing the path.
        if (trail && side < 0 && px > MAST.x - 4 && px < CUTOFF.x) {
          const clearance = Math.min(smoothstep(1.52, 2.55, Math.abs(px - serviceTrack(pz))), smoothstep(0.72, 1.6, Math.hypot(px - MAST.x, pz - MAST.z)));
          offset = (offset + 0.32) * clearance - 0.32;
        }
        pos.push(px, ground(px, pz) + offset, pz);
        const c = tint * (edge ? 0.47 : shade);
        colors.push(c, c, c);
        const j = pos.length / 3 - 1;
        if (i && j > foot + 5 * i) {
          if (side > 0) idx.push(j - 6, j - 5, j, j - 6, j, j - 1);
          else idx.push(j - 6, j, j - 5, j - 6, j - 1, j);
        }
      };
      row(-1, 0, 0.24);
      row(-0.79, 0.025 * rise, 0.31);
      row(rng.range(-0.65, -0.32), rise, 0.95);
      row(rng.range(0.17, 0.54), rise * rng.range(0.42, 0.9), 1.09);
      row(1, 0, 0.4);
    }
  }

  for (const a of passRocks(country)) {
    const side = Math.sign(a.z - PASS_Z);
    const grade = ground(a.x, a.z + side * 0.5) - ground(a.x, a.z - side * 0.5);
    const steep = smoothstep(0.15, 1.06, grade);
    const width = Math.min(5.1, a.size * rng.range(0.92, 1.76) * (0.64 + 0.64 * steep));
    const depth = Math.min(1.65, a.size * rng.range(0.33, 0.57));
    const lift = Math.min(1.02, depth * (0.23 + 0.64 * steep));
    slab(a.x, a.z, width, depth, lift, 0.064 + 0.11 * Math.cos(a.yaw), 0.83 + 0.29 * a.tint, false);
    if (Math.abs(a.z - PASS_Z) > 22.4 || !rng.chance(0.57)) continue;
    const count = rng.int(4, 9);
    for (let k = 0; k < count; k++) {
      const size = rng.range(0.1, 0.61) * (1 - 0.53 * k / count);
      const d = rng.range(17.6, 20.1) - 1.85 * k / count;
      const x = a.x + rng.range(-1, 1) * (1 + k * 0.38);
      const z = PASS_Z + side * d;
      slab(x, z, size, size * rng.range(0.43, 0.98), size * rng.range(0.2, 0.67), rng.range(-0.66, 0.66), rng.range(0.65, 1.13), true);
      if (size > 0.22) debris.push({ x, z, size });
    }
  }
  // Small splinters collect against the larger fragments where they came to rest.
  for (const a of debris) {
    for (const side of [-1, 1]) {
      const x = a.x + a.size * side * rng.range(0.58, 1.24);
      const z = a.z - a.size * Math.sign(a.z - PASS_Z) * rng.range(0.16, 0.94);
      const size = a.size * rng.range(0.28, 0.53);
      slab(x, z, size, size * 0.74, size * rng.range(0.32, 0.66), rng.range(-0.77, 0.77), rng.range(0.69, 1.1), true);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}
