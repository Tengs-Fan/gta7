// Azura Point's bluffs as they look (world/bluffs.ts says how they lie): the face of sand and clay with its beds and the
// runnels the rain cuts in it, the loose sand at its foot, the strip of beach and the boulders on it. One mesh on the
// lattice the sim's ground has there, so what is seen is what one stands on; the ground's lawn frays out over its top.

import * as THREE from 'three';
import { bluffsOf, type Bluffs } from '../../world/bluffs';
import { CURB_H, SEABED_Y, WATER_Y } from '../../world/constants';
import type { Shore } from '../../world/shore';
import { BLUFF_STEP, riseAt } from '../../world/terrain';
import { boulder } from './coast';
import { Flats } from './flats';
import type { CityView } from './index';
import { withRockScan } from './rockScan';
import type { P } from './shapes';
import { dropAt, type ShorePoint } from './shoreLand';

/** Whether a stretch of shore lies under the bluffs' face: with a beach below it, or in deep water. */
export function underBluff(bluffs: Bluffs, s: Shore): 'beach' | 'deep' | null {
  const [x, z] = [(s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2];
  const at = bluffs.placeOf(x, z);
  if (at.off > 0.1 || at.s < bluffs.from || at.s > bluffs.to) return null;
  return at.brink < 0.5 ? 'deep' : 'beach';
}

/** The rows (m) of the wall over deep water, and how far (m) it stands out here and there between them. */
const ROW = 1.4;
const RAG = 0.45;

/** The mesh's own numbers: metres along the shore, how far up the face (0 its foot, 1 its brink), and how far (m) in from the water. */
const ATTRIBUTE = [['aBluff', 3]] as const;

/** Beds, runnels and wet sand, all from the place itself: no texture, and no light but the sun's. */
const NOISE = /* glsl */ `
float blHash( vec2 p ) { p = fract( p * vec2( 0.1031, 0.1173 ) ); p += dot( p, p.yx + 33.33 ); return fract( ( p.x + p.y ) * p.x ); }
float blNoise( vec2 p ) {
  vec2 i = floor( p ), f = p - i;
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( blHash( i ), blHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( blHash( i + vec2( 0.0, 1.0 ) ), blHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
// The same along a line.
float blLine( float x ) {
  float i = floor( x ), f = x - i;
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( blHash( vec2( i, 3.0 ) ), blHash( vec2( i + 1.0, 3.0 ) ), f );
}
// How deep the runnels are cut there: narrow and many at the top, running together on the way down.
float blCut( float s, float up ) {
  float w = s + 0.5 * blNoise( vec2( s * 0.7, up * 2.5 ) );
  float wide = 1.0 - abs( 2.0 * blNoise( vec2( w * 0.62, up * 0.7 ) ) - 1.0 );
  float fine = 1.0 - abs( 2.0 * blNoise( vec2( w * 2.3 + 7.0, up * 1.6 ) ) - 1.0 );
  return wide * wide * 0.65 + fine * fine * 0.35;
}`;

const PAINT = /* glsl */ `
float blFace = smoothstep( -0.04, 0.12, vBluff.y );
float blUp = clamp( vBluff.y, 0.0, 1.0 );
float blFar = length( vViewPosition );
// Where the shore turns in on itself the metres along it run together or jump: no runnels there.
float blEven = blFace * ( 1.0 - smoothstep( 1.6, 3.0, ( length( vec2( dFdx( vBluff.x ), dFdy( vBluff.x ) ) ) + 1e-5 ) / ( length( dFdx( vBluffAt.xz ) ) + length( dFdy( vBluffAt.xz ) ) + 1e-5 ) ) );
float blHere = 0.0;
{
  // Grains and crumbs, for whoever stands before it.
  float close = 1.0 - smoothstep( 7.0, 20.0, blFar );
  float crumbs = 0.5;
  if ( close > 0.0 ) {
    vec2 q = blFace > 0.5 ? vec2( vBluff.x, vBluffAt.y * 1.6 ) : vBluffAt.xz;
    crumbs = mix( 0.5, 0.55 * blNoise( q * 13.0 ) + 0.45 * blNoise( q * 47.0 ), close );
  }
  vec3 col = vec3( 0.0 );
  if ( blFace > 0.0 ) {
    float y = vBluffAt.y + 0.55 * blLine( vBluff.x * 0.045 ) + 0.12 * blEven * blNoise( vec2( vBluff.x * 0.6, vBluffAt.y * 2.0 ) );
    // The beds: grey clay low down, pale silt, yellow sand over it, each split into thinner ones, and dark seams between.
    vec3 clay = vec3( 0.46, 0.44, 0.39 ), silt = vec3( 0.635, 0.59, 0.495 ), sandy = vec3( 0.675, 0.585, 0.44 );
    vec3 bed = mix( clay, silt, smoothstep( 1.6, 2.5, y ) );
    bed = mix( bed, sandy, smoothstep( 5.1, 5.7, y ) );
    bed = mix( bed, silt * 1.05, smoothstep( 7.9, 8.2, y ) );
    bed *= 1.0 + 0.30 * ( blLine( y * 2.6 ) - 0.5 );
    bed *= 1.0 - 0.32 * smoothstep( 0.80, 0.93, blLine( y * 1.15 + 40.0 ) );
    float cut = 0.4;
    if ( blEven > 0.0 ) {
      blHere = blCut( vBluff.x, blUp );
      cut = mix( cut, blHere, blEven );
    }
    // Washed sand lies pale in the runnels low down; higher they are shadow.
    bed *= mix( 1.0, 0.70 + 0.44 * ( 1.0 - cut ), blFace );
    bed = mix( bed, silt * 1.08, 0.5 * cut * ( 1.0 - smoothstep( 0.15, 0.55, blUp ) ) );
    // Roots and dark soil right under the turf.
    col = mix( bed, vec3( 0.20, 0.155, 0.105 ), 0.8 * smoothstep( 0.93, 1.0, vBluff.y ) );
  }
  if ( blFace < 1.0 ) {
    // The beach: dry sand and shingle.
    float grain = blNoise( vBluffAt.xz * 5.0 ) * 0.6 + blNoise( vBluffAt.xz * 1.3 ) * 0.4;
    float shingle = smoothstep( 0.56, 0.74, blNoise( vBluffAt.xz * 0.55 + 9.0 ) );
    col = mix( mix( vec3( 0.57, 0.51, 0.40 ), vec3( 0.40, 0.38, 0.345 ), shingle ) * ( 0.80 + 0.4 * mix( grain, 0.5, smoothstep( 60.0, 220.0, blFar ) ) ), col, blFace );
  }
  col *= 0.72 + 0.56 * crumbs;
  // Dark where the water reaches.
  if ( vBluffAt.y < ${(WATER_Y + 0.55).toFixed(2)} ) col *= 1.0 - 0.45 * ( 1.0 - smoothstep( ${(WATER_Y + 0.15).toFixed(2)}, ${(WATER_Y + 0.55).toFixed(2)}, vBluffAt.y + 0.18 * blLine( vBluff.x * 0.8 ) ) );
  diffuseColor.rgb = col * col * 1.25;
}`;

/** The runnels' own slope across the face, from how deep they are a little further along. */
const RELIEF = /* glsl */ `
if ( blEven > 0.0 && blFar < 260.0 ) {
  vec3 blAcross = normalize( ( viewMatrix * vec4( vBluffWay, 0.0 ) ).xyz );
  float dh = 2.0 * ( blCut( vBluff.x + 0.09, blUp ) - blHere );
  normal = normalize( normal + blAcross * dh * 1.5 * blEven * ( 1.0 - smoothstep( 90.0, 260.0, blFar ) ) );
}`;

function bluffMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  mat.name = 'bluffs';
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aBluff;\nvarying vec3 vBluff;\nvarying vec3 vBluffAt;\nvarying vec3 vBluffWay;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBluff = aBluff;\nvBluffAt = position;\n// Along the shore: square to the way the ground looks.\nvBluffWay = length( normal.xz ) > 0.05 ? normalize( vec3( - normal.z, 0.0, normal.x ) ) : vec3( 1.0, 0.0, 0.0 );');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vBluff;\nvarying vec3 vBluffAt;\nvarying vec3 vBluffWay;\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${PAINT}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${RELIEF}`);
  };
  mat.customProgramCacheKey = () => 'gta7-bluffs';
  return mat;
}

/** The bluffs, from the pieces of ground they cover (shoreLand.ts); `slope` is how steeply the ground rises there. */
export function buildBluffs(view: CityView, pieces: readonly ShorePoint[][], slope: (p: P) => P): void {
  const { rises } = view.world.layout;
  const bluffs = bluffsOf(view.world.layout)!;
  const flats = new Flats(3, ATTRIBUTE);
  for (const ring of pieces) {
    flats.face(ring.map((p) => {
      const q = bluffs.placeOf(p.x, p.z);
      const up = q.brink - q.foot < 0.5 ? 1 + q.off : (q.off - q.foot) / (q.brink - q.foot);
      // Where the face turns a corner it is steep past its brink and before its foot: neither dark soil nor sand there.
      return { ...p, a: [q.s, dropAt(rises, p.x, p.z) > 1 ? Math.min(0.5, Math.max(0.15, up)) : Math.min(up, 1), q.off] };
    }), (p) => p.y, slope);
  }
  const mat = bluffMaterial();
  view.add(flats.build(), mat, { shadow: true, name: 'ground-bluffs' });
  view.add(wall(view, bluffs), mat, { shadow: true, name: 'cliffs' });

  const stone = withRockScan(new THREE.MeshStandardMaterial({ color: 0x8d857a, roughness: 0.95, flatShading: true }));
  const rocks = bluffs.boulders();
  const kinds = [boulder(71, 1), boulder(83, 1)];
  kinds.forEach((geo, k) => {
    const own = rocks.filter((_, i) => i % kinds.length === k);
    const mesh = new THREE.InstancedMesh(geo, stone, own.length);
    own.forEach((b, i) => mesh.setMatrixAt(i, new THREE.Matrix4().makeRotationY(b.turn).scale(new THREE.Vector3(b.r * 1.05, b.r * 1.35, b.r * 0.95)).setPosition(b.x, CURB_H + riseAt(rises, b.x, b.z) + b.r * 0.2, b.z)));
    mesh.computeBoundingSphere();
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.name = 'bluff-boulders';
    view.group.add(mesh);
  });
}

/** The face where it stands in deep water: an upright one from the seabed to the ground's edge, column by column of its lattice. */
function wall(view: CityView, bluffs: Bluffs): THREE.BufferGeometry {
  const { rises } = view.world.layout;
  const p = bluffs.line;
  const pos: number[] = [];
  const val: number[] = [];
  const idx: number[] = [];
  let s0 = 0;
  for (let k = 0; k + 3 < p.length; k += 2) {
    const [x0, z0] = [p[k]!, p[k + 1]!];
    const len = Math.hypot(p[k + 2]! - x0, p[k + 3]! - z0);
    const [dx, dz] = [(p[k + 2]! - x0) / len, (p[k + 3]! - z0) / len];
    const at = [0, len];
    for (const [q, d] of [[x0, dx], [z0, dz]] as const) if (Math.abs(d) > 1e-6) {
      const [lo, hi] = [Math.min(q, q + d * len), Math.max(q, q + d * len)];
      for (let v = Math.ceil(lo / BLUFF_STEP) * BLUFF_STEP; v < hi; v += BLUFF_STEP) if (v > lo) at.push((v - q) / d);
    }
    const ts = at.sort((a, b) => a - b).filter((t, i, all) => i === 0 || t - all[i - 1]! > 1e-4);
    const cols = ts.map((t) => ({ t, x: x0 + dx * t, z: z0 + dz * t, top: CURB_H + riseAt(rises, x0 + dx * t, z0 + dz * t) }));
    const from = s0;
    s0 += len;
    if (from + len < bluffs.from || from > bluffs.to || Math.max(...cols.map((c) => c.top)) < WATER_Y) continue;
    const rows = Math.ceil((Math.max(...cols.map((c) => c.top)) - SEABED_Y) / ROW);
    const base = pos.length / 3;
    for (const { t, x, z, top } of cols) for (let r = 0; r <= rows; r++) {
      const y = SEABED_Y + ((top - SEABED_Y) * r) / rows;
      // (The land lies on the right of the shore, the water on its left. The same at a corner from either side.)
      const rag = r === rows || t === 0 || t > len - 1e-3 ? 0 : RAG * (0.5 + 0.5 * Math.sin((from + t) * 1.7 + y * 0.9) * Math.sin(y * 1.9 + (from + t) * 0.6));
      pos.push(x + dz * rag, y, z - dx * rag);
      val.push(from + t, Math.min(1, 0.2 + (0.8 * (y - WATER_Y)) / Math.max(1, top - WATER_Y)), 0);
    }
    for (let c = 0; c + 1 < cols.length; c++) for (let r = 0; r < rows; r++) {
      const [a, b] = [base + c * (rows + 1) + r, base + (c + 1) * (rows + 1) + r];
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aBluff', new THREE.Float32BufferAttribute(val, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  return g;
}
