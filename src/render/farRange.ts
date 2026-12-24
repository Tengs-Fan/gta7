// The mountains across the bay, north, west and south of the city: a worn range on land of its own, 3 to 9 km off, too far for the
// camera's far plane. It is drawn round the camera as the sky is, at its true angles, just inside the far plane, lit by the
// sky's sun and hazed into the fog by distance and most of all low down. Its heights, slopes and ground are baked
// (scripts/assets/bake/ranges.py) in polar maps: along them the bearing, up them the distance. At night a few towns show
// at its feet, and the masts on its crests blink.

import * as THREE from 'three';
import { assets } from './assets';
import { HAZE_GLSL } from './haze';
import { hashInts } from '../world/layout';

/** The maps' frame, as the bake's: distances (m), the greatest height (m), the first bearing (from east through south) and the span. */
const NEAR = 3000;
const FAR = 9000;
const MAX_H = 1000;
const FROM = (32 * Math.PI) / 180;
const SPAN = (296 * Math.PI) / 180;
/** The grid: columns round and rows out, in sectors of which only those in view are drawn. */
const COLS = 1152;
const ROWS = 44;
const SECTORS = 9;

const PLACE = /* glsl */ `
uniform sampler2D uHeight;
uniform float uCamY;
/** The bearing the range begins at; before it the sea is open. */
uniform float uOpen;
const float LOG_REACH = ${Math.log(FAR / NEAR).toFixed(6)};
/** Where bearing t and distance s (0 to 1) are on the maps: two half turns, the first over the second. */
vec2 rangeUv( vec2 q ) {
  float k = step( 0.5, q.x );
  return vec2( clamp( q.x * 2.0 - k, 0.0002, 0.9998 ), ( 1.0 - k ) * 0.5 + 0.006 + 0.488 * ( 1.0 - clamp( q.y, 0.0, 1.0 ) ) );
}
vec3 rangePoint( vec2 q, float up ) {
  float a = ${FROM.toFixed(6)} + ${SPAN.toFixed(6)} * q.x;
  float r = ${NEAR.toFixed(1)} * exp( LOG_REACH * q.y );
  // Read as coarsely as the grid is, or its corners would land on single crests and pits.
  float h = textureLod( uHeight, rangeUv( q ), 1.0 ).r * ${MAX_H.toFixed(1)};
  // The range sinks into the sea where the ocean opens.
  h *= smoothstep( uOpen, uOpen + 0.1, q.x ) * smoothstep( 1.0, 0.9, q.x ) * smoothstep( 0.0, 0.02, q.y );
  return vec3( r * cos( a ), h - 6.0 + up - uCamY, r * sin( a ) );
}
/** A point's place on the screen, its depth squeezed in between the far plane and all that is nearer. */
vec4 rangeClip( vec3 p ) {
  vec4 c = projectionMatrix * vec4( mat3( viewMatrix ) * p, 1.0 );
  c.z = c.w * ( 1.0 - 2.4e-5 * ( 1.0 - length( p.xz ) / ${(FAR + 500).toFixed(1)} ) );
  return c;
}`;

const VERT = /* glsl */ `${PLACE}
varying vec2 vQ;
varying vec3 vP;
void main() {
  vQ = position.xy;
  vP = rangePoint( vQ, 0.0 );
  gl_Position = rangeClip( vP );
}`;

const FRAG = /* glsl */ `
uniform sampler2D uSlope;
uniform sampler2D uGround;
uniform vec3 uFog;
${HAZE_GLSL}
uniform vec3 uTop;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uNight;
uniform float uOvercast;
uniform float uCamY;
uniform float uOpen;
varying vec2 vQ;
varying vec3 vP;
void main() {
  // Where the range sinks into the sea at either end, what lies under the water is not drawn: from up in the air the sheet's
  // last bearing stood there as a straight edge. In the middle all of it is drawn, 6 m under the water at its foot.
  float ends = max( smoothstep( 0.22, 0.4, abs( vQ.x - 0.5 ) ), 1.0 - smoothstep( uOpen + 0.1, uOpen + 0.18, vQ.x ) );
  if ( vP.y + uCamY < 6.0 * ends - 6.01 ) discard;
  float k = step( 0.5, vQ.x );
  vec2 uv = vec2( clamp( vQ.x * 2.0 - k, 0.0002, 0.9998 ), ( 1.0 - k ) * 0.5 + 0.006 + 0.488 * ( 1.0 - clamp( vQ.y, 0.0, 1.0 ) ) );
  vec2 at = vec2( uv.x, uv.y * 0.5 );
  vec2 nxz = vec2( texture2D( uSlope, at + vec2( 0.0, 0.5 ) ).r, texture2D( uSlope, at ).r ) * 2.0 - 1.0;
  vec3 n = normalize( vec3( nxz.x, sqrt( max( 0.05, 1.0 - dot( nxz, nxz ) ) ), nxz.y ) );
  vec3 ground = texture2D( uGround, uv ).rgb;
  float sun = max( dot( n, uSunDir ), 0.0 ) * smoothstep( -0.02, 0.12, uSunDir.y ) * ( 1.0 - 0.9 * uOvercast );
  // Slopes that face away under a high sun still take the sky's light and the far slopes'.
  vec3 lit = ground * ( normalize( uSunColor + 1e-4 ) * 1.732 * sun * 1.5 + ( 0.55 + 0.45 * n.y ) * mix( vec3( 0.34 ), uTop, 0.45 ) * 0.8 );
  lit *= ( 1.0 - 0.965 * uNight ) * ( 1.0 - 0.35 * uOvercast );
  float dist = length( vP.xz );
  float high = max( vP.y + uCamY, 0.0 );
  // Haze: thickest over the water, thinner with height, thicker in bad weather and by night.
  float air = ( dist - 1500.0 ) / 1000.0 * ( 0.1 + 0.16 * exp( - high / 140.0 ) ) * ( 1.0 + 3.0 * uOvercast + 0.8 * uNight );
  float haze = 1.0 - exp( - air );
  vec3 col = mix( lit, mix( gta7Air( uFog, normalize( vP ) ), uTop, 0.12 * ( 1.0 - uNight ) ), haze );
  gl_FragColor = vec4( col, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const LAMP_VERT = /* glsl */ `${PLACE}
attribute vec3 tone;
uniform float uNight;
uniform float uTime;
varying vec3 vTone;
void main() {
  // position: bearing, distance, height over the ground. A tone redder than it is green blinks: a mast's lamp.
  vec3 p = rangePoint( position.xy, position.z );
  gl_Position = rangeClip( p );
  float mast = step( tone.g * 6.0, tone.r );
  float blink = mix( 1.0, step( 0.55, fract( uTime * 0.45 + position.x * 37.0 ) ), mast );
  vTone = tone * blink * smoothstep( 0.35, 0.9, uNight ) * step( uOpen + 0.1 * step( 0.001, uOpen ), position.x );
  gl_PointSize = mix( 1.7, 3.2, mast );
}`;
const LAMP_FRAG = /* glsl */ `
varying vec3 vTone;
void main() {
  if ( vTone.r < 0.01 ) discard;
  float d = length( gl_PointCoord - 0.5 );
  gl_FragColor = vec4( vTone * smoothstep( 0.55, 0.2, d ), 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface FarRange {
  group: THREE.Group;
  /** Opens the sea from the south-east round to `bearing` (rad, from east through south); all of the range stands when it is null. */
  open(bearing: number | null): void;
}

/** The range, to hang on the sky (`sky`: its mesh, whose place, sun and haze it shares); null without its maps. */
export function farRange(sky: THREE.Mesh): FarRange | null {
  const slope = assets.texture('tex.ranges.normal');
  const height = assets.texture('tex.ranges.orm');
  const ground = assets.texture('tex.ranges.albedo');
  if (!slope || !height || !ground) return null;
  // Grey pictures: a channel each will do.
  slope.format = height.format = THREE.RedFormat;
  for (const t of [slope, height, ground]) t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  const from = (sky.material as THREE.ShaderMaterial).uniforms;
  const shared = Object.fromEntries(['uFog', 'uTop', 'uSunDir', 'uSunColor', 'uNight', 'uOvercast', 'uCamY', 'gta7Haze'].map((k) => [k, from[k]!]));
  const uniforms = { ...shared, uSlope: { value: slope }, uHeight: { value: height }, uGround: { value: ground }, uTime: { value: 0 }, uOpen: { value: 0 } };

  const group = new THREE.Group();
  const cols = COLS / SECTORS;
  const index: number[] = [];
  // Nearest rows first, so that what stands behind them is not shaded.
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < cols; i++) {
    const a = j * (cols + 1) + i;
    index.push(a, a + 1, a + cols + 1, a + 1, a + cols + 2, a + cols + 1);
  }
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, side: THREE.DoubleSide });
  const sectors: THREE.Mesh[] = [];
  for (let k = 0; k < SECTORS; k++) {
    const at = new Float32Array((cols + 1) * (ROWS + 1) * 3);
    for (let j = 0, o = 0; j <= ROWS; j++) for (let i = 0; i <= cols; i++, o += 3) at.set([(k * cols + i) / COLS, j / ROWS, 0], o);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(at, 3));
    geo.setIndex(index);
    // Culled by the cone it fills from the camera, whose point the sky's mesh stands on: a ball in that cone within the far plane.
    const [mid, half] = [FROM + (SPAN * (k + 0.5)) / SECTORS, SPAN / SECTORS / 2];
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(Math.cos(mid) * 100, 5, Math.sin(mid) * 100), 100 * Math.sin(half) + 12);
    const range = new THREE.Mesh(geo, mat);
    range.name = 'far-range';
    // After the land and the sea have filled the depth, before the sky fills what is left.
    range.renderOrder = 998;
    group.add(range);
    sectors.push(range);
  }

  const spots: number[] = [];
  const tones: number[] = [];
  const h = (k: number, salt: number) => hashInts(k, salt, 0xfa2) / 4294967296;
  // Towns: clusters of windows and street lamps low on the slopes over the water; masts: three lamps up each.
  for (let k = 0; k < 420; k++) {
    const town = Math.floor(h(k, 1) ** 1.6 * 15);
    const spread = 0.004 + 0.012 * h(town, 2);
    spots.push(0.1 + 0.8 * h(town, 3) + (h(k, 4) + h(k, 5) - 1) * spread, 0.1 + 0.2 * h(town, 6) + (h(k, 7) - 0.5) * 0.12, 6);
    const w = 0.35 + 0.65 * h(k, 8);
    tones.push(1.0 * w, (0.62 + 0.25 * h(k, 9)) * w, (0.28 + 0.5 * h(k, 9)) * w);
  }
  for (let k = 0; k < 7; k++) for (const up of [35, 70, 105]) {
    spots.push(0.12 + 0.76 * ((k + 0.7 * h(k, 11)) / 7), 0.72 + 0.12 * h(k, 12), up);
    tones.push(1.5, 0.1, 0.05);
  }
  const dots = new THREE.BufferGeometry();
  dots.setAttribute('position', new THREE.Float32BufferAttribute(spots, 3));
  dots.setAttribute('tone', new THREE.Float32BufferAttribute(tones, 3));
  const lamps = new THREE.Points(dots, new THREE.ShaderMaterial({ vertexShader: LAMP_VERT, fragmentShader: LAMP_FRAG, uniforms, blending: THREE.AdditiveBlending, depthWrite: false }));
  lamps.name = 'far-lamps';
  lamps.onBeforeRender = () => {
    uniforms.uTime.value = performance.now() / 1000;
  };

  lamps.renderOrder = 999;
  lamps.frustumCulled = false;
  group.add(lamps);
  return {
    group,
    open(bearing) {
      uniforms.uOpen.value = bearing === null ? 0 : (bearing - FROM) / SPAN;
      sectors.forEach((m, k) => (m.visible = (k + 1) / SECTORS > uniforms.uOpen.value));
    },
  };
}
