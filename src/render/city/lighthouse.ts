// The lighthouse on Azura Point: a foot of ashlar, a battered shaft of plastered courses in worn red and white, a door
// under a stone hood, small windows up the stair, and a gallery round the lantern with its lens. Everything opaque is one
// mesh, the rail and the panes are ironwork: two draws. The beam and its glow are the props' (render/props.ts), at LAMP_Y.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { frameAt, IDENTITY } from '../../world/frame';
import type { Prop } from '../../world/layout';
import { GeoBuilder, type RGB } from '../geo';
import { withBuildingFog } from './facadeShader';
import type { CityView } from './index';
import { ironFace } from './ironwork';
import { bar } from './promenade';
import { sharedAtlas, streetKitReady } from './streetFacade';

/** Height (m) of the lamp over the yard. */
export const LAMP_Y = 25.2;
/** The foot's radius (m), within its collider (staticWorld.ts). */
export const FOOT_R = 3.55;

const FOOT_TOP = 1.5;
const SHAFT_TOP = 21.5;
const BANDS = 8;
const DECK = 22.92;
const RAIL_R = 3.2;

const RED: RGB = [0.4, 0.05, 0.035];
const WHITE: RGB = [0.72, 0.7, 0.64];
const STONE: RGB = [0.33, 0.31, 0.28];
const IRON: RGB = [0.05, 0.055, 0.06];
const ROOF: RGB = [0.3, 0.05, 0.035];
const DOOR: RGB = [0.035, 0.1, 0.085];

/** What a face is made of, for the shader (aSeed). */
const PART = { paint: 0, ashlar: 1, metal: 2, lens: 3, pane: 4, lamp: 5, stone: 6 } as const;

/** The shaft's radius (m) at height y: steep at the foot, all but upright under the gallery. */
export const shaftRadius = (y: number): number => 2.15 + 1.15 * (1 - (y - FOOT_TOP) / (SHAFT_TOP - FOOT_TOP)) ** 1.7;

/** Turns the profile (r, y), listed upwards along its outer face, round the axis; round to the eye. */
function lathe(out: THREE.BufferGeometry[], part: number, color: RGB, profile: ReadonlyArray<readonly [number, number]>, n = 48): void {
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], col: number[] = [], seed: number[] = [], idx: number[] = [];
  for (let k = 0; k + 1 < profile.length; k++) {
    const [[r0, y0], [r1, y1]] = [profile[k]!, profile[k + 1]!];
    const l = Math.hypot(r1 - r0, y1 - y0);
    const [no, ny] = [(y1 - y0) / l, (r0 - r1) / l];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const at = pos.length / 3;
      pos.push(c * r0, y0, s * r0, c * r1, y1, s * r1);
      nrm.push(c * no, ny, s * no, c * no, ny, s * no);
      uv.push(i / n, y0, i / n, y1);
      col.push(...color, ...color);
      seed.push(part, part);
      if (i < n) idx.push(at + 2, at, at + 1, at + 2, at + 1, at + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
  g.setIndex(idx);
  out.push(g);
}

/** The tower about its own foot: what is opaque, and its ironwork. */
export function lighthouseGeometry(): { tower: THREE.BufferGeometry; iron: THREE.BufferGeometry } {
  const parts: THREE.BufferGeometry[] = [];
  lathe(parts, PART.ashlar, STONE, [[FOOT_R, -0.6], [FOOT_R, FOOT_TOP - 0.16], [shaftRadius(FOOT_TOP), FOOT_TOP]]);
  const band = (SHAFT_TOP - FOOT_TOP) / BANDS;
  for (let b = 0; b < BANDS; b++) {
    const rows = [0, 1, 2, 3].map((k): [number, number] => { const y = FOOT_TOP + (b + k / 3) * band; return [shaftRadius(y), y]; });
    lathe(parts, PART.paint, b % 2 ? WHITE : RED, rows);
  }
  // A string course, and the shaft flared out to carry the gallery.
  lathe(parts, PART.paint, WHITE, [[2.15, 21.5], [2.32, 21.52], [2.32, 21.7], [2.17, 21.74], [2.22, 21.95], [2.4, 22.25], [2.75, 22.5], [3.3, 22.62], [3.3, DECK], [1.72, DECK]]);
  lathe(parts, PART.paint, RED, [[1.72, DECK], [1.72, 24.05]]);
  lathe(parts, PART.metal, IRON, [[1.72, 24.05], [1.86, 24.06], [1.86, 24.17], [0.32, 24.18], [0.32, 24.58], [0.62, 24.6]]);
  // The lens: rings of prisms, fullest at the lamp's height.
  const ring = (y: number) => 0.78 * Math.sqrt(1 - ((y - LAMP_Y) / 0.95) ** 2);
  lathe(parts, PART.lens, [0.5, 0.62, 0.56], [[0.62, 24.6], ...Array.from({ length: 9 }, (_, k) => 24.62 + k * 0.13).flatMap((y): Array<[number, number]> => [[ring(y) * 0.86, y], [ring(y + 0.07), y + 0.08]]), [0.5, 25.8], [0, 25.85]], 20);
  // The roof, its ventilator and the lightning rod.
  lathe(parts, PART.metal, ROOF, [[0, 26.24], [2.02, 26.25], [2.02, 26.38], [1.8, 26.62], [1.36, 27.02], [0.8, 27.4], [0.34, 27.58], [0.3, 27.86], [0.46, 27.9], [0.44, 28.1], [0.26, 28.32], [0, 28.4]], 32);

  const g = new GeoBuilder(true, true);
  const iron = new GeoBuilder(true, true);
  const at = (part: number, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: RGB) => {
    g.seed = part;
    g.box(x0, y0, z0, x1, y1, z1, { uv: { kind: 'world', scale: 1 }, color, bottom: true });
  };
  bar(g, [0, 28.3, 0], [0, 29.6, 0], 0.03, IRON, 4);
  g.seed = PART.metal;

  // The door faces inland, down the path (+z).
  for (const s of [-1, 1]) at(PART.stone, Math.min(s * 0.62, s * 0.98), -0.4, 2.8, Math.max(s * 0.62, s * 0.98), 2.3, FOOT_R + 0.24, STONE);
  at(PART.stone, -1.08, 2.3, 2.7, 1.08, 2.62, FOOT_R + 0.3, STONE);
  at(PART.stone, -0.98, FOOT_TOP - 0.2, 2.6, 0.98, 2.3, FOOT_R - 0.02, STONE);
  at(PART.stone, -0.98, -0.4, 2.8, 0.98, 0.1, FOOT_R + 0.42, STONE);
  // Its hood, two slopes of stone.
  g.seed = PART.stone;
  const [hz0, hz1] = [2.6, FOOT_R + 0.3];
  g.tri(-1.08, 2.62, hz1, 1.08, 2.62, hz1, 0, 3.08, hz1, [0, 0, 1, 0, 0.5, 1], STONE);
  g.quad(1.08, 2.62, hz1, 1.08, 2.62, hz0, 0, 3.08, hz0, 0, 3.08, hz1, [0, 0, 1, 0, 1, 1, 0, 1], STONE);
  g.quad(-1.08, 2.62, hz0, -1.08, 2.62, hz1, 0, 3.08, hz1, 0, 3.08, hz0, [0, 0, 1, 0, 1, 1, 0, 1], STONE);
  // Boards, their straps and the ring.
  for (let k = 0; k < 5; k++) at(PART.metal, -0.62 + k * 0.248, 0.1, FOOT_R - 0.03, -0.62 + (k + 1) * 0.248 - 0.012, 2.3, FOOT_R + (k % 2 ? 0.045 : 0.055), DOOR);
  for (const y of [0.45, 1.85]) at(PART.metal, -0.6, y, FOOT_R, 0.36, y + 0.07, FOOT_R + 0.07, IRON);
  at(PART.metal, 0.4, 1.08, FOOT_R, 0.5, 1.24, FOOT_R + 0.09, IRON);
  // The lamp over it.
  bar(g, [0, 3.62, 3], [0, 3.62, FOOT_R + 0.2], 0.03, IRON, 4);
  at(PART.metal, -0.17, 3.5, FOOT_R - 0.02, 0.17, 3.58, FOOT_R + 0.36, IRON);
  at(PART.lamp, -0.09, 3.32, FOOT_R + 0.08, 0.09, 3.5, FOOT_R + 0.26, [1, 0.72, 0.4]);
  g.stand(IDENTITY);

  // Small windows, one to each turn of the stair.
  for (let k = 0; k < 6; k++) {
    const y = 4.6 + k * 2.75;
    const r = shaftRadius(y);
    at(PART.stone, -0.5, y - 0.12, r - 0.4, 0.5, y, r + 0.17, STONE);
    for (const s of [-1, 1]) at(PART.stone, Math.min(s * 0.3, s * 0.46), y, r - 0.4, Math.max(s * 0.3, s * 0.46), y + 1.02, r + 0.11, STONE);
    at(PART.stone, -0.5, y + 1.02, r - 0.4, 0.5, y + 1.2, r + 0.13, STONE);
    // (Lit where the keeper is: two of the six.)
    at(PART.pane, -0.3, y, r - 0.3, 0.3, y + 1.02, r + 0.02, k === 0 || k === 3 ? [1, 1, 1] : [0, 0, 0]);
    at(PART.metal, -0.02, y, r, 0.02, y + 1.02, r + 0.045, WHITE);
    at(PART.metal, -0.3, y + 0.49, r, 0.3, y + 0.53, r + 0.045, WHITE);
    g.stand(frameAt(0, 0, 0, 0, 0.5 + k * 1.9));
  }
  // The way out onto the gallery.
  at(PART.metal, -0.34, DECK, 1.5, 0.34, 24, 1.78, IRON);
  g.stand(frameAt(0, 0, 0, 0, 0));

  const ringAt = (r: number, y: number, a: number): [number, number, number] => [Math.sin(a) * r, y, Math.cos(a) * r];
  g.seed = PART.metal;
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    // Brackets under the deck, standards of the rail, the lantern's bars.
    bar(g, ringAt(2.16, 21.8, a), ringAt(3.12, 22.64, a), 0.055, IRON, 4);
    bar(g, ringAt(RAIL_R, DECK, a), ringAt(RAIL_R, DECK + 1.12, a), 0.032, IRON, 6);
    bar(g, ringAt(1.7, 24.15, a), ringAt(1.7, 26.28, a), 0.034, IRON, 4);
    const b = ((k + 1) / 12) * Math.PI * 2;
    for (const y of [24.88, 25.58]) bar(g, ringAt(1.7, y, a), ringAt(1.7, y, b), 0.018, IRON, 4);
    ironFace(iron, 'glass', ringAt(1.7, 24.17, a), ringAt(1.7, 24.17, b), ringAt(1.7, 26.26, b), ringAt(1.7, 26.26, a), IRON, 0.2);
  }
  for (let k = 0; k < 24; k++) {
    const [a, b] = [(k / 24) * Math.PI * 2, ((k + 1) / 24) * Math.PI * 2];
    ironFace(iron, 'pickets', ringAt(RAIL_R, DECK, a), ringAt(RAIL_R, DECK, b), ringAt(RAIL_R, DECK + 1.1, b), ringAt(RAIL_R, DECK + 1.1, a), IRON);
  }
  parts.push(g.build());
  return { tower: mergeGeometries(parts)!, iron: iron.build() };
}

const PARS = /* glsl */ `
#include <common>
varying vec2 vTurn;
varying vec3 vAt;
varying vec3 vOut;
flat varying float vPart;
uniform sampler2D uScan;
uniform float uNight;
float lhRelief = 0.0;
float lhRough = 0.75;
float lhHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
// Value noise, whole turns of the tower to 'per' of its cells, so that it closes behind.
float lhNoise( vec2 p, float per ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  float x0 = mod( i.x, per ), x1 = mod( i.x + 1.0, per );
  return mix( mix( lhHash( vec2( x0, i.y ) ), lhHash( vec2( x1, i.y ) ), f.x ), mix( lhHash( vec2( x0, i.y + 1.0 ) ), lhHash( vec2( x1, i.y + 1.0 ) ), f.x ), f.y );
}
// A joint w wide at the cells' edges, no thinner than a pixel and the fainter for it.
float lhJoint( float d, float w, float px ) { return ( 1.0 - smoothstep( w, w + px, d ) ) * min( 1.0, 2.0 * w / px ); }`;

const SURFACE = /* glsl */ `
#include <color_fragment>
{
  vec2 t = vTurn;
  vec2 px = fwidth( vAt.xz );
  float pxm = max( length( px ), 0.0005 );
  float grain = dot( texture2D( uScan, vPart < 1.5 ? vec2( t.x * 12.0, t.y * 0.62 ) : vec2( vAt.x + vAt.z, vAt.y ) * 0.62 ).rgb, vec3( 1.53 ) );
  float broad = lhNoise( vec2( t.x * 14.0, t.y * 0.5 ), 14.0 ) * 0.6 + lhNoise( vec2( t.x * 40.0, t.y * 1.7 ), 40.0 ) * 0.4;
  float streak = lhNoise( vec2( t.x * 90.0, t.y * 0.28 ), 90.0 ) * 0.6 + lhNoise( vec2( t.x * 230.0, t.y * 0.6 ), 230.0 ) * 0.4;
  if ( vPart < 0.5 ) {
    // Rubble courses under the plaster, their joints showing through it.
    float row = floor( t.y / 0.42 );
    vec2 c = vec2( fract( t.x * 34.0 + 0.5 * mod( row, 2.0 ) ), fract( t.y / 0.42 ) );
    float joint = max( lhJoint( min( c.y, 1.0 - c.y ) * 0.42, 0.008, pxm ), lhJoint( min( c.x, 1.0 - c.x ) * 0.5, 0.008, pxm ) );
    float fine = lhNoise( vec2( t.x * 120.0, t.y * 6.5 ), 120.0 ) * 0.55 + lhNoise( vec2( t.x * 420.0, t.y * 23.0 ), 420.0 ) * 0.45;
    // Paint gone: most along the joints and where the weather comes from, the sea.
    float sea = 0.5 - 0.5 * vOut.z;
    float gone = smoothstep( 0.63, 0.67, broad * 0.55 + fine * 0.45 + 0.05 * joint + 0.06 * sea );
    float bare = smoothstep( 0.72, 0.75, broad * 0.55 + fine * 0.45 + 0.04 * sea );
    vec3 paint = diffuseColor.rgb;
    float grey = dot( paint, vec3( 0.333 ) );
    // Chalked by the sun, unevenly, and brushed on a course at a time.
    paint = mix( paint, vec3( grey * 0.6 + 0.12 ) + paint * 0.55, 0.12 + 0.35 * broad );
    paint *= 0.9 + 0.2 * lhHash( vec2( mod( floor( t.x * 34.0 + 0.5 * mod( row, 2.0 ) ), 34.0 ), row ) );
    paint = mix( paint, vec3( 0.42, 0.39, 0.33 ), gone * 0.85 );
    paint = mix( paint, vec3( 0.2, 0.17, 0.14 ), bare );
    paint *= 1.0 - 0.3 * joint;
    // Rust off the gallery, and rain down the whole of it.
    float rust = smoothstep( 0.52, 0.78, streak ) * smoothstep( 13.0, 21.6, t.y ) * ( 1.0 - smoothstep( 21.6, 23.4, t.y ) );
    paint = mix( paint, vec3( 0.17, 0.065, 0.025 ), rust * 0.6 );
    paint *= 1.0 - 0.32 * smoothstep( 0.45, 0.8, streak );
    paint = mix( paint, vec3( 0.075, 0.085, 0.045 ), 0.65 * smoothstep( 2.6, 1.4, t.y + 1.2 * broad - 0.4 ) );
    diffuseColor.rgb = paint * ( 0.55 + 0.45 * grain );
    lhRelief = 0.010 * fine - 0.012 * gone - 0.014 * bare - 0.010 * joint;
    lhRough = 0.62 + 0.3 * gone;
  } else if ( vPart < 1.5 ) {
    float row = floor( t.y / 0.42 );
    vec2 c = vec2( fract( t.x * 26.0 + 0.5 * mod( row, 2.0 ) ), fract( t.y / 0.42 ) );
    float joint = max( lhJoint( min( c.y, 1.0 - c.y ) * 0.42, 0.012, pxm ), lhJoint( min( c.x, 1.0 - c.x ) * 0.86, 0.012, pxm ) );
    float id = lhHash( vec2( mod( floor( t.x * 26.0 + 0.5 * mod( row, 2.0 ) ), 26.0 ), row + 9.0 ) );
    float pit = lhNoise( vec2( t.x * 760.0, t.y * 34.0 ), 760.0 ) * 0.55 + lhNoise( vec2( t.x * 1900.0, t.y * 85.0 ), 1900.0 ) * 0.45;
    diffuseColor.rgb *= mix( vec3( 0.82, 0.8, 0.8 ), vec3( 1.18, 1.12, 1.0 ), id ) * ( 0.84 + 0.2 * pit ) * ( 0.4 + 0.6 * grain );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.13, 0.12, 0.1 ), joint * 0.8 );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.05, 0.065, 0.03 ), 0.7 * smoothstep( 0.75, 0.05, t.y + 0.5 * broad - 0.1 ) );
    lhRelief = 0.02 * pit - 0.02 * joint;
    lhRough = 0.92;
  } else if ( vPart < 2.5 ) {
    float spot = lhNoise( vec2( vAt.x + vAt.z, vAt.y ) * 9.0, 1e4 ) * 0.6 + lhNoise( vec2( vAt.x - vAt.z, vAt.y ) * 31.0, 1e4 ) * 0.4;
    diffuseColor.rgb = mix( diffuseColor.rgb * ( 0.8 + 0.4 * spot ), vec3( 0.13, 0.05, 0.022 ), 0.7 * smoothstep( 0.66, 0.8, spot ) );
    lhRough = 0.5 + 0.35 * spot;
  } else if ( vPart < 3.5 ) {
    lhRough = 0.08;
  } else if ( vPart < 4.5 ) {
    lhRough = 0.07;
  } else if ( vPart > 5.5 ) {
    float pit = lhNoise( vec2( vAt.x + vAt.z, vAt.y ) * 34.0, 1e4 );
    diffuseColor.rgb *= ( 0.84 + 0.2 * pit ) * ( 0.4 + 0.6 * grain );
    lhRelief = 0.01 * pit;
    lhRough = 0.9;
  }
}`;

const GLOW = /* glsl */ `
{
  vec3 warm = vec3( 1.0, 0.66, 0.34 );
  if ( vPart > 2.5 && vPart < 3.5 ) totalEmissiveRadiance += vec3( 1.0, 0.9, 0.68 ) * ( 0.06 + 3.2 * uNight );
  else if ( vPart > 3.5 && vPart < 4.5 ) {
    totalEmissiveRadiance += warm * vColor.r * uNight * 0.55;
    diffuseColor.rgb = vec3( 0.03, 0.04, 0.045 );
  } else if ( vPart > 4.5 && vPart < 5.5 ) totalEmissiveRadiance += warm * 4.0 * uNight;
  else {
    // The door's lamp on what stands about it, and the lantern's spill on the gallery and under the roof.
    vec3 d = vec3( 0.0, 3.4, ${(FOOT_R + 0.4).toFixed(2)} ) - vAt;
    float near = max( dot( normalize( d ), vOut ), 0.0 ) * step( vAt.y, 3.5 ) / ( 0.5 + dot( d, d ) );
    vec3 u = vec3( 0.0, ${LAMP_Y.toFixed(1)}, 0.0 ) - vAt;
    float spill = step( ${DECK.toFixed(2)} - 0.05, vAt.y ) * ( 0.25 + 0.75 * max( dot( normalize( u ), vOut ), 0.0 ) ) / ( 1.0 + dot( u, u ) );
    totalEmissiveRadiance += diffuseColor.rgb * uNight * ( warm * near * 2.6 + vec3( 1.0, 0.85, 0.6 ) * spill * 2.0 );
  }
}`;

/** The tower's one material: paint, stone, metal, glass and lamps by each face's part. */
function towerMaterial(view: CityView): THREE.MeshStandardMaterial {
  const mat = withBuildingFog(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0 }), 'gta7-lighthouse', view.buildingU);
  if (view.software || !streetKitReady()) return mat;
  const prior = mat.onBeforeCompile.bind(mat);
  const scan = sharedAtlas('tex.concrete_wall_008.albedo', true);
  mat.onBeforeCompile = (shader, renderer) => {
    prior(shader, renderer);
    Object.assign(shader.uniforms, { uScan: { value: scan }, uNight: view.nightU.night });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSeed;\nvarying vec2 vTurn;\nvarying vec3 vAt;\nvarying vec3 vOut;\nflat varying float vPart;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTurn = uv;\nvAt = position;\nvOut = normal;\nvPart = aSeed;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', PARS)
      .replace('#include <color_fragment>', SURFACE)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = lhRough;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec3 lx = dFdx( - vViewPosition ), ly = dFdy( - vViewPosition );
  vec3 r1 = cross( ly, normal ), r2 = cross( normal, lx );
  float det = dot( lx, r1 );
  vec3 slope = sign( det ) * ( clamp( dFdx( lhRelief ), -0.02, 0.02 ) * r1 + clamp( dFdy( lhRelief ), -0.02, 0.02 ) * r2 );
  if ( abs( det ) > 0.0 ) normal = normalize( abs( det ) * normal - slope );
}`)
      .replace('#include <emissivemap_fragment>', GLOW);
  };
  mat.customProgramCacheKey = () => 'gta7-lighthouse-worn';
  return mat;
}

export function buildLighthouse(view: CityView, p: Prop): void {
  const { tower, iron } = lighthouseGeometry();
  const mesh = new THREE.Mesh(tower, towerMaterial(view));
  mesh.position.set(p.x, p.y, p.z);
  mesh.name = 'lighthouse';
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.updateMatrix();
  mesh.matrixAutoUpdate = false;
  view.group.add(mesh);
  // (The software tier draws no see-through iron: the lantern's bars and the standards carry its shape.)
  if (!view.software) view.addIronwork(iron.translate(p.x, p.y, p.z), 'lighthouse-iron');
}
