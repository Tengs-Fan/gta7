// The parks' and the plaza's fountains: a moulded stone basin on a step, and in it two stone bowls (Hillcrest Green and
// Southgate Square), three bronze dolphins round a pillar (Azura Park) or a ring of bronze with jets round it (Civic
// Plaza). The water falls and rises in streaks that run with the wind's clock. All of it stands inside the layout's round
// collider (3.3 m) but for the step at its foot.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hashInts } from '../world/layout';

export type FountainKind = 'bowls' | 'dolphins' | 'ring';

/** The kind that stands at (x, z). */
export function fountainKind(zone: string): FountainKind {
  return zone === 'Civic Plaza' ? 'ring' : zone === 'Azura Park' ? 'dolphins' : 'bowls';
}

const WATER = 0.52;

/** Stone marked by its place: grain, lichen above and a dark tide line at the water, from the mesh's own coordinates. */
function stoneMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: 0xb9ad98, roughness: 0.82 });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vStone;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvStone = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vStone;
float gDamp = 0.0;
float fHash( vec3 p ) { return fract( sin( dot( p, vec3( 127.1, 311.7, 74.7 ) ) ) * 43758.5453 ); }
float fNoise( vec3 p ) {
  vec3 i = floor( p ); vec3 f = p - i; f *= f * ( 3.0 - 2.0 * f );
  vec2 e = vec2( 0.0, 1.0 );
  return mix( mix( mix( fHash( i ), fHash( i + e.yxx ), f.x ), mix( fHash( i + e.xyx ), fHash( i + e.yyx ), f.x ), f.y ),
    mix( mix( fHash( i + e.xxy ), fHash( i + e.yxy ), f.x ), mix( fHash( i + e.xyy ), fHash( i + 1.0 ), f.x ), f.y ), f.z );
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float big = fNoise( vStone * 1.7 );
  float mid = fNoise( vStone * 7.0 );
  float grain = fNoise( vStone * 60.0 );
  diffuseColor.rgb *= ( 0.72 + 0.34 * big ) * ( 0.84 + 0.26 * mid ) * ( 0.9 + 0.2 * grain );
  float streak = fNoise( vec3( atan( vStone.z, vStone.x ) * 14.0, vStone.y * 0.8, length( vStone.xz ) ) );
  gDamp = clamp( ( 1.0 - smoothstep( 0.0, 0.16, abs( vStone.y - ${WATER.toFixed(2)} ) ) ) * step( length( vStone.xz ), 3.02 ) + smoothstep( 0.5, 0.8, streak ) * 0.55, 0.0, 1.0 );
  diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.46, 0.47, 0.38 ), gDamp );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.2, 0.2, 0.11 ), smoothstep( 0.62, 0.8, mid * 0.6 + big * 0.5 ) * 0.4 );
}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 0.35, gDamp );');
  };
  mat.customProgramCacheKey = () => 'gta7-fountain-stone';
  return mat;
}

/** How the lamps under the water light what stands in the basin: a ring of them LAMPS_AT m out, shining up and in. */
const LAMPS_AT = 2.35;
const uplit = (at: string): string => `#include <emissivemap_fragment>
{
  float r = length( ${at}.xz );
  vec3 way = vec3( ${at}.xz / max( r, 0.01 ) * ( ${LAMPS_AT} - r ), 0.35 - ${at}.y ).xzy;
  float d2 = dot( way, way );
  float k = max( dot( normalize( vUpN ), way / sqrt( d2 ) ), 0.0 ) * 0.8 + 0.2;
  totalEmissiveRadiance += diffuseColor.rgb * vec3( 1.0, 0.95, 0.82 ) * uLampsOn * step( r, 2.93 ) * k * 1.5 / ( 0.7 + d2 );
}`;

function lightFromWater(mat: THREE.MeshStandardMaterial, lamps: { value: number }, at = 'vUp'): void {
  const before = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader, renderer) => {
    before.call(mat, shader, renderer);
    shader.uniforms.uLampsOn = lamps;
    const own = at === 'vUp';
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vUpN;${own ? '\nvarying vec3 vUp;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvUpN = normal;${own ? '\nvUp = position;' : ''}`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vUpN;\nuniform float uLampsOn;${own ? '\nvarying vec3 vUp;' : ''}`)
      .replace('#include <emissivemap_fragment>', uplit(at));
  };
  mat.customProgramCacheKey = () => `${key}-uplit-${at}`;
}

/** Falling or rising water: a sheet torn into streaks that run along v, thinning at both its ends. */
function streakMaterial(time: { value: number }, lamps: { value: number }): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: 0xe8f1f4, roughness: 0.18, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = time;
    shader.uniforms.uLampsOn = lamps;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vRun;\nvarying float vHigh;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRun = uv;\nvHigh = position.y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec2 vRun;
varying float vHigh;
uniform float uLampsOn;
uniform float uWindTime;
float rHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float rNoise( vec2 p ) { vec2 i = floor( p ); vec2 f = p - i; f *= f * ( 3.0 - 2.0 * f );
  return mix( mix( rHash( i ), rHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( rHash( i + vec2( 0.0, 1.0 ) ), rHash( i + 1.0 ), f.x ), f.y ); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec2 q = vec2( vRun.x * 9.0, vRun.y * 3.0 - uWindTime * 3.4 );
  float run = rNoise( q ) * 0.55 + rNoise( q * vec2( 2.7, 2.1 ) + 7.0 ) * 0.45;
  diffuseColor.a = 0.72 * smoothstep( 0.36 + 0.24 * vRun.y, 0.8, run ) * ( 1.0 - smoothstep( 0.85, 1.0, vRun.y ) );
}`)
      // Water that breaks the light carries it: bright at the lamps, dimmer as it climbs.
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3( 1.0, 0.96, 0.86 ) * uLampsOn * 0.75 * exp( -max( vHigh - 0.5, 0.0 ) * 0.75 );');
  };
  mat.customProgramCacheKey = () => 'gta7-fountain-streak';
  return mat;
}

/** The basin's water: dark tiles seen through it, rings running out from where the streams fall. */
function poolMaterial(time: { value: number }, lamps: { value: number }): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: 0x2b4a48, roughness: 0.07, metalness: 0 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = time;
    shader.uniforms.uLampsOn = lamps;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPool;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPool = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPool;\nuniform float uWindTime;\nuniform float uLampsOn;')
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec2 t = abs( fract( vPool.xz / 0.3 + 0.03 * sin( vPool.zx * 9.0 + uWindTime * 2.0 ) ) - 0.5 );
  float fade = 1.0 - smoothstep( 0.02, 0.12, fwidth( vPool.x ) + fwidth( vPool.z ) );
  diffuseColor.rgb *= 1.0 + 0.5 * fade * smoothstep( 0.44, 0.47, max( t.x, t.y ) );
  float froth = smoothstep( 0.55, 0.0, abs( length( vPool.xz ) - 1.45 ) ) * ( 0.5 + 0.5 * sin( vPool.x * 31.0 + uWindTime * 7.0 ) * sin( vPool.z * 27.0 - uWindTime * 6.0 ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.55, 0.62, 0.62 ), 0.35 * froth );
}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  // Twelve lamps on the basin's floor seen through moving water, and the tiles they light; the bowls glow from below.
  vec2 p = vPool.xz + 0.035 * sin( vPool.zx * 11.0 + uWindTime * vec2( 2.3, 1.9 ) );
  float r = length( p );
  float a = ( fract( atan( p.y, p.x ) / 0.5235988 ) - 0.5 ) * 0.5235988;
  float d = length( vec2( r * cos( a ) - ${LAMPS_AT}, r * sin( a ) ) );
  float basin = 1.0 - step( 0.7, vPool.y );
  float shine = 0.35 + 1.1 * exp( -d * d * 7.0 ) + 0.5 * exp( -d * 1.6 );
  float web = pow( 1.0 - abs( sin( p.x * 6.0 + sin( p.y * 5.0 + uWindTime * 1.3 ) * 1.2 ) * sin( p.y * 6.5 + sin( p.x * 4.0 - uWindTime * 1.1 ) * 1.2 ) ), 5.0 );
  vec3 glow = diffuseColor.rgb * vec3( 1.1, 1.5, 1.3 ) * mix( 0.8, shine * 2.6 + 1.6 * web, basin ) + basin * vec3( 1.5, 1.45, 1.2 ) * exp( -d * d * 160.0 );
  totalEmissiveRadiance += glow * uLampsOn;
}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  float r = length( vPool.xz );
  float a = atan( vPool.z, vPool.x );
  float w = cos( r * 21.0 - uWindTime * 6.0 + sin( a * 5.0 ) ) * 0.05 + sin( vPool.x * 13.0 + uWindTime * 3.1 ) * 0.025;
  float v = sin( vPool.z * 15.0 - uWindTime * 2.7 + r * 4.0 ) * 0.03;
  vec3 tilt = vec3( vPool.x / max( r, 0.05 ) * w + v, 0.0, vPool.z / max( r, 0.05 ) * w - v );
  normal = normalize( normal + ( viewMatrix * vec4( tilt, 0.0 ) ).xyz );
}`);
  };
  mat.customProgramCacheKey = () => 'gta7-fountain-pool';
  return mat;
}

const lathe = (pts: ReadonlyArray<readonly [number, number]>, n = 40): THREE.BufferGeometry => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), n);
const join = (parts: THREE.BufferGeometry[]): THREE.BufferGeometry => {
  const all = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of all) for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
  const out = mergeGeometries(all, false);
  if (!out) throw new Error('mergeGeometries failed');
  return out;
};

/** A stream from (r0, y0) out and down to (r1, y1) in a parabola, `wide` across: two crossed ribbons, v along it. */
function stream(a: number, r0: number, y0: number, r1: number, y1: number, rise: number, wide: number): THREE.BufferGeometry {
  const n = 10;
  const pos: number[] = [];
  const uv: number[] = [];
  const at = (t: number): [number, number] => [r0 + (r1 - r0) * t, y0 + (y1 - y0) * t * t + rise * 4 * t * (1 - t)];
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const seed = (hashInts(Math.round(a * 100), Math.round(r1 * 100)) % 97) + 0.5;
  for (const flat of [true, false]) {
    for (let i = 0; i < n; i++) {
      const [t0, t1] = [i / n, (i + 1) / n];
      const p = (t: number, side: number): number[] => {
        const [r, y] = at(t);
        const w = side * wide * (0.35 + 0.65 * t);
        return flat ? [c * r - s * w, y, s * r + c * w] : [c * r, y + w, s * r];
      };
      const quad = [[t0, -1], [t0, 1], [t1, 1], [t0, -1], [t1, 1], [t1, -1]] as const;
      for (const [t, side] of quad) {
        pos.push(...p(t, side));
        uv.push(seed + side * 0.12, t);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** Water falling round a rim of radius r from y0 to y1, spreading by `out`. */
function curtain(r: number, y0: number, y1: number, out: number): THREE.BufferGeometry {
  const pts = Array.from({ length: 7 }, (_, i): [number, number] => [r + out * Math.sqrt(i / 6), y0 + (y1 - y0) * (i / 6) ** 1.6]);
  const g = lathe(pts, 36);
  const uv = g.getAttribute('uv');
  // Lathe's u goes round once: streaks a hand wide.
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * Math.round(r * 9));
  return g;
}

/** A leaping dolphin, its body swept along an arc in the plane of `a`, tail in the pool, beak outwards. */
function dolphin(a: number): THREE.BufferGeometry {
  const [n, m] = [26, 14];
  // Half height at each point along the body, from the flukes' stalk to the beak.
  const girth = (t: number): number => {
    const body = 0.27 * Math.sin(Math.PI * Math.min(1, t ** 0.8 * 1.02)) ** 0.75;
    const beak = t > 0.88 ? 0.055 : 0;
    return Math.max(0.035, body * (t > 0.86 ? 1 - ((t - 0.86) / 0.14) ** 0.7 * 0.8 : 1), beak * (1 - (t - 0.88) / 0.2));
  };
  const spine = (t: number): THREE.Vector3 => {
    const e = -0.35 + t * 2.25;
    return new THREE.Vector3(0.62 + 0.95 - Math.cos(e) * 0.95, 0.75 + Math.sin(e) * 0.95 - 0.15 * t, 0);
  };
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = spine(t);
    const d = spine(Math.min(1, t + 0.01)).sub(spine(Math.max(0, t - 0.01))).normalize();
    const up = new THREE.Vector3(-d.y, d.x, 0);
    const g = girth(t);
    for (let k = 0; k < m; k++) {
      const q = (k / m) * Math.PI * 2;
      const o = up.clone().multiplyScalar(Math.cos(q) * g);
      pos.push(p.x + o.x, p.y + o.y, Math.sin(q) * g * 0.82);
      if (i < n) {
        const [v0, v1] = [i * m + k, i * m + ((k + 1) % m)];
        idx.push(v0, v0 + m, v1, v1, v0 + m, v1 + m);
      }
    }
  }
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  body.setIndex(idx);
  /** A fin of points in the plane through the spine at t, `side` turned out of it: thin, both faces. */
  const fin = (t: number, pts: ReadonlyArray<readonly [number, number]>, lean: number): THREE.BufferGeometry => {
    const p = spine(t);
    const d = spine(t + 0.02).sub(spine(t - 0.02)).normalize();
    const up = new THREE.Vector3(-d.y, d.x, 0);
    const out = up.clone().multiplyScalar(Math.cos(lean)).add(new THREE.Vector3(0, 0, Math.sin(lean)));
    const side = new THREE.Vector3().crossVectors(d, out).multiplyScalar(0.018);
    const v = pts.map(([u, w]) => p.clone().addScaledVector(d, u).addScaledVector(out, w));
    const mid = v.reduce((s, q) => s.add(q), new THREE.Vector3()).multiplyScalar(1 / v.length);
    const f: number[] = [];
    v.forEach((q, i) => {
      const r = v[(i + 1) % v.length]!;
      f.push(...mid.clone().add(side).toArray(), ...q.toArray(), ...r.toArray(), ...mid.clone().sub(side).toArray(), ...r.toArray(), ...q.toArray());
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(f, 3));
    return g;
  };
  const back = Math.PI * 0;
  const parts = [
    fin(0.5, [[0.16, 0.2], [-0.02, 0.36], [-0.13, 0.5], [-0.12, 0.34], [-0.13, 0.2]], back),
    fin(0.68, [[0.08, 0.12], [-0.08, 0.36], [-0.2, 0.46], [-0.14, 0.26], [-0.08, 0.12]], 2.1),
    fin(0.68, [[0.08, 0.12], [-0.08, 0.36], [-0.2, 0.46], [-0.14, 0.26], [-0.08, 0.12]], -2.1),
    fin(0.03, [[0.08, 0], [-0.1, 0.24], [-0.2, 0.36], [-0.17, 0.16], [-0.12, 0]], Math.PI / 2),
    fin(0.03, [[0.08, 0], [-0.1, 0.24], [-0.2, 0.36], [-0.17, 0.16], [-0.12, 0]], -Math.PI / 2),
  ];
  const all = [body, ...parts].map((g) => {
    g.computeVertexNormals();
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
    return g;
  });
  return join(all).rotateY(-a).scale(1.12, 1.12, 1.12);
}

/** The fountain at its foot's middle; `time` runs its water, `lamps` (0 to 1) its light under the water. */
export function buildFountain(kind: FountainKind, time: { value: number }, lamps: { value: number }): THREE.Group {
  const group = new THREE.Group();
  const stone = stoneMaterial();
  const bronze = new THREE.MeshStandardMaterial({ color: 0x6b8474, roughness: 0.5, metalness: 0.4 });
  lightFromWater(stone, lamps, 'vStone');
  // Up the outer face from its plinth, under a rounded coping, over it and down inside to just under the water.
  const cut = [lathe([[3.62, 0], [3.62, 0.1], [3.34, 0.1], [3.3, 0.16], [3.16, 0.22], [3.14, 0.46], [3.2, 0.52], [3.3, 0.55], [3.36, 0.6], [3.35, 0.68], [3.28, 0.72], [2.9, 0.72], [2.84, 0.68], [2.84, 0.6], [2.93, 0.56], [2.95, 0.3]], 56)];
  const still = (r: number, y: number, n: number) => new THREE.CircleGeometry(r, n).rotateX(-Math.PI / 2).translate(0, y, 0);
  const pools = [still(2.97, WATER, 48)];
  const solids: THREE.Mesh[] = [];
  const water: THREE.BufferGeometry[] = [];
  if (kind === 'bowls') {
    cut.push(
      lathe([[0.62, 0.3], [0.62, 0.75], [0.52, 0.8], [0.36, 0.9], [0.27, 1.15], [0.3, 1.35], [0.42, 1.45], [0.7, 1.52], [1.15, 1.66], [1.42, 1.86], [1.46, 1.93], [1.4, 1.96], [1.3, 1.88], [0.3, 1.82]], 44),
      lathe([[0.34, 1.8], [0.3, 1.95], [0.19, 2.05], [0.15, 2.3], [0.19, 2.46], [0.4, 2.54], [0.66, 2.68], [0.73, 2.8], [0.68, 2.82], [0.6, 2.76], [0.14, 2.74]], 32),
      lathe([[0.14, 2.7], [0.1, 2.88], [0.06, 2.95], [0.13, 3.05], [0.15, 3.16], [0.09, 3.28], [0.02, 3.42], [0, 3.46]], 20),
    );
    pools.push(still(1.36, 1.9, 32), still(0.64, 2.78, 32));
    water.push(curtain(1.46, 1.93, WATER, 0.16), curtain(0.73, 2.81, 1.9, 0.1));
    for (let k = 0; k < 8; k++) water.push(stream((k / 8) * Math.PI * 2, 0.04, 3.4, 0.5, 2.8, 0.22, 0.03));
  } else if (kind === 'dolphins') {
    cut.push(lathe([[0.95, 0.3], [0.9, 0.62], [0.7, 0.74], [0.42, 0.86], [0.34, 1.2], [0.3, 1.9], [0.38, 2.02], [0.62, 2.1], [0.8, 2.26], [0.78, 2.31], [0.66, 2.26], [0, 2.24]], 36));
    lightFromWater(bronze, lamps);
    solids.push(new THREE.Mesh(join([0, 1, 2].map((k) => dolphin((k / 3) * Math.PI * 2 + 0.5))), bronze));
    water.push(curtain(0.8, 2.3, WATER, 0.14));
    for (let k = 0; k < 6; k++) water.push(stream((k / 6) * Math.PI * 2, 0.02, 2.28, 0.4, 2.28, 0.95, 0.045));
    for (let k = 0; k < 12; k++) water.push(stream((k / 12) * Math.PI * 2 + 0.2, 2.72, WATER, 1.5, WATER, 0.62, 0.03));
  } else {
    cut.push(lathe([[0.9, 0.3], [0.9, 0.78], [0.86, 0.82], [0, 0.82]], 6));
    // A Moebius-like band of bronze: a ring that turns half over once round.
    const [n, m] = [96, 4];
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= n; i++) {
      const [e, twist] = [(i / n) * Math.PI * 2, (i / n) * Math.PI];
      for (let k = 0; k < m; k++) {
        const [u, v] = [[-0.3, -0.045], [0.3, -0.045], [0.3, 0.045], [-0.3, 0.045]][k]! as [number, number];
        const [o, z] = [u * Math.cos(twist) - v * Math.sin(twist), u * Math.sin(twist) + v * Math.cos(twist)];
        pos.push(Math.cos(e - Math.PI / 2) * (1.05 + z), 2.13 + Math.sin(e - Math.PI / 2) * (1.05 + z), o);
        if (i < n) {
          const [a, b] = [i * m + k, i * m + ((k + 1) % m)];
          idx.push(a, b, a + m, b, b + m, a + m);
        }
      }
    }
    let band: THREE.BufferGeometry = new THREE.BufferGeometry();
    band.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    band.setIndex(idx);
    band = band.toNonIndexed();
    band.computeVertexNormals();
    const polished = bronze.clone();
    polished.color.setHex(0xa3a6a6);
    polished.roughness = 0.28;
    polished.side = THREE.DoubleSide;
    lightFromWater(polished, lamps);
    solids.push(new THREE.Mesh(band.rotateY(0.6), polished));
    for (let k = 0; k < 20; k++) water.push(stream((k / 20) * Math.PI * 2, 2.6, WATER, 1.15, WATER, 1.15, 0.035));
  }
  // One mesh to a material.
  const basin = new THREE.Mesh(join(cut), stone);
  basin.name = 'fountainBasin';
  const pool = new THREE.Mesh(join(pools), poolMaterial(time, lamps));
  pool.name = 'fountain-pool';
  for (const o of [basin, pool, ...solids]) {
    o.castShadow = o !== pool;
    o.receiveShadow = true;
    group.add(o);
  }
  const falls = new THREE.Mesh(join(water), streakMaterial(time, lamps));
  falls.name = 'fountain-water';
  falls.receiveShadow = true;
  group.add(falls);
  return group;
}
