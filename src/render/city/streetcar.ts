// The streetcar's rails and wires (world/streetcar.ts, world/streetcarStreet.ts). The rails lie flush in a bed of concrete in
// the street's middle: the bed is one strip of quads a track, its joints, stains and frayed edge drawn in the shader; the
// rails are narrow strips over it and over the paint. The wires are ribbons turned to the eye, never thinner on the screen
// than a pixel or so but fainter by as much, and gone where they would only be noise in the sky.

import * as THREE from 'three';
import { GAUGE, streetcarLine, WIRE_Y, type StreetcarTrack } from '../../world/streetcar';
import type { StreetcarWires } from '../../world/streetcarStreet';
import type { CityView } from './index';

/** The bed's edges, across from the track's middle (m): to the street's middle, where the other track's begins, and out into the lane. */
const BED = { left: -2, right: 1.28 };
const BED_Y = 0.005;
/** Half the width of a rail's strip: its head, the groove for the flanges and the lip beyond it. */
const RAIL_HALF = 0.085;
/** Over the paint (roads.ts, 0.02). */
const RAIL_Y = 0.022;

/** A strip along a track between two lines across it; aRail: across (m), along (m). */
function strip(out: { pos: number[]; rail: number[]; idx: number[] }, t: StreetcarTrack, c0: number, c1: number, y: number, mid: number): void {
  const n = t.cum.length - 1;
  const base = out.pos.length / 3;
  for (let k = 0; k <= n; k++) {
    const [p, q] = [2 * ((k + n - 1) % n), 2 * ((k + 1) % n)];
    const [x, z] = [t.pts[2 * k]!, t.pts[2 * k + 1]!];
    let [dx, dz] = [t.pts[q]! - t.pts[p]!, t.pts[q + 1]! - t.pts[p + 1]!];
    const l = Math.hypot(dx, dz);
    [dx, dz] = [dx / l, dz / l];
    for (const c of [c0, c1]) {
      out.pos.push(x - dz * c, y, z + dx * c);
      out.rail.push(c - mid, t.cum[k]!);
    }
    if (k) out.idx.push(base + 2 * k - 2, base + 2 * k - 1, base + 2 * k, base + 2 * k - 1, base + 2 * k + 1, base + 2 * k);
  }
}

function stripGeometry(tile: number, build: (out: { pos: number[]; rail: number[]; idx: number[] }) => void): THREE.BufferGeometry {
  const out = { pos: [] as number[], rail: [] as number[], idx: [] as number[] };
  build(out);
  const g = new THREE.BufferGeometry();
  const n = out.pos.length / 3;
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: n * 2 }, (_, i) => (i & 1 ? -out.pos[(i >> 1) * 3 + 2]! : out.pos[(i >> 1) * 3]!) / tile), 2));
  g.setAttribute('aRail', new THREE.Float32BufferAttribute(out.rail, 2));
  g.setIndex(out.idx);
  return g;
}

const PARS = /* glsl */ `
varying vec2 vRail;
float railHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float railNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( railHash( i ), railHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( railHash( i + vec2( 0.0, 1.0 ) ), railHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
// The share of a pixel f wide about x that lies between a and b.
float railBand( float x, float a, float b, float f ) {
  return clamp( ( min( x + 0.5 * f, b ) - max( x - 0.5 * f, a ) ) / max( f, 1e-4 ), 0.0, 1.0 );
}`;

/** Slabs SLAB m long; a tar seal beside each rail; dark where tyres and brake dust run; the outer edge broken away in places. */
const SLAB = 6.1;
const BED_GLSL = /* glsl */ `
vec2 railF = fwidth( vRail );
// Sawn straight, a corner or a mouthful gone here and there.
float railFray = 0.095 - 0.045 * smoothstep( 0.72, 0.9, railNoise( vec2( vRail.y * 0.9, 3.0 ) ) ) * railNoise( vec2( vRail.y * 6.0, 7.0 ) ) - 0.006 * railNoise( vec2( vRail.y * 11.0, 1.0 ) );
if ( vRail.x > ${(BED.right - 0.11).toFixed(2)} + railFray ) discard;
float railSlab = floor( vRail.y / ${SLAB.toFixed(1)} );
float railCell = mod( vRail.y, ${SLAB.toFixed(1)} );
float railJoint = railBand( railCell, 0.0, 0.022, railF.y );
float railSide = abs( vRail.x );
float railSeal = railBand( railSide, ${(GAUGE / 2 - 0.13).toFixed(3)}, ${(GAUGE / 2 + 0.11).toFixed(3)}, railF.x );
float railWheel = exp( - pow( ( railSide - ${(GAUGE / 2 + 0.05).toFixed(2)} ) / 0.27, 2.0 ) );
float railDirt = railNoise( vWetPos.xz * vec2( 0.7, 0.7 ) ) * 0.6 + railNoise( vWetPos.xz * 2.9 ) * 0.4;
float railTone = 0.86 + 0.24 * railHash( vec2( railSlab, 5.0 ) );
railTone *= 1.0 - railWheel * ( 0.3 + 0.22 * railDirt );
railTone *= 1.0 - 0.3 * exp( - pow( vRail.x / 0.24, 2.0 ) ) * railDirt;
railTone *= 0.84 + 0.3 * railDirt;
// A crack across the odd slab.
float railCrack = step( 0.72, railHash( vec2( railSlab, 11.0 ) ) ) * railBand( railCell - ${(SLAB / 2).toFixed(2)} - ( railNoise( vec2( vRail.x * 3.0, railSlab ) ) - 0.5 ) * 0.9, 0.0, 0.012, railF.y );
// Wet concrete goes nearly as dark as the road.
diffuseColor.rgb *= railTone * ( 1.0 - 0.3 * uWet );
diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.022, 0.022, 0.023 ), max( max( railJoint, railCrack ) * 0.85, railSeal * ( 0.72 + 0.2 * railDirt ) ) );`;

/** The rail across, from its head's outer edge to the lip's: vRail.x runs outwards from the track's middle side. */
const RAIL_GLSL = /* glsl */ `
float railW = fwidth( vRail.x );
float railHead = railBand( vRail.x, -0.012, 0.062, railW );
float railLip = railBand( vRail.x, -0.075, -0.052, railW );
float railSteel = clamp( railHead + railLip, 0.0, 1.0 );
float railRust = railNoise( vec2( vRail.y * 0.8, 1.0 ) );
diffuseColor = vec4( mix( vec3( 0.012, 0.011, 0.011 ), mix( vec3( 0.5, 0.49, 0.47 ), vec3( 0.36, 0.31, 0.27 ), railLip * 0.8 + 0.25 * railRust ), railSteel ), 1.0 );`;

function patched(mat: THREE.MeshStandardMaterial, key: string, map: string, more: (fs: string) => string): THREE.MeshStandardMaterial {
  const prior = mat.onBeforeCompile;
  const priorKey = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    prior.call(mat, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aRail;\nvarying vec2 vRail;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRail = aRail;');
    shader.fragmentShader = more(shader.fragmentShader.replace('#include <common>', `#include <common>${PARS}`).replace('#include <map_fragment>', `#include <map_fragment>${map}`));
  };
  mat.customProgramCacheKey = () => `${priorKey()}|gta7-${key}`;
  return mat;
}

type Line = NonNullable<ReturnType<typeof streetcarLine>>;

/** Both tracks' beds, `tile` m a repeat of the concrete. */
export function bedGeometry(line: Line, tile: number): THREE.BufferGeometry {
  return stripGeometry(tile, (out) => line.forEach((t, k) => strip(out, t, BED.left, BED.right, BED_Y + k * 0.001, 0)));
}

/** The four rails; aRail runs outwards from the middle of its track on all of them. */
export function railGeometry(line: Line): THREE.BufferGeometry {
  return stripGeometry(1, (out) => {
    for (const t of line) for (const side of [-1, 1]) {
      const mid = (side * GAUGE) / 2;
      const from = out.pos.length / 3;
      strip(out, t, mid - RAIL_HALF, mid + RAIL_HALF, RAIL_Y, mid);
      if (side < 0) for (let i = from; i < out.pos.length / 3; i++) out.rail[2 * i]! *= -1;
    }
  });
}

/**
 * The wet ground's lights (wetGround.ts FS_LIGHTS) for the rails: steel mirrors the street and its lamps from any angle, water
 * only at a flat one; and a rail's head is worn round, so it shows a lamp from far to its side.
 */
export function steelInWet(fs: string): string {
  return fs
    .replace('float wetGain =', 'wetSl = mix( wetSl, 0.16, railSteel );\n    float wetGain =')
    .replace('float wetHeld =', 'wetF = mix( wetF, 0.55, railSteel );\n    float wetHeld =')
    .replace('* mix( wetHeld, ', '* mix( mix( wetHeld, 1.0, railSteel ), ')
    .replace('* min( 1.0, ( 0.02', '* min( 1.0, 0.6 * railSteel + ( 0.02')
    .replace('wetSum * wetGain;', 'wetSum * mix( wetGain, 0.5 * wetShine, railSteel );');
}

/** The bed and the rails in it. */
export function buildRails(view: CityView): void {
  const line = streetcarLine(view.world.roads);
  if (!line) return;
  const bed = patched(view.wet.patch(view.ground.material('kerb')), 'rail-bed', BED_GLSL, (fs) => fs);
  bed.polygonOffset = true;
  bed.polygonOffsetFactor = -0.5;
  bed.polygonOffsetUnits = -0.5;
  bed.name = 'rail-bed';
  view.add(bedGeometry(line, view.ground.tile('kerb')), bed, { name: 'rail-bed' });
  const steel = patched(
    view.wet.patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 1, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })),
    'rails', RAIL_GLSL,
    (fs) => steelInWet(fs)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = railSteel;\nroughnessFactor = mix( 0.9, max( roughnessFactor, 0.16 + 0.25 * railLip ), railSteel );'),
  );
  steel.name = 'rails';
  view.add(railGeometry(line), steel, { name: 'rails' });
}

/** The contact wire's half thickness and the span wires' (m), as drawn from near by. */
const CONTACT_R = 0.008;
const SPAN_R = 0.006;
/** Fully there up to the first distance (m), gone at the second. */
const FADE = [70, 190] as const;

function wireGeometry(wires: StreetcarWires): THREE.BufferGeometry {
  const pos: number[] = [];
  const dir: number[] = [];
  const side: number[] = [];
  const idx: number[] = [];
  type V = readonly [number, number, number];
  const run = (a: V, b: V, r: number) => {
    const n = pos.length / 3;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    for (const p of [a, b]) for (const s of [-r, r]) {
      pos.push(...p);
      dir.push((b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l);
      side.push(s);
    }
    idx.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
  };
  for (const pts of wires.contact) {
    // Straight from span to span would do; the track's own points, thinned, serve as well.
    let from = 0;
    const last = pts.length / 2 - 1;
    for (let k = 1; k <= last; k++) {
      const [ax, az, bx, bz] = [pts[2 * from]!, pts[2 * from + 1]!, pts[2 * k]!, pts[2 * k + 1]!];
      const l = Math.hypot(bx - ax, bz - az);
      const m = (from + k) >> 1;
      const off = Math.abs((pts[2 * m]! - ax) * (bz - az) - (pts[2 * m + 1]! - az) * (bx - ax)) / l;
      if (k < last && l < 28 && off < 0.05) continue;
      run([ax, WIRE_Y, az], [bx, WIRE_Y, bz], CONTACT_R);
      from = k;
    }
  }
  for (const [a, p, q, b] of wires.spans) {
    const v = (o: { x: number; y: number; z: number }): V => [o.x, o.y, o.z];
    run(v(a), v(p), SPAN_R);
    run(v(p), v(q), SPAN_R);
    run(v(q), v(b), SPAN_R);
    for (const h of [p, q]) run([h.x, WIRE_Y, h.z], v(h), 0.014);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aAlong', new THREE.Float32BufferAttribute(dir, 3));
  g.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1));
  g.setIndex(idx);
  return g;
}

/** The wires over the tracks; the poles are props (render/props.ts). */
export function buildWires(view: CityView): void {
  if (view.software) return;
  const wires = view.world.streetcar;
  if (!wires) return;
  const px = { value: 0.0015 };
  const mat = new THREE.MeshBasicMaterial({ color: 0x0b0c0d, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPx = px;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aAlong;\nattribute float aSide;\nuniform float uPx;\nvarying float vWire;')
      .replace('#include <begin_vertex>', `vec3 toEye = cameraPosition - position;
float eyeD = length( toEye );
float thick = max( abs( aSide ), 0.62 * uPx * eyeD );
vec3 across = cross( aAlong, toEye );
vec3 transformed = position + across / max( length( across ), 1e-4 ) * sign( aSide ) * thick;
vWire = min( 1.0, abs( aSide ) / thick * 1.35 ) * ( 1.0 - smoothstep( ${FADE[0].toFixed(1)}, ${FADE[1].toFixed(1)}, eyeD ) );`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vWire;')
      .replace('#include <map_fragment>', '#include <map_fragment>\nif ( vWire < 0.004 ) discard;\ndiffuseColor.a *= vWire;');
  };
  mat.customProgramCacheKey = () => 'gta7-streetcar-wires';
  mat.name = 'streetcar-wires';
  const before = view.group.children.length;
  view.add(wireGeometry(wires), mat, { name: 'streetcar-wires', receive: false });
  const size = new THREE.Vector4();
  for (const m of view.group.children.slice(before)) {
    m.onBeforeRender = (renderer, _scene, camera) => {
      // A pixel's size a metre off.
      px.value = 2 / (camera.projectionMatrix.elements[5]! * Math.max(1, renderer.getCurrentViewport(size).w));
    };
  }
}
