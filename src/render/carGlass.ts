// The windows of a damaged car, pane by pane: cracks running out from where the blow landed, a tempered side or rear pane
// crazed all over, then a hole that leaves only teeth in the frame. The windscreen is laminated: it cracks and sags and
// gives way last. Which panes, and how badly, follows from the car's dents and condition alone.

import * as THREE from 'three';
import type { Vehicle } from '../sim/entities';

/** The most panes told apart on one car (a bus's others share theirs). */
export const PANES = 16;

/** One pane: its middle, its half sizes, and which way it faces. */
interface Pane {
  readonly at: THREE.Vector3;
  readonly half: THREE.Vector3;
  readonly front: boolean;
}

const known = new WeakMap<THREE.BufferAttribute | THREE.InterleavedBufferAttribute, readonly Pane[]>();

/** The panes of a glass geometry marked by markPanes (or a dented copy of it). */
export function panesOf(g: THREE.BufferGeometry): readonly Pane[] {
  const a = g.getAttribute('aPane');
  return (a && known.get(a)) || [];
}

/**
 * Gives the glass `g` its `aPane`: the pane each corner belongs to (from 1; pieces that touch are one pane) and how far
 * from its frame it is.
 */
export function markPanes(g: THREE.BufferGeometry): void {
  if (g.getAttribute('aPane') || g.index) return;
  const p = g.getAttribute('position');
  const n = p.count;
  const ids = new Map<string, number>();
  const corner = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(p.getX(i) * 500)},${Math.round(p.getY(i) * 500)},${Math.round(p.getZ(i) * 500)}`;
    let c = ids.get(k);
    if (c === undefined) ids.set(k, (c = ids.size));
    corner[i] = c;
  }
  const up = Uint32Array.from({ length: ids.size }, (_, i) => i);
  const root = (i: number): number => {
    while (up[i] !== i) i = up[i] = up[up[i]!]!;
    return i;
  };
  const edges = new Map<string, number>();
  const edge = (a: number, b: number): string => (a < b ? `${a}|${b}` : `${b}|${a}`);
  for (let i = 0; i < n; i += 3) {
    for (let e = 0; e < 3; e++) {
      const [a, b] = [corner[i + e]!, corner[i + ((e + 1) % 3)]!];
      up[root(a)] = root(b);
      edges.set(edge(a, b), (edges.get(edge(a, b)) ?? 0) + 1);
    }
  }
  const [a, b, c, d, u] = Array.from({ length: 5 }, () => new THREE.Vector3());
  interface Piece { area: number; normal: THREE.Vector3; box: THREE.Box3; rims: number[] }
  const pieces = new Map<number, Piece>();
  for (let i = 0; i < n; i += 3) {
    const r = root(corner[i]!);
    let q = pieces.get(r);
    if (!q) pieces.set(r, (q = { area: 0, normal: new THREE.Vector3(), box: new THREE.Box3(), rims: [] }));
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    for (const v of [a, b, c]) q.box.expandByPoint(v);
    d.crossVectors(b.clone().sub(a), c.clone().sub(a));
    q.normal.add(d);
    q.area += d.length();
    for (let e = 0; e < 3; e++) {
      const [j, k] = [i + e, i + ((e + 1) % 3)];
      if (edges.get(edge(corner[j]!, corner[k]!)) === 1) q.rims.push(j, k);
    }
  }
  const order = [...pieces.entries()].sort((x, y) => y[1].area - x[1].area);
  const panes: Pane[] = [];
  const number = new Map<number, number>();
  for (const [r, q] of order) {
    const at = q.box.getCenter(new THREE.Vector3());
    if (panes.length < PANES) {
      const m = q.normal.normalize();
      number.set(r, panes.length + 1);
      panes.push({ at, half: q.box.getSize(new THREE.Vector3()).multiplyScalar(0.5), front: m.z > 0.25 && Math.abs(m.x) < 0.6 });
    } else number.set(r, 1 + panes.reduce((best, s, i) => (s.at.distanceToSquared(at) < panes[best]!.at.distanceToSquared(at) ? i : best), 0));
  }
  const out = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const r = root(corner[i]!);
    const rims = pieces.get(r)!.rims;
    a.fromBufferAttribute(p, i);
    let near = Infinity;
    for (let k = 0; k < rims.length && near > 0; k += 2) {
      b.fromBufferAttribute(p, rims[k]!);
      c.fromBufferAttribute(p, rims[k + 1]!).sub(b);
      const t = Math.min(1, Math.max(0, u.subVectors(a, b).dot(c) / Math.max(1e-9, c.lengthSq())));
      near = Math.min(near, a.distanceTo(b.addScaledVector(c, t)));
    }
    out[i * 2] = number.get(r)!;
    out[i * 2 + 1] = near === Infinity ? 0 : near;
  }
  const attr = new THREE.BufferAttribute(out, 2);
  known.set(attr, panes);
  g.setAttribute('aPane', attr);
}

/** From here on a tempered pane starts to fall out, and a windscreen. */
const TEMPERED = 0.5;
const LAMINATED = 0.8;

function own(id: number, k: number): number {
  return (Math.imul((id * 31 + k) ^ 0x51ed270b, 0x9e3779b1) >>> 16) / 65536;
}

/**
 * Writes how `v`'s panes stand into `hits` (from index 1: the blow's place, and how broken 0..1, below 0 for the
 * windscreen) and returns how many have fallen out, or -1 when every one is whole.
 */
export function breakPanes(v: Vehicle, panes: readonly Pane[], hits: readonly THREE.Vector4[]): number {
  let out = 0;
  let any = false;
  for (let i = 0; i < panes.length; i++) {
    const p = panes[i]!;
    const hit = hits[i + 1]!;
    // As its condition fails a car loses one pane after another, the windscreen among the last.
    const from = 0.55 - 0.4 * (p.front ? 0.45 : own(v.id, i));
    let bad = v.condition < from ? 0.2 + (from - v.condition) * 2.2 : 0;
    hit.set(p.at.x + (own(v.id, i + 20) - 0.5) * p.half.x, p.at.y + (own(v.id, i + 40) - 0.5) * p.half.y, p.at.z + (own(v.id, i + 60) - 0.5) * p.half.z, 0);
    for (const d of v.dents) {
      const roof = d.nx === 0 && d.nz === 0;
      const gap = Math.hypot(Math.max(0, Math.abs(d.lx - p.at.x) - p.half.x), Math.max(0, Math.abs(d.lz - p.at.z) - p.half.z));
      const reach = roof ? 1 : Math.abs(p.half.x) > p.half.z ? 2.2 : 1.3;
      const k = Math.max(0, d.depth - 0.1) * (roof ? 3.5 : 5.5) * Math.max(0, 1 - gap / reach);
      if (k <= bad) continue;
      bad = k;
      hit.x = p.at.x + THREE.MathUtils.clamp(d.lx - p.at.x, -p.half.x * 0.8, p.half.x * 0.8);
      hit.y = p.at.y + (roof ? 0.6 : -0.45) * p.half.y;
      hit.z = p.at.z + THREE.MathUtils.clamp(d.lz - p.at.z, -p.half.z * 0.8, p.half.z * 0.8);
    }
    bad = Math.min(1, bad);
    if (bad < 0.05) bad = 0;
    if (bad > 0) any = true;
    if (bad > (p.front ? LAMINATED : TEMPERED)) out++;
    hit.w = p.front ? -bad : bad;
  }
  return any ? out : -1;
}

export const PANE_VERTEX = {
  pars: 'attribute vec2 aPane;\nvarying vec2 vPane;\nvarying vec3 vPaneAt;\nvarying vec3 vPaneN;',
  position: 'vPane = aPane;\nvPaneAt = position;\nvPaneN = normal;',
} as const;

export const PANE_PARS = `
uniform vec4 paneHit[ ${PANES + 1} ];
varying vec2 vPane;
varying vec3 vPaneAt;
varying vec3 vPaneN;
float paneHash( vec2 p ) { vec3 q = fract( p.xyx * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float paneNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  return mix( mix( paneHash( i ), paneHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( paneHash( i + vec2( 0.0, 1.0 ) ), paneHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
// How near p is to the edge of the piece of a crazed pane it is on (0 at the edge).
float paneCell( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  float a = 8.0;
  float b = 8.0;
  for ( int y = -1; y <= 1; y++ ) for ( int x = -1; x <= 1; x++ ) {
    vec2 g = vec2( float( x ), float( y ) );
    float d = length( g + vec2( paneHash( i + g ), paneHash( i + g + 17.0 ) ) - f );
    if ( d < a ) { b = a; a = d; } else if ( d < b ) b = d;
  }
  return b - a;
}`;

/** After the glass's colour: white lines where it is cracked, nothing where it fell out. `paneWhite`: how white it is here. */
export const PANE_FRAGMENT = `
float paneWhite = 0.0;
{
  vec4 hit = paneHit[ clamp( int( vPane.x + 0.5 ), 0, ${PANES} ) ];
  float bad = abs( hit.w );
  // (Out to the frame: its door hangs open or is gone.)
  if ( bad > 1.5 ) discard;
  if ( bad > 0.0 ) {
    vec3 off = vPaneAt - hit.xyz;
    // Project along the rake of the screen. Using the signed distance from the impact
    // jumped across a horizontal seam whenever the impact lay off the curved glass.
    vec2 slope = normalize( vec2( abs( vPaneN.z ), -sign( vPaneN.z ) * vPaneN.y ) + vec2( 1e-5, 0.0 ) );
    vec2 q = abs( vPaneN.x ) > abs( vPaneN.z ) ? off.zy : vec2( off.x, dot( off.yz, slope ) );
    float r = length( q );
    float px = max( fwidth( q.x ) + fwidth( q.y ), 1e-4 ) * 0.6;
    float bend = ( paneNoise( q * 14.0 ) - 0.5 ) * 0.9;
    float turn = ( atan( q.y, q.x ) / 6.2831853 + 0.5 ) * 17.0 + bend * smoothstep( 0.0, 0.3, r );
    float spoke = floor( turn );
    // A line's width on the glass (m), held to a pixel at least but paler for it.
    float thin = 0.0018 + px;
    float pale = min( 1.0, 0.006 / thin );
    float reach = ( 0.12 + 1.5 * bad ) * ( 0.45 + 0.55 * paneHash( vec2( spoke, hit.x * 7.0 ) ) );
    float ray = ( 1.0 - smoothstep( 0.0, thin, ( 0.5 - abs( fract( turn ) - 0.5 ) ) * r * 0.37 ) ) * ( 1.0 - smoothstep( reach * 0.8, reach, r ) );
    float ringAt = r * 9.0 + paneHash( vec2( spoke, 3.0 ) ) * 0.8 + bend * 0.5;
    float ring = ( 1.0 - smoothstep( 0.0, thin * 9.0, abs( fract( ringAt ) - 0.5 ) ) ) * step( paneHash( vec2( spoke, floor( ringAt ) ) ), 0.75 ) * ( 1.0 - smoothstep( reach * 0.3, reach * 0.6, r ) );
    paneWhite = max( ray, ring ) * pale * 0.85;
    paneWhite = max( paneWhite, 0.75 * ( 1.0 - smoothstep( 0.02, 0.05 + 0.1 * bad, r + 0.03 * bend ) ) );
    float ragged = paneNoise( q * 11.0 ) * 0.6 + paneNoise( q * 31.0 ) * 0.4;
    if ( hit.w < 0.0 ) {
      // Laminated: a haze of splinters round the blow, and at the last a hole torn in the sheet.
      paneWhite = max( paneWhite, 0.35 * smoothstep( 0.35, 0.9, bad ) * ( 1.0 - smoothstep( 0.1, 0.7, r ) ) );
      if ( bad > ${LAMINATED.toFixed(2)} && r < ( bad - ${LAMINATED.toFixed(2)} ) * 3.0 * ( 0.6 + 0.8 * ragged ) + 0.05 ) discard;
    } else {
      // Tempered: crazed all over at once, then out of the frame but for its teeth.
      float craze = smoothstep( 0.22, 0.3, bad );
      // A fine network near the blow, larger shards further away. Once the cells
      // are smaller than two pixels blend into a faint, mottled frost.
      float cellPx = px * 21.0;
      float edge = 1.0 - smoothstep( 0.015, 0.08 + cellPx, paneCell( q * 21.0 ) );
      float detail = ( 1.0 - smoothstep( 0.2, 0.52, cellPx ) ) / ( 1.0 + 8.0 * cellPx );
      float frost = 0.025 + 0.08 * ragged;
      float splinter = edge * detail * ( 0.25 + 0.45 * ( 1.0 - smoothstep( 0.1, 0.55, r ) ) );
      paneWhite = max( paneWhite, craze * ( frost + splinter ) );
      float hole = ( bad - ${TEMPERED.toFixed(2)} ) * 6.0;
      if ( hole > 0.0 && r < hole * ( 0.55 + 0.9 * ragged ) && vPane.y > 0.075 * smoothstep( 0.42, 0.75, ragged ) ) discard;
    }
  }
}
diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.62, 0.68, 0.68 ), paneWhite );
diffuseColor.a = mix( diffuseColor.a, 0.96, paneWhite );`;
