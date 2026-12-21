// What is painted on the people rather than modelled: collars, plackets and buttons, pockets, a jacket's lapels and
// the shirt under it, belts and buckles, the stitching of jeans, a cap's panels, cuffs and an officer's shoulder patch,
// brows, lips and beards. Each is worked out per pixel from where it falls on the part (its own coordinates, after a
// woman's blend) and the person's second colour and style (CrowdView: `instanceTrim`, `instanceStyle`), so it costs
// no triangles, no texture and no draw call, and it stays sharp at two metres where a 14-sided torso has no vertex to
// hang a seam on. Lines fade to their average where they are thinner than a pixel, so a street's crowd does not crawl.
//
// Every snippet reads `base` (the part's colour as the instance and its vertex colours make it), `p` (the point on
// the part), `front` and `behind` (0..1, which side of the part it is on), vTrim and vStyle, and writes `col`.
import { HAIRLINE, type CharacterPartName } from './characterGeometry';

/** The common declarations: a filled shape from a signed distance, a line about a distance, a box's signed distance. */
const HELPERS = /* glsl */ `
varying vec3 vObj;
varying vec3 vTrim;
varying vec4 vStyle;
float pxFill( float sd ) {
  float f = max( fwidth( sd ), 1e-5 );
  return clamp( 0.5 - sd / f, 0.0, 1.0 );
}
float pxLine( float d, float w ) {
  float f = max( fwidth( d ), 1e-5 );
  return clamp( 0.5 + ( w - abs( d ) ) / f, 0.0, 1.0 ) * clamp( 2.0 * w / f, 0.0, 1.0 );
}
float pxBox( vec2 p, vec2 c, vec2 h ) {
  vec2 d = abs( p - c ) - h;
  return length( max( d, 0.0 ) ) + min( max( d.x, d.y ), 0.0 );
}
vec3 pxSeam( vec3 b ) {
  return dot( b, vec3( 0.3, 0.59, 0.11 ) ) < 0.05 ? b * 1.9 + 0.022 : b * 0.62;
}
float pxAtan( float y, float x ) {
  return atan( y, x + step( abs( x ) + abs( y ), 1e-6 ) );
}
float pxSegment( vec2 p, vec2 a, vec2 b ) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  return length( pa - ba * clamp( dot( pa, ba ) / dot( ba, ba ), 0.0, 1.0 ) );
}`;

/**
 * Tops (torso and the hem of an untucked one), by vStyle.x: 0 a tee with a ribbed crew neck; 1 a V neck, the skin
 * (vTrim) in it; 2 a shirt with a placket, buttons and a breast pocket (its collar is a part); 3 a uniform shirt, two
 * flapped pockets and epaulettes; 4 an open jacket over a shirt (vTrim) with lapels, zipped (vStyle.y 1) or buttoned
 * below them, welt pockets, a yoke and a centre seam behind.
 * Heights in the torso's frame: the collar ring at 0.648 m over the hip joints, the chest at 0.4 to 0.5.
 */
const TOP = /* glsl */ `
float top = vStyle.x;
float neck = length( vec2( p.x, p.z * 1.2 ) );
float crew = pxFill( neck - 0.097 ) * step( 0.6, p.y );
if ( top < 0.5 ) {
  col = mix( col, base * 0.74, crew );
} else if ( top < 1.5 ) {
  float v = p.y - ( 0.54 + 1.9 * abs( p.x ) );
  col = mix( col, base * 0.74, crew * ( 1.0 - front ) );
  col = mix( col, base * 0.72, pxLine( v + 0.007, 0.006 ) * front );
  col = mix( col, vTrim, pxFill( -v ) * front );
} else if ( top < 3.5 ) {
  float below = step( p.y, 0.615 );
  float pl = abs( p.x ) - 0.014;
  col = mix( col, base * 0.9, pxFill( pl ) * front * below );
  col = mix( col, base * 0.66, pxLine( pl, 0.0016 ) * front * below );
  float by = mod( p.y - 0.008, 0.068 ) - 0.034;
  float button = pxFill( length( vec2( p.x, by ) ) - 0.0058 ) * front * step( p.y, 0.59 );
  col = mix( col, mix( base, vec3( 0.82, 0.8, 0.74 ), 0.6 ), button );
  float worn = step( 2.5, top );
  float side = mix( p.x, abs( p.x ), worn );
  float pocket = pxBox( vec2( side, p.y ), vec2( 0.078, 0.425 ), vec2( 0.036, 0.042 ) );
  col = mix( col, base * 0.66, pxLine( pocket, 0.0018 ) * front * step( p.z, 0.2 ) );
  float flap = pxBox( vec2( side, p.y ), vec2( 0.078, 0.459 ), vec2( 0.039, 0.013 ) );
  col = mix( col, base * 0.8, pxFill( flap ) * front * worn );
  col = mix( col, base * 0.58, pxLine( flap, 0.0016 ) * front * worn );
  float epaulette = pxFill( abs( p.z ) - 0.021 ) * step( 0.085, abs( p.x ) ) * step( 0.55, p.y );
  col = mix( col, base * 0.7, epaulette * worn );
  col = mix( col, base * 0.66, pxLine( p.y - 0.535 + 0.25 * p.x * p.x, 0.0018 ) * behind );
} else if ( top > 4.5 ) {
  // A hoodie: the neck plain (its hood lies down behind: a part), two drawstrings, a pocket across the belly and a
  // ribbed band at the hem.
  col = mix( col, base * 0.8, crew * ( 1.0 - behind ) );
  float strings = min( pxSegment( p.xy, vec2( 0.026, 0.615 ), vec2( 0.03, 0.5 ) ), pxSegment( p.xy, vec2( -0.026, 0.615 ), vec2( -0.03, 0.51 ) ) );
  col = mix( col, mix( base, vec3( 0.85, 0.84, 0.8 ), 0.55 ), pxLine( strings, 0.0028 ) * front );
  float kanga = max( pxBox( p.xy, vec2( 0.0, 0.17 ), vec2( 0.115, 0.07 ) ), abs( p.x ) - 0.115 + ( p.y - 0.1 ) * 0.35 );
  col = mix( col, base * 0.62, pxLine( kanga, 0.0018 ) * front );
  col = mix( col, base * 0.82, pxFill( p.y - 0.07 ) );
  col = mix( col, base * 0.6, pxLine( p.y - 0.07, 0.0014 ) );
} else {
  float w = mix( 0.008, 0.08, clamp( ( p.y - 0.37 ) / 0.27, 0.0, 1.0 ) );
  float open = abs( p.x ) - w;
  float upper = step( 0.37, p.y );
  vec3 inner = mix( vTrim, vTrim * 0.76, crew );
  col = mix( col, base * 1.14 + 0.015, pxFill( open - 0.03 ) * front * step( 0.45, p.y ) );
  col = mix( col, base * 0.5, pxLine( open - 0.03, 0.0016 ) * front * step( 0.45, p.y ) * step( 0.0, open ) );
  col = mix( col, inner, pxFill( open ) * front * upper );
  // A suit's tie (vStyle.z: which, from TIES), knotted at the collar and down to its point over the top button.
  if ( vStyle.z > 0.5 ) {
    vec3 tie = vStyle.z < 1.5 ? vec3( 0.32, 0.03, 0.04 ) : vStyle.z < 2.5 ? vec3( 0.03, 0.06, 0.2 ) : vStyle.z < 3.5 ? vec3( 0.13, 0.13, 0.14 ) : vec3( 0.24, 0.17, 0.05 );
    float tw = mix( 0.02, 0.011, clamp( ( p.y - 0.42 ) / 0.2, 0.0, 1.0 ) );
    float tieD = max( abs( p.x ) - tw, 0.405 - p.y + abs( p.x ) * 0.9 );
    col = mix( col, tie, pxFill( tieD ) * front * step( p.y, 0.632 ) );
    col = mix( col, tie * 0.6, pxLine( p.y - 0.6, 0.0012 ) * step( abs( p.x ), 0.012 ) * front );
  }
  col = mix( col, base * 0.45, pxLine( open, 0.0022 ) * front * upper );
  if ( vStyle.y > 0.5 ) {
    col = mix( col, vec3( 0.6, 0.6, 0.58 ), pxLine( p.x, 0.0024 ) * front * ( 1.0 - upper ) );
  } else {
    float by = mod( p.y - 0.03, 0.085 ) - 0.0425;
    col = mix( col, base * 0.45, pxFill( length( vec2( p.x - 0.006, by ) ) - 0.0068 ) * front * ( 1.0 - upper ) * step( 0.1, p.y ) );
  }
  float welt = p.y - 0.2 + 0.12 * ( abs( p.x ) - 0.09 );
  col = mix( col, pxSeam( base ), pxLine( welt, 0.0024 ) * front * step( 0.05, abs( p.x ) ) * step( abs( p.x ), 0.135 ) );
  col = mix( col, pxSeam( base ), pxLine( p.y - 0.47, 0.0022 ) * behind );
  col = mix( col, pxSeam( base ), pxLine( p.x, 0.002 ) * behind * step( p.y, 0.47 ) );
  col = mix( col, pxSeam( base ), pxLine( abs( p.x ) - 0.105 + 0.15 * ( 0.47 - p.y ), 0.0018 ) * behind * step( p.y, 0.47 ) * step( 0.12, p.y ) );
}
// What is carried (vStyle.w): a backpack's straps over both shoulders and down the chest, or a bag's strap across the
// body from the right shoulder to the left hip.
vec3 strap = vec3( 0.05, 0.045, 0.04 );
if ( vStyle.w > 0.5 && vStyle.w < 1.5 ) {
  float s = abs( abs( p.x ) - 0.1 + ( 0.62 - p.y ) * 0.08 );
  col = mix( col, strap, pxLine( s, 0.012 ) * step( 0.36, p.y ) * ( 1.0 - behind ) );
} else if ( vStyle.w > 1.5 ) {
  float s = pxSegment( p.xy, vec2( -0.13, 0.66 ), vec2( 0.2, 0.08 ) );
  col = mix( col, strap, pxLine( s, 0.011 ) );
}`;

/**
 * Trousers: the waistband, or a belt (vStyle.x 1, in vTrim) with a buckle and the trousers' loops over it; the fly,
 * slant pockets in front and patch pockets behind; jeans (vStyle.y 1) stitched in a gold thread, with a yoke behind.
 * Heights in the hips' frame: the belt from 0.068 to 0.095 m over the hip joints.
 */
const TROUSERS = /* glsl */ `
float jeans = vStyle.y;
vec3 thread = mix( base * 0.6, mix( base, vec3( 0.66, 0.46, 0.22 ), 0.75 ), jeans );
float band = pxFill( max( 0.068 - p.y, p.y - 0.095 ) );
float ax = abs( p.x );
col = mix( col, mix( base * 0.84, vTrim, vStyle.x ), band );
col = mix( col, base * 0.55, ( pxLine( p.y - 0.068, 0.0012 ) + pxLine( p.y - 0.095, 0.0012 ) ) * ( 1.0 - vStyle.x ) );
float loops = pxFill( abs( ax - 0.082 ) - 0.0055 ) + pxFill( ax - 0.0055 ) * behind;
col = mix( col, base * 0.92, clamp( loops, 0.0, 1.0 ) * band * vStyle.x );
float buckle = pxBox( p.xy, vec2( 0.0, 0.0815 ), vec2( 0.018, 0.0125 ) );
col = mix( col, vec3( 0.72, 0.69, 0.6 ), pxFill( buckle ) * front * vStyle.x );
col = mix( col, vTrim * 0.7, pxFill( buckle + 0.005 ) * front * vStyle.x );
float below = step( p.y, 0.066 );
float fly = min( pxSegment( p.xy, vec2( 0.022, 0.064 ), vec2( 0.022, 0.0 ) ), pxSegment( p.xy, vec2( 0.022, 0.0 ), vec2( 0.0, -0.032 ) ) );
col = mix( col, thread, pxLine( fly, 0.0014 ) * front );
col = mix( col, base * 0.55, pxLine( p.x, 0.0014 ) * front * below );
float slant = pxSegment( vec2( ax, p.y ), vec2( 0.108, 0.066 ), vec2( 0.162, -0.008 ) );
col = mix( col, base * 0.5, pxLine( slant, 0.0016 ) * front );
col = mix( col, thread, pxLine( slant - 0.006, 0.0011 ) * front * jeans );
// A patch pocket each side, its bottom coming to a point (over where the backs of the legs take over from the seat).
float pocket = pxBox( vec2( ax, p.y ), vec2( 0.078, 0.014 ), vec2( 0.036, 0.028 ) );
pocket = max( pocket, 0.9 * ( 0.002 - p.y ) - 0.4 * ( 0.036 - abs( ax - 0.078 ) ) );
col = mix( col, pxSeam( base ), pxLine( pocket, 0.0015 ) * behind * below );
col = mix( col, thread, pxLine( pocket + 0.005, 0.0011 ) * behind * below * jeans );
col = mix( col, thread, pxLine( p.y - 0.063 + 0.11 * ( 0.17 - ax ), 0.0011 ) * behind * below * jeans );
col = mix( col, base * 0.55, pxLine( p.x, 0.0014 ) * behind * below );`;

/** A cap: six panels meeting at a button on the crown, a sweatband and the shade under its bill. */
const CAP = /* glsl */ `
float a = pxAtan( p.x, p.z );
float r = length( p.xz );
float seam = ( fract( a * 0.9549297 + 0.5 ) - 0.5 ) * 1.0471976 * r;
col = mix( col, base * 0.62, pxLine( seam, 0.0014 ) * step( 0.29, p.y ) * step( p.y, 0.356 ) );
col = mix( col, base * 0.6, pxFill( 0.355 - p.y ) );
col = mix( col, base * 0.55, pxLine( p.y - 0.29, 0.0014 ) * step( p.z, 0.08 ) );
col = mix( col, base * 0.5, pxFill( max( p.y - 0.27, 0.128 - p.z ) ) );`;

/**
 * Sleeves and arms, by vStyle.x 1 for cloth (bare arms are not painted): a cuff at the wrist; and on an officer
 * (vStyle.z 1) a patch in vTrim on the outside of the upper arm (vStyle.y: which side is out, 1 the left arm).
 */
const FOREARM = /* glsl */ `
float cuff = pxFill( p.y + 0.226 ) * vStyle.x;
col = mix( col, base * 0.78, cuff );
col = mix( col, base * 0.55, pxLine( p.y + 0.226, 0.0014 ) * vStyle.x );`;
const UPPER_ARM = /* glsl */ `
float outside = step( 0.012, p.x * vStyle.y );
float mark = length( vec2( p.z / 0.027, ( p.y + 0.088 ) / 0.035 ) ) - 1.0;
col = mix( col, vTrim, pxFill( mark * 0.03 ) * outside * vStyle.z );
col = mix( col, vec3( 0.75, 0.62, 0.3 ), pxLine( mark * 0.03, 0.0016 ) * outside * vStyle.z );`;

/** The sole and heel in the second colour (the shoe's `trimMask` vertices), the upper in the first. */
const SHOE = /* glsl */ `
col = mix( col, vSecond, vTrimMask );`;

/**
 * How far a point of the head is over the cropped hair's edge (HAIRLINE, every 22.5 degrees round from the front), and
 * how far round to the sides and the nape it is, where the hair is cut in a fade: NAPE of the hair's colour is left at
 * the edge.
 */
const EDGE = /* glsl */ `
const float NAPE = 0.4;
const float HL[ 9 ] = float[ 9 ]( ${HAIRLINE.map((h) => h.toFixed(3)).join(', ')} );
float hu = min( abs( pxAtan( p.x, p.z ) ) / 0.3926991, 7.999 );
int hi = int( hu );
float over = p.y - mix( HL[ hi ], HL[ hi + 1 ], hu - float( hi ) );
float nape = smoothstep( 2.6, 4.2, hu );`;

/**
 * The face on the head (vTrim: the hair's colour; vStyle.x the beard: 0 none, 1 stubble, 2 a moustache, 3 a short
 * beard, 4 a goatee; vStyle.y 1 for a woman; vStyle.z how heavy the brows are): shade in the sockets round the eyes,
 * brows arched over them, thinner and higher on a woman, the lips and the line of the mouth, redder on a woman.
 * Heights in the head's frame from the neck's pivot: the eyes at 0.177 m, 4.6 cm either side; the mouth at 0.088.
 */
const FACE = /* glsl */ `
float ax = abs( p.x );
// Under the hairline the hair thins out over a centimetre and a half: short growth, not the edge of a cap.
${EDGE}
col = mix( col, vTrim * 0.9, mix( 0.8, NAPE, nape ) * ( 1.0 - smoothstep( -0.002, mix( 0.015, 0.024, nape ), -over ) ) );
float face = smoothstep( 0.035, 0.07, p.z );
float she = vStyle.y;
float socket = length( vec2( ( ax - 0.046 ) / 0.032, ( p.y - 0.183 ) / 0.019 ) );
col *= mix( 1.0, 0.86, ( 1.0 - smoothstep( 0.55, 1.0, socket ) ) * face );
float bx = ( ax - 0.048 ) / 0.026;
float browY = 0.2 + 0.004 * she + 0.005 * ( 1.0 - bx * bx ) + 0.002 * bx;
float browT = mix( 0.0034 + 0.0022 * vStyle.z, 0.0022, she ) * ( 1.15 - 0.45 * bx );
float brow = max( abs( p.y - browY ) - browT, ( abs( bx ) - 1.0 ) * 0.026 );
col = mix( col, vTrim * 0.85, pxFill( brow ) * face );
vec3 lip = col * mix( vec3( 0.86, 0.66, 0.62 ), vec3( 0.8, 0.44, 0.44 ), she );
float upper = length( vec2( p.x / 0.022, ( p.y - 0.0915 ) / 0.0042 ) ) - 1.0;
col = mix( col, lip, pxFill( upper * 0.005 ) * face );
float lower = ( length( vec2( p.x / 0.022, ( p.y - 0.082 ) / 0.005 ) ) - 1.0 ) * 0.005;
col = mix( col, lip, pxFill( lower ) * face );
col = mix( col, col * 0.4, pxLine( p.y - 0.0875 - 6.0 * p.x * p.x, 0.0011 ) * step( ax, 0.022 ) * face );
float beard = vStyle.x;
float mouth = pxFill( pxBox( vec2( ax, p.y ), vec2( 0.0, 0.08625 ), vec2( 0.025, 0.01025 ) ) );
float jaw = pxFill( max( p.y - 0.095 - max( ax - 0.03, 0.0 ) * 0.5, max( -0.03 - p.z, ax - 0.098 ) ) ) * ( 1.0 - mouth );
float tache = pxFill( max( ax - 0.03 + ( p.y - 0.095 ) * 0.6, max( 0.0955 - p.y, p.y - 0.106 ) ) ) * face;
float chin = pxFill( max( ax - 0.032, p.y - 0.077 ) ) * face;
float cover = beard < 0.5 ? 0.0 : beard < 1.5 ? max( jaw, tache ) * 0.33 : beard < 2.5 ? tache * 0.92 : beard < 3.5 ? max( jaw, tache ) * 0.9 : max( chin, tache ) * 0.9;
col = mix( col, vTrim, cover );`;

/**
 * Hair: fine strands from the hairline to the crown, faded out where they are finer than a pixel. How fine is measured
 * on an angle that does not wrap where the strands' does (at the back), or the wrap's jump read as a column of pixels
 * where the strands fade, a line down the back of every head.
 */
const HAIR = /* glsl */ `
float strands = pxAtan( p.x, p.z ) * 34.0 + p.y * 30.0;
float turn = min( fwidth( pxAtan( p.x, p.z ) ), fwidth( pxAtan( -p.x, -p.z ) ) );
float seen = clamp( 1.6 - 34.0 * turn - 30.0 * fwidth( p.y ), 0.0, 1.0 );
// Black hair is not black paint: lifted a little, its strands catch a little light, or a dark head read as a ball.
col = max( col, vec3( 0.022, 0.018, 0.016 ) );
col *= 1.0 - 0.14 * seen * ( 0.5 + 0.5 * sin( strands ) );
col += 0.018 * seen * ( 0.5 + 0.5 * sin( strands * 0.5 + 1.3 ) );`;

/**
 * The cap of hair every head has (vTrim: his skin): cut in a fade at the sides and the nape, the skin showing through
 * over five centimetres. One colour down to its edge it read, from the camera behind the player, as a black beret.
 */
const HAIR_CAP = /* glsl */ `${HAIR}
${EDGE}
col = mix( col, vTrim, ( 1.0 - NAPE ) * nape * ( 1.0 - smoothstep( 0.0, 0.05, over ) ) );`;

/** A hand: the grooves between its four fingers, below the knuckles. */
const HAND = /* glsl */ `
float g = min( abs( p.z + 0.0195 ), min( abs( p.z ), abs( p.z - 0.0195 ) ) );
col = mix( col, base * 0.58, pxLine( g, 0.0011 ) * step( p.y, -0.036 ) );`;

/** A pair of glasses' lenses (the `trimMask` vertices): clear, not drawn, or a pair of sunglasses' (vStyle.x 1), dark. */
const GLASSES = /* glsl */ `
if ( vTrimMask > 0.5 ) {
  if ( vStyle.x < 0.5 ) discard;
  col = vec3( 0.016, 0.02, 0.024 );
}`;

/** Which parts are painted, and how. */
export const PAINT: Partial<Record<CharacterPartName, string>> = {
  torso: TOP,
  hem: TOP,
  hips: TROUSERS,
  hat: CAP,
  forearm: FOREARM,
  upperArm: UPPER_ARM,
  shoe: SHOE,
  head: FACE,
  hair: HAIR_CAP,
  hairSweep: HAIR,
  hairFull: HAIR,
  hand: HAND,
  glasses: GLASSES,
};

/**
 * Adds a part's paint to a crowd material's shader (after its fade and shape patches): the point on the part, the
 * second colour and the style pass to the fragment, where the snippet recolours the diffuse colour as the instance and
 * vertex colours made it. `masked`: the part's geometry carries `trimMask`, the share of the second colour at each
 * vertex (a shoe's sole), which follows the vertex colours' shading.
 */
export function paintShader(shader: { vertexShader: string; fragmentShader: string }, glsl: string, masked: boolean): void {
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
attribute vec3 instanceTrim;
attribute vec4 instanceStyle;
varying vec3 vObj;
varying vec3 vTrim;
varying vec4 vStyle;${masked ? '\nattribute float trimMask;\nvarying float vTrimMask;\nvarying vec3 vSecond;' : ''}`,
    )
    .replace(
      '#include <project_vertex>',
      `vObj = transformed;
vTrim = instanceTrim;
vStyle = instanceStyle;${masked ? '\nvTrimMask = trimMask;\nvSecond = instanceTrim * color.rgb;' : ''}
#include <project_vertex>`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>${HELPERS}${masked ? '\nvarying float vTrimMask;\nvarying vec3 vSecond;' : ''}`)
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
{
  vec3 base = diffuseColor.rgb;
  vec3 col = base;
  vec3 p = vObj;
  float front = smoothstep( 0.0, 0.03, p.z );
  float behind = 1.0 - smoothstep( -0.03, 0.0, p.z );
${glsl}
  diffuseColor.rgb = col;
}`,
    );
}
