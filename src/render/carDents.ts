// A damaged car's paint, bent at every pixel: the same function that moves its corners (vehicleGeometry.ts blowOf, move) gives
// the paint its normal, so facets and creases show as sharply as metal folds whatever the mesh is cut into. The body's dented
// copy carries where its corners were (`aRest`, `aRestNormal`: DentedGeometry); a geometry without them keeps its own normals.

import * as THREE from 'three';
import { MAX_DENTS } from '../sim/entities';
import { blowsOf, DENT, DENT_SLACK, FOLD, FOLD_CORNER, FOLD_SIDES, type DentLike } from './vehicleGeometry';

export interface DentUniforms {
  readonly dentCount: { value: number };
  /** Where each blow landed and its reach; the way it pushes and its fold; its amount, lift and its creases' run. */
  readonly dentAt: { value: THREE.Vector4[] };
  readonly dentIn: { value: THREE.Vector4[] };
  readonly dentBy: { value: THREE.Vector4[] };
  readonly dentSeed: { value: Float32Array };
  /** A folded dent's sides, two a vector (Medium and Low). */
  readonly dentSides: { value: THREE.Vector4[] };
}

const vectors = (n = MAX_DENTS): THREE.Vector4[] => Array.from({ length: n }, () => new THREE.Vector4());

export function dentUniforms(): DentUniforms {
  return { dentCount: { value: 0 }, dentAt: { value: vectors() }, dentIn: { value: vectors() }, dentBy: { value: vectors() }, dentSeed: { value: new Float32Array(MAX_DENTS) }, dentSides: { value: vectors((MAX_DENTS * FOLD_SIDES) / 2) } };
}

/** `beaten`: as High shows them; else as Medium and Low do. */
export function setDents(u: DentUniforms, dents: readonly DentLike[], beaten: boolean): void {
  u.dentCount.value = Math.min(MAX_DENTS, dents.length);
  const blows = blowsOf(dents, beaten);
  for (let i = 0; i < u.dentCount.value; i++) {
    const b = blows[i]!;
    u.dentAt.value[i]!.set(b.x, b.y, b.z, b.r);
    if (b.sides) {
      u.dentIn.value[i]!.set(b.ix, b.iy, b.iz, b.turn!);
      u.dentBy.value[i]!.set(b.amount, b.fold, b.lift, 0);
      for (let k = 0; k < FOLD_SIDES / 2; k++) u.dentSides.value[(i * FOLD_SIDES) / 2 + k]!.fromArray(b.sides, k * 4);
      continue;
    }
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
const DENT_PARS = `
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
const DENT_COLOR = `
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
const DENT_NORMAL = `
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

// ---- Medium and Low: the folded dents (vehicleGeometry.ts foldedBlowOf), a program of its own without any of the above

/** Folded sides a vector holds two of. */
const HALF = FOLD_SIDES / 2;

const FOLDED_PARS = `
uniform float dentCount;
uniform vec4 dentAt[ ${MAX_DENTS} ];
uniform vec4 dentIn[ ${MAX_DENTS} ];
uniform vec4 dentBy[ ${MAX_DENTS} ];
uniform vec4 dentSides[ ${MAX_DENTS * HALF} ];
uniform mat3 normalMatrix;
varying float vBent;
varying float vPanelId;
float dentFolds( float s ) { return sqrt( s * s + 0.02 ); }
float dentRise( float k ) { return k <= 0.0 ? 0.0 : k * k * ${f(1 + FOLD.rim)} / ( k + ${f(FOLD.rim)} ); }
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
    float k = 1.0 - length( vec2( side * ${f(FOLD_CORNER)}, deep ) ) / at.w;
    if ( k > 0.0 ) {
      dentNear = true;
      float t = dentRise( k ) * ${f(FOLD.flat)};
      float w = by.x * 0.5 * ( t + 1.0 - sqrt( ( t - 1.0 ) * ( t - 1.0 ) + ${f(FOLD.round)} ) );
      float inward = w;
      if ( by.y > 0.0 ) {
        inward += w * by.y * ${f(FOLD.foldIn)} * ( dentFolds( cos( ${f(FOLD.foldK)} * q.x + ${f(FOLD.foldLean)} * q.y + push.w ) ) - 0.5 );
        moved.y += w * by.y * ${f(FOLD.foldUp)} * dentFolds( sin( ${f(FOLD.ridgeK)} * along + ${f(FOLD.ridgeSkew)} * q.x ) );
      }
      moved += push.xyz * inward;
    }
    if ( by.z > 0.0 && d.y > -0.05 && d.y < 0.6 ) {
      float ridge = dentRise( 1.0 - sqrt( ( along - ${f(FOLD.liftAt)} ) * ( along - ${f(FOLD.liftAt)} ) + 0.0016 ) / ${f(FOLD.liftWide)} );
      float wide = dentRise( 1.0 - abs( q.x ) / ( 0.9 * at.w ) );
      if ( ridge * wide > 0.0 ) {
        dentNear = true;
        moved.y += by.z * ridge * wide * smoothstep( -0.05, 0.1, d.y ) * smoothstep( -0.6, -0.35, - d.y );
      }
    }
  }
  return moved;
}`;

const FOLDED_NORMAL = `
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

/** The dents' parts of the paint's shader, High's and that of Medium and Low. */
export const BEATEN = { pars: DENT_PARS, color: DENT_COLOR, normal: DENT_NORMAL } as const;
export const FOLDED = { pars: FOLDED_PARS, color: '', normal: FOLDED_NORMAL } as const;
