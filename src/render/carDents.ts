// A damaged car's paint, bent at every pixel: the same function that moves its corners (vehicleGeometry.ts blowOf, move) gives
// the paint its normal, so facets and creases show as sharply as metal folds whatever the mesh is cut into. The body's dented
// copy carries where its corners were (`aRest`, `aRestNormal`: DentedGeometry); a geometry without them keeps its own normals.

import * as THREE from 'three';
import { MAX_DENTS } from '../sim/entities';
import { blowOf, DENT, DENT_SLACK, type DentLike } from './vehicleGeometry';

export interface DentUniforms {
  readonly dentCount: { value: number };
  /** Where each blow landed and its reach; the way it pushes and its fold; its amount, lift and its creases' run. */
  readonly dentAt: { value: THREE.Vector4[] };
  readonly dentIn: { value: THREE.Vector4[] };
  readonly dentBy: { value: THREE.Vector4[] };
  readonly dentSeed: { value: Float32Array };
}

const vectors = (): THREE.Vector4[] => Array.from({ length: MAX_DENTS }, () => new THREE.Vector4());

export function dentUniforms(): DentUniforms {
  return { dentCount: { value: 0 }, dentAt: { value: vectors() }, dentIn: { value: vectors() }, dentBy: { value: vectors() }, dentSeed: { value: new Float32Array(MAX_DENTS) } };
}

export function setDents(u: DentUniforms, dents: readonly DentLike[]): void {
  u.dentCount.value = Math.min(MAX_DENTS, dents.length);
  for (let i = 0; i < u.dentCount.value; i++) {
    const b = blowOf(dents[i]!);
    u.dentAt.value[i]!.set(b.x, b.y, b.z, b.r);
    u.dentIn.value[i]!.set(b.ix, b.iy, b.iz, b.fold);
    u.dentBy.value[i]!.set(b.amount, b.lift, b.runX, b.runY);
    u.dentSeed.value[i] = b.seed;
  }
}

const f = (x: number): string => (Number.isInteger(x) ? `${x}.0` : String(x));

export const DENT_VERTEX = {
  pars: 'attribute vec3 aRest;\nattribute vec3 aRestNormal;\nvarying float vBent;\nvarying float vPanelId;',
  normal: 'vBent = dot( aRestNormal, aRestNormal ) > 0.01 ? 1.0 : 0.0;\nif ( vBent > 0.5 ) vWearN = aRestNormal;\nvPanelId = aPanel;',
  position: 'if ( vBent > 0.5 ) vWearAt = aRest;',
} as const;

/** (Needs PANEL_VERTEX's panelPose in the fragment shader too, for a panel that stands out of its place.) */
export const DENT_PARS = `
uniform float dentCount;
uniform vec4 dentAt[ ${MAX_DENTS} ];
uniform vec4 dentIn[ ${MAX_DENTS} ];
uniform vec4 dentBy[ ${MAX_DENTS} ];
uniform float dentSeed[ ${MAX_DENTS} ];
uniform mat3 normalMatrix;
varying float vBent;
varying float vPanelId;
float dentLattice( ivec2 p, int seed ) {
  uint h = uint( p.x ) * 374761393u + uint( p.y ) * 668265263u + uint( seed ) * 1442695041u;
  h = ( h ^ ( h >> 13 ) ) * 1274126177u;
  return float( ( h ^ ( h >> 16 ) ) & 65535u ) / 65535.0;
}
float dentNoise( vec2 p, int seed ) {
  vec2 i = floor( p );
  vec2 u = p - i;
  u *= u * ( 3.0 - 2.0 * u );
  ivec2 c = ivec2( i );
  return mix( mix( dentLattice( c, seed ), dentLattice( c + ivec2( 1, 0 ), seed ), u.x ), mix( dentLattice( c + ivec2( 0, 1 ), seed ), dentLattice( c + ivec2( 1, 1 ), seed ), u.x ), u.y );
}
bool dentNear = false;
vec3 dentHere = vec3( 0.0 );
/** How far into a hollow (0..1) and how sharply on a crease (0..1) the last point was. */
float dentHollow = 0.0;
float dentCrease = 0.0;
vec3 dentMove( vec3 p ) {
  vec3 moved = vec3( 0.0 );
  dentHollow = 0.0;
  dentCrease = 0.0;
  int n = int( dentCount + 0.5 );
  for ( int j = 0; j < ${MAX_DENTS}; j++ ) {
    if ( j >= n ) break;
    vec4 at = dentAt[ j ];
    vec4 push = dentIn[ j ];
    vec4 by = dentBy[ j ];
    vec3 d = p - at.xyz;
    float along = dot( d, push.xyz );
    float deep = max( 0.0, along - ${f(DENT_SLACK)} );
    vec2 q = push.y < -0.5 ? d.xz : vec2( d.x * push.z - d.z * push.x, d.y );
    float far = length( vec3( q, deep ) ) / at.w;
    if ( far < 1.0 ) {
      dentNear = true;
      int seed = int( dentSeed[ j ] + 0.5 );
      vec2 skin = vec2( q.x, q.y + deep );
      float e = far;
      if ( push.w > 0.0 ) e *= 1.0 + ${f(DENT.wobble)} * push.w * ( 1.0 - far ) * ( dentNoise( skin * ${f(DENT.wobbleK)}, seed ) - 0.5 );
      float k = 1.0 - e;
      // (The reach at.w is the depth and 0.6: as blowOf's wide.)
      float wall = 1.0 - smoothstep( ${f(DENT.wall0)}, ${f(DENT.wall1)}, e - ${f(DENT.wall2)} * clamp( ( at.w - 0.8 ) * 10.0, 0.0, 1.0 ) );
      float lip = smoothstep( 0.0, 1.0, 1.0 - abs( e - ${f(DENT.lipAt)} ) / ${f(DENT.lipWide)} );
      float inward = by.x * ( k * k * ( 1.0 - push.w * ${f(1 - DENT.bowl)} ) + push.w * ( ${f(1 - DENT.bowl)} * wall - ${f(DENT.lip)} * lip ) );
      if ( push.w > 0.0 ) {
        vec2 run = vec2( dot( skin, by.zw ), skin.y * by.z - skin.x * by.w );
        float c = 2.0 * dentNoise( run * vec2( ${f(DENT.creaseL)}, ${f(DENT.creaseK)} ) + 20.0, seed + 7 ) - 1.0;
        float in1 = push.w * smoothstep( 0.0, 1.0, ( k - 0.06 ) * 1.7 );
        float line = 1.0 - 2.0 * sqrt( c * c + ${f(DENT.round)} );
        inward -= ${f(DENT.crease)} * in1 * line;
        moved.y += ${f(DENT.creaseUp)} * in1 * line * clamp( along / 0.2, 0.0, 1.0 );
        dentHollow = max( dentHollow, push.w * ( 0.55 * wall + 0.45 * in1 * ( 0.5 - 0.5 * line ) ) );
        dentCrease = max( dentCrease, in1 * ( 1.0 - abs( c ) * 14.0 ) );
      }
      moved += push.xyz * inward;
    }
    if ( by.y > 0.0 && d.y > -0.05 && d.y < 0.6 ) {
      float ridge = smoothstep( 0.0, 1.0, 1.0 - sqrt( ( along - ${f(DENT.liftAt)} ) * ( along - ${f(DENT.liftAt)} ) + 0.0016 ) / ${f(DENT.liftWide)} );
      float wide = smoothstep( 0.0, 1.0, 1.0 - abs( q.x ) / ( 0.9 * at.w ) );
      if ( ridge * wide > 0.0 ) {
        dentNear = true;
        moved.y += by.y * ridge * wide * smoothstep( -0.05, 0.1, d.y ) * smoothstep( -0.6, -0.35, - d.y );
      }
    }
  }
  return moved;
}`;

/** With the paint's colour: how bare and how shaded the metal is where it is beaten in (dentHere: the point's own shift, kept for the normal). */
export const DENT_COLOR = `
if ( vBent > 0.5 && dentCount > 0.5 ) {
  dentHere = dentMove( vWearAt );
  if ( dentNear ) {
    // The paint cracks off along the sharpest creases, here and there; the hollows see less sky.
    float bare = smoothstep( 0.5, 0.68, dentCrease * ( 0.1 + wearNoise( vWearAt.zy * 13.0 + vWearAt.x * 9.0 ) + 0.4 * wearNoise( vWearAt.zy * 60.0 + vWearAt.x * 41.0 ) ) );
    wearScraped = max( wearScraped, vec2( bare, bare * smoothstep( 0.6, 0.75, dentCrease ) ) );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.36, 0.36, 0.36 ), bare * 0.85 );
    diffuseColor.rgb *= 1.0 - 0.4 * dentHollow;
  }
}`;

/** After the normal is set: the bent one, where a dent reaches. */
export const DENT_NORMAL = `
if ( vBent > 0.5 && dentCount > 0.5 ) {
  vec3 n0 = normalize( vWearN );
  vec3 at0 = dentHere;
  if ( dentNear ) {
    vec3 a = normalize( abs( n0.y ) > 0.9 ? vec3( 0.0, - n0.z, n0.y ) : vec3( n0.z, 0.0, - n0.x ) );
    vec3 b = cross( n0, a );
    const float h = 0.004;
    vec3 bent = cross( a * h + dentMove( vWearAt + a * h ) - at0, b * h + dentMove( vWearAt + b * h ) - at0 );
    if ( dot( bent, bent ) > 1e-14 ) {
      normal = normalize( normalMatrix * ( mat3( panelPose[ int( vPanelId + 0.5 ) ] ) * bent ) ) * faceDirection;
      nonPerturbedNormal = normal;
    }
  }
}`;
