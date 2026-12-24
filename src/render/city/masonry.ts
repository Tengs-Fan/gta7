// What old stone buildings are made of (cemetery.ts): walls pierced by pointed windows, dressed surrounds, quoins and copings,
// and the look of cut stone that has stood outside for a century, which the headstones wear too (props.ts).

import * as THREE from 'three';
import { landScan } from '../country/land';
import { face, type V } from '../country/parts';
import { scaleRgb, type GeoBuilder, type RGB } from '../geo';

/** A wall's own axes: u to the right along it as one looks at it, y up, d out of it. */
export interface WallFrame {
  at(u: number, y: number, d: number): V;
  /** The way it faces. */
  out: V;
  /** The way u runs. */
  along: V;
}

export function wallFrame(x: number, z: number, nx: number, nz: number): WallFrame {
  return { at: (u, y, d) => [x + nz * u + nx * d, y, z - nx * u + nz * d], out: [nx, 0, nz], along: [nz, 0, -nx] };
}

/** A pointed opening: its middle, half its width, its sill and where its arch springs. The arch is as high as it is wide by 0.87. */
export interface Lancet {
  u: number;
  half: number;
  sill: number;
  spring: number;
}

const ARC = 6;

/** The opening's edge from its left foot over the point to its right foot, `grow` m outside it. */
export function lancetEdge(o: Lancet, grow = 0): Array<readonly [number, number]> {
  const r = 2 * o.half + grow;
  const end = Math.acos(o.half / r);
  const left: Array<readonly [number, number]> = [[-o.half - grow, o.sill]];
  for (let i = 0; i <= ARC; i++) left.push([o.half - r * Math.cos((end * i) / ARC), o.spring + r * Math.sin((end * i) / ARC)]);
  return [...left, ...left.slice(0, -1).reverse().map(([u, y]) => [-u, y] as const)].map(([u, y]) => [o.u + u, y] as const);
}

/** No joints: a dressed face in one piece (weathered() draws ashlar where the uv runs on). */
const PLAIN = [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5] as const;
/** Ashlar blocks, m. */
const BLOCK = [1.05, 0.46] as const;

/** Uvs from metres along and up a roof, in slates; weathered() knows them from ashlar by where they lie. */
export const slateUv = (...m: number[]): number[] => m.map((v, i) => (i % 2 ? SLATE_V + v / 0.2 : v / 0.27));
const SLATE_V = 64;

/** A wall from u0 to u1 and y0 to top(u), which may bend at u = 0, with its openings left out. `tile`: metres a repeat of its scan. */
export function pierced(g: GeoBuilder, f: WallFrame, u0: number, u1: number, y0: number, top: (u: number) => number, openings: readonly Lancet[], tile: number, color: RGB): void {
  const strip = (a: number, ya: number, b: number, yb: number, ta: number, tb: number) => {
    if (b - a < 1e-4) return;
    face(g, f.at(a, ya, 0), f.at(b, yb, 0), f.at(b, tb, 0), f.at(a, ta, 0), f.out, color, [a / tile, ya / tile, b / tile, yb / tile, b / tile, tb / tile, a / tile, ta / tile]);
  };
  const solid = (a: number, b: number) => {
    for (const [p, q] of a < 0 && b > 0 ? [[a, 0], [0, b]] as const : [[a, b]] as const) strip(p, y0, q, y0, top(p), top(q));
  };
  let at = u0;
  for (const o of [...openings].sort((p, q) => p.u - q.u)) {
    solid(at, o.u - o.half);
    at = o.u + o.half;
    if (o.sill > y0) strip(o.u - o.half, y0, at, y0, o.sill, o.sill);
    const edge = lancetEdge(o);
    for (let i = 1; i < edge.length; i++) strip(edge[i - 1]![0], edge[i - 1]![1], edge[i]![0], edge[i]![1], top(edge[i - 1]![0]), top(edge[i]![0]));
  }
  solid(at, u1);
}

/** The opening's sides, `deep` m into the wall, in dressed stone, a moulding `wide` m round it that stands `proud`, and a sill. */
export function surround(g: GeoBuilder, f: WallFrame, o: Lancet, deep: number, wide: number, proud: number, color: RGB, sill = true): void {
  const [a, b] = [lancetEdge(o), lancetEdge(o, wide)];
  const mid = f.at(o.u, o.spring, 0);
  const inwards = (p: V): V => [mid[0] - p[0], mid[1] - p[1], mid[2] - p[2]];
  const outwards = (p: V): V => [p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]];
  for (let i = 1; i < a.length; i++) {
    const [p, q, P, Q] = [a[i - 1]!, a[i]!, b[i - 1]!, b[i]!];
    const tone = scaleRgb(color, 0.92 + 0.08 * ((i * 7) % 3));
    face(g, f.at(...p, proud), f.at(...q, proud), f.at(...Q, proud), f.at(...P, proud), f.out, tone, PLAIN);
    face(g, f.at(...p, proud), f.at(...q, proud), f.at(...q, -deep), f.at(...p, -deep), inwards(f.at(...p, 0)), scaleRgb(tone, 0.9), PLAIN);
    if (proud > 0) face(g, f.at(...P, proud), f.at(...Q, proud), f.at(...Q, 0), f.at(...P, 0), outwards(f.at(...P, 0)), tone, PLAIN);
  }
  if (!sill) return;
  const [l, r] = [o.u - o.half - wide - 0.06, o.u + o.half + wide + 0.06];
  slab(g, f, l, r, o.sill - 0.2, o.sill, -0.02, proud + 0.07, color);
  // Sloped to shed the rain.
  face(g, f.at(o.u - o.half, o.sill, proud), f.at(o.u + o.half, o.sill, proud), f.at(o.u + o.half, o.sill + 0.12, -deep), f.at(o.u - o.half, o.sill + 0.12, -deep), [0, 1, 0], scaleRgb(color, 0.85), PLAIN);
}

/** What fills the opening, `deep` m into the wall: uv by (u, y) as `uv` gives it. */
export function infill(g: GeoBuilder, f: WallFrame, o: Lancet, deep: number, color: RGB, uv: (u: number, y: number) => readonly [number, number]): void {
  const edge = lancetEdge(o);
  const n = edge.length;
  for (let i = 0; i < (n - 1) / 2; i++) {
    const [p, q, Q, P] = [edge[i]!, edge[i + 1]!, edge[n - 2 - i]!, edge[n - 1 - i]!];
    if (q[1] - p[1] < 1e-4) continue;
    face(g, f.at(...p, -deep), f.at(...P, -deep), f.at(...Q, -deep), f.at(...q, -deep), f.out, color, [...uv(...p), ...uv(...P), ...uv(...Q), ...uv(...q)]);
  }
}

/** A block of dressed stone on the wall, from d0 to d1 out of it; `jointed` lays it in ashlar. */
export function slab(g: GeoBuilder, f: WallFrame, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, color: RGB, jointed = false): void {
  const uv = (a: number, b: number): readonly number[] => (jointed ? [a / BLOCK[0], y0 / BLOCK[1], b / BLOCK[0], y0 / BLOCK[1], b / BLOCK[0], y1 / BLOCK[1], a / BLOCK[0], y1 / BLOCK[1]] : PLAIN);
  const [x, , z] = f.along;
  face(g, f.at(u0, y0, d1), f.at(u1, y0, d1), f.at(u1, y1, d1), f.at(u0, y1, d1), f.out, color, uv(u0, u1));
  face(g, f.at(u0, y0, d0), f.at(u0, y0, d1), f.at(u0, y1, d1), f.at(u0, y1, d0), [-x, 0, -z], color, uv(d0, d1));
  face(g, f.at(u1, y0, d1), f.at(u1, y0, d0), f.at(u1, y1, d0), f.at(u1, y1, d1), [x, 0, z], color, uv(d1, d0));
  face(g, f.at(u0, y1, d0), f.at(u1, y1, d0), f.at(u1, y1, d1), f.at(u0, y1, d1), [0, 1, 0], color, PLAIN);
  if (y0 > 0.3) face(g, f.at(u0, y0, d0), f.at(u1, y0, d0), f.at(u1, y0, d1), f.at(u0, y0, d1), [0, -1, 0], scaleRgb(color, 0.8), PLAIN);
}

/** A coping laid on a slope from (ua, ya) up to (ub, yb), `thick` m, from d0 to d1. */
export function raking(g: GeoBuilder, f: WallFrame, ua: number, ya: number, ub: number, yb: number, thick: number, d0: number, d1: number, color: RGB): void {
  const joints = Math.hypot(ub - ua, yb - ya) / 0.9;
  const uv = [0, 0.5, joints, 0.5, joints, 0.5, 0, 0.5];
  face(g, f.at(ua, ya + thick, d0), f.at(ub, yb + thick, d0), f.at(ub, yb + thick, d1), f.at(ua, ya + thick, d1), [0, 1, 0], color, uv);
  face(g, f.at(ua, ya, d0), f.at(ub, yb, d0), f.at(ub, yb, d1), f.at(ua, ya, d1), [0, -1, 0], scaleRgb(color, 0.8), uv);
  for (const [d, s] of [[d0, -1], [d1, 1]] as const) face(g, f.at(ua, ya, d), f.at(ub, yb, d), f.at(ub, yb + thick, d), f.at(ua, ya + thick, d), [f.out[0] * s, 0, f.out[2] * s], color, uv);
  const s = Math.sign(ua - ub);
  face(g, f.at(ua, ya, d0), f.at(ua, ya, d1), f.at(ua, ya + thick, d1), f.at(ua, ya + thick, d0), [f.along[0] * s, 0, f.along[2] * s], color, PLAIN);
}

/** A triangle facing `toward`, in one piece. */
export function facet(g: GeoBuilder, a: V, b: V, c: V, toward: V, color: RGB, uv: readonly number[] = [0.5, 0.5, 0.5, 0.5, 0.5, 0.5]): void {
  const n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
  if (n[0]! * toward[0] + n[1]! * toward[1] + n[2]! * toward[2] >= 0) g.tri(...a, ...b, ...c, uv, color);
  else g.tri(...c, ...b, ...a, [uv[4]!, uv[5]!, uv[2]!, uv[3]!, uv[0]!, uv[1]!], color);
}

/** A square block at a post's head or foot, and over it a low pyramid. */
export function capStone(g: GeoBuilder, x: number, y: number, z: number, half: number, thick: number, rise: number, color: RGB): void {
  slab(g, wallFrame(x, z, 0, 1), -half, half, y, y + thick, -half, half, color);
  const c: V[] = [[x - half, y + thick, z - half], [x + half, y + thick, z - half], [x + half, y + thick, z + half], [x - half, y + thick, z + half]];
  c.forEach((p, i) => {
    const q = c[(i + 1) % 4]!;
    facet(g, p, q, [x, y + thick + rise, z], [(p[0] + q[0]) / 2 - x, 0.3, (p[2] + q[2]) / 2 - z], color);
  });
}

/** A round shaft, or a stage of one, from radius r0 at y0 to r1 at y1. */
export function drum(g: GeoBuilder, x: number, z: number, r0: number, r1: number, y0: number, y1: number, n: number, color: RGB): void {
  const at = (k: number, r: number, y: number): V => [x + Math.cos((k / n) * Math.PI * 2) * r, y, z + Math.sin((k / n) * Math.PI * 2) * r];
  for (let k = 0; k < n; k++) {
    const mid = at(k + 0.5, 1, 0);
    face(g, at(k, r0, y0), at(k + 1, r0, y0), at(k + 1, r1, y1), at(k, r1, y1), [mid[0] - x, r0 - r1, mid[2] - z], color, PLAIN);
  }
}

/** Alternate long and short stones up the corner at (x, z) of a building that lies the way (sx, sz) of it. */
export function quoins(g: GeoBuilder, x: number, z: number, sx: number, sz: number, y0: number, y1: number, color: RGB): void {
  const f = wallFrame(x, z, 0, 1);
  const n = Math.round((y1 - y0) / 0.36);
  for (let i = 0; i < n; i++) {
    const [a, b] = i % 2 ? [0.62, 0.34] : [0.34, 0.62];
    const [u, d] = [[-0.025 * sx, a * sx].sort((p, q) => p - q), [-0.025 * sz, b * sz].sort((p, q) => p - q)] as [[number, number], [number, number]];
    slab(g, f, u[0], u[1], y0 + ((y1 - y0) * i) / n + 0.008, y0 + ((y1 - y0) * (i + 1)) / n - 0.008, d[0], d[1], scaleRgb(color, 0.86 + 0.07 * ((i * 5) % 4)));
  }
}

const VERTEX = /* glsl */ `#include <begin_vertex>
{
  vec4 at = vec4( transformed, 1.0 );
  vec3 up = objectNormal;
#ifdef USE_INSTANCING
  at = instanceMatrix * at;
  up = mat3( instanceMatrix ) * up;
#endif
  vOldAt = ( modelMatrix * at ).xyz;
  vOldUp = up;
  vCut = uv;
}`;

const OLD = /* glsl */ `#include <color_fragment>
{
  vec3 n = abs( normalize( vOldUp ) );
  vec2 k = n.y > 0.6 ? vOldAt.xz : n.x > n.z ? vOldAt.zy : vOldAt.xy;
  // At a level of our own: the runs are drawn out eleven times, which the card would filter in as many steps as it is allowed.
  vec2 kw = fwidth( k );
  float level = 0.5 * log2( max( kw.x * kw.y, 1e-12 ) ) + log2( float( textureSize( uOldScan, 0 ).x ) );
  vec3 fine = textureLod( uOldScan, k * 1.7, level + 0.77 ).rgb;
  vec3 mid = textureLod( uOldScan, k.yx * 0.43 + 0.37, level - 1.22 ).rgb;
  float wall = 1.0 - smoothstep( 0.4, 0.8, n.y );
  // Patches metres across, by sum: a third read of the scan would show no more.
  float broad = 0.5 + 0.11 * ( sin( k.x * 0.9 + 1.7 * sin( k.y * 0.53 + 0.4 ) ) + sin( k.y * 1.27 + 1.3 * sin( k.x * 0.41 + 2.0 ) ) );
  // Joints of ashlar, every block of its own bed.
  vec2 q = vCut;
  float course = floor( q.y );
  q.x += 0.5 * mod( course, 2.0 );
  vec2 w = max( fwidth( vCut ), 1e-5 );
  vec2 line = OLD_JOINTS * ( 1.0 - smoothstep( vec2( 0.004, 0.009 ), vec2( 0.004, 0.009 ) + w, abs( fract( q + 0.5 ) - 0.5 ) ) ) * min( vec2( 1.0 ), vec2( 0.008, 0.018 ) / w + 0.06 );
  // Slates hang over one another: a shadow under each course, and no two of one stone.
  float slate = step( ${(SLATE_V / 2).toFixed(1)}, vCut.y );
  float under = slate * min( 1.0, 0.35 / max( w.y, 0.35 ) );
  float bed = fract( sin( dot( vec2( floor( q.x ), course ), vec2( 12.99, 78.23 ) ) ) * 43758.5 );
  float age = OLD_AGE;
  diffuseColor.rgb *= mix( 1.0, ( 0.55 + 0.9 * fine.g ) * ( 0.72 + 0.56 * mid.g ) * ( 0.6 + 0.8 * broad ) * ( 0.88 + 0.24 * bed ), age );
  // Where the rain runs it is black with soot and algae, where it never comes pale.
  float run = textureLod( uOldScan, vec2( k.x * 0.31, k.y * 0.028 ), level - 1.69 ).g * 0.7 + 0.3 * mid.g;
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.075, 0.074, 0.062 ), age * wall * 0.42 * smoothstep( 0.5, 0.74, run ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.12, 0.118, 0.09 ), age * ( 1.0 - wall ) * 0.55 * smoothstep( 0.4, 0.6, mid.r ) );
  // Lichen: grey-green rosettes, a few of them orange.
  float spots = smoothstep( 0.6, 0.68, mid.b * 0.5 + fine.b * 0.5 + 0.1 * ( 1.0 - wall ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, broad > 0.56 ? vec3( 0.36, 0.23, 0.07 ) : vec3( 0.36, 0.38, 0.28 ), age * spots * 0.6 );
  // Green at the foot, where the mower throws the grass.
  float foot = exp( -max( vOldAt.y - 0.15, 0.0 ) * 5.0 ) * ( 0.35 + 0.9 * mid.g );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.06, 0.066, 0.032 ), min( age, 0.8 ) * clamp( foot, 0.0, 0.5 ) );
  diffuseColor.rgb *= 1.0 - 0.42 * max( line.x, line.y ) - 0.4 * under * smoothstep( 0.72, 1.0, fract( q.y ) );
  diffuseColor.rgb *= 1.0 + under * ( bed - 0.5 ) * 0.7;
}`;

/** Cut stone that has weathered: vertex-coloured, lichen, soot and damp by where it stands, joints where its uv runs on (`joints`). `age` 0 to 1. */
export function weathered(age: number, roughness = 0.9, joints = true): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uOldScan = { value: landScan() };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOldAt;\nvarying vec3 vOldUp;\nvarying vec2 vCut;').replace('#include <begin_vertex>', VERTEX);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vOldAt;\nvarying vec3 vOldUp;\nvarying vec2 vCut;\nuniform sampler2D uOldScan;\n#define OLD_AGE ${age.toFixed(3)}\n#define OLD_JOINTS ${joints ? '1.0' : '0.0'}`)
      .replace('#include <color_fragment>', OLD);
  };
  mat.customProgramCacheKey = () => `gta7-old-stone-${age}-${joints}`;
  return mat;
}
