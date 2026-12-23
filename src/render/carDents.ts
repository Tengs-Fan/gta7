// A damaged car's paint, bent at every pixel: the same function that moves its corners (vehicleGeometry.ts blowOf, move) gives
// the paint its normal, so facets and creases show as sharply as metal folds whatever the mesh is cut into. The body's dented
// copy carries where its corners were (`aRest`, `aRestNormal`: DentedGeometry); a geometry without them keeps its own normals.

import * as THREE from 'three';
import { MAX_DENTS } from '../sim/entities';
import { blowOf, DENT, DENT_CORNER, DENT_SIDES, DENT_SLACK, type DentLike } from './vehicleGeometry';

export interface DentUniforms {
  readonly dentCount: { value: number };
  /** Where each blow landed and its reach; the way it pushes and its turn; its amount, fold and lift; its sides, two a vector. */
  readonly dentAt: { value: THREE.Vector4[] };
  readonly dentIn: { value: THREE.Vector4[] };
  readonly dentBy: { value: THREE.Vector4[] };
  readonly dentSides: { value: THREE.Vector4[] };
}

const vectors = (n: number): THREE.Vector4[] => Array.from({ length: n }, () => new THREE.Vector4());
const HALF = DENT_SIDES / 2;

export function dentUniforms(): DentUniforms {
  return { dentCount: { value: 0 }, dentAt: { value: vectors(MAX_DENTS) }, dentIn: { value: vectors(MAX_DENTS) }, dentBy: { value: vectors(MAX_DENTS) }, dentSides: { value: vectors(MAX_DENTS * HALF) } };
}

export function setDents(u: DentUniforms, dents: readonly DentLike[]): void {
  u.dentCount.value = Math.min(MAX_DENTS, dents.length);
  for (let i = 0; i < u.dentCount.value; i++) {
    const b = blowOf(dents[i]!);
    u.dentAt.value[i]!.set(b.x, b.y, b.z, b.r);
    u.dentIn.value[i]!.set(b.ix, b.iy, b.iz, b.turn);
    u.dentBy.value[i]!.set(b.amount, b.fold, b.lift, 0);
    for (let k = 0; k < HALF; k++) u.dentSides.value[i * HALF + k]!.fromArray(b.sides, k * 4);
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
uniform vec4 dentSides[ ${MAX_DENTS * HALF} ];
uniform mat3 normalMatrix;
varying float vBent;
varying float vPanelId;
float dentFolds( float s ) { return sqrt( s * s + 0.02 ); }
float dentRise( float k ) { return k <= 0.0 ? 0.0 : k * k * ${f(1 + DENT.rim)} / ( k + ${f(DENT.rim)} ); }
bool dentNear = false;
vec3 dentMove( vec3 p ) {
  vec3 moved = vec3( 0.0 );
  int n = int( dentCount + 0.5 );
  for ( int j = 0; j < ${MAX_DENTS}; j++ ) {
    if ( j >= n ) break;
    vec4 at = dentAt[ j ];
    vec3 d = p - at.xyz;
    if ( dot( d, d ) >= 2.6 * at.w * at.w ) continue;
    vec4 push = dentIn[ j ];
    vec4 by = dentBy[ j ];
    float along = dot( d, push.xyz );
    float deep = max( 0.0, along - ${f(DENT_SLACK)} );
    if ( deep >= at.w ) continue;
    vec2 q = push.y < -0.5 ? d.xz : vec2( d.x * push.z - d.z * push.x, d.y );
    float side = 0.0;
    for ( int i = 0; i < ${HALF}; i++ ) {
      vec4 s = dentSides[ j * ${HALF} + i ];
      side = max( side, max( dot( q, s.xy ), dot( q, s.zw ) ) );
    }
    float k = 1.0 - length( vec2( side * ${f(DENT_CORNER)}, deep ) ) / at.w;
    if ( k > 0.0 ) {
      dentNear = true;
      float t = dentRise( k ) * ${f(DENT.flat)};
      float w = by.x * 0.5 * ( t + 1.0 - sqrt( ( t - 1.0 ) * ( t - 1.0 ) + ${f(DENT.round)} ) );
      float inward = w;
      if ( by.y > 0.0 ) {
        inward += w * by.y * ${f(DENT.foldIn)} * ( dentFolds( cos( ${f(DENT.foldK)} * q.x + ${f(DENT.foldLean)} * q.y + push.w ) ) - 0.5 );
        moved.y += w * by.y * ${f(DENT.foldUp)} * dentFolds( sin( ${f(DENT.ridgeK)} * along + ${f(DENT.ridgeSkew)} * q.x ) );
      }
      moved += push.xyz * inward;
    }
    if ( by.z > 0.0 && d.y > -0.05 && d.y < 0.6 ) {
      float ridge = dentRise( 1.0 - sqrt( ( along - ${f(DENT.liftAt)} ) * ( along - ${f(DENT.liftAt)} ) + 0.0016 ) / ${f(DENT.liftWide)} );
      float wide = dentRise( 1.0 - abs( q.x ) / ( 0.9 * at.w ) );
      if ( ridge * wide > 0.0 ) {
        dentNear = true;
        moved.y += by.z * ridge * wide * smoothstep( -0.05, 0.1, d.y ) * smoothstep( -0.6, -0.35, - d.y );
      }
    }
  }
  return moved;
}`;

/** After the normal is set: the bent one, where a dent reaches. */
export const DENT_NORMAL = `
if ( vBent > 0.5 && dentCount > 0.5 ) {
  vec3 n0 = normalize( vWearN );
  vec3 at0 = dentMove( vWearAt );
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
