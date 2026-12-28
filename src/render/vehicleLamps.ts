// The cars' fittings material: the fittings atlas (rubber, satin metal, plates, mirrors) with each car's own number
// plate characters and its lamps' lenses drawn in the same draw. A car's lenses are faces of its fittings carrying a
// `lamp` attribute (LAMP_ID, across, up, aspect); each car's material copy holds what its lamps show (lit, braking,
// signalling, smashed) and its plate's characters as uniforms, on one program shared by every car.
//
// On High (lampDetail 1) a lens shows what lies behind its glass: a head lamp's two reflector bowls with a projector in
// each and an amber indicator at its outer end, a tail lamp's red, amber and white segments behind ribbed glass, seen
// with parallax as the eye moves (each pattern sits 1.5 to 2.5 cm behind the lens). On Medium and Low the same segments
// are flat.

import * as THREE from 'three';
import { PANEL_VERTEX } from './carPanels';
import { DIRT_FRAGMENT, setWear, shareWear, WEAR_DUST, WEAR_MUD, WEAR_VARYINGS, wearOf, wearUniforms, type WearUniforms } from './carWear';
import { mirrorStreet } from './streetMirror';
import { LAMP_IDS } from './vehicleGeometry';

/** What a car's fittings material shows of it: four numbers per lamp id (see setLamp), and its plate's glyphs. */
interface ExteriorUniforms {
  lampState: { value: Float32Array };
  plateGlyph: { value: Float32Array };
  electricPlate: { value: boolean };
}

const uniforms = new WeakMap<THREE.Material, ExteriorUniforms>();

/** Shared by every car's copy: the lens detail of the tier (1 on High) and the plate glyph atlas. */
const lampDetail = { value: 0 };

/** The plate characters' glyphs: 0-9 then A-Z, six to a row. */
export const PLATE_GLYPHS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** Letters a plate draws its letters from: no vowels, so no plate spells a word. */
const PLATE_LETTERS = 'BCDFGHJKLMNPRSTVWXZ';

/**
 * The plate characters of vehicle `id`: a digit, two letters, a space and three digits ("7KX 284"), from a hash of the
 * id, so every client draws the same plate on the same car.
 */
export function plateText(id: number): string {
  let h = Math.imul(id ^ 0x5bd1e995, 0x9e3779b1) >>> 0;
  const next = (n: number): number => {
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
    return (h >>> 8) % n;
  };
  const d = (): string => String(1 + next(9));
  const l = (): string => PLATE_LETTERS[next(PLATE_LETTERS.length)]!;
  return `${d()}${l()}${l()} ${String(next(10))}${String(next(10))}${String(next(10))}`;
}

let font: THREE.Texture | null = null;

/** Red holds the six rows of registration glyphs. The two spare channels
 * hold the electric registration's enamel and its lettering at full size. */
function plateFont(): THREE.Texture {
  if (font) return font;
  const size = 384;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#f00';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 54px monospace';
    for (let i = 0; i < PLATE_GLYPHS.length; i++) ctx.fillText(PLATE_GLYPHS[i]!, (i % 6) * 64 + 32, Math.floor(i / 6) * 64 + 35);
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = ctx.strokeStyle = '#0f0';
    ctx.lineWidth = 11;
    ctx.strokeRect(6, 6, size - 12, size - 12);
    ctx.fillRect(0, 0, size, 82);
    ctx.fillRect(0, 298, size, 86);
    // The separator is a lightning bolt, leaving every registration unique.
    ctx.beginPath();
    ctx.moveTo(198, 125);
    ctx.lineTo(174, 218);
    ctx.lineTo(189, 218);
    ctx.lineTo(184, 269);
    ctx.lineTo(210, 183);
    ctx.lineTo(194, 183);
    ctx.fill();
    ctx.fillStyle = '#00f';
    ctx.font = 'bold 53px sans-serif';
    ctx.fillText('SAINT-AZUR', 192, 47, 294);
    ctx.font = 'bold 60px sans-serif';
    ctx.fillText('ELECTRIC', 192, 348, 235);
  }
  font = new THREE.CanvasTexture(c);
  font.anisotropy = 4;
  return font;
}

/**
 * The plate's character band in the fittings atlas (u0, v0, width, height): where the atlas's own "SA 86" stands, which
 * the shader paints over with the car's own characters (the software tier's stand-ins keep the atlas's). It fills the
 * enamel between the state's name and its motto, as on real plates: smaller, the characters read as dashes a few metres off.
 */
const PLATE_BAND = [0.045, 0.63, 0.41, 0.202] as const;
/**
 * A plate's depth is that of a plate a hand's breadth nearer the eye (its place on the screen stays): where a panel buckles, the
 * paint between two corners of the plate stood through it.
 */
const PLATE_NEARER = `if ( uv.x < 0.52 && uv.y > 0.48 ) {
  vec4 nearer = projectionMatrix * vec4( mvPosition.xyz * ( 1.0 - 0.06 / max( 0.6, length( mvPosition.xyz ) ) ), 1.0 );
  gl_Position.z = nearer.z / nearer.w * gl_Position.w;
}`;
/** Plate enamel and ink (linear). */
const PLATE_BG = [0.879, 0.823, 0.651] as const;
const PLATE_INK = [0.009, 0.027, 0.042] as const;

const v3 = (c: readonly number[]): string => `vec3( ${c.map((x) => x.toFixed(4)).join(', ')} )`;

/**
 * Lens colours: lit white (a head lamp's warm white), red (pure: ACES spreads any green in a lamp this bright into an
 * orange core), amber, and the reverse lamp's white; and their glass unlit.
 */
export const LENS_AMBER = [1, 0.15, 0.002] as const;

function patch(this: THREE.Material, shader: THREE.WebGLProgramParametersWithUniforms): void {
  mirrorStreet(shader, this);
  const { wearDirt, wearSize, panelPose } = wearOf(this);
  Object.assign(shader.uniforms, { wearDirt, wearSize, panelPose });
  const u = uniformsOf(this);
  shader.uniforms.lampState = u.lampState;
  shader.uniforms.plateGlyph = u.plateGlyph;
  shader.uniforms.electricPlate = u.electricPlate;
  shader.uniforms.lampDetail = lampDetail;
  shader.uniforms.plateFont = { value: plateFont() };
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\nattribute vec4 lamp;\nvarying vec4 vLamp;\n${PANEL_VERTEX.pars}\n${WEAR_VARYINGS.pars}`)
    .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${WEAR_VARYINGS.normal}\n${PANEL_VERTEX.normal}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\nvLamp = lamp;\n${WEAR_VARYINGS.position}\n${PANEL_VERTEX.position}`)
    .replace('#include <project_vertex>', `#include <project_vertex>\n${PLATE_NEARER}`);
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
varying vec4 vLamp;
uniform vec4 lampState[ ${LAMP_IDS} ];
uniform float plateGlyph[ 7 ];
uniform bool electricPlate;
uniform float lampDetail;
uniform sampler2D plateFont;
${DIRT_FRAGMENT}`,
    )
    .replace(
      '#include <map_fragment>',
      `#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D( map, vMapUv );
  {
    // The car's own plate characters over the atlas's.
    if ( electricPlate && vMapUv.x < 0.5 && vMapUv.y > 0.5 ) {
      vec2 tag = ( vMapUv - vec2( 0.015, 0.515 ) ) / 0.47;
      vec2 ink = texture2D( plateFont, tag ).gb;
      vec3 enamel = mix( vec3( 0.79, 0.96, 0.89 ), vec3( 0.006, 0.24, 0.16 ), ink.x );
      sampledDiffuseColor.rgb = mix( enamel, vec3( 0.96, 1.0, 0.95 ), ink.y );
    }
    vec2 pc = ( vMapUv - vec2( ${PLATE_BAND[0]}, ${PLATE_BAND[1]} ) ) / vec2( ${PLATE_BAND[2]}, ${PLATE_BAND[3]} );
    if ( plateGlyph[ 0 ] > -1.5 && pc.x >= 0.0 && pc.x < 1.0 && pc.y >= 0.0 && pc.y < 1.0 ) {
      if ( !electricPlate ) sampledDiffuseColor.rgb = ${v3(PLATE_BG)};
      int slot = int( clamp( floor( pc.x * 7.0 ), 0.0, 6.0 ) );
      float g = plateGlyph[ slot ];
      if ( g >= 0.0 ) {
        // (Cut close round the glyph, which stands in the middle of its cell.)
        vec2 local = vec2( 0.2, 0.12 ) + vec2( fract( pc.x * 7.0 ), pc.y ) * vec2( 0.6, 0.68 );
        vec2 cell = vec2( mod( g, 6.0 ), floor( g / 6.0 ) );
        vec2 guv = vec2( ( cell.x + clamp( local.x, 0.0, 1.0 ) ) / 6.0, 1.0 - ( cell.y + 1.0 - clamp( local.y, 0.0, 1.0 ) ) / 6.0 );
        vec2 gx = dFdx( pc * vec2( 4.2, 0.68 ) ) / 6.0;
        vec2 gy = dFdy( pc * vec2( 4.2, 0.68 ) ) / 6.0;
        float ink = textureGrad( plateFont, guv, gx, gy ).r;
        sampledDiffuseColor.rgb = mix( sampledDiffuseColor.rgb, ${v3(PLATE_INK)}, ink );
      }
    }
  }
  diffuseColor *= sampledDiffuseColor;
#endif
// Dirt on the trim outside (not on the seats and the dashboard).
vec2 wearDirty = max( abs( vWearAt.x ) / wearSize.x, abs( vWearAt.z ) / wearSize.y ) > 0.8 ? wearFilm() : vec2( 0.0 );
diffuseColor.rgb = mix( mix( diffuseColor.rgb, ${WEAR_DUST}, wearDirty.x * 0.82 ), ${WEAR_MUD}, wearDirty.y );`,
    )
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 0.88, max( wearDirty.x, wearDirty.y ) );')
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - max( wearDirty.x, wearDirty.y );')
    .replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
if ( vLamp.x > 0.5 ) {
  int id = int( vLamp.x + 0.5 );
  vec4 st = lampState[ id ];
  vec2 at = vLamp.yz;
  // Behind the glass, with parallax on High: the point of the pattern a look through the lens meets DEPTH m behind it.
  // (Under the software tier's Lambert stand-in there is no per-fragment normal, roughness or metalness: flat lenses.)
#ifdef STANDARD
  float depth = id <= 2 ? 0.025 : 0.015;
  if ( lampDetail > 0.5 ) {
    vec3 dp1 = dFdx( -vViewPosition );
    vec3 dp2 = dFdy( -vViewPosition );
    vec2 du1 = dFdx( at );
    vec2 du2 = dFdy( at );
    float det = dot( normal, cross( dp1, dp2 ) );
    if ( abs( det ) > 1e-14 ) {
      vec3 gu = ( cross( dp2, normal ) * du1.x + cross( normal, dp1 ) * du2.x ) / det;
      vec3 gv = ( cross( dp2, normal ) * du1.y + cross( normal, dp1 ) * du2.y ) / det;
      vec3 V = normalize( vViewPosition + vec3( 0.0, 0.0, 1e-6 ) );
      float vn = max( dot( V, normal ), 0.3 );
      vec3 lateral = -( V - vn * normal ) * ( depth / vn );
      at += clamp( vec2( dot( gu, lateral ), dot( gv, lateral ) ), vec2( -0.3 ), vec2( 0.3 ) );
    }
  }
#endif
  float u = at.x;
  float v = at.y;
  float aspect = max( vLamp.w, 0.3 );
  vec3 base = vec3( 0.5 );
  vec3 glow = vec3( 0.0 );
  float rough = 0.1;
  float metal = 0.0;
  if ( id <= 2 ) {
    // Head: a dark housing under clear glass, two projectors in it, a light guide along its lower edge and up its inner
    // end (the running lamp), a chrome blade between them and an amber reflector at the outer end.
    float x = u * aspect;
    float guide = smoothstep( 0.07, 0.10, v ) * ( 1.0 - smoothstep( 0.19, 0.22, v ) ) * smoothstep( 0.03, 0.05, u ) * ( 1.0 - smoothstep( 0.90, 0.93, u ) );
    base = mix( vec3( 0.035, 0.037, 0.040 ), vec3( 0.16, 0.17, 0.18 ), smoothstep( 0.2, 1.0, v ) * 0.6 );
    if ( lampDetail > 0.5 ) base *= 0.75 + 0.5 * step( 0.5, fract( u * 23.0 ) ) * step( v, 0.42 );
    float hot = 0.0;
    float r1 = length( vec2( x - 0.36 * aspect, v - 0.60 ) ) / 0.27;
    float r2 = length( vec2( x - 0.62 * aspect, v - 0.60 ) ) / 0.27;
    float r = min( r1, r2 );
    vec2 c = r1 < r2 ? vec2( x - 0.36 * aspect, v - 0.60 ) : vec2( x - 0.62 * aspect, v - 0.60 );
    // The bezel, the shadowed cone inside it and the projector's lens with the sky's crescent in it.
    base = mix( base, vec3( 0.42, 0.44, 0.46 ) * ( 0.65 + 0.9 * c.y ), 1.0 - smoothstep( 1.18, 1.26, r ) );
    base = mix( base, vec3( 0.03 ), 1.0 - smoothstep( 0.98, 1.05, r ) );
    float lens = 1.0 - smoothstep( 0.78, 0.84, r );
    base = mix( base, vec3( 0.07, 0.085, 0.11 ) + vec3( 0.55, 0.6, 0.66 ) * smoothstep( 0.35, 0.75, r ) * smoothstep( 0.02, 0.2, c.y ), lens );
    hot = lens;
    base = mix( base, vec3( 0.55, 0.57, 0.60 ), guide );
    float amber = smoothstep( 0.90, 0.92, u ) * smoothstep( 0.2, 0.3, v );
    base = mix( base, vec3( 0.42, 0.16, 0.02 ), amber );
    glow = vec3( 1.0, 0.96, 0.88 ) * st.x * ( 1.5 * hot + 0.55 * guide + 0.03 );
    // Signalling, the running lamp turns amber.
    glow = mix( glow, ${v3(LENS_AMBER)} * st.z, step( 0.01, st.z ) * max( guide, amber ) );
    rough = 0.05;
  } else if ( id <= 4 ) {
    // Tail: deep red glass over ribs with a brighter light guide round it; below, the clear reverse lamp inboard and the
    // amber indicator.
    float low = 1.0 - smoothstep( 0.30, 0.33, v );
    float inner = 1.0 - smoothstep( 0.42, 0.44, u );
    float amberSeg = low * ( 1.0 - inner ) * ( 1.0 - smoothstep( 0.68, 0.70, u ) );
    float white = low * inner;
    float red = 1.0 - max( white, amberSeg );
    float ring = smoothstep( 0.80, 0.83, v ) * ( 1.0 - smoothstep( 0.91, 0.94, v ) ) + smoothstep( 0.38, 0.41, v ) * ( 1.0 - smoothstep( 0.48, 0.51, v ) );
    ring = clamp( ring, 0.0, 1.0 ) * smoothstep( 0.04, 0.07, u ) * ( 1.0 - smoothstep( 0.93, 0.96, u ) ) * red;
    float ribs = 1.0;
    if ( lampDetail > 0.5 ) ribs = 0.7 + 0.3 * smoothstep( 0.1, 0.5, abs( fract( u * aspect * 7.0 ) - 0.5 ) * 2.0 );
    base = mix( vec3( 0.13, 0.004, 0.005 ) * ribs, vec3( 0.42, 0.012, 0.012 ), ring );
    glow = vec3( 1.0, 0.0, 0.0 ) * st.x * ( 0.5 * ribs + 1.1 * ring );
    base = mix( base, vec3( 0.42, 0.43, 0.44 ) * ribs, white );
    // (The bulb behind the ribs: brightest at the segment's middle.)
    glow = mix( glow, vec3( 1.0, 0.96, 0.9 ) * st.y * ribs * ( 0.35 + 0.65 * exp( -dot( vec2( ( u - 0.21 ) * 5.0, ( v - 0.15 ) * 7.0 ), vec2( ( u - 0.21 ) * 5.0, ( v - 0.15 ) * 7.0 ) ) ) ), white );
    base = mix( base, vec3( 0.36, 0.13, 0.015 ) * ribs, amberSeg );
    glow = mix( glow, ${v3(LENS_AMBER)} * st.z, amberSeg );
    // (What the lens reflects of the day would pale its flash.)
    base *= 1.0 - 0.75 * amberSeg * step( 0.01, st.z );
    rough = 0.05;
  } else if ( id == 5 ) {
    base = vec3( 0.58 );
    metal = 0.45;
    glow = vec3( 1.0 ) * st.x;
  } else {
    // A side repeater: amber.
    base = vec3( 0.42, 0.2, 0.04 );
    glow = ${v3(LENS_AMBER)} * st.z;
  }
  // A dark rim round each lens's edge, where the glass meets the housing.
  float edge = smoothstep( 0.0, 0.04, min( min( vLamp.y, 1.0 - vLamp.y ), min( vLamp.z, 1.0 - vLamp.z ) * aspect ) );
  base *= 0.3 + 0.7 * edge;
  // Smashed: a dark hole, never lit, with splinters of the lens left round its rim.
  if ( st.w > 0.5 ) {
    float x = u * aspect;
    float rim = min( min( u, 1.0 - u ) * aspect, min( v, 1.0 - v ) );
    float teeth = 0.05 + 0.13 * abs( fract( x * 2.3 + 0.35 * sin( v * 7.0 ) ) - 0.5 ) + 0.09 * abs( fract( ( x + v ) * 5.1 ) - 0.5 );
    base = rim < teeth ? base * 0.6 : vec3( 0.006 );
    glow = vec3( 0.0 );
    rough = 0.6;
    metal = 0.0;
  }
  diffuseColor.rgb = base;
  totalEmissiveRadiance = glow;
#ifdef STANDARD
  roughnessFactor = rough;
  metalnessFactor = metal;
#endif
} else if ( vLamp.x < -0.5 ) {
  // A saloon under its own lights (a streetcar's): the same on all of it.
  totalEmissiveRadiance += diffuseColor.rgb * vec3( 1.0, 0.83, 0.6 ) * lampState[ 0 ].x;
}`,
    );
}

/** The uniforms of a fittings material (made the first time they are asked for: a shared material shows plain lamps). */
function uniformsOf(m: THREE.Material): ExteriorUniforms {
  let u = uniforms.get(m);
  if (!u) {
    // (A plate glyph below -1.5 keeps the atlas's own characters.)
    u = { lampState: { value: new Float32Array(LAMP_IDS * 4) }, plateGlyph: { value: new Float32Array(7).fill(-2) }, electricPlate: { value: false } };
    uniforms.set(m, u);
  }
  return u;
}

const PROGRAM = 'vehicle-fittings';

/**
 * Makes `m`'s copies keep its shader patch and program key (and a fittings material's state): three's clone() drops
 * them, and the player car's reflective finishes (localReflections) and the fade copies are clones.
 */
export function keepsPatches<T extends THREE.Material>(m: T): T {
  const plain = Object.getPrototypeOf(m).clone as (this: T) => T;
  const clone = function (this: T): T {
    const c = plain.call(this);
    c.onBeforeCompile = this.onBeforeCompile;
    c.customProgramCacheKey = this.customProgramCacheKey;
    c.clone = clone;
    shareFittings(this, c);
    return c;
  };
  m.clone = clone;
  return m;
}

/** Makes `m` a fittings material: its plate and lenses drawn by the patch above. */
export function asFittings<T extends THREE.Material>(m: T): T {
  m.onBeforeCompile = patch;
  m.customProgramCacheKey = () => PROGRAM;
  return keepsPatches(m);
}

/** A car's own copy of the fittings material `base`, with its own lamps, plate and wear. */
export function ownFittings(base: THREE.MeshStandardMaterial, wear: WearUniforms = wearUniforms()): THREE.MeshStandardMaterial {
  const m = asFittings(THREE.MeshStandardMaterial.prototype.clone.call(base) as THREE.MeshStandardMaterial);
  m.name = 'vehicle-fittings-own';
  setWear(m, wear);
  uniformsOf(m);
  return m;
}

/** A copy `copy` of a vehicle's material (its fade copy, the player's reflective finish) shows what `from` does: the same lamps, plate and wear. */
export function shareFittings(from: THREE.Material, copy: THREE.Material): void {
  const u = uniforms.get(from);
  if (u) uniforms.set(copy, u);
  shareWear(from, copy);
}

/** Sets lamp `id` of the car drawn with `m`: its main glow, its second (brake or reverse), its indicator, and smashed. */
export function setLamp(m: THREE.Material, id: number, main: number, second: number, indicator: number, broken: boolean): void {
  const s = uniformsOf(m).lampState.value;
  s[id * 4] = main;
  s[id * 4 + 1] = second;
  s[id * 4 + 2] = indicator;
  s[id * 4 + 3] = broken ? 1 : 0;
}

/** Change the enamel with the drivetrain while keeping the car's registration. */
export function setElectricPlate(m: THREE.Material, electric: boolean): void {
  uniformsOf(m).electricPlate.value = electric;
}

/** Sets the plate characters of the car drawn with `m`. */
export function setPlate(m: THREE.Material, text: string): void {
  const g = uniformsOf(m).plateGlyph.value;
  for (let i = 0; i < 7; i++) {
    const c = text[i] ?? ' ';
    g[i] = PLATE_GLYPHS.indexOf(c);
  }
}

/** The lamp state of lamp `id` on the car drawn with `m` (tests). */
export function lampOf(m: THREE.Material, id: number): readonly [number, number, number, number] {
  const s = uniformsOf(m).lampState.value;
  return [s[id * 4]!, s[id * 4 + 1]!, s[id * 4 + 2]!, s[id * 4 + 3]!];
}

/** The lenses' detail for the tier: patterned with depth on High, flat segments otherwise. */
export function setLensDetail(high: boolean): void {
  lampDetail.value = high ? 1 : 0;
}
