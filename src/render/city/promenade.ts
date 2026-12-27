// The promenade round the city's north, west and south sides, between the ring road's sidewalk and the sea: what is laid on it and
// what stands on it. The strips are the layout's; from the road out, planted beds round its trees with bicycle racks between them,
// a cycle path, slabs with bands of setts, lawns behind clipped hedges, and a railing along the water. Nothing here is solid and
// nothing stands where people walk, cars park or the stunt ramps run out (dressing.ts's rules), so it is kept low. The
// ground's material also lays Lou's yard, which shares the mesh.

import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { BOARDWALK_W, CURB_H, SIDEWALK_W } from '../../world/constants';
import { hasSoundline } from '../../world/coastalFerry';
import { landing } from '../../world/ferryTerminals';
import { rectContains } from '../../world/layout';
import type { StaticWorld } from '../../world/staticWorld';
import { assets } from '../assets';
import { landScan } from '../country/land';
import { DressingRules } from '../dressing';
import { scaleRgb, type GeoBuilder, type RGB } from '../geo';
import type { V } from '../setPieceModels';
import type { CityView } from './index';
import { PLANTS, type FlowerBeds, type Plant } from './flowerBeds';
import type { LodBatch } from './kitLod';
import { Band, blockRound, inset, type KerbLine, type P } from './shapes';
import { beachX, coastCurves, DEEP, outerKerbs } from './shoreLand';

/** The promenade along one stretch of the ring road's outer kerb: `at` gives the place `a` m along the kerb and `d` m out from its pavement, `to` those of a place. */
interface Strip { line: KerbLine; at: (a: number, d: number) => P; to: (x: number, z: number) => readonly [number, number] }
/** A planted piece of it, from the kerb's `band.near` to `band.far`. */
export interface Panel { kind: 'tree' | 'lawn'; strip: Strip; band: Band }

/** The cycle path, m out from the sidewalk. */
const CYCLE = [7, 10] as const;
const LAWN = [13.4, 20.6] as const;
/** Trees this near (m) the pavement stand in beds. */
const ROW = 6;

/** A length of railing (m), and how far in from the water it stands. */
const RAIL = 2.4;
const RAIL_IN = 0.45;

interface Plan {
  panels: Panel[];
  /** The middles of the bicycle racks. */
  racks: Array<{ strip: Strip; a: number; d: number }>;
  /** The lengths of railing, by their ends, the water on the left. */
  rails: Array<readonly [P, P]>;
}
const plans = new WeakMap<StaticWorld, Plan>();

/** What is planted and put up where, the same for the ground and for what stands on it. */
export function promenadePlan(world: StaticWorld): Plan {
  const known = plans.get(world);
  if (known) return known;
  const rules = new DressingRules(world);
  const L = world.layout;
  const { kerbs, index } = outerKerbs(L);
  const { curves, quay, rock } = coastCurves(L);
  const out: Plan = { panels: [], racks: [], rails: [] };
  const boards = (x: number, z: number) => { const top = beachX(L.beach.top, z); return top !== null && x > top - BOARDWALK_W - 12; };
  const dry = ({ x, z }: P) => world.groundHeight(x, z) > CURB_H - 0.02 && !world.isOnRoad(x, z) && !boards(x, z);
  /** Whether nothing keeps us off the ground from a0 to a1 and d0 to d1; `trees`: they may stand in it. */
  const free = (s: Strip, a0: number, a1: number, d0: number, d1: number, trees: boolean): boolean => {
    if (a0 < 0 || a1 > s.line.length) return false;
    for (let a = a0; a <= a1 + 0.01; a += (a1 - a0) / Math.ceil((a1 - a0) / 1.5)) for (let d = d0; d <= d1 + 0.01; d += (d1 - d0) / Math.ceil((d1 - d0) / 1.5)) {
      const p = s.at(a, d);
      if (!dry(p)) return false;
      const why = rules.violation({ ...p, rot: 0, hx: 0.1, hz: 0.1, back: false });
      if (why && !(trees && /^prop \d+ tree$/.test(why))) return false;
    }
    return true;
  };
  const ramps = L.ramps.map((r) => ({ r, at: index.near(r.x, r.z) }));
  kerbs.forEach(({ line, kind }, k) => {
    if (kind !== 'ring') return;
    const s: Strip = { line, at: (a, d) => line.at(a, SIDEWALK_W + d), to: (x, z) => { const n = line.near(x, z); return [n.s, n.right - SIDEWALK_W]; } };
    const panel = (kind: Panel['kind'], a0: number, a1: number, d0: number, d1: number) => out.panels.push({ kind, strip: s, band: new Band(line, a0, a1, SIDEWALK_W + d0, SIDEWALK_W + d1) });
    const nearRamp = (a: number, by: number) => ramps.some(({ at }) => at?.curve === k && at.right > 0 && Math.abs(at.s - a) < by);
    /** How far (m) out the promenade goes from a0 to a1. */
    const deep = (a0: number, a1: number): number => {
      let least = 40;
      for (let a = a0; a <= a1; a += 3.5) for (let d = 1; d < least; d++) if (!dry(s.at(a, d))) least = d;
      return least;
    };
    const trees = L.props.filter((p) => p.kind === 'tree').flatMap((p) => { const n = index.near(p.x, p.z); return n?.curve === k && n.right > SIDEWALK_W && n.right < SIDEWALK_W + ROW && !blockRound(L, p.x, p.z) ? [[n.s, n.right - SIDEWALK_W] as const] : []; }).sort((p, q) => p[0] - q[0]);
    let last = -Infinity;
    const beds: Panel[] = [];
    for (const [a, d] of trees) {
      const long = 4.4;
      if (a - long < last || !free(s, a - long, a + long, 1.9, Math.max(5, d + 1.4), true)) continue;
      panel('tree', a - long, a + long, 1.9, Math.max(5, d + 1.4));
      beds.push(out.panels[out.panels.length - 1]!);
      last = a + long;
    }
    // Racks half way between beds, at every other gap.
    for (let q = 1; q < beds.length; q += 2) {
      const [a0, a1] = [beds[q - 1]!.band.to, beds[q]!.band.from];
      const a = (a0 + a1) / 2;
      if (a1 - a0 < 40 && free(s, a - 3, a + 3, 2.2, 4.4, false)) out.racks.push({ strip: s, a, d: 3.3 });
    }
    for (let a = 16; a < line.length - 11; a += 30) {
      const d1 = Math.min(LAWN[1], deep(a - 10.5, a + 10.5) - 6);
      if (d1 - LAWN[0] < 3 || nearRamp(a, 55)) continue;
      // Where the shore is rock the lawn is as wide as the land (shoreLand.ts).
      const m = s.at(a, d1);
      if (Math.abs(rock.near(m.x, m.z)?.right ?? rock.reach) < Math.abs(quay.near(m.x, m.z)?.right ?? quay.reach) + 8) continue;
      if (free(s, a - 10.5, a + 10.5, LAWN[0], d1, false)) panel('lawn', a - 10.5, a + 10.5, LAWN[0], d1);
    }
  });
  // The railing runs along the quays of the open shore, off the ring road's pavement.
  const slip = hasSoundline(L) ? landing(0) : null;
  curves.forEach((c, k) => {
    const { edge } = L.coast[k]!;
    const open = (s: number): P | null => {
      const p = c.at(s, RAIL_IN);
      // The Seaview jetty has its own rails. Leave its mouth open.
      if (slip && Math.abs(p.x - slip.x) < slip.half && p.z > slip.z + slip.back && p.z < slip.z) return null;
      const q = c.at(s, RAIL_IN + 1);
      const n = index.near(p.x, p.z);
      if (!n || kerbs[n.curve]!.kind !== 'ring' || n.right < SIDEWALK_W + 6 || !dry(p) || !dry(q) || world.roads.mouths.some((m) => rectContains(m, p.x, p.z))) return null;
      return ramps.some(({ at }) => at?.curve === n.curve && at.right > 0 && Math.abs(at.s - n.s) < 16) ? null : p;
    };
    // From corner to corner of the quay, so that no length of it cuts one short.
    const bends = Array.from({ length: c.n }, (_, i) => c.s[i]!).filter((at, i) => {
      const [p, q] = [c.dir((at || c.length) - 1e-3), c.dir(c.s[i]! + 1e-3)];
      return Math.abs(p.x * q.z - p.z * q.x) > 0.2;
    });
    if (!bends.length) bends.push(0);
    bends.forEach((from, i) => {
      const to = bends[i + 1] ?? bends[0]! + c.length;
      const n = Math.max(1, Math.round((to - from) / RAIL));
      for (let j = 0; j < n; j++) {
        const [s0, s1] = [from + ((to - from) * j) / n, from + ((to - from) * (j + 1)) / n];
        const mid = ((s0 + s1) / 2) % c.length;
        if (edge[c.s.findIndex((v) => v > mid) - 1] !== 'quay') continue;
        const [a, b] = [open(s0 % c.length), open(s1 % c.length)];
        if (a && b) out.rails.push([a, b]);
      }
    });
  });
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
  // A quay runs out from the promenade far past the bends of its kerb, by which a pattern would fan out: its slabs lie square
  // to the world instead, as the quays nearly do, with setts for a border where they begin and along the water.
  bool onQuay = d > ${DEEP.from.toFixed(1)};
  vec2 way = onQuay ? gp : vec2( a, d );
  vec3 sett = texture2D( uPromSett, way / 2.4 ).rgb;
  // Slabs across the way, 1.5 by 0.75 m in a running bond, each its own grey; a few newer, a few gone.
  vec2 p = way.yx / vec2( 1.5, 0.75 );
  p.x += 0.5 * mod( floor( p.y ), 2.0 );
  float tone = gHash( floor( p ) );
  vec3 col = mix( vec3( 0.215, 0.203, 0.185 ), vec3( 0.3, 0.284, 0.257 ), tone ) * ( 0.72 + 0.56 * grit.g ) * mix( 0.78, 1.1, n2 ) * mix( 0.85, 1.1, n3 );
  col = mix( col, col * 1.28, step( 0.95, tone ) );
  float joint = max( pmLine( p.x, 0.004 ), pmLine( p.y, 0.009 ) );
  col = mix( col, mix( vec3( 0.07, 0.065, 0.055 ), vec3( 0.06, 0.075, 0.03 ), smoothstep( 0.5, 0.7, n1 ) ), joint * 0.75 );
  // Concrete poured where the slabs were taken up for a pipe.
  vec2 cell = floor( way / vec2( 6.0, 4.5 ) );
  vec2 in6 = fract( way / vec2( 6.0, 4.5 ) );
  float fix = step( 0.93, gHash( cell + 31.0 ) ) * step( 0.12, in6.x ) * step( in6.x, 0.74 ) * step( 0.2, in6.y ) * step( in6.y, 0.66 );
  col = mix( col, vec3( 0.25, 0.24, 0.222 ) * ( 0.8 + 0.4 * broad.r ) * mix( 0.85, 1.1, n1 ), fix );
  // Bands of setts: across every 15 m, along both sides of the cycle path and at the foot of the sidewalk.
  float bands = max( step( abs( fract( a / 15.0 ) - 0.5 ), 0.025 ), max( step( d, 0.8 ), max( step( abs( d - 12.4 ), 0.32 ), step( abs( d - 6.7 ), 0.3 ) ) ) );
  if ( onQuay ) bands = max( step( d, ${(DEEP.from + 0.7).toFixed(1)} ), step( left, 1.8 ) );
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
  float edge = ( onQuay ? gp.x + gp.y : a ) / 1.8;
  vec3 granite = mix( vec3( 0.16, 0.155, 0.15 ), vec3( 0.225, 0.22, 0.21 ), gHash( vec2( floor( edge ), 7.0 ) ) ) * ( 0.7 + 0.6 * grit.g );
  granite = mix( granite, vec3( 0.075, 0.08, 0.05 ), smoothstep( 0.5, 0.75, n1 ) * ( 1.0 - smoothstep( 0.1, 0.8, left ) ) );
  col = mix( col, granite * ( 1.0 - 0.5 * pmLine( edge, 0.004 ) ), quay );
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

/** A low kerb of stone round a clockwise ring, w m wide outside it, from y0 to y1. */
export function rim(g: GeoBuilder, ring: readonly P[], w: number, y0: number, y1: number, c: RGB): void {
  const out = inset(Float64Array.from(ring.flatMap((p) => [p.x, p.z])), -w);
  ring.forEach((a, i) => {
    const j = (i + 1) % ring.length;
    const b = ring[j]!;
    const [ax, az, bx, bz] = [out[2 * i]!, out[2 * i + 1]!, out[2 * j]!, out[2 * j + 1]!];
    // A side too short for the turn at its ends has no face outside.
    if (Math.hypot(bx - ax, bz - az) > 1e-4) g.quad(bx, y0, bz, ax, y0, az, ax, y1, az, bx, y1, bz, UV, c);
    g.quad(a.x, y0, a.z, b.x, y0, b.z, b.x, y1, b.z, a.x, y1, a.z, UV, c);
    g.quad(a.x, y1, a.z, b.x, y1, b.z, bx, y1, bz, ax, y1, az, UV, c);
  });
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
  for (const { kind, strip: s, band } of panels) {
    const [a0, a1, d0, d1] = [band.from, band.to, band.near - SIDEWALK_W, band.far - SIDEWALK_W];
    const mid = s.at((a0 + a1) / 2, (d0 + d1) / 2);
    things.open(mid.x, mid.z);
    // A granite kerb round it, its top a hand wide.
    const st = band.line.stations(a0, a1);
    const ring = [...st.map((q) => s.at(q, d0)), ...[...st].reverse().map((q) => s.at(q, d1))];
    const tone = scaleRgb(GRANITE, 0.9 + 0.2 * rng.next());
    for (const g of [things.near, things.far]) rim(g, ring, 0.16, CURB_H - 0.02, CURB_H + (kind === 'tree' ? 0.24 : 0.11), tone);
    if (kind === 'tree') {
      const scheme = ROWS[Math.floor(rng.next() * ROWS.length)]!;
      const trees = view.world.layout.props.filter((q) => q.kind === 'tree' && band.contains(q.x, q.z));
      for (let a = a0 + 0.2; a < a1 - 0.1; a += 0.33) {
        if (Math.floor((a - a0) / 4.4) !== Math.floor((a - 0.33 - a0) / 4.4)) beds.open();
        for (let d = d0 + 0.2; d < d1 - 0.1; d += 0.33) {
          const { x, z } = s.at(a + rng.range(-0.05, 0.05), d + rng.range(-0.05, 0.05));
          if (rng.chance(0.1) || trees.some((q) => Math.hypot(q.x - x, q.z - z) < 0.75)) continue;
          const edge = Math.min(a - a0, a1 - a, d - d0, d1 - d);
          beds.plant(x, CURB_H + 0.06, z, scheme[edge < 0.75 ? 0 : 1]!, rng);
        }
      }
      continue;
    }
    // Clipped hedges down the side away from the sea, open in the middle.
    for (const [q0, q1] of [[a0 + 0.3, (a0 + a1) / 2 - 1.6], [(a0 + a1) / 2 + 1.6, a1 - 0.3]] as const) {
      beds.open();
      const run = band.line.stations(q0, q1).map((q) => s.at(q, d0 + 0.35));
      for (let k = 0; k + 1 < run.length; k++) if (Math.hypot(run[k + 1]!.x - run[k]!.x, run[k + 1]!.z - run[k]!.z) > 0.2) beds.hedge(run[k]!, run[k + 1]!, CURB_H + 0.02);
    }
  }
  for (const { strip: s, a, d } of racks) {
    const mid = s.at(a, d);
    things.open(mid.x, mid.z);
    for (let k = 0; k < 5; k++) {
      const at = (qa: number, y: number, qd: number): V => { const p = s.at(a - 2.4 + k * 1.2 + qa, d + qd); return [p.x, CURB_H + y, p.z]; };
      const pts = [at(0, 0, -0.38), at(0, 0.72, -0.38), at(0, 0.8, -0.28), at(0, 0.8, 0.28), at(0, 0.72, 0.38), at(0, 0, 0.38)];
      for (const g of [things.near, things.far]) for (let q = 1; q < pts.length; q++) bar(g, pts[q - 1]!, pts[q]!, 0.024, STEEL, g === things.near ? 6 : 3);
      if (rng.chance(0.6)) bicycle(things.near, (qa, y, qd) => at(qa + 0.12, y, qd + 0.1), rng.pick(BIKES));
    }
  }
  for (const [a, b] of rails) {
    things.open((a.x + b.x) / 2, (a.z + b.z) / 2);
    const at = (end: P, y: number): V => [end.x, CURB_H + y, end.z];
    for (const g of [things.near, things.far]) {
      const near = g === things.near;
      bar(g, at(a, 0), at(a, 1.06), 0.034, IRON, near ? 6 : 3);
      bar(g, at(a, 1.08), at(b, 1.08), 0.03, near ? [0.2, 0.13, 0.075] : IRON, near ? 6 : 3);
      for (const y of near ? [0.16, 0.38, 0.6, 0.82] : [0.5]) bar(g, at(a, y), at(b, y), near ? 0.009 : 0.012, IRON, near ? 4 : 3);
    }
  }
}
