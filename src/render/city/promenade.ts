// The promenade round the city's north, west and south sides, between the ring road's sidewalk and the sea: what is laid on it and
// what stands on it. The strips are the layout's; from the road out, planted beds round its trees with bicycle racks between them,
// a cycle path, slabs with bands of setts, lawns behind clipped hedges, and a railing along the water. Nothing here is solid and
// nothing stands where people walk, cars park or the stunt ramps run out (dressing.ts's rules), so it is kept low. The
// ground's material also lays Lou's yard, which shares the mesh.

import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { CURB_H, SIDEWALK_W } from '../../world/constants';
import { rectContains, type Rect } from '../../world/layout';
import type { StaticWorld } from '../../world/staticWorld';
import { assets } from '../assets';
import { landScan } from '../country/land';
import { DressingRules } from '../dressing';
import { scaleRgb, type GeoBuilder, type RGB } from '../geo';
import type { V } from '../setPieceModels';
import type { CityView } from './index';
import { PLANTS, type FlowerBeds, type Plant } from './flowerBeds';
import type { LodBatch } from './kitLod';

/** A strip of the promenade: `at` gives the place `a` m along it and `d` m out from the sidewalk. */
export interface Strip { rect: Rect; long: number; deep: number; at: (a: number, d: number) => readonly [number, number]; to: (x: number, z: number) => readonly [number, number] }
/** A planted piece of a strip: from a0 to a1 along it, d0 to d1 out. */
export interface Panel { strip: Strip; kind: 'tree' | 'lawn'; a0: number; a1: number; d0: number; d1: number; rect: Rect }

export function strips(world: StaticWorld): Strip[] {
  const b = world.layout.bounds;
  const sw = SIDEWALK_W;
  const [x0, z0, z1] = [b.cityMinX - sw, b.cityMinZ - sw, b.cityMaxZ + sw];
  const [w, n, s] = [x0 - b.landMinX, z0 - b.landMinZ, b.landMaxZ - z1];
  return [
    { rect: { minX: b.landMinX, minZ: b.landMinZ, maxX: x0, maxZ: b.landMaxZ }, long: b.landMaxZ - b.landMinZ, deep: w, at: (a, d) => [x0 - d, b.landMinZ + a], to: (x, z) => [z - b.landMinZ, x0 - x] },
    { rect: { minX: x0, minZ: b.landMinZ, maxX: b.beachStartX, maxZ: z0 }, long: b.beachStartX - x0, deep: n, at: (a, d) => [x0 + a, z0 - d], to: (x, z) => [x - x0, z0 - z] },
    { rect: { minX: x0, minZ: z1, maxX: b.beachStartX, maxZ: b.landMaxZ }, long: b.beachStartX - x0, deep: s, at: (a, d) => [x0 + a, z1 + d], to: (x, z) => [x - x0, z - z1] },
  ];
}

/** The cycle path, m out from the sidewalk. */
const CYCLE = [7, 10] as const;
const LAWN = [13.4, 20.6] as const;

/** A length of railing (m). */
const RAIL = 2.4;

const plans = new WeakMap<StaticWorld, { panels: Panel[]; racks: Array<{ strip: Strip; a: number; d: number }>; rails: Array<{ strip: Strip; a: number; d: number }> }>();

/** What is planted and put up where, the same for the ground and for what stands on it. */
export function promenadePlan(world: StaticWorld) {
  const known = plans.get(world);
  if (known) return known;
  const rules = new DressingRules(world);
  const L = world.layout;
  const out: { panels: Panel[]; racks: Array<{ strip: Strip; a: number; d: number }>; rails: Array<{ strip: Strip; a: number; d: number }> } = { panels: [], racks: [], rails: [] };
  const dry = (x: number, z: number) => world.groundHeight(x, z) > CURB_H - 0.02 && !world.isOnRoad(x, z);
  /** Whether nothing keeps us off the ground from a0 to a1 and d0 to d1; `trees`: they may stand in it. */
  const free = (s: Strip, a0: number, a1: number, d0: number, d1: number, trees: boolean): boolean => {
    for (let a = a0; a <= a1 + 0.01; a += (a1 - a0) / Math.ceil((a1 - a0) / 1.5)) for (let d = d0; d <= d1 + 0.01; d += (d1 - d0) / Math.ceil((d1 - d0) / 1.5)) {
      const [x, z] = s.at(a, d);
      if (!dry(x, z)) return false;
      const why = rules.violation({ x, z, rot: 0, hx: 0.1, hz: 0.1, back: false });
      if (why && !(trees && /^prop \d+ tree$/.test(why))) return false;
    }
    return true;
  };
  for (const s of strips(world)) {
    const panel = (kind: Panel['kind'], a0: number, a1: number, d0: number, d1: number) => {
      const [p, q] = [s.at(a0, d0), s.at(a1, d1)];
      out.panels.push({ strip: s, kind, a0, a1, d0, d1, rect: { minX: Math.min(p[0], q[0]), minZ: Math.min(p[1], q[1]), maxX: Math.max(p[0], q[0]), maxZ: Math.max(p[1], q[1]) } });
    };
    const nearRamp = (a: number, by: number) => L.ramps.some((r) => {
      const [ra, rd] = s.to(r.x, r.z);
      return rd > -2 && rd < s.deep + 4 && ra > -10 && ra < s.long + 10 && Math.abs(ra - a) < by;
    });
    const trees = L.props.filter((p) => p.kind === 'tree' && rectContains(s.rect, p.x, p.z)).map((p) => s.to(p.x, p.z)).filter(([, d]) => d < 6).sort((p, q) => p[0] - q[0]);
    let last = -Infinity;
    for (const [a, d] of trees) {
      const half = 4.4;
      if (a - half < last || !free(s, a - half, a + half, 1.9, Math.max(5, d + 1.4), true)) continue;
      panel('tree', a - half, a + half, 1.9, Math.max(5, d + 1.4));
      last = a + half;
    }
    // Racks half way between beds, at every other gap.
    const beds = out.panels.filter((p) => p.strip === s && p.kind === 'tree');
    for (let k = 1; k < beds.length; k += 2) {
      const a = (beds[k - 1]!.a1 + beds[k]!.a0) / 2;
      if (beds[k]!.a0 - beds[k - 1]!.a1 < 40 && free(s, a - 3, a + 3, 2.2, 4.4, false)) out.racks.push({ strip: s, a, d: 3.3 });
    }
    for (let a = 16; a < s.long - 16; a += 30) {
      const d1 = Math.min(LAWN[1], s.deep - 6);
      if (d1 - LAWN[0] < 3 || nearRamp(a, 55)) continue;
      if (free(s, a - 10.5, a + 10.5, LAWN[0], d1, false)) panel('lawn', a - 10.5, a + 10.5, LAWN[0], d1);
    }
    for (let a = RAIL / 2; a < s.long; a += RAIL) {
      const d = s.deep - 0.45;
      const on = (q: number) => dry(...s.at(q, d)) && dry(...s.at(q, d - 1));
      if (on(a - RAIL / 2 + 0.1) && on(a + RAIL / 2 - 0.1) && !nearRamp(a, 16)) out.rails.push({ strip: s, a, d });
    }
  }
  plans.set(world, out);
  return out;
}

// ---------------------------------------------------------------------------
// The paving

const PARS = /* glsl */ `
uniform sampler2D uPromSett;
uniform sampler2D uPromScan;
varying vec4 vStrip;
float pmRough = 0.8;
float pmLine( float p, float w ) {
  float f = max( fwidth( p ), 1e-5 );
  return ( 1.0 - smoothstep( w, w + f, abs( fract( p + 0.5 ) - 0.5 ) ) ) * min( 1.0, 2.0 * w / f + 0.15 );
}`;

/** Lou's yard: poured concrete in 4 m bays, cracked, mended and black with oil; xy from the middle of the garage's opening. */
const YARD = /* glsl */ `
if ( vStrip.w > 0.5 ) {
  vec2 q = vStrip.xy;
  float n1 = gN( gp * 0.47 + 0.59 );
  float n2 = gN( gp * 0.11 + 0.37 );
  float n3 = gN( gp * 1.3 + 0.21 );
  vec3 grit = texture2D( uPromScan, gp.yx / 0.7 ).rgb;
  vec3 broad = texture2D( uPromScan, gp / 3.3 ).rgb;
  vec2 bay = floor( q / 4.0 );
  float tone = gHash( bay + 3.0 );
  vec3 col = mix( vec3( 0.2, 0.192, 0.176 ), vec3( 0.285, 0.272, 0.248 ), tone ) * ( 0.7 + 0.6 * grit.g ) * mix( 0.8, 1.1, n2 ) * ( 0.92 + 0.16 * broad.r );
  // Mended: asphalt poured where the concrete broke, its edge sealed with tar.
  vec2 lot = floor( q / 9.0 );
  vec2 at = ( lot + 0.5 + ( vec2( gHash( lot + 11.0 ), gHash( lot + 17.0 ) ) - 0.5 ) * 0.5 ) * 9.0;
  vec2 size = mix( vec2( 0.35, 0.5 ), vec2( 2.4, 1.5 ), vec2( gHash( lot + 23.0 ), gHash( lot + 29.0 ) ) );
  vec2 off = abs( q - at + ( n1 - 0.5 ) * 0.12 ) - size;
  float in1 = max( off.x, off.y );
  float mend = step( 0.45, gHash( lot + 41.0 ) );
  col = mix( col, vec3( 0.058, 0.057, 0.056 ) * ( 0.6 + 0.8 * grit.g ), mend * ( 1.0 - smoothstep( -0.02, 0.02, in1 ) ) );
  col = mix( col, vec3( 0.022 ), mend * ( 1.0 - smoothstep( 0.03, 0.06, abs( in1 ) ) ) * 0.8 );
  // Joints with weeds in them, and cracks.
  float joint = max( pmLine( q.x / 4.0, 0.003 ), pmLine( q.y / 4.0, 0.003 ) );
  col = mix( col, mix( vec3( 0.05, 0.045, 0.038 ), vec3( 0.07, 0.095, 0.03 ), smoothstep( 0.45, 0.6, n1 ) ), joint * 0.9 );
  float crack = abs( gN( gp * 0.16 + 0.77 ) + 0.12 * gN( gp * 0.9 ) - 0.56 );
  col *= 1.0 - 0.6 * ( 1.0 - smoothstep( 0.002, 0.007, crack ) ) * step( 0.62, tone );
  // Where cars come in and stand: two tracks to the door, and turning marks across the yard.
  float tracks = 1.0 - smoothstep( 0.1, 0.24, abs( abs( q.x ) - 0.76 ) );
  float marks = tracks * smoothstep( 0.25, 0.6, n1 + 0.2 );
  for ( int i = 0; i < 3; i ++ ) {
    vec3 arc = i == 0 ? vec3( 13.0, 19.0, 9.0 ) : i == 1 ? vec3( 27.0, 2.0, 12.5 ) : vec3( 22.0, 24.0, 5.5 );
    float r = length( q - arc.xy ) - arc.z;
    float way = smoothstep( 0.25, 0.5, gN( vec2( atan( q.y - arc.y, q.x - arc.x ) * 0.31, 0.13 * float( i ) + 0.2 ) ) );
    marks = max( marks, way * ( 1.0 - smoothstep( 0.08, 0.15, abs( abs( r ) - 0.74 ) ) ) * ( 0.55 + 0.45 * n3 ) );
  }
  col = mix( col, vec3( 0.032, 0.031, 0.031 ), marks * 0.8 );
  // Oil: old and grey nearly everywhere, black and wet looking where engines have stood.
  float old = smoothstep( 0.46, 0.8, gN( gp * 0.037 + 0.13 ) * 0.62 + n1 * 0.2 + gN( gp * 0.21 + 0.13 ) * 0.18 );
  col *= 1.0 - 0.4 * old;
  float wet = 0.0;
  for ( int i = 0; i < 7; i ++ ) {
    float k = float( i );
    vec2 c = i == 0 ? vec2( 0.2, 4.2 ) : i == 1 ? vec2( -0.4, -1.2 ) : vec2( 7.5 + 21.0 * gHash( vec2( k, 2.0 ) ), 5.0 + 23.0 * gHash( vec2( k, 5.0 ) ) );
    float r = length( ( q - c ) * vec2( 1.0, 0.8 + 0.5 * gHash( vec2( k, 8.0 ) ) ) ) + ( n1 - 0.5 ) * 0.9 + ( n3 - 0.5 ) * 0.25;
    wet = max( wet, 1.0 - smoothstep( 0.35, 0.75, r - 0.35 * gHash( vec2( k, 9.0 ) ) ) );
  }
  // Dust and grit blown against the walls and the lot's edge.
  float grime = smoothstep( 0.55, 0.8, gN( gp * 0.07 + 0.51 ) + 0.15 * n3 );
  col = mix( col, vec3( 0.2, 0.16, 0.115 ) * ( 0.5 + pow( broad.g, 1.0 ) ), grime * 0.3 );
  col = mix( col, vec3( 0.018, 0.017, 0.016 ), wet * 0.88 );
  diffuseColor.rgb = col;
  pmRough = mix( 0.88, 0.34, wet );
} else`;

const ALBEDO = /* glsl */ `
${YARD}
{
  float a = vStrip.x;
  float d = vStrip.y;
  float left = vStrip.z - d;
  float n1 = gN( gp * 0.47 + 0.59 );
  float n2 = gN( gp * 0.11 + 0.37 );
  float n3 = gN( gp * 0.031 + 0.13 );
  vec3 grit = texture2D( uPromScan, gp.yx / 0.7 ).rgb;
  vec3 broad = texture2D( uPromScan, gp / 4.1 ).rgb;
  vec3 sett = texture2D( uPromSett, vec2( a, d ) / 2.4 ).rgb;
  // Slabs across the way, 1.5 by 0.75 m in a running bond, each its own grey; a few newer, a few gone.
  vec2 p = vec2( d / 1.5, a / 0.75 );
  p.x += 0.5 * mod( floor( p.y ), 2.0 );
  float tone = gHash( floor( p ) );
  vec3 col = mix( vec3( 0.215, 0.203, 0.185 ), vec3( 0.3, 0.284, 0.257 ), tone ) * ( 0.72 + 0.56 * grit.g ) * mix( 0.78, 1.1, n2 ) * mix( 0.85, 1.1, n3 );
  col = mix( col, col * 1.28, step( 0.95, tone ) );
  float joint = max( pmLine( p.x, 0.004 ), pmLine( p.y, 0.009 ) );
  col = mix( col, mix( vec3( 0.07, 0.065, 0.055 ), vec3( 0.06, 0.075, 0.03 ), smoothstep( 0.5, 0.7, n1 ) ), joint * 0.75 );
  // Concrete poured where the slabs were taken up for a pipe.
  vec2 cell = floor( vec2( a, d ) / vec2( 6.0, 4.5 ) );
  vec2 in6 = fract( vec2( a, d ) / vec2( 6.0, 4.5 ) );
  float fix = step( 0.93, gHash( cell + 31.0 ) ) * step( 0.12, in6.x ) * step( in6.x, 0.74 ) * step( 0.2, in6.y ) * step( in6.y, 0.66 );
  col = mix( col, vec3( 0.25, 0.24, 0.222 ) * ( 0.8 + 0.4 * broad.r ) * mix( 0.85, 1.1, n1 ), fix );
  // Bands of setts: across every 15 m, along both sides of the cycle path and at the foot of the sidewalk.
  float bands = max( step( abs( fract( a / 15.0 ) - 0.5 ), 0.025 ), max( step( d, 0.8 ), max( step( abs( d - 12.4 ), 0.32 ), step( abs( d - 6.7 ), 0.3 ) ) ) );
  col = mix( col, sett * vec3( 1.9, 1.75, 1.62 ) * mix( 0.85, 1.12, n1 ), bands );
  // The cycle path: red asphalt, scuffed, a white line at either edge and a dashed one down the middle.
  float lane = step( ${CYCLE[0].toFixed(1)}, d ) * step( d, ${CYCLE[1].toFixed(1)} );
  vec3 red = vec3( 0.2, 0.092, 0.066 ) * ( 0.6 + 0.8 * grit.g ) * mix( 0.8, 1.12, n2 );
  float wear = smoothstep( 0.35, 0.6, n1 );
  float e = min( abs( d - ${(CYCLE[0] + 0.14).toFixed(2)} ), abs( d - ${(CYCLE[1] - 0.14).toFixed(2)} ) );
  float white = max( step( e, 0.05 ), step( abs( d - ${((CYCLE[0] + CYCLE[1]) / 2).toFixed(2)} ), 0.04 ) * step( fract( a / 3.0 ), 0.36 ) );
  red = mix( red, vec3( 0.55, 0.54, 0.5 ), white * mix( 0.5, 0.92, wear ) );
  col = mix( col, red, lane );
  // Granite along the water, stained by salt and weed.
  float quay = 1.0 - step( 1.1, left );
  vec3 granite = mix( vec3( 0.16, 0.155, 0.15 ), vec3( 0.225, 0.22, 0.21 ), gHash( vec2( floor( a / 1.8 ), 7.0 ) ) ) * ( 0.7 + 0.6 * grit.g );
  granite = mix( granite, vec3( 0.075, 0.08, 0.05 ), smoothstep( 0.5, 0.75, n1 ) * ( 1.0 - smoothstep( 0.1, 0.8, left ) ) );
  col = mix( col, granite * ( 1.0 - 0.5 * pmLine( a / 1.8, 0.004 ) ), quay );
  // Drips and spills, gum, and the grey of many feet along the middle.
  float spill = smoothstep( 0.54, 0.74, gN( gp * 0.27 + 0.81 ) * 0.4 + gN( gp * 0.041 + 0.27 ) * 0.6 );
  float gum = smoothstep( 0.8, 0.84, gN( gp * 1.9 + 0.3 ) );
  col *= ( 1.0 - 0.32 * spill ) * ( 1.0 - 0.25 * gum );
  diffuseColor.rgb = col;
  pmRough = mix( 0.86, 0.7, quay );
}`;

/** The plaza's material laid as the promenade. */
export function promenadeMaterial(view: CityView, mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const sett = assets.texture('tex.brick_pavement_02.albedo');
  const grey = new THREE.DataTexture(new Uint8Array([60, 56, 50, 255]), 1, 1);
  grey.needsUpdate = true;
  if (sett) {
    sett.wrapS = sett.wrapT = THREE.RepeatWrapping;
    view.ground.textures.add(sett);
  }
  const uniforms = { uPromSett: { value: sett ?? grey }, uPromScan: { value: landScan() } };
  const prior = mat.onBeforeCompile;
  const priorKey = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prior.call(mat, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aStrip;\nvarying vec4 vStrip;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStrip = aStrip;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${ALBEDO}`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nroughnessFactor = mix( min( roughnessFactor, pmRough ), pmRough, 0.7 );')
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale * 0.25;'));
  };
  mat.customProgramCacheKey = () => `${priorKey()}|gta7-promenade`;
  mat.name = 'ground-promenade';
  return mat;
}

// ---------------------------------------------------------------------------
// What stands on it

const UV = [0, 0, 1, 0, 1, 1, 0, 1];
const GRANITE: RGB = [0.3, 0.29, 0.27];
const IRON: RGB = [0.045, 0.06, 0.062];
const STEEL: RGB = [0.4, 0.41, 0.42];
const RUBBER: RGB = [0.025, 0.025, 0.026];

/** A bar between two points with four sides, or more. */
export function bar(g: GeoBuilder, a: V, b: V, r: number, c: RGB, n = 4): void {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
  const s = new THREE.Vector3().crossVectors(Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), d).normalize();
  const t = new THREE.Vector3().crossVectors(d, s);
  const on = (o: V, i: number): V => {
    const [p, q] = [Math.cos(((i + 0.5) / n) * Math.PI * 2) * r, Math.sin(((i + 0.5) / n) * Math.PI * 2) * r];
    return [o[0] + s.x * p + t.x * q, o[1] + s.y * p + t.y * q, o[2] + s.z * p + t.z * q];
  };
  for (let i = 0; i < n; i++) g.quad(...on(a, i), ...on(a, i + 1), ...on(b, i + 1), ...on(b, i), UV, c);
}

/** A bicycle standing along the strip's depth at (a, d), leaning a little on its hoop. */
export function bicycle(g: GeoBuilder, at: (a: number, y: number, d: number) => V, c: RGB): void {
  const lean = (y: number) => y * 0.12;
  const p = (d: number, y: number, side = 0): V => at(lean(y) + side, y, d);
  const [R, back, front] = [0.33, -0.5, 0.53];
  for (const w of [back, front]) {
    const rim = (k: number, r: number) => p(w + Math.cos((k / 22) * 6.283) * r, R + Math.sin((k / 22) * 6.283) * r);
    for (let k = 0; k < 22; k++) bar(g, rim(k - 0.08, R - 0.02), rim(k + 1.08, R - 0.02), 0.019, RUBBER, 4);
    for (let k = 0; k < 22; k += 2) bar(g, p(w, R), rim(k, R - 0.03), 0.003, STEEL, 3);
  }
  const [crank, seat, head, headLow] = [p(-0.06, 0.28), p(-0.22, 0.78), p(0.34, 0.8), p(0.37, 0.68)];
  for (const [a, b] of [[crank, seat], [seat, head], [crank, headLow], [crank, p(back, R)], [seat, p(back, R)], [head, headLow], [headLow, p(front, R)]] as const) bar(g, a, b, 0.015, c, 5);
  bar(g, seat, p(-0.25, 0.92), 0.012, STEEL, 4);
  for (const s of [-0.05, 0.05]) bar(g, p(-0.36, 0.94, s), p(-0.1, 0.945, s * 0.3), 0.03, RUBBER, 4);
  bar(g, head, p(0.32, 0.98), 0.012, STEEL, 4);
  bar(g, p(0.34, 0.99, -0.29), p(0.34, 0.99, 0.29), 0.013, RUBBER, 4);
  bar(g, p(-0.06, 0.28, -0.12), p(-0.06, 0.28, 0.12), 0.02, STEEL, 5);
}

export const BIKES: readonly RGB[] = [[0.35, 0.04, 0.035], [0.03, 0.1, 0.26], [0.05, 0.05, 0.055], [0.42, 0.4, 0.36], [0.05, 0.2, 0.13], [0.5, 0.28, 0.03]];
export const ROWS: ReadonlyArray<readonly Plant[]> = [[PLANTS.white, PLANTS.salvia], [PLANTS.marigold, PLANTS.lily], [PLANTS.petunia, PLANTS.geranium]];

/** Plants the beds and puts up the kerbs, hedges, racks and railings. */
export function dressPromenade(view: CityView, beds: FlowerBeds, things: LodBatch): void {
  const { panels, racks, rails } = promenadePlan(view.world);
  const rng = new Rng(9300);
  const frame = (s: Strip, a0: number, d0: number) => (a: number, y: number, d: number): V => {
    const [x, z] = s.at(a0 + a, d0 + d);
    return [x, CURB_H + y, z];
  };
  for (const p of panels) {
    const { strip: s, a0, a1, d0, d1 } = p;
    const [mx, mz] = [(p.rect.minX + p.rect.maxX) / 2, (p.rect.minZ + p.rect.maxZ) / 2];
    things.open(mx, mz);
    // A granite kerb round it, its top a hand wide.
    const r = p.rect;
    const w = 0.16;
    const high = p.kind === 'tree' ? 0.24 : 0.11;
    for (const g of [things.near, things.far]) for (const [x0, z0, x1, z1] of [[r.minX - w, r.minZ - w, r.maxX + w, r.minZ], [r.minX - w, r.maxZ, r.maxX + w, r.maxZ + w], [r.minX - w, r.minZ, r.minX, r.maxZ], [r.maxX, r.minZ, r.maxX + w, r.maxZ]] as const) {
      g.box(x0, CURB_H - 0.02, z0, x1, CURB_H + high, z1, { uv: { kind: 'world', scale: 1 }, color: scaleRgb(GRANITE, 0.9 + 0.2 * rng.next()) });
    }
    if (p.kind === 'tree') {
      const scheme = ROWS[Math.floor(rng.next() * ROWS.length)]!;
      const trees = view.world.layout.props.filter((q) => q.kind === 'tree' && rectContains(r, q.x, q.z));
      for (let a = a0 + 0.2; a < a1 - 0.1; a += 0.33) {
        if (Math.floor((a - a0) / 4.4) !== Math.floor((a - 0.33 - a0) / 4.4)) beds.open();
        for (let d = d0 + 0.2; d < d1 - 0.1; d += 0.33) {
          const [x, z] = s.at(a + rng.range(-0.05, 0.05), d + rng.range(-0.05, 0.05));
          if (rng.chance(0.1) || trees.some((q) => Math.hypot(q.x - x, q.z - z) < 0.75)) continue;
          const edge = Math.min(a - a0, a1 - a, d - d0, d1 - d);
          beds.plant(x, CURB_H + 0.06, z, scheme[edge < 0.75 ? 0 : 1]!, rng);
        }
      }
      continue;
    }
    // Clipped hedges down the side away from the sea, open in the middle.
    const alongX = Math.abs(s.at(1, 0)[0] - s.at(0, 0)[0]) > 0.5;
    for (const [q0, q1] of [[a0 + 0.3, (a0 + a1) / 2 - 1.6], [(a0 + a1) / 2 + 1.6, a1 - 0.3]] as const) {
      beds.open();
      const [ax, az] = s.at(q0, d0 + 0.35);
      const [bx, bz] = s.at(q1, d0 + 0.35);
      if (alongX) beds.hedge(Math.min(ax, bx), Math.max(ax, bx), CURB_H + 0.02, az);
      else beds.hedge(Math.min(az, bz), Math.max(az, bz), CURB_H + 0.02, ax, true);
    }
  }
  for (const { strip: s, a, d } of racks) {
    const [x, z] = s.at(a, d);
    things.open(x, z);
    for (let k = 0; k < 5; k++) {
      const at = frame(s, a - 2.4 + k * 1.2, d);
      const pts = [at(0, 0, -0.38), at(0, 0.72, -0.38), at(0, 0.8, -0.28), at(0, 0.8, 0.28), at(0, 0.72, 0.38), at(0, 0, 0.38)];
      for (const g of [things.near, things.far]) for (let q = 1; q < pts.length; q++) bar(g, pts[q - 1]!, pts[q]!, 0.024, STEEL, g === things.near ? 6 : 3);
      if (rng.chance(0.6)) bicycle(things.near, (qa, y, qd) => at(qa + 0.12, y, qd + 0.1), rng.pick(BIKES));
    }
  }
  for (const { strip: s, a, d } of rails) {
    const at = frame(s, a, d);
    const [x, z] = s.at(a, d);
    things.open(x, z);
    const h = RAIL / 2;
    for (const g of [things.near, things.far]) {
      const near = g === things.near;
      bar(g, at(-h, 0, 0), at(-h, 1.06, 0), 0.034, IRON, near ? 6 : 3);
      bar(g, at(-h, 1.08, 0), at(h, 1.08, 0), 0.03, near ? [0.2, 0.13, 0.075] : IRON, near ? 6 : 3);
      for (const y of near ? [0.16, 0.38, 0.6, 0.82] : [0.5]) bar(g, at(-h, y, 0), at(h, y, 0), near ? 0.009 : 0.012, IRON, near ? 4 : 3);
    }
  }
}
